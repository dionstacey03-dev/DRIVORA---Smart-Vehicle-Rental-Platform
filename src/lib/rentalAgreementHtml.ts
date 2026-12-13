import type { BookingRecord, CustomerProfileRecord } from '../server/types.ts';
import { formatDateTime, formatLkr, statusLabel } from './format.ts';
import {
  DEFAULT_RENTAL_POLICY_CONFIG,
  formatRentalDuration,
  type RentalPolicyConfig,
} from './rentalPolicies.ts';

function escapeHtml(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats a DRIVORA booking record (with optional customer profile and policy config)
 * into a structured, standalone printable HTML5 Rental Agreement document.
 */
export function generateRentalAgreement(
  booking: BookingRecord,
  customerProfile?: CustomerProfileRecord | null,
  policy: RentalPolicyConfig = DEFAULT_RENTAL_POLICY_CONFIG
): string {
  const duration = formatRentalDuration(booking.pickupAt, booking.dropoffAt);
  const payment = booking.payments?.[0];
  const refund = booking.refunds?.[0];
  const vehicleTitle = booking.vehicle
    ? `${booking.vehicle.year} ${booking.vehicle.make} ${booking.vehicle.model}`
    : booking.vehicleId;

  const extrasRows = (booking.extras ?? [])
    .map(
      (extra) => `
        <tr>
          <td>Add-On: ${escapeHtml(extra.name)} (&times;${escapeHtml(extra.quantity)})</td>
          <td class="mono num">${escapeHtml(formatLkr(extra.totalPriceLkr))}</td>
        </tr>`
    )
    .join('');

  const discountRow =
    booking.discountAmountLkr > 0
      ? `
        <tr class="discount">
          <td>Multi-Day / Promotional Discount</td>
          <td class="mono num">-${escapeHtml(formatLkr(booking.discountAmountLkr))}</td>
        </tr>`
      : '';

  const draftBanner = policy.isDraftSample
    ? `
      <div class="draft-banner" role="note">
        <strong>DRAFT SAMPLE AGREEMENT &mdash; PENDING RENTAL COMPANY APPROVAL</strong>
        <p>${escapeHtml(policy.draftNotice)}</p>
      </div>`
    : '';

  const refundRow = refund
    ? `
      <tr>
        <td>Refund Record</td>
        <td class="mono num">${escapeHtml(statusLabel(refund.status))} &middot; ${escapeHtml(formatLkr(refund.amountLkr))}${
          refund.refundRef ? ` (${escapeHtml(refund.refundRef)})` : ''
        }</td>
      </tr>`
    : '';

  const notesBlock = booking.notes
    ? `<p class="notes"><strong>Arrival / Handover Notes:</strong> ${escapeHtml(booking.notes)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>DRIVORA Rental Agreement - ${escapeHtml(booking.bookingCode)}</title>
    <style>
      :root {
        color-scheme: light;
        --ink: #111315;
        --muted: #525860;
        --border: #dcdcd6;
        --surface: #f8f8f6;
        --accent: #0f5e4d;
        --warn-bg: #fffbeb;
        --warn-border: #fcd34d;
        --warn-ink: #92400e;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px 20px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        color: var(--ink);
        background: #f3f3ef;
        font-size: 13px;
        line-height: 1.5;
      }
      .sheet {
        max-width: 840px;
        margin: 0 auto;
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 36px 40px;
      }
      .draft-banner {
        background: var(--warn-bg);
        border: 1px solid var(--warn-border);
        color: var(--warn-ink);
        border-radius: 8px;
        padding: 12px 16px;
        margin-bottom: 24px;
        font-size: 12px;
      }
      .draft-banner p { margin: 4px 0 0; }
      .header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 16px;
        border-bottom: 2px solid var(--ink);
        padding-bottom: 18px;
        margin-bottom: 22px;
      }
      .brand {
        font-size: 22px;
        font-weight: 800;
        letter-spacing: -0.02em;
        margin: 0;
      }
      .sub { color: var(--muted); font-size: 12px; margin: 3px 0 0; }
      .meta { text-align: right; font-size: 12px; }
      .ref { font-size: 15px; font-weight: 700; margin: 0 0 4px; }
      .mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-variant-numeric: tabular-nums;
      }
      .num { text-align: right; }
      .grid-2 {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 20px;
        margin-bottom: 22px;
      }
      .grid-3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 16px;
        margin-bottom: 22px;
      }
      .section {
        border-top: 1px solid var(--border);
        padding-top: 18px;
        margin-top: 20px;
      }
      h2 {
        margin: 0 0 10px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--muted);
      }
      .card {
        border: 1px solid var(--border);
        background: var(--surface);
        border-radius: 8px;
        padding: 14px 16px;
      }
      dl { margin: 0; }
      .dl-row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 0;
        border-bottom: 1px solid #ecece7;
      }
      .dl-row:last-child { border-bottom: none; }
      dt { color: var(--muted); }
      dd { margin: 0; font-weight: 600; text-align: right; }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 13px;
      }
      td {
        padding: 7px 0;
        border-bottom: 1px solid #ecece7;
      }
      tr.total td {
        border-top: 2px solid var(--ink);
        border-bottom: none;
        font-weight: 700;
        font-size: 14px;
        padding-top: 10px;
      }
      tr.discount td { color: var(--accent); }
      .notes {
        margin: 12px 0 0;
        padding: 10px 12px;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 6px;
        font-size: 12px;
      }
      .policies p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
      .sig-line {
        height: 44px;
        border-bottom: 1px solid #737982;
        margin-bottom: 6px;
      }
      .print-actions {
        max-width: 840px;
        margin: 0 auto 14px;
        display: flex;
        justify-content: flex-end;
      }
      .print-btn {
        background: var(--accent);
        color: #ffffff;
        border: none;
        border-radius: 6px;
        padding: 9px 16px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      @media (max-width: 680px) {
        .sheet { padding: 22px 18px; }
        .grid-2, .grid-3 { grid-template-columns: 1fr; }
        .meta { text-align: left; }
      }
      @media print {
        body { background: #ffffff; padding: 0; }
        .print-actions { display: none !important; }
        .sheet { border: none; border-radius: 0; padding: 0; max-width: 100%; }
      }
    </style>
  </head>
  <body>
    <div class="print-actions">
      <button type="button" class="print-btn" onclick="window.print()">Print Rental Agreement</button>
    </div>

    <main class="sheet">
      ${draftBanner}

      <header class="header">
        <div>
          <h1 class="brand">${escapeHtml(policy.companyName)}</h1>
          <p class="sub">${escapeHtml(policy.headquarters)}</p>
          <p class="sub">Reg: ${escapeHtml(policy.companyRegistration)} &middot; ${escapeHtml(policy.supportPhone)} &middot; ${escapeHtml(policy.supportEmail)}</p>
        </div>
        <div class="meta">
          <p class="ref mono">${escapeHtml(booking.bookingCode)}</p>
          <p class="sub">Agreement: ${escapeHtml(policy.agreementVersion)}</p>
          <p class="sub">Status: <strong>${escapeHtml(statusLabel(booking.status))}</strong></p>
          <p class="sub mono">Issued: ${escapeHtml(formatDateTime(booking.createdAt))}</p>
        </div>
      </header>

      <div class="grid-2">
        <section>
          <h2>1. Renter &amp; Authorized Driver</h2>
          <div class="card">
            <dl>
              <div class="dl-row"><dt>Full Name</dt><dd>${escapeHtml(booking.user?.fullName || 'Account Holder')}</dd></div>
              <div class="dl-row"><dt>Email</dt><dd>${escapeHtml(booking.user?.email || 'On file')}</dd></div>
              <div class="dl-row"><dt>Phone</dt><dd>${escapeHtml(booking.user?.phone || 'Not provided')}</dd></div>
              <div class="dl-row"><dt>NIC / Passport</dt><dd class="mono">${escapeHtml(customerProfile?.nicOrPassport || 'Verified at handover')}</dd></div>
              <div class="dl-row"><dt>Driver License / IDP</dt><dd class="mono">${escapeHtml(customerProfile?.driverLicenseNo || 'Verified at handover')}</dd></div>
              <div class="dl-row"><dt>Emergency Contact</dt><dd>${escapeHtml(customerProfile?.emergencyContact || 'Not provided')}</dd></div>
            </dl>
          </div>
        </section>

        <section>
          <h2>2. Assigned Vehicle</h2>
          <div class="card">
            <dl>
              <div class="dl-row"><dt>Vehicle</dt><dd>${escapeHtml(vehicleTitle)}</dd></div>
              <div class="dl-row"><dt>Plate Number</dt><dd class="mono">${escapeHtml(booking.vehicle?.plateNumber || 'Assigned')}</dd></div>
              <div class="dl-row"><dt>VIN / Chassis</dt><dd class="mono">${escapeHtml(booking.vehicle?.vin || 'On record')}</dd></div>
              <div class="dl-row"><dt>Specification</dt><dd>${
                booking.vehicle
                  ? `${escapeHtml(booking.vehicle.transmission)} &middot; ${escapeHtml(booking.vehicle.fuelType)} &middot; ${escapeHtml(booking.vehicle.seats)} Seats`
                  : 'Standard Fleet'
              }</dd></div>
              <div class="dl-row"><dt>Odometer at Booking</dt><dd class="mono">${
                booking.vehicle ? `${escapeHtml(booking.vehicle.mileageKm.toLocaleString('en-LK'))} km` : 'Recorded at handover'
              }</dd></div>
            </dl>
          </div>
        </section>
      </div>

      <section class="section">
        <h2>3. Schedule, Hubs &amp; Duration</h2>
        <div class="grid-3">
          <div class="card">
            <p style="margin:0;color:var(--muted);font-size:11px;">Pickup Hub</p>
            <p style="margin:4px 0 0;font-weight:700;">${escapeHtml(booking.pickupLocation?.name || booking.pickupLocationId)}</p>
            <p style="margin:2px 0 0;color:var(--muted);font-size:12px;">${escapeHtml(booking.pickupLocation?.address || '')}</p>
            <p class="mono" style="margin:6px 0 0;font-size:12px;">${escapeHtml(formatDateTime(booking.pickupAt))}</p>
          </div>
          <div class="card">
            <p style="margin:0;color:var(--muted);font-size:11px;">Return Hub</p>
            <p style="margin:4px 0 0;font-weight:700;">${escapeHtml(booking.dropoffLocation?.name || booking.dropoffLocationId)}</p>
            <p style="margin:2px 0 0;color:var(--muted);font-size:12px;">${escapeHtml(booking.dropoffLocation?.address || '')}</p>
            <p class="mono" style="margin:6px 0 0;font-size:12px;">${escapeHtml(formatDateTime(booking.dropoffAt))}</p>
          </div>
          <div class="card">
            <p style="margin:0;color:var(--muted);font-size:11px;">Duration &amp; Driving Mode</p>
            <p class="mono" style="margin:4px 0 0;font-weight:700;">${escapeHtml(duration.label)}</p>
            <p style="margin:4px 0 0;color:var(--muted);font-size:12px;">${
              booking.driverOption === 'WITH_CHAUFFEUR' ? 'With SLTDA-Licensed Chauffeur' : 'Self-Drive Rental'
            }</p>
          </div>
        </div>
        ${notesBlock}
      </section>

      <section class="section">
        <h2>4. Rental Charges &amp; Security Deposit</h2>
        <table>
          <tbody>
            <tr>
              <td>Base Rental &amp; Driving Service</td>
              <td class="mono num">${escapeHtml(formatLkr(booking.baseAmountLkr))}</td>
            </tr>
            ${extrasRows}
            ${discountRow}
            <tr>
              <td>Road &amp; Service Levy (5%)</td>
              <td class="mono num">${escapeHtml(formatLkr(booking.taxAmountLkr))}</td>
            </tr>
            <tr class="total">
              <td>Total Rental Payable</td>
              <td class="mono num">${escapeHtml(formatLkr(booking.totalAmountLkr))}</td>
            </tr>
            <tr>
              <td>Payment Record</td>
              <td class="mono num">${
                payment
                  ? `${escapeHtml(statusLabel(payment.status))} &middot; ${escapeHtml(payment.method)}${
                      payment.transactionRef ? ` &middot; ${escapeHtml(payment.transactionRef)}` : ''
                    }`
                  : 'Pending Settlement'
              }</td>
            </tr>
            ${refundRow}
            <tr>
              <td><strong>Refundable Security Deposit (held at pickup)</strong></td>
              <td class="mono num"><strong>${escapeHtml(formatLkr(booking.depositAmountLkr))}</strong></td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="section policies">
        <h2>5. Standard Rental Policies</h2>
        <div class="grid-2">
          <div>
            <strong>Mileage Allowance</strong>
            <p>Includes ${escapeHtml(policy.includedDailyMileageKm)} km/day (${escapeHtml(
              policy.includedDailyMileageKm * duration.days
            )} km total). Excess distance billed at ${escapeHtml(formatLkr(policy.excessMileageRateLkr))}/km.</p>
          </div>
          <div>
            <strong>${escapeHtml(policy.fuelPolicyTitle)}</strong>
            <p>${escapeHtml(policy.fuelPolicySummary)}</p>
          </div>
          <div>
            <strong>Security Deposit Handling</strong>
            <p>${escapeHtml(policy.securityDepositSummary)}</p>
          </div>
          <div>
            <strong>Cancellation &amp; Refunds</strong>
            <p>${escapeHtml(policy.cancellationPolicySummary)}</p>
          </div>
        </div>
      </section>

      <section class="section">
        <h2>6. Handover Inspection &amp; Signatures</h2>
        <div class="grid-2">
          <div class="card">
            <strong>Pickup Inspection</strong>
            <p style="margin:8px 0 4px;">Odometer Out: __________________ km</p>
            <p style="margin:0;">Fuel / Charge Level: ____________ %</p>
          </div>
          <div class="card">
            <strong>Return Inspection</strong>
            <p style="margin:8px 0 4px;">Odometer In: ___________________ km</p>
            <p style="margin:0;">Fuel / Charge Level: ____________ %</p>
          </div>
        </div>

        <div class="grid-2">
          <div>
            <div class="sig-line"></div>
            <strong>Renter Signature (${escapeHtml(booking.user?.fullName || 'Authorized Driver')})</strong>
            <p class="sub">Date &amp; Time: ______________________</p>
          </div>
          <div>
            <div class="sig-line"></div>
            <strong>Company Representative (${escapeHtml(policy.companyName)})</strong>
            <p class="sub">Date &amp; Time: ______________________</p>
          </div>
        </div>
      </section>
    </main>
  </body>
</html>`;
}

export function downloadRentalAgreementHtml(
  booking: BookingRecord,
  customerProfile?: CustomerProfileRecord | null,
  policy: RentalPolicyConfig = DEFAULT_RENTAL_POLICY_CONFIG
): void {
  const html = generateRentalAgreement(booking, customerProfile, policy);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `DRIVORA-Rental-Agreement-${booking.bookingCode}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
