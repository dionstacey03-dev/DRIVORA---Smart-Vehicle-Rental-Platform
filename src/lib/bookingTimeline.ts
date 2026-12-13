import type { BookingRecord } from '../server/types.ts';
import { formatLkr } from './format.ts';

export type TimelineStageKey =
  | 'booking_requested'
  | 'booking_confirmed'
  | 'payment_completed'
  | 'vehicle_ready_for_pickup'
  | 'rental_active'
  | 'vehicle_returned'
  | 'rental_completed'
  | 'booking_cancelled';

export interface BookingTimelineStage {
  key: TimelineStageKey;
  label: string;
  detail: string;
  timestamp: string | null;
  state: 'completed' | 'current' | 'cancelled';
}

/**
 * Builds a booking progress timeline strictly containing stages supported by
 * actual booking status, payment records, vehicle status, and refund records.
 */
export function buildBookingTimeline(booking: BookingRecord): BookingTimelineStage[] {
  const stages: BookingTimelineStage[] = [];
  const succeededPayment = booking.payments?.find((p) => p.status === 'SUCCEEDED');
  const refundedPayment = booking.payments?.find((p) => p.status === 'REFUNDED');
  const paidRecord = succeededPayment ?? refundedPayment ?? null;
  const processedRefund = booking.refunds?.[0] ?? null;

  // 1. Booking requested (always backed by createdAt)
  stages.push({
    key: 'booking_requested',
    label: 'Booking requested',
    detail: `Reservation ${booking.bookingCode} created`,
    timestamp: booking.createdAt,
    state: booking.status === 'PENDING_PAYMENT' ? 'current' : 'completed',
  });

  if (booking.status === 'CANCELLED') {
    if (paidRecord) {
      stages.push({
        key: 'payment_completed',
        label: 'Payment completed',
        detail: `${formatLkr(paidRecord.amountLkr)} settled via ${paidRecord.method}${
          paidRecord.transactionRef ? ` (${paidRecord.transactionRef})` : ''
        }`,
        timestamp: paidRecord.paidAt,
        state: 'completed',
      });
    }

    const refundDetail = processedRefund
      ? ` · Refund ${processedRefund.status.toLowerCase()} (${formatLkr(processedRefund.amountLkr)}${
          processedRefund.refundRef ? `, ${processedRefund.refundRef}` : ''
        })`
      : '';

    stages.push({
      key: 'booking_cancelled',
      label: 'Booking cancelled',
      detail: `${booking.cancellationReason || 'Reservation cancelled'}${refundDetail}`,
      timestamp: booking.cancelledAt ?? booking.updatedAt,
      state: 'cancelled',
    });

    return stages;
  }

  // 2. Booking confirmed (only when backend status is CONFIRMED, ACTIVE, or COMPLETED)
  if (booking.status === 'CONFIRMED' || booking.status === 'ACTIVE' || booking.status === 'COMPLETED') {
    stages.push({
      key: 'booking_confirmed',
      label: 'Booking confirmed',
      detail: `Allocation locked for ${booking.vehicle ? `${booking.vehicle.make} ${booking.vehicle.model}` : 'assigned vehicle'}`,
      timestamp: paidRecord?.paidAt ?? booking.updatedAt,
      state: booking.status === 'CONFIRMED' && !paidRecord ? 'current' : 'completed',
    });
  }

  // 3. Payment completed (strictly backed by a SUCCEEDED payment record)
  if (succeededPayment) {
    stages.push({
      key: 'payment_completed',
      label: 'Payment completed',
      detail: `${formatLkr(succeededPayment.amountLkr)} verified via ${succeededPayment.method}${
        succeededPayment.transactionRef ? ` · Ref ${succeededPayment.transactionRef}` : ''
      }`,
      timestamp: succeededPayment.paidAt,
      state:
        booking.status === 'CONFIRMED' && booking.vehicle?.status !== 'AVAILABLE'
          ? 'current'
          : 'completed',
    });
  }

  // 4. Vehicle ready for pickup (supported when confirmed & vehicle available, or already handed over)
  const readyForPickup =
    (booking.status === 'CONFIRMED' && (!booking.vehicle || booking.vehicle.status === 'AVAILABLE')) ||
    booking.status === 'ACTIVE' ||
    booking.status === 'COMPLETED';

  if (readyForPickup) {
    stages.push({
      key: 'vehicle_ready_for_pickup',
      label: 'Vehicle ready for pickup',
      detail: `${booking.pickupLocation?.name ?? 'Assigned hub'} · Scheduled handover`,
      timestamp: booking.pickupAt,
      state: booking.status === 'CONFIRMED' ? 'current' : 'completed',
    });
  }

  // 5. Rental active (supported when status is ACTIVE or COMPLETED)
  if (booking.status === 'ACTIVE' || booking.status === 'COMPLETED') {
    stages.push({
      key: 'rental_active',
      label: 'Rental active',
      detail:
        booking.driverOption === 'WITH_CHAUFFEUR'
          ? 'Vehicle on trip with assigned chauffeur'
          : 'Vehicle handed over for self-drive trip',
      timestamp: booking.pickupAt,
      state: booking.status === 'ACTIVE' ? 'current' : 'completed',
    });
  }

  // 6 & 7. Vehicle returned & Rental completed (supported strictly when status === COMPLETED)
  if (booking.status === 'COMPLETED') {
    stages.push({
      key: 'vehicle_returned',
      label: 'Vehicle returned',
      detail: `Returned at ${booking.dropoffLocation?.name ?? 'drop-off hub'}`,
      timestamp: booking.updatedAt,
      state: 'completed',
    });
    stages.push({
      key: 'rental_completed',
      label: 'Rental completed',
      detail: 'Trip closed and handover settled',
      timestamp: booking.updatedAt,
      state: 'completed',
    });
  }

  return stages;
}
