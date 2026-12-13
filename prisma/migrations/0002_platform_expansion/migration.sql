-- DRIVORA Platform Expansion & Business Intelligence PostgreSQL Migration

-- Extend existing enums
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PARTNER';
ALTER TYPE "KycStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "KycStatus" ADD VALUE IF NOT EXISTS 'REQUIRES_ADDITIONAL_DOCUMENTS';

-- New Enums
CREATE TYPE "InspectionType" AS ENUM ('PICKUP', 'RETURN');
CREATE TYPE "HandoverPhase" AS ENUM ('PICKUP', 'RETURN');
CREATE TYPE "IncidentCategory" AS ENUM ('ACCIDENT', 'BREAKDOWN', 'FLAT_TYRE', 'MECHANICAL', 'DAMAGE', 'LOST_KEYS', 'THEFT', 'OTHER');
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
CREATE TYPE "AssistanceStatus" AS ENUM ('REQUESTED', 'DISPATCH_PENDING', 'ASSISTED', 'RESOLVED', 'CANCELLED');
CREATE TYPE "DeliveryLocationType" AS ENUM ('HUB', 'AIRPORT_BIA', 'HOTEL', 'TOURIST_SPOT', 'CUSTOM_ADDRESS');
CREATE TYPE "DeliveryStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'PREPARING', 'DISPATCHED', 'ARRIVED', 'DELIVERED', 'COLLECTED', 'CANCELLED');
CREATE TYPE "LoyaltyTier" AS ENUM ('MEMBER', 'PLUS', 'PREMIUM', 'ELITE');
CREATE TYPE "ComplianceDocType" AS ENUM ('INSURANCE', 'REVENUE_LICENCE', 'EMISSION_CERT', 'REGISTRATION', 'PARTNER_AGREEMENT', 'OTHER');
CREATE TYPE "ComplianceStatus" AS ENUM ('VALID', 'EXPIRING_SOON', 'EXPIRED', 'PENDING_VERIFICATION');
CREATE TYPE "DepositStatus" AS ENUM ('REQUIRED', 'COLLECTED', 'HELD', 'RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'DEDUCTED', 'DISPUTED', 'RECONCILED');
CREATE TYPE "TrafficFineStatus" AS ENUM ('RECORDED', 'UNDER_REVIEW', 'CUSTOMER_NOTIFIED', 'PAYMENT_PENDING', 'PAID', 'DISPUTED', 'RESOLVED');
CREATE TYPE "PartnerApprovalStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'SUSPENDED', 'REJECTED');
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING_PROVIDER_CONFIG', 'SCHEDULED', 'PAID', 'ON_HOLD');

-- Alter Customer Profiles
ALTER TABLE "customer_profiles"
    ADD COLUMN IF NOT EXISTS "nationality_type" TEXT NOT NULL DEFAULT 'SRI_LANKAN',
    ADD COLUMN IF NOT EXISTS "nic_doc_key" TEXT,
    ADD COLUMN IF NOT EXISTS "nic_doc_content_type" TEXT,
    ADD COLUMN IF NOT EXISTS "passport_doc_key" TEXT,
    ADD COLUMN IF NOT EXISTS "passport_doc_content_type" TEXT,
    ADD COLUMN IF NOT EXISTS "kyc_staff_notes" TEXT,
    ADD COLUMN IF NOT EXISTS "kyc_reviewed_at" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "additional_drivers_json" JSONB;

-- Vehicle Partners
CREATE TABLE "vehicle_partners" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "business_name" TEXT NOT NULL,
    "contact_phone" TEXT NOT NULL,
    "bank_account_summary" TEXT,
    "approval_status" "PartnerApprovalStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "commission_percent" INTEGER NOT NULL DEFAULT 15,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "vehicle_partners_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_partners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vehicle_partners_user_id_key" ON "vehicle_partners"("user_id");
CREATE INDEX "vehicle_partners_approval_status_idx" ON "vehicle_partners"("approval_status");

-- Alter Vehicles
ALTER TABLE "vehicles"
    ADD COLUMN IF NOT EXISTS "partner_id" UUID,
    ADD COLUMN IF NOT EXISTS "is_admin_blocked" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "block_reason" TEXT;
ALTER TABLE "vehicles"
    ADD CONSTRAINT "vehicles_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "vehicle_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "vehicles_partner_id_idx" ON "vehicles"("partner_id");

-- Compliance Documents
CREATE TABLE "compliance_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL,
    "doc_type" "ComplianceDocType" NOT NULL,
    "title" TEXT NOT NULL,
    "reference_number" TEXT,
    "blob_key" TEXT,
    "content_type" TEXT,
    "issued_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "status" "ComplianceStatus" NOT NULL DEFAULT 'VALID',
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ,
    "renewal_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "compliance_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "compliance_documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "compliance_documents_vehicle_id_status_idx" ON "compliance_documents"("vehicle_id", "status");
CREATE INDEX "compliance_documents_expires_at_idx" ON "compliance_documents"("expires_at");

-- Alter Bookings
ALTER TABLE "bookings"
    ADD COLUMN IF NOT EXISTS "promo_code" TEXT,
    ADD COLUMN IF NOT EXISTS "loyalty_points_redeemed" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "loyalty_discount_lkr" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "delivery_fee_lkr" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "insurance_option_code" TEXT,
    ADD COLUMN IF NOT EXISTS "insurance_amount_lkr" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "handover_completed_at" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "returned_at" TIMESTAMPTZ;

-- Alter Reviews
ALTER TABLE "reviews"
    ADD COLUMN IF NOT EXISTS "rating_condition" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS "rating_cleanliness" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS "rating_pickup" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS "rating_return" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS "rating_communication" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS "moderation_status" TEXT NOT NULL DEFAULT 'APPROVED',
    ADD COLUMN IF NOT EXISTS "admin_response" TEXT,
    ADD COLUMN IF NOT EXISTS "moderated_by_user_id" UUID,
    ADD COLUMN IF NOT EXISTS "moderated_at" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "photo_blob_keys" TEXT[] DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "reviews_moderation_status_idx" ON "reviews"("moderation_status");

-- Alter Maintenance Records
ALTER TABLE "maintenance_records"
    ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'GENERAL',
    ADD COLUMN IF NOT EXISTS "technician_name" TEXT,
    ADD COLUMN IF NOT EXISTS "next_service_km" INTEGER,
    ADD COLUMN IF NOT EXISTS "next_service_due_at" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "downtime_hours" INTEGER NOT NULL DEFAULT 0;

-- Alter Pricing Rules
ALTER TABLE "pricing_rules"
    ADD COLUMN IF NOT EXISTS "rule_type" TEXT NOT NULL DEFAULT 'LONG_TERM',
    ADD COLUMN IF NOT EXISTS "location_id" UUID,
    ADD COLUMN IF NOT EXISTS "promo_code" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonal_percent" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "holiday_date" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "pricing_rules"
    ADD CONSTRAINT "pricing_rules_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "pricing_rules_promo_code_idx" ON "pricing_rules"("promo_code");

-- Vehicle Inspections
CREATE TABLE "vehicle_inspections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "inspection_type" "InspectionType" NOT NULL,
    "inspector_user_id" UUID NOT NULL,
    "customer_id" UUID,
    "odometer_km" INTEGER NOT NULL,
    "fuel_level_percent" INTEGER NOT NULL,
    "condition_checklist" JSONB NOT NULL,
    "damage_records" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "notes" TEXT,
    "photos" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "customer_acknowledged_at" TIMESTAMPTZ,
    "customer_acknowledgement_note" TEXT,
    "legal_notice" TEXT NOT NULL DEFAULT 'Acknowledgment records condition visibility only and is not a legally binding electronic signature.',
    "staff_acknowledged_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "vehicle_inspections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_inspections_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "vehicle_inspections_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "vehicle_inspections_booking_id_inspection_type_key" ON "vehicle_inspections"("booking_id", "inspection_type");
CREATE INDEX "vehicle_inspections_vehicle_id_idx" ON "vehicle_inspections"("vehicle_id");

-- Handover Records
CREATE TABLE "handover_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "phase" "HandoverPhase" NOT NULL,
    "current_step" INTEGER NOT NULL DEFAULT 1,
    "steps_completed" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "staff_user_id" UUID,
    "kyc_verified_snapshot" BOOLEAN NOT NULL DEFAULT false,
    "payment_verified_snapshot" BOOLEAN NOT NULL DEFAULT false,
    "pickup_inspection_id" UUID,
    "return_inspection_id" UUID,
    "deposit_reconciled" BOOLEAN NOT NULL DEFAULT false,
    "customer_acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "staff_acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "handover_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "handover_records_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "handover_records_booking_id_phase_key" ON "handover_records"("booking_id", "phase");

-- Incident Reports
CREATE TABLE "incident_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "category" "IncidentCategory" NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
    "location_text" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "photo_blob_keys" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "assigned_staff_user_id" UUID,
    "resolution_notes" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "incident_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "incident_reports_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "incident_reports_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "incident_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "incident_reports_booking_id_idx" ON "incident_reports"("booking_id");
CREATE INDEX "incident_reports_status_idx" ON "incident_reports"("status");

-- Roadside Assistance Requests
CREATE TABLE "roadside_assistance_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "issue_type" TEXT NOT NULL,
    "status" "AssistanceStatus" NOT NULL DEFAULT 'REQUESTED',
    "shared_location_text" TEXT,
    "shared_lat" DOUBLE PRECISION,
    "shared_lng" DOUBLE PRECISION,
    "location_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "contact_phone" TEXT,
    "notes" TEXT,
    "staff_notes" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "roadside_assistance_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "roadside_assistance_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "roadside_assistance_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "roadside_assistance_requests_booking_id_idx" ON "roadside_assistance_requests"("booking_id");
CREATE INDEX "roadside_assistance_requests_status_idx" ON "roadside_assistance_requests"("status");

-- Delivery Schedules
CREATE TABLE "delivery_schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "location_type" "DeliveryLocationType" NOT NULL,
    "delivery_status" "DeliveryStatus" NOT NULL DEFAULT 'REQUESTED',
    "address_line" TEXT,
    "hotel_name" TEXT,
    "flight_number" TEXT,
    "arrival_at" TIMESTAMPTZ,
    "instructions" TEXT,
    "meet_and_greet" BOOLEAN NOT NULL DEFAULT false,
    "delivery_fee_lkr" INTEGER NOT NULL DEFAULT 0,
    "assigned_staff_user_id" UUID,
    "assigned_staff_name" TEXT,
    "scheduled_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "delivery_schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "delivery_schedules_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "delivery_schedules_booking_id_key" ON "delivery_schedules"("booking_id");
CREATE INDEX "delivery_schedules_assigned_staff_user_id_scheduled_at_idx" ON "delivery_schedules"("assigned_staff_user_id", "scheduled_at");

-- Loyalty Accounts & Transactions
CREATE TABLE "loyalty_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "points_balance" INTEGER NOT NULL DEFAULT 0,
    "lifetime_points" INTEGER NOT NULL DEFAULT 0,
    "tier" "LoyaltyTier" NOT NULL DEFAULT 'MEMBER',
    "referral_code" TEXT NOT NULL,
    "referred_by_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "loyalty_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "loyalty_accounts_user_id_key" ON "loyalty_accounts"("user_id");
CREATE UNIQUE INDEX "loyalty_accounts_referral_code_key" ON "loyalty_accounts"("referral_code");

CREATE TABLE "loyalty_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "delta_points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "reference_key" TEXT NOT NULL,
    "booking_id" UUID,
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "loyalty_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "loyalty_transactions_reference_key_key" ON "loyalty_transactions"("reference_key");
CREATE INDEX "loyalty_transactions_user_id_created_at_idx" ON "loyalty_transactions"("user_id", "created_at");

-- Saved Itineraries
CREATE TABLE "saved_itineraries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "origin_city" TEXT NOT NULL,
    "destination_city" TEXT NOT NULL,
    "stops_json" JSONB NOT NULL,
    "recommended_vehicle_id" UUID,
    "estimated_days" INTEGER NOT NULL DEFAULT 3,
    "estimated_budget_lkr" INTEGER NOT NULL DEFAULT 0,
    "ai_notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "saved_itineraries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "saved_itineraries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "saved_itineraries_user_id_idx" ON "saved_itineraries"("user_id");

-- Deposit Records
CREATE TABLE "deposit_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "amount_lkr" INTEGER NOT NULL,
    "status" "DepositStatus" NOT NULL DEFAULT 'REQUIRED',
    "held_amount_lkr" INTEGER NOT NULL DEFAULT 0,
    "deducted_amount_lkr" INTEGER NOT NULL DEFAULT 0,
    "refunded_amount_lkr" INTEGER NOT NULL DEFAULT 0,
    "payment_ref" TEXT,
    "refund_ref" TEXT,
    "deduction_reason" TEXT,
    "evidence_inspection_id" UUID,
    "events_json" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "deposit_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "deposit_records_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "deposit_records_booking_id_key" ON "deposit_records"("booking_id");
CREATE INDEX "deposit_records_user_id_status_idx" ON "deposit_records"("user_id", "status");

-- Traffic Fines
CREATE TABLE "traffic_fines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "fine_ref" TEXT NOT NULL,
    "violation" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "amount_lkr" INTEGER NOT NULL,
    "status" "TrafficFineStatus" NOT NULL DEFAULT 'RECORDED',
    "supporting_doc_key" TEXT,
    "supporting_doc_content_type" TEXT,
    "customer_dispute_note" TEXT,
    "disputed_at" TIMESTAMPTZ,
    "resolution_note" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "traffic_fines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "traffic_fines_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "traffic_fines_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "traffic_fines_fine_ref_key" ON "traffic_fines"("fine_ref");
CREATE INDEX "traffic_fines_user_id_status_idx" ON "traffic_fines"("user_id", "status");
CREATE INDEX "traffic_fines_booking_id_idx" ON "traffic_fines"("booking_id");

-- Partner Payouts
CREATE TABLE "partner_payouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "partner_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "gross_amount_lkr" INTEGER NOT NULL,
    "commission_lkr" INTEGER NOT NULL,
    "net_payout_lkr" INTEGER NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING_PROVIDER_CONFIG',
    "payout_ref" TEXT,
    "notes" TEXT,
    "paid_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_payouts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "partner_payouts_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "vehicle_partners"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "partner_payouts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "partner_payouts_partner_id_status_idx" ON "partner_payouts"("partner_id", "status");

-- Business Configs
CREATE TABLE "business_configs" (
    "key" TEXT NOT NULL,
    "value_json" JSONB NOT NULL,
    "updated_by_user_id" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "business_configs_pkey" PRIMARY KEY ("key")
);
