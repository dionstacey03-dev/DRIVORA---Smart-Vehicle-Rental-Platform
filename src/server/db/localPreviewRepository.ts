import crypto from 'node:crypto';
import type {
  CreateBookingInput,
  CreateVehicleInput,
  IDrivoraRepository,
  VehicleFilterParams,
} from './repository.ts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type AdditionalDriverEntry,
  type AssistanceStatus,
  type AuditLogRecord,
  type AuthUser,
  type BookingRecord,
  type BookingStatus,
  type CategoryRecord,
  type ComplianceDocType,
  type ComplianceDocumentRecord,
  type ComplianceStatus,
  type CustomerProfileRecord,
  type DeliveryScheduleRecord,
  type DeliveryStatus,
  type DepositRecordDto,
  type DepositStatus,
  type ExtraRecord,
  type HandoverPhase,
  type HandoverRecordDto,
  type IncidentCategory,
  type IncidentReportRecord,
  type IncidentStatus,
  type InspectionChecklist,
  type InspectionDamageItem,
  type InspectionPhotoItem,
  type InspectionType,
  type InsuranceBusinessConfig,
  type ItineraryStop,
  type KycStatus,
  type LocationRecord,
  type LoyaltyAccountRecord,
  type LoyaltyTransactionRecord,
  type MaintenanceRecordDto,
  type MaintenanceStatus,
  type NotificationRecord,
  type PartnerApprovalStatus,
  type PartnerPayoutRecord,
  type PricingRuleRecord,
  type ReviewRecord,
  type RoadsideAssistanceRecord,
  type SavedItineraryRecord,
  type TrafficFineRecord,
  type TrafficFineStatus,
  type UserRole,
  type VehicleInspectionRecord,
  type VehiclePartnerRecord,
  type VehicleRecord,
  type VehicleStatus,
} from '../types.ts';
import {
  calculateAuthoritativeQuote,
  computeDeliveryFeeLkr,
  DEFAULT_DELIVERY_RATES,
  type DeliveryRateConfig,
} from '../lib/pricing.ts';
import {
  computeBiAnalyticsFromRecords,
  computeComplianceStatus,
  computeLoyaltyTier,
  DEFAULT_BUSINESS_CONFIGS,
  DEFAULT_LOYALTY_CONFIG,
  evaluateVehicleBookability,
  LEGAL_ACKNOWLEDGEMENT_NOTICE,
  PICKUP_HANDOVER_STEPS,
  RETURN_HANDOVER_STEPS,
  type LoyaltyConfig,
} from '../lib/domainHelpers.ts';

interface InternalUser extends AuthUser {
  passwordHash: string;
}

const ACTIVE_STATUSES: Set<BookingStatus> = new Set(['PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE']);

function assertBookingStatusTransition(
  current: BookingStatus,
  next: BookingStatus,
  hasSuccessfulPayment: boolean
): void {
  const allowed: Record<BookingStatus, BookingStatus[]> = {
    PENDING_PAYMENT: ['CONFIRMED'],
    CONFIRMED: ['ACTIVE'],
    ACTIVE: ['COMPLETED'],
    COMPLETED: [],
    CANCELLED: [],
  };
  if (!allowed[current].includes(next)) {
    throw new ConflictError(`Invalid booking status transition: ${current} -> ${next}.`);
  }
  if (next === 'CONFIRMED' && !hasSuccessfulPayment) {
    throw new ConflictError('A booking cannot be confirmed without a verified successful payment.');
  }
}

export class LocalPreviewRepository implements IDrivoraRepository {
  public readonly mode = 'local-preview-store' as const;

  private users = new Map<string, InternalUser>();
  private sessions = new Map<string, { userId: string; expiresAt: number; revokedAt: number | null }>();
  private customerProfiles = new Map<string, CustomerProfileRecord>();
  private categories: CategoryRecord[] = [];
  private locations: LocationRecord[] = [];
  private vehicles: VehicleRecord[] = [];
  private extras: ExtraRecord[] = [];
  private pricingRules: PricingRuleRecord[] = [];
  private bookings: BookingRecord[] = [];
  private reviews: ReviewRecord[] = [];
  private maintenance: MaintenanceRecordDto[] = [];
  private notifications: NotificationRecord[] = [];
  private auditLogs: AuditLogRecord[] = [];

  // Expansion Module Stores
  private inspections: VehicleInspectionRecord[] = [];
  private handovers: HandoverRecordDto[] = [];
  private incidents: IncidentReportRecord[] = [];
  private roadsideRequests: RoadsideAssistanceRecord[] = [];
  private deliveries: DeliveryScheduleRecord[] = [];
  private loyaltyAccounts = new Map<string, LoyaltyAccountRecord>();
  private loyaltyTransactions: LoyaltyTransactionRecord[] = [];
  private savedItineraries: SavedItineraryRecord[] = [];
  private complianceDocs: ComplianceDocumentRecord[] = [];
  private deposits: DepositRecordDto[] = [];
  private trafficFines: TrafficFineRecord[] = [];
  private partners: VehiclePartnerRecord[] = [];
  private partnerPayouts: PartnerPayoutRecord[] = [];
  private businessConfigs = new Map<string, unknown>();

  private bookingLock = Promise.resolve();

  constructor() {
    this.seedInitialState();
  }

  private seedInitialState() {
    this.categories = [
      { id: 'cat-suv', slug: 'suv', name: 'Expedition SUV', description: 'All-terrain capability for hill country passes and national parks.', sortOrder: 1 },
      { id: 'cat-ev', slug: 'electric', name: 'Electric Executive', description: 'Zero-emission grand touring across Colombo and Southern Expressway.', sortOrder: 2 },
      { id: 'cat-hyb', slug: 'hybrid', name: 'Hybrid Sedan', description: 'Refined fuel-efficient sedans for effortless inter-city travel.', sortOrder: 3 },
      { id: 'cat-trr', slug: 'tourer', name: 'Luxury Tourer', description: 'Spacious multi-passenger cabin for family circuits and airport transfers.', sortOrder: 4 },
      { id: 'cat-sct', slug: 'coastal', name: 'Coastal Two-Wheel', description: 'Agile scooters tailored for Galle Fort, Weligama, and Ahangama lanes.', sortOrder: 5 },
    ];

    this.locations = [
      {
        id: 'loc-bia',
        code: 'CMB-BIA',
        name: 'Bandaranaike International Airport Hub',
        city: 'Katunayake',
        district: 'Gampaha',
        address: 'Arrival Concourse Bay 04, Canada Friendship Rd, Katunayake',
        lat: 7.1808,
        lng: 79.8841,
        openingHours: '24 Hours',
        isActive: true,
      },
      {
        id: 'loc-cmb',
        code: 'CMB-03',
        name: 'Colombo 03 Galle Face Lounge',
        city: 'Colombo',
        district: 'Colombo',
        address: '42 Galle Road, Kollupitiya, Colombo 00300',
        lat: 6.9125,
        lng: 79.8487,
        openingHours: '06:30 - 22:00',
        isActive: true,
      },
      {
        id: 'loc-kdy',
        code: 'KDY-01',
        name: 'Kandy Peradeniya Pavilion',
        city: 'Kandy',
        district: 'Kandy',
        address: '118 Peradeniya Road, Kandy 20000',
        lat: 7.2816,
        lng: 80.6219,
        openingHours: '07:00 - 20:00',
        isActive: true,
      },
      {
        id: 'loc-gal',
        code: 'GAL-01',
        name: 'Galle Fort Heritage Bay',
        city: 'Galle',
        district: 'Galle',
        address: '19 Lighthouse Street, Galle Fort 80000',
        lat: 6.0267,
        lng: 80.217,
        openingHours: '07:00 - 21:00',
        isActive: true,
      },
      {
        id: 'loc-ell',
        code: 'ELL-01',
        name: 'Ella Highland Depot',
        city: 'Ella',
        district: 'Badulla',
        address: '24 Passara Road, Ella 90090',
        lat: 6.8667,
        lng: 81.0466,
        openingHours: '07:30 - 19:30',
        isActive: true,
      },
    ];

    const catMap = new Map(this.categories.map((c) => [c.id, c]));
    const locMap = new Map(this.locations.map((l) => [l.id, l]));

    this.vehicles = [
      {
        id: 'veh-defender-01',
        plateNumber: 'WP CBH-4410',
        vin: 'DRV-LK-2025-SUV-001',
        make: 'Land Rover',
        model: 'Defender 110 Expedition',
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'DIESEL',
        seats: 7,
        luggageCapacity: 5,
        dailyRateLkr: 46500,
        securityDepositLkr: 75000,
        mileageKm: 18400,
        status: 'AVAILABLE',
        categoryId: 'cat-suv',
        locationId: 'loc-bia',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['All-Wheel Drive', 'Terrain Response', 'Apple CarPlay', '360° Camera', 'Cooler Box'],
        description:
          'Prepared for Sri Lanka’s Knuckles range, Wilpattu tracks, and southern coastal highways with elevated clearance and seven full seats.',
        isFeatured: true,
        category: catMap.get('cat-suv'),
        location: locMap.get('loc-bia'),
        images: [
          {
            id: 'img-1',
            vehicleId: 'veh-defender-01',
            url: '/src/assets/images/vehicle_defender_expedition_1795752071243.jpg',
            blobKey: null,
            altText: 'Land Rover Defender 110 Expedition parked on travertine stone',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 4.9,
        reviewCount: 1,
        complianceStatus: 'VALID',
      },
      {
        id: 'veh-electric-02',
        plateNumber: 'WP CBK-8802',
        vin: 'DRV-LK-2025-EV-002',
        make: 'Lucid',
        model: 'Air Touring Executive EV',
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'ELECTRIC',
        seats: 5,
        luggageCapacity: 3,
        dailyRateLkr: 38000,
        securityDepositLkr: 60000,
        mileageKm: 9200,
        status: 'AVAILABLE',
        categoryId: 'cat-ev',
        locationId: 'loc-cmb',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['580km Range', 'Fast DC Charge Card', 'Acoustic Glass', 'Adaptive Cruise', 'Ventilated Seats'],
        description:
          'Whisper-quiet electric grand tourer calibrated for Colombo executive travel and expressway runs down to Galle.',
        isFeatured: true,
        category: catMap.get('cat-ev'),
        location: locMap.get('loc-cmb'),
        images: [
          {
            id: 'img-2',
            vehicleId: 'veh-electric-02',
            url: '/src/assets/images/vehicle_executive_electric_1795752072221.jpg',
            blobKey: null,
            altText: 'Metallic silver electric executive sedan at tropical glass pavilion',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 5.0,
        reviewCount: 1,
        complianceStatus: 'VALID',
      },
      {
        id: 'veh-hybrid-03',
        plateNumber: 'WP CAE-9120',
        vin: 'DRV-LK-2024-HYB-003',
        make: 'Lexus',
        model: 'ES 300h Hybrid',
        year: 2024,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        luggageCapacity: 3,
        dailyRateLkr: 29500,
        securityDepositLkr: 50000,
        mileageKm: 24100,
        status: 'AVAILABLE',
        categoryId: 'cat-hyb',
        locationId: 'loc-bia',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['Self-Charging Hybrid', 'Mark Levinson Audio', 'Rear Sunshade', 'Dual-Zone Climate', 'Lane Keep Assist'],
        description:
          'Refined petrol-electric efficiency delivering over 20 km/L across Sri Lanka’s expressways and hill climbs.',
        isFeatured: true,
        category: catMap.get('cat-hyb'),
        location: locMap.get('loc-bia'),
        images: [
          {
            id: 'img-3',
            vehicleId: 'veh-hybrid-03',
            url: '/src/assets/images/vehicle_hybrid_sedan_1795752072061.jpg',
            blobKey: null,
            altText: 'Pearl white Lexus ES 300h Hybrid sedan on architectural driveway',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 4.8,
        reviewCount: 1,
        complianceStatus: 'VALID',
      },
      {
        id: 'veh-tourer-04',
        plateNumber: 'CP KBF-3018',
        vin: 'DRV-LK-2025-TRR-004',
        make: 'Mercedes-Benz',
        model: 'V-Class Highland Tourer',
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'DIESEL',
        seats: 8,
        luggageCapacity: 7,
        dailyRateLkr: 42000,
        securityDepositLkr: 65000,
        mileageKm: 15800,
        status: 'AVAILABLE',
        categoryId: 'cat-trr',
        locationId: 'loc-kdy',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['Captain Lounge Seats', 'Power Sliding Doors', 'Rear Climate Control', 'USB-C Every Row', 'Privacy Glass'],
        description:
          'Executive eight-seat touring cabin built for multi-generational circuits through Kandy, Nuwara Eliya, and Ella.',
        isFeatured: true,
        category: catMap.get('cat-trr'),
        location: locMap.get('loc-kdy'),
        images: [
          {
            id: 'img-4',
            vehicleId: 'veh-tourer-04',
            url: '/src/assets/images/vehicle_luxury_tourer_1795752072935.jpg',
            blobKey: null,
            altText: 'Metallic silver luxury passenger tourer van at highland retreat',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 4.9,
        reviewCount: 0,
        complianceStatus: 'VALID',
      },
      {
        id: 'veh-scooter-05',
        plateNumber: 'SP GBB-1140',
        vin: 'DRV-LK-2025-SCT-005',
        make: 'Vespa',
        model: 'Primavera 150 Coastal',
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'PETROL',
        seats: 2,
        luggageCapacity: 1,
        dailyRateLkr: 6800,
        securityDepositLkr: 15000,
        mileageKm: 4300,
        status: 'AVAILABLE',
        categoryId: 'cat-sct',
        locationId: 'loc-gal',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['2 Certified Helmets', 'ABS Front Brake', 'Under-Seat Storage', 'USB Port', 'Phone Mount'],
        description:
          'Effortless cobblestone and coastal lane mobility around Galle Fort, Unawatuna, and Weligama surf breaks.',
        isFeatured: true,
        category: catMap.get('cat-sct'),
        location: locMap.get('loc-gal'),
        images: [
          {
            id: 'img-5',
            vehicleId: 'veh-scooter-05',
            url: '/src/assets/images/vehicle_coastal_scooter_1795752073337.jpg',
            blobKey: null,
            altText: 'Matte sage-green Vespa scooter in Galle Fort courtyard',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 4.9,
        reviewCount: 0,
        complianceStatus: 'VALID',
      },
      {
        id: 'veh-rangerover-06',
        plateNumber: 'WP CBJ-7721',
        vin: 'DRV-LK-2025-SUV-006',
        make: 'Range Rover',
        model: 'Autobiography Coastal',
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        luggageCapacity: 4,
        dailyRateLkr: 54000,
        securityDepositLkr: 90000,
        mileageKm: 11200,
        status: 'AVAILABLE',
        categoryId: 'cat-suv',
        locationId: 'loc-gal',
        partnerId: null,
        isAdminBlocked: false,
        blockReason: null,
        features: ['Air Suspension', 'Meridian Signature Sound', 'Panoramic Roof', 'Heads-Up Display', 'Chauffeur Ready'],
        description:
          'Flagship southern coast grand tourer combining effortless air-suspension comfort with commanding highway presence.',
        isFeatured: false,
        category: catMap.get('cat-suv'),
        location: locMap.get('loc-gal'),
        images: [
          {
            id: 'img-6',
            vehicleId: 'veh-rangerover-06',
            url: '/src/assets/images/hero_drivora_coast_1795752070510.jpg',
            blobKey: null,
            altText: 'Matte black Range Rover overlooking Sri Lanka southern coast',
            isPrimary: true,
            sortOrder: 0,
          },
        ],
        averageRating: 5.0,
        reviewCount: 0,
        complianceStatus: 'VALID',
      },
    ];

    const nowIso = new Date().toISOString();
    const oneYearLaterIso = new Date(Date.now() + 365 * 86400000).toISOString();
    for (const v of this.vehicles) {
      this.complianceDocs.push(
        {
          id: `comp-ins-${v.id}`,
          vehicleId: v.id,
          docType: 'INSURANCE',
          title: 'Comprehensive Commercial Rental Policy',
          referenceNumber: `INS-${v.vin.slice(-5)}`,
          blobKey: null,
          contentType: null,
          issuedAt: nowIso,
          expiresAt: oneYearLaterIso,
          status: 'VALID',
          verifiedByUserId: null,
          verifiedAt: nowIso,
          renewalNotes: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          vehicleName: `${v.make} ${v.model}`,
          plateNumber: v.plateNumber,
        },
        {
          id: `comp-rl-${v.id}`,
          vehicleId: v.id,
          docType: 'REVENUE_LICENCE',
          title: 'Sri Lanka DMT Annual Revenue Licence',
          referenceNumber: `RL-${v.vin.slice(-5)}`,
          blobKey: null,
          contentType: null,
          issuedAt: nowIso,
          expiresAt: oneYearLaterIso,
          status: 'VALID',
          verifiedByUserId: null,
          verifiedAt: nowIso,
          renewalNotes: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          vehicleName: `${v.make} ${v.model}`,
          plateNumber: v.plateNumber,
        }
      );
    }

    this.extras = [
      { id: 'ext-wifi', code: 'POCKET_WIFI', name: '4G Unlimited Pocket Wi-Fi', description: 'Dialog 4G LTE router with island-wide coverage', pricePerDayLkr: 1400, isFlatFee: false, isActive: true },
      { id: 'ext-child', code: 'CHILD_SEAT', name: 'ISOFIX Child Safety Seat', description: 'Forward or rear-facing ECE R44/04 certified seat', pricePerDayLkr: 1200, isFlatFee: false, isActive: true },
      { id: 'ext-waiver', code: 'ZERO_EXCESS', name: 'Zero-Excess Collision Waiver', description: 'Reduces collision deductible to LKR 0 across Sri Lanka', pricePerDayLkr: 3200, isFlatFee: false, isActive: true },
      { id: 'ext-rack', code: 'SURF_RACK', name: 'Soft Roof Rack & Tie-Downs', description: 'Padded surfboard or luggage carrier installation', pricePerDayLkr: 4500, isFlatFee: true, isActive: true },
    ];

    this.pricingRules = [
      { id: 'rule-1', name: 'Standard Daily Rate', ruleType: 'LONG_TERM', categoryId: null, locationId: null, promoCode: null, minDays: 1, discountPercent: 0, weekendSurchargePercent: 0, seasonalPercent: 0, chauffeurDailyLkr: 6500, priority: 10, isActive: true },
      { id: 'rule-7', name: 'Weekly Circuit (7+ Days)', ruleType: 'LONG_TERM', categoryId: null, locationId: null, promoCode: null, minDays: 7, discountPercent: 10, weekendSurchargePercent: 0, seasonalPercent: 0, chauffeurDailyLkr: 6500, priority: 20, isActive: true },
      { id: 'rule-14', name: 'Extended Island Tour (14+ Days)', ruleType: 'LONG_TERM', categoryId: null, locationId: null, promoCode: null, minDays: 14, discountPercent: 18, weekendSurchargePercent: 0, seasonalPercent: 0, chauffeurDailyLkr: 6000, priority: 30, isActive: true },
      { id: 'rule-promo-island10', name: 'DRIVORA Island Welcome Promo', ruleType: 'PROMO', categoryId: null, locationId: null, promoCode: 'ISLAND10', minDays: 1, discountPercent: 10, weekendSurchargePercent: 0, seasonalPercent: 0, chauffeurDailyLkr: 6500, priority: 40, isActive: true },
    ];

    this.reviews = [
      {
        id: 'rev-1',
        bookingId: 'seed-bk-1',
        userId: 'seed-u-1',
        vehicleId: 'veh-defender-01',
        rating: 5,
        ratingCondition: 5,
        ratingCleanliness: 5,
        ratingPickup: 5,
        ratingReturn: 5,
        ratingCommunication: 5,
        title: 'Flawless BIA arrival and Ella hill climb',
        comment:
          'Collected the Defender straight from Katunayake Bay 04 at 05:30. Handled Nuwara Eliya switchbacks and Yala sandy tracks effortlessly.',
        isVerified: true,
        moderationStatus: 'APPROVED',
        adminResponse: null,
        photoBlobKeys: [],
        createdAt: new Date(Date.now() - 86400000 * 6).toISOString(),
        authorName: 'Kavinda Jayawardena',
        vehicleName: 'Land Rover Defender 110 Expedition',
      },
      {
        id: 'rev-2',
        bookingId: 'seed-bk-2',
        userId: 'seed-u-2',
        vehicleId: 'veh-electric-02',
        rating: 5,
        ratingCondition: 5,
        ratingCleanliness: 5,
        ratingPickup: 5,
        ratingReturn: 5,
        ratingCommunication: 5,
        title: 'Silent executive runs Colombo to Galle',
        comment:
          'Zero range anxiety on the Southern Expressway. Transparent LKR invoice with deposit released the same afternoon at Galle Fort.',
        isVerified: true,
        moderationStatus: 'APPROVED',
        adminResponse: null,
        photoBlobKeys: [],
        createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
        authorName: 'Dilani Wickramasinghe',
        vehicleName: 'Lucid Air Touring Executive EV',
      },
      {
        id: 'rev-3',
        bookingId: 'seed-bk-3',
        userId: 'seed-u-3',
        vehicleId: 'veh-hybrid-03',
        rating: 5,
        ratingCondition: 5,
        ratingCleanliness: 5,
        ratingPickup: 5,
        ratingReturn: 5,
        ratingCommunication: 5,
        title: 'Immaculate cabin and zero queues',
        comment:
          'Hybrid efficiency kept fuel spend minimal across our 6-day Cultural Triangle itinerary.',
        isVerified: true,
        moderationStatus: 'APPROVED',
        adminResponse: null,
        photoBlobKeys: [],
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        authorName: 'Rohan De Silva',
        vehicleName: 'Lexus ES 300h Hybrid',
      },
    ];

    this.maintenance = [
      {
        id: 'mnt-1',
        vehicleId: 'veh-defender-01',
        vehicleName: 'Land Rover Defender 110 Expedition',
        plateNumber: 'WP CBH-4410',
        category: 'SCHEDULED_SERVICE',
        title: '20,000 km Terrain Inspection & Brake Pad Calibration',
        description:
          'Scheduled suspension torque check, all-terrain tire rotation, and cabin air filtration refresh.',
        serviceCenter: 'Access Motors Peliyagoda Workshop',
        technicianName: 'S. Gunasekara',
        costLkr: 48500,
        odometerKm: 18400,
        nextServiceKm: 25000,
        downtimeHours: 4,
        scheduledAt: new Date(Date.now() + 86400000 * 14).toISOString(),
        completedAt: null,
        status: 'SCHEDULED',
        createdAt: nowIso,
      },
    ];

    for (const [k, v] of Object.entries(DEFAULT_BUSINESS_CONFIGS)) {
      this.businessConfigs.set(k, v);
    }
  }

  private async withMutex<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.bookingLock;
    this.bookingLock = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private addAudit(actorUserId: string | null, action: string, entityType: string, entityId: string, details?: unknown) {
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      actorUserId,
      actorName: actorUserId ? this.users.get(actorUserId)?.fullName ?? 'User' : 'System',
      action,
      entityType,
      entityId,
      details,
      createdAt: new Date().toISOString(),
    });
  }

  private notifyUser(
    userId: string,
    type: string,
    title: string,
    message: string,
    metadata?: Record<string, unknown>
  ) {
    this.notifications.unshift({
      id: crypto.randomUUID(),
      userId,
      type,
      title,
      message,
      isRead: false,
      metadata: metadata ?? null,
      createdAt: new Date().toISOString(),
    });
  }

  private enrichVehicle(v: VehicleRecord): VehicleRecord {
    const partner = v.partnerId ? this.partners.find((p) => p.id === v.partnerId) : null;
    const bookability = evaluateVehicleBookability({
      vehicle: v,
      complianceDocs: this.complianceDocs,
      partnerApprovalStatus: partner?.approvalStatus ?? null,
    });
    return {
      ...v,
      complianceStatus: bookability.aggregateCompliance,
    };
  }

  private isVehicleReadyToRent(v: VehicleRecord): { ok: boolean; reason?: string } {
    const partner = v.partnerId ? this.partners.find((p) => p.id === v.partnerId) : null;
    const evalRes = evaluateVehicleBookability({
      vehicle: v,
      complianceDocs: this.complianceDocs,
      partnerApprovalStatus: partner?.approvalStatus ?? null,
    });
    return { ok: evalRes.bookable, reason: evalRes.reason };
  }

  // ==================== Auth & Users ====================
  async countAdmins(): Promise<number> {
    let count = 0;
    for (const u of this.users.values()) {
      if (u.role === 'ADMIN' && u.isActive) count++;
    }
    return count;
  }

  async createSession(input: { userId: string; jti: string; expiresAt: Date }): Promise<void> {
    this.sessions.set(input.jti, {
      userId: input.userId,
      expiresAt: input.expiresAt.getTime(),
      revokedAt: null,
    });
  }

  async isSessionActive(jti: string, userId: string): Promise<boolean> {
    const s = this.sessions.get(jti);
    if (!s || s.userId !== userId || s.revokedAt !== null || s.expiresAt <= Date.now()) {
      return false;
    }
    return true;
  }

  async revokeSession(jti: string): Promise<void> {
    const s = this.sessions.get(jti);
    if (s) s.revokedAt = Date.now();
  }

  async healthCheck(): Promise<{ categoriesCount: number }> {
    return { categoriesCount: this.categories.length };
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    const u = this.users.get(id);
    if (!u) return null;
    const { passwordHash: _ph, ...safe } = u;
    return safe;
  }

  async findUserWithHashByEmail(email: string) {
    const lower = email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === lower) return { ...u };
    }
    return null;
  }

  async createUser(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    role: UserRole;
  }): Promise<AuthUser> {
    const lower = input.email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === lower) {
        throw new ConflictError('An account with this email already exists.');
      }
    }

    const user: InternalUser = {
      id: crypto.randomUUID(),
      email: lower,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
      role: input.role,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);

    if (input.role === 'CUSTOMER') {
      this.customerProfiles.set(user.id, {
        id: crypto.randomUUID(),
        userId: user.id,
        nationalityType: 'SRI_LANKAN',
        nicOrPassport: null,
        driverLicenseNo: null,
        licenseExpiry: null,
        address: null,
        city: null,
        emergencyContact: null,
        kycStatus: 'UNVERIFIED',
        licenseDocKey: null,
        licenseDocContentType: null,
        nicDocKey: null,
        nicDocContentType: null,
        passportDocKey: null,
        passportDocContentType: null,
        kycStaffNotes: null,
        kycReviewedAt: null,
        additionalDrivers: [],
      });
    }

    this.notifyUser(
      user.id,
      'ACCOUNT_WELCOME',
      'Welcome to DRIVORA Sri Lanka',
      'Your account is active. Complete your driver license profile for faster airport pickup.'
    );

    const { passwordHash: _ph, ...safe } = user;
    return safe;
  }

  async updateUser(id: string, input: { fullName?: string; phone?: string }): Promise<AuthUser> {
    const u = this.users.get(id);
    if (!u) throw new NotFoundError('User not found.');
    if (input.fullName !== undefined) u.fullName = input.fullName;
    if (input.phone !== undefined) u.phone = input.phone;
    const { passwordHash: _ph, ...safe } = u;
    return safe;
  }

  async claimFirstAdmin(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    employeeCode: string;
  }): Promise<AuthUser> {
    return this.withMutex(async () => {
      if ((await this.countAdmins()) > 0) {
        throw new ConflictError('An administrator account has already been claimed.');
      }
      const user = await this.createUser({
        email: input.email,
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        phone: input.phone,
        role: 'ADMIN',
      });
      this.addAudit(user.id, 'ADMIN_BOOTSTRAP_CLAIMED', 'User', user.id, { email: user.email });
      return user;
    });
  }

  // ==================== Customer Profile & Verification ====================
  async getCustomerProfile(userId: string): Promise<CustomerProfileRecord | null> {
    return this.customerProfiles.get(userId) ?? null;
  }

  async listCustomerVerifications(): Promise<Array<{ user: AuthUser; profile: CustomerProfileRecord }>> {
    const rows: Array<{ user: AuthUser; profile: CustomerProfileRecord }> = [];
    for (const [userId, profile] of this.customerProfiles.entries()) {
      const u = this.users.get(userId);
      if (u) {
        const { passwordHash: _ph, ...safeUser } = u;
        rows.push({ user: safeUser, profile });
      }
    }
    return rows;
  }

  async upsertCustomerProfile(
    userId: string,
    input: Partial<Omit<CustomerProfileRecord, 'id' | 'userId'>>
  ): Promise<CustomerProfileRecord> {
    const existing = this.customerProfiles.get(userId) ?? {
      id: crypto.randomUUID(),
      userId,
      nationalityType: 'SRI_LANKAN' as const,
      nicOrPassport: null,
      driverLicenseNo: null,
      licenseExpiry: null,
      address: null,
      city: null,
      emergencyContact: null,
      kycStatus: 'UNVERIFIED' as const,
      licenseDocKey: null,
      licenseDocContentType: null,
      nicDocKey: null,
      nicDocContentType: null,
      passportDocKey: null,
      passportDocContentType: null,
      kycStaffNotes: null,
      kycReviewedAt: null,
      additionalDrivers: [],
    };
    const updated: CustomerProfileRecord = { ...existing, ...input };
    this.customerProfiles.set(userId, updated);
    return updated;
  }

  async reviewCustomerKycAdmin(params: {
    customerUserId: string;
    adminUserId: string;
    kycStatus: KycStatus;
    staffNotes?: string;
  }): Promise<CustomerProfileRecord> {
    const existing = await this.getCustomerProfile(params.customerUserId);
    if (!existing) throw new NotFoundError('Customer profile not found.');

    const updated: CustomerProfileRecord = {
      ...existing,
      kycStatus: params.kycStatus,
      kycStaffNotes: params.staffNotes ?? existing.kycStaffNotes ?? null,
      kycReviewedAt: new Date().toISOString(),
    };
    this.customerProfiles.set(params.customerUserId, updated);
    this.notifyUser(
      params.customerUserId,
      'KYC_REVIEW_UPDATED',
      `Driver Verification · ${params.kycStatus}`,
      params.staffNotes
        ? `Your driver eligibility status is now ${params.kycStatus}: ${params.staffNotes}`
        : `Your driver eligibility verification status is now ${params.kycStatus}.`,
      { kycStatus: params.kycStatus }
    );
    this.addAudit(params.adminUserId, 'KYC_REVIEWED', 'CustomerProfile', existing.id, {
      customerUserId: params.customerUserId,
      kycStatus: params.kycStatus,
    });
    return updated;
  }

  async updateAdditionalDrivers(
    userId: string,
    drivers: AdditionalDriverEntry[]
  ): Promise<CustomerProfileRecord> {
    return this.upsertCustomerProfile(userId, { additionalDrivers: drivers });
  }

  // ==================== Catalog & Pricing ====================
  async listCategories(): Promise<CategoryRecord[]> {
    return this.categories;
  }

  async listLocations(): Promise<LocationRecord[]> {
    return this.locations.filter((l) => l.isActive);
  }

  async listExtras(): Promise<ExtraRecord[]> {
    return this.extras.filter((e) => e.isActive);
  }

  async listPricingRules(includeInactive = false): Promise<PricingRuleRecord[]> {
    return includeInactive ? this.pricingRules : this.pricingRules.filter((r) => r.isActive);
  }

  async createPricingRule(
    actorUserId: string,
    input: Omit<PricingRuleRecord, 'id'>
  ): Promise<PricingRuleRecord> {
    const rule: PricingRuleRecord = { id: crypto.randomUUID(), ...input };
    this.pricingRules.unshift(rule);
    this.addAudit(actorUserId, 'PRICING_RULE_CREATED', 'PricingRule', rule.id, { name: rule.name });
    return rule;
  }

  async updatePricingRule(
    actorUserId: string,
    id: string,
    input: Partial<Omit<PricingRuleRecord, 'id'>>
  ): Promise<PricingRuleRecord> {
    const rule = this.pricingRules.find((r) => r.id === id);
    if (!rule) throw new NotFoundError('Pricing rule not found.');
    Object.assign(rule, input);
    this.addAudit(actorUserId, 'PRICING_RULE_UPDATED', 'PricingRule', id, input);
    return rule;
  }

  async deletePricingRule(actorUserId: string, id: string): Promise<void> {
    const idx = this.pricingRules.findIndex((r) => r.id === id);
    if (idx === -1) throw new NotFoundError('Pricing rule not found.');
    this.pricingRules.splice(idx, 1);
    this.addAudit(actorUserId, 'PRICING_RULE_DELETED', 'PricingRule', id);
  }

  async listVehicles(filters: VehicleFilterParams = {}): Promise<VehicleRecord[]> {
    return this.vehicles
      .filter((v) => {
        if (!filters.includeInactive) {
          if (v.status === 'RETIRED') return false;
          const readiness = this.isVehicleReadyToRent(v);
          if (!readiness.ok && v.status === 'AVAILABLE') {
            return false;
          }
        }
        if (filters.partnerId && v.partnerId !== filters.partnerId) return false;
        if (filters.categorySlug && v.category?.slug !== filters.categorySlug) return false;
        if (filters.locationCode && v.location?.code !== filters.locationCode) return false;
        if (filters.transmission && v.transmission !== filters.transmission) return false;
        if (filters.fuelType && v.fuelType !== filters.fuelType) return false;
        if (filters.minSeats && v.seats < filters.minSeats) return false;
        if (filters.maxDailyRateLkr && v.dailyRateLkr > filters.maxDailyRateLkr) return false;
        if (filters.search) {
          const q = filters.search.toLowerCase();
          const hay = `${v.make} ${v.model} ${v.description}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((v) => this.enrichVehicle(v));
  }

  async getVehicleById(id: string): Promise<VehicleRecord | null> {
    const v = this.vehicles.find((item) => item.id === id);
    return v ? this.enrichVehicle(v) : null;
  }

  async createVehicle(actorUserId: string, input: CreateVehicleInput): Promise<VehicleRecord> {
    if (this.vehicles.some((v) => v.plateNumber === input.plateNumber || v.vin === input.vin)) {
      throw new ConflictError('A vehicle with this plate number or VIN already exists.');
    }
    const id = crypto.randomUUID();
    const category = this.categories.find((c) => c.id === input.categoryId);
    const location = this.locations.find((l) => l.id === input.locationId);
    const created: VehicleRecord = {
      id,
      plateNumber: input.plateNumber,
      vin: input.vin,
      make: input.make,
      model: input.model,
      year: input.year,
      transmission: input.transmission,
      fuelType: input.fuelType,
      seats: input.seats,
      luggageCapacity: input.luggageCapacity,
      dailyRateLkr: input.dailyRateLkr,
      securityDepositLkr: input.securityDepositLkr,
      mileageKm: input.mileageKm,
      status: 'AVAILABLE',
      categoryId: input.categoryId,
      locationId: input.locationId,
      partnerId: input.partnerId ?? null,
      isAdminBlocked: false,
      blockReason: null,
      features: input.features,
      description: input.description,
      isFeatured: Boolean(input.isFeatured),
      category,
      location,
      images: input.imageUrl
        ? [
            {
              id: crypto.randomUUID(),
              vehicleId: id,
              url: input.imageUrl,
              blobKey: null,
              altText: input.imageAlt ?? `${input.make} ${input.model}`,
              isPrimary: true,
              sortOrder: 0,
            },
          ]
        : [],
      reviewCount: 0,
      complianceStatus: 'VALID',
    };
    this.vehicles.unshift(created);
    this.addAudit(actorUserId, 'VEHICLE_CREATED', 'Vehicle', id, { plateNumber: created.plateNumber });
    return created;
  }

  async updateVehicle(
    actorUserId: string,
    id: string,
    input: Partial<CreateVehicleInput> & { status?: VehicleStatus; isAdminBlocked?: boolean; blockReason?: string | null }
  ): Promise<VehicleRecord> {
    const v = this.vehicles.find((item) => item.id === id);
    if (!v) throw new NotFoundError('Vehicle not found.');
    Object.assign(v, input);
    if (input.locationId) {
      v.location = this.locations.find((l) => l.id === input.locationId);
    }
    this.addAudit(actorUserId, 'VEHICLE_UPDATED', 'Vehicle', id, input);
    return this.enrichVehicle(v);
  }

  async addVehicleImage(
    actorUserId: string,
    vehicleId: string,
    input: { url: string; blobKey?: string; altText: string; isPrimary?: boolean }
  ): Promise<VehicleRecord> {
    const v = this.vehicles.find((item) => item.id === vehicleId);
    if (!v) throw new NotFoundError('Vehicle not found.');
    if (input.isPrimary) {
      v.images.forEach((img) => {
        img.isPrimary = false;
      });
    }
    v.images.unshift({
      id: crypto.randomUUID(),
      vehicleId,
      url: input.url,
      blobKey: input.blobKey ?? null,
      altText: input.altText,
      isPrimary: Boolean(input.isPrimary),
      sortOrder: 0,
    });
    this.addAudit(actorUserId, 'VEHICLE_IMAGE_UPLOADED', 'Vehicle', vehicleId, { blobKey: input.blobKey ?? null });
    return this.enrichVehicle(v);
  }

  async deleteVehicle(actorUserId: string, id: string): Promise<void> {
    const v = this.vehicles.find((item) => item.id === id);
    if (!v) throw new NotFoundError('Vehicle not found.');
    v.status = 'RETIRED';
    this.addAudit(actorUserId, 'VEHICLE_RETIRED', 'Vehicle', id);
  }

  // ==================== Availability & Bookings ====================
  async checkAvailability(params: {
    pickupAt: Date;
    dropoffAt: Date;
    vehicleId?: string;
    locationCode?: string;
    categorySlug?: string;
  }) {
    await this.expirePendingPaymentBookings();
    const list = await this.listVehicles({
      locationCode: params.locationCode,
      categorySlug: params.categorySlug,
      includeInactive: Boolean(params.vehicleId),
    });
    const filtered = params.vehicleId ? list.filter((v) => v.id === params.vehicleId) : list;

    return filtered
      .filter((v) => v.status !== 'RETIRED')
      .map((v) => {
        const readiness = this.isVehicleReadyToRent(v);
        const hasOverlap = this.bookings.some(
          (b) =>
            b.vehicleId === v.id &&
            (b.status === 'CONFIRMED' || b.status === 'ACTIVE' || (b.status === 'PENDING_PAYMENT' && b.paymentExpiresAt != null && new Date(b.paymentExpiresAt).getTime() > Date.now())) &&
            new Date(b.pickupAt).getTime() < params.dropoffAt.getTime() &&
            new Date(b.dropoffAt).getTime() > params.pickupAt.getTime()
        );
        return {
          ...v,
          isAvailableForWindow: readiness.ok && !hasOverlap,
        };
      });
  }

  private restoreRedeemedLoyaltyPoints(params: {
    bookingId: string;
    userId: string;
    bookingCode: string;
    actorUserId: string;
    reason: string;
    referencePrefix: 'restore-cancelled-booking' | 'restore-expired-booking';
  }): void {
    const redemption = this.loyaltyTransactions.find(
      (transaction) => transaction.referenceKey === `redeem-booking-${params.bookingId}`
    );
    const referenceKey = `${params.referencePrefix}-${params.bookingId}`;
    if (!redemption || redemption.deltaPoints >= 0) return;
    if (this.loyaltyTransactions.some((transaction) => transaction.referenceKey === referenceKey)) return;

    const account = this.loyaltyAccounts.get(params.userId);
    if (!account) return;
    const points = Math.abs(redemption.deltaPoints);
    account.pointsBalance += points;
    account.updatedAt = new Date().toISOString();
    // Restoring a redemption restores spendable balance only; it must not inflate lifetime-earned points.
    this.loyaltyTransactions.unshift({
      id: crypto.randomUUID(),
      accountId: account.id,
      userId: params.userId,
      deltaPoints: points,
      reason: params.reason,
      referenceKey,
      bookingId: params.bookingId,
      actorUserId: params.actorUserId,
      createdAt: new Date().toISOString(),
    });
  }

  private async expirePendingPaymentBookings(now = new Date()): Promise<void> {
    for (const booking of this.bookings) {
      if (
        booking.status !== 'PENDING_PAYMENT' ||
        !booking.paymentExpiresAt ||
        new Date(booking.paymentExpiresAt).getTime() > now.getTime()
      ) continue;

      booking.status = 'CANCELLED';
      booking.cancelledAt = now.toISOString();
      booking.cancellationReason = 'Payment window expired';
      booking.updatedAt = now.toISOString();

      this.restoreRedeemedLoyaltyPoints({
        bookingId: booking.id,
        userId: booking.userId,
        bookingCode: booking.bookingCode,
        actorUserId: booking.userId,
        reason: `Restored after payment window expired for ${booking.bookingCode}`,
        referencePrefix: 'restore-expired-booking',
      });

      const deposit = this.deposits.find((item) => item.bookingId === booking.id);
      if (deposit && deposit.status === 'REQUIRED') deposit.status = 'RELEASED';
      const delivery = this.deliveries.find((item) => item.bookingId === booking.id);
      if (delivery && delivery.deliveryStatus === 'REQUESTED') {
        delivery.deliveryStatus = 'CANCELLED';
        delivery.updatedAt = now.toISOString();
      }
      this.notifyUser(
        booking.userId,
        'BOOKING_CANCELLED',
        `Reservation Expired · ${booking.bookingCode}`,
        `Reservation ${booking.bookingCode} expired because payment was not completed within 15 minutes. Any redeemed reward points were restored.`,
        { bookingId: booking.id, bookingCode: booking.bookingCode, reason: 'PAYMENT_WINDOW_EXPIRED' }
      );
      this.addAudit(booking.userId, 'BOOKING_PAYMENT_WINDOW_EXPIRED', 'Booking', booking.id, {
        reason: 'PAYMENT_WINDOW_EXPIRED',
      });
    }
  }

  private enrichBooking(b: BookingRecord): BookingRecord {
    const delivery = this.deliveries.find((d) => d.bookingId === b.id) ?? null;
    const depositRecord = this.deposits.find((d) => d.bookingId === b.id) ?? null;
    return { ...b, delivery, depositRecord };
  }

  async listBookingsForUser(userId: string): Promise<BookingRecord[]> {
    await this.expirePendingPaymentBookings();
    return this.bookings.filter((b) => b.userId === userId).map((b) => this.enrichBooking(b));
  }

  async listAllBookings(status?: BookingStatus): Promise<BookingRecord[]> {
    await this.expirePendingPaymentBookings();
    const rows = status ? this.bookings.filter((b) => b.status === status) : this.bookings;
    return rows.map((b) => this.enrichBooking(b));
  }

  async getBookingById(id: string): Promise<BookingRecord | null> {
    await this.expirePendingPaymentBookings();
    const b = this.bookings.find((item) => item.id === id);
    return b ? this.enrichBooking(b) : null;
  }

  async createBookingAtomic(input: CreateBookingInput): Promise<BookingRecord> {
    return this.withMutex(async () => {
      await this.expirePendingPaymentBookings();
      const vehicle = this.vehicles.find((v) => v.id === input.vehicleId);
      if (!vehicle) throw new NotFoundError('Selected vehicle was not found.');

      const readiness = this.isVehicleReadyToRent(vehicle);
      if (!readiness.ok) {
        throw new ConflictError(readiness.reason || 'Vehicle is currently unavailable for reservations.');
      }

      const overlap = this.bookings.find(
        (b) =>
          b.vehicleId === input.vehicleId &&
          ACTIVE_STATUSES.has(b.status) &&
          new Date(b.pickupAt).getTime() < input.dropoffAt.getTime() &&
          new Date(b.dropoffAt).getTime() > input.pickupAt.getTime()
      );
      if (overlap) {
        throw new ConflictError(
          'This vehicle is already reserved during part of your selected window. Choose different dates or another vehicle.'
        );
      }

      const pickupLocation = this.locations.find((l) => l.id === input.pickupLocationId);
      const dropoffLocation = this.locations.find((l) => l.id === input.dropoffLocationId);
      if (!pickupLocation || !dropoffLocation) {
        throw new ValidationError('Invalid pickup or drop-off location.');
      }

      const deliveryRates = await this.getBusinessConfig<DeliveryRateConfig>(
        'deliveryRates',
        DEFAULT_DELIVERY_RATES
      );
      const deliveryFeeLkr = computeDeliveryFeeLkr({
        locationType: input.delivery?.locationType ?? 'HUB',
        meetAndGreet: input.delivery?.meetAndGreet ?? false,
        rates: deliveryRates,
      });

      const insuranceCfg = await this.getBusinessConfig<InsuranceBusinessConfig>(
        'insurance',
        DEFAULT_BUSINESS_CONFIGS.insurance
      );
      let insuranceDailyLkr = 0;
      let chosenInsuranceCode: string | null = input.insuranceOptionCode ?? null;
      if (chosenInsuranceCode) {
        const plan = insuranceCfg.plans.find((p) => p.code === chosenInsuranceCode);
        if (!plan) throw new ValidationError('Invalid insurance protection code.');
        if (plan.dailyFeeLkr > 0 && !insuranceCfg.isCompanyApproved) {
          throw new ValidationError(
            'Paid insurance plans cannot be billed until approved in Business Settings.'
          );
        }
        insuranceDailyLkr = plan.dailyFeeLkr;
      }

      const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_LOYALTY_CONFIG);
      let requestedRedeem = Math.max(0, Math.floor(input.redeemLoyaltyPoints ?? 0));
      let loyaltyDiscountLkr = 0;
      if (requestedRedeem > 0) {
        const account = await this.getOrCreateLoyaltyAccount(input.userId);
        if (requestedRedeem > account.pointsBalance) {
          throw new ValidationError('Insufficient DRIVORA Rewards points balance.');
        }
        loyaltyDiscountLkr = requestedRedeem * loyaltyCfg.pointValueLkr;
      }

      const selectedExtras = this.extras.filter((e) => input.extraIds.includes(e.id));
      const quote = calculateAuthoritativeQuote({
        vehicle,
        pickupAt: input.pickupAt,
        dropoffAt: input.dropoffAt,
        driverOption: input.driverOption,
        selectedExtras,
        pricingRules: this.pricingRules,
        pickupLocationId: input.pickupLocationId,
        promoCode: input.promoCode,
        loyaltyDiscountLkr,
        deliveryFeeLkr,
        insuranceDailyLkr,
      });

      const user = this.users.get(input.userId);
      const bookingCode = `DRV-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const nowIso = new Date().toISOString();
      const id = crypto.randomUUID();

      if (requestedRedeem > 0 && (quote.loyaltyDiscountLkr ?? 0) > 0) {
        const redeemedPts = Math.min(
          requestedRedeem,
          Math.ceil((quote.loyaltyDiscountLkr ?? 0) / loyaltyCfg.pointValueLkr)
        );
        await this.adjustLoyaltyPoints({
          userId: input.userId,
          actorUserId: input.userId,
          deltaPoints: -redeemedPts,
          reason: `Redeemed on reservation ${bookingCode}`,
          referenceKey: `redeem-booking-${id}`,
          bookingId: id,
        });
        requestedRedeem = redeemedPts;
      }

      const booking: BookingRecord = {
        id,
        bookingCode,
        userId: input.userId,
        vehicleId: input.vehicleId,
        pickupLocationId: input.pickupLocationId,
        dropoffLocationId: input.dropoffLocationId,
        pickupAt: input.pickupAt.toISOString(),
        dropoffAt: input.dropoffAt.toISOString(),
        status: 'PENDING_PAYMENT',
        paymentExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        driverOption: input.driverOption,
        baseAmountLkr:
          quote.baseAmountLkr +
          quote.chauffeurAmountLkr +
          quote.weekendSurchargeLkr +
          (quote.seasonalAdjustmentLkr ?? 0),
        extrasAmountLkr: quote.extrasAmountLkr,
        discountAmountLkr: quote.discountAmountLkr,
        taxAmountLkr: quote.taxAmountLkr,
        totalAmountLkr: quote.totalAmountLkr,
        depositAmountLkr: quote.depositAmountLkr,
        promoCode: input.promoCode ? input.promoCode.trim().toUpperCase() : null,
        loyaltyPointsRedeemed: requestedRedeem,
        loyaltyDiscountLkr: quote.loyaltyDiscountLkr ?? 0,
        deliveryFeeLkr: quote.deliveryFeeLkr ?? 0,
        insuranceOptionCode: chosenInsuranceCode,
        insuranceAmountLkr: quote.insuranceAmountLkr ?? 0,
        handoverCompletedAt: null,
        returnedAt: null,
        currency: 'LKR',
        notes: input.notes ?? null,
        cancelledAt: null,
        cancellationReason: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        vehicle,
        pickupLocation,
        dropoffLocation,
        user: user ? { id: user.id, email: user.email, fullName: user.fullName, phone: user.phone } : undefined,
        extras: quote.extras.map((e) => ({ id: crypto.randomUUID(), ...e })),
        payments: [
          {
            id: crypto.randomUUID(),
            provider: 'PAYHERE_LK',
            method: 'CARD',
            status: 'PENDING',
            amountLkr: quote.totalAmountLkr,
            transactionRef: null,
            paidAt: null,
          },
        ],
        refunds: [],
      };

      this.bookings.unshift(booking);

      // Deposit ledger row (REQUIRED until payment settled)
      this.deposits.unshift({
        id: crypto.randomUUID(),
        bookingId: id,
        userId: input.userId,
        amountLkr: quote.depositAmountLkr,
        status: 'REQUIRED',
        heldAmountLkr: 0,
        deductedAmountLkr: 0,
        refundedAmountLkr: 0,
        paymentRef: null,
        refundRef: null,
        deductionReason: null,
        evidenceInspectionId: null,
        events: [
          {
            id: crypto.randomUUID(),
            action: 'REQUIRED',
            amountLkr: quote.depositAmountLkr,
            note: 'Refundable security deposit initialized for booking',
            actorUserId: input.userId,
            createdAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
        bookingCode,
      });

      if (input.delivery && input.delivery.locationType !== 'HUB') {
        this.deliveries.unshift({
          id: crypto.randomUUID(),
          bookingId: id,
          locationType: input.delivery.locationType,
          deliveryStatus: 'REQUESTED',
          addressLine: input.delivery.addressLine ?? null,
          hotelName: input.delivery.hotelName ?? null,
          flightNumber: input.delivery.flightNumber ?? null,
          arrivalAt: input.delivery.arrivalAt ? input.delivery.arrivalAt.toISOString() : null,
          instructions: input.delivery.instructions ?? null,
          meetAndGreet: Boolean(input.delivery.meetAndGreet),
          deliveryFeeLkr,
          assignedStaffUserId: null,
          assignedStaffName: null,
          scheduledAt: (input.delivery.arrivalAt ?? input.pickupAt).toISOString(),
          createdAt: nowIso,
          updatedAt: nowIso,
          bookingCode,
          vehicleName: `${vehicle.make} ${vehicle.model}`,
        });
      }

      this.notifyUser(
        input.userId,
        'BOOKING_REQUESTED',
        `Booking Request Submitted · ${bookingCode}`,
        `Your request for ${vehicle.make} ${vehicle.model} is held awaiting payment of LKR ${quote.totalAmountLkr.toLocaleString()}.`,
        { bookingId: id, bookingCode }
      );
      this.addAudit(input.userId, 'BOOKING_CREATED', 'Booking', id, {
        bookingCode,
        totalAmountLkr: quote.totalAmountLkr,
      });

      return this.enrichBooking(booking);
    });
  }

  async cancelBookingAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    reason: string;
  }): Promise<BookingRecord> {
    return this.withMutex(async () => {
      const booking = this.bookings.find((b) => b.id === params.bookingId);
      if (!booking) throw new NotFoundError('Booking not found.');
      if (!params.isAdmin && booking.userId !== params.actorUserId) {
        throw new ForbiddenError('You can only cancel your own reservations.');
      }
      if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') {
        throw new ValidationError(`Cannot cancel a booking in ${booking.status} state.`);
      }

      let refundRef: string | null = null;
      const paid = booking.payments?.find((p) => p.status === 'SUCCEEDED');
      if (paid) {
        refundRef = `RFD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        booking.refunds = booking.refunds ?? [];
        booking.refunds.unshift({
          id: crypto.randomUUID(),
          amountLkr: paid.amountLkr,
          reason: params.reason,
          status: 'PENDING',
          refundRef,
          processedAt: null,
        });
      }

      const nowIso = new Date().toISOString();
      booking.status = 'CANCELLED';
      booking.cancelledAt = nowIso;
      booking.cancellationReason = params.reason;
      booking.updatedAt = nowIso;

      this.restoreRedeemedLoyaltyPoints({
        bookingId: booking.id,
        userId: booking.userId,
        bookingCode: booking.bookingCode,
        actorUserId: params.actorUserId,
        reason: `Restored for cancelled reservation ${booking.bookingCode}`,
        referencePrefix: 'restore-cancelled-booking',
      });

      const dep = this.deposits.find((d) => d.bookingId === booking.id);
      if (dep && dep.status === 'REQUIRED') {
        dep.status = 'RELEASED';
        dep.updatedAt = nowIso;
        dep.events.unshift({
          id: crypto.randomUUID(),
          action: 'RELEASED',
          amountLkr: 0,
          note: `Unpaid reservation cancelled; no deposit was collected (${params.reason})`,
          actorUserId: params.actorUserId,
          createdAt: nowIso,
        });
      }

      const delivery = this.deliveries.find((d) => d.bookingId === booking.id);
      if (delivery && delivery.deliveryStatus !== 'DELIVERED') {
        delivery.deliveryStatus = 'CANCELLED';
        delivery.updatedAt = nowIso;
      }

      this.notifyUser(
        booking.userId,
        'BOOKING_CANCELLED',
        `Booking Cancelled · ${booking.bookingCode}`,
        `Your reservation ${booking.bookingCode} has been cancelled (${params.reason}).`,
        { bookingId: booking.id, bookingCode: booking.bookingCode }
      );
      if (paid && refundRef) {
        this.notifyUser(
          booking.userId,
          'REFUND_STATUS',
          `Refund Pending · ${booking.bookingCode}`,
          `Refund ${refundRef} for LKR ${paid.amountLkr.toLocaleString()} is recorded as pending. It has not been sent to the payment provider and requires provider processing.`,
          {
            bookingId: booking.id,
            bookingCode: booking.bookingCode,
            refundRef,
            amountLkr: paid.amountLkr,
            status: 'PENDING',
          }
        );
      }
      this.addAudit(params.actorUserId, 'BOOKING_CANCELLED', 'Booking', booking.id, { reason: params.reason });
      return this.enrichBooking(booking);
    });
  }

  async updateBookingStatusAdmin(params: {
    bookingId: string;
    actorUserId: string;
    status: BookingStatus;
  }): Promise<BookingRecord> {
    const booking = this.bookings.find((b) => b.id === params.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');
    const prev = booking.status;
    assertBookingStatusTransition(prev, params.status, Boolean(booking.payments?.some((payment) => payment.status === 'SUCCEEDED')));
    booking.status = params.status;
    booking.updatedAt = new Date().toISOString();

    const notifType =
      params.status === 'CONFIRMED'
        ? 'BOOKING_CONFIRMED'
        : params.status === 'CANCELLED'
          ? 'BOOKING_CANCELLED'
          : 'BOOKING_STATUS_UPDATED';

    this.notifyUser(
      booking.userId,
      notifType,
      `Reservation ${booking.bookingCode} · ${params.status}`,
      `Fleet operations updated your reservation status to ${params.status}.`,
      { bookingId: booking.id, bookingCode: booking.bookingCode, status: params.status }
    );
    this.addAudit(params.actorUserId, 'ADMIN_BOOKING_STATUS_UPDATED', 'Booking', booking.id, {
      from: prev,
      to: params.status,
    });
    return this.enrichBooking(booking);
  }

  async listPaymentsForUser(userId: string): Promise<BookingRecord[]> {
    return this.listBookingsForUser(userId);
  }

  // Test-only payment simulator. The public API never calls this method; production settlement
  // must come from a verified payment-provider callback.
  async confirmPaymentAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    method: string;
    provider?: string;
  }): Promise<BookingRecord> {
    if (process.env.NODE_ENV !== 'test') {
      throw new AppError(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'Local payment simulation is available only in automated tests.');
    }
    return this.withMutex(async () => {
      const booking = this.bookings.find((b) => b.id === params.bookingId);
      if (!booking) throw new NotFoundError('Booking not found.');
      if (!params.isAdmin && booking.userId !== params.actorUserId) {
        throw new ForbiddenError('Not authorized to settle this reservation.');
      }
      if (booking.status === 'CANCELLED') {
        throw new ValidationError('Cancelled reservations cannot be paid.');
      }
      if (booking.payments?.some((p) => p.status === 'SUCCEEDED')) {
        throw new ConflictError('Payment has already been completed for this reservation.');
      }

      const txRef = `TXN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const confirmedAtIso = new Date().toISOString();
      const pending = booking.payments?.find((p) => p.status === 'PENDING');
      if (pending) {
        pending.status = 'SUCCEEDED';
        pending.method = params.method;
        pending.provider = params.provider ?? 'PAYHERE_LK';
        pending.transactionRef = txRef;
        pending.paidAt = confirmedAtIso;
      }
      booking.status = 'CONFIRMED';
      booking.updatedAt = confirmedAtIso;

      // Update Deposit ledger -> HELD
      const dep = this.deposits.find((d) => d.bookingId === booking.id);
      if (dep) {
        dep.status = 'HELD';
        dep.heldAmountLkr = dep.amountLkr;
        dep.paymentRef = txRef;
        dep.updatedAt = confirmedAtIso;
        dep.events.unshift({
          id: crypto.randomUUID(),
          action: 'HELD',
          amountLkr: dep.amountLkr,
          note: `Deposit authorization held upon payment confirmation (${txRef})`,
          actorUserId: params.actorUserId,
          createdAt: confirmedAtIso,
        });
      }

      // Update delivery status to CONFIRMED if present
      const delivery = this.deliveries.find((d) => d.bookingId === booking.id);
      if (delivery && delivery.deliveryStatus === 'REQUESTED') {
        delivery.deliveryStatus = 'CONFIRMED';
        delivery.updatedAt = confirmedAtIso;
      }

      // Earn Loyalty Points idempotently
      const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_LOYALTY_CONFIG);
      const account = await this.getOrCreateLoyaltyAccount(booking.userId);
      const { earnMultiplier } = computeLoyaltyTier(account.lifetimePoints, loyaltyCfg.tiers);
      const earnedPoints = Math.max(
        10,
        Math.round((booking.totalAmountLkr / 1000) * loyaltyCfg.pointsPer1000Lkr * earnMultiplier)
      );
      await this.adjustLoyaltyPoints({
        userId: booking.userId,
        actorUserId: params.actorUserId,
        deltaPoints: earnedPoints,
        reason: `Earned on booking ${booking.bookingCode}`,
        referenceKey: `earn-payment-${booking.id}`,
        bookingId: booking.id,
      });

      // Partner Payout ledger entry if vehicle belongs to partner
      const vehicle = this.vehicles.find((v) => v.id === booking.vehicleId);
      if (vehicle?.partnerId) {
        const partner = this.partners.find((p) => p.id === vehicle.partnerId);
        if (partner && !this.partnerPayouts.some((pp) => pp.bookingId === booking.id)) {
          const commissionLkr = Math.round((booking.totalAmountLkr * partner.commissionPercent) / 100);
          const netPayoutLkr = Math.max(0, booking.totalAmountLkr - commissionLkr);
          this.partnerPayouts.unshift({
            id: crypto.randomUUID(),
            partnerId: partner.id,
            bookingId: booking.id,
            grossAmountLkr: booking.totalAmountLkr,
            commissionLkr,
            netPayoutLkr,
            status: 'PENDING_PROVIDER_CONFIG',
            payoutRef: null,
            notes: 'Awaiting configured automated disbursement bank/gateway settlement provider',
            paidAt: null,
            createdAt: confirmedAtIso,
            bookingCode: booking.bookingCode,
          });
        }
      }

      this.notifyUser(
        booking.userId,
        'BOOKING_CONFIRMED',
        `Booking Confirmed · ${booking.bookingCode}`,
        `${booking.vehicle ? `${booking.vehicle.make} ${booking.vehicle.model}` : 'Your vehicle'} is confirmed for pickup.`,
        { bookingId: booking.id, bookingCode: booking.bookingCode }
      );
      this.notifyUser(
        booking.userId,
        'PAYMENT_RECEIVED',
        `Payment Received · ${booking.bookingCode}`,
        `LKR ${booking.totalAmountLkr.toLocaleString()} received via ${params.method} (Ref: ${txRef}). Earned ${earnedPoints} DRIVORA Rewards points.`,
        {
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          transactionRef: txRef,
          amountLkr: booking.totalAmountLkr,
        }
      );

      this.addAudit(params.actorUserId, 'PAYMENT_CONFIRMED', 'Booking', booking.id, { transactionRef: txRef });
      return this.enrichBooking(booking);
    });
  }

  // ==================== Verified Reviews ====================
  async listReviews(vehicleId?: string, includeHidden = false): Promise<ReviewRecord[]> {
    return this.reviews.filter((r) => {
      if (vehicleId && r.vehicleId !== vehicleId) return false;
      if (!includeHidden && r.moderationStatus === 'HIDDEN') return false;
      return true;
    });
  }

  async createReview(params: {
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
  }): Promise<ReviewRecord> {
    const booking = this.bookings.find((b) => b.id === params.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.userId !== params.userId) {
      throw new ForbiddenError('You can only review your own completed rentals.');
    }
    if (booking.status !== 'COMPLETED') {
      throw new ValidationError('Verified reviews can only be submitted after rental completion (COMPLETED status).');
    }
    if (this.reviews.some((r) => r.bookingId === params.bookingId)) {
      throw new ConflictError('A review has already been submitted for this booking.');
    }

    const user = this.users.get(params.userId);
    const vehicle = this.vehicles.find((v) => v.id === booking.vehicleId);
    const review: ReviewRecord = {
      id: crypto.randomUUID(),
      bookingId: params.bookingId,
      userId: params.userId,
      vehicleId: booking.vehicleId,
      rating: params.rating,
      ratingCondition: params.ratingCondition ?? params.rating,
      ratingCleanliness: params.ratingCleanliness ?? params.rating,
      ratingPickup: params.ratingPickup ?? params.rating,
      ratingReturn: params.ratingReturn ?? params.rating,
      ratingCommunication: params.ratingCommunication ?? params.rating,
      title: params.title,
      comment: params.comment,
      isVerified: true,
      moderationStatus: 'APPROVED',
      adminResponse: null,
      photoBlobKeys: params.photoBlobKeys ?? [],
      createdAt: new Date().toISOString(),
      authorName: user?.fullName ?? 'Verified Driver',
      vehicleName: vehicle ? `${vehicle.make} ${vehicle.model}` : undefined,
    };
    this.reviews.unshift(review);
    return review;
  }

  async moderateReviewAdmin(params: {
    reviewId: string;
    adminUserId: string;
    moderationStatus: 'APPROVED' | 'PENDING' | 'HIDDEN';
    adminResponse?: string;
  }): Promise<ReviewRecord> {
    const review = this.reviews.find((r) => r.id === params.reviewId);
    if (!review) throw new NotFoundError('Review not found.');
    review.moderationStatus = params.moderationStatus;
    if (params.adminResponse !== undefined) review.adminResponse = params.adminResponse;
    this.addAudit(params.adminUserId, 'REVIEW_MODERATED', 'Review', review.id, params);
    return review;
  }

  // ==================== Maintenance ====================
  async listMaintenance(vehicleId?: string): Promise<MaintenanceRecordDto[]> {
    return vehicleId ? this.maintenance.filter((m) => m.vehicleId === vehicleId) : this.maintenance;
  }

  async createMaintenance(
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
  ): Promise<MaintenanceRecordDto> {
    const vehicle = this.vehicles.find((v) => v.id === input.vehicleId);
    if (!vehicle) throw new NotFoundError('Vehicle not found.');
    const record: MaintenanceRecordDto = {
      id: crypto.randomUUID(),
      vehicleId: input.vehicleId,
      vehicleName: `${vehicle.make} ${vehicle.model}`,
      plateNumber: vehicle.plateNumber,
      category: input.category ?? 'GENERAL',
      title: input.title,
      description: input.description,
      serviceCenter: input.serviceCenter,
      technicianName: input.technicianName ?? null,
      costLkr: input.costLkr,
      odometerKm: input.odometerKm,
      nextServiceKm: input.nextServiceKm ?? null,
      nextServiceDueAt: input.nextServiceDueAt ? input.nextServiceDueAt.toISOString() : null,
      downtimeHours: input.downtimeHours ?? 0,
      scheduledAt: input.scheduledAt.toISOString(),
      completedAt: null,
      status: input.status ?? 'SCHEDULED',
      createdAt: new Date().toISOString(),
    };
    if (record.status === 'IN_PROGRESS') {
      vehicle.status = 'MAINTENANCE';
    }
    this.maintenance.unshift(record);
    this.addAudit(actorUserId, 'MAINTENANCE_LOGGED', 'MaintenanceRecord', record.id, { costLkr: input.costLkr });
    return record;
  }

  async updateMaintenance(
    actorUserId: string,
    id: string,
    input: { status: MaintenanceStatus; completedAt?: Date | null; costLkr?: number; downtimeHours?: number }
  ): Promise<MaintenanceRecordDto> {
    const record = this.maintenance.find((m) => m.id === id);
    if (!record) throw new NotFoundError('Maintenance record not found.');
    record.status = input.status;
    record.completedAt = input.status === 'COMPLETED' ? (input.completedAt ?? new Date()).toISOString() : null;
    if (input.costLkr !== undefined) record.costLkr = input.costLkr;
    if (input.downtimeHours !== undefined) record.downtimeHours = input.downtimeHours;

    const vehicle = this.vehicles.find((v) => v.id === record.vehicleId);
    if (vehicle) {
      if (input.status === 'IN_PROGRESS') vehicle.status = 'MAINTENANCE';
      if (input.status === 'COMPLETED') vehicle.status = 'AVAILABLE';
    }
    this.addAudit(actorUserId, 'MAINTENANCE_UPDATED', 'MaintenanceRecord', id, input);
    return record;
  }

  // ==================== Module 1: Inspections, Handover, Incidents, Roadside ====================
  async listInspections(filters?: { bookingId?: string; vehicleId?: string; userId?: string }): Promise<VehicleInspectionRecord[]> {
    return this.inspections.filter((i) => {
      if (filters?.bookingId && i.bookingId !== filters.bookingId) return false;
      if (filters?.vehicleId && i.vehicleId !== filters.vehicleId) return false;
      if (filters?.userId && i.customerId !== filters.userId) return false;
      return true;
    });
  }

  async getInspectionById(id: string): Promise<VehicleInspectionRecord | null> {
    return this.inspections.find((i) => i.id === id) ?? null;
  }

  async upsertInspectionAdmin(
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
  ): Promise<VehicleInspectionRecord> {
    const booking = this.bookings.find((b) => b.id === input.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');

    const nowIso = new Date().toISOString();
    let existing = this.inspections.find(
      (i) => i.bookingId === input.bookingId && i.inspectionType === input.inspectionType
    );
    if (existing) {
      existing.odometerKm = input.odometerKm;
      existing.fuelLevelPercent = input.fuelLevelPercent;
      existing.conditionChecklist = input.conditionChecklist;
      existing.damageRecords = input.damageRecords;
      existing.notes = input.notes ?? existing.notes;
      if (input.staffAcknowledge) {
        existing.staffAcknowledgedAt = nowIso;
      }
      existing.updatedAt = nowIso;
    } else {
      const v = this.vehicles.find((item) => item.id === booking.vehicleId);
      existing = {
        id: crypto.randomUUID(),
        bookingId: booking.id,
        vehicleId: booking.vehicleId,
        inspectionType: input.inspectionType,
        inspectorUserId: actorUserId,
        customerId: booking.userId,
        odometerKm: input.odometerKm,
        fuelLevelPercent: input.fuelLevelPercent,
        conditionChecklist: input.conditionChecklist,
        damageRecords: input.damageRecords,
        notes: input.notes ?? null,
        photos: [],
        customerAcknowledgedAt: null,
        customerAcknowledgementNote: null,
        legalNotice: LEGAL_ACKNOWLEDGEMENT_NOTICE,
        staffAcknowledgedAt: input.staffAcknowledge ? nowIso : null,
        createdAt: nowIso,
        updatedAt: nowIso,
        vehicleName: v ? `${v.make} ${v.model}` : undefined,
        bookingCode: booking.bookingCode,
      };
      this.inspections.unshift(existing);
    }

    if (input.odometerKm > 0) {
      const v = this.vehicles.find((item) => item.id === booking.vehicleId);
      if (v && input.odometerKm > v.mileageKm) {
        v.mileageKm = input.odometerKm;
      }
    }

    this.addAudit(actorUserId, `INSPECTION_${input.inspectionType}_SAVED`, 'VehicleInspection', existing.id, {
      bookingId: booking.id,
      odometerKm: input.odometerKm,
    });
    return existing;
  }

  async attachInspectionPhotoAdmin(
    actorUserId: string,
    inspectionId: string,
    photo: InspectionPhotoItem
  ): Promise<VehicleInspectionRecord> {
    const ins = this.inspections.find((i) => i.id === inspectionId);
    if (!ins) throw new NotFoundError('Inspection record not found.');
    ins.photos.push(photo);
    ins.updatedAt = new Date().toISOString();
    this.addAudit(actorUserId, 'INSPECTION_PHOTO_ATTACHED', 'VehicleInspection', inspectionId, {
      section: photo.section,
      blobKey: photo.blobKey,
    });
    return ins;
  }

  async acknowledgeInspectionCustomer(params: {
    inspectionId: string;
    customerUserId: string;
    note?: string;
  }): Promise<VehicleInspectionRecord> {
    const ins = this.inspections.find((i) => i.id === params.inspectionId);
    if (!ins) throw new NotFoundError('Inspection record not found.');
    if (ins.customerId !== params.customerUserId) {
      throw new ForbiddenError('You can only acknowledge inspections for your own reservation.');
    }
    const nowIso = new Date().toISOString();
    ins.customerAcknowledgedAt = nowIso;
    ins.customerAcknowledgementNote = params.note ?? null;
    ins.updatedAt = nowIso;
    this.addAudit(params.customerUserId, 'INSPECTION_CUSTOMER_ACKNOWLEDGED', 'VehicleInspection', ins.id);
    return ins;
  }

  async getBookingHandovers(bookingId: string): Promise<HandoverRecordDto[]> {
    return this.handovers.filter((h) => h.bookingId === bookingId);
  }

  async listAllHandovers(): Promise<HandoverRecordDto[]> {
    return this.handovers;
  }

  async advanceHandoverStep(params: {
    bookingId: string;
    phase: HandoverPhase;
    stepKey: string;
    actorUserId: string;
    isAdmin: boolean;
    notes?: string;
  }): Promise<HandoverRecordDto> {
    if (!params.isAdmin) {
      throw new ForbiddenError('Only authorized operations staff can advance vehicle handover workflow steps.');
    }
    const booking = this.bookings.find((b) => b.id === params.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');

    const defs = params.phase === 'PICKUP' ? PICKUP_HANDOVER_STEPS : RETURN_HANDOVER_STEPS;
    const targetDef = defs.find((d) => d.key === params.stepKey);
    if (!targetDef) throw new ValidationError(`Invalid handover step "${params.stepKey}" for ${params.phase} phase.`);

    const nowIso = new Date().toISOString();
    let record = this.handovers.find((h) => h.bookingId === params.bookingId && h.phase === params.phase);
    if (!record) {
      record = {
        id: crypto.randomUUID(),
        bookingId: params.bookingId,
        phase: params.phase,
        currentStep: 0,
        stepsCompleted: [],
        staffUserId: params.actorUserId,
        kycVerifiedSnapshot: false,
        paymentVerifiedSnapshot: false,
        pickupInspectionId: null,
        returnInspectionId: null,
        depositReconciled: false,
        customerAcknowledged: false,
        staffAcknowledged: false,
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.handovers.unshift(record);
    }

    if (record.stepsCompleted.some((s) => s.key === targetDef.key)) {
      return record;
    }

    if (targetDef.stepNumber !== record.currentStep + 1) {
      throw new ValidationError(
        `Handover workflow enforces sequential completion. Expected step ${record.currentStep + 1}, received ${targetDef.stepNumber} (${targetDef.key}).`
      );
    }

    const profile = await this.getCustomerProfile(booking.userId);
    const pickupIns = this.inspections.find(
      (i) => i.bookingId === booking.id && i.inspectionType === 'PICKUP'
    );
    const returnIns = this.inspections.find(
      (i) => i.bookingId === booking.id && i.inspectionType === 'RETURN'
    );
    const dep = this.deposits.find((d) => d.bookingId === booking.id);

    if (params.phase === 'PICKUP') {
      if (targetDef.key === 'KYC_ELIGIBILITY_CHECK') {
        const licenseExpired =
          profile?.licenseExpiry && new Date(profile.licenseExpiry).getTime() <= Date.now();
        if (!profile || profile.kycStatus !== 'VERIFIED' || licenseExpired) {
          throw new ValidationError(
            'Handover blocked: Customer driver profile must have KYC_STATUS VERIFIED with an unexpired license before release.'
          );
        }
        record.kycVerifiedSnapshot = true;
      }
      if (targetDef.key === 'PAYMENT_VERIFIED') {
        if (!booking.payments?.some((p) => p.status === 'SUCCEEDED')) {
          throw new ValidationError('Handover blocked: Booking payment is not settled.');
        }
        record.paymentVerifiedSnapshot = true;
      }
      if (targetDef.key === 'PICKUP_INSPECTION') {
        if (!pickupIns) {
          throw new ValidationError('Handover blocked: Complete digital PICKUP inspection before advancing.');
        }
        record.pickupInspectionId = pickupIns.id;
      }
      if (targetDef.key === 'CUSTOMER_ACK') {
        if (!pickupIns?.customerAcknowledgedAt) {
          throw new ValidationError('Handover blocked: Customer must acknowledge the pickup inspection first.');
        }
        record.customerAcknowledged = true;
      }
      if (targetDef.key === 'STAFF_ACK') {
        if (!pickupIns?.staffAcknowledgedAt) {
          throw new ValidationError('Handover blocked: Staff inspection sign-off is required.');
        }
        record.staffAcknowledged = true;
      }
      if (targetDef.key === 'KEYS_HANDED_OVER') {
        if (!record.pickupInspectionId || !record.customerAcknowledged || !record.staffAcknowledged || !record.kycVerifiedSnapshot) {
          throw new ValidationError('Handover blocked: Inspection, acknowledgements, and KYC verification are mandatory.');
        }
        booking.status = 'ACTIVE';
        booking.handoverCompletedAt = nowIso;
        booking.updatedAt = nowIso;
        record.completedAt = nowIso;
        this.notifyUser(
          booking.userId,
          'BOOKING_STATUS_UPDATED',
          `Vehicle Handed Over · ${booking.bookingCode}`,
          'Pickup handover completed and your DRIVORA rental is now ACTIVE.',
          { bookingId: booking.id, bookingCode: booking.bookingCode }
        );
      }
    } else {
      // RETURN PHASE
      if (targetDef.key === 'RETURN_INSPECTION') {
        if (!returnIns) {
          throw new ValidationError('Return blocked: Complete digital RETURN inspection first.');
        }
        record.returnInspectionId = returnIns.id;
      }
      if (targetDef.key === 'CUSTOMER_ACK') {
        if (!returnIns?.customerAcknowledgedAt) {
          throw new ValidationError('Return blocked: Customer must acknowledge the return inspection.');
        }
        record.customerAcknowledged = true;
      }
      if (targetDef.key === 'STAFF_ACK') {
        if (!returnIns?.staffAcknowledgedAt) {
          throw new ValidationError('Return blocked: Staff return inspection sign-off is required.');
        }
        record.staffAcknowledged = true;
      }
      if (targetDef.key === 'DEPOSIT_RECONCILED') {
        if (!dep || !['RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'DEDUCTED', 'RECONCILED'].includes(dep.status)) {
          throw new ValidationError(
            'Return blocked: Deposit must be reconciled (RELEASED / REFUNDED / PARTIALLY_REFUNDED / DEDUCTED) before closing.'
          );
        }
        record.depositReconciled = true;
      }
      if (targetDef.key === 'RENTAL_CLOSED') {
        booking.status = 'COMPLETED';
        booking.returnedAt = nowIso;
        booking.updatedAt = nowIso;
        record.completedAt = nowIso;
        this.notifyUser(
          booking.userId,
          'BOOKING_STATUS_UPDATED',
          `Rental Completed · ${booking.bookingCode}`,
          'Return inspection and deposit reconciliation finished. Thank you for driving with DRIVORA.',
          { bookingId: booking.id, bookingCode: booking.bookingCode }
        );
      }
    }

    record.currentStep = targetDef.stepNumber;
    record.staffUserId = params.actorUserId;
    record.stepsCompleted.push({
      stepNumber: targetDef.stepNumber,
      key: targetDef.key,
      label: targetDef.label,
      completedAt: nowIso,
      actorUserId: params.actorUserId,
      notes: params.notes,
    });
    record.updatedAt = nowIso;

    this.addAudit(params.actorUserId, `HANDOVER_${params.phase}_${targetDef.key}`, 'HandoverRecord', record.id, {
      bookingId: booking.id,
      stepNumber: targetDef.stepNumber,
    });
    return record;
  }

  async listIncidents(filters?: { userId?: string; bookingId?: string }): Promise<IncidentReportRecord[]> {
    return this.incidents.filter((i) => {
      if (filters?.userId && i.reporterUserId !== filters.userId) return false;
      if (filters?.bookingId && i.bookingId !== filters.bookingId) return false;
      return true;
    });
  }

  async getIncidentById(id: string): Promise<IncidentReportRecord | null> {
    return this.incidents.find((i) => i.id === id) ?? null;
  }

  async createIncident(
    reporterUserId: string,
    isAdmin: boolean,
    input: {
      bookingId: string;
      category: IncidentCategory;
      locationText: string;
      description: string;
      occurredAt: Date;
    }
  ): Promise<IncidentReportRecord> {
    const booking = this.bookings.find((b) => b.id === input.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');
    if (!isAdmin && booking.userId !== reporterUserId) {
      throw new ForbiddenError('You can only file incident reports for your own rentals.');
    }

    const nowIso = new Date().toISOString();
    const record: IncidentReportRecord = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      vehicleId: booking.vehicleId,
      reporterUserId,
      category: input.category,
      status: 'OPEN',
      locationText: input.locationText,
      description: input.description,
      occurredAt: input.occurredAt.toISOString(),
      photoBlobKeys: [],
      assignedStaffUserId: null,
      resolutionNotes: null,
      resolvedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      bookingCode: booking.bookingCode,
      vehicleName: booking.vehicle ? `${booking.vehicle.make} ${booking.vehicle.model}` : undefined,
    };
    this.incidents.unshift(record);
    this.addAudit(reporterUserId, 'INCIDENT_REPORTED', 'IncidentReport', record.id, {
      bookingId: booking.id,
      category: input.category,
    });
    return record;
  }

  async attachIncidentPhoto(
    actorUserId: string,
    isAdmin: boolean,
    incidentId: string,
    photo: { id: string; blobKey: string; contentType: string; uploadedAt: string }
  ): Promise<IncidentReportRecord> {
    const inc = this.incidents.find((i) => i.id === incidentId);
    if (!inc) throw new NotFoundError('Incident report not found.');
    if (!isAdmin && inc.reporterUserId !== actorUserId) {
      throw new ForbiddenError('You can only upload scene photos to your own incident reports.');
    }
    inc.photoBlobKeys.push(photo);
    inc.updatedAt = new Date().toISOString();
    return inc;
  }

  async updateIncidentAdmin(
    adminUserId: string,
    incidentId: string,
    input: { status: IncidentStatus; assignedStaffUserId?: string | null; resolutionNotes?: string }
  ): Promise<IncidentReportRecord> {
    const inc = this.incidents.find((i) => i.id === incidentId);
    if (!inc) throw new NotFoundError('Incident report not found.');
    const nowIso = new Date().toISOString();
    inc.status = input.status;
    if (input.assignedStaffUserId !== undefined) inc.assignedStaffUserId = input.assignedStaffUserId;
    if (input.resolutionNotes !== undefined) inc.resolutionNotes = input.resolutionNotes;
    if (['RESOLVED', 'CLOSED'].includes(input.status)) {
      inc.resolvedAt = nowIso;
    }
    inc.updatedAt = nowIso;
    this.addAudit(adminUserId, 'INCIDENT_UPDATED', 'IncidentReport', incidentId, input);
    return inc;
  }

  async listRoadsideRequests(userId?: string): Promise<RoadsideAssistanceRecord[]> {
    return userId ? this.roadsideRequests.filter((r) => r.userId === userId) : this.roadsideRequests;
  }

  async createRoadsideRequest(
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
  ): Promise<RoadsideAssistanceRecord> {
    const booking = this.bookings.find((b) => b.id === input.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.userId !== userId) {
      throw new ForbiddenError('You can only request assistance for your own reservations.');
    }

    const nowIso = new Date().toISOString();
    const req: RoadsideAssistanceRecord = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      userId,
      issueType: input.issueType,
      status: 'REQUESTED',
      sharedLocationText: input.locationOptIn ? (input.sharedLocationText ?? null) : null,
      sharedLat: input.locationOptIn ? (input.sharedLat ?? null) : null,
      sharedLng: input.locationOptIn ? (input.sharedLng ?? null) : null,
      locationOptIn: Boolean(input.locationOptIn),
      contactPhone: input.contactPhone ?? null,
      notes: input.notes ?? null,
      staffNotes: null,
      resolvedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      bookingCode: booking.bookingCode,
    };
    this.roadsideRequests.unshift(req);
    this.addAudit(userId, 'ROADSIDE_REQUEST_CREATED', 'RoadsideAssistanceRequest', req.id, {
      bookingId: booking.id,
    });
    return req;
  }

  async updateRoadsideRequestAdmin(
    adminUserId: string,
    id: string,
    input: { status: AssistanceStatus; staffNotes?: string }
  ): Promise<RoadsideAssistanceRecord> {
    const req = this.roadsideRequests.find((r) => r.id === id);
    if (!req) throw new NotFoundError('Roadside assistance request not found.');
    const nowIso = new Date().toISOString();
    req.status = input.status;
    if (input.staffNotes !== undefined) req.staffNotes = input.staffNotes;
    if (input.status === 'RESOLVED') req.resolvedAt = nowIso;
    req.updatedAt = nowIso;
    this.notifyUser(
      req.userId,
      'ROADSIDE_ASSISTANCE_UPDATED',
      `Roadside Support Update · ${req.bookingCode ?? ''}`,
      `Assistance request status is now ${input.status}${input.staffNotes ? `: ${input.staffNotes}` : '.'}`,
      { roadsideRequestId: req.id }
    );
    this.addAudit(adminUserId, 'ROADSIDE_REQUEST_UPDATED', 'RoadsideAssistanceRequest', id, input);
    return req;
  }

  // ==================== Modules 3 & 4: Deliveries ====================
  async listDeliveries(userId?: string): Promise<DeliveryScheduleRecord[]> {
    if (!userId) return this.deliveries;
    const ownedBookingIds = new Set(this.bookings.filter((b) => b.userId === userId).map((b) => b.id));
    return this.deliveries.filter((d) => ownedBookingIds.has(d.bookingId));
  }

  async updateDeliveryAdmin(
    adminUserId: string,
    deliveryId: string,
    input: {
      deliveryStatus?: DeliveryStatus;
      assignedStaffUserId?: string | null;
      assignedStaffName?: string | null;
      instructions?: string;
    }
  ): Promise<DeliveryScheduleRecord> {
    const d = this.deliveries.find((item) => item.id === deliveryId);
    if (!d) throw new NotFoundError('Delivery schedule not found.');

    // Staff overlap conflict check (+- 2h window)
    if (input.assignedStaffUserId) {
      const targetMs = new Date(d.scheduledAt).getTime();
      const conflict = this.deliveries.find(
        (other) =>
          other.id !== d.id &&
          other.assignedStaffUserId === input.assignedStaffUserId &&
          other.deliveryStatus !== 'CANCELLED' &&
          other.deliveryStatus !== 'DELIVERED' &&
          other.deliveryStatus !== 'COLLECTED' &&
          Math.abs(new Date(other.scheduledAt).getTime() - targetMs) < 2 * 60 * 60 * 1000
      );
      if (conflict) {
        throw new ConflictError(
          `Assigned staff member already has delivery ${conflict.bookingCode ?? conflict.id} scheduled within 2 hours.`
        );
      }
      d.assignedStaffUserId = input.assignedStaffUserId;
    } else if (input.assignedStaffUserId === null) {
      d.assignedStaffUserId = null;
    }

    if (input.assignedStaffName !== undefined) d.assignedStaffName = input.assignedStaffName;
    if (input.instructions !== undefined) d.instructions = input.instructions;
    if (input.deliveryStatus !== undefined) d.deliveryStatus = input.deliveryStatus;
    d.updatedAt = new Date().toISOString();

    const booking = this.bookings.find((b) => b.id === d.bookingId);
    if (booking && input.deliveryStatus) {
      this.notifyUser(
        booking.userId,
        'DELIVERY_STATUS_UPDATED',
        `Delivery Update · ${booking.bookingCode}`,
        `Vehicle delivery status updated to ${input.deliveryStatus}.`,
        { bookingId: booking.id, deliveryStatus: input.deliveryStatus }
      );
    }

    this.addAudit(adminUserId, 'DELIVERY_UPDATED', 'DeliverySchedule', d.id, input);
    return d;
  }

  // ==================== Module 5: Rewards & Loyalty ====================
  async getOrCreateLoyaltyAccount(userId: string): Promise<LoyaltyAccountRecord> {
    let acc = this.loyaltyAccounts.get(userId);
    if (!acc) {
      const nowIso = new Date().toISOString();
      acc = {
        id: crypto.randomUUID(),
        userId,
        pointsBalance: 0,
        lifetimePoints: 0,
        tier: 'MEMBER',
        referralCode: `DRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        referredByUserId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.loyaltyAccounts.set(userId, acc);
    }
    return {
      ...acc,
      transactions: this.loyaltyTransactions.filter((t) => t.userId === userId).slice(0, 30),
    };
  }

  async listAllLoyaltyAccounts() {
    const results: Array<LoyaltyAccountRecord & { user?: Pick<AuthUser, 'email' | 'fullName'> }> = [];
    for (const acc of this.loyaltyAccounts.values()) {
      const u = this.users.get(acc.userId);
      results.push({
        ...acc,
        transactions: this.loyaltyTransactions.filter((t) => t.userId === acc.userId).slice(0, 15),
        user: u ? { email: u.email, fullName: u.fullName } : undefined,
      });
    }
    return results;
  }

  async applyReferralCode(userId: string, referralCode: string): Promise<LoyaltyAccountRecord> {
    const normalized = referralCode.trim().toUpperCase();
    const myAcc = await this.getOrCreateLoyaltyAccount(userId);
    if (myAcc.referredByUserId) {
      throw new ConflictError('A referral code has already been applied to your account.');
    }

    const referrer = Array.from(this.loyaltyAccounts.values()).find(
      (a) => a.referralCode.toUpperCase() === normalized
    );
    if (!referrer || referrer.userId === userId) {
      throw new ValidationError('Invalid referral code or self-referral is not allowed.');
    }

    const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_LOYALTY_CONFIG);
    const bonus = loyaltyCfg.referralBonusPoints;
    const rawMyAcc = this.loyaltyAccounts.get(userId)!;
    rawMyAcc.referredByUserId = referrer.userId;

    await this.adjustLoyaltyPoints({
      userId,
      actorUserId: userId,
      deltaPoints: bonus,
      reason: `Referral welcome bonus (${normalized})`,
      referenceKey: `referral-welcome-${userId}`,
    });
    await this.adjustLoyaltyPoints({
      userId: referrer.userId,
      actorUserId: userId,
      deltaPoints: bonus,
      reason: `Referral reward for inviting ${this.users.get(userId)?.fullName ?? 'member'}`,
      referenceKey: `referral-inviter-${userId}`,
    });

    return this.getOrCreateLoyaltyAccount(userId);
  }

  async adjustLoyaltyPoints(params: {
    userId: string;
    actorUserId: string;
    deltaPoints: number;
    reason: string;
    referenceKey: string;
    bookingId?: string;
  }): Promise<LoyaltyAccountRecord> {
    // Idempotency by referenceKey
    if (this.loyaltyTransactions.some((t) => t.referenceKey === params.referenceKey)) {
      return this.getOrCreateLoyaltyAccount(params.userId);
    }

    await this.getOrCreateLoyaltyAccount(params.userId);
    const acc = this.loyaltyAccounts.get(params.userId)!;

    if (params.deltaPoints < 0 && acc.pointsBalance + params.deltaPoints < 0) {
      throw new ValidationError('Points adjustment would cause negative loyalty balance.');
    }

    const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_LOYALTY_CONFIG);
    acc.pointsBalance += params.deltaPoints;
    if (params.deltaPoints > 0) {
      acc.lifetimePoints += params.deltaPoints;
    }
    acc.tier = computeLoyaltyTier(acc.lifetimePoints, loyaltyCfg.tiers).tier;
    acc.updatedAt = new Date().toISOString();

    this.loyaltyTransactions.unshift({
      id: crypto.randomUUID(),
      accountId: acc.id,
      userId: params.userId,
      deltaPoints: params.deltaPoints,
      reason: params.reason,
      referenceKey: params.referenceKey,
      bookingId: params.bookingId ?? null,
      actorUserId: params.actorUserId,
      createdAt: new Date().toISOString(),
    });

    return this.getOrCreateLoyaltyAccount(params.userId);
  }

  // ==================== Module 6: Saved Itineraries ====================
  async listSavedItineraries(userId: string): Promise<SavedItineraryRecord[]> {
    return this.savedItineraries.filter((i) => i.userId === userId);
  }

  async createSavedItinerary(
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
  ): Promise<SavedItineraryRecord> {
    const item: SavedItineraryRecord = {
      id: crypto.randomUUID(),
      userId,
      title: input.title,
      originCity: input.originCity,
      destinationCity: input.destinationCity,
      stops: input.stops,
      recommendedVehicleId: input.recommendedVehicleId ?? null,
      estimatedDays: input.estimatedDays,
      estimatedBudgetLkr: input.estimatedBudgetLkr,
      aiNotes: input.aiNotes ?? null,
      createdAt: new Date().toISOString(),
    };
    this.savedItineraries.unshift(item);
    return item;
  }

  async deleteSavedItinerary(userId: string, id: string): Promise<void> {
    const idx = this.savedItineraries.findIndex((i) => i.id === id);
    if (idx === -1) throw new NotFoundError('Saved itinerary not found.');
    if (this.savedItineraries[idx].userId !== userId) {
      throw new ForbiddenError('Cannot delete another user’s saved itinerary.');
    }
    this.savedItineraries.splice(idx, 1);
  }

  // ==================== Modules 8 & 16: Compliance Documents ====================
  async listComplianceDocuments(vehicleId?: string): Promise<ComplianceDocumentRecord[]> {
    const now = new Date();
    return this.complianceDocs
      .filter((d) => !vehicleId || d.vehicleId === vehicleId)
      .map((d) => ({
        ...d,
        status: d.status === 'PENDING_VERIFICATION' ? 'PENDING_VERIFICATION' : computeComplianceStatus(d.expiresAt, now),
      }));
  }

  async getComplianceDocumentById(id: string): Promise<ComplianceDocumentRecord | null> {
    return this.complianceDocs.find((d) => d.id === id) ?? null;
  }

  async createComplianceDocument(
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
  ): Promise<ComplianceDocumentRecord> {
    const v = this.vehicles.find((item) => item.id === input.vehicleId);
    if (!v) throw new NotFoundError('Vehicle not found.');
    if (!isAdmin) {
      const partner = this.partners.find((p) => p.userId === actorUserId);
      if (!partner || v.partnerId !== partner.id) {
        throw new ForbiddenError('You can only upload compliance documents for your own vehicles.');
      }
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const computedStatus: ComplianceStatus = isAdmin
      ? computeComplianceStatus(input.expiresAt, now)
      : 'PENDING_VERIFICATION';

    const doc: ComplianceDocumentRecord = {
      id: crypto.randomUUID(),
      vehicleId: input.vehicleId,
      docType: input.docType,
      title: input.title,
      referenceNumber: input.referenceNumber ?? null,
      blobKey: input.blobKey ?? null,
      contentType: input.contentType ?? null,
      issuedAt: input.issuedAt ? input.issuedAt.toISOString() : null,
      expiresAt: input.expiresAt.toISOString(),
      status: computedStatus,
      verifiedByUserId: isAdmin ? actorUserId : null,
      verifiedAt: isAdmin ? nowIso : null,
      renewalNotes: input.renewalNotes ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
      vehicleName: `${v.make} ${v.model}`,
      plateNumber: v.plateNumber,
    };
    this.complianceDocs.unshift(doc);
    this.addAudit(actorUserId, 'COMPLIANCE_DOC_CREATED', 'ComplianceDocument', doc.id, {
      vehicleId: v.id,
      docType: input.docType,
    });
    return doc;
  }

  async verifyOrRenewComplianceAdmin(
    adminUserId: string,
    id: string,
    input: { status?: ComplianceStatus; expiresAt?: Date; renewalNotes?: string; verify?: boolean }
  ): Promise<ComplianceDocumentRecord> {
    const doc = this.complianceDocs.find((d) => d.id === id);
    if (!doc) throw new NotFoundError('Compliance document not found.');
    const now = new Date();
    const nowIso = now.toISOString();
    if (input.expiresAt) doc.expiresAt = input.expiresAt.toISOString();
    if (input.renewalNotes !== undefined) doc.renewalNotes = input.renewalNotes;
    if (input.verify) {
      doc.verifiedByUserId = adminUserId;
      doc.verifiedAt = nowIso;
    }
    doc.status = input.status ?? computeComplianceStatus(doc.expiresAt, now);
    doc.updatedAt = nowIso;
    this.addAudit(adminUserId, 'COMPLIANCE_DOC_UPDATED', 'ComplianceDocument', doc.id, {
      status: doc.status,
      expiresAt: doc.expiresAt,
    });
    return doc;
  }

  async scanComplianceExpiriesAdmin(adminUserId: string, alertWindowDays = 30) {
    const now = new Date();
    let alertsGenerated = 0;
    const admins = Array.from(this.users.values()).filter((u) => u.role === 'ADMIN' && u.isActive);

    for (const doc of this.complianceDocs) {
      const nextStatus =
        doc.status === 'PENDING_VERIFICATION'
          ? 'PENDING_VERIFICATION'
          : computeComplianceStatus(doc.expiresAt, now, alertWindowDays);
      if (doc.status !== 'PENDING_VERIFICATION') {
        doc.status = nextStatus;
      }

      if (nextStatus === 'EXPIRED' || nextStatus === 'EXPIRING_SOON') {
        const recipients = new Set<string>(admins.map((a) => a.id));
        const vehicle = this.vehicles.find((v) => v.id === doc.vehicleId);
        if (vehicle?.partnerId) {
          const partner = this.partners.find((p) => p.id === vehicle.partnerId);
          if (partner) recipients.add(partner.userId);
        }

        for (const uid of recipients) {
          const exists = this.notifications.some(
            (n) =>
              n.userId === uid &&
              n.type === 'COMPLIANCE_EXPIRY_ALERT' &&
              (n.metadata as { complianceDocId?: string; alertLevel?: string } | null)?.complianceDocId === doc.id &&
              (n.metadata as { alertLevel?: string } | null)?.alertLevel === nextStatus
          );
          if (!exists) {
            this.notifyUser(
              uid,
              'COMPLIANCE_EXPIRY_ALERT',
              `${nextStatus === 'EXPIRED' ? 'Expired' : 'Expiring Soon'} · ${doc.plateNumber ?? ''} ${doc.docType}`,
              `${doc.title} expires on ${doc.expiresAt.slice(0, 10)}. Renew promptly to maintain rental readiness.`,
              { complianceDocId: doc.id, vehicleId: doc.vehicleId, alertLevel: nextStatus }
            );
            alertsGenerated++;
          }
        }
      }
    }

    this.addAudit(adminUserId, 'COMPLIANCE_SCAN_RUN', 'ComplianceDocument', 'ALL', {
      checkedCount: this.complianceDocs.length,
      alertsGenerated,
    });

    return { checkedCount: this.complianceDocs.length, alertsGenerated };
  }

  // ==================== Module 12: Automated Deposit Ledger ====================
  async listDeposits(userId?: string): Promise<DepositRecordDto[]> {
    return userId ? this.deposits.filter((d) => d.userId === userId) : this.deposits;
  }

  async updateDepositAdmin(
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
  ): Promise<DepositRecordDto> {
    const dep = this.deposits.find((d) => d.bookingId === bookingId);
    if (!dep) throw new NotFoundError('Deposit record not found for booking.');

    if (input.action === 'DEDUCTED' || input.action === 'PARTIALLY_REFUNDED') {
      if (!input.deductionReason || !input.deductionReason.trim()) {
        throw new ValidationError('Deposit deductions require a non-empty deductionReason.');
      }
      if (!input.evidenceInspectionId) {
        throw new ValidationError('Deposit deductions require an evidenceInspectionId linking inspection findings.');
      }
      const ins = this.inspections.find((i) => i.id === input.evidenceInspectionId);
      if (!ins || ins.bookingId !== bookingId) {
        throw new ValidationError('evidenceInspectionId must match a valid inspection for this booking.');
      }
    }

    const nowIso = new Date().toISOString();
    const amt = input.amountLkr ?? dep.heldAmountLkr ?? dep.amountLkr;
    dep.status = input.action;

    if (input.action === 'COLLECTED' || input.action === 'HELD') {
      dep.heldAmountLkr = amt;
    } else if (input.action === 'DEDUCTED') {
      dep.deductedAmountLkr += amt;
      dep.heldAmountLkr = Math.max(0, dep.heldAmountLkr - amt);
      dep.deductionReason = input.deductionReason ?? null;
      dep.evidenceInspectionId = input.evidenceInspectionId ?? null;
    } else if (input.action === 'PARTIALLY_REFUNDED') {
      const deductAmt = Math.min(dep.heldAmountLkr, amt);
      const refundAmt = Math.max(0, dep.heldAmountLkr - deductAmt);
      dep.deductedAmountLkr += deductAmt;
      dep.refundedAmountLkr += refundAmt;
      dep.heldAmountLkr = 0;
      dep.deductionReason = input.deductionReason ?? null;
      dep.evidenceInspectionId = input.evidenceInspectionId ?? null;
      dep.refundRef = input.refundRef ?? `DEP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    } else if (input.action === 'RELEASED' || input.action === 'REFUNDED' || input.action === 'RECONCILED') {
      if (input.action === 'REFUNDED') {
        dep.refundedAmountLkr += dep.heldAmountLkr;
        dep.refundRef = input.refundRef ?? `DEP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      }
      dep.heldAmountLkr = 0;
    }

    dep.events.unshift({
      id: crypto.randomUUID(),
      action: input.action,
      amountLkr: amt,
      note: input.note || input.deductionReason || `Deposit transitioned to ${input.action}`,
      actorUserId: adminUserId,
      createdAt: nowIso,
    });
    dep.updatedAt = nowIso;

    this.notifyUser(
      dep.userId,
      'DEPOSIT_STATUS_UPDATED',
      `Security Deposit · ${dep.bookingCode ?? ''}`,
      `Your security deposit status is now ${dep.status}${dep.deductionReason ? ` (${dep.deductionReason})` : ''}.`,
      { bookingId, depositStatus: dep.status }
    );
    this.addAudit(adminUserId, `DEPOSIT_${input.action}`, 'DepositRecord', dep.id, input);
    return dep;
  }

  // ==================== Module 13: Traffic Fines ====================
  async listTrafficFines(filters?: { userId?: string; bookingId?: string }): Promise<TrafficFineRecord[]> {
    return this.trafficFines.filter((f) => {
      if (filters?.userId && f.userId !== filters.userId) return false;
      if (filters?.bookingId && f.bookingId !== filters.bookingId) return false;
      return true;
    });
  }

  async getTrafficFineById(id: string): Promise<TrafficFineRecord | null> {
    return this.trafficFines.find((f) => f.id === id) ?? null;
  }

  async createTrafficFineAdmin(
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
  ): Promise<TrafficFineRecord> {
    if (this.trafficFines.some((f) => f.fineRef === input.fineRef)) {
      throw new ConflictError('A traffic fine with this reference number is already recorded.');
    }
    const booking = this.bookings.find((b) => b.id === input.bookingId);
    if (!booking) throw new NotFoundError('Booking not found.');

    const nowIso = new Date().toISOString();
    const fine: TrafficFineRecord = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      vehicleId: booking.vehicleId,
      userId: booking.userId,
      fineRef: input.fineRef,
      violation: input.violation,
      occurredAt: input.occurredAt.toISOString(),
      amountLkr: input.amountLkr,
      status: 'CUSTOMER_NOTIFIED',
      supportingDocKey: input.supportingDocKey ?? null,
      supportingDocContentType: input.supportingDocContentType ?? null,
      customerDisputeNote: null,
      disputedAt: null,
      resolutionNote: null,
      resolvedAt: null,
      createdByUserId: adminUserId,
      createdAt: nowIso,
      updatedAt: nowIso,
      bookingCode: booking.bookingCode,
      vehicleName: booking.vehicle ? `${booking.vehicle.make} ${booking.vehicle.model}` : undefined,
    };
    this.trafficFines.unshift(fine);
    this.notifyUser(
      booking.userId,
      'TRAFFIC_FINE_RECORDED',
      `Traffic Violation Notice · ${input.fineRef}`,
      `Notice recorded for booking ${booking.bookingCode} (${input.violation}, LKR ${input.amountLkr.toLocaleString()}). Review details or submit a dispute note in your portal.`,
      { fineId: fine.id, bookingId: booking.id }
    );
    this.addAudit(adminUserId, 'TRAFFIC_FINE_CREATED', 'TrafficFine', fine.id, {
      fineRef: input.fineRef,
      amountLkr: input.amountLkr,
    });
    return fine;
  }

  async disputeTrafficFineCustomer(userId: string, fineId: string, disputeNote: string): Promise<TrafficFineRecord> {
    const fine = this.trafficFines.find((f) => f.id === fineId);
    if (!fine) throw new NotFoundError('Traffic fine record not found.');
    if (fine.userId !== userId) {
      throw new ForbiddenError('You can only dispute notices linked to your own reservations.');
    }
    const nowIso = new Date().toISOString();
    fine.status = 'DISPUTED';
    fine.customerDisputeNote = disputeNote;
    fine.disputedAt = nowIso;
    fine.updatedAt = nowIso;
    this.addAudit(userId, 'TRAFFIC_FINE_DISPUTED', 'TrafficFine', fine.id, { disputeNote });
    return fine;
  }

  async updateTrafficFineAdmin(
    adminUserId: string,
    fineId: string,
    input: { status: TrafficFineStatus; resolutionNote?: string }
  ): Promise<TrafficFineRecord> {
    const fine = this.trafficFines.find((f) => f.id === fineId);
    if (!fine) throw new NotFoundError('Traffic fine record not found.');
    const nowIso = new Date().toISOString();
    fine.status = input.status;
    if (input.resolutionNote !== undefined) fine.resolutionNote = input.resolutionNote;
    if (['PAID', 'RESOLVED'].includes(input.status)) fine.resolvedAt = nowIso;
    fine.updatedAt = nowIso;
    this.addAudit(adminUserId, 'TRAFFIC_FINE_UPDATED', 'TrafficFine', fine.id, input);
    return fine;
  }

  // ==================== Module 11: Vehicle Partner Portal ====================
  async getPartnerByUserId(userId: string): Promise<VehiclePartnerRecord | null> {
    const p = this.partners.find((item) => item.userId === userId);
    if (!p) return null;
    return {
      ...p,
      vehicleCount: this.vehicles.filter((v) => v.partnerId === p.id).length,
    };
  }

  async listPartnersAdmin(): Promise<VehiclePartnerRecord[]> {
    return this.partners.map((p) => {
      const u = this.users.get(p.userId);
      return {
        ...p,
        ownerName: u?.fullName,
        ownerEmail: u?.email,
        vehicleCount: this.vehicles.filter((v) => v.partnerId === p.id).length,
      };
    });
  }

  async applyAsPartner(
    userId: string,
    input: { businessName: string; contactPhone: string; bankAccountSummary?: string }
  ): Promise<VehiclePartnerRecord> {
    const existing = this.partners.find((p) => p.userId === userId);
    if (existing) return existing;

    const nowIso = new Date().toISOString();
    const partner: VehiclePartnerRecord = {
      id: crypto.randomUUID(),
      userId,
      businessName: input.businessName,
      contactPhone: input.contactPhone,
      bankAccountSummary: input.bankAccountSummary ?? null,
      approvalStatus: 'PENDING_REVIEW',
      commissionPercent: 15,
      approvedByUserId: null,
      approvedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.partners.unshift(partner);
    this.addAudit(userId, 'PARTNER_APPLIED', 'VehiclePartner', partner.id, {
      businessName: input.businessName,
    });
    return partner;
  }

  async updatePartnerApprovalAdmin(
    adminUserId: string,
    partnerId: string,
    input: { approvalStatus: PartnerApprovalStatus; commissionPercent?: number }
  ): Promise<VehiclePartnerRecord> {
    const p = this.partners.find((item) => item.id === partnerId);
    if (!p) throw new NotFoundError('Partner profile not found.');

    const nowIso = new Date().toISOString();
    p.approvalStatus = input.approvalStatus;
    if (input.commissionPercent !== undefined) p.commissionPercent = input.commissionPercent;
    if (input.approvalStatus === 'APPROVED') {
      p.approvedByUserId = adminUserId;
      p.approvedAt = nowIso;
      const u = this.users.get(p.userId);
      if (u && u.role === 'CUSTOMER') {
        u.role = 'PARTNER';
      }
    }
    p.updatedAt = nowIso;
    this.notifyUser(
      p.userId,
      'PARTNER_APPROVAL_UPDATED',
      `Partner Application · ${input.approvalStatus}`,
      `Your DRIVORA Vehicle Owner Partner application status is now ${input.approvalStatus}.`,
      { partnerId: p.id, approvalStatus: input.approvalStatus }
    );
    this.addAudit(adminUserId, 'PARTNER_APPROVAL_UPDATED', 'VehiclePartner', partnerId, input);
    return p;
  }

  async listPartnerVehicles(partnerId: string): Promise<VehicleRecord[]> {
    return this.vehicles
      .filter((v) => v.partnerId === partnerId && v.status !== 'RETIRED')
      .map((v) => this.enrichVehicle(v));
  }

  async listPartnerBookings(partnerId: string): Promise<BookingRecord[]> {
    const ownedVehicleIds = new Set(
      this.vehicles.filter((v) => v.partnerId === partnerId).map((v) => v.id)
    );
    return this.bookings
      .filter((b) => ownedVehicleIds.has(b.vehicleId))
      .map((b) => this.enrichBooking(b));
  }

  async listPartnerPayouts(partnerId?: string): Promise<PartnerPayoutRecord[]> {
    return partnerId
      ? this.partnerPayouts.filter((pp) => pp.partnerId === partnerId)
      : this.partnerPayouts;
  }

  // ==================== Module 9 & 17: Business Config & BI Analytics ====================
  async getBusinessConfig<T>(key: string, fallback: T): Promise<T> {
    const existing = this.businessConfigs.get(key);
    return existing !== undefined ? (existing as T) : fallback;
  }

  async setBusinessConfig(adminUserId: string, key: string, value: unknown): Promise<unknown> {
    this.businessConfigs.set(key, value);
    this.addAudit(adminUserId, 'BUSINESS_CONFIG_UPDATED', 'BusinessConfig', key, { key });
    return value;
  }

  async getBusinessIntelligenceAnalytics(filters?: {
    from?: Date;
    to?: Date;
    vehicleId?: string;
    locationId?: string;
    status?: BookingStatus;
  }) {
    return computeBiAnalyticsFromRecords({
      bookings: this.bookings,
      deposits: this.deposits,
      maintenance: this.maintenance,
      vehicles: this.vehicles,
      locations: this.locations,
      filters,
    });
  }

  // ==================== Notifications & Admin Dashboard ====================
  private syncDueBookingReminders(userId: string): void {
    const nowMs = Date.now();
    const in24HoursMs = nowMs + 24 * 60 * 60 * 1000;
    const twoHoursAgoMs = nowMs - 2 * 60 * 60 * 1000;

    const hasReminder = (type: string, bookingId: string, bookingCode: string) =>
      this.notifications.some((n) => {
        if (n.userId !== userId || n.type !== type) return false;
        const meta = n.metadata as { bookingId?: string } | null | undefined;
        return meta?.bookingId === bookingId || n.title.includes(bookingCode);
      });

    for (const bk of this.bookings) {
      if (bk.userId !== userId) continue;
      const pickupMs = new Date(bk.pickupAt).getTime();
      const dropoffMs = new Date(bk.dropoffAt).getTime();

      if (
        bk.status === 'CONFIRMED' &&
        pickupMs >= twoHoursAgoMs &&
        pickupMs <= in24HoursMs &&
        !hasReminder('PICKUP_REMINDER', bk.id, bk.bookingCode)
      ) {
        this.notifyUser(
          userId,
          'PICKUP_REMINDER',
          `Pickup Reminder · ${bk.bookingCode}`,
          `Your ${bk.vehicle ? `${bk.vehicle.make} ${bk.vehicle.model}` : 'vehicle'} pickup at ${bk.pickupLocation?.name ?? 'your pickup hub'} is scheduled within 24 hours.`,
          { bookingId: bk.id, bookingCode: bk.bookingCode }
        );
      }

      if (
        bk.status === 'ACTIVE' &&
        dropoffMs <= in24HoursMs &&
        !hasReminder('RETURN_REMINDER', bk.id, bk.bookingCode)
      ) {
        const overdue = dropoffMs < nowMs;
        this.notifyUser(
          userId,
          'RETURN_REMINDER',
          overdue ? `Return Overdue Alert · ${bk.bookingCode}` : `Return Reminder · ${bk.bookingCode}`,
          overdue
            ? `Your rental return at ${bk.dropoffLocation?.name ?? 'drop-off hub'} is past the scheduled drop-off time.`
            : `Your rental return to ${bk.dropoffLocation?.name ?? 'drop-off hub'} is due within 24 hours.`,
          { bookingId: bk.id, bookingCode: bk.bookingCode, overdue }
        );
      }
    }
  }

  async listNotifications(userId: string): Promise<NotificationRecord[]> {
    this.syncDueBookingReminders(userId);
    return this.notifications.filter((n) => n.userId === userId).slice(0, 40);
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    const n = this.notifications.find((item) => item.id === notificationId && item.userId === userId);
    if (n) n.isRead = true;
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    this.notifications.forEach((n) => {
      if (n.userId === userId) n.isRead = true;
    });
  }

  async getAdminDashboardStats() {
    const activeBookings = this.bookings.filter((b) => ACTIVE_STATUSES.has(b.status));
    const confirmedBookings = this.bookings.filter((b) =>
      ['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(b.status)
    );
    const nonRetired = this.vehicles.filter((v) => v.status !== 'RETIRED');
    const activeVehicleIds = new Set(activeBookings.map((b) => b.vehicleId));

    return {
      totalRevenueLkr: this.bookings
        .filter((b) => b.status !== 'CANCELLED')
        .reduce((acc, b) => acc + b.totalAmountLkr, 0),
      confirmedRevenueLkr: confirmedBookings.reduce((acc, b) => acc + b.totalAmountLkr, 0),
      activeBookingsCount: activeBookings.length,
      totalBookingsCount: this.bookings.length,
      fleetTotal: nonRetired.length,
      fleetAvailable: nonRetired.filter((v) => v.status === 'AVAILABLE').length,
      fleetMaintenance: nonRetired.filter((v) => v.status === 'MAINTENANCE').length,
      utilizationPercent:
        nonRetired.length > 0 ? Math.min(100, Math.round((activeVehicleIds.size / nonRetired.length) * 100)) : 0,
      openMaintenanceCount: this.maintenance.filter((m) => m.status !== 'COMPLETED').length,
      recentBookings: this.bookings.slice(0, 10).map((b) => this.enrichBooking(b)),
      recentAuditLogs: this.auditLogs.slice(0, 15),
    };
  }
}
