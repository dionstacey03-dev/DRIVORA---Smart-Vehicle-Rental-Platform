import type { LoyaltyTier } from '../server/types.ts';

export interface DeliveryRateConfig {
  HUB: number;
  AIRPORT_BIA: number;
  HOTEL: number;
  TOURIST_SPOT: number;
  CUSTOM_ADDRESS: number;
  MEET_AND_GREET_FEE_LKR: number;
}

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

export const HANDOVER_PICKUP_STEPS = [
  { stepNumber: 1, key: 'BOOKING_CONFIRMED', label: 'Booking Verified' },
  { stepNumber: 2, key: 'KYC_ELIGIBILITY_CHECK', label: 'Driver KYC & Licence Verified' },
  { stepNumber: 3, key: 'PAYMENT_VERIFIED', label: 'Payment Cleared' },
  { stepNumber: 4, key: 'DELIVERY_DISPATCH', label: 'Hub / Delivery Allocation Ready' },
  { stepNumber: 5, key: 'DEPOSIT_STATUS', label: 'Security Deposit Recorded' },
  { stepNumber: 6, key: 'PICKUP_INSPECTION', label: 'Digital Pickup Inspection Recorded' },
  { stepNumber: 7, key: 'CUSTOMER_ACK', label: 'Customer Condition Acknowledgement' },
  { stepNumber: 8, key: 'STAFF_ACK', label: 'Staff Inspection Sign-Off' },
  { stepNumber: 9, key: 'KEYS_HANDED_OVER', label: 'Keys Handed Over & Rental Active' },
] as const;

export const HANDOVER_RETURN_STEPS = [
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
] as const;
