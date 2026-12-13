import { MapPin, Star } from 'lucide-react';
import type { LocationRecord, ReviewRecord } from '../server/types.ts';
import { formatDateOnly } from '../lib/format.ts';
import { SkeletonBlock, SkeletonPulse } from './Skeleton.tsx';

interface LocationsAndReviewsProps {
  locations: LocationRecord[];
  reviews: ReviewRecord[];
  loading?: boolean;
  onSelectHub: (locationCode: string) => void;
}

export function LocationsAndReviews({
  locations,
  reviews,
  loading = false,
  onSelectHub,
}: LocationsAndReviewsProps) {
  return (
    <section id="locations-section" className="mx-auto max-w-[1280px] px-6 py-12 border-t border-[#E5E5E0] dark:border-[#262C33]">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        {/* Sri Lanka Pickup & Drop-off Hubs */}
        <div className="lg:col-span-6">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]">
            Sri Lanka Handover Hubs
          </h2>
          <p className="mt-1.5 text-sm text-[#525860] dark:text-[#A3AAB2]">
            Pick up at Katunayake Airport and drop off in Galle, Kandy, or Ella without hidden one-way fees.
          </p>

          {loading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading Sri Lanka handover hubs"
              className="mt-6 divide-y divide-[#E5E5E0] rounded-xl border border-[#E5E5E0] bg-white dark:divide-[#262C33] dark:border-[#262C33] dark:bg-[#15191C]"
            >
              {[1, 2, 3, 4, 5].map((idx) => (
                <SkeletonBlock key={idx} className="flex items-start justify-between gap-4 p-4">
                  <div className="flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <SkeletonPulse tone="strong" className="h-4 w-4 shrink-0" />
                      <SkeletonPulse tone="strong" className="h-4 w-3/5" />
                    </div>
                    <SkeletonPulse className="ml-6 h-3 w-4/5" />
                    <SkeletonPulse className="ml-6 h-3 w-2/3" />
                  </div>
                  <SkeletonPulse className="h-7 w-20 rounded-lg shrink-0" />
                </SkeletonBlock>
              ))}
            </div>
          ) : locations.length === 0 ? (
            <div className="mt-6 rounded-xl border border-[#E5E5E0] bg-white p-6 text-sm text-[#525860] dark:border-[#262C33] dark:bg-[#15191C] dark:text-[#A3AAB2]">
              No active handover hubs are available at the moment.
            </div>
          ) : (
            <div className="mt-6 divide-y divide-[#E5E5E0] rounded-xl border border-[#E5E5E0] bg-white dark:divide-[#262C33] dark:border-[#262C33] dark:bg-[#15191C]">
              {locations.map((loc) => (
                <div key={loc.id} className="flex items-start justify-between gap-4 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F] shrink-0" />
                      <h3 className="text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">{loc.name}</h3>
                    </div>
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2] pl-6">{loc.address}</p>
                    <p className="text-xs text-[#737982] dark:text-[#868F99] pl-6">
                      {loc.city} · {loc.district} District · Hours: {loc.openingHours}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectHub(loc.code)}
                    className="rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    View Fleet
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Verified Driver Reviews */}
        <div className="lg:col-span-6">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]">
            Verified Driver Reports
          </h2>
          <p className="mt-1.5 text-sm text-[#525860] dark:text-[#A3AAB2]">
            Submitted exclusively by verified reservation holders after vehicle handover.
          </p>

          {loading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading verified driver reports"
              className="mt-6 space-y-4"
            >
              {[1, 2, 3].map((idx) => (
                <SkeletonBlock key={idx} className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="flex items-center justify-between gap-4">
                    <SkeletonPulse tone="strong" className="h-4 w-1/2" />
                    <SkeletonPulse className="h-4 w-10 shrink-0" />
                  </div>
                  <SkeletonBlock lines={2} className="mt-3" />
                  <SkeletonPulse className="mt-3 h-3 w-3/5" />
                </SkeletonBlock>
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="mt-6 rounded-xl border border-[#E5E5E0] bg-white p-6 text-sm text-[#525860] dark:border-[#262C33] dark:bg-[#15191C] dark:text-[#A3AAB2]">
              Verified driver reports will appear here after completed trips.
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {reviews.slice(0, 4).map((rev) => (
                <article key={rev.id} className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-display text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">{rev.title}</h3>
                    <span className="flex items-center gap-1 font-mono text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F] shrink-0">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      {rev.rating}.0
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2] leading-relaxed">{rev.comment}</p>
                  <p className="mt-3 text-xs text-[#737982] dark:text-[#868F99]">
                    {rev.authorName} · {rev.vehicleName ?? 'DRIVORA Fleet'} · {formatDateOnly(rev.createdAt)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
