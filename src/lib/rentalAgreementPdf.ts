import type { BookingRecord, CustomerProfileRecord } from '../server/types.ts';
import { formatDateTime, formatLkr, statusLabel } from './format.ts';
import {
  DEFAULT_RENTAL_POLICY_CONFIG,
  formatRentalDuration,
  type RentalPolicyConfig,
} from './rentalPolicies.ts';

interface PdfLine {
  text: string;
  font: 'F1' | 'F2'; // F1 = Helvetica, F2 = Helvetica-Bold
  size: number;
  leading: number;
}

function toAsciiSafe(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(input: string): string {
  return toAsciiSafe(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = toAsciiSafe(text).trim().split(/\s+/);
  if (!words.length || !words[0]) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildAgreementLines(
  booking: BookingRecord,
  customerProfile?: CustomerProfileRecord | null,
  policy: RentalPolicyConfig = DEFAULT_RENTAL_POLICY_CONFIG
): PdfLine[] {
  const lines: PdfLine[] = [];
  const push = (text: string, font: 'F1' | 'F2' = 'F1', size = 10, leading = 14) => {
    lines.push({ text, font, size, leading });
  };
  const pushWrapped = (text: string, font: 'F1' | 'F2' = 'F1', size = 9.5, maxChars = 84) => {
    for (const line of wrapText(text, maxChars)) {
      push(line, font, size, 13);
    }
  };
  const pushSection = (title: string) => {
    push('', 'F1', 6, 8);
    push(title, 'F2', 11, 16);
    push('--------------------------------------------------------------------------------------', 'F1', 8.5, 10);
  };

  const duration = formatRentalDuration(booking.pickupAt, booking.dropoffAt);
  const payment = booking.payments?.[0];

  // Header
  push(policy.companyName, 'F2', 15, 20);
  push(`DIGITAL VEHICLE RENTAL AGREEMENT  |  ${policy.agreementVersion}`, 'F2', 10, 14);
  push(`Booking Ref: ${booking.bookingCode}   |   Status: ${statusLabel(booking.status)}   |   Generated: ${formatDateTime(new Date().toISOString())}`, 'F1', 9, 13);

  if (policy.isDraftSample) {
    push('', 'F1', 5, 6);
    push('[DRAFT SAMPLE AGREEMENT - PENDING RENTAL COMPANY APPROVAL]', 'F2', 10, 14);
    pushWrapped(policy.draftNotice, 'F1', 8.5, 88);
  }

  pushSection('1. RENTAL COMPANY INFORMATION');
  push(`Company Name: ${policy.companyName}`);
  push(`Headquarters: ${policy.headquarters}`);
  push(`Registration: ${policy.companyRegistration}`);
  push(`Operations Desk: ${policy.supportEmail}  |  ${policy.supportPhone}`);

  pushSection('2. CUSTOMER & AUTHORIZED DRIVER DETAILS');
  push(`Full Name: ${booking.user?.fullName || 'Account Holder'}`);
  push(`Email Address: ${booking.user?.email || 'Not specified'}   |   Phone: ${booking.user?.phone || 'Not provided'}`);
  if (customerProfile) {
    push(
      `NIC / Passport: ${customerProfile.nicOrPassport || 'Pending verification'}   |   Driver License: ${customerProfile.driverLicenseNo || 'Pending verification'}`
    );
    push(`KYC Verification: ${statusLabel(customerProfile.kycStatus)}   |   Emergency Contact: ${customerProfile.emergencyContact || 'Not provided'}`);
  } else {
    push('Driver Licensing / KYC: Verified at handover desk against original driving permit.');
  }

  pushSection('3. VEHICLE DETAILS');
  if (booking.vehicle) {
    push(`Vehicle: ${booking.vehicle.year} ${booking.vehicle.make} ${booking.vehicle.model}`);
    push(`Plate Number: ${booking.vehicle.plateNumber}   |   VIN / Chassis: ${booking.vehicle.vin}`);
    push(
      `Transmission: ${booking.vehicle.transmission}   |   Fuel Type: ${booking.vehicle.fuelType}   |   Seats: ${booking.vehicle.seats}`
    );
    push(`Recorded Odometer at Scheduling: ${booking.vehicle.mileageKm.toLocaleString('en-US')} km`);
  } else {
    push(`Assigned Vehicle ID: ${booking.vehicleId}`);
  }

  pushSection('4. PICKUP, RETURN & DURATION');
  push(`Pickup Hub: ${booking.pickupLocation?.name || booking.pickupLocationId} (${booking.pickupLocation?.code || 'HUB'})`);
  if (booking.pickupLocation?.address) {
    push(`Pickup Address: ${booking.pickupLocation.address}  |  Hours: ${booking.pickupLocation.openingHours}`);
  }
  push(`Pickup Timestamp: ${formatDateTime(booking.pickupAt)}`);
  push(`Return Hub: ${booking.dropoffLocation?.name || booking.dropoffLocationId} (${booking.dropoffLocation?.code || 'HUB'})`);
  if (booking.dropoffLocation?.address) {
    push(`Return Address: ${booking.dropoffLocation.address}  |  Hours: ${booking.dropoffLocation.openingHours}`);
  }
  push(`Return Timestamp: ${formatDateTime(booking.dropoffAt)}`);
  push(`Rental Duration: ${duration.label}   |   Driving Mode: ${booking.driverOption === 'WITH_CHAUFFEUR' ? 'With Licensed Chauffeur' : 'Self-Drive'}`);

  pushSection('5. RENTAL CHARGES & SECURITY DEPOSIT (LKR)');
  push(`Base Rental & Driving Mode Charge: ${formatLkr(booking.baseAmountLkr)}`);
  if (booking.extras && booking.extras.length > 0) {
    for (const extra of booking.extras) {
      push(`  + Equipment: ${extra.name} (x${extra.quantity}): ${formatLkr(extra.totalPriceLkr)}`);
    }
  } else if (booking.extrasAmountLkr > 0) {
    push(`Equipment Add-Ons: ${formatLkr(booking.extrasAmountLkr)}`);
  }
  if (booking.discountAmountLkr > 0) {
    push(`Multi-Day / Promotional Discount: -${formatLkr(booking.discountAmountLkr)}`);
  }
  push(`Road & Service Levy: ${formatLkr(booking.taxAmountLkr)}`);
  push(`TOTAL RENTAL PAYABLE: ${formatLkr(booking.totalAmountLkr)}`, 'F2', 10.5, 15);
  push(`Payment Status: ${payment ? `${payment.status} via ${payment.method}${payment.transactionRef ? ` (${payment.transactionRef})` : ''}` : 'Pending Checkout'}`);
  push(`Refundable Security Deposit (collected/held at pickup): ${formatLkr(booking.depositAmountLkr)}`, 'F2', 10, 14);

  pushSection('6. CONFIGURABLE RENTAL POLICIES');
  pushWrapped(
    `Mileage Policy: Includes ${policy.includedDailyMileageKm} km per rental day (${policy.includedDailyMileageKm * duration.days} km total allowance). Additional distance is billed at ${formatLkr(policy.excessMileageRateLkr)}/km upon return.`,
    'F1',
    9.5
  );
  pushWrapped(`Fuel & Energy Policy (${policy.fuelPolicyTitle}): ${policy.fuelPolicySummary}`, 'F1', 9.5);
  pushWrapped(`Security Deposit Policy: ${policy.securityDepositSummary}`, 'F1', 9.5);
  pushWrapped(`Cancellation & Refund Policy: ${policy.cancellationPolicySummary}`, 'F1', 9.5);

  pushSection('7. HANDOVER CHECKLIST & SIGNATURES');
  push('Handover Odometer Out: ________________ km     Fuel / Charge Level Out: ________ %');
  push('Return Odometer In:    ________________ km     Fuel / Charge Level In:  ________ %');
  push('', 'F1', 8, 12);
  push('Renter Signature: _______________________________     Date: ___________________', 'F1', 9.5, 18);
  push('Company Representative: _________________________     Date: ___________________', 'F1', 9.5, 18);

  return lines;
}

/**
 * Generates a standards-compliant PDF 1.4 binary document using built-in Helvetica fonts.
 */
export function generateRentalAgreementPdfBytes(
  booking: BookingRecord,
  customerProfile?: CustomerProfileRecord | null,
  policy: RentalPolicyConfig = DEFAULT_RENTAL_POLICY_CONFIG
): Uint8Array {
  const lines = buildAgreementLines(booking, customerProfile, policy);

  const pageWidth = 595; // A4 width pt
  const pageHeight = 842; // A4 height pt
  const marginX = 46;
  const topY = pageHeight - 48;
  const bottomY = 48;

  // Paginate lines across pages
  const pagesContent: string[] = [];
  let currentCmds: string[] = [];
  let y = topY;

  const flushPage = () => {
    if (currentCmds.length > 0) {
      pagesContent.push(currentCmds.join('\n'));
      currentCmds = [];
    }
    y = topY;
  };

  for (const line of lines) {
    if (y - line.leading < bottomY) {
      flushPage();
    }
    if (line.text) {
      currentCmds.push(
        `BT /${line.font} ${line.size} Tf ${marginX} ${y} Td (${escapePdfString(line.text)}) Tj ET`
      );
    }
    y -= line.leading;
  }
  flushPage();

  // Build PDF object table:
  // 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Helvetica-Bold (F2),
  // then for each page i: Page object + Content stream object
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageIds: number[] = [];
  const nextObjStart = 5;
  for (let i = 0; i < pagesContent.length; i++) {
    pageIds.push(nextObjStart + i * 2);
  }

  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  const encoder = new TextEncoder();

  for (let i = 0; i < pagesContent.length; i++) {
    const pageObjId = nextObjStart + i * 2;
    const contentObjId = pageObjId + 1;
    const streamData = pagesContent[i];
    const streamByteLen = encoder.encode(streamData).length;

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  }

  const header = '%PDF-1.4\n';
  const chunks: Uint8Array[] = [encoder.encode(header)];
  const offsets: number[] = [0];
  let byteOffset = chunks[0].length;

  for (const objStr of objects) {
    offsets.push(byteOffset);
    const bytes = encoder.encode(objStr);
    chunks.push(bytes);
    byteOffset += bytes.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(encoder.encode(xrefLines.join('') + trailer));

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

export function downloadRentalAgreementPdf(
  booking: BookingRecord,
  customerProfile?: CustomerProfileRecord | null,
  policy: RentalPolicyConfig = DEFAULT_RENTAL_POLICY_CONFIG
): void {
  const bytes = generateRentalAgreementPdfBytes(booking, customerProfile, policy);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `DRIVORA-Rental-Agreement-${booking.bookingCode}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
