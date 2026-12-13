import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import { requireAuth, resolveAuthenticatedUser } from '../lib/auth.ts';
import { DEFAULT_BUSINESS_CONFIGS } from '../lib/domainHelpers.ts';
import { calculateAuthoritativeQuote, computeDeliveryFeeLkr } from '../lib/pricing.ts';
import { NotFoundError, ValidationError, type FuelType, type TransmissionType } from '../types.ts';

export const vehicleRoutes = new Hono();
export const availabilityRoutes = new Hono();
export const pricingRoutes = new Hono();
export const reviewRoutes = new Hono();

vehicleRoutes.get('/meta', async (c) => {
  const repo = getRepository();
  const [categories, locations, extras, pricingRules, insuranceConfig, deliveryRates] = await Promise.all([
    repo.listCategories(),
    repo.listLocations(),
    repo.listExtras(),
    repo.listPricingRules(),
    repo.getBusinessConfig('insurance', DEFAULT_BUSINESS_CONFIGS.insurance),
    repo.getBusinessConfig('deliveryRates', DEFAULT_BUSINESS_CONFIGS.deliveryRates),
  ]);
  return c.json({
    ok: true,
    data: { categories, locations, extras, pricingRules, insuranceConfig, deliveryRates },
  });
});

vehicleRoutes.get('/', async (c) => {
  const query = c.req.query();
  const repo = getRepository();

  const vehicles = await repo.listVehicles({
    categorySlug: query.category || undefined,
    locationCode: query.location || undefined,
    transmission: (query.transmission as TransmissionType | undefined) || undefined,
    fuelType: (query.fuelType as FuelType | undefined) || undefined,
    minSeats: query.minSeats ? Number(query.minSeats) : undefined,
    maxDailyRateLkr: query.maxDailyRateLkr ? Number(query.maxDailyRateLkr) : undefined,
    search: query.q || undefined,
  });

  return c.json({ ok: true, data: vehicles });
});

vehicleRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const repo = getRepository();
  const vehicle = await repo.getVehicleById(id);
  if (!vehicle) {
    throw new NotFoundError('Vehicle not found.');
  }
  const reviews = await repo.listReviews(id);
  return c.json({ ok: true, data: { ...vehicle, reviews } });
});

const availabilityQuerySchema = z.object({
  pickupAt: z.string().datetime(),
  dropoffAt: z.string().datetime(),
  vehicleId: z.string().optional(),
  location: z.string().optional(),
  category: z.string().optional(),
});

availabilityRoutes.get('/', async (c) => {
  const parsed = availabilityQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    throw new ValidationError('Valid ISO pickupAt and dropoffAt timestamps are required.', parsed.error.flatten());
  }

  const pickupAt = new Date(parsed.data.pickupAt);
  const dropoffAt = new Date(parsed.data.dropoffAt);
  if (dropoffAt <= pickupAt) {
    throw new ValidationError('Drop-off timestamp must be after pickup timestamp.');
  }

  const repo = getRepository();
  const results = await repo.checkAvailability({
    pickupAt,
    dropoffAt,
    vehicleId: parsed.data.vehicleId,
    locationCode: parsed.data.location,
    categorySlug: parsed.data.category,
  });

  return c.json({ ok: true, data: results });
});

const quoteBodySchema = z.object({
  vehicleId: z.string().min(1),
  pickupAt: z.string().datetime(),
  dropoffAt: z.string().datetime(),
  driverOption: z.enum(['SELF_DRIVE', 'WITH_CHAUFFEUR']).default('SELF_DRIVE'),
  extraIds: z.array(z.string()).default([]),
  pickupLocationId: z.string().optional(),
  promoCode: z.string().max(40).optional(),
  redeemLoyaltyPoints: z.number().int().min(0).max(50000).optional(),
  insuranceOptionCode: z.string().max(40).optional(),
  delivery: z
    .object({
      locationType: z.enum(['HUB', 'AIRPORT_BIA', 'HOTEL', 'TOURIST_SPOT', 'CUSTOM_ADDRESS']).default('HUB'),
      meetAndGreet: z.boolean().optional(),
    })
    .optional(),
});

pricingRoutes.post('/quote', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = quoteBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid pricing quote request.', parsed.error.flatten());
  }

  const repo = getRepository();
  const vehicle = await repo.getVehicleById(parsed.data.vehicleId);
  if (!vehicle) {
    throw new NotFoundError('Vehicle not found.');
  }

  const [allExtras, pricingRules, deliveryRates, insuranceConfig, loyaltyConfig, authUser] = await Promise.all([
    repo.listExtras(),
    repo.listPricingRules(),
    repo.getBusinessConfig('deliveryRates', DEFAULT_BUSINESS_CONFIGS.deliveryRates),
    repo.getBusinessConfig('insurance', DEFAULT_BUSINESS_CONFIGS.insurance),
    repo.getBusinessConfig('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty),
    resolveAuthenticatedUser(c).catch(() => null),
  ]);

  const selectedExtras = allExtras.filter((e) => parsed.data.extraIds.includes(e.id));
  const deliveryFeeLkr = parsed.data.delivery
    ? computeDeliveryFeeLkr({
        locationType: parsed.data.delivery.locationType,
        meetAndGreet: parsed.data.delivery.meetAndGreet,
        rates: deliveryRates,
      })
    : 0;

  const insurancePlan = parsed.data.insuranceOptionCode
    ? insuranceConfig.plans.find((p) => p.code === parsed.data.insuranceOptionCode)
    : null;
  const insuranceDailyLkr = insurancePlan?.dailyFeeLkr ?? 0;

  let loyaltyDiscountLkr = 0;
  if (parsed.data.redeemLoyaltyPoints && parsed.data.redeemLoyaltyPoints > 0 && authUser) {
    const account = await repo.getOrCreateLoyaltyAccount(authUser.id);
    const usablePoints = Math.min(parsed.data.redeemLoyaltyPoints, account.pointsBalance);
    loyaltyDiscountLkr = usablePoints * loyaltyConfig.pointValueLkr;
  }

  const quote = calculateAuthoritativeQuote({
    vehicle,
    pickupAt: new Date(parsed.data.pickupAt),
    dropoffAt: new Date(parsed.data.dropoffAt),
    driverOption: parsed.data.driverOption,
    selectedExtras,
    pricingRules,
    pickupLocationId: parsed.data.pickupLocationId,
    promoCode: parsed.data.promoCode,
    loyaltyDiscountLkr,
    deliveryFeeLkr,
    insuranceDailyLkr,
  });

  if (insurancePlan && insurancePlan.depositReductionLkr > 0) {
    quote.depositAmountLkr = Math.max(0, quote.depositAmountLkr - insurancePlan.depositReductionLkr);
  }

  return c.json({ ok: true, data: quote });
});

reviewRoutes.get('/', async (c) => {
  const vehicleId = c.req.query('vehicleId');
  const includeHidden = c.req.query('includeHidden') === 'true';
  const authUser = includeHidden ? await resolveAuthenticatedUser(c).catch(() => null) : null;
  const repo = getRepository();
  const reviews = await repo.listReviews(
    vehicleId || undefined,
    includeHidden && authUser?.role === 'ADMIN'
  );
  return c.json({ ok: true, data: reviews });
});

const createReviewSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  ratingCondition: z.number().int().min(1).max(5).optional(),
  ratingCleanliness: z.number().int().min(1).max(5).optional(),
  ratingPickup: z.number().int().min(1).max(5).optional(),
  ratingReturn: z.number().int().min(1).max(5).optional(),
  ratingCommunication: z.number().int().min(1).max(5).optional(),
  title: z.string().min(3).max(120),
  comment: z.string().min(8).max(1000),
});

reviewRoutes.post('/', async (c) => {
  const user = await requireAuth(c);
  const body = await c.req.json().catch(() => null);
  const parsed = createReviewSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid review payload.', parsed.error.flatten());
  }

  const repo = getRepository();
  const review = await repo.createReview({
    userId: user.id,
    bookingId: parsed.data.bookingId,
    rating: parsed.data.rating,
    ratingCondition: parsed.data.ratingCondition,
    ratingCleanliness: parsed.data.ratingCleanliness,
    ratingPickup: parsed.data.ratingPickup,
    ratingReturn: parsed.data.ratingReturn,
    ratingCommunication: parsed.data.ratingCommunication,
    title: parsed.data.title,
    comment: parsed.data.comment,
  });

  return c.json({ ok: true, data: review }, 201);
});
