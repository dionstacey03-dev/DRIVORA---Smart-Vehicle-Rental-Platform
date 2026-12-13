import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { getPrismaClient } from './client.ts';
import type {
  CreateBookingInput,
  CreateVehicleInput,
  IDrivoraRepository,
  VehicleFilterParams,
} from './repository.ts';
import {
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
  type DepositLedgerEvent,
  type DepositRecordDto,
  type DepositStatus,
  type ExtraRecord,
  type HandoverPhase,
  type HandoverRecordDto,
  type HandoverStepEntry,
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
  evaluateVehicleBookability,
  LEGAL_ACKNOWLEDGEMENT_NOTICE,
  PICKUP_HANDOVER_STEPS,
  RETURN_HANDOVER_STEPS,
  type LoyaltyConfig,
} from '../lib/domainHelpers.ts';

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE'];

const vehicleInclude = {
  category: true,
  location: true,
  partner: { select: { id: true, approvalStatus: true } },
  complianceDocs: { select: { id: true, vehicleId: true, status: true, expiresAt: true } },
  images: { orderBy: [{ isPrimary: 'desc' as const }, { sortOrder: 'asc' as const }] },
  reviews: { select: { rating: true, moderationStatus: true } },
};

const bookingInclude = {
  vehicle: {
    include: vehicleInclude,
  },
  pickupLocation: true,
  dropoffLocation: true,
  user: { select: { id: true, email: true, fullName: true, phone: true } },
  extras: { include: { extra: true } },
  payments: { orderBy: { createdAt: 'desc' as const } },
  refunds: { orderBy: { createdAt: 'desc' as const } },
  delivery: true,
  depositRecord: true,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapVehicle(row: any): VehicleRecord {
  const approvedReviews = (row.reviews ?? []).filter(
    (r: { moderationStatus?: string }) => r.moderationStatus !== 'HIDDEN'
  );
  const ratings: number[] = approvedReviews.map((r: { rating: number }) => r.rating);
  const reviewCount = ratings.length;
  const averageRating =
    reviewCount > 0 ? Math.round((ratings.reduce((a, b) => a + b, 0) / reviewCount) * 10) / 10 : undefined;

  const bookability = evaluateVehicleBookability({
    vehicle: {
      id: row.id,
      status: row.status,
      isAdminBlocked: Boolean(row.isAdminBlocked),
      partnerId: row.partnerId ?? null,
    },
    complianceDocs: (row.complianceDocs ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (d: any) => ({
        vehicleId: d.vehicleId,
        status: d.status,
        expiresAt: d.expiresAt instanceof Date ? d.expiresAt.toISOString() : String(d.expiresAt),
      })
    ),
    partnerApprovalStatus: row.partner?.approvalStatus ?? null,
  });

  return {
    id: row.id,
    plateNumber: row.plateNumber,
    vin: row.vin,
    make: row.make,
    model: row.model,
    year: row.year,
    transmission: row.transmission,
    fuelType: row.fuelType,
    seats: row.seats,
    luggageCapacity: row.luggageCapacity,
    dailyRateLkr: row.dailyRateLkr,
    securityDepositLkr: row.securityDepositLkr,
    mileageKm: row.mileageKm,
    status: row.status,
    categoryId: row.categoryId,
    locationId: row.locationId,
    partnerId: row.partnerId ?? null,
    isAdminBlocked: Boolean(row.isAdminBlocked),
    blockReason: row.blockReason ?? null,
    features: row.features ?? [],
    description: row.description,
    isFeatured: row.isFeatured,
    category: row.category
      ? {
          id: row.category.id,
          slug: row.category.slug,
          name: row.category.name,
          description: row.category.description,
          sortOrder: row.category.sortOrder,
        }
      : undefined,
    location: row.location
      ? {
          id: row.location.id,
          code: row.location.code,
          name: row.location.name,
          city: row.location.city,
          district: row.location.district,
          address: row.location.address,
          lat: row.location.lat,
          lng: row.location.lng,
          openingHours: row.location.openingHours,
          isActive: row.location.isActive,
        }
      : undefined,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    images: (row.images ?? []).map((img: any) => ({
      id: img.id,
      vehicleId: img.vehicleId,
      url: img.url,
      blobKey: img.blobKey ?? null,
      altText: img.altText,
      isPrimary: img.isPrimary,
      sortOrder: img.sortOrder,
    })),
    averageRating,
    reviewCount,
    complianceStatus: bookability.aggregateCompliance,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapDelivery(d: any): DeliveryScheduleRecord {
  return {
    id: d.id,
    bookingId: d.bookingId,
    locationType: d.locationType,
    deliveryStatus: d.deliveryStatus,
    addressLine: d.addressLine ?? null,
    hotelName: d.hotelName ?? null,
    flightNumber: d.flightNumber ?? null,
    arrivalAt: d.arrivalAt ? d.arrivalAt.toISOString() : null,
    instructions: d.instructions ?? null,
    meetAndGreet: Boolean(d.meetAndGreet),
    deliveryFeeLkr: d.deliveryFeeLkr,
    assignedStaffUserId: d.assignedStaffUserId ?? null,
    assignedStaffName: d.assignedStaffName ?? null,
    scheduledAt: d.scheduledAt.toISOString(),
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    bookingCode: d.booking?.bookingCode,
    vehicleName: d.booking?.vehicle
      ? `${d.booking.vehicle.make} ${d.booking.vehicle.model}`
      : undefined,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapDeposit(dep: any): DepositRecordDto {
  return {
    id: dep.id,
    bookingId: dep.bookingId,
    userId: dep.userId,
    amountLkr: dep.amountLkr,
    status: dep.status,
    heldAmountLkr: dep.heldAmountLkr,
    deductedAmountLkr: dep.deductedAmountLkr,
    refundedAmountLkr: dep.refundedAmountLkr,
    paymentRef: dep.paymentRef ?? null,
    refundRef: dep.refundRef ?? null,
    deductionReason: dep.deductionReason ?? null,
    evidenceInspectionId: dep.evidenceInspectionId ?? null,
    events: (Array.isArray(dep.eventsJson) ? dep.eventsJson : []) as DepositLedgerEvent[],
    createdAt: dep.createdAt.toISOString(),
    updatedAt: dep.updatedAt.toISOString(),
    bookingCode: dep.booking?.bookingCode,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapBooking(row: any): BookingRecord {
  return {
    id: row.id,
    bookingCode: row.bookingCode,
    userId: row.userId,
    vehicleId: row.vehicleId,
    pickupLocationId: row.pickupLocationId,
    dropoffLocationId: row.dropoffLocationId,
    pickupAt: row.pickupAt.toISOString(),
    dropoffAt: row.dropoffAt.toISOString(),
    status: row.status,
    driverOption: row.driverOption,
    baseAmountLkr: row.baseAmountLkr,
    extrasAmountLkr: row.extrasAmountLkr,
    discountAmountLkr: row.discountAmountLkr,
    taxAmountLkr: row.taxAmountLkr,
    totalAmountLkr: row.totalAmountLkr,
    depositAmountLkr: row.depositAmountLkr,
    promoCode: row.promoCode ?? null,
    loyaltyPointsRedeemed: row.loyaltyPointsRedeemed ?? 0,
    loyaltyDiscountLkr: row.loyaltyDiscountLkr ?? 0,
    deliveryFeeLkr: row.deliveryFeeLkr ?? 0,
    insuranceOptionCode: row.insuranceOptionCode ?? null,
    insuranceAmountLkr: row.insuranceAmountLkr ?? 0,
    handoverCompletedAt: row.handoverCompletedAt ? row.handoverCompletedAt.toISOString() : null,
    returnedAt: row.returnedAt ? row.returnedAt.toISOString() : null,
    currency: row.currency,
    notes: row.notes ?? null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    vehicle: row.vehicle ? mapVehicle(row.vehicle) : undefined,
    pickupLocation: row.pickupLocation ?? undefined,
    dropoffLocation: row.dropoffLocation ?? undefined,
    user: row.user ?? undefined,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    extras: (row.extras ?? []).map((be: any) => ({
      id: be.id,
      extraId: be.extraId,
      name: be.extra?.name ?? 'Extra',
      code: be.extra?.code ?? 'EXTRA',
      quantity: be.quantity,
      unitPriceLkr: be.unitPriceLkr,
      totalPriceLkr: be.totalPriceLkr,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payments: (row.payments ?? []).map((p: any) => ({
      id: p.id,
      provider: p.provider,
      method: p.method,
      status: p.status,
      amountLkr: p.amountLkr,
      transactionRef: p.transactionRef ?? null,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    refunds: (row.refunds ?? []).map((r: any) => ({
      id: r.id,
      amountLkr: r.amountLkr,
      reason: r.reason,
      status: r.status,
      refundRef: r.refundRef ?? null,
      processedAt: r.processedAt ? r.processedAt.toISOString() : null,
    })),
    delivery: row.delivery ? mapDelivery(row.delivery) : null,
    depositRecord: row.depositRecord ? mapDeposit(row.depositRecord) : null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapCustomerProfile(profile: any): CustomerProfileRecord {
  return {
    id: profile.id,
    userId: profile.userId,
    nationalityType: (profile.nationalityType === 'FOREIGN' ? 'FOREIGN' : 'SRI_LANKAN') as
      | 'SRI_LANKAN'
      | 'FOREIGN',
    nicOrPassport: profile.nicOrPassport ?? null,
    driverLicenseNo: profile.driverLicenseNo ?? null,
    licenseExpiry: profile.licenseExpiry ? profile.licenseExpiry.toISOString() : null,
    address: profile.address ?? null,
    city: profile.city ?? null,
    emergencyContact: profile.emergencyContact ?? null,
    kycStatus: profile.kycStatus,
    licenseDocKey: profile.licenseDocKey ?? null,
    licenseDocContentType: profile.licenseDocContentType ?? null,
    nicDocKey: profile.nicDocKey ?? null,
    nicDocContentType: profile.nicDocContentType ?? null,
    passportDocKey: profile.passportDocKey ?? null,
    passportDocContentType: profile.passportDocContentType ?? null,
    kycStaffNotes: profile.kycStaffNotes ?? null,
    kycReviewedAt: profile.kycReviewedAt ? profile.kycReviewedAt.toISOString() : null,
    additionalDrivers: (Array.isArray(profile.additionalDriversJson)
      ? profile.additionalDriversJson
      : []) as AdditionalDriverEntry[],
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapInspection(row: any): VehicleInspectionRecord {
  return {
    id: row.id,
    bookingId: row.bookingId,
    vehicleId: row.vehicleId,
    inspectionType: row.inspectionType,
    inspectorUserId: row.inspectorUserId,
    customerId: row.customerId ?? null,
    odometerKm: row.odometerKm,
    fuelLevelPercent: row.fuelLevelPercent,
    conditionChecklist: (row.conditionChecklist ?? {}) as InspectionChecklist,
    damageRecords: (Array.isArray(row.damageRecords) ? row.damageRecords : []) as InspectionDamageItem[],
    notes: row.notes ?? null,
    photos: (Array.isArray(row.photos) ? row.photos : []) as InspectionPhotoItem[],
    customerAcknowledgedAt: row.customerAcknowledgedAt ? row.customerAcknowledgedAt.toISOString() : null,
    customerAcknowledgementNote: row.customerAcknowledgementNote ?? null,
    legalNotice: row.legalNotice || LEGAL_ACKNOWLEDGEMENT_NOTICE,
    staffAcknowledgedAt: row.staffAcknowledgedAt ? row.staffAcknowledgedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    vehicleName: row.vehicle ? `${row.vehicle.make} ${row.vehicle.model}` : undefined,
    bookingCode: row.booking?.bookingCode,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapHandover(row: any): HandoverRecordDto {
  return {
    id: row.id,
    bookingId: row.bookingId,
    phase: row.phase,
    currentStep: row.currentStep,
    stepsCompleted: (Array.isArray(row.stepsCompleted) ? row.stepsCompleted : []) as HandoverStepEntry[],
    staffUserId: row.staffUserId ?? null,
    kycVerifiedSnapshot: Boolean(row.kycVerifiedSnapshot),
    paymentVerifiedSnapshot: Boolean(row.paymentVerifiedSnapshot),
    pickupInspectionId: row.pickupInspectionId ?? null,
    returnInspectionId: row.returnInspectionId ?? null,
    depositReconciled: Boolean(row.depositReconciled),
    customerAcknowledged: Boolean(row.customerAcknowledged),
    staffAcknowledged: Boolean(row.staffAcknowledged),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isPgExclusionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string; meta?: { code?: string; message?: string } };
  const msg = `${err.message ?? ''} ${err.meta?.message ?? ''}`;
  return (
    err.code === '23P01' ||
    err.meta?.code === '23P01' ||
    err.code === 'P2034' ||
    msg.includes('bookings_no_overlapping_active_reservations') ||
    msg.includes('exclusion constraint')
  );
}

export class PrismaRepository implements IDrivoraRepository {
  public readonly mode = 'neon-postgresql' as const;

  private get db() {
    return getPrismaClient();
  }

  // ==================== Auth & Users ====================
  async countAdmins(): Promise<number> {
    return this.db.user.count({ where: { role: 'ADMIN', isActive: true } });
  }

  async createSession(input: { userId: string; jti: string; expiresAt: Date }): Promise<void> {
    await this.db.userSession.create({
      data: { userId: input.userId, jti: input.jti, expiresAt: input.expiresAt },
    });
  }

  async isSessionActive(jti: string, userId: string): Promise<boolean> {
    const session = await this.db.userSession.findUnique({
      where: { jti },
      select: { userId: true, revokedAt: true, expiresAt: true },
    });
    if (!session || session.userId !== userId || session.revokedAt !== null) return false;
    return session.expiresAt.getTime() > Date.now();
  }

  async revokeSession(jti: string): Promise<void> {
    await this.db.userSession.updateMany({
      where: { jti, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async healthCheck(): Promise<{ categoriesCount: number }> {
    await this.db.$queryRaw`SELECT 1`;
    const categoriesCount = await this.db.vehicleCategory.count();
    return { categoriesCount };
  }

  async findUserById(id: string): Promise<AuthUser | null> {
    const user = await this.db.user.findUnique({ where: { id } });
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async findUserWithHashByEmail(email: string) {
    const user = await this.db.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      passwordHash: user.passwordHash,
    };
  }

  async createUser(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    role: UserRole;
  }): Promise<AuthUser> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email.toLowerCase(),
            passwordHash: input.passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            role: input.role,
          },
        });
        if (input.role === 'CUSTOMER') {
          await tx.customerProfile.create({ data: { userId: user.id } });
        }
        await tx.notification.create({
          data: {
            userId: user.id,
            type: 'ACCOUNT_WELCOME',
            title: 'Welcome to DRIVORA Sri Lanka',
            message: 'Your account is active. Complete your driver license profile for faster airport pickup.',
          },
        });
        return user;
      });
      return {
        id: created.id,
        email: created.email,
        fullName: created.fullName,
        phone: created.phone,
        role: created.role,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('An account with this email already exists.');
      }
      throw error;
    }
  }

  async updateUser(id: string, input: { fullName?: string; phone?: string }): Promise<AuthUser> {
    const updated = await this.db.user.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });
    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      phone: updated.phone,
      role: updated.role,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async claimFirstAdmin(input: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string;
    employeeCode: string;
  }): Promise<AuthUser> {
    return this.db.$transaction(
      async (tx) => {
        const adminCount = await tx.user.count({ where: { role: 'ADMIN' } });
        if (adminCount > 0) throw new ConflictError('An administrator account has already been claimed.');

        const existingByEmail = await tx.user.findUnique({ where: { email: input.email.toLowerCase() } });
        if (existingByEmail) throw new ConflictError('An account with this email already exists.');

        const user = await tx.user.create({
          data: {
            email: input.email.toLowerCase(),
            passwordHash: input.passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            role: 'ADMIN',
          },
        });
        await tx.adminProfile.create({
          data: { userId: user.id, employeeCode: input.employeeCode, department: 'Fleet Operations' },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            action: 'ADMIN_BOOTSTRAP_CLAIMED',
            entityType: 'User',
            entityId: user.id,
            details: { email: user.email },
          },
        });
        return {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          role: user.role,
          isActive: user.isActive,
          createdAt: user.createdAt.toISOString(),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
  }

  // ==================== Customer Profile & KYC ====================
  async getCustomerProfile(userId: string): Promise<CustomerProfileRecord | null> {
    const profile = await this.db.customerProfile.findUnique({ where: { userId } });
    return profile ? mapCustomerProfile(profile) : null;
  }

  async listCustomerVerifications(): Promise<Array<{ user: AuthUser; profile: CustomerProfileRecord }>> {
    const rows = await this.db.customerProfile.findMany({
      include: { user: true },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      user: {
        id: r.user.id,
        email: r.user.email,
        fullName: r.user.fullName,
        phone: r.user.phone,
        role: r.user.role,
        isActive: r.user.isActive,
        createdAt: r.user.createdAt.toISOString(),
      },
      profile: mapCustomerProfile(r),
    }));
  }

  async upsertCustomerProfile(
    userId: string,
    input: Partial<Omit<CustomerProfileRecord, 'id' | 'userId'>>
  ): Promise<CustomerProfileRecord> {
    const data: Prisma.CustomerProfileUpdateInput = {
      ...(input.nationalityType !== undefined ? { nationalityType: input.nationalityType } : {}),
      ...(input.nicOrPassport !== undefined ? { nicOrPassport: input.nicOrPassport } : {}),
      ...(input.driverLicenseNo !== undefined ? { driverLicenseNo: input.driverLicenseNo } : {}),
      ...(input.licenseExpiry !== undefined
        ? { licenseExpiry: input.licenseExpiry ? new Date(input.licenseExpiry) : null }
        : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.emergencyContact !== undefined ? { emergencyContact: input.emergencyContact } : {}),
      ...(input.licenseDocKey !== undefined ? { licenseDocKey: input.licenseDocKey } : {}),
      ...(input.licenseDocContentType !== undefined
        ? { licenseDocContentType: input.licenseDocContentType }
        : {}),
      ...(input.nicDocKey !== undefined ? { nicDocKey: input.nicDocKey } : {}),
      ...(input.nicDocContentType !== undefined ? { nicDocContentType: input.nicDocContentType } : {}),
      ...(input.passportDocKey !== undefined ? { passportDocKey: input.passportDocKey } : {}),
      ...(input.passportDocContentType !== undefined
        ? { passportDocContentType: input.passportDocContentType }
        : {}),
      ...(input.kycStatus !== undefined ? { kycStatus: input.kycStatus } : {}),
      ...(input.additionalDrivers !== undefined
        ? { additionalDriversJson: input.additionalDrivers as unknown as Prisma.InputJsonValue }
        : {}),
    };

    const profile = await this.db.customerProfile.upsert({
      where: { userId },
      update: data,
      create: {
        userId,
        nationalityType: input.nationalityType ?? 'SRI_LANKAN',
        nicOrPassport: input.nicOrPassport ?? null,
        driverLicenseNo: input.driverLicenseNo ?? null,
        licenseExpiry: input.licenseExpiry ? new Date(input.licenseExpiry) : null,
        address: input.address ?? null,
        city: input.city ?? null,
        emergencyContact: input.emergencyContact ?? null,
        licenseDocKey: input.licenseDocKey ?? null,
        licenseDocContentType: input.licenseDocContentType ?? null,
        nicDocKey: input.nicDocKey ?? null,
        nicDocContentType: input.nicDocContentType ?? null,
        passportDocKey: input.passportDocKey ?? null,
        passportDocContentType: input.passportDocContentType ?? null,
        kycStatus: input.kycStatus ?? 'UNVERIFIED',
        additionalDriversJson: (input.additionalDrivers ?? []) as unknown as Prisma.InputJsonValue,
      },
    });
    return mapCustomerProfile(profile);
  }

  async reviewCustomerKycAdmin(params: {
    customerUserId: string;
    adminUserId: string;
    kycStatus: KycStatus;
    staffNotes?: string;
  }): Promise<CustomerProfileRecord> {
    const existing = await this.db.customerProfile.findUnique({
      where: { userId: params.customerUserId },
    });
    if (!existing) throw new NotFoundError('Customer profile not found.');

    const updated = await this.db.$transaction(async (tx) => {
      const p = await tx.customerProfile.update({
        where: { userId: params.customerUserId },
        data: {
          kycStatus: params.kycStatus,
          kycStaffNotes: params.staffNotes ?? existing.kycStaffNotes,
          kycReviewedAt: new Date(),
        },
      });
      await tx.notification.create({
        data: {
          userId: params.customerUserId,
          type: 'KYC_REVIEW_UPDATED',
          title: `Driver Verification · ${params.kycStatus}`,
          message: params.staffNotes
            ? `Your driver eligibility status is now ${params.kycStatus}: ${params.staffNotes}`
            : `Your driver eligibility verification status is now ${params.kycStatus}.`,
          metadata: { kycStatus: params.kycStatus },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: params.adminUserId,
          action: 'KYC_REVIEWED',
          entityType: 'CustomerProfile',
          entityId: p.id,
          details: { customerUserId: params.customerUserId, kycStatus: params.kycStatus },
        },
      });
      return p;
    });
    return mapCustomerProfile(updated);
  }

  async updateAdditionalDrivers(
    userId: string,
    drivers: AdditionalDriverEntry[]
  ): Promise<CustomerProfileRecord> {
    return this.upsertCustomerProfile(userId, { additionalDrivers: drivers });
  }

  // ==================== Catalog & Pricing ====================
  async listCategories(): Promise<CategoryRecord[]> {
    return this.db.vehicleCategory.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async listLocations(): Promise<LocationRecord[]> {
    return this.db.location.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });
  }

  async listExtras(): Promise<ExtraRecord[]> {
    return this.db.extra.findMany({ where: { isActive: true }, orderBy: { pricePerDayLkr: 'asc' } });
  }

  async listPricingRules(includeInactive = false): Promise<PricingRuleRecord[]> {
    const rows = await this.db.pricingRule.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: [{ priority: 'desc' }, { minDays: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      ruleType: r.ruleType,
      categoryId: r.categoryId,
      locationId: r.locationId,
      promoCode: r.promoCode,
      minDays: r.minDays,
      discountPercent: r.discountPercent,
      weekendSurchargePercent: r.weekendSurchargePercent,
      seasonalPercent: r.seasonalPercent,
      chauffeurDailyLkr: r.chauffeurDailyLkr,
      holidayDate: r.holidayDate ? r.holidayDate.toISOString() : null,
      validFrom: r.validFrom ? r.validFrom.toISOString() : null,
      validTo: r.validTo ? r.validTo.toISOString() : null,
      priority: r.priority,
      isActive: r.isActive,
    }));
  }

  async createPricingRule(actorUserId: string, input: Omit<PricingRuleRecord, 'id'>): Promise<PricingRuleRecord> {
    const created = await this.db.pricingRule.create({
      data: {
        name: input.name,
        ruleType: input.ruleType ?? 'LONG_TERM',
        categoryId: input.categoryId ?? null,
        locationId: input.locationId ?? null,
        promoCode: input.promoCode ? input.promoCode.trim().toUpperCase() : null,
        minDays: input.minDays,
        discountPercent: input.discountPercent,
        weekendSurchargePercent: input.weekendSurchargePercent,
        seasonalPercent: input.seasonalPercent ?? 0,
        chauffeurDailyLkr: input.chauffeurDailyLkr,
        holidayDate: input.holidayDate ? new Date(input.holidayDate) : null,
        validFrom: input.validFrom ? new Date(input.validFrom) : null,
        validTo: input.validTo ? new Date(input.validTo) : null,
        priority: input.priority ?? 10,
        isActive: input.isActive,
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId,
        action: 'PRICING_RULE_CREATED',
        entityType: 'PricingRule',
        entityId: created.id,
        details: { name: created.name },
      },
    });
    const list = await this.listPricingRules(true);
    return list.find((r) => r.id === created.id)!;
  }

  async updatePricingRule(
    actorUserId: string,
    id: string,
    input: Partial<Omit<PricingRuleRecord, 'id'>>
  ): Promise<PricingRuleRecord> {
    await this.db.pricingRule.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.ruleType !== undefined ? { ruleType: input.ruleType } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.promoCode !== undefined
          ? { promoCode: input.promoCode ? input.promoCode.trim().toUpperCase() : null }
          : {}),
        ...(input.minDays !== undefined ? { minDays: input.minDays } : {}),
        ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
        ...(input.weekendSurchargePercent !== undefined
          ? { weekendSurchargePercent: input.weekendSurchargePercent }
          : {}),
        ...(input.seasonalPercent !== undefined ? { seasonalPercent: input.seasonalPercent } : {}),
        ...(input.chauffeurDailyLkr !== undefined ? { chauffeurDailyLkr: input.chauffeurDailyLkr } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    await this.db.auditLog.create({
      data: { actorUserId, action: 'PRICING_RULE_UPDATED', entityType: 'PricingRule', entityId: id },
    });
    const list = await this.listPricingRules(true);
    const found = list.find((r) => r.id === id);
    if (!found) throw new NotFoundError('Pricing rule not found.');
    return found;
  }

  async deletePricingRule(actorUserId: string, id: string): Promise<void> {
    await this.db.pricingRule.delete({ where: { id } });
    await this.db.auditLog.create({
      data: { actorUserId, action: 'PRICING_RULE_DELETED', entityType: 'PricingRule', entityId: id },
    });
  }

  async listVehicles(filters: VehicleFilterParams = {}): Promise<VehicleRecord[]> {
    const where: Prisma.VehicleWhereInput = {};
    if (!filters.includeInactive) where.status = { not: 'RETIRED' };
    if (filters.partnerId) where.partnerId = filters.partnerId;
    if (filters.categorySlug) where.category = { slug: filters.categorySlug };
    if (filters.locationCode) where.location = { code: filters.locationCode };
    if (filters.transmission) where.transmission = filters.transmission;
    if (filters.fuelType) where.fuelType = filters.fuelType;
    if (filters.minSeats) where.seats = { gte: filters.minSeats };
    if (filters.maxDailyRateLkr) where.dailyRateLkr = { lte: filters.maxDailyRateLkr };
    if (filters.search) {
      where.OR = [
        { make: { contains: filters.search, mode: 'insensitive' } },
        { model: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const rows = await this.db.vehicle.findMany({
      where,
      include: vehicleInclude,
      orderBy: [{ isFeatured: 'desc' }, { dailyRateLkr: 'asc' }],
    });

    const mapped = rows.map(mapVehicle);
    if (filters.includeInactive) return mapped;

    return mapped.filter((v, idx) => {
      if (v.status !== 'AVAILABLE') return true;
      const row = rows[idx];
      const ev = evaluateVehicleBookability({
        vehicle: v,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        complianceDocs: (row.complianceDocs ?? []).map((d: any) => ({
          vehicleId: d.vehicleId,
          status: d.status,
          expiresAt: d.expiresAt.toISOString(),
        })),
        partnerApprovalStatus: row.partner?.approvalStatus ?? null,
      });
      return ev.bookable;
    });
  }

  async getVehicleById(id: string): Promise<VehicleRecord | null> {
    const row = await this.db.vehicle.findUnique({ where: { id }, include: vehicleInclude });
    return row ? mapVehicle(row) : null;
  }

  async createVehicle(actorUserId: string, input: CreateVehicleInput): Promise<VehicleRecord> {
    try {
      const created = await this.db.$transaction(async (tx) => {
        const vehicle = await tx.vehicle.create({
          data: {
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
            categoryId: input.categoryId,
            locationId: input.locationId,
            partnerId: input.partnerId ?? null,
            features: input.features,
            description: input.description,
            isFeatured: Boolean(input.isFeatured),
            status: 'AVAILABLE',
            ...(input.imageUrl
              ? {
                  images: {
                    create: [
                      {
                        url: input.imageUrl,
                        altText: input.imageAlt ?? `${input.make} ${input.model}`,
                        isPrimary: true,
                        sortOrder: 0,
                      },
                    ],
                  },
                }
              : {}),
          },
          include: vehicleInclude,
        });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'VEHICLE_CREATED',
            entityType: 'Vehicle',
            entityId: vehicle.id,
            details: { plateNumber: vehicle.plateNumber, dailyRateLkr: vehicle.dailyRateLkr },
          },
        });
        return vehicle;
      });
      return mapVehicle(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A vehicle with this plate number or VIN already exists.');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ValidationError('Invalid categoryId or locationId for vehicle.');
      }
      throw error;
    }
  }

  async updateVehicle(
    actorUserId: string,
    id: string,
    input: Partial<CreateVehicleInput> & { status?: VehicleStatus; isAdminBlocked?: boolean; blockReason?: string | null }
  ): Promise<VehicleRecord> {
    try {
      const updated = await this.db.$transaction(async (tx) => {
        const vehicle = await tx.vehicle.update({
          where: { id },
          data: {
            ...(input.dailyRateLkr !== undefined ? { dailyRateLkr: input.dailyRateLkr } : {}),
            ...(input.securityDepositLkr !== undefined ? { securityDepositLkr: input.securityDepositLkr } : {}),
            ...(input.mileageKm !== undefined ? { mileageKm: input.mileageKm } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
            ...(input.isAdminBlocked !== undefined ? { isAdminBlocked: input.isAdminBlocked } : {}),
            ...(input.blockReason !== undefined ? { blockReason: input.blockReason } : {}),
          },
          include: vehicleInclude,
        });
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'VEHICLE_UPDATED',
            entityType: 'Vehicle',
            entityId: vehicle.id,
            details: input as Prisma.InputJsonValue,
          },
        });
        return vehicle;
      });
      return mapVehicle(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundError('Vehicle not found.');
      }
      throw error;
    }
  }

  async addVehicleImage(
    actorUserId: string,
    vehicleId: string,
    input: { url: string; blobKey?: string; altText: string; isPrimary?: boolean }
  ): Promise<VehicleRecord> {
    return this.db.$transaction(async (tx) => {
      const exists = await tx.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true } });
      if (!exists) throw new NotFoundError('Vehicle not found.');
      if (input.isPrimary) {
        await tx.vehicleImage.updateMany({ where: { vehicleId }, data: { isPrimary: false } });
      }
      await tx.vehicleImage.create({
        data: {
          vehicleId,
          url: input.url,
          blobKey: input.blobKey ?? null,
          altText: input.altText,
          isPrimary: Boolean(input.isPrimary),
          sortOrder: input.isPrimary ? 0 : 10,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'VEHICLE_IMAGE_UPLOADED',
          entityType: 'Vehicle',
          entityId: vehicleId,
          details: { blobKey: input.blobKey ?? null },
        },
      });
      const updated = await tx.vehicle.findUniqueOrThrow({ where: { id: vehicleId }, include: vehicleInclude });
      return mapVehicle(updated);
    });
  }

  async deleteVehicle(actorUserId: string, id: string): Promise<void> {
    try {
      await this.db.$transaction(async (tx) => {
        await tx.vehicle.update({ where: { id }, data: { status: 'RETIRED' } });
        await tx.auditLog.create({
          data: { actorUserId, action: 'VEHICLE_RETIRED', entityType: 'Vehicle', entityId: id },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundError('Vehicle not found.');
      }
      throw error;
    }
  }

  // ==================== Availability & Bookings ====================
  async checkAvailability(params: {
    pickupAt: Date;
    dropoffAt: Date;
    vehicleId?: string;
    locationCode?: string;
    categorySlug?: string;
  }) {
    const vehicles = await this.listVehicles({
      locationCode: params.locationCode,
      categorySlug: params.categorySlug,
      includeInactive: Boolean(params.vehicleId),
    });
    const filtered = (params.vehicleId ? vehicles.filter((v) => v.id === params.vehicleId) : vehicles).filter(
      (v) => v.status !== 'RETIRED'
    );

    const overlapping = await this.db.booking.findMany({
      where: {
        vehicleId: { in: filtered.map((v) => v.id) },
        status: { in: ACTIVE_BOOKING_STATUSES },
        pickupAt: { lt: params.dropoffAt },
        dropoffAt: { gt: params.pickupAt },
      },
      select: { vehicleId: true },
    });
    const unavailableIds = new Set(overlapping.map((b) => b.vehicleId));

    return filtered.map((v) => ({
      ...v,
      isAvailableForWindow:
        v.status === 'AVAILABLE' &&
        !v.isAdminBlocked &&
        v.complianceStatus !== 'EXPIRED' &&
        !unavailableIds.has(v.id),
    }));
  }

  async listBookingsForUser(userId: string): Promise<BookingRecord[]> {
    const rows = await this.db.booking.findMany({
      where: { userId },
      include: bookingInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapBooking);
  }

  async listAllBookings(status?: BookingStatus): Promise<BookingRecord[]> {
    const rows = await this.db.booking.findMany({
      where: status ? { status } : undefined,
      include: bookingInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapBooking);
  }

  async getBookingById(id: string): Promise<BookingRecord | null> {
    const row = await this.db.booking.findUnique({ where: { id }, include: bookingInclude });
    return row ? mapBooking(row) : null;
  }

  async createBookingAtomic(input: CreateBookingInput): Promise<BookingRecord> {
    try {
      const booking = await this.db.$transaction(
        async (tx) => {
          const vehicleRow = await tx.vehicle.findUnique({
            where: { id: input.vehicleId },
            include: vehicleInclude,
          });
          if (!vehicleRow) throw new NotFoundError('Selected vehicle was not found.');

          const bookability = evaluateVehicleBookability({
            vehicle: {
              id: vehicleRow.id,
              status: vehicleRow.status,
              isAdminBlocked: Boolean(vehicleRow.isAdminBlocked),
              partnerId: vehicleRow.partnerId,
            },
            complianceDocs: vehicleRow.complianceDocs.map((d) => ({
              vehicleId: d.vehicleId,
              status: d.status,
              expiresAt: d.expiresAt.toISOString(),
            })),
            partnerApprovalStatus: vehicleRow.partner?.approvalStatus ?? null,
          });
          if (!bookability.bookable) {
            throw new ConflictError(bookability.reason || 'Vehicle is currently unavailable for reservations.');
          }

          const overlap = await tx.booking.findFirst({
            where: {
              vehicleId: input.vehicleId,
              status: { in: ACTIVE_BOOKING_STATUSES },
              pickupAt: { lt: input.dropoffAt },
              dropoffAt: { gt: input.pickupAt },
            },
            select: { id: true },
          });
          if (overlap) {
            throw new ConflictError(
              'This vehicle is already reserved during part of your selected window. Choose different dates or another vehicle.'
            );
          }

          const [pickupLoc, dropoffLoc] = await Promise.all([
            tx.location.findFirst({ where: { id: input.pickupLocationId, isActive: true }, select: { id: true } }),
            tx.location.findFirst({ where: { id: input.dropoffLocationId, isActive: true }, select: { id: true } }),
          ]);
          if (!pickupLoc || !dropoffLoc) throw new ValidationError('Invalid pickup or drop-off location.');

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
          const chosenInsuranceCode = input.insuranceOptionCode ?? null;
          if (chosenInsuranceCode) {
            const plan = insuranceCfg.plans.find((p) => p.code === chosenInsuranceCode);
            if (!plan) throw new ValidationError('Invalid insurance protection code.');
            if (plan.dailyFeeLkr > 0 && !insuranceCfg.isCompanyApproved) {
              throw new ValidationError('Paid insurance plans cannot be billed until approved.');
            }
            insuranceDailyLkr = plan.dailyFeeLkr;
          }

          const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty);
          let requestedRedeem = Math.max(0, Math.floor(input.redeemLoyaltyPoints ?? 0));
          let loyaltyDiscountLkr = 0;
          if (requestedRedeem > 0) {
            const acc = await tx.loyaltyAccount.findUnique({ where: { userId: input.userId } });
            if (!acc || requestedRedeem > acc.pointsBalance) {
              throw new ValidationError('Insufficient DRIVORA Rewards points balance.');
            }
            loyaltyDiscountLkr = requestedRedeem * loyaltyCfg.pointValueLkr;
          }

          const extrasRows =
            input.extraIds.length > 0
              ? await tx.extra.findMany({ where: { id: { in: input.extraIds }, isActive: true } })
              : [];
          const rulesRows = await tx.pricingRule.findMany({ where: { isActive: true } });

          const mappedRules: PricingRuleRecord[] = rulesRows.map((r) => ({
            id: r.id,
            name: r.name,
            ruleType: r.ruleType,
            categoryId: r.categoryId,
            locationId: r.locationId,
            promoCode: r.promoCode,
            minDays: r.minDays,
            discountPercent: r.discountPercent,
            weekendSurchargePercent: r.weekendSurchargePercent,
            seasonalPercent: r.seasonalPercent,
            chauffeurDailyLkr: r.chauffeurDailyLkr,
            holidayDate: r.holidayDate ? r.holidayDate.toISOString() : null,
            validFrom: r.validFrom ? r.validFrom.toISOString() : null,
            validTo: r.validTo ? r.validTo.toISOString() : null,
            priority: r.priority,
            isActive: r.isActive,
          }));

          const quote = calculateAuthoritativeQuote({
            vehicle: mapVehicle(vehicleRow),
            pickupAt: input.pickupAt,
            dropoffAt: input.dropoffAt,
            driverOption: input.driverOption,
            selectedExtras: extrasRows,
            pricingRules: mappedRules,
            pickupLocationId: input.pickupLocationId,
            promoCode: input.promoCode,
            loyaltyDiscountLkr,
            deliveryFeeLkr,
            insuranceDailyLkr,
          });

          const bookingCode = `DRV-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

          const created = await tx.booking.create({
            data: {
              bookingCode,
              userId: input.userId,
              vehicleId: input.vehicleId,
              pickupLocationId: input.pickupLocationId,
              dropoffLocationId: input.dropoffLocationId,
              pickupAt: input.pickupAt,
              dropoffAt: input.dropoffAt,
              status: 'PENDING_PAYMENT',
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
              currency: 'LKR',
              notes: input.notes ?? null,
              extras: {
                create: quote.extras.map((e) => ({
                  extraId: e.extraId,
                  quantity: e.quantity,
                  unitPriceLkr: e.unitPriceLkr,
                  totalPriceLkr: e.totalPriceLkr,
                })),
              },
              payments: {
                create: [
                  {
                    provider: 'PAYHERE_LK',
                    method: 'CARD',
                    status: 'PENDING',
                    amountLkr: quote.totalAmountLkr,
                    currency: 'LKR',
                  },
                ],
              },
              depositRecord: {
                create: {
                  userId: input.userId,
                  amountLkr: quote.depositAmountLkr,
                  status: 'REQUIRED',
                  eventsJson: [
                    {
                      id: crypto.randomUUID(),
                      action: 'REQUIRED',
                      amountLkr: quote.depositAmountLkr,
                      note: 'Refundable security deposit initialized for booking',
                      actorUserId: input.userId,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                },
              },
              ...(input.delivery && input.delivery.locationType !== 'HUB'
                ? {
                    delivery: {
                      create: {
                        locationType: input.delivery.locationType,
                        deliveryStatus: 'REQUESTED',
                        addressLine: input.delivery.addressLine ?? null,
                        hotelName: input.delivery.hotelName ?? null,
                        flightNumber: input.delivery.flightNumber ?? null,
                        arrivalAt: input.delivery.arrivalAt ?? null,
                        instructions: input.delivery.instructions ?? null,
                        meetAndGreet: Boolean(input.delivery.meetAndGreet),
                        deliveryFeeLkr,
                        scheduledAt: input.delivery.arrivalAt ?? input.pickupAt,
                      },
                    },
                  }
                : {}),
            },
            include: bookingInclude,
          });

          if (requestedRedeem > 0 && (quote.loyaltyDiscountLkr ?? 0) > 0) {
            const acc = await tx.loyaltyAccount.findUnique({ where: { userId: input.userId } });
            if (acc) {
              const redeemedPts = Math.min(
                requestedRedeem,
                Math.ceil((quote.loyaltyDiscountLkr ?? 0) / loyaltyCfg.pointValueLkr)
              );
              await tx.loyaltyAccount.update({
                where: { id: acc.id },
                data: { pointsBalance: Math.max(0, acc.pointsBalance - redeemedPts) },
              });
              await tx.loyaltyTransaction.create({
                data: {
                  accountId: acc.id,
                  userId: input.userId,
                  deltaPoints: -redeemedPts,
                  reason: `Redeemed on reservation ${bookingCode}`,
                  referenceKey: `redeem-booking-${created.id}`,
                  bookingId: created.id,
                  actorUserId: input.userId,
                },
              });
            }
          }

          await tx.notification.create({
            data: {
              userId: input.userId,
              type: 'BOOKING_REQUESTED',
              title: `Booking Request Submitted · ${bookingCode}`,
              message: `Your request for ${vehicleRow.make} ${vehicleRow.model} is held awaiting payment of LKR ${quote.totalAmountLkr.toLocaleString()}.`,
              metadata: { bookingId: created.id, bookingCode },
            },
          });

          await tx.auditLog.create({
            data: {
              actorUserId: input.userId,
              action: 'BOOKING_CREATED',
              entityType: 'Booking',
              entityId: created.id,
              details: { bookingCode, vehicleId: input.vehicleId, totalAmountLkr: quote.totalAmountLkr },
            },
          });

          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      return mapBooking(booking);
    } catch (error) {
      if (isPgExclusionError(error)) {
        throw new ConflictError(
          'Reservation conflict detected by database lock: this vehicle was just reserved for an overlapping window.'
        );
      }
      throw error;
    }
  }

  async cancelBookingAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    reason: string;
  }): Promise<BookingRecord> {
    const cancelled = await this.db.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: params.bookingId },
        include: { payments: true, depositRecord: true, delivery: true },
      });
      if (!existing) throw new NotFoundError('Booking not found.');
      if (!params.isAdmin && existing.userId !== params.actorUserId) {
        throw new ForbiddenError('You can only cancel your own reservations.');
      }
      if (existing.status === 'CANCELLED' || existing.status === 'COMPLETED') {
        throw new ValidationError(`Cannot cancel a booking in ${existing.status} state.`);
      }

      let refundRef: string | null = null;
      const succeededPayment = existing.payments.find((p) => p.status === 'SUCCEEDED');
      if (succeededPayment) {
        refundRef = `RFD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        await tx.payment.update({ where: { id: succeededPayment.id }, data: { status: 'REFUNDED' } });
        await tx.refund.create({
          data: {
            paymentId: succeededPayment.id,
            bookingId: existing.id,
            amountLkr: succeededPayment.amountLkr,
            reason: params.reason,
            status: 'PROCESSED',
            refundRef,
            processedAt: new Date(),
          },
        });
      }

      if (existing.depositRecord && ['REQUIRED', 'COLLECTED', 'HELD'].includes(existing.depositRecord.status)) {
        const nextStatus: DepositStatus = existing.depositRecord.heldAmountLkr > 0 ? 'REFUNDED' : 'RELEASED';
        const prevEvents = (Array.isArray(existing.depositRecord.eventsJson)
          ? existing.depositRecord.eventsJson
          : []) as unknown[];
        await tx.depositRecord.update({
          where: { id: existing.depositRecord.id },
          data: {
            status: nextStatus,
            refundedAmountLkr: existing.depositRecord.heldAmountLkr,
            heldAmountLkr: 0,
            eventsJson: [
              {
                id: crypto.randomUUID(),
                action: nextStatus,
                amountLkr: existing.depositRecord.heldAmountLkr,
                note: `Booking cancelled (${params.reason})`,
                actorUserId: params.actorUserId,
                createdAt: new Date().toISOString(),
              },
              ...prevEvents,
            ] as Prisma.InputJsonValue,
          },
        });
      }

      if (existing.delivery && existing.delivery.deliveryStatus !== 'DELIVERED') {
        await tx.deliverySchedule.update({
          where: { id: existing.delivery.id },
          data: { deliveryStatus: 'CANCELLED' },
        });
      }

      const updated = await tx.booking.update({
        where: { id: existing.id },
        data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: params.reason },
        include: bookingInclude,
      });

      await tx.notification.create({
        data: {
          userId: existing.userId,
          type: 'BOOKING_CANCELLED',
          title: `Booking Cancelled · ${existing.bookingCode}`,
          message: `Your reservation ${existing.bookingCode} has been cancelled (${params.reason}).`,
          metadata: { bookingId: existing.id, bookingCode: existing.bookingCode },
        },
      });
      if (succeededPayment && refundRef) {
        await tx.notification.create({
          data: {
            userId: existing.userId,
            type: 'REFUND_STATUS',
            title: `Refund Processed · ${existing.bookingCode}`,
            message: `Refund ${refundRef} for LKR ${succeededPayment.amountLkr.toLocaleString()} has been marked processed.`,
            metadata: {
              bookingId: existing.id,
              bookingCode: existing.bookingCode,
              refundRef,
              amountLkr: succeededPayment.amountLkr,
              status: 'PROCESSED',
            },
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: 'BOOKING_CANCELLED',
          entityType: 'Booking',
          entityId: existing.id,
          details: { reason: params.reason },
        },
      });
      return updated;
    });
    return mapBooking(cancelled);
  }

  async updateBookingStatusAdmin(params: {
    bookingId: string;
    actorUserId: string;
    status: BookingStatus;
  }): Promise<BookingRecord> {
    const updated = await this.db.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({ where: { id: params.bookingId } });
      if (!existing) throw new NotFoundError('Booking not found.');

      const row = await tx.booking.update({
        where: { id: params.bookingId },
        data: { status: params.status },
        include: bookingInclude,
      });
      const notifType =
        params.status === 'CONFIRMED'
          ? 'BOOKING_CONFIRMED'
          : params.status === 'CANCELLED'
            ? 'BOOKING_CANCELLED'
            : 'BOOKING_STATUS_UPDATED';

      await tx.notification.create({
        data: {
          userId: existing.userId,
          type: notifType,
          title: `Reservation ${existing.bookingCode} · ${params.status}`,
          message: `Fleet operations updated your reservation status to ${params.status}.`,
          metadata: { bookingId: existing.id, bookingCode: existing.bookingCode, status: params.status },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: 'ADMIN_BOOKING_STATUS_UPDATED',
          entityType: 'Booking',
          entityId: existing.id,
          details: { from: existing.status, to: params.status },
        },
      });
      return row;
    });
    return mapBooking(updated);
  }

  async listPaymentsForUser(userId: string): Promise<BookingRecord[]> {
    return this.listBookingsForUser(userId);
  }

  async confirmPaymentAtomic(params: {
    bookingId: string;
    actorUserId: string;
    isAdmin: boolean;
    method: string;
    provider?: string;
  }): Promise<BookingRecord> {
    const updated = await this.db.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: params.bookingId },
        include: { payments: true, vehicle: { include: { partner: true } }, depositRecord: true, delivery: true },
      });
      if (!booking) throw new NotFoundError('Booking not found.');
      if (!params.isAdmin && booking.userId !== params.actorUserId) {
        throw new ForbiddenError('Not authorized to settle this reservation.');
      }
      if (booking.status === 'CANCELLED') throw new ValidationError('Cancelled reservations cannot be paid.');
      if (booking.payments.some((p) => p.status === 'SUCCEEDED')) {
        throw new ConflictError('Payment has already been completed for this reservation.');
      }

      const txRef = `TXN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const pendingPayment = booking.payments.find((p) => p.status === 'PENDING');
      if (pendingPayment) {
        await tx.payment.update({
          where: { id: pendingPayment.id },
          data: {
            status: 'SUCCEEDED',
            method: params.method,
            provider: params.provider ?? 'PAYHERE_LK',
            transactionRef: txRef,
            paidAt: new Date(),
          },
        });
      } else {
        await tx.payment.create({
          data: {
            bookingId: booking.id,
            provider: params.provider ?? 'PAYHERE_LK',
            method: params.method,
            status: 'SUCCEEDED',
            amountLkr: booking.totalAmountLkr,
            currency: 'LKR',
            transactionRef: txRef,
            paidAt: new Date(),
          },
        });
      }

      if (booking.depositRecord) {
        const prevEvents = (Array.isArray(booking.depositRecord.eventsJson)
          ? booking.depositRecord.eventsJson
          : []) as unknown[];
        await tx.depositRecord.update({
          where: { id: booking.depositRecord.id },
          data: {
            status: 'HELD',
            heldAmountLkr: booking.depositRecord.amountLkr,
            paymentRef: txRef,
            eventsJson: [
              {
                id: crypto.randomUUID(),
                action: 'HELD',
                amountLkr: booking.depositRecord.amountLkr,
                note: `Deposit authorization held upon payment confirmation (${txRef})`,
                actorUserId: params.actorUserId,
                createdAt: new Date().toISOString(),
              },
              ...prevEvents,
            ] as Prisma.InputJsonValue,
          },
        });
      }

      if (booking.delivery && booking.delivery.deliveryStatus === 'REQUESTED') {
        await tx.deliverySchedule.update({
          where: { id: booking.delivery.id },
          data: { deliveryStatus: 'CONFIRMED' },
        });
      }

      if (booking.vehicle.partner) {
        const existingPayout = await tx.partnerPayout.findFirst({ where: { bookingId: booking.id } });
        if (!existingPayout) {
          const commissionLkr = Math.round(
            (booking.totalAmountLkr * booking.vehicle.partner.commissionPercent) / 100
          );
          await tx.partnerPayout.create({
            data: {
              partnerId: booking.vehicle.partner.id,
              bookingId: booking.id,
              grossAmountLkr: booking.totalAmountLkr,
              commissionLkr,
              netPayoutLkr: Math.max(0, booking.totalAmountLkr - commissionLkr),
              status: 'PENDING_PROVIDER_CONFIG',
              notes: 'Awaiting configured automated disbursement bank/gateway settlement provider',
            },
          });
        }
      }

      const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty);
      const earnRefKey = `earn-payment-${booking.id}`;
      const alreadyEarned = await tx.loyaltyTransaction.findUnique({ where: { referenceKey: earnRefKey } });
      let earnedPoints = 0;
      if (!alreadyEarned) {
        const acc =
          (await tx.loyaltyAccount.findUnique({ where: { userId: booking.userId } })) ??
          (await tx.loyaltyAccount.create({
            data: {
              userId: booking.userId,
              referralCode: `DRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            },
          }));
        const { earnMultiplier } = computeLoyaltyTier(acc.lifetimePoints, loyaltyCfg.tiers);
        earnedPoints = Math.max(
          10,
          Math.round((booking.totalAmountLkr / 1000) * loyaltyCfg.pointsPer1000Lkr * earnMultiplier)
        );
        const newLifetime = acc.lifetimePoints + earnedPoints;
        await tx.loyaltyAccount.update({
          where: { id: acc.id },
          data: {
            pointsBalance: acc.pointsBalance + earnedPoints,
            lifetimePoints: newLifetime,
            tier: computeLoyaltyTier(newLifetime, loyaltyCfg.tiers).tier,
          },
        });
        await tx.loyaltyTransaction.create({
          data: {
            accountId: acc.id,
            userId: booking.userId,
            deltaPoints: earnedPoints,
            reason: `Earned on booking ${booking.bookingCode}`,
            referenceKey: earnRefKey,
            bookingId: booking.id,
            actorUserId: params.actorUserId,
          },
        });
      }

      const confirmed = await tx.booking.update({
        where: { id: booking.id },
        data: { status: 'CONFIRMED' },
        include: bookingInclude,
      });

      await tx.notification.createMany({
        data: [
          {
            userId: booking.userId,
            type: 'PAYMENT_RECEIVED',
            title: `Payment Received · ${booking.bookingCode}`,
            message: `LKR ${booking.totalAmountLkr.toLocaleString()} received via ${params.method} (Ref: ${txRef}).${earnedPoints > 0 ? ` Earned ${earnedPoints} DRIVORA Rewards points.` : ''}`,
            metadata: { bookingId: booking.id, bookingCode: booking.bookingCode, transactionRef: txRef },
          },
          {
            userId: booking.userId,
            type: 'BOOKING_CONFIRMED',
            title: `Booking Confirmed · ${booking.bookingCode}`,
            message: `${booking.vehicle.make} ${booking.vehicle.model} is confirmed for pickup on ${booking.pickupAt.toISOString()}.`,
            metadata: { bookingId: booking.id, bookingCode: booking.bookingCode },
          },
        ],
      });

      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: 'PAYMENT_CONFIRMED',
          entityType: 'Booking',
          entityId: booking.id,
          details: { transactionRef: txRef, amountLkr: booking.totalAmountLkr },
        },
      });
      return confirmed;
    });
    return mapBooking(updated);
  }

  // ==================== Verified Reviews ====================
  async listReviews(vehicleId?: string, includeHidden = false): Promise<ReviewRecord[]> {
    const rows = await this.db.review.findMany({
      where: {
        ...(vehicleId ? { vehicleId } : {}),
        ...(includeHidden ? {} : { moderationStatus: { not: 'HIDDEN' } }),
      },
      include: {
        user: { select: { fullName: true } },
        vehicle: { select: { make: true, model: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      bookingId: r.bookingId,
      userId: r.userId,
      vehicleId: r.vehicleId,
      rating: r.rating,
      ratingCondition: r.ratingCondition,
      ratingCleanliness: r.ratingCleanliness,
      ratingPickup: r.ratingPickup,
      ratingReturn: r.ratingReturn,
      ratingCommunication: r.ratingCommunication,
      title: r.title,
      comment: r.comment,
      isVerified: r.isVerified,
      moderationStatus: (r.moderationStatus as 'APPROVED' | 'PENDING' | 'HIDDEN') ?? 'APPROVED',
      adminResponse: r.adminResponse ?? null,
      photoBlobKeys: r.photoBlobKeys ?? [],
      createdAt: r.createdAt.toISOString(),
      authorName: r.user.fullName,
      vehicleName: `${r.vehicle.make} ${r.vehicle.model}`,
    }));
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
    const booking = await this.db.booking.findUnique({ where: { id: params.bookingId } });
    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.userId !== params.userId) {
      throw new ForbiddenError('You can only review your own completed rentals.');
    }
    if (booking.status !== 'COMPLETED') {
      throw new ValidationError('Verified reviews can only be submitted after rental completion (COMPLETED status).');
    }

    try {
      const created = await this.db.review.create({
        data: {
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
          photoBlobKeys: params.photoBlobKeys ?? [],
        },
        include: {
          user: { select: { fullName: true } },
          vehicle: { select: { make: true, model: true } },
        },
      });
      return {
        id: created.id,
        bookingId: created.bookingId,
        userId: created.userId,
        vehicleId: created.vehicleId,
        rating: created.rating,
        ratingCondition: created.ratingCondition,
        ratingCleanliness: created.ratingCleanliness,
        ratingPickup: created.ratingPickup,
        ratingReturn: created.ratingReturn,
        ratingCommunication: created.ratingCommunication,
        title: created.title,
        comment: created.comment,
        isVerified: created.isVerified,
        moderationStatus: 'APPROVED',
        adminResponse: created.adminResponse,
        photoBlobKeys: created.photoBlobKeys,
        createdAt: created.createdAt.toISOString(),
        authorName: created.user.fullName,
        vehicleName: `${created.vehicle.make} ${created.vehicle.model}`,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A review has already been submitted for this booking.');
      }
      throw error;
    }
  }

  async moderateReviewAdmin(params: {
    reviewId: string;
    adminUserId: string;
    moderationStatus: 'APPROVED' | 'PENDING' | 'HIDDEN';
    adminResponse?: string;
  }): Promise<ReviewRecord> {
    const updated = await this.db.review.update({
      where: { id: params.reviewId },
      data: {
        moderationStatus: params.moderationStatus,
        ...(params.adminResponse !== undefined ? { adminResponse: params.adminResponse } : {}),
        moderatedByUserId: params.adminUserId,
        moderatedAt: new Date(),
      },
      include: {
        user: { select: { fullName: true } },
        vehicle: { select: { make: true, model: true } },
      },
    });
    await this.db.auditLog.create({
      data: { actorUserId: params.adminUserId, action: 'REVIEW_MODERATED', entityType: 'Review', entityId: updated.id },
    });
    return {
      id: updated.id,
      bookingId: updated.bookingId,
      userId: updated.userId,
      vehicleId: updated.vehicleId,
      rating: updated.rating,
      ratingCondition: updated.ratingCondition,
      ratingCleanliness: updated.ratingCleanliness,
      ratingPickup: updated.ratingPickup,
      ratingReturn: updated.ratingReturn,
      ratingCommunication: updated.ratingCommunication,
      title: updated.title,
      comment: updated.comment,
      isVerified: updated.isVerified,
      moderationStatus: updated.moderationStatus as 'APPROVED' | 'PENDING' | 'HIDDEN',
      adminResponse: updated.adminResponse,
      photoBlobKeys: updated.photoBlobKeys,
      createdAt: updated.createdAt.toISOString(),
      authorName: updated.user.fullName,
      vehicleName: `${updated.vehicle.make} ${updated.vehicle.model}`,
    };
  }

  // ==================== Maintenance ====================
  async listMaintenance(vehicleId?: string): Promise<MaintenanceRecordDto[]> {
    const rows = await this.db.maintenanceRecord.findMany({
      where: vehicleId ? { vehicleId } : undefined,
      include: { vehicle: { select: { make: true, model: true, plateNumber: true } } },
      orderBy: { scheduledAt: 'desc' },
    });
    return rows.map((m) => ({
      id: m.id,
      vehicleId: m.vehicleId,
      vehicleName: `${m.vehicle.make} ${m.vehicle.model}`,
      plateNumber: m.vehicle.plateNumber,
      category: m.category,
      title: m.title,
      description: m.description,
      serviceCenter: m.serviceCenter,
      technicianName: m.technicianName,
      costLkr: m.costLkr,
      odometerKm: m.odometerKm,
      nextServiceKm: m.nextServiceKm,
      nextServiceDueAt: m.nextServiceDueAt ? m.nextServiceDueAt.toISOString() : null,
      downtimeHours: m.downtimeHours,
      scheduledAt: m.scheduledAt.toISOString(),
      completedAt: m.completedAt ? m.completedAt.toISOString() : null,
      status: m.status,
      createdAt: m.createdAt.toISOString(),
    }));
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
    const created = await this.db.$transaction(async (tx) => {
      const record = await tx.maintenanceRecord.create({
        data: {
          vehicleId: input.vehicleId,
          category: input.category ?? 'GENERAL',
          title: input.title,
          description: input.description,
          serviceCenter: input.serviceCenter,
          technicianName: input.technicianName ?? null,
          costLkr: input.costLkr,
          odometerKm: input.odometerKm,
          nextServiceKm: input.nextServiceKm ?? null,
          nextServiceDueAt: input.nextServiceDueAt ?? null,
          downtimeHours: input.downtimeHours ?? 0,
          scheduledAt: input.scheduledAt,
          status: input.status ?? 'SCHEDULED',
        },
        include: { vehicle: { select: { make: true, model: true, plateNumber: true } } },
      });
      if (input.status === 'IN_PROGRESS') {
        await tx.vehicle.update({ where: { id: input.vehicleId }, data: { status: 'MAINTENANCE' } });
      }
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'MAINTENANCE_LOGGED',
          entityType: 'MaintenanceRecord',
          entityId: record.id,
          details: { vehicleId: input.vehicleId, costLkr: input.costLkr },
        },
      });
      return record;
    });
    return {
      id: created.id,
      vehicleId: created.vehicleId,
      vehicleName: `${created.vehicle.make} ${created.vehicle.model}`,
      plateNumber: created.vehicle.plateNumber,
      category: created.category,
      title: created.title,
      description: created.description,
      serviceCenter: created.serviceCenter,
      technicianName: created.technicianName,
      costLkr: created.costLkr,
      odometerKm: created.odometerKm,
      nextServiceKm: created.nextServiceKm,
      nextServiceDueAt: created.nextServiceDueAt ? created.nextServiceDueAt.toISOString() : null,
      downtimeHours: created.downtimeHours,
      scheduledAt: created.scheduledAt.toISOString(),
      completedAt: created.completedAt ? created.completedAt.toISOString() : null,
      status: created.status,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateMaintenance(
    actorUserId: string,
    id: string,
    input: { status: MaintenanceStatus; completedAt?: Date | null; costLkr?: number; downtimeHours?: number }
  ): Promise<MaintenanceRecordDto> {
    const updated = await this.db.$transaction(async (tx) => {
      const record = await tx.maintenanceRecord.update({
        where: { id },
        data: {
          status: input.status,
          completedAt: input.status === 'COMPLETED' ? (input.completedAt ?? new Date()) : null,
          ...(input.costLkr !== undefined ? { costLkr: input.costLkr } : {}),
          ...(input.downtimeHours !== undefined ? { downtimeHours: input.downtimeHours } : {}),
        },
        include: { vehicle: { select: { make: true, model: true, plateNumber: true } } },
      });
      if (input.status === 'IN_PROGRESS') {
        await tx.vehicle.update({ where: { id: record.vehicleId }, data: { status: 'MAINTENANCE' } });
      } else if (input.status === 'COMPLETED') {
        await tx.vehicle.update({ where: { id: record.vehicleId }, data: { status: 'AVAILABLE' } });
      }
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'MAINTENANCE_UPDATED',
          entityType: 'MaintenanceRecord',
          entityId: record.id,
          details: input as Prisma.InputJsonValue,
        },
      });
      return record;
    });
    return {
      id: updated.id,
      vehicleId: updated.vehicleId,
      vehicleName: `${updated.vehicle.make} ${updated.vehicle.model}`,
      plateNumber: updated.vehicle.plateNumber,
      category: updated.category,
      title: updated.title,
      description: updated.description,
      serviceCenter: updated.serviceCenter,
      technicianName: updated.technicianName,
      costLkr: updated.costLkr,
      odometerKm: updated.odometerKm,
      nextServiceKm: updated.nextServiceKm,
      nextServiceDueAt: updated.nextServiceDueAt ? updated.nextServiceDueAt.toISOString() : null,
      downtimeHours: updated.downtimeHours,
      scheduledAt: updated.scheduledAt.toISOString(),
      completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
      status: updated.status,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  // ==================== Module 1: Inspections, Handover, Incidents, Roadside ====================
  async listInspections(filters?: { bookingId?: string; vehicleId?: string; userId?: string }) {
    const rows = await this.db.vehicleInspection.findMany({
      where: {
        ...(filters?.bookingId ? { bookingId: filters.bookingId } : {}),
        ...(filters?.vehicleId ? { vehicleId: filters.vehicleId } : {}),
        ...(filters?.userId ? { customerId: filters.userId } : {}),
      },
      include: {
        vehicle: { select: { make: true, model: true } },
        booking: { select: { bookingCode: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapInspection);
  }

  async getInspectionById(id: string) {
    const row = await this.db.vehicleInspection.findUnique({
      where: { id },
      include: {
        vehicle: { select: { make: true, model: true } },
        booking: { select: { bookingCode: true } },
      },
    });
    return row ? mapInspection(row) : null;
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
    const booking = await this.db.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new NotFoundError('Booking not found.');

    const row = await this.db.$transaction(async (tx) => {
      const saved = await tx.vehicleInspection.upsert({
        where: {
          bookingId_inspectionType: {
            bookingId: input.bookingId,
            inspectionType: input.inspectionType,
          },
        },
        update: {
          inspectorUserId: actorUserId,
          odometerKm: input.odometerKm,
          fuelLevelPercent: input.fuelLevelPercent,
          conditionChecklist: input.conditionChecklist as unknown as Prisma.InputJsonValue,
          damageRecords: input.damageRecords as unknown as Prisma.InputJsonValue,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.staffAcknowledge ? { staffAcknowledgedAt: new Date() } : {}),
        },
        create: {
          bookingId: input.bookingId,
          vehicleId: booking.vehicleId,
          inspectionType: input.inspectionType,
          inspectorUserId: actorUserId,
          customerId: booking.userId,
          odometerKm: input.odometerKm,
          fuelLevelPercent: input.fuelLevelPercent,
          conditionChecklist: input.conditionChecklist as unknown as Prisma.InputJsonValue,
          damageRecords: input.damageRecords as unknown as Prisma.InputJsonValue,
          notes: input.notes ?? null,
          legalNotice: LEGAL_ACKNOWLEDGEMENT_NOTICE,
          staffAcknowledgedAt: input.staffAcknowledge ? new Date() : null,
        },
        include: {
          vehicle: { select: { make: true, model: true } },
          booking: { select: { bookingCode: true } },
        },
      });
      await tx.vehicle.updateMany({
        where: { id: booking.vehicleId, mileageKm: { lt: input.odometerKm } },
        data: { mileageKm: input.odometerKm },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: `INSPECTION_${input.inspectionType}_SAVED`,
          entityType: 'VehicleInspection',
          entityId: saved.id,
          details: { bookingId: booking.id, odometerKm: input.odometerKm },
        },
      });
      return saved;
    });
    return mapInspection(row);
  }

  async attachInspectionPhotoAdmin(
    actorUserId: string,
    inspectionId: string,
    photo: InspectionPhotoItem
  ): Promise<VehicleInspectionRecord> {
    const existing = await this.db.vehicleInspection.findUnique({ where: { id: inspectionId } });
    if (!existing) throw new NotFoundError('Inspection record not found.');
    const existingPhotos = (Array.isArray(existing.photos) ? existing.photos : []) as unknown[];
    const updated = await this.db.vehicleInspection.update({
      where: { id: inspectionId },
      data: { photos: [...existingPhotos, photo] as unknown as Prisma.InputJsonValue },
      include: {
        vehicle: { select: { make: true, model: true } },
        booking: { select: { bookingCode: true } },
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId,
        action: 'INSPECTION_PHOTO_ATTACHED',
        entityType: 'VehicleInspection',
        entityId: inspectionId,
        details: { section: photo.section },
      },
    });
    return mapInspection(updated);
  }

  async acknowledgeInspectionCustomer(params: {
    inspectionId: string;
    customerUserId: string;
    note?: string;
  }): Promise<VehicleInspectionRecord> {
    const ins = await this.db.vehicleInspection.findUnique({ where: { id: params.inspectionId } });
    if (!ins) throw new NotFoundError('Inspection record not found.');
    if (ins.customerId !== params.customerUserId) {
      throw new ForbiddenError('You can only acknowledge inspections for your own reservation.');
    }
    const updated = await this.db.vehicleInspection.update({
      where: { id: params.inspectionId },
      data: {
        customerAcknowledgedAt: new Date(),
        customerAcknowledgementNote: params.note ?? null,
      },
      include: {
        vehicle: { select: { make: true, model: true } },
        booking: { select: { bookingCode: true } },
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId: params.customerUserId,
        action: 'INSPECTION_CUSTOMER_ACKNOWLEDGED',
        entityType: 'VehicleInspection',
        entityId: ins.id,
      },
    });
    return mapInspection(updated);
  }

  async getBookingHandovers(bookingId: string): Promise<HandoverRecordDto[]> {
    const rows = await this.db.handoverRecord.findMany({ where: { bookingId } });
    return rows.map(mapHandover);
  }

  async listAllHandovers(): Promise<HandoverRecordDto[]> {
    const rows = await this.db.handoverRecord.findMany({ orderBy: { updatedAt: 'desc' } });
    return rows.map(mapHandover);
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
    const defs = params.phase === 'PICKUP' ? PICKUP_HANDOVER_STEPS : RETURN_HANDOVER_STEPS;
    const targetDef = defs.find((d) => d.key === params.stepKey);
    if (!targetDef) throw new ValidationError(`Invalid handover step "${params.stepKey}".`);

    const saved = await this.db.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: params.bookingId },
        include: { payments: true, depositRecord: true },
      });
      if (!booking) throw new NotFoundError('Booking not found.');

      let record = await tx.handoverRecord.findUnique({
        where: { bookingId_phase: { bookingId: params.bookingId, phase: params.phase } },
      });
      if (!record) {
        record = await tx.handoverRecord.create({
          data: { bookingId: params.bookingId, phase: params.phase, currentStep: 0, stepsCompleted: [] },
        });
      }
      const existingSteps = (Array.isArray(record.stepsCompleted)
        ? record.stepsCompleted
        : []) as unknown as HandoverStepEntry[];
      if (existingSteps.some((s) => s.key === targetDef.key)) {
        return record;
      }
      if (targetDef.stepNumber !== record.currentStep + 1) {
        throw new ValidationError(
          `Handover enforces sequential completion. Expected step ${record.currentStep + 1}, got ${targetDef.stepNumber}.`
        );
      }

      const [profile, pickupIns, returnIns] = await Promise.all([
        tx.customerProfile.findUnique({ where: { userId: booking.userId } }),
        tx.vehicleInspection.findUnique({
          where: { bookingId_inspectionType: { bookingId: booking.id, inspectionType: 'PICKUP' } },
        }),
        tx.vehicleInspection.findUnique({
          where: { bookingId_inspectionType: { bookingId: booking.id, inspectionType: 'RETURN' } },
        }),
      ]);

      const patch: Prisma.HandoverRecordUpdateInput = {
        currentStep: targetDef.stepNumber,
        staffUserId: params.actorUserId,
        stepsCompleted: [
          ...existingSteps,
          {
            stepNumber: targetDef.stepNumber,
            key: targetDef.key,
            label: targetDef.label,
            completedAt: new Date().toISOString(),
            actorUserId: params.actorUserId,
            notes: params.notes,
          },
        ] as unknown as Prisma.InputJsonValue,
      };

      if (params.phase === 'PICKUP') {
        if (targetDef.key === 'KYC_ELIGIBILITY_CHECK') {
          const expired = profile?.licenseExpiry && profile.licenseExpiry.getTime() <= Date.now();
          if (!profile || profile.kycStatus !== 'VERIFIED' || expired) {
            throw new ValidationError('Handover blocked: KYC must be VERIFIED with unexpired licence.');
          }
          patch.kycVerifiedSnapshot = true;
        }
        if (targetDef.key === 'PAYMENT_VERIFIED') {
          if (!booking.payments.some((p) => p.status === 'SUCCEEDED')) {
            throw new ValidationError('Handover blocked: Payment not cleared.');
          }
          patch.paymentVerifiedSnapshot = true;
        }
        if (targetDef.key === 'PICKUP_INSPECTION') {
          if (!pickupIns) throw new ValidationError('Handover blocked: PICKUP inspection required.');
          patch.pickupInspectionId = pickupIns.id;
        }
        if (targetDef.key === 'CUSTOMER_ACK') {
          if (!pickupIns?.customerAcknowledgedAt) {
            throw new ValidationError('Handover blocked: Customer acknowledgement required.');
          }
          patch.customerAcknowledged = true;
        }
        if (targetDef.key === 'STAFF_ACK') {
          if (!pickupIns?.staffAcknowledgedAt) {
            throw new ValidationError('Handover blocked: Staff inspection sign-off required.');
          }
          patch.staffAcknowledged = true;
        }
        if (targetDef.key === 'KEYS_HANDED_OVER') {
          patch.completedAt = new Date();
          await tx.booking.update({
            where: { id: booking.id },
            data: { status: 'ACTIVE', handoverCompletedAt: new Date() },
          });
          await tx.notification.create({
            data: {
              userId: booking.userId,
              type: 'BOOKING_STATUS_UPDATED',
              title: `Vehicle Handed Over · ${booking.bookingCode}`,
              message: 'Pickup handover completed and your DRIVORA rental is now ACTIVE.',
              metadata: { bookingId: booking.id, bookingCode: booking.bookingCode },
            },
          });
        }
      } else {
        if (targetDef.key === 'RETURN_INSPECTION') {
          if (!returnIns) throw new ValidationError('Return blocked: RETURN inspection required.');
          patch.returnInspectionId = returnIns.id;
        }
        if (targetDef.key === 'CUSTOMER_ACK') {
          if (!returnIns?.customerAcknowledgedAt) {
            throw new ValidationError('Return blocked: Customer acknowledgement required.');
          }
          patch.customerAcknowledged = true;
        }
        if (targetDef.key === 'STAFF_ACK') {
          if (!returnIns?.staffAcknowledgedAt) {
            throw new ValidationError('Return blocked: Staff sign-off required.');
          }
          patch.staffAcknowledged = true;
        }
        if (targetDef.key === 'DEPOSIT_RECONCILED') {
          if (
            !booking.depositRecord ||
            !['RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'DEDUCTED', 'RECONCILED'].includes(
              booking.depositRecord.status
            )
          ) {
            throw new ValidationError('Return blocked: Deposit must be reconciled before closing rental.');
          }
          patch.depositReconciled = true;
        }
        if (targetDef.key === 'RENTAL_CLOSED') {
          patch.completedAt = new Date();
          await tx.booking.update({
            where: { id: booking.id },
            data: { status: 'COMPLETED', returnedAt: new Date() },
          });
          await tx.notification.create({
            data: {
              userId: booking.userId,
              type: 'BOOKING_STATUS_UPDATED',
              title: `Rental Completed · ${booking.bookingCode}`,
              message: 'Return inspection and deposit reconciliation finished.',
              metadata: { bookingId: booking.id, bookingCode: booking.bookingCode },
            },
          });
        }
      }

      const updated = await tx.handoverRecord.update({ where: { id: record.id }, data: patch });
      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: `HANDOVER_${params.phase}_${targetDef.key}`,
          entityType: 'HandoverRecord',
          entityId: record.id,
          details: { bookingId: booking.id, stepNumber: targetDef.stepNumber },
        },
      });
      return updated;
    });
    return mapHandover(saved);
  }

  async listIncidents(filters?: { userId?: string; bookingId?: string }): Promise<IncidentReportRecord[]> {
    const rows = await this.db.incidentReport.findMany({
      where: {
        ...(filters?.userId ? { reporterUserId: filters.userId } : {}),
        ...(filters?.bookingId ? { bookingId: filters.bookingId } : {}),
      },
      include: {
        booking: { select: { bookingCode: true } },
        vehicle: { select: { make: true, model: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((i) => ({
      id: i.id,
      bookingId: i.bookingId,
      vehicleId: i.vehicleId,
      reporterUserId: i.reporterUserId,
      category: i.category,
      status: i.status,
      locationText: i.locationText,
      description: i.description,
      occurredAt: i.occurredAt.toISOString(),
      photoBlobKeys: (Array.isArray(i.photoBlobKeys) ? i.photoBlobKeys : []) as IncidentReportRecord['photoBlobKeys'],
      assignedStaffUserId: i.assignedStaffUserId ?? null,
      resolutionNotes: i.resolutionNotes ?? null,
      resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
      createdAt: i.createdAt.toISOString(),
      updatedAt: i.updatedAt.toISOString(),
      bookingCode: i.booking.bookingCode,
      vehicleName: `${i.vehicle.make} ${i.vehicle.model}`,
    }));
  }

  async getIncidentById(id: string): Promise<IncidentReportRecord | null> {
    const all = await this.listIncidents();
    return all.find((i) => i.id === id) ?? null;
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
    const booking = await this.db.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new NotFoundError('Booking not found.');
    if (!isAdmin && booking.userId !== reporterUserId) {
      throw new ForbiddenError('You can only report incidents for your own reservations.');
    }
    const created = await this.db.incidentReport.create({
      data: {
        bookingId: booking.id,
        vehicleId: booking.vehicleId,
        reporterUserId,
        category: input.category,
        status: 'OPEN',
        locationText: input.locationText,
        description: input.description,
        occurredAt: input.occurredAt,
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId: reporterUserId,
        action: 'INCIDENT_REPORTED',
        entityType: 'IncidentReport',
        entityId: created.id,
      },
    });
    return (await this.getIncidentById(created.id))!;
  }

  async attachIncidentPhoto(
    actorUserId: string,
    isAdmin: boolean,
    incidentId: string,
    photo: { id: string; blobKey: string; contentType: string; uploadedAt: string }
  ): Promise<IncidentReportRecord> {
    const inc = await this.db.incidentReport.findUnique({ where: { id: incidentId } });
    if (!inc) throw new NotFoundError('Incident report not found.');
    if (!isAdmin && inc.reporterUserId !== actorUserId) {
      throw new ForbiddenError('You can only upload scene photos to your own incident reports.');
    }
    const existingPhotos = (Array.isArray(inc.photoBlobKeys) ? inc.photoBlobKeys : []) as unknown[];
    await this.db.incidentReport.update({
      where: { id: incidentId },
      data: { photoBlobKeys: [...existingPhotos, photo] as unknown as Prisma.InputJsonValue },
    });
    return (await this.getIncidentById(incidentId))!;
  }

  async updateIncidentAdmin(
    adminUserId: string,
    incidentId: string,
    input: { status: IncidentStatus; assignedStaffUserId?: string | null; resolutionNotes?: string }
  ): Promise<IncidentReportRecord> {
    await this.db.incidentReport.update({
      where: { id: incidentId },
      data: {
        status: input.status,
        ...(input.assignedStaffUserId !== undefined ? { assignedStaffUserId: input.assignedStaffUserId } : {}),
        ...(input.resolutionNotes !== undefined ? { resolutionNotes: input.resolutionNotes } : {}),
        ...(['RESOLVED', 'CLOSED'].includes(input.status) ? { resolvedAt: new Date() } : {}),
      },
    });
    await this.db.auditLog.create({
      data: { actorUserId: adminUserId, action: 'INCIDENT_UPDATED', entityType: 'IncidentReport', entityId: incidentId },
    });
    return (await this.getIncidentById(incidentId))!;
  }

  async listRoadsideRequests(userId?: string): Promise<RoadsideAssistanceRecord[]> {
    const rows = await this.db.roadsideAssistanceRequest.findMany({
      where: userId ? { userId } : undefined,
      include: { booking: { select: { bookingCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      bookingId: r.bookingId,
      userId: r.userId,
      issueType: r.issueType,
      status: r.status,
      sharedLocationText: r.sharedLocationText ?? null,
      sharedLat: r.sharedLat ?? null,
      sharedLng: r.sharedLng ?? null,
      locationOptIn: r.locationOptIn,
      contactPhone: r.contactPhone ?? null,
      notes: r.notes ?? null,
      staffNotes: r.staffNotes ?? null,
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      bookingCode: r.booking.bookingCode,
    }));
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
    const booking = await this.db.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new NotFoundError('Booking not found.');
    if (booking.userId !== userId) {
      throw new ForbiddenError('You can only request roadside assistance for your own reservations.');
    }
    const created = await this.db.roadsideAssistanceRequest.create({
      data: {
        bookingId: booking.id,
        userId,
        issueType: input.issueType,
        locationOptIn: Boolean(input.locationOptIn),
        sharedLocationText: input.locationOptIn ? (input.sharedLocationText ?? null) : null,
        sharedLat: input.locationOptIn ? (input.sharedLat ?? null) : null,
        sharedLng: input.locationOptIn ? (input.sharedLng ?? null) : null,
        contactPhone: input.contactPhone ?? null,
        notes: input.notes ?? null,
      },
      include: { booking: { select: { bookingCode: true } } },
    });
    return {
      id: created.id,
      bookingId: created.bookingId,
      userId: created.userId,
      issueType: created.issueType,
      status: created.status,
      sharedLocationText: created.sharedLocationText,
      sharedLat: created.sharedLat,
      sharedLng: created.sharedLng,
      locationOptIn: created.locationOptIn,
      contactPhone: created.contactPhone,
      notes: created.notes,
      staffNotes: created.staffNotes,
      resolvedAt: null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      bookingCode: created.booking.bookingCode,
    };
  }

  async updateRoadsideRequestAdmin(
    adminUserId: string,
    id: string,
    input: { status: AssistanceStatus; staffNotes?: string }
  ): Promise<RoadsideAssistanceRecord> {
    const updated = await this.db.roadsideAssistanceRequest.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.staffNotes !== undefined ? { staffNotes: input.staffNotes } : {}),
        ...(input.status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
      },
      include: { booking: { select: { bookingCode: true } } },
    });
    await this.db.notification.create({
      data: {
        userId: updated.userId,
        type: 'ROADSIDE_ASSISTANCE_UPDATED',
        title: `Roadside Support Update · ${updated.booking.bookingCode}`,
        message: `Assistance status is now ${input.status}.`,
        metadata: { roadsideRequestId: updated.id },
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: 'ROADSIDE_REQUEST_UPDATED',
        entityType: 'RoadsideAssistanceRequest',
        entityId: id,
      },
    });
    return {
      id: updated.id,
      bookingId: updated.bookingId,
      userId: updated.userId,
      issueType: updated.issueType,
      status: updated.status,
      sharedLocationText: updated.sharedLocationText,
      sharedLat: updated.sharedLat,
      sharedLng: updated.sharedLng,
      locationOptIn: updated.locationOptIn,
      contactPhone: updated.contactPhone,
      notes: updated.notes,
      staffNotes: updated.staffNotes,
      resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      bookingCode: updated.booking.bookingCode,
    };
  }

  // ==================== Modules 3 & 4: Delivery ====================
  async listDeliveries(userId?: string): Promise<DeliveryScheduleRecord[]> {
    const rows = await this.db.deliverySchedule.findMany({
      where: userId ? { booking: { userId } } : undefined,
      include: {
        booking: {
          select: {
            bookingCode: true,
            vehicle: { select: { make: true, model: true } },
          },
        },
      },
      orderBy: { scheduledAt: 'asc' },
    });
    return rows.map(mapDelivery);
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
    const existing = await this.db.deliverySchedule.findUnique({
      where: { id: deliveryId },
      include: { booking: { select: { userId: true, bookingCode: true } } },
    });
    if (!existing) throw new NotFoundError('Delivery schedule not found.');

    if (input.assignedStaffUserId) {
      const twoHoursBefore = new Date(existing.scheduledAt.getTime() - 2 * 3600 * 1000);
      const twoHoursAfter = new Date(existing.scheduledAt.getTime() + 2 * 3600 * 1000);
      const conflict = await this.db.deliverySchedule.findFirst({
        where: {
          id: { not: existing.id },
          assignedStaffUserId: input.assignedStaffUserId,
          deliveryStatus: { notIn: ['CANCELLED', 'DELIVERED', 'COLLECTED'] },
          scheduledAt: { gte: twoHoursBefore, lte: twoHoursAfter },
        },
        include: { booking: { select: { bookingCode: true } } },
      });
      if (conflict) {
        throw new ConflictError(
          `Staff member already assigned to delivery ${conflict.booking.bookingCode} within 2 hours.`
        );
      }
    }

    const updated = await this.db.deliverySchedule.update({
      where: { id: deliveryId },
      data: {
        ...(input.deliveryStatus !== undefined ? { deliveryStatus: input.deliveryStatus } : {}),
        ...(input.assignedStaffUserId !== undefined ? { assignedStaffUserId: input.assignedStaffUserId } : {}),
        ...(input.assignedStaffName !== undefined ? { assignedStaffName: input.assignedStaffName } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
      },
      include: {
        booking: {
          select: {
            bookingCode: true,
            vehicle: { select: { make: true, model: true } },
          },
        },
      },
    });
    if (input.deliveryStatus) {
      await this.db.notification.create({
        data: {
          userId: existing.booking.userId,
          type: 'DELIVERY_STATUS_UPDATED',
          title: `Delivery Update · ${existing.booking.bookingCode}`,
          message: `Vehicle delivery status updated to ${input.deliveryStatus}.`,
          metadata: { bookingId: existing.bookingId, deliveryStatus: input.deliveryStatus },
        },
      });
    }
    await this.db.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: 'DELIVERY_UPDATED',
        entityType: 'DeliverySchedule',
        entityId: deliveryId,
      },
    });
    return mapDelivery(updated);
  }

  // ==================== Module 5: Rewards & Loyalty ====================
  async getOrCreateLoyaltyAccount(userId: string): Promise<LoyaltyAccountRecord> {
    let acc = await this.db.loyaltyAccount.findUnique({
      where: { userId },
      include: { transactions: { orderBy: { createdAt: 'desc' }, take: 30 } },
    });
    if (!acc) {
      acc = await this.db.loyaltyAccount.create({
        data: {
          userId,
          referralCode: `DRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        },
        include: { transactions: { orderBy: { createdAt: 'desc' }, take: 30 } },
      });
    }
    return {
      id: acc.id,
      userId: acc.userId,
      pointsBalance: acc.pointsBalance,
      lifetimePoints: acc.lifetimePoints,
      tier: acc.tier,
      referralCode: acc.referralCode,
      referredByUserId: acc.referredByUserId,
      createdAt: acc.createdAt.toISOString(),
      updatedAt: acc.updatedAt.toISOString(),
      transactions: acc.transactions.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        userId: t.userId,
        deltaPoints: t.deltaPoints,
        reason: t.reason,
        referenceKey: t.referenceKey,
        bookingId: t.bookingId,
        actorUserId: t.actorUserId,
        createdAt: t.createdAt.toISOString(),
      })),
    };
  }

  async listAllLoyaltyAccounts() {
    const rows = await this.db.loyaltyAccount.findMany({
      include: {
        user: { select: { email: true, fullName: true } },
        transactions: { orderBy: { createdAt: 'desc' }, take: 15 },
      },
      orderBy: { lifetimePoints: 'desc' },
    });
    return rows.map((acc) => ({
      id: acc.id,
      userId: acc.userId,
      pointsBalance: acc.pointsBalance,
      lifetimePoints: acc.lifetimePoints,
      tier: acc.tier,
      referralCode: acc.referralCode,
      referredByUserId: acc.referredByUserId,
      createdAt: acc.createdAt.toISOString(),
      updatedAt: acc.updatedAt.toISOString(),
      user: acc.user,
      transactions: acc.transactions.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        userId: t.userId,
        deltaPoints: t.deltaPoints,
        reason: t.reason,
        referenceKey: t.referenceKey,
        bookingId: t.bookingId,
        actorUserId: t.actorUserId,
        createdAt: t.createdAt.toISOString(),
      })),
    }));
  }

  async applyReferralCode(userId: string, referralCode: string): Promise<LoyaltyAccountRecord> {
    const normalized = referralCode.trim().toUpperCase();
    const myAcc = await this.getOrCreateLoyaltyAccount(userId);
    if (myAcc.referredByUserId) throw new ConflictError('A referral code has already been applied.');
    const referrer = await this.db.loyaltyAccount.findUnique({ where: { referralCode: normalized } });
    if (!referrer || referrer.userId === userId) {
      throw new ValidationError('Invalid referral code or self-referral is not allowed.');
    }
    const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty);
    const bonus = loyaltyCfg.referralBonusPoints;

    await this.db.loyaltyAccount.update({
      where: { userId },
      data: { referredByUserId: referrer.userId },
    });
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
      reason: 'Referral reward',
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
    const existingTx = await this.db.loyaltyTransaction.findUnique({
      where: { referenceKey: params.referenceKey },
    });
    if (existingTx) return this.getOrCreateLoyaltyAccount(params.userId);

    const loyaltyCfg = await this.getBusinessConfig<LoyaltyConfig>('loyalty', DEFAULT_BUSINESS_CONFIGS.loyalty);
    await this.db.$transaction(async (tx) => {
      const acc =
        (await tx.loyaltyAccount.findUnique({ where: { userId: params.userId } })) ??
        (await tx.loyaltyAccount.create({
          data: {
            userId: params.userId,
            referralCode: `DRV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          },
        }));
      if (params.deltaPoints < 0 && acc.pointsBalance + params.deltaPoints < 0) {
        throw new ValidationError('Points adjustment would cause negative balance.');
      }
      const nextLifetime = params.deltaPoints > 0 ? acc.lifetimePoints + params.deltaPoints : acc.lifetimePoints;
      await tx.loyaltyAccount.update({
        where: { id: acc.id },
        data: {
          pointsBalance: acc.pointsBalance + params.deltaPoints,
          lifetimePoints: nextLifetime,
          tier: computeLoyaltyTier(nextLifetime, loyaltyCfg.tiers).tier,
        },
      });
      await tx.loyaltyTransaction.create({
        data: {
          accountId: acc.id,
          userId: params.userId,
          deltaPoints: params.deltaPoints,
          reason: params.reason,
          referenceKey: params.referenceKey,
          bookingId: params.bookingId ?? null,
          actorUserId: params.actorUserId,
        },
      });
    });
    return this.getOrCreateLoyaltyAccount(params.userId);
  }

  // ==================== Module 6: Saved Itineraries ====================
  async listSavedItineraries(userId: string): Promise<SavedItineraryRecord[]> {
    const rows = await this.db.savedItinerary.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      title: r.title,
      originCity: r.originCity,
      destinationCity: r.destinationCity,
      stops: (Array.isArray(r.stopsJson) ? r.stopsJson : []) as unknown as ItineraryStop[],
      recommendedVehicleId: r.recommendedVehicleId,
      estimatedDays: r.estimatedDays,
      estimatedBudgetLkr: r.estimatedBudgetLkr,
      aiNotes: r.aiNotes,
      createdAt: r.createdAt.toISOString(),
    }));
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
    const created = await this.db.savedItinerary.create({
      data: {
        userId,
        title: input.title,
        originCity: input.originCity,
        destinationCity: input.destinationCity,
        stopsJson: input.stops as unknown as Prisma.InputJsonValue,
        recommendedVehicleId: input.recommendedVehicleId ?? null,
        estimatedDays: input.estimatedDays,
        estimatedBudgetLkr: input.estimatedBudgetLkr,
        aiNotes: input.aiNotes ?? null,
      },
    });
    return {
      id: created.id,
      userId: created.userId,
      title: created.title,
      originCity: created.originCity,
      destinationCity: created.destinationCity,
      stops: (Array.isArray(created.stopsJson) ? created.stopsJson : []) as unknown as ItineraryStop[],
      recommendedVehicleId: created.recommendedVehicleId,
      estimatedDays: created.estimatedDays,
      estimatedBudgetLkr: created.estimatedBudgetLkr,
      aiNotes: created.aiNotes,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async deleteSavedItinerary(userId: string, id: string): Promise<void> {
    const item = await this.db.savedItinerary.findUnique({ where: { id } });
    if (!item) throw new NotFoundError('Saved itinerary not found.');
    if (item.userId !== userId) throw new ForbiddenError('Cannot delete another user’s saved itinerary.');
    await this.db.savedItinerary.delete({ where: { id } });
  }

  // ==================== Modules 8 & 16: Compliance Documents ====================
  async listComplianceDocuments(vehicleId?: string): Promise<ComplianceDocumentRecord[]> {
    const rows = await this.db.complianceDocument.findMany({
      where: vehicleId ? { vehicleId } : undefined,
      include: { vehicle: { select: { make: true, model: true, plateNumber: true } } },
      orderBy: { expiresAt: 'asc' },
    });
    const now = new Date();
    return rows.map((d) => ({
      id: d.id,
      vehicleId: d.vehicleId,
      docType: d.docType,
      title: d.title,
      referenceNumber: d.referenceNumber,
      blobKey: d.blobKey,
      contentType: d.contentType,
      issuedAt: d.issuedAt ? d.issuedAt.toISOString() : null,
      expiresAt: d.expiresAt.toISOString(),
      status:
        d.status === 'PENDING_VERIFICATION'
          ? 'PENDING_VERIFICATION'
          : computeComplianceStatus(d.expiresAt, now),
      verifiedByUserId: d.verifiedByUserId,
      verifiedAt: d.verifiedAt ? d.verifiedAt.toISOString() : null,
      renewalNotes: d.renewalNotes,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      vehicleName: `${d.vehicle.make} ${d.vehicle.model}`,
      plateNumber: d.vehicle.plateNumber,
    }));
  }

  async getComplianceDocumentById(id: string): Promise<ComplianceDocumentRecord | null> {
    const all = await this.listComplianceDocuments();
    return all.find((d) => d.id === id) ?? null;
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
    const vehicle = await this.db.vehicle.findUnique({
      where: { id: input.vehicleId },
      include: { partner: true },
    });
    if (!vehicle) throw new NotFoundError('Vehicle not found.');
    if (!isAdmin && vehicle.partner?.userId !== actorUserId) {
      throw new ForbiddenError('You can only upload compliance documents for your own vehicles.');
    }

    const status: ComplianceStatus = isAdmin
      ? computeComplianceStatus(input.expiresAt)
      : 'PENDING_VERIFICATION';
    const created = await this.db.complianceDocument.create({
      data: {
        vehicleId: input.vehicleId,
        docType: input.docType,
        title: input.title,
        referenceNumber: input.referenceNumber ?? null,
        blobKey: input.blobKey ?? null,
        contentType: input.contentType ?? null,
        issuedAt: input.issuedAt ?? null,
        expiresAt: input.expiresAt,
        status,
        verifiedByUserId: isAdmin ? actorUserId : null,
        verifiedAt: isAdmin ? new Date() : null,
        renewalNotes: input.renewalNotes ?? null,
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId,
        action: 'COMPLIANCE_DOC_CREATED',
        entityType: 'ComplianceDocument',
        entityId: created.id,
      },
    });
    return (await this.getComplianceDocumentById(created.id))!;
  }

  async verifyOrRenewComplianceAdmin(
    adminUserId: string,
    id: string,
    input: { status?: ComplianceStatus; expiresAt?: Date; renewalNotes?: string; verify?: boolean }
  ): Promise<ComplianceDocumentRecord> {
    const existing = await this.db.complianceDocument.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Compliance document not found.');
    const nextExp = input.expiresAt ?? existing.expiresAt;
    const nextStatus = input.status ?? computeComplianceStatus(nextExp);

    await this.db.complianceDocument.update({
      where: { id },
      data: {
        expiresAt: nextExp,
        status: nextStatus,
        ...(input.renewalNotes !== undefined ? { renewalNotes: input.renewalNotes } : {}),
        ...(input.verify ? { verifiedByUserId: adminUserId, verifiedAt: new Date() } : {}),
      },
    });
    await this.db.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: 'COMPLIANCE_DOC_UPDATED',
        entityType: 'ComplianceDocument',
        entityId: id,
      },
    });
    return (await this.getComplianceDocumentById(id))!;
  }

  async scanComplianceExpiriesAdmin(adminUserId: string, alertWindowDays = 30) {
    const [docs, admins] = await Promise.all([
      this.db.complianceDocument.findMany({
        include: { vehicle: { include: { partner: true } } },
      }),
      this.db.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } }),
    ]);

    const now = new Date();
    let alertsGenerated = 0;

    for (const d of docs) {
      const nextStatus =
        d.status === 'PENDING_VERIFICATION'
          ? 'PENDING_VERIFICATION'
          : computeComplianceStatus(d.expiresAt, now, alertWindowDays);
      if (d.status !== 'PENDING_VERIFICATION' && d.status !== nextStatus) {
        await this.db.complianceDocument.update({ where: { id: d.id }, data: { status: nextStatus } });
      }
      if (nextStatus === 'EXPIRED' || nextStatus === 'EXPIRING_SOON') {
        const recipients = new Set<string>(admins.map((a) => a.id));
        if (d.vehicle.partner) recipients.add(d.vehicle.partner.userId);
        for (const uid of recipients) {
          const existingAlerts = await this.db.notification.findMany({
            where: { userId: uid, type: 'COMPLIANCE_EXPIRY_ALERT' },
            select: { metadata: true },
          });
          const dup = existingAlerts.some((n) => {
            const m = n.metadata as { complianceDocId?: string; alertLevel?: string } | null;
            return m?.complianceDocId === d.id && m?.alertLevel === nextStatus;
          });
          if (!dup) {
            await this.db.notification.create({
              data: {
                userId: uid,
                type: 'COMPLIANCE_EXPIRY_ALERT',
                title: `${nextStatus === 'EXPIRED' ? 'Expired' : 'Expiring Soon'} · ${d.vehicle.plateNumber} ${d.docType}`,
                message: `${d.title} expires on ${d.expiresAt.toISOString().slice(0, 10)}. Renew promptly to keep vehicle active.`,
                metadata: { complianceDocId: d.id, vehicleId: d.vehicleId, alertLevel: nextStatus },
              },
            });
            alertsGenerated++;
          }
        }
      }
    }

    await this.db.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: 'COMPLIANCE_SCAN_RUN',
        entityType: 'ComplianceDocument',
        entityId: 'ALL',
        details: { checkedCount: docs.length, alertsGenerated },
      },
    });
    return { checkedCount: docs.length, alertsGenerated };
  }

  // ==================== Module 12: Automated Deposit Ledger ====================
  async listDeposits(userId?: string): Promise<DepositRecordDto[]> {
    const rows = await this.db.depositRecord.findMany({
      where: userId ? { userId } : undefined,
      include: { booking: { select: { bookingCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapDeposit);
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
    const dep = await this.db.depositRecord.findUnique({
      where: { bookingId },
      include: { booking: { select: { bookingCode: true } } },
    });
    if (!dep) throw new NotFoundError('Deposit record not found.');

    if (input.action === 'DEDUCTED' || input.action === 'PARTIALLY_REFUNDED') {
      if (!input.deductionReason || !input.deductionReason.trim()) {
        throw new ValidationError('Deposit deductions require a non-empty deductionReason.');
      }
      if (!input.evidenceInspectionId) {
        throw new ValidationError('Deposit deductions require an evidenceInspectionId.');
      }
      const ins = await this.db.vehicleInspection.findUnique({ where: { id: input.evidenceInspectionId } });
      if (!ins || ins.bookingId !== bookingId) {
        throw new ValidationError('evidenceInspectionId must belong to this booking.');
      }
    }

    const amt = input.amountLkr ?? dep.heldAmountLkr ?? dep.amountLkr;
    let nextHeld = dep.heldAmountLkr;
    let nextDeducted = dep.deductedAmountLkr;
    let nextRefunded = dep.refundedAmountLkr;
    let nextRefundRef = dep.refundRef;

    if (input.action === 'COLLECTED' || input.action === 'HELD') {
      nextHeld = amt;
    } else if (input.action === 'DEDUCTED') {
      nextDeducted += amt;
      nextHeld = Math.max(0, nextHeld - amt);
    } else if (input.action === 'PARTIALLY_REFUNDED') {
      const deductAmt = Math.min(nextHeld, amt);
      const refundAmt = Math.max(0, nextHeld - deductAmt);
      nextDeducted += deductAmt;
      nextRefunded += refundAmt;
      nextHeld = 0;
      nextRefundRef = input.refundRef ?? `DEP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    } else if (input.action === 'RELEASED' || input.action === 'REFUNDED' || input.action === 'RECONCILED') {
      if (input.action === 'REFUNDED') {
        nextRefunded += nextHeld;
        nextRefundRef = input.refundRef ?? `DEP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      }
      nextHeld = 0;
    }

    const prevEvents = (Array.isArray(dep.eventsJson) ? dep.eventsJson : []) as unknown[];
    const updated = await this.db.$transaction(async (tx) => {
      const row = await tx.depositRecord.update({
        where: { id: dep.id },
        data: {
          status: input.action,
          heldAmountLkr: nextHeld,
          deductedAmountLkr: nextDeducted,
          refundedAmountLkr: nextRefunded,
          refundRef: nextRefundRef,
          ...(input.deductionReason ? { deductionReason: input.deductionReason } : {}),
          ...(input.evidenceInspectionId ? { evidenceInspectionId: input.evidenceInspectionId } : {}),
          eventsJson: [
            {
              id: crypto.randomUUID(),
              action: input.action,
              amountLkr: amt,
              note: input.note || input.deductionReason || `Deposit transitioned to ${input.action}`,
              actorUserId: adminUserId,
              createdAt: new Date().toISOString(),
            },
            ...prevEvents,
          ] as unknown as Prisma.InputJsonValue,
        },
        include: { booking: { select: { bookingCode: true } } },
      });
      await tx.notification.create({
        data: {
          userId: dep.userId,
          type: 'DEPOSIT_STATUS_UPDATED',
          title: `Security Deposit · ${dep.booking.bookingCode}`,
          message: `Your security deposit status is now ${input.action}.`,
          metadata: { bookingId, depositStatus: input.action },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: `DEPOSIT_${input.action}`,
          entityType: 'DepositRecord',
          entityId: dep.id,
          details: input as Prisma.InputJsonValue,
        },
      });
      return row;
    });
    return mapDeposit(updated);
  }

  // ==================== Module 13: Traffic Fines ====================
  async listTrafficFines(filters?: { userId?: string; bookingId?: string }): Promise<TrafficFineRecord[]> {
    const rows = await this.db.trafficFine.findMany({
      where: {
        ...(filters?.userId ? { userId: filters.userId } : {}),
        ...(filters?.bookingId ? { bookingId: filters.bookingId } : {}),
      },
      include: {
        booking: { select: { bookingCode: true } },
        vehicle: { select: { make: true, model: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((f) => ({
      id: f.id,
      bookingId: f.bookingId,
      vehicleId: f.vehicleId,
      userId: f.userId,
      fineRef: f.fineRef,
      violation: f.violation,
      occurredAt: f.occurredAt.toISOString(),
      amountLkr: f.amountLkr,
      status: f.status,
      supportingDocKey: f.supportingDocKey,
      supportingDocContentType: f.supportingDocContentType,
      customerDisputeNote: f.customerDisputeNote,
      disputedAt: f.disputedAt ? f.disputedAt.toISOString() : null,
      resolutionNote: f.resolutionNote,
      resolvedAt: f.resolvedAt ? f.resolvedAt.toISOString() : null,
      createdByUserId: f.createdByUserId,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
      bookingCode: f.booking.bookingCode,
      vehicleName: `${f.vehicle.make} ${f.vehicle.model}`,
    }));
  }

  async getTrafficFineById(id: string): Promise<TrafficFineRecord | null> {
    const all = await this.listTrafficFines();
    return all.find((f) => f.id === id) ?? null;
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
    const booking = await this.db.booking.findUnique({ where: { id: input.bookingId } });
    if (!booking) throw new NotFoundError('Booking not found.');

    try {
      const created = await this.db.trafficFine.create({
        data: {
          bookingId: booking.id,
          vehicleId: booking.vehicleId,
          userId: booking.userId,
          fineRef: input.fineRef,
          violation: input.violation,
          occurredAt: input.occurredAt,
          amountLkr: input.amountLkr,
          status: 'CUSTOMER_NOTIFIED',
          supportingDocKey: input.supportingDocKey ?? null,
          supportingDocContentType: input.supportingDocContentType ?? null,
          createdByUserId: adminUserId,
        },
      });
      await this.db.notification.create({
        data: {
          userId: booking.userId,
          type: 'TRAFFIC_FINE_RECORDED',
          title: `Traffic Violation Notice · ${input.fineRef}`,
          message: `Notice recorded for booking ${booking.bookingCode} (${input.violation}, LKR ${input.amountLkr.toLocaleString()}).`,
          metadata: { fineId: created.id, bookingId: booking.id },
        },
      });
      await this.db.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'TRAFFIC_FINE_CREATED',
          entityType: 'TrafficFine',
          entityId: created.id,
        },
      });
      return (await this.getTrafficFineById(created.id))!;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('A traffic fine with this reference already exists.');
      }
      throw error;
    }
  }

  async disputeTrafficFineCustomer(userId: string, fineId: string, disputeNote: string): Promise<TrafficFineRecord> {
    const fine = await this.db.trafficFine.findUnique({ where: { id: fineId } });
    if (!fine) throw new NotFoundError('Traffic fine record not found.');
    if (fine.userId !== userId) throw new ForbiddenError('Cannot dispute fines on other customers.');
    await this.db.trafficFine.update({
      where: { id: fineId },
      data: { status: 'DISPUTED', customerDisputeNote: disputeNote, disputedAt: new Date() },
    });
    await this.db.auditLog.create({
      data: { actorUserId: userId, action: 'TRAFFIC_FINE_DISPUTED', entityType: 'TrafficFine', entityId: fineId },
    });
    return (await this.getTrafficFineById(fineId))!;
  }

  async updateTrafficFineAdmin(
    adminUserId: string,
    fineId: string,
    input: { status: TrafficFineStatus; resolutionNote?: string }
  ): Promise<TrafficFineRecord> {
    await this.db.trafficFine.update({
      where: { id: fineId },
      data: {
        status: input.status,
        ...(input.resolutionNote !== undefined ? { resolutionNote: input.resolutionNote } : {}),
        ...(['PAID', 'RESOLVED'].includes(input.status) ? { resolvedAt: new Date() } : {}),
      },
    });
    await this.db.auditLog.create({
      data: { actorUserId: adminUserId, action: 'TRAFFIC_FINE_UPDATED', entityType: 'TrafficFine', entityId: fineId },
    });
    return (await this.getTrafficFineById(fineId))!;
  }

  // ==================== Module 11: Vehicle Partner Portal ====================
  async getPartnerByUserId(userId: string): Promise<VehiclePartnerRecord | null> {
    const p = await this.db.vehiclePartner.findUnique({
      where: { userId },
      include: { _count: { select: { vehicles: true } } },
    });
    if (!p) return null;
    return {
      id: p.id,
      userId: p.userId,
      businessName: p.businessName,
      contactPhone: p.contactPhone,
      bankAccountSummary: p.bankAccountSummary,
      approvalStatus: p.approvalStatus,
      commissionPercent: p.commissionPercent,
      approvedByUserId: p.approvedByUserId,
      approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      vehicleCount: p._count.vehicles,
    };
  }

  async listPartnersAdmin(): Promise<VehiclePartnerRecord[]> {
    const rows = await this.db.vehiclePartner.findMany({
      include: {
        user: { select: { fullName: true, email: true } },
        _count: { select: { vehicles: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      userId: p.userId,
      businessName: p.businessName,
      contactPhone: p.contactPhone,
      bankAccountSummary: p.bankAccountSummary,
      approvalStatus: p.approvalStatus,
      commissionPercent: p.commissionPercent,
      approvedByUserId: p.approvedByUserId,
      approvedAt: p.approvedAt ? p.approvedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      ownerName: p.user.fullName,
      ownerEmail: p.user.email,
      vehicleCount: p._count.vehicles,
    }));
  }

  async applyAsPartner(
    userId: string,
    input: { businessName: string; contactPhone: string; bankAccountSummary?: string }
  ): Promise<VehiclePartnerRecord> {
    const existing = await this.getPartnerByUserId(userId);
    if (existing) return existing;
    const created = await this.db.vehiclePartner.create({
      data: {
        userId,
        businessName: input.businessName,
        contactPhone: input.contactPhone,
        bankAccountSummary: input.bankAccountSummary ?? null,
      },
    });
    await this.db.auditLog.create({
      data: { actorUserId: userId, action: 'PARTNER_APPLIED', entityType: 'VehiclePartner', entityId: created.id },
    });
    return (await this.getPartnerByUserId(userId))!;
  }

  async updatePartnerApprovalAdmin(
    adminUserId: string,
    partnerId: string,
    input: { approvalStatus: PartnerApprovalStatus; commissionPercent?: number }
  ): Promise<VehiclePartnerRecord> {
    const updated = await this.db.$transaction(async (tx) => {
      const p = await tx.vehiclePartner.update({
        where: { id: partnerId },
        data: {
          approvalStatus: input.approvalStatus,
          ...(input.commissionPercent !== undefined ? { commissionPercent: input.commissionPercent } : {}),
          ...(input.approvalStatus === 'APPROVED'
            ? { approvedByUserId: adminUserId, approvedAt: new Date() }
            : {}),
        },
      });
      if (input.approvalStatus === 'APPROVED') {
        await tx.user.updateMany({ where: { id: p.userId, role: 'CUSTOMER' }, data: { role: 'PARTNER' } });
      }
      await tx.notification.create({
        data: {
          userId: p.userId,
          type: 'PARTNER_APPROVAL_UPDATED',
          title: `Partner Application · ${input.approvalStatus}`,
          message: `Your DRIVORA Vehicle Owner Partner status is now ${input.approvalStatus}.`,
          metadata: { partnerId: p.id, approvalStatus: input.approvalStatus },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: 'PARTNER_APPROVAL_UPDATED',
          entityType: 'VehiclePartner',
          entityId: partnerId,
          details: input as Prisma.InputJsonValue,
        },
      });
      return p;
    });
    return (await this.getPartnerByUserId(updated.userId))!;
  }

  async listPartnerVehicles(partnerId: string): Promise<VehicleRecord[]> {
    return this.listVehicles({ partnerId, includeInactive: true });
  }

  async listPartnerBookings(partnerId: string): Promise<BookingRecord[]> {
    const rows = await this.db.booking.findMany({
      where: { vehicle: { partnerId } },
      include: bookingInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapBooking);
  }

  async listPartnerPayouts(partnerId?: string): Promise<PartnerPayoutRecord[]> {
    const rows = await this.db.partnerPayout.findMany({
      where: partnerId ? { partnerId } : undefined,
      include: { booking: { select: { bookingCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((pp) => ({
      id: pp.id,
      partnerId: pp.partnerId,
      bookingId: pp.bookingId,
      grossAmountLkr: pp.grossAmountLkr,
      commissionLkr: pp.commissionLkr,
      netPayoutLkr: pp.netPayoutLkr,
      status: pp.status,
      payoutRef: pp.payoutRef,
      notes: pp.notes,
      paidAt: pp.paidAt ? pp.paidAt.toISOString() : null,
      createdAt: pp.createdAt.toISOString(),
      bookingCode: pp.booking.bookingCode,
    }));
  }

  // ==================== Modules 9 & 17: Business Config & BI Analytics ====================
  async getBusinessConfig<T>(key: string, fallback: T): Promise<T> {
    const row = await this.db.businessConfig.findUnique({ where: { key } });
    return row ? (row.valueJson as T) : fallback;
  }

  async setBusinessConfig(adminUserId: string, key: string, value: unknown): Promise<unknown> {
    const row = await this.db.businessConfig.upsert({
      where: { key },
      update: { valueJson: value as Prisma.InputJsonValue, updatedByUserId: adminUserId },
      create: { key, valueJson: value as Prisma.InputJsonValue, updatedByUserId: adminUserId },
    });
    await this.db.auditLog.create({
      data: { actorUserId: adminUserId, action: 'BUSINESS_CONFIG_UPDATED', entityType: 'BusinessConfig', entityId: key },
    });
    return row.valueJson;
  }

  async getBusinessIntelligenceAnalytics(filters?: {
    from?: Date;
    to?: Date;
    vehicleId?: string;
    locationId?: string;
    status?: BookingStatus;
  }) {
    const [bookings, deposits, maintenance, vehicles, locations] = await Promise.all([
      this.listAllBookings(),
      this.listDeposits(),
      this.listMaintenance(),
      this.listVehicles({ includeInactive: true }),
      this.listLocations(),
    ]);
    return computeBiAnalyticsFromRecords({
      bookings,
      deposits,
      maintenance,
      vehicles,
      locations,
      filters,
    });
  }

  // ==================== Notifications & Dashboard ====================
  private async syncDueBookingReminders(userId: string): Promise<void> {
    const now = new Date();
    const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000);

    const [candidateBookings, existingReminders] = await Promise.all([
      this.db.booking.findMany({
        where: { userId, status: { in: ['CONFIRMED', 'ACTIVE'] } },
        include: {
          vehicle: { select: { make: true, model: true } },
          pickupLocation: { select: { name: true } },
          dropoffLocation: { select: { name: true } },
        },
      }),
      this.db.notification.findMany({
        where: { userId, type: { in: ['PICKUP_REMINDER', 'RETURN_REMINDER'] } },
        select: { type: true, metadata: true, title: true },
      }),
    ]);

    const hasReminder = (type: string, bookingId: string, bookingCode: string) =>
      existingReminders.some((n) => {
        if (n.type !== type) return false;
        const meta = n.metadata as { bookingId?: string } | null;
        return meta?.bookingId === bookingId || n.title.includes(bookingCode);
      });

    const toCreate: Array<{
      userId: string;
      type: string;
      title: string;
      message: string;
      metadata: Prisma.InputJsonValue;
    }> = [];

    for (const bk of candidateBookings) {
      if (
        bk.status === 'CONFIRMED' &&
        bk.pickupAt >= twoHoursAgo &&
        bk.pickupAt <= in24Hours &&
        !hasReminder('PICKUP_REMINDER', bk.id, bk.bookingCode)
      ) {
        toCreate.push({
          userId,
          type: 'PICKUP_REMINDER',
          title: `Pickup Reminder · ${bk.bookingCode}`,
          message: `Your ${bk.vehicle.make} ${bk.vehicle.model} pickup at ${bk.pickupLocation.name} is scheduled within 24 hours.`,
          metadata: { bookingId: bk.id, bookingCode: bk.bookingCode },
        });
      }
      if (
        bk.status === 'ACTIVE' &&
        bk.dropoffAt <= in24Hours &&
        !hasReminder('RETURN_REMINDER', bk.id, bk.bookingCode)
      ) {
        const overdue = bk.dropoffAt < now;
        toCreate.push({
          userId,
          type: 'RETURN_REMINDER',
          title: overdue ? `Return Overdue Alert · ${bk.bookingCode}` : `Return Reminder · ${bk.bookingCode}`,
          message: overdue
            ? `Your rental return of ${bk.vehicle.make} ${bk.vehicle.model} at ${bk.dropoffLocation.name} is past drop-off time.`
            : `Your rental return of ${bk.vehicle.make} ${bk.vehicle.model} to ${bk.dropoffLocation.name} is due within 24 hours.`,
          metadata: { bookingId: bk.id, bookingCode: bk.bookingCode, overdue },
        });
      }
    }
    if (toCreate.length > 0) {
      await this.db.notification.createMany({ data: toCreate });
    }
  }

  async listNotifications(userId: string): Promise<NotificationRecord[]> {
    await this.syncDueBookingReminders(userId);
    const rows = await this.db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    return rows.map((n) => ({
      id: n.id,
      userId: n.userId,
      type: n.type,
      title: n.title,
      message: n.message,
      isRead: n.isRead,
      metadata: (n.metadata as Record<string, unknown> | null) ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<void> {
    await this.db.notification.updateMany({ where: { id: notificationId, userId }, data: { isRead: true } });
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.db.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  }

  async getAdminDashboardStats() {
    const [bookings, vehicles, openMaint, auditLogs] = await Promise.all([
      this.db.booking.findMany({ include: bookingInclude, orderBy: { createdAt: 'desc' } }),
      this.db.vehicle.findMany({ where: { status: { not: 'RETIRED' } } }),
      this.db.maintenanceRecord.count({ where: { status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
      this.db.auditLog.findMany({
        include: { actor: { select: { fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    const activeBookings = bookings.filter((b) => ACTIVE_BOOKING_STATUSES.includes(b.status));
    const confirmedBookings = bookings.filter((b) =>
      ['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(b.status)
    );
    const totalRevenueLkr = bookings
      .filter((b) => b.status !== 'CANCELLED')
      .reduce((acc, b) => acc + b.totalAmountLkr, 0);
    const confirmedRevenueLkr = confirmedBookings.reduce((acc, b) => acc + b.totalAmountLkr, 0);
    const fleetTotal = vehicles.length;
    const fleetAvailable = vehicles.filter((v) => v.status === 'AVAILABLE').length;
    const fleetMaintenance = vehicles.filter((v) => v.status === 'MAINTENANCE').length;
    const activeVehicleIds = new Set(activeBookings.map((b) => b.vehicleId));
    const utilizationPercent =
      fleetTotal > 0 ? Math.min(100, Math.round((activeVehicleIds.size / fleetTotal) * 100)) : 0;

    return {
      totalRevenueLkr,
      confirmedRevenueLkr,
      activeBookingsCount: activeBookings.length,
      totalBookingsCount: bookings.length,
      fleetTotal,
      fleetAvailable,
      fleetMaintenance,
      utilizationPercent,
      openMaintenanceCount: openMaint,
      recentBookings: bookings.slice(0, 10).map(mapBooking),
      recentAuditLogs: auditLogs.map((a) => ({
        id: a.id,
        actorUserId: a.actorUserId,
        actorName: a.actor?.fullName ?? 'System',
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        details: a.details,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }
}
