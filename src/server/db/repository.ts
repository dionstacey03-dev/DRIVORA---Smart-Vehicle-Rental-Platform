import type {
  AdditionalDriverEntry,
  AssistanceStatus,
  AuditLogRecord,
  AuthUser,
  BookingRecord,
  BookingStatus,
  BusinessAnalyticsReport,
  CategoryRecord,
  ComplianceDocType,
  ComplianceDocumentRecord,
  ComplianceStatus,
  CurrencyDisplayConfig,
  CustomerProfileRecord,
  DeliveryLocationType,
  DeliveryScheduleRecord,
  DeliveryStatus,
  DepositRecordDto,
  DepositStatus,
  DriverOption,
  ExtraRecord,
  FuelType,
  HandoverPhase,
  HandoverRecordDto,
  IncidentCategory,
  IncidentReportRecord,
  IncidentStatus,
  InspectionChecklist,
  InspectionDamageItem,
  InspectionPhotoItem,
  InspectionType,
  InsuranceBusinessConfig,
  ItineraryStop,
  KycStatus,
  LocationRecord,
  LoyaltyAccountRecord,
  LoyaltyTier,
  MaintenanceRecordDto,
  MaintenanceStatus,
  NotificationRecord,
  PartnerApprovalStatus,
  PartnerPayoutRecord,
  PricingRuleRecord,
  ReviewRecord,
  RoadsideAssistanceRecord,
  RoadsideBusinessConfig,
  SavedItineraryRecord,
  TrafficFineRecord,
  TrafficFineStatus,
  TransmissionType,
  UserRole,
  VehicleInspectionRecord,
  VehiclePartnerRecord,
  VehicleRecord,
  VehicleStatus,
} from '../types.ts';
import { AppError } from '../types.ts';
import { isDatabaseConfigured } from './client.ts';
import { PrismaRepository } from './prismaRepository.ts';
import { LocalPreviewRepository } from './localPreviewRepository.ts';

export interface VehicleFilterParams {
  categorySlug?: string;
  locationCode?: string;
  transmission?: TransmissionType;
  fuelType?: FuelType;
  minSeats?: number;
  maxDailyRateLkr?: number;
  search?: string;
  includeInactive?: boolean;
  partnerId?: string;
}

export interface CreateBookingInput {
  userId: string;
  vehicleId: string;
  pickupLocationId: string;
  dropoffLocationId: string;
  pickupAt: Date;
  dropoffAt: Date;
  driverOption: DriverOption;
  extraIds: string[];
  notes?: string;
  promoCode?: string;
  redeemLoyaltyPoints?: number;
  insuranceOptionCode?: string;
  delivery?: {
    locationType: DeliveryLocationType;
    addressLine?: string;
    hotelName?: string;
    flightNumber?: string;
    arrivalAt?: Date;
    instructions?: string;
    meetAndGreet?: boolean;
  };
}

export interface CreateVehicleInput {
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
  categoryId: string;
  locationId: string;
  features: string[];
  description: string;
  isFeatured?: boolean;
  imageUrl?: string;
  imageAlt?: string;
  partnerId?: string;
}

export interface IDrivoraRepository {
  readonly mode: 'neon-postgresql' | 'local-preview-store';

  // Auth & Users
  countAdmins(): Promise<number>;
  findUserById(id: string): Promise<AuthUser | null>;
  findUserWithHashByEmail(email: string): Promise<(AuthUser & { passwordHash: string }) | null>;
  createUser(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    role: UserRole;
  }): Promise<AuthUser>;
  updateUser(id: string, input: { fullName?: string; phone?: string }): Promise<AuthUser>;
  claimFirstAdmin(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    employeeCode: string;
  }): Promise<AuthUser>;
  createSession(input: { userId: string; jti: string; expiresAt: Date }): Promise<void>;
  isSessionActive(jti: string, userId: string): Promise<boolean>;
  revokeSession(jti: string): Promise<void>;
  healthCheck(): Promise<{ categoriesCount: number }>;

  // Customer Profile & Verification
  getCustomerProfile(userId: string): Promise<CustomerProfileRecord | null>;
  listCustomerVerifications(): Promise<Array<{ user: AuthUser; profile: CustomerProfileRecord }>>;
  upsertCustomerProfile(
    userId: string,
    input: Partial<Omit<CustomerProfileRecord, 'id' | 'userId'>>
  ): Promise<CustomerProfileRecord>;
  reviewCustomerKycAdmin(params: {
    customerUserId: string;
    adminUserId: string;
    kycStatus: KycStatus;
    staffNotes?: string;
  }): Promise<CustomerProfileRecord>;
  updateAdditionalDrivers(userId: string, drivers: AdditionalDriverEntry[]): Promise<CustomerProfileRecord>;

  // Catalog & Metadata
  listCategories(): Promise<CategoryRecord[]>;
  listLocations(): Promise<LocationRecord[]>;
  listExtras(): Promise<ExtraRecord[]>;
  listPricingRules(includeInactive?: boolean): Promise<PricingRuleRecord[]>;
  createPricingRule(
    actorUserId: string,
    input: Omit<PricingRuleRecord, 'id'>
  ): Promise<PricingRuleRecord>;
  updatePricingRule(
    actorUserId: string,
    id: string,
    input: Partial<Omit<PricingRuleRecord, 'id'>>
  ): Promise<PricingRuleRecord>;
  deletePricingRule(actorUserId: string, id: string): Promise<void>;
  listVehicles(filters?: VehicleFilterParams): Promise<VehicleRecord[]>;
  getVehicleById(id: string): Promise<VehicleRecord | null>;
  createVehicle(actorUserId: string, input: CreateVehicleInput): Promise<VehicleRecord>;
  updateVehicle(
    actorUserId: string,
    id: string,
    input: Partial<CreateVehicleInput> & { status?: VehicleStatus; isAdminBlocked?: boolean; blockReason?: string | null }
  ): Promise<VehicleRecord>;
  addVehicleImage(
    actorUserId: string,
    vehicleId: string,
    input: { url: string; blobKey?: string; altText: string; isPrimary?: boolean }
  ): Promise<VehicleRecord>;
  deleteVehicle(actorUserId: string, id: string): Promise<void>;

  // Availability & Bookings (Atomic / Concurrency-safe)
  checkAvailability(params: {
    pickupAt: Date;
    dropoffAt: Date;
    vehicleId?: string;
    locationCode?: string;
    categorySlug?: string;
  }): Promise<Array<VehicleRecord & { isAvailableForWindow: boolean }>>;
  listBookingsForUser(userId: string): Promise<BookingRecord[]>;
  listAllBookings(status?: BookingStatus): Promise<BookingRecord[]>;
  getBookingById(id: string): Promise<BookingRecord | null>;
  createBookingAtomic(input: CreateBookingInput): Promise<BookingRecord>;
  cancelBookingAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    reason: string;
  }): Promise<BookingRecord>;
  updateBookingStatusAdmin(params: {
    bookingId: string;
    actorUserId: string;
    status: BookingStatus;
  }): Promise<BookingRecord>;

  // Payments
  listPaymentsForUser(userId: string): Promise<BookingRecord[]>;
  confirmPaymentAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    method: string;
    provider?: string;
  }): Promise<BookingRecord>;

  // Reviews (Verified & Categorized)
  listReviews(vehicleId?: string, includeHidden?: boolean): Promise<ReviewRecord[]>;
  createReview(params: {
    userId: string;
    bookingId: string;
    rating: number;
    ratingCondition?: number;
    ratingCleanliness?: number;
    ratingPickup?: number;
    ratingReturn?: number;
    ratingCommunication?: number;
    title: string;
    comment: string;
    photoBlobKeys?: string[];
  }): Promise<ReviewRecord>;
  moderateReviewAdmin(params: {
    reviewId: string;
    adminUserId: string;
    moderationStatus: 'APPROVED' | 'PENDING' | 'HIDDEN';
    adminResponse?: string;
  }): Promise<ReviewRecord>;

  // Maintenance
  listMaintenance(vehicleId?: string): Promise<MaintenanceRecordDto[]>;
  createMaintenance(
    actorUserId: string,
    input: {
      vehicleId: string;
      category?: string;
      title: string;
      description: string;
      serviceCenter: string;
      technicianName?: string;
      costLkr: number;
      odometerKm: number;
      nextServiceKm?: number;
      nextServiceDueAt?: Date;
      downtimeHours?: number;
      scheduledAt: Date;
      status?: MaintenanceStatus;
    }
  ): Promise<MaintenanceRecordDto>;
  updateMaintenance(
    actorUserId: string,
    id: string,
    input: { status: MaintenanceStatus; completedAt?: Date | null; costLkr?: number; downtimeHours?: number }
  ): Promise<MaintenanceRecordDto>;

  // Module 1: Trust & Safety (Inspections, Handover, Incidents, Roadside, Insurance)
  listInspections(filters?: { bookingId?: string; vehicleId?: string; userId?: string }): Promise<VehicleInspectionRecord[]>;
  getInspectionById(id: string): Promise<VehicleInspectionRecord | null>;
  upsertInspectionAdmin(
    actorUserId: string,
    input: {
      bookingId: string;
      inspectionType: InspectionType;
      odometerKm: number;
      fuelLevelPercent: number;
      conditionChecklist: InspectionChecklist;
      damageRecords: InspectionDamageItem[];
      notes?: string;
      staffAcknowledge?: boolean;
    }
  ): Promise<VehicleInspectionRecord>;
  attachInspectionPhotoAdmin(
    actorUserId: string,
    inspectionId: string,
    photo: InspectionPhotoItem
  ): Promise<VehicleInspectionRecord>;
  acknowledgeInspectionCustomer(params: {
    inspectionId: string;
    customerUserId: string;
    note?: string;
  }): Promise<VehicleInspectionRecord>;

  getBookingHandovers(bookingId: string): Promise<HandoverRecordDto[]>;
  listAllHandovers(): Promise<HandoverRecordDto[]>;
  advanceHandoverStep(params: {
    bookingId: string;
    phase: HandoverPhase;
    stepKey: string;
    actorUserId: string;
    isAdmin: boolean;
    notes?: string;
  }): Promise<HandoverRecordDto>;

  listIncidents(filters?: { userId?: string; bookingId?: string }): Promise<IncidentReportRecord[]>;
  getIncidentById(id: string): Promise<IncidentReportRecord | null>;
  createIncident(
    reporterUserId: string,
    isAdmin: boolean,
    input: {
      bookingId: string;
      category: IncidentCategory;
      locationText: string;
      description: string;
      occurredAt: Date;
    }
  ): Promise<IncidentReportRecord>;
  attachIncidentPhoto(
    actorUserId: string,
    isAdmin: boolean,
    incidentId: string,
    photo: { id: string; blobKey: string; contentType: string; uploadedAt: string }
  ): Promise<IncidentReportRecord>;
  updateIncidentAdmin(
    adminUserId: string,
    incidentId: string,
    input: { status: IncidentStatus; assignedStaffUserId?: string | null; resolutionNotes?: string }
  ): Promise<IncidentReportRecord>;

  listRoadsideRequests(userId?: string): Promise<RoadsideAssistanceRecord[]>;
  createRoadsideRequest(
    userId: string,
    input: {
      bookingId: string;
      issueType: string;
      sharedLocationText?: string;
      sharedLat?: number;
      sharedLng?: number;
      locationOptIn: boolean;
      contactPhone?: string;
      notes?: string;
    }
  ): Promise<RoadsideAssistanceRecord>;
  updateRoadsideRequestAdmin(
    adminUserId: string,
    id: string,
    input: { status: AssistanceStatus; staffNotes?: string }
  ): Promise<RoadsideAssistanceRecord>;

  // Modules 3 & 4: Delivery Scheduling & Tracking
  listDeliveries(userId?: string): Promise<DeliveryScheduleRecord[]>;
  updateDeliveryAdmin(
    adminUserId: string,
    deliveryId: string,
    input: {
      deliveryStatus?: DeliveryStatus;
      assignedStaffUserId?: string | null;
      assignedStaffName?: string | null;
      instructions?: string;
    }
  ): Promise<DeliveryScheduleRecord>;

  // Module 5: Rewards & Loyalty
  getOrCreateLoyaltyAccount(userId: string): Promise<LoyaltyAccountRecord>;
  listAllLoyaltyAccounts(): Promise<Array<LoyaltyAccountRecord & { user?: Pick<AuthUser, 'email' | 'fullName'> }>>;
  applyReferralCode(userId: string, referralCode: string): Promise<LoyaltyAccountRecord>;
  adjustLoyaltyPoints(params: {
    userId: string;
    actorUserId: string;
    deltaPoints: number;
    reason: string;
    referenceKey: string;
    bookingId?: string;
  }): Promise<LoyaltyAccountRecord>;

  // Module 6: Saved Itineraries
  listSavedItineraries(userId: string): Promise<SavedItineraryRecord[]>;
  createSavedItinerary(
    userId: string,
    input: {
      title: string;
      originCity: string;
      destinationCity: string;
      stops: ItineraryStop[];
      recommendedVehicleId?: string | null;
      estimatedDays: number;
      estimatedBudgetLkr: number;
      aiNotes?: string;
    }
  ): Promise<SavedItineraryRecord>;
  deleteSavedItinerary(userId: string, id: string): Promise<void>;

  // Modules 8 & 16: Compliance Documents & Expiry Alerts
  listComplianceDocuments(vehicleId?: string): Promise<ComplianceDocumentRecord[]>;
  getComplianceDocumentById(id: string): Promise<ComplianceDocumentRecord | null>;
  createComplianceDocument(
    actorUserId: string,
    isAdmin: boolean,
    input: {
      vehicleId: string;
      docType: ComplianceDocType;
      title: string;
      referenceNumber?: string;
      blobKey?: string;
      contentType?: string;
      issuedAt?: Date;
      expiresAt: Date;
      renewalNotes?: string;
    }
  ): Promise<ComplianceDocumentRecord>;
  verifyOrRenewComplianceAdmin(
    adminUserId: string,
    id: string,
    input: { status?: ComplianceStatus; expiresAt?: Date; renewalNotes?: string; verify?: boolean }
  ): Promise<ComplianceDocumentRecord>;
  scanComplianceExpiriesAdmin(adminUserId: string, alertWindowDays?: number): Promise<{ checkedCount: number; alertsGenerated: number }>;

  // Module 12: Automated Deposit Ledger
  listDeposits(userId?: string): Promise<DepositRecordDto[]>;
  updateDepositAdmin(
    adminUserId: string,
    bookingId: string,
    input: {
      action: DepositStatus;
      amountLkr?: number;
      deductionReason?: string;
      evidenceInspectionId?: string;
      refundRef?: string;
      note?: string;
    }
  ): Promise<DepositRecordDto>;

  // Module 13: Traffic Fines
  listTrafficFines(filters?: { userId?: string; bookingId?: string }): Promise<TrafficFineRecord[]>;
  getTrafficFineById(id: string): Promise<TrafficFineRecord | null>;
  createTrafficFineAdmin(
    adminUserId: string,
    input: {
      bookingId: string;
      fineRef: string;
      violation: string;
      occurredAt: Date;
      amountLkr: number;
      supportingDocKey?: string;
      supportingDocContentType?: string;
    }
  ): Promise<TrafficFineRecord>;
  disputeTrafficFineCustomer(
    userId: string,
    fineId: string,
    disputeNote: string
  ): Promise<TrafficFineRecord>;
  updateTrafficFineAdmin(
    adminUserId: string,
    fineId: string,
    input: { status: TrafficFineStatus; resolutionNote?: string }
  ): Promise<TrafficFineRecord>;

  // Module 11: Vehicle Partner Portal
  getPartnerByUserId(userId: string): Promise<VehiclePartnerRecord | null>;
  listPartnersAdmin(): Promise<VehiclePartnerRecord[]>;
  applyAsPartner(
    userId: string,
    input: { businessName: string; contactPhone: string; bankAccountSummary?: string }
  ): Promise<VehiclePartnerRecord>;
  updatePartnerApprovalAdmin(
    adminUserId: string,
    partnerId: string,
    input: { approvalStatus: PartnerApprovalStatus; commissionPercent?: number }
  ): Promise<VehiclePartnerRecord>;
  listPartnerVehicles(partnerId: string): Promise<VehicleRecord[]>;
  listPartnerBookings(partnerId: string): Promise<BookingRecord[]>;
  listPartnerPayouts(partnerId?: string): Promise<PartnerPayoutRecord[]>;

  // Module 9 & 17: Business Config & BI Analytics
  getBusinessConfig<T>(key: string, fallback: T): Promise<T>;
  setBusinessConfig(adminUserId: string, key: string, value: unknown): Promise<unknown>;
  getBusinessIntelligenceAnalytics(filters?: {
    from?: Date;
    to?: Date;
    vehicleId?: string;
    locationId?: string;
    status?: BookingStatus;
  }): Promise<BusinessAnalyticsReport>;

  // Notifications & Admin Dashboard
  listNotifications(userId: string): Promise<NotificationRecord[]>;
  markNotificationRead(userId: string, notificationId: string): Promise<void>;
  markAllNotificationsRead(userId: string): Promise<void>;
  getAdminDashboardStats(): Promise<{
    totalRevenueLkr: number;
    confirmedRevenueLkr: number;
    activeBookingsCount: number;
    totalBookingsCount: number;
    fleetTotal: number;
    fleetAvailable: number;
    fleetMaintenance: number;
    utilizationPercent: number;
    openMaintenanceCount: number;
    recentBookings: BookingRecord[];
    recentAuditLogs: AuditLogRecord[];
  }>;
}

export function isProductionRuntime(): boolean {
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

let cachedRepo: IDrivoraRepository | null = null;

export function resetRepositoryCacheForTest(): void {
  cachedRepo = null;
}

export function getRepository(): IDrivoraRepository {
  if (isDatabaseConfigured()) {
    if (!cachedRepo || cachedRepo.mode !== 'neon-postgresql') {
      cachedRepo = new PrismaRepository();
    }
    return cachedRepo;
  }

  if (isProductionRuntime()) {
    throw new AppError(
      503,
      'DATABASE_UNAVAILABLE',
      'DATABASE_URL is not configured for production runtime. Provision Neon PostgreSQL and set DATABASE_URL and DIRECT_URL.'
    );
  }

  if (!cachedRepo || cachedRepo.mode !== 'local-preview-store') {
    cachedRepo = new LocalPreviewRepository();
  }
  return cachedRepo;
}
