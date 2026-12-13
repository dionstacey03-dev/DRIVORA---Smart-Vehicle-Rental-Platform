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
  HandoverPhase,
  HandoverRecordDto,
  IncidentCategory,
  IncidentReportRecord,
  IncidentStatus,
  InspectionChecklist,
  InspectionDamageItem,
  InspectionType,
  InsuranceBusinessConfig,
  ItineraryStop,
  KycStatus,
  LocationRecord,
  LoyaltyAccountRecord,
  MaintenanceRecordDto,
  MaintenanceStatus,
  NotificationRecord,
  PartnerApprovalStatus,
  PartnerPayoutRecord,
  PriceQuoteBreakdown,
  PricingRuleRecord,
  ReviewRecord,
  RoadsideAssistanceRecord,
  RoadsideBusinessConfig,
  SavedItineraryRecord,
  TrafficFineRecord,
  TrafficFineStatus,
  VehicleInspectionRecord,
  VehiclePartnerRecord,
  VehicleRecord,
  VehicleStatus,
} from '../server/types.ts';
import type { DeliveryRateConfig, LoyaltyConfig, EligibilityChecklistConfig } from './domainClientTypes.ts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

// Session Bearer token held strictly in memory (never localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  headers.set('X-Requested-With', 'DRIVORA-SPA');

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    const code = payload?.error?.code || 'REQUEST_FAILED';
    const message = payload?.error?.message || `Request failed with status ${response.status}`;
    throw new ApiClientError(response.status, code, message);
  }

  return payload.data as T;
}

export async function fetchPrivateAssetBlobUrl(apiPath: string): Promise<{ url: string; contentType: string }> {
  const headers = new Headers();
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  headers.set('X-Requested-With', 'DRIVORA-SPA');

  const response = await fetch(`${API_BASE}${apiPath}`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiClientError(
      response.status,
      payload?.error?.code || 'ASSET_FETCH_FAILED',
      payload?.error?.message || 'Unable to load private document.'
    );
  }
  const blob = await response.blob();
  const contentType = response.headers.get('content-type') || blob.type || 'application/octet-stream';
  return { url: URL.createObjectURL(blob), contentType };
}

export const api = {
  health: () =>
    request<{
      service: string;
      region: string;
      databaseMode: string;
      neonConfigured: boolean;
      geminiConfigured: boolean;
      blobConfigured: boolean;
      latencyMs: number;
    }>('/api/health'),

  // Auth
  me: () => request<{ user: AuthUser | null }>('/api/auth/me'),
  bootstrapStatus: () =>
    request<{ adminClaimed: boolean; requiresSecret: boolean; bootstrapEnabled: boolean }>('/api/auth/bootstrap-status'),
  bootstrapAdmin: (body: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    bootstrapSecret?: string;
  }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  register: (body: { email: string; password: string; fullName: string; phone?: string }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  logout: () => request<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Catalog & Availability
  getMeta: () =>
    request<{
      categories: CategoryRecord[];
      locations: LocationRecord[];
      extras: ExtraRecord[];
      pricingRules: PricingRuleRecord[];
      insuranceConfig?: InsuranceBusinessConfig;
      deliveryRates?: DeliveryRateConfig;
    }>('/api/vehicles/meta'),
  listVehicles: (params?: { category?: string; location?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set('category', params.category);
    if (params?.location) qs.set('location', params.location);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<VehicleRecord[]>(`/api/vehicles${suffix}`);
  },
  getVehicle: (id: string) => request<VehicleRecord & { reviews: ReviewRecord[] }>(`/api/vehicles/${id}`),
  checkAvailability: (params: {
    pickupAt: string;
    dropoffAt: string;
    location?: string;
    category?: string;
    vehicleId?: string;
  }) => {
    const qs = new URLSearchParams({
      pickupAt: params.pickupAt,
      dropoffAt: params.dropoffAt,
    });
    if (params.location) qs.set('location', params.location);
    if (params.category) qs.set('category', params.category);
    if (params.vehicleId) qs.set('vehicleId', params.vehicleId);
    return request<Array<VehicleRecord & { isAvailableForWindow: boolean }>>(`/api/availability?${qs.toString()}`);
  },
  getQuote: (body: {
    vehicleId: string;
    pickupAt: string;
    dropoffAt: string;
    driverOption: DriverOption;
    extraIds: string[];
    pickupLocationId?: string;
    promoCode?: string;
    redeemLoyaltyPoints?: number;
    insuranceOptionCode?: string;
    delivery?: { locationType: DeliveryLocationType; meetAndGreet?: boolean };
  }) =>
    request<PriceQuoteBreakdown>('/api/pricing/quote', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Bookings & Payments
  listMyBookings: () => request<BookingRecord[]>('/api/bookings'),
  createBooking: (body: {
    vehicleId: string;
    pickupLocationId: string;
    dropoffLocationId: string;
    pickupAt: string;
    dropoffAt: string;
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
      arrivalAt?: string;
      instructions?: string;
      meetAndGreet?: boolean;
    };
  }) =>
    request<BookingRecord>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  cancelBooking: (id: string, reason: string) =>
    request<BookingRecord>(`/api/bookings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  confirmPayment: (body: { bookingId: string; method: 'CARD' | 'LANKAQR' | 'BANK_TRANSFER' }) =>
    request<BookingRecord>('/api/payments/confirm', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createPayHereCheckout: (bookingId: string) =>
    request<{ action: string; fields: Record<string, string> }>('/api/payments/payhere/checkout', {
      method: 'POST',
      body: JSON.stringify({ bookingId }),
    }),

  // Customer Profile, Multi-Doc KYC & Verification
  getCustomerProfile: () => request<CustomerProfileRecord | null>('/api/customers/profile'),
  updateCustomerProfile: (body: {
    nationalityType?: 'SRI_LANKAN' | 'FOREIGN';
    nicOrPassport?: string;
    driverLicenseNo?: string;
    licenseExpiry?: string;
    address?: string;
    city?: string;
    emergencyContact?: string;
  }) =>
    request<CustomerProfileRecord>('/api/customers/profile', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  updateAdditionalDrivers: (drivers: AdditionalDriverEntry[]) =>
    request<CustomerProfileRecord>('/api/customers/additional-drivers', {
      method: 'PUT',
      body: JSON.stringify({ drivers }),
    }),
  uploadPrivateDocument: (body: {
    docCategory?: 'LICENSE' | 'NIC' | 'PASSPORT';
    filename: string;
    contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
    dataBase64: string;
  }) =>
    request<{ profile: CustomerProfileRecord; docCategory?: string; storageProvider: string; isPrivate: boolean }>(
      '/api/customers/documents',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
  getVerificationChecklists: () => request<EligibilityChecklistConfig>('/api/verification/checklists'),

  // Reviews & Notifications
  listReviews: (includeHidden = false) =>
    request<ReviewRecord[]>(`/api/reviews${includeHidden ? '?includeHidden=true' : ''}`),
  createReview: (body: {
    bookingId: string;
    rating: number;
    ratingCondition?: number;
    ratingCleanliness?: number;
    ratingPickup?: number;
    ratingReturn?: number;
    ratingCommunication?: number;
    title: string;
    comment: string;
  }) =>
    request<ReviewRecord>('/api/reviews', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listNotifications: () => request<NotificationRecord[]>('/api/notifications'),
  markNotificationRead: (id: string) =>
    request<{ read: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ readAll: boolean }>('/api/notifications/read-all', { method: 'POST' }),

  // AI Concierge & Trip Planner
  aiChat: (body: {
    message: string;
    pickupAt?: string;
    dropoffAt?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) =>
    request<{ reply: string; suggestedVehicles: VehicleRecord[] }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiRecommend: (body: {
    tripSummary: string;
    passengers: number;
    luggageCount: number;
    routeRegion?: string;
    pickupAt?: string;
    dropoffAt?: string;
  }) =>
    request<{
      summary: string;
      recommendations: Array<{
        vehicleId: string;
        fitReason: string;
        routeTip: string;
        vehicle: VehicleRecord;
      }>;
    }>('/api/ai/recommendations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiTripPlanner: (body: {
    originCity: string;
    destinationCity: string;
    days: number;
    passengers: number;
    preferences?: string;
    maxDailyRateLkr?: number;
    pickupAt?: string;
    dropoffAt?: string;
  }) =>
    request<{
      title: string;
      originCity: string;
      destinationCity: string;
      estimatedDays: number;
      estimatedBudgetLkr: number;
      aiNotes: string;
      aiDisclaimer: string;
      recommendedVehicleId: string | null;
      recommendedVehicle: VehicleRecord | null;
      stops: ItineraryStop[];
    }>('/api/ai/trip-planner', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listItineraries: () => request<SavedItineraryRecord[]>('/api/itineraries'),
  saveItinerary: (body: {
    title: string;
    originCity: string;
    destinationCity: string;
    recommendedVehicleId?: string | null;
    estimatedDays: number;
    estimatedBudgetLkr: number;
    aiNotes?: string;
    stops: ItineraryStop[];
  }) =>
    request<SavedItineraryRecord>('/api/itineraries', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteItinerary: (id: string) =>
    request<{ deleted: boolean }>(`/api/itineraries/${id}`, { method: 'DELETE' }),

  // Trust & Safety: Inspections, Handover, Incidents, Roadside, Insurance
  listInspections: (params?: { bookingId?: string; vehicleId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.bookingId) qs.set('bookingId', params.bookingId);
    if (params?.vehicleId) qs.set('vehicleId', params.vehicleId);
    return request<VehicleInspectionRecord[]>(`/api/inspections${qs.toString() ? `?${qs}` : ''}`);
  },
  upsertInspection: (body: {
    bookingId: string;
    inspectionType: InspectionType;
    odometerKm: number;
    fuelLevelPercent: number;
    conditionChecklist: InspectionChecklist;
    damageRecords: InspectionDamageItem[];
    notes?: string;
    staffAcknowledge?: boolean;
  }) =>
    request<VehicleInspectionRecord>('/api/inspections', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  uploadInspectionPhoto: (
    inspectionId: string,
    body: {
      section: 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT' | 'INTERIOR' | 'ODOMETER' | 'DAMAGE';
      filename: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp';
      dataBase64: string;
      caption?: string;
    }
  ) =>
    request<VehicleInspectionRecord>(`/api/inspections/${inspectionId}/photos`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  acknowledgeInspection: (inspectionId: string, note?: string) =>
    request<VehicleInspectionRecord>(`/api/inspections/${inspectionId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  listAllHandovers: () => request<HandoverRecordDto[]>('/api/handover'),
  getBookingHandovers: (bookingId: string) => request<HandoverRecordDto[]>(`/api/handover/booking/${bookingId}`),
  advanceHandoverStep: (body: {
    bookingId: string;
    phase: HandoverPhase;
    stepKey: string;
    notes?: string;
  }) =>
    request<HandoverRecordDto>('/api/handover/advance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listIncidents: (bookingId?: string) =>
    request<IncidentReportRecord[]>(`/api/incidents${bookingId ? `?bookingId=${encodeURIComponent(bookingId)}` : ''}`),
  createIncident: (body: {
    bookingId: string;
    category: IncidentCategory;
    locationText: string;
    description: string;
    occurredAt?: string;
  }) =>
    request<IncidentReportRecord>('/api/incidents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  uploadIncidentPhoto: (
    incidentId: string,
    body: {
      filename: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp';
      dataBase64: string;
    }
  ) =>
    request<IncidentReportRecord>(`/api/incidents/${incidentId}/photos`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateIncidentAdmin: (
    incidentId: string,
    body: { status: IncidentStatus; assignedStaffUserId?: string | null; resolutionNotes?: string }
  ) =>
    request<IncidentReportRecord>(`/api/incidents/${incidentId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getRoadsideConfig: () => request<RoadsideBusinessConfig>('/api/roadside/config'),
  listRoadside: () => request<RoadsideAssistanceRecord[]>('/api/roadside'),
  createRoadside: (body: {
    bookingId: string;
    issueType: string;
    locationOptIn: boolean;
    sharedLocationText?: string;
    sharedLat?: number;
    sharedLng?: number;
    contactPhone?: string;
    notes?: string;
  }) =>
    request<RoadsideAssistanceRecord>('/api/roadside', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateRoadsideAdmin: (id: string, body: { status: AssistanceStatus; staffNotes?: string }) =>
    request<RoadsideAssistanceRecord>(`/api/roadside/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getInsuranceConfig: () => request<InsuranceBusinessConfig>('/api/insurance'),

  // Deliveries, Rewards, Deposits, Fines, Currency
  listDeliveries: () => request<DeliveryScheduleRecord[]>('/api/deliveries'),
  updateDeliveryAdmin: (
    deliveryId: string,
    body: {
      deliveryStatus?: DeliveryStatus;
      assignedStaffUserId?: string | null;
      assignedStaffName?: string | null;
      instructions?: string;
    }
  ) =>
    request<DeliveryScheduleRecord>(`/api/deliveries/${deliveryId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getRewardsMe: () => request<{ account: LoyaltyAccountRecord; config: LoyaltyConfig }>('/api/rewards/me'),
  applyReferralCode: (referralCode: string) =>
    request<LoyaltyAccountRecord>('/api/rewards/apply-referral', {
      method: 'POST',
      body: JSON.stringify({ referralCode }),
    }),
  adminListLoyaltyAccounts: () =>
    request<Array<LoyaltyAccountRecord & { user?: { email: string; fullName: string } }>>('/api/rewards/admin/accounts'),
  adminAdjustLoyaltyPoints: (body: { userId: string; deltaPoints: number; reason: string }) =>
    request<LoyaltyAccountRecord>('/api/rewards/admin/adjust', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listDeposits: () => request<DepositRecordDto[]>('/api/deposits'),
  adminUpdateDeposit: (
    bookingId: string,
    body: {
      action: DepositStatus;
      amountLkr?: number;
      deductionReason?: string;
      evidenceInspectionId?: string;
      refundRef?: string;
      note?: string;
    }
  ) =>
    request<DepositRecordDto>(`/api/deposits/${bookingId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  listTrafficFines: () => request<TrafficFineRecord[]>('/api/fines'),
  adminCreateTrafficFine: (body: {
    bookingId: string;
    fineRef: string;
    violation: string;
    occurredAt: string;
    amountLkr: number;
    supportingDoc?: {
      filename: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
      dataBase64: string;
    };
  }) =>
    request<TrafficFineRecord>('/api/fines', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  disputeTrafficFine: (fineId: string, disputeNote: string) =>
    request<TrafficFineRecord>(`/api/fines/${fineId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ disputeNote }),
    }),
  adminUpdateTrafficFine: (fineId: string, body: { status: TrafficFineStatus; resolutionNote?: string }) =>
    request<TrafficFineRecord>(`/api/fines/${fineId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getCurrencyConfig: () => request<CurrencyDisplayConfig>('/api/currency'),

  // Compliance & Partners
  listCompliance: (vehicleId?: string) =>
    request<ComplianceDocumentRecord[]>(`/api/compliance${vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : ''}`),
  createCompliance: (body: {
    vehicleId: string;
    docType: ComplianceDocType;
    title: string;
    referenceNumber?: string;
    expiresAt: string;
    renewalNotes?: string;
    document?: {
      filename: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
      dataBase64: string;
    };
  }) =>
    request<ComplianceDocumentRecord>('/api/compliance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminVerifyOrRenewCompliance: (
    id: string,
    body: { status?: ComplianceStatus; expiresAt?: string; renewalNotes?: string; verify?: boolean }
  ) =>
    request<ComplianceDocumentRecord>(`/api/compliance/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminScanComplianceExpiries: (alertWindowDays = 30) =>
    request<{ checkedCount: number; alertsGenerated: number }>('/api/compliance/scan-expiries', {
      method: 'POST',
      body: JSON.stringify({ alertWindowDays }),
    }),
  applyAsPartner: (body: { businessName: string; contactPhone: string; bankAccountSummary?: string }) =>
    request<VehiclePartnerRecord>('/api/partners/apply', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getPartnerMe: () =>
    request<{
      partner: VehiclePartnerRecord | null;
      vehicles: VehicleRecord[];
      bookings: BookingRecord[];
      payouts: PartnerPayoutRecord[];
    }>('/api/partners/me'),
  partnerCreateVehicle: (body: {
    plateNumber: string;
    vin: string;
    make: string;
    model: string;
    year: number;
    transmission: 'AUTOMATIC' | 'MANUAL';
    fuelType: 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC';
    seats: number;
    luggageCapacity: number;
    dailyRateLkr: number;
    securityDepositLkr: number;
    mileageKm: number;
    categoryId: string;
    locationId: string;
    features: string[];
    description: string;
  }) =>
    request<VehicleRecord>('/api/partners/vehicles', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminListPartners: () =>
    request<{ partners: VehiclePartnerRecord[]; payouts: PartnerPayoutRecord[] }>('/api/partners/admin'),
  adminUpdatePartner: (
    partnerId: string,
    body: { approvalStatus: PartnerApprovalStatus; commissionPercent?: number }
  ) =>
    request<VehiclePartnerRecord>(`/api/partners/admin/${partnerId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  // Admin Operations
  adminDashboard: () =>
    request<{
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
    }>('/api/admin/dashboard'),
  adminFleet: () => request<VehicleRecord[]>('/api/admin/fleet'),
  adminCreateVehicle: (body: {
    plateNumber: string;
    vin: string;
    make: string;
    model: string;
    year: number;
    transmission: 'AUTOMATIC' | 'MANUAL';
    fuelType: 'PETROL' | 'DIESEL' | 'HYBRID' | 'ELECTRIC';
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
  }) =>
    request<VehicleRecord>('/api/admin/fleet', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminUpdateVehicle: (
    id: string,
    body: {
      dailyRateLkr?: number;
      securityDepositLkr?: number;
      status?: VehicleStatus;
      locationId?: string;
      isAdminBlocked?: boolean;
      blockReason?: string | null;
    }
  ) =>
    request<VehicleRecord>(`/api/admin/fleet/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminUploadVehicleImage: (
    id: string,
    body: {
      filename: string;
      contentType: 'image/jpeg' | 'image/png' | 'image/webp';
      dataBase64: string;
      altText: string;
      isPrimary?: boolean;
    }
  ) =>
    request<VehicleRecord>(`/api/admin/fleet/${id}/image`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminBookings: () => request<BookingRecord[]>('/api/admin/bookings'),
  adminUpdateBookingStatus: (id: string, status: BookingStatus) =>
    request<BookingRecord>(`/api/admin/bookings/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminMaintenance: () => request<MaintenanceRecordDto[]>('/api/admin/maintenance'),
  adminCreateMaintenance: (body: {
    vehicleId: string;
    category?: string;
    title: string;
    description: string;
    serviceCenter: string;
    technicianName?: string;
    costLkr: number;
    odometerKm: number;
    nextServiceKm?: number;
    nextServiceDueAt?: string;
    downtimeHours?: number;
    scheduledAt: string;
    status: MaintenanceStatus;
  }) =>
    request<MaintenanceRecordDto>('/api/admin/maintenance', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminUpdateMaintenance: (
    id: string,
    body: { status: MaintenanceStatus; costLkr?: number; downtimeHours?: number }
  ) =>
    request<MaintenanceRecordDto>(`/api/admin/maintenance/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminListVerifications: () =>
    request<Array<{ user: AuthUser; profile: CustomerProfileRecord }>>('/api/admin/customers/verifications'),
  adminReviewKyc: (userId: string, body: { kycStatus: KycStatus; staffNotes?: string }) =>
    request<CustomerProfileRecord>(`/api/admin/customers/${userId}/kyc`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminAnalytics: (params?: { from?: string; to?: string; vehicleId?: string; locationId?: string; status?: BookingStatus }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.vehicleId) qs.set('vehicleId', params.vehicleId);
    if (params?.locationId) qs.set('locationId', params.locationId);
    if (params?.status) qs.set('status', params.status);
    return request<BusinessAnalyticsReport>(`/api/admin/analytics${qs.toString() ? `?${qs}` : ''}`);
  },
  adminDownloadAnalyticsCsv: async () => {
    const { url } = await fetchPrivateAssetBlobUrl('/api/admin/analytics?format=csv');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'drivora-bi-analytics.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
  adminListPricingRules: () => request<PricingRuleRecord[]>('/api/admin/pricing-rules'),
  adminCreatePricingRule: (body: Omit<PricingRuleRecord, 'id'>) =>
    request<PricingRuleRecord>('/api/admin/pricing-rules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminUpdatePricingRule: (id: string, body: Partial<Omit<PricingRuleRecord, 'id'>>) =>
    request<PricingRuleRecord>(`/api/admin/pricing-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  adminDeletePricingRule: (id: string) =>
    request<{ deleted: boolean }>(`/api/admin/pricing-rules/${id}`, { method: 'DELETE' }),
  adminGetSetting: <T,>(key: string) => request<T>(`/api/admin/settings/${key}`),
  adminSaveSetting: <T,>(key: string, value: T) =>
    request<T>(`/api/admin/settings/${key}`, {
      method: 'PUT',
      body: JSON.stringify(value),
    }),
  adminModerateReview: (
    reviewId: string,
    body: { moderationStatus: 'APPROVED' | 'PENDING' | 'HIDDEN'; adminResponse?: string }
  ) =>
    request<ReviewRecord>(`/api/admin/reviews/${reviewId}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  // Production Observability (never throws so logging cannot cause secondary UI crashes)
  reportClientError: async (body: {
    source: 'react-error-boundary' | 'window-error' | 'unhandled-rejection';
    name: string;
    message: string;
    stack?: string;
    componentStack?: string;
    url?: string;
    route?: string;
    theme?: 'light' | 'dark';
    viewport?: { width: number; height: number };
    timestamp?: string;
  }): Promise<{ logged: boolean; eventId?: string } | null> => {
    try {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'X-Requested-With': 'DRIVORA-SPA',
      });
      if (inMemoryToken) {
        headers.set('Authorization', `Bearer ${inMemoryToken}`);
      }
      const response = await fetch(`${API_BASE}/api/logs/client-error`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        credentials: 'include',
        keepalive: true,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        return null;
      }
      return payload.data as { logged: boolean; eventId?: string };
    } catch {
      return null;
    }
  },
};
