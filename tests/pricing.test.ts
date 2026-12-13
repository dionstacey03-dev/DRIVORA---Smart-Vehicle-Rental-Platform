import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateAuthoritativeQuote, countWeekendDays } from '../src/server/lib/pricing.ts';
import { ValidationError, type PricingRuleRecord, type VehicleRecord } from '../src/server/types.ts';

const vehicle = {
  id: 'vehicle-1',
  categoryId: 'category-1',
  dailyRateLkr: 10000,
  securityDepositLkr: 50000,
} as VehicleRecord;

function promoRule(overrides: Partial<PricingRuleRecord> = {}): PricingRuleRecord {
  return {
    id: 'promo-1',
    name: 'Island Welcome',
    ruleType: 'PROMO',
    categoryId: null,
    locationId: null,
    promoCode: 'ISLAND10',
    minDays: 1,
    discountPercent: 10,
    weekendSurchargePercent: 0,
    seasonalPercent: 0,
    chauffeurDailyLkr: 6500,
    holidayDate: null,
    validFrom: null,
    validTo: null,
    priority: 10,
    isActive: true,
    ...overrides,
  };
}

function quoteWithPromo(params: {
  pickupAt: string;
  dropoffAt: string;
  pickupLocationId?: string;
  rule?: PricingRuleRecord;
}) {
  return calculateAuthoritativeQuote({
    vehicle,
    pickupAt: new Date(params.pickupAt),
    dropoffAt: new Date(params.dropoffAt),
    driverOption: 'SELF_DRIVE',
    selectedExtras: [],
    pricingRules: [params.rule ?? promoRule()],
    pickupLocationId: params.pickupLocationId,
    promoCode: ' island10 ',
  });
}

describe('Sri Lankan rental pricing rules', () => {
  it('counts Saturday in Asia/Colombo even when the UTC date is still Friday', () => {
    assert.equal(countWeekendDays(new Date('2026-12-04T19:00:00.000Z'), 1), 1);
  });

  it('does not treat a Colombo Friday as a weekend because UTC has crossed into Thursday', () => {
    assert.equal(countWeekendDays(new Date('2026-12-03T19:00:00.000Z'), 1), 0);
  });

  it('rejects a promo code restricted to a different pickup location', () => {
    assert.throws(
      () =>
        quoteWithPromo({
          pickupAt: '2026-12-10T04:00:00.000Z',
          dropoffAt: '2026-12-11T04:00:00.000Z',
          pickupLocationId: 'location-b',
          rule: promoRule({ locationId: 'location-a' }),
        }),
      ValidationError
    );
  });

  it('rejects a promo code outside its configured holiday date', () => {
    assert.throws(
      () =>
        quoteWithPromo({
          pickupAt: '2026-12-10T04:00:00.000Z',
          dropoffAt: '2026-12-11T04:00:00.000Z',
          rule: promoRule({ holidayDate: '2026-12-05T00:00:00.000Z' }),
        }),
      ValidationError
    );
  });

  it('applies a promo code when its configured Colombo holiday overlaps the rental', () => {
    const quote = quoteWithPromo({
      pickupAt: '2026-12-04T20:00:00.000Z',
      dropoffAt: '2026-12-05T20:00:00.000Z',
      rule: promoRule({ holidayDate: '2026-12-05T00:00:00.000Z' }),
    });
    assert.equal(quote.promoDiscountLkr, 1000);
  });
});
