export interface RentalPolicyConfig {
  isDraftSample: boolean;
  draftNotice: string;
  agreementVersion: string;
  companyName: string;
  companyRegistration: string;
  headquarters: string;
  supportEmail: string;
  supportPhone: string;
  includedDailyMileageKm: number;
  excessMileageRateLkr: number;
  fuelPolicyTitle: string;
  fuelPolicySummary: string;
  securityDepositSummary: string;
  cancellationPolicySummary: string;
}

export const DEFAULT_RENTAL_POLICY_CONFIG: RentalPolicyConfig = {
  isDraftSample: true,
  draftNotice:
    'DRAFT SAMPLE AGREEMENT — For preview and operational review only. Terms remain a non-binding draft until formally reviewed, approved, and countersigned by the rental company.',
  agreementVersion: 'Policy Schedule 2026.1 (Draft)',
  companyName:
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_COMPANY_NAME) ||
    'DRIVORA Mobility Lanka (Pvt) Ltd',
  companyRegistration:
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_COMPANY_REG) ||
    'Configured upon company onboarding',
  headquarters: '42 Galle Road, Kollupitiya, Colombo 00300, Sri Lanka',
  supportEmail: 'concierge@drivora.lk',
  supportPhone: '+94 11 244 8800',
  includedDailyMileageKm: 200,
  excessMileageRateLkr: 95,
  fuelPolicyTitle: 'Same-to-Same Fuel Policy',
  fuelPolicySummary:
    'Vehicle must be returned with the same fuel level (or battery state of charge for EVs) recorded at handover. Shortfalls are billed at prevailing local station rates plus refueling handling.',
  securityDepositSummary:
    'A refundable security deposit in LKR is held at vehicle handover and released after drop-off inspection confirms no new damage, unpaid tolls, or excess mileage.',
  cancellationPolicySummary:
    'Reservations may be cancelled prior to handover through the customer portal or operations desk. Verified settled payments cancelled before trip start are refunded to the original payment record.',
};

export function formatRentalDuration(pickupIso: string, dropoffIso: string): {
  days: number;
  totalHours: number;
  label: string;
} {
  const start = new Date(pickupIso).getTime();
  const end = new Date(dropoffIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { days: 1, totalHours: 24, label: '1 Day' };
  }
  const totalHours = Math.max(1, Math.round((end - start) / (1000 * 60 * 60)));
  const days = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
  const remHours = totalHours % 24;
  if (totalHours < 24) {
    return { days, totalHours, label: `${days} Billing Day (${totalHours} hrs)` };
  }
  if (remHours === 0) {
    return { days, totalHours, label: `${days} ${days === 1 ? 'Day' : 'Days'} (${totalHours} hrs)` };
  }
  return {
    days,
    totalHours,
    label: `${days} Billing ${days === 1 ? 'Day' : 'Days'} (${Math.floor(totalHours / 24)}d ${remHours}h)`,
  };
}
