import { CheckCircle2, Download, FileText, LayoutDashboard, Printer } from 'lucide-react';
import type { AuthUser, BookingRecord, CustomerProfileRecord } from '../server/types.ts';
import { formatDateTime, formatLkr, statusColorClass, statusLabel } from '../lib/format.ts';
import { formatRentalDuration } from '../lib/rentalPolicies.ts';
import { downloadRentalAgreementPdf } from '../lib/rentalAgreementPdf.ts';
import { BookingTimeline } from './BookingTimeline.tsx';

interface BookingConfirmationProps {
  booking: BookingRecord;
  customer?: AuthUser | null;
  customerProfile?: CustomerProfileRecord | null;
  onViewDetails?: () => void;
  onOpenAgreement: () => void;
  onReturnToDashboard: () => void;
}

export function BookingConfirmation({
  booking,
  customer,
  customerProfile,
  onViewDetails,
  onOpenAgreement,
  onReturnToDashboard,
}: BookingConfirmationProps) {
  const duration = formatRentalDuration(booking.pickupAt, booking.dropoffAt);
  const payment = booking.payments?.[0];
  const resolvedCustomer = booking.user ?? (customer
    ? {
        id: customer.id,
        fullName: customer.fullName,
        email: customer.email,
        phone: customer.phone,
      }
    : undefined);

  return (
    <div className="print-only-sheet space-y-5">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="h-6 w-6 shrink-0 text-[#0F5E4D] dark:text-[#34C69F] mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
            Backend Verified Reservation
          </p>
          <h3 className="font-display text-xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            Booking Confirmation
          </h3>
          <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
            Your reservation lock and payment record have been saved in the ledger.
          </p>
        </div>
      </div>

      {/* Key Reference & Statuses */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E5E5E0] bg-[#F8F8F6] p-4 text-xs sm:grid-cols-3 dark:border-[#262C33] dark:bg-[#1B2025]">
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Booking Reference</p>
          <p className="mt-1 font-mono text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            {booking.bookingCode}
          </p>
        </div>
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Booking Status</p>
          <p className={`mt-1 font-semibold ${statusColorClass(booking.status)}`}>
            {statusLabel(booking.status)}
          </p>
        </div>
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Payment Status</p>
          <p className={`mt-1 font-semibold ${statusColorClass(payment?.status ?? 'PENDING')}`}>
            {payment
              ? `${payment.status === 'SUCCEEDED' ? 'Paid' : statusLabel(payment.status)} (${payment.method})`
              : 'Pending'}
          </p>
          {payment?.transactionRef && (
            <p className="mt-0.5 font-mono text-[11px] text-[#525860] dark:text-[#A3AAB2]">
              {payment.transactionRef}
            </p>
          )}
        </div>
      </div>

      {/* Vehicle & Customer Info */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E5E5E0] bg-white p-4 text-xs sm:grid-cols-2 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="space-y-1">
          <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Vehicle Information</p>
          <p className="text-sm font-medium text-[#111315] dark:text-[#F3F4F2]">
            {booking.vehicle
              ? `${booking.vehicle.year} ${booking.vehicle.make} ${booking.vehicle.model}`
              : booking.vehicleId}
          </p>
          {booking.vehicle && (
            <p className="text-[#525860] dark:text-[#A3AAB2]">
              {booking.vehicle.plateNumber} · {booking.vehicle.transmission} · {booking.vehicle.fuelType} · {booking.vehicle.seats} Seats
            </p>
          )}
        </div>

        <div className="space-y-1">
          <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Customer Information</p>
          <p className="text-sm font-medium text-[#111315] dark:text-[#F3F4F2]">
            {resolvedCustomer?.fullName || 'Account Holder'}
          </p>
          <p className="text-[#525860] dark:text-[#A3AAB2] break-all">
            {resolvedCustomer?.email || 'Verified account'}
            {resolvedCustomer?.phone ? ` · ${resolvedCustomer.phone}` : ''}
          </p>
        </div>
      </div>

      {/* Pickup, Return & Duration */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#E5E5E0] bg-white p-4 text-xs sm:grid-cols-3 dark:border-[#262C33] dark:bg-[#15191C]">
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Pickup Hub</p>
          <p className="mt-1 font-semibold text-[#111315] dark:text-[#F3F4F2]">
            {booking.pickupLocation?.name ?? booking.pickupLocationId}
          </p>
          <p className="mt-0.5 font-mono text-[#525860] dark:text-[#A3AAB2] tabular-nums">
            {formatDateTime(booking.pickupAt)}
          </p>
        </div>
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Return Hub</p>
          <p className="mt-1 font-semibold text-[#111315] dark:text-[#F3F4F2]">
            {booking.dropoffLocation?.name ?? booking.dropoffLocationId}
          </p>
          <p className="mt-0.5 font-mono text-[#525860] dark:text-[#A3AAB2] tabular-nums">
            {formatDateTime(booking.dropoffAt)}
          </p>
        </div>
        <div>
          <p className="text-[#525860] dark:text-[#A3AAB2]">Rental Duration</p>
          <p className="mt-1 font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
            {duration.label}
          </p>
          <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">
            {booking.driverOption === 'WITH_CHAUFFEUR' ? 'With Licensed Chauffeur' : 'Self-Drive'}
          </p>
        </div>
      </div>

      {/* Price Breakdown */}
      <div className="rounded-xl border border-[#E5E5E0] bg-[#F8F8F6] p-4 space-y-1.5 text-xs dark:border-[#262C33] dark:bg-[#1B2025]">
        <p className="font-semibold text-[#111315] dark:text-[#F3F4F2] mb-2">Price Breakdown</p>
        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
          <span>Base Rental &amp; Driver Service</span>
          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
            {formatLkr(booking.baseAmountLkr)}
          </span>
        </div>
        {booking.extras?.map((extra) => (
          <div key={extra.id} className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
            <span>{extra.name} (×{extra.quantity})</span>
            <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
              {formatLkr(extra.totalPriceLkr)}
            </span>
          </div>
        ))}
        {booking.discountAmountLkr > 0 && (
          <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
            <span>Multi-Day Discount</span>
            <span className="font-mono tabular-nums">-{formatLkr(booking.discountAmountLkr)}</span>
          </div>
        )}
        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
          <span>Road &amp; Service Levy (5%)</span>
          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
            {formatLkr(booking.taxAmountLkr)}
          </span>
        </div>
        <div className="flex justify-between border-t border-[#D4D4CE] dark:border-[#323A44] pt-2 text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
          <span>Total Settled</span>
          <span className="font-mono text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
            {formatLkr(booking.totalAmountLkr)}
          </span>
        </div>
        <div className="flex justify-between text-[11px] text-[#525860] dark:text-[#A3AAB2]">
          <span>Refundable Security Deposit (held at pickup)</span>
          <span className="font-mono tabular-nums">{formatLkr(booking.depositAmountLkr)}</span>
        </div>
      </div>

      {/* Verified Progress Timeline */}
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
        <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] mb-3">
          Booking Progress
        </p>
        <BookingTimeline booking={booking} compact />
      </div>

      {/* Confirmation Actions */}
      <div className="no-print grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {onViewDetails && (
          <button
            type="button"
            onClick={onViewDetails}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D4D4CE] bg-white px-4 py-2.5 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>View Booking Details</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => downloadRentalAgreementPdf(booking, customerProfile)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D4D4CE] bg-white px-4 py-2.5 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Download Rental Agreement</span>
        </button>

        <button
          type="button"
          onClick={onOpenAgreement}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D4D4CE] bg-white px-4 py-2.5 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Preview Agreement</span>
        </button>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#D4D4CE] bg-white px-4 py-2.5 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Print Booking Confirmation</span>
        </button>

        <button
          type="button"
          onClick={onReturnToDashboard}
          className="sm:col-span-2 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A4538] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Return to Customer Dashboard</span>
        </button>
      </div>
    </div>
  );
}
