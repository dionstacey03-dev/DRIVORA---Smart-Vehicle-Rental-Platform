export type UserRole = 'CUSTOMER' | 'PARTNER' | 'ADMIN';
export type KycStatus =
  | 'UNVERIFIED'
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'REQUIRES_ADDITIONAL_DOCUMENTS';
export type TransmissionType = 'AUTOMATIC' | 'MANUAL';
export type FuelType = 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC';
export type VehicleStatus = 'AVAILABLE' | 'MAINTENANCE' | 'RETIRED';
export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type DriverOption = 'SELF_DRIVE' | 'WITH_CHAUFFEUR';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
export type RefundStatus = 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
export type MaintenanceStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

export type InspectionType = 'PICKUP' | 'RETURN';
export type HandoverPhase = 'PICKUP' | 'RETURN';
export type IncidentCategory =
  | 'ACCIDENT'
  | 'BREAKDOWN'
  | 'FLAT_TYRE'
  | 'MECHANICAL'
  | 'DAMAGE'
  | 'LOST_KEYS'
  | 'THEFT'
  | 'OTHER';
export type IncidentStatus = 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type AssistanceStatus = 'REQUESTED' | 'DISPATCH_PENDING' | 'ASSISTED' | 'RESOLVED' | 'CANCELLED';
export type DeliveryLocationType = 'HUB' | 'AIRPORT_BIA' | 'HOTEL' | 'TOURIST_SPOT' | 'CUSTOM_ADDRESS';
export type DeliveryStatus =
  | 'REQUESTED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'DISPATCHED'
  | 'ARRIVED'
  | 'DELIVERED'
  | 'COLLECTED'
  | 'CANCELLED';
export type LoyaltyTier = 'MEMBER' | 'PLUS' | 'PREMIUM' | 'ELITE';
export type ComplianceDocType =
  | 'INSURANCE'
  | 'REVENUE_LICENCE'
  | 'EMISSION_CERT'
  | 'REGISTRATION'
  | 'PARTNER_AGREEMENT'
  | 'OTHER';
export type ComplianceStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'PENDING_VERIFICATION';
export type DepositStatus =
  | 'REQUIRED'
  | 'COLLECTED'
  | 'HELD'
  | 'RELEASED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  | 'DEDUCTED'
  | 'DISPUTED'
  | 'RECONCILED';
export type TrafficFineStatus =
  | 'RECORDED'
  | 'UNDER_REVIEW'
  | 'CUSTOMER_NOTIFIED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'DISPUTED'
  | 'RESOLVED';
export type PartnerApprovalStatus = 'PENDING_REVIEW' | 'APPROVED' | 'SUSPENDED' | 'REJECTED';
export type PayoutStatus = 'PENDING_PROVIDER_CONFIG' | 'SCHEDULED' | 'PAID' | 'ON_HOLD';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface LocationRecord {
  id: string;
  code: string;
  name: string;
  city: string;
  district: string;
  address: string;
  lat: number;
  lng: number;
  openingHours: string;
  isActive: boolean;
}

export interface VehicleImageRecord {
  id: string;
  vehicleId: string;
  url: string;
  blobKey: string | null;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface VehicleRecord {
  id: string;
  plateNumber: string;
  vin: string;
  make: string;
  model: string;
  year: number;
  transmission: TransmissionType;
  fuelType: FuelType;
  seats: number;
  luggageCapacity: number;
  dailyRateLkr: number;
  securityDepositLkr: number;
  mileageKm: number;
  status: VehicleStatus;
  categoryId: string;
  locationId: string;
  partnerId?: string | null;
  isAdminBlocked?: boolean;
  blockReason?: string | null;
  features: string[];
  description: string;
  isFeatured: boolean;
  category?: CategoryRecord;
  location?: LocationRecord;
  images: VehicleImageRecord[];
  averageRating?: number;
  reviewCount?: number;
  complianceStatus?: ComplianceStatus;
}

export interface ExtraRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  pricePerDayLkr: number;
  isFlatFee: boolean;
  isActive: boolean;
}

export interface PricingRuleRecord {
  id: string;
  name: string;
  ruleType?: string;
  categoryId: string | null;
  locationId?: string | null;
  promoCode?: string | null;
  minDays: number;
  discountPercent: number;
  weekendSurchargePercent: number;
  seasonalPercent?: number;
  chauffeurDailyLkr: number;
  holidayDate?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
  priority?: number;
  isActive: boolean;
}

export interface PriceQuoteBreakdown {
  vehicleId: string;
  days: number;
  dailyRateLkr: number;
  baseAmountLkr: number;
  chauffeurAmountLkr: number;
  extrasAmountLkr: number;
  weekendSurchargeLkr: number;
  seasonalAdjustmentLkr?: number;
  deliveryFeeLkr?: number;
  insuranceAmountLkr?: number;
  promoDiscountLkr?: number;
  loyaltyDiscountLkr?: number;
  discountAmountLkr: number;
  taxAmountLkr: number;
  totalAmountLkr: number;
  depositAmountLkr: number;
  currency: 'LKR';
  appliedRuleName: string | null;
  appliedRuleBreakdown?: string[];
  extras: Array<{
    extraId: string;
    code: string;
    name: string;
    quantity: number;
    unitPriceLkr: number;
    totalPriceLkr: number;
  }>;
}

export interface BookingRecord {
  id: string;
  bookingCode: string;
  userId: string;
  vehicleId: string;
  pickupLocationId: string;
  dropoffLocationId: string;
  pickupAt: string;
  dropoffAt: string;
  status: BookingStatus;
  paymentExpiresAt?: string | null;
  driverOption: DriverOption;
  baseAmountLkr: number;
  extrasAmountLkr: number;
  discountAmountLkr: number;
  taxAmountLkr: number;
  totalAmountLkr: number;
  depositAmountLkr: number;
  promoCode?: string | null;
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountLkr?: number;
  deliveryFeeLkr?: number;
  insuranceOptionCode?: string | null;
  insuranceAmountLkr?: number;
  handoverCompletedAt?: string | null;
  returnedAt?: string | null;
  currency: string;
  notes: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
  vehicle?: VehicleRecord;
  pickupLocation?: LocationRecord;
  dropoffLocation?: LocationRecord;
  user?: Pick<AuthUser, 'id' | 'email' | 'fullName' | 'phone'>;
  extras?: Array<{
    id: string;
    extraId: string;
    name: string;
    code: string;
    quantity: number;
    unitPriceLkr: number;
    totalPriceLkr: number;
  }>;
  payments?: Array<{
    id: string;
    provider: string;
    method: string;
    status: PaymentStatus;
    amountLkr: number;
    transactionRef: string | null;
    paidAt: string | null;
  }>;
  refunds?: Array<{
    id: string;
    amountLkr: number;
    reason: string;
    status: RefundStatus;
    refundRef: string | null;
    processedAt: string | null;
  }>;
  delivery?: DeliveryScheduleRecord | null;
  depositRecord?: DepositRecordDto | null;
}

export interface AdditionalDriverEntry {
  id: string;
  fullName: string;
  nationalityType: 'SRI_LANKAN' | 'FOREIGN';
  nicOrPassport: string;
  driverLicenseNo: string;
  licenseExpiry: string | null;
}

export interface CustomerProfileRecord {
  id: string;
  userId: string;
  nationalityType?: 'SRI_LANKAN' | 'FOREIGN';
  nicOrPassport: string | null;
  driverLicenseNo: string | null;
  licenseExpiry: string | null;
  address: string | null;
  city: string | null;
  emergencyContact: string | null;
  kycStatus: KycStatus;
  licenseDocKey: string | null;
  licenseDocContentType?: string | null;
  nicDocKey?: string | null;
  nicDocContentType?: string | null;
  passportDocKey?: string | null;
  passportDocContentType?: string | null;
  kycStaffNotes?: string | null;
  kycReviewedAt?: string | null;
  additionalDrivers?: AdditionalDriverEntry[];
}

export interface ReviewRecord {
  id: string;
  bookingId: string;
  userId: string;
  vehicleId: string;
  rating: number;
  ratingCondition?: number;
  ratingCleanliness?: number;
  ratingPickup?: number;
  ratingReturn?: number;
  ratingCommunication?: number;
  title: string;
  comment: string;
  isVerified: boolean;
  moderationStatus?: 'APPROVED' | 'PENDING' | 'HIDDEN';
  adminResponse?: string | null;
  photoBlobKeys?: string[];
  createdAt: string;
  authorName: string;
  vehicleName?: string;
}

export interface MaintenanceRecordDto {
  id: string;
  vehicleId: string;
  vehicleName?: string;
  plateNumber?: string;
  category?: string;
  title: string;
  description: string;
  serviceCenter: string;
  technicianName?: string | null;
  costLkr: number;
  odometerKm: number;
  nextServiceKm?: number | null;
  nextServiceDueAt?: string | null;
  downtimeHours?: number;
  scheduledAt: string;
  completedAt: string | null;
  status: MaintenanceStatus;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorName?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: unknown;
  createdAt: string;
}

export interface InspectionPhotoItem {
  id: string;
  section: 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT' | 'INTERIOR' | 'ODOMETER' | 'DAMAGE';
  blobKey: string;
  contentType: string;
  caption?: string;
  uploadedAt: string;
}

export interface InspectionDamageItem {
  id: string;
  section: string;
  severity: 'MINOR' | 'MODERATE' | 'MAJOR';
  description: string;
  isNewAtReturn: boolean;
  estimatedRepairLkr?: number;
}

export interface InspectionChecklist {
  tyresOk: boolean;
  exteriorOk: boolean;
  interiorOk: boolean;
  lightsSignalsOk: boolean;
  accessoriesComplete: boolean;
  cleanlinessOk: boolean;
  spareWheelPresent: boolean;
}

export interface VehicleInspectionRecord {
  id: string;
  bookingId: string;
  vehicleId: string;
  inspectionType: InspectionType;
  inspectorUserId: string;
  customerId: string | null;
  odometerKm: number;
  fuelLevelPercent: number;
  conditionChecklist: InspectionChecklist;
  damageRecords: InspectionDamageItem[];
  notes: string | null;
  photos: InspectionPhotoItem[];
  customerAcknowledgedAt: string | null;
  customerAcknowledgementNote: string | null;
  legalNotice: string;
  staffAcknowledgedAt: string | null;
  createdAt: string;
  updatedAt: string;
  vehicleName?: string;
  bookingCode?: string;
}

export interface HandoverStepEntry {
  stepNumber: number;
  key: string;
  label: string;
  completedAt: string;
  actorUserId: string;
  notes?: string;
}

export interface HandoverRecordDto {
  id: string;
  bookingId: string;
  phase: HandoverPhase;
  currentStep: number;
  stepsCompleted: HandoverStepEntry[];
  staffUserId: string | null;
  kycVerifiedSnapshot: boolean;
  paymentVerifiedSnapshot: boolean;
  pickupInspectionId: string | null;
  returnInspectionId: string | null;
  depositReconciled: boolean;
  customerAcknowledged: boolean;
  staffAcknowledged: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentReportRecord {
  id: string;
  bookingId: string;
  vehicleId: string;
  reporterUserId: string;
  category: IncidentCategory;
  status: IncidentStatus;
  locationText: string;
  description: string;
  occurredAt: string;
  photoBlobKeys: Array<{ id: string; blobKey: string; contentType: string; uploadedAt: string }>;
  assignedStaffUserId: string | null;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  bookingCode?: string;
  vehicleName?: string;
}

export interface RoadsideAssistanceRecord {
  id: string;
  bookingId: string;
  userId: string;
  issueType: string;
  status: AssistanceStatus;
  sharedLocationText: string | null;
  sharedLat: number | null;
  sharedLng: number | null;
  locationOptIn: boolean;
  contactPhone: string | null;
  notes: string | null;
  staffNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  bookingCode?: string;
}

export interface DeliveryScheduleRecord {
  id: string;
  bookingId: string;
  locationType: DeliveryLocationType;
  deliveryStatus: DeliveryStatus;
  addressLine: string | null;
  hotelName: string | null;
  flightNumber: string | null;
  arrivalAt: string | null;
  instructions: string | null;
  meetAndGreet: boolean;
  deliveryFeeLkr: number;
  assignedStaffUserId: string | null;
  assignedStaffName: string | null;
  scheduledAt: string;
  createdAt: string;
  updatedAt: string;
  bookingCode?: string;
  vehicleName?: string;
}

export interface LoyaltyTransactionRecord {
  id: string;
  accountId: string;
  userId: string;
  deltaPoints: number;
  reason: string;
  referenceKey: string;
  bookingId: string | null;
  actorUserId: string | null;
  createdAt: string;
}

export interface LoyaltyAccountRecord {
  id: string;
  userId: string;
  pointsBalance: number;
  lifetimePoints: number;
  tier: LoyaltyTier;
  referralCode: string;
  referredByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  transactions?: LoyaltyTransactionRecord[];
}

export interface ItineraryStop {
  day: number;
  location: string;
  highlights: string;
  accommodationArea: string;
  fuelOrChargeTip: string;
}

export interface SavedItineraryRecord {
  id: string;
  userId: string;
  title: string;
  originCity: string;
  destinationCity: string;
  stops: ItineraryStop[];
  recommendedVehicleId: string | null;
  estimatedDays: number;
  estimatedBudgetLkr: number;
  aiNotes: string | null;
  createdAt: string;
}

export interface ComplianceDocumentRecord {
  id: string;
  vehicleId: string;
  docType: ComplianceDocType;
  title: string;
  referenceNumber: string | null;
  blobKey: string | null;
  contentType: string | null;
  issuedAt: string | null;
  expiresAt: string;
  status: ComplianceStatus;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  renewalNotes: string | null;
  createdAt: string;
  updatedAt: string;
  vehicleName?: string;
  plateNumber?: string;
}

export interface DepositLedgerEvent {
  id: string;
  action: DepositStatus;
  amountLkr: number;
  note: string;
  actorUserId: string;
  createdAt: string;
}

export interface DepositRecordDto {
  id: string;
  bookingId: string;
  userId: string;
  amountLkr: number;
  status: DepositStatus;
  heldAmountLkr: number;
  deductedAmountLkr: number;
  refundedAmountLkr: number;
  paymentRef: string | null;
  refundRef: string | null;
  deductionReason: string | null;
  evidenceInspectionId: string | null;
  events: DepositLedgerEvent[];
  createdAt: string;
  updatedAt: string;
  bookingCode?: string;
}

export interface TrafficFineRecord {
  id: string;
  bookingId: string;
  vehicleId: string;
  userId: string;
  fineRef: string;
  violation: string;
  occurredAt: string;
  amountLkr: number;
  status: TrafficFineStatus;
  supportingDocKey: string | null;
  supportingDocContentType: string | null;
  customerDisputeNote: string | null;
  disputedAt: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  bookingCode?: string;
  vehicleName?: string;
}

export interface VehiclePartnerRecord {
  id: string;
  userId: string;
  businessName: string;
  contactPhone: string;
  bankAccountSummary: string | null;
  approvalStatus: PartnerApprovalStatus;
  commissionPercent: number;
  approvedByUserId: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  ownerName?: string;
  ownerEmail?: string;
  vehicleCount?: number;
}

export interface PartnerPayoutRecord {
  id: string;
  partnerId: string;
  bookingId: string;
  grossAmountLkr: number;
  commissionLkr: number;
  netPayoutLkr: number;
  status: PayoutStatus;
  payoutRef: string | null;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
  bookingCode?: string;
}

export interface InsurancePlanConfig {
  code: string;
  name: string;
  dailyFeeLkr: number;
  excessLkr: number;
  depositReductionLkr: number;
  inclusions: string[];
  exclusions: string[];
  claimSteps: string[];
}

export interface InsuranceBusinessConfig {
  isCompanyApproved: boolean;
  draftNotice: string;
  plans: InsurancePlanConfig[];
}

export interface RoadsideBusinessConfig {
  configured: boolean;
  dispatchNotice: string;
  emergencyGuidance: string;
  companySupportEmail: string;
  companySupportPhone: string | null;
  responseWindowNote: string;
}

export interface CurrencyDisplayConfig {
  baseCurrency: 'LKR';
  ratesConfigured: boolean;
  providerName: string;
  updatedAt: string | null;
  ratesFromLkr: Partial<Record<'USD' | 'EUR' | 'GBP', number>>;
}

export interface BusinessAnalyticsReport {
  generatedAt: string;
  grossBookingRevenueLkr: number;
  confirmedRentalRevenueLkr: number;
  depositsHeldLkr: number;
  depositsDeductedLkr: number;
  refundsProcessedLkr: number;
  maintenanceExpenseLkr: number;
  netOperatingEstimateLkr: number;
  totalBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  cancellationRatePercent: number;
  averageBookingValueLkr: number;
  monthlySeries: Array<{ month: string; revenueLkr: number; expensesLkr: number; bookingsCount: number }>;
  vehiclePerformance: Array<{
    vehicleId: string;
    name: string;
    plateNumber: string;
    bookingsCount: number;
    revenueLkr: number;
    maintenanceLkr: number;
  }>;
  locationPerformance: Array<{
    locationId: string;
    code: string;
    city: string;
    bookingsCount: number;
    revenueLkr: number;
  }>;
}
