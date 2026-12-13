import type {
  DeliveryLocationType,
  DriverOption,
  ExtraRecord,
  PriceQuoteBreakdown,
  PricingRuleRecord,
  VehicleRecord,
} from '../types.ts';
import { ValidationError } from '../types.ts';

export function computeRentalDays(pickupAt: Date, dropoffAt: Date): number {
  const diffMs = dropoffAt.getTime() - pickupAt.getTime();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    throw new ValidationError('Drop-off timestamp must be strictly after pickup timestamp.');
  }
  const hours = diffMs / (1000 * 60 * 60);
  if (hours > 24 * 90) {
    throw new ValidationError('Maximum continuous reservation window is 90 days.');
  }
  return Math.max(1, Math.ceil(hours / 24));
}

function colomboCalendarDate(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

export function countWeekendDays(pickupAt: Date, days: number): number {
  let weekendCount = 0;
  const { year, month, day } = colomboCalendarDate(pickupAt);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  for (let i = 0; i < days; i++) {
    const weekday = cursor.getUTCDay();
    if (weekday === 0 || weekday === 6) weekendCount++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return weekendCount;
}

function overlapsHolidayDate(pickupAt: Date, dropoffAt: Date, holidayIso: string | null | undefined): boolean {
  if (!holidayIso) return false;
  const holiday = new Date(holidayIso);
  if (Number.isNaN(holiday.getTime())) return false;
  const { year, month, day } = colomboCalendarDate(holiday);
  const start = Date.UTC(year, month - 1, day) - 5.5 * 60 * 60 * 1000;
  const end = start + 86400000;
  return pickupAt.getTime() < end && dropoffAt.getTime() > start;
}

function isRuleWithinWindow(rule: PricingRuleRecord, pickupAt: Date): boolean {
  const pickupMs = pickupAt.getTime();
  if (rule.validFrom) {
    const fromMs = new Date(rule.validFrom).getTime();
    if (!Number.isNaN(fromMs) && pickupMs < fromMs) return false;
  }
  if (rule.validTo) {
    const toMs = new Date(rule.validTo).getTime();
    if (!Number.isNaN(toMs) && pickupMs > toMs) return false;
  }
  return true;
}

export interface DeliveryRateConfig {
  HUB: number;
  AIRPORT_BIA: number;
  HOTEL: number;
  TOURIST_SPOT: number;
  CUSTOM_ADDRESS: number;
  MEET_AND_GREET_FEE_LKR: number;
}

export const DEFAULT_DELIVERY_RATES: DeliveryRateConfig = {
  HUB: 0,
  AIRPORT_BIA: 4500,
  HOTEL: 3500,
  TOURIST_SPOT: 5500,
  CUSTOM_ADDRESS: 6000,
  MEET_AND_GREET_FEE_LKR: 2000,
};

export function computeDeliveryFeeLkr(params: {
  locationType?: DeliveryLocationType;
  meetAndGreet?: boolean;
  rates?: DeliveryRateConfig;
}): number {
  const locationType = params.locationType ?? 'HUB';
  if (locationType === 'HUB') return 0;
  const rates = params.rates ?? DEFAULT_DELIVERY_RATES;
  const baseFee = rates[locationType] ?? DEFAULT_DELIVERY_RATES.CUSTOM_ADDRESS;
  const greetFee = params.meetAndGreet ? rates.MEET_AND_GREET_FEE_LKR : 0;
  return baseFee + greetFee;
}

export function calculateAuthoritativeQuote(params: {
  vehicle: VehicleRecord;
  pickupAt: Date;
  dropoffAt: Date;
  driverOption: DriverOption;
  selectedExtras: ExtraRecord[];
  pricingRules: PricingRuleRecord[];
  pickupLocationId?: string;
  promoCode?: string;
  loyaltyDiscountLkr?: number;
  deliveryFeeLkr?: number;
  insuranceDailyLkr?: number;
}): PriceQuoteBreakdown {
  const {
    vehicle,
    pickupAt,
    dropoffAt,
    driverOption,
    selectedExtras,
    pricingRules,
    pickupLocationId,
    promoCode,
    loyaltyDiscountLkr = 0,
    deliveryFeeLkr = 0,
    insuranceDailyLkr = 0,
  } = params;
  const days = computeRentalDays(pickupAt, dropoffAt);
  const appliedRuleBreakdown: string[] = [];

  // Deterministic matching for non-promo rules
  const standardRules = pricingRules
    .filter(
      (r) =>
        r.isActive &&
        !r.promoCode &&
        days >= r.minDays &&
        (r.categoryId === null || r.categoryId === vehicle.categoryId) &&
        (!r.locationId || r.locationId === pickupLocationId) &&
        isRuleWithinWindow(r, pickupAt) &&
        (!r.holidayDate || overlapsHolidayDate(pickupAt, dropoffAt, r.holidayDate))
    )
    .sort((a, b) => {
      const pDiff = (b.priority ?? 10) - (a.priority ?? 10);
      if (pDiff !== 0) return pDiff;
      if (a.categoryId && !b.categoryId) return -1;
      if (!a.categoryId && b.categoryId) return 1;
      if (a.locationId && !b.locationId) return -1;
      if (!a.locationId && b.locationId) return 1;
      return b.minDays - a.minDays;
    });

  const activeRule = standardRules[0] ?? null;

  // Optional promo code rule match (only explicit promo rules matching normalized promoCode)
  const normalizedPromo = promoCode?.trim().toUpperCase();
  const promoRule = normalizedPromo
    ? pricingRules.find(
        (r) =>
          r.isActive &&
          r.promoCode?.trim().toUpperCase() === normalizedPromo &&
          days >= r.minDays &&
          (r.categoryId === null || r.categoryId === vehicle.categoryId) &&
          (!r.locationId || r.locationId === pickupLocationId) &&
          isRuleWithinWindow(r, pickupAt) &&
          (!r.holidayDate || overlapsHolidayDate(pickupAt, dropoffAt, r.holidayDate))
      ) ?? null
    : null;

  if (normalizedPromo && !promoRule) {
    throw new ValidationError(`Promo code "${normalizedPromo}" is invalid, expired, or ineligible for this booking.`);
  }

  const baseAmountLkr = vehicle.dailyRateLkr * days;
  const chauffeurDailyLkr = activeRule?.chauffeurDailyLkr ?? 6500;
  const chauffeurAmountLkr = driverOption === 'WITH_CHAUFFEUR' ? chauffeurDailyLkr * days : 0;

  let weekendSurchargeLkr = 0;
  if (activeRule && activeRule.weekendSurchargePercent > 0) {
    const weekendDays = countWeekendDays(pickupAt, days);
    weekendSurchargeLkr = Math.round(
      (vehicle.dailyRateLkr * weekendDays * activeRule.weekendSurchargePercent) / 100
    );
    if (weekendSurchargeLkr > 0) {
      appliedRuleBreakdown.push(`Weekend surcharge (${activeRule.weekendSurchargePercent}%)`);
    }
  }

  let seasonalAdjustmentLkr = 0;
  if (activeRule && (activeRule.seasonalPercent ?? 0) > 0) {
    seasonalAdjustmentLkr = Math.round((baseAmountLkr * (activeRule.seasonalPercent ?? 0)) / 100);
    if (seasonalAdjustmentLkr > 0) {
      appliedRuleBreakdown.push(`${activeRule.name} (+${activeRule.seasonalPercent}%)`);
    }
  }

  const discountPercent = activeRule?.discountPercent ?? 0;
  const ruleDiscountLkr = Math.round((baseAmountLkr * discountPercent) / 100);
  if (ruleDiscountLkr > 0 && activeRule) {
    appliedRuleBreakdown.push(`${activeRule.name} (-${discountPercent}%)`);
  }

  const promoDiscountLkr = promoRule ? Math.round((baseAmountLkr * promoRule.discountPercent) / 100) : 0;
  if (promoRule && promoDiscountLkr > 0) {
    appliedRuleBreakdown.push(`Promo ${promoRule.promoCode} (-${promoRule.discountPercent}%)`);
  }

  const safeLoyaltyDiscountLkr = Math.min(Math.max(0, loyaltyDiscountLkr), Math.max(0, baseAmountLkr - ruleDiscountLkr - promoDiscountLkr));
  if (safeLoyaltyDiscountLkr > 0) {
    appliedRuleBreakdown.push(`DRIVORA Rewards Redemption (-LKR ${safeLoyaltyDiscountLkr.toLocaleString()})`);
  }

  const discountAmountLkr = ruleDiscountLkr + promoDiscountLkr + safeLoyaltyDiscountLkr;

  const extrasBreakdown = selectedExtras
    .filter((ext) => ext.code !== 'CHAUFFEUR')
    .map((ext) => {
      const totalPriceLkr = ext.isFlatFee ? ext.pricePerDayLkr : ext.pricePerDayLkr * days;
      return {
        extraId: ext.id,
        code: ext.code,
        name: ext.name,
        quantity: ext.isFlatFee ? 1 : days,
        unitPriceLkr: ext.pricePerDayLkr,
        totalPriceLkr,
      };
    });

  const extrasAmountLkr = extrasBreakdown.reduce((acc, item) => acc + item.totalPriceLkr, 0);
  const insuranceAmountLkr = insuranceDailyLkr > 0 ? insuranceDailyLkr * days : 0;

  const subtotal = Math.max(
    0,
    baseAmountLkr +
      chauffeurAmountLkr +
      weekendSurchargeLkr +
      seasonalAdjustmentLkr +
      extrasAmountLkr +
      deliveryFeeLkr +
      insuranceAmountLkr -
      discountAmountLkr
  );

  // Sri Lanka tourism & mobility statutory levy (5% service & municipal road levy)
  const taxAmountLkr = Math.round(subtotal * 0.05);
  const totalAmountLkr = subtotal + taxAmountLkr;

  return {
    vehicleId: vehicle.id,
    days,
    dailyRateLkr: vehicle.dailyRateLkr,
    baseAmountLkr,
    chauffeurAmountLkr,
    extrasAmountLkr,
    weekendSurchargeLkr,
    seasonalAdjustmentLkr,
    deliveryFeeLkr,
    insuranceAmountLkr,
    promoDiscountLkr,
    loyaltyDiscountLkr: safeLoyaltyDiscountLkr,
    discountAmountLkr,
    taxAmountLkr,
    totalAmountLkr,
    depositAmountLkr: vehicle.securityDepositLkr,
    currency: 'LKR',
    appliedRuleName: promoRule?.name ?? activeRule?.name ?? null,
    appliedRuleBreakdown,
    extras: extrasBreakdown,
  };
}
