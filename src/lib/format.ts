export function formatLkr(amount: number): string {
  return `LKR ${Math.round(amount).toLocaleString('en-LK')}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-LK', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const TIME_SLOTS_30M: ReadonlyArray<{ value: string; label: string }> = Array.from(
  { length: 48 },
  (_, idx) => {
    const hour = Math.floor(idx / 2);
    const minute = idx % 2 === 0 ? '00' : '30';
    const value = `${String(hour).padStart(2, '0')}:${minute}`;
    const period = hour < 12 ? 'AM' : 'PM';
    const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return {
      value,
      label: `${displayHour}:${minute} ${period}`,
    };
  }
);

export function splitLocalDateTime(isoOrLocal: string): { date: string; time: string } {
  const parsed = new Date(isoOrLocal);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date(Date.now() + 86400000);
    return {
      date: toLocalDateTimeInput(fallback).slice(0, 10),
      time: '09:00',
    };
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
  const mins = parsed.getMinutes() < 15 ? '00' : parsed.getMinutes() < 45 ? '30' : '00';
  let hours = parsed.getHours();
  if (parsed.getMinutes() >= 45) {
    hours = (hours + 1) % 24;
  }
  return {
    date,
    time: `${pad(hours)}:${mins}`,
  };
}

export function combineLocalDateAndTime(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  const dt = new Date(`${dateStr}T${timeStr}:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function notificationTypeLabel(type: string): string {
  const map: Record<string, string> = {
    BOOKING_REQUESTED: 'Booking Requested',
    BOOKING_CONFIRMED: 'Booking Confirmed',
    BOOKING_CANCELLED: 'Booking Cancelled',
    PAYMENT_RECEIVED: 'Payment Received',
    PICKUP_REMINDER: 'Pickup Reminder',
    RETURN_REMINDER: 'Return Reminder',
    REFUND_STATUS: 'Refund Update',
    BOOKING_STATUS_UPDATED: 'Status Update',
  };
  return map[type] ?? 'Account Alert';
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    PENDING_PAYMENT: 'Awaiting Payment',
    CONFIRMED: 'Confirmed',
    ACTIVE: 'On Trip',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
    AVAILABLE: 'Available',
    MAINTENANCE: 'In Maintenance',
    RETIRED: 'Retired',
    UNVERIFIED: 'Unverified',
    PENDING_REVIEW: 'Pending Review',
    VERIFIED: 'Verified',
    REJECTED: 'Action Required',
    SCHEDULED: 'Scheduled',
    IN_PROGRESS: 'In Service',
  };
  return map[status] ?? status;
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'CONFIRMED':
    case 'ACTIVE':
    case 'COMPLETED':
    case 'AVAILABLE':
    case 'VERIFIED':
    case 'SUCCEEDED':
      return 'text-[#0F5E4D] dark:text-[#34C69F]';
    case 'PENDING_PAYMENT':
    case 'PENDING_REVIEW':
    case 'MAINTENANCE':
    case 'SCHEDULED':
    case 'IN_PROGRESS':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    case 'CANCELLED':
    case 'RETIRED':
    case 'REJECTED':
    case 'FAILED':
      return 'text-[#B91C1C] dark:text-[#F87171]';
    default:
      return 'text-[#525860] dark:text-[#A3AAB2]';
  }
}
