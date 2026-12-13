import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository } from '../db/repository.ts';
import {
  generateConciergeChatReply,
  generateSriLankaTripPlan,
  generateVehicleRecommendations,
} from '../lib/gemini.ts';
import { ValidationError } from '../types.ts';

export const aiRoutes = new Hono();

const chatSchema = z.object({
  message: z.string().min(2).max(1000),
  pickupAt: z.string().datetime().optional(),
  dropoffAt: z.string().datetime().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1000),
      })
    )
    .optional(),
});

aiRoutes.post('/chat', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Please provide a valid concierge question.', parsed.error.flatten());
  }

  const repo = getRepository();
  const [locations, vehicles] = await Promise.all([
    repo.listLocations(),
    parsed.data.pickupAt && parsed.data.dropoffAt
      ? repo.checkAvailability({
          pickupAt: new Date(parsed.data.pickupAt),
          dropoffAt: new Date(parsed.data.dropoffAt),
        })
      : repo.listVehicles(),
  ]);

  const result = await generateConciergeChatReply({
    message: parsed.data.message,
    history: parsed.data.history,
    vehicles,
    locations,
  });

  const matchedVehicles = vehicles.filter((v) => result.suggestedVehicleIds.includes(v.id));

  return c.json({
    ok: true,
    data: {
      reply: result.reply,
      suggestedVehicles: matchedVehicles,
    },
  });
});

const recommendSchema = z.object({
  tripSummary: z.string().min(4).max(600),
  passengers: z.number().int().min(1).max(12).default(2),
  luggageCount: z.number().int().min(0).max(12).default(2),
  routeRegion: z.string().max(120).optional(),
  pickupAt: z.string().datetime().optional(),
  dropoffAt: z.string().datetime().optional(),
});

aiRoutes.post('/recommendations', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = recommendSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid recommendation request.', parsed.error.flatten());
  }

  const repo = getRepository();
  const [locations, vehicles] = await Promise.all([
    repo.listLocations(),
    parsed.data.pickupAt && parsed.data.dropoffAt
      ? repo.checkAvailability({
          pickupAt: new Date(parsed.data.pickupAt),
          dropoffAt: new Date(parsed.data.dropoffAt),
        })
      : repo.listVehicles(),
  ]);

  const result = await generateVehicleRecommendations({
    tripSummary: parsed.data.tripSummary,
    passengers: parsed.data.passengers,
    luggageCount: parsed.data.luggageCount,
    routeRegion: parsed.data.routeRegion,
    vehicles,
    locations,
  });

  const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));
  const enriched = result.recommendations
    .map((rec) => {
      const vehicle = vehicleMap.get(rec.vehicleId);
      if (!vehicle) return null;
      return {
        ...rec,
        vehicle,
      };
    })
    .filter(Boolean);

  return c.json({
    ok: true,
    data: {
      summary: result.summary,
      recommendations: enriched,
    },
  });
});

const tripPlannerSchema = z.object({
  originCity: z.string().min(2).max(120),
  destinationCity: z.string().min(2).max(120),
  days: z.number().int().min(1).max(21).default(5),
  passengers: z.number().int().min(1).max(12).default(2),
  preferences: z.string().max(400).optional(),
  maxDailyRateLkr: z.number().int().min(2000).max(500000).optional(),
  pickupAt: z.string().datetime().optional(),
  dropoffAt: z.string().datetime().optional(),
});

aiRoutes.post('/trip-planner', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = tripPlannerSchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError('Invalid Sri Lanka trip planner parameters.', parsed.error.flatten());
  }

  const repo = getRepository();
  const [locations, vehicles] = await Promise.all([
    repo.listLocations(),
    parsed.data.pickupAt && parsed.data.dropoffAt
      ? repo.checkAvailability({
          pickupAt: new Date(parsed.data.pickupAt),
          dropoffAt: new Date(parsed.data.dropoffAt),
        })
      : repo.listVehicles(),
  ]);

  const plan = await generateSriLankaTripPlan({
    originCity: parsed.data.originCity,
    destinationCity: parsed.data.destinationCity,
    days: parsed.data.days,
    passengers: parsed.data.passengers,
    preferences: parsed.data.preferences,
    maxDailyRateLkr: parsed.data.maxDailyRateLkr,
    vehicles,
    locations,
  });

  const recommendedVehicle = plan.recommendedVehicleId
    ? vehicles.find((v) => v.id === plan.recommendedVehicleId) ?? null
    : null;

  return c.json({
    ok: true,
    data: {
      ...plan,
      recommendedVehicle,
    },
  });
});
