ALTER TABLE "bookings"
ADD COLUMN "payment_expires_at" TIMESTAMPTZ;

-- Existing unpaid holds receive the same bounded payment window.
UPDATE "bookings"
SET "payment_expires_at" = "created_at" + INTERVAL '15 minutes'
WHERE "status" = 'PENDING_PAYMENT';

CREATE INDEX "bookings_status_payment_expires_at_idx"
ON "bookings"("status", "payment_expires_at");
