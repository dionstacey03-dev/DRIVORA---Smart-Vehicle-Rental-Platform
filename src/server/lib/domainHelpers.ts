import type {
  BookingRecord,
  BookingStatus,
  BusinessAnalyticsReport,
  ComplianceDocumentRecord,
  ComplianceStatus,
  CurrencyDisplayConfig,
  DepositRecordDto,
  InsuranceBusinessConfig,
  LocationRecord,
  LoyaltyTier,
  MaintenanceRecordDto,
  PartnerApprovalStatus,
  RoadsideBusinessConfig,
  VehicleRecord,
} from '../types.ts';
import { DEFAULT_DELIVERY_RATES, type DeliveryRateConfig } from './pricing.ts';

export const LEGAL_ACKNOWLEDGEMENT_NOTICE =
  'Acknowledgment records condition visibility only and is not a legally binding electronic signature.';

export interface LoyaltyConfig {
  pointsPer1000Lkr: number;
  pointValueLkr: number;
  referralBonusPoints: number;
  tiers: Array<{
    tier: LoyaltyTier;
    label: string;
    minLifetimePoints: number;
    earnMultiplier: number;
  }>;
}

export interface EligibilityChecklistConfig {
  SRI_LANKAN: string[];
  FOREIGN: string[];
}

export const DEFAULT_INSURANCE_CONFIG: InsuranceBusinessConfig = {
  isCompanyApproved: false,
  draftNotice:
    'Draft Protection Policy — Pending formal approval and underwriting sign-off by DRIVORA Mobility (Pvt) Ltd.',
  plans: [
    {
      code: 'BASIC_THIRD_PARTY',
      name: 'Standard Sri Lanka Statutory Coverage',
      dailyFeeLkr: 0,
      excessLkr: 75000,
      depositReductionLkr: 0,
      inclusions: [
        'Third-party bodily injury & property statutory limits',
        'Standard road accident reporting',
      ],
      exclusions: [
        'Underbody, tyre sidewall, and flood immersion outside paved roads',
        'Unlisted drivers',
      ],
      claimSteps: [
        'Ensure occupant safety and contact 119 / Sri Lanka Police if required',
        'Submit incident report in DRIVORA portal within 2 hours',
        'Provide inspection & police report reference',
      ],
    },
    {
      code: 'COMPREHENSIVE_PLUS',
      name: 'Reduced-Excess Island Shield (Draft)',
      dailyFeeLkr: 2400,
      excessLkr: 25000,
      depositReductionLkr: 15000,
      inclusions: [
        'Collision damage excess capped at LKR 25,000',
        'Windscreen & minor glass cover',
      ],
      exclusions: ['Off-road safari misuse or DUI violations', 'Lost smart keys'],
      claimSteps: [
        'Log incident & upload scene photos in DRIVORA portal',
        'Await claims coordinator assessment',
      ],
    },
  ],
};

export const DEFAULT_ROADSIDE_CONFIG: RoadsideBusinessConfig = {
  configured: false,
  dispatchNotice:
    'External live 24/7 dispatch phone integration is not yet configured. Requests are logged to DRIVORA Fleet Operations.',
  emergencyGuidance:
    'For life-threatening emergencies in Sri Lanka dial Police (119) or Ambulance (1990).',
  companySupportEmail: 'support@drivora.lk',
  companySupportPhone: null,
  responseWindowNote: 'Operations staff review requests inline during active service hours.',
};

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  pointsPer1000Lkr: 10,
  pointValueLkr: 25,
  referralBonusPoints: 250,
  tiers: [
    { tier: 'MEMBER', label: 'DRIVORA Member', minLifetimePoints: 0, earnMultiplier: 1.0 },
    { tier: 'PLUS', label: 'DRIVORA Plus', minLifetimePoints: 500, earnMultiplier: 1.2 },
    { tier: 'PREMIUM', label: 'DRIVORA Premium', minLifetimePoints: 1500, earnMultiplier: 1.5 },
    { tier: 'ELITE', label: 'DRIVORA Elite', minLifetimePoints: 3500, earnMultiplier: 2.0 },
  ],
};

export const DEFAULT_ELIGIBILITY_CONFIG: EligibilityChecklistConfig = {
  SRI_LANKAN: [
    'Valid Sri Lanka Driving Licence (DMT)',
    'National Identity Card (NIC) or Passport',
    'Local emergency contact',
  ],
  FOREIGN: [
    'Valid Home Country Licence + AAC/IAA International Driving Permit (IDP)',
    'Valid Passport + Sri Lanka entry stamp/visa page',
    'Local hotel or Sri Lanka contact',
  ],
};

export const DEFAULT_CURRENCY_CONFIG: CurrencyDisplayConfig = {
  baseCurrency: 'LKR',
  ratesConfigured: false,
  providerName: 'Unconfigured',
  updatedAt: null,
  ratesFromLkr: {},
};

export const DEFAULT_BUSINESS_CONFIGS: {
  insurance: InsuranceBusinessConfig;
  roadside: RoadsideBusinessConfig;
  deliveryRates: DeliveryRateConfig;
  loyalty: LoyaltyConfig;
  eligibility: EligibilityChecklistConfig;
  currency: CurrencyDisplayConfig;
} = {
  insurance: DEFAULT_INSURANCE_CONFIG,
  roadside: DEFAULT_ROADSIDE_CONFIG,
  deliveryRates: DEFAULT_DELIVERY_RATES,
  loyalty: DEFAULT_LOYALTY_CONFIG,
  eligibility: DEFAULT_ELIGIBILITY_CONFIG,
  currency: DEFAULT_CURRENCY_CONFIG,
};

export const PICKUP_HANDOVER_STEPS: ReadonlyArray<{ stepNumber: number; key: string; label: string }> = [
  { stepNumber: 1, key: 'BOOKING_CONFIRMED', label: 'Booking Verified' },
  { stepNumber: 2, key: 'KYC_ELIGIBILITY_CHECK', label: 'Driver KYC & Licence Verified' },
  { stepNumber: 3, key: 'PAYMENT_VERIFIED', label: 'Payment Cleared' },
  { stepNumber: 4, key: 'DELIVERY_DISPATCH', label: 'Hub / Delivery Allocation Ready' },
  { stepNumber: 5, key: 'DEPOSIT_STATUS', label: 'Security Deposit Recorded' },
  { stepNumber: 6, key: 'PICKUP_INSPECTION', label: 'Digital Pickup Inspection Recorded' },
  { stepNumber: 7, key: 'CUSTOMER_ACK', label: 'Customer Condition Acknowledgement' },
  { stepNumber: 8, key: 'STAFF_ACK', label: 'Staff Inspection Sign-Off' },
  { stepNumber: 9, key: 'KEYS_HANDED_OVER', label: 'Keys Handed Over & Rental Active' },
];

export const RETURN_HANDOVER_STEPS: ReadonlyArray<{ stepNumber: number; key: string; label: string }> = [
  { stepNumber: 1, key: 'RETURN_ARRIVAL', label: 'Vehicle Returned at Hub / Drop Point' },
  { stepNumber: 2, key: 'ODOMETER_FUEL_RECORDED', label: 'Return Odometer & Fuel Recorded' },
  { stepNumber: 3, key: 'RETURN_INSPECTION', label: 'Digital Return Inspection Completed' },
  { stepNumber: 4, key: 'DAMAGE_COMPARISON', label: 'Pickup vs Return Condition Comparison' },
  { stepNumber: 5, key: 'CUSTOMER_ACK', label: 'Customer Return Acknowledgement' },
  { stepNumber: 6, key: 'STAFF_ACK', label: 'Staff Return Sign-Off' },
  { stepNumber: 7, key: 'EXTRAS_FINES_CHECK', label: 'Extras & Traffic Fine Review' },
  { stepNumber: 8, key: 'DEPOSIT_RECONCILED', label: 'Security Deposit Reconciled' },
  { stepNumber: 9, key: 'VEHICLE_READY_CHECK', label: 'Fleet Readiness Status Updated' },
  { stepNumber: 10, key: 'RENTAL_CLOSED', label: 'Rental Completed & Closed' },
];

export function computeComplianceStatus(
  expiresAt: Date | string,
  now: Date = new Date(),
  alertWindowDays = 30
): ComplianceStatus {
  const expMs = new Date(expiresAt).getTime();
  const nowMs = now.getTime();
  if (Number.isNaN(expMs) || expMs <= nowMs) {
    return 'EXPIRED';
  }
  const thresholdMs = nowMs + alertWindowDays * 86400000;
  if (expMs <= thresholdMs) {
    return 'EXPIRING_SOON';
  }
  return 'VALID';
}

export function evaluateVehicleBookability(params: {
  vehicle: Pick<VehicleRecord, 'id' | 'status' | 'isAdminBlocked' | 'partnerId'>;
  complianceDocs: Array<Pick<ComplianceDocumentRecord, 'vehicleId' | 'status' | 'expiresAt'>>;
  partnerApprovalStatus?: PartnerApprovalStatus | null;
  now?: Date;
}): { bookable: boolean; reason?: string; aggregateCompliance: ComplianceStatus } {
  const now = params.now ?? new Date();
  if (params.vehicle.status !== 'AVAILABLE') {
    return {
      bookable: false,
      reason: `Vehicle is in ${params.vehicle.status} status.`,
      aggregateCompliance: 'VALID',
    };
  }
  if (params.vehicle.isAdminBlocked) {
    return {
      bookable: false,
      reason: 'Vehicle has been blocked by fleet operations.',
      aggregateCompliance: 'VALID',
    };
  }
  if (params.vehicle.partnerId && params.partnerApprovalStatus && params.partnerApprovalStatus !== 'APPROVED') {
    return {
      bookable: false,
      reason: 'Partner account is not approved for active rental.',
      aggregateCompliance: 'PENDING_VERIFICATION',
    };
  }

  const docs = params.complianceDocs.filter((d) => d.vehicleId === params.vehicle.id);
  let hasExpired = false;
  let hasExpiringSoon = false;
  let hasPending = false;

  for (const doc of docs) {
    const computed = computeComplianceStatus(doc.expiresAt, now);
    if (doc.status === 'EXPIRED' || computed === 'EXPIRED') {
      hasExpired = true;
    } else if (doc.status === 'PENDING_VERIFICATION') {
      hasPending = true;
    } else if (doc.status === 'EXPIRING_SOON' || computed === 'EXPIRING_SOON') {
      hasExpiringSoon = true;
    }
  }

  if (hasExpired) {
    return {
      bookable: false,
      reason: 'Vehicle has an expired mandatory compliance document.',
      aggregateCompliance: 'EXPIRED',
    };
  }

  const aggregateCompliance: ComplianceStatus = hasExpiringSoon
    ? 'EXPIRING_SOON'
    : hasPending
      ? 'PENDING_VERIFICATION'
      : 'VALID';

  return { bookable: true, aggregateCompliance };
}

export function computeLoyaltyTier(
  lifetimePoints: number,
  tiers: LoyaltyConfig['tiers'] = DEFAULT_LOYALTY_CONFIG.tiers
): { tier: LoyaltyTier; earnMultiplier: number } {
  const sorted = [...tiers].sort((a, b) => b.minLifetimePoints - a.minLifetimePoints);
  const match = sorted.find((t) => lifetimePoints >= t.minLifetimePoints) ?? {
    tier: 'MEMBER' as LoyaltyTier,
    earnMultiplier: 1.0,
  };
  return { tier: match.tier, earnMultiplier: match.earnMultiplier };
}

export function computeBiAnalyticsFromRecords(params: {
  bookings: BookingRecord[];
  deposits: DepositRecordDto[];
  maintenance: MaintenanceRecordDto[];
  vehicles: VehicleRecord[];
  locations: LocationRecord[];
  filters?: {
    from?: Date;
    to?: Date;
    vehicleId?: string;
    locationId?: string;
    status?: BookingStatus;
  };
}): BusinessAnalyticsReport {
  const filters = params.filters ?? {};
  const fromMs = filters.from?.getTime();
  const toMs = filters.to?.getTime();

  const bookings = params.bookings.filter((b) => {
    const createdMs = new Date(b.createdAt).getTime();
    if (fromMs !== undefined && createdMs < fromMs) return false;
    if (toMs !== undefined && createdMs > toMs) return false;
    if (filters.vehicleId && b.vehicleId !== filters.vehicleId) return false;
    if (filters.locationId && b.pickupLocationId !== filters.locationId) return false;
    if (filters.status && b.status !== filters.status) return false;
    return true;
  });

  const nonCancelled = bookings.filter((b) => b.status !== 'CANCELLED');
  const confirmedOrLater = bookings.filter((b) =>
    ['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(b.status)
  );
  const completedBookings = bookings.filter((b) => b.status === 'COMPLETED').length;
  const cancelledBookings = bookings.filter((b) => b.status === 'CANCELLED').length;

  const grossBookingRevenueLkr = nonCancelled.reduce((sum, b) => sum + b.totalAmountLkr, 0);
  const confirmedRentalRevenueLkr = confirmedOrLater.reduce((sum, b) => sum + b.totalAmountLkr, 0);

  const bookingIds = new Set(bookings.map((b) => b.id));
  const filteredDeposits = params.deposits.filter((d) => bookingIds.has(d.bookingId));
  const depositsHeldLkr = filteredDeposits
    .filter((d) => ['COLLECTED', 'HELD', 'DISPUTED'].includes(d.status))
    .reduce((sum, d) => sum + d.heldAmountLkr, 0);
  const depositsDeductedLkr = filteredDeposits.reduce((sum, d) => sum + d.deductedAmountLkr, 0);

  const refundsProcessedLkr = bookings.reduce(
    (sum, b) =>
      sum +
      (b.refunds ?? [])
        .filter((r) => r.status === 'PROCESSED')
        .reduce((s, r) => s + r.amountLkr, 0),
    0
  );

  const maintenanceFiltered = params.maintenance.filter((m) => {
    if (filters.vehicleId && m.vehicleId !== filters.vehicleId) return false;
    const mMs = new Date(m.scheduledAt).getTime();
    if (fromMs !== undefined && mMs < fromMs) return false;
    if (toMs !== undefined && mMs > toMs) return false;
    return true;
  });
  const maintenanceExpenseLkr = maintenanceFiltered.reduce((sum, m) => sum + m.costLkr, 0);

  const netOperatingEstimateLkr =
    confirmedRentalRevenueLkr + depositsDeductedLkr - refundsProcessedLkr - maintenanceExpenseLkr;

  const totalBookings = bookings.length;
  const cancellationRatePercent =
    totalBookings > 0 ? Math.round((cancelledBookings / totalBookings) * 1000) / 10 : 0;
  const averageBookingValueLkr =
    nonCancelled.length > 0 ? Math.round(grossBookingRevenueLkr / nonCancelled.length) : 0;

  // Monthly aggregation (YYYY-MM)
  const monthMap = new Map<string, { revenueLkr: number; expensesLkr: number; bookingsCount: number }>();
  for (const b of bookings) {
    const month = new Date(b.createdAt).toISOString().slice(0, 7);
    const entry = monthMap.get(month) ?? { revenueLkr: 0, expensesLkr: 0, bookingsCount: 0 };
    entry.bookingsCount += 1;
    if (['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(b.status)) {
      entry.revenueLkr += b.totalAmountLkr;
    }
    monthMap.set(month, entry);
  }
  for (const m of maintenanceFiltered) {
    const month = new Date(m.scheduledAt).toISOString().slice(0, 7);
    const entry = monthMap.get(month) ?? { revenueLkr: 0, expensesLkr: 0, bookingsCount: 0 };
    entry.expensesLkr += m.costLkr;
    monthMap.set(month, entry);
  }
  const monthlySeries = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({ month, ...v }));

  // Vehicle performance
  const vehiclePerformance = params.vehicles
    .filter((v) => v.status !== 'RETIRED' && (!filters.vehicleId || v.id === filters.vehicleId))
    .map((v) => {
      const vBookings = bookings.filter((b) => b.vehicleId === v.id && b.status !== 'CANCELLED');
      const vMaint = maintenanceFiltered.filter((m) => m.vehicleId === v.id);
      return {
        vehicleId: v.id,
        name: `${v.make} ${v.model}`,
        plateNumber: v.plateNumber,
        bookingsCount: vBookings.length,
        revenueLkr: vBookings.reduce((s, b) => s + b.totalAmountLkr, 0),
        maintenanceLkr: vMaint.reduce((s, m) => s + m.costLkr, 0),
      };
    })
    .sort((a, b) => b.revenueLkr - a.revenueLkr);

  // Location performance
  const locationPerformance = params.locations
    .filter((l) => !filters.locationId || l.id === filters.locationId)
    .map((l) => {
      const lBookings = bookings.filter(
        (b) => b.pickupLocationId === l.id && b.status !== 'CANCELLED'
      );
      return {
        locationId: l.id,
        code: l.code,
        city: l.city,
        bookingsCount: lBookings.length,
        revenueLkr: lBookings.reduce((s, b) => s + b.totalAmountLkr, 0),
      };
    })
    .sort((a, b) => b.revenueLkr - a.revenueLkr);

  return {
    generatedAt: new Date().toISOString(),
    grossBookingRevenueLkr,
    confirmedRentalRevenueLkr,
    depositsHeldLkr,
    depositsDeductedLkr,
    refundsProcessedLkr,
    maintenanceExpenseLkr,
    netOperatingEstimateLkr,
    totalBookings,
    completedBookings,
    cancelledBookings,
    cancellationRatePercent,
    averageBookingValueLkr,
    monthlySeries,
    vehiclePerformance,
    locationPerformance,
  };
}
