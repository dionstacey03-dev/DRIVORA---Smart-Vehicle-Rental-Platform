import { CheckCircle2, Clock3, XCircle } from 'lucide-react';
import type { BookingRecord } from '../server/types.ts';
import { buildBookingTimeline } from '../lib/bookingTimeline.ts';
import { formatDateTime } from '../lib/format.ts';

interface BookingTimelineProps {
  booking: BookingRecord;
  compact?: boolean;
}

export function BookingTimeline({ booking, compact = false }: BookingTimelineProps) {
  const stages = buildBookingTimeline(booking);

  return (
    <div aria-label={`Booking progress timeline for ${booking.bookingCode}`}>
      <ol className={compact ? 'space-y-2.5' : 'space-y-3.5'}>
        {stages.map((stage, index) => {
          const isLast = index === stages.length - 1;
          const iconColor =
            stage.state === 'cancelled'
              ? 'text-[#B91C1C] dark:text-[#F87171]'
              : stage.state === 'current'
                ? 'text-[#B45309] dark:text-[#FBBF24]'
                : 'text-[#0F5E4D] dark:text-[#34C69F]';

          const stateLabel =
            stage.state === 'cancelled'
              ? 'Cancelled'
              : stage.state === 'current'
                ? 'Current Stage'
                : 'Completed';

          return (
            <li key={stage.key} className="relative flex items-start gap-3">
              <div className="flex flex-col items-center">
                <span className={`mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true">
                  {stage.state === 'cancelled' ? (
                    <XCircle className="h-4 w-4" />
                  ) : stage.state === 'current' ? (
                    <Clock3 className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                </span>
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="mt-1 h-5 w-px bg-[#E5E5E0] dark:bg-[#262C33]"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 pb-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {stage.label}
                    <span className="ml-2 text-[11px] font-normal text-[#737982] dark:text-[#868F99]">
                      ({stateLabel})
                    </span>
                  </p>
                  {stage.timestamp && (
                    <time
                      dateTime={stage.timestamp}
                      className="font-mono text-[11px] text-[#525860] dark:text-[#A3AAB2] tabular-nums"
                    >
                      {formatDateTime(stage.timestamp)}
                    </time>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
                  {stage.detail}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
