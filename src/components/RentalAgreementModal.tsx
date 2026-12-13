import { Download, Printer, X } from 'lucide-react';
import type { BookingRecord, CustomerProfileRecord } from '../server/types.ts';
import { formatDateTime, formatLkr, statusLabel } from '../lib/format.ts';
import { downloadRentalAgreementPdf } from '../lib/rentalAgreementPdf.ts';
import {
  DEFAULT_RENTAL_POLICY_CONFIG,
  formatRentalDuration,
  type RentalPolicyConfig,
} from '../lib/rentalPolicies.ts';

interface RentalAgreementModalProps {
  booking: BookingRecord | null;
  customerProfile?: CustomerProfileRecord | null;
  policy?: RentalPolicyConfig;
  onClose: () => void;
}

export function RentalAgreementModal({
  booking,
  customerProfile,
  policy = DEFAULT_RENTAL_POLICY_CONFIG,
  onClose,
}: RentalAgreementModalProps) {
  if (!booking) return null;

  const duration = formatRentalDuration(booking.pickupAt, booking.dropoffAt);
  const payment = booking.payments?.[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Rental Agreement for ${booking.bookingCode}`}
      className="print-modal-root fixed inset-0 z-[60] overflow-y-auto bg-black/60 dark:bg-black/80 p-0 sm:p-4 md:p-8"
    >
      <div className="print-only-sheet mx-auto max-w-4xl sm:rounded-xl border border-[#E5E5E0] bg-white text-[#111315] dark:border-[#262C33] dark:bg-[#15191C] dark:text-[#F3F4F2] shadow-2xl">
        {/* Non-printing Toolbar */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E0] bg-[#F8F8F6] px-4 py-3 sm:px-6 sm:rounded-t-xl dark:border-[#262C33] dark:bg-[#1B2025]">
          <div>
            <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
              Digital Rental Agreement · {booking.bookingCode}
            </p>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              {policy.agreementVersion}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadRentalAgreementPdf(booking, customerProfile, policy)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0A4538] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Agreement</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rental agreement"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#D4D4CE] bg-white p-2 text-[#525860] hover:text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div className="p-5 sm:p-8 space-y-6 text-sm">
          {policy.isDraftSample && (
            <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]">
              <p className="font-semibold uppercase tracking-wide">
                Draft Sample Agreement — Pending Company Approval
              </p>
              <p className="mt-1 leading-relaxed">{policy.draftNotice}</p>
            </div>
          )}

          {/* Header & Company Details */}
          <div className="flex flex-col gap-4 border-b border-[#E5E5E0] dark:border-[#262C33] pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight">
                {policy.companyName}
              </h2>
              <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
                {policy.headquarters}
              </p>
              <p className="mt-0.5 text-xs text-[#525860] dark:text-[#A3AAB2]">
                Registration: {policy.companyRegistration} · Support: {policy.supportPhone} · {policy.supportEmail}
              </p>
            </div>

            <div className="sm:text-right text-xs space-y-1">
              <p className="font-mono font-semibold text-sm">{booking.bookingCode}</p>
              <p className="text-[#525860] dark:text-[#A3AAB2]">
                Booking Status: <span className="font-semibold text-[#111315] dark:text-[#F3F4F2]">{statusLabel(booking.status)}</span>
              </p>
              <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                Issued: {formatDateTime(booking.createdAt)}
              </p>
            </div>
          </div>

          {/* Customer & Vehicle */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section className="space-y-2 border-b border-[#EFEFEA] dark:border-[#20262C] pb-4 md:border-b-0 md:pb-0">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
                1. Renter &amp; Driver Details
              </h3>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Full Name</dt>
                  <dd className="font-medium text-right">{booking.user?.fullName || 'Account Holder'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Email</dt>
                  <dd className="font-medium text-right break-all">{booking.user?.email || 'On file'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Phone</dt>
                  <dd className="font-medium text-right">{booking.user?.phone || 'Not provided'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">NIC / Passport</dt>
                  <dd className="font-mono text-right">{customerProfile?.nicOrPassport || 'Verified at handover'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Driver License / IDP</dt>
                  <dd className="font-mono text-right">{customerProfile?.driverLicenseNo || 'Verified at handover'}</dd>
                </div>
              </dl>
            </section>

            <section className="space-y-2">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
                2. Assigned Vehicle
              </h3>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Vehicle</dt>
                  <dd className="font-medium text-right">
                    {booking.vehicle ? `${booking.vehicle.year} ${booking.vehicle.make} ${booking.vehicle.model}` : booking.vehicleId}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Registration Plate</dt>
                  <dd className="font-mono font-semibold text-right">{booking.vehicle?.plateNumber || 'Assigned'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">VIN / Chassis</dt>
                  <dd className="font-mono text-right">{booking.vehicle?.vin || 'On record'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Powertrain / Seats</dt>
                  <dd className="text-right">
                    {booking.vehicle ? `${booking.vehicle.transmission} · ${booking.vehicle.fuelType} · ${booking.vehicle.seats} Seats` : 'Standard'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#525860] dark:text-[#A3AAB2]">Current Odometer</dt>
                  <dd className="font-mono text-right tabular-nums">
                    {booking.vehicle ? `${booking.vehicle.mileageKm.toLocaleString('en-LK')} km` : 'Recorded at handover'}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Pickup & Return */}
          <section className="border-t border-[#E5E5E0] dark:border-[#262C33] pt-5 space-y-3">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
              3. Schedule, Hubs &amp; Duration
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Pickup Hub &amp; Time</p>
                <p className="mt-1 font-semibold">{booking.pickupLocation?.name || booking.pickupLocationId}</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">{booking.pickupLocation?.address}</p>
                <p className="mt-1 font-mono tabular-nums">{formatDateTime(booking.pickupAt)}</p>
              </div>
              <div>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Return Hub &amp; Time</p>
                <p className="mt-1 font-semibold">{booking.dropoffLocation?.name || booking.dropoffLocationId}</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">{booking.dropoffLocation?.address}</p>
                <p className="mt-1 font-mono tabular-nums">{formatDateTime(booking.dropoffAt)}</p>
              </div>
              <div>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Duration &amp; Mode</p>
                <p className="mt-1 font-semibold tabular-nums">{duration.label}</p>
                <p className="mt-1 text-[#525860] dark:text-[#A3AAB2]">
                  {booking.driverOption === 'WITH_CHAUFFEUR' ? 'With SLTDA-Licensed Chauffeur' : 'Self-Drive Rental'}
                </p>
              </div>
            </div>
          </section>

          {/* Financial Ledger */}
          <section className="border-t border-[#E5E5E0] dark:border-[#262C33] pt-5 space-y-2.5 text-xs">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
              4. Rental Charges &amp; Security Deposit
            </h3>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#525860] dark:text-[#A3AAB2]">Base Rental &amp; Driving Service</span>
                <span className="font-mono tabular-nums">{formatLkr(booking.baseAmountLkr)}</span>
              </div>
              {booking.extras?.map((extra) => (
                <div key={extra.id} className="flex justify-between">
                  <span className="text-[#525860] dark:text-[#A3AAB2]">
                    Add-On: {extra.name} (×{extra.quantity})
                  </span>
                  <span className="font-mono tabular-nums">{formatLkr(extra.totalPriceLkr)}</span>
                </div>
              ))}
              {booking.discountAmountLkr > 0 && (
                <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
                  <span>Multi-Day Discount</span>
                  <span className="font-mono tabular-nums">-{formatLkr(booking.discountAmountLkr)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#525860] dark:text-[#A3AAB2]">Road &amp; Service Levy (5%)</span>
                <span className="font-mono tabular-nums">{formatLkr(booking.taxAmountLkr)}</span>
              </div>
              <div className="flex justify-between border-t border-[#E5E5E0] dark:border-[#262C33] pt-2 text-sm font-bold">
                <span>Total Rental Amount</span>
                <span className="font-mono tabular-nums">{formatLkr(booking.totalAmountLkr)}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-[#525860] dark:text-[#A3AAB2]">Payment Record</span>
                <span className="font-mono">
                  {payment
                    ? `${payment.status} · ${payment.method}${payment.transactionRef ? ` · ${payment.transactionRef}` : ''}`
                    : 'Pending Settlement'}
                </span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Refundable Security Deposit (held at pickup)</span>
                <span className="font-mono tabular-nums">{formatLkr(booking.depositAmountLkr)}</span>
              </div>
            </div>
          </section>

          {/* Configurable Rental Policies */}
          <section className="border-t border-[#E5E5E0] dark:border-[#262C33] pt-5 space-y-3 text-xs leading-relaxed">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
              5. Standard Rental Policies ({policy.agreementVersion})
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="font-semibold">Mileage Allowance</p>
                <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">
                  Includes {policy.includedDailyMileageKm} km/day ({policy.includedDailyMileageKm * duration.days} km total for this booking). Excess distance billed at {formatLkr(policy.excessMileageRateLkr)}/km.
                </p>
              </div>
              <div>
                <p className="font-semibold">{policy.fuelPolicyTitle}</p>
                <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">{policy.fuelPolicySummary}</p>
              </div>
              <div>
                <p className="font-semibold">Security Deposit Handling</p>
                <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">{policy.securityDepositSummary}</p>
              </div>
              <div>
                <p className="font-semibold">Cancellation &amp; Refunds</p>
                <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">{policy.cancellationPolicySummary}</p>
              </div>
            </div>
          </section>

          {/* Signatures & Inspection Lines */}
          <section className="border-t border-[#E5E5E0] dark:border-[#262C33] pt-5 space-y-5 text-xs">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#525860] dark:text-[#A3AAB2]">
              6. Handover Inspection &amp; Signatures
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E5E5E0] dark:border-[#262C33] p-3 space-y-2">
                <p className="font-medium">Pickup Inspection</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Odometer Out: __________________ km</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Fuel / Battery Level: ______________ %</p>
              </div>
              <div className="rounded-lg border border-[#E5E5E0] dark:border-[#262C33] p-3 space-y-2">
                <p className="font-medium">Return Inspection</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Odometer In: ___________________ km</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">Fuel / Battery Level: ______________ %</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 pt-4 sm:grid-cols-2">
              <div>
                <div className="h-10 border-b border-[#B8B8B0] dark:border-[#3A434D]" />
                <p className="mt-1.5 font-medium">
                  Renter Signature ({booking.user?.fullName || 'Authorized Driver'})
                </p>
                <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">Date &amp; Time: ______________________</p>
              </div>
              <div>
                <div className="h-10 border-b border-[#B8B8B0] dark:border-[#3A434D]" />
                <p className="mt-1.5 font-medium">
                  Company Representative ({policy.companyName})
                </p>
                <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">Date &amp; Time: ______________________</p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
