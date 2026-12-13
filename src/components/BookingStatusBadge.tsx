import { statusLabel } from '../lib/format.ts';
import type { BookingStatus } from '../server/types.ts';

interface BookingStatusBadgeProps {
  status: BookingStatus | string;
  size?: 'sm' | 'md';
  className?: string;
}

export function getBookingStatusBadgeClasses(status: BookingStatus | string): string {
  switch (status) {
    case 'CONFIRMED':
      return 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/45 dark:text-[#6EE7B7]';
    case 'PENDING_PAYMENT':
      return 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]';
    case 'ACTIVE':
      return 'border-[#99F6E4] bg-[#F0FDFA] text-[#0F5E4D] dark:border-[#115E59] dark:bg-[#0F5E4D]/35 dark:text-[#34C69F]';
    case 'COMPLETED':
      return 'border-[#D4D4CE] bg-[#F3F3EF] text-[#374151] dark:border-[#3A434D] dark:bg-[#1B2025] dark:text-[#D1D5DB]';
    case 'CANCELLED':
      return 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]';
    default:
      return 'border-[#D4D4CE] bg-[#F8F8F6] text-[#525860] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#A3AAB2]';
  }
}

export function BookingStatusBadge({
  status,
  size = 'md',
  className = '',
}: BookingStatusBadgeProps) {
  const sizeClasses =
    size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs';

  return (
    <span
      data-booking-status={status}
      className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${sizeClasses} ${getBookingStatusBadgeClasses(
        status
      )} ${className}`.trim()}
    >
      {statusLabel(status)}
    </span>
  );
}
