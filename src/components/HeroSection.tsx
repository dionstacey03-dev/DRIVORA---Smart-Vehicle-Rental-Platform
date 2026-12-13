import { useMemo, useState } from 'react';
import { AlertCircle, Calendar, MapPin, Search } from 'lucide-react';
import type { CategoryRecord, LocationRecord } from '../server/types.ts';
import {
  TIME_SLOTS_30M,
  combineLocalDateAndTime,
  splitLocalDateTime,
} from '../lib/format.ts';

interface HeroSectionProps {
  locations: LocationRecord[];
  categories: CategoryRecord[];
  initialPickupAt: string;
  initialDropoffAt: string;
  onSearchAvailability: (params: {
    pickupAt: string;
    dropoffAt: string;
    locationCode: string;
    categorySlug: string;
  }) => void;
  onExploreFleet: () => void;
}

export function HeroSection({
  locations,
  categories,
  initialPickupAt,
  initialDropoffAt,
  onSearchAvailability,
  onExploreFleet,
}: HeroSectionProps) {
  const initPickup = splitLocalDateTime(initialPickupAt);
  const initDropoff = splitLocalDateTime(initialDropoffAt);

  const [pickupDate, setPickupDate] = useState(initPickup.date);
  const [pickupTime, setPickupTime] = useState(initPickup.time);
  const [dropoffDate, setDropoffDate] = useState(initDropoff.date);
  const [dropoffTime, setDropoffTime] = useState(initDropoff.time);
  const [locationCode, setLocationCode] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const todayDateStr = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const start = combineLocalDateAndTime(pickupDate, pickupTime);
    const end = combineLocalDateAndTime(dropoffDate, dropoffTime);
    if (!start || !end) {
      setSearchError('Select valid pickup and return dates.');
      return;
    }
    if (end <= start) {
      setSearchError('Return date & time must be after pickup.');
      return;
    }
    setSearchError(null);
    onSearchAvailability({
      pickupAt: start.toISOString(),
      dropoffAt: end.toISOString(),
      locationCode,
      categorySlug,
    });
  }

  return (
    <section className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-8 sm:pt-10 pb-12">
      {/* Two-column editorial split with equal-height alignment */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col justify-between lg:col-span-5 py-2">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#0F5E4D] dark:text-[#34C69F]">
              Sri Lanka Mobility Network · Colombo · Kandy · Galle · Ella
            </p>
            <h1
              className="mt-4 font-display font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08, textWrap: 'balance' }}
            >
              Island-wide fleet, reserved without overlap.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[#525860] dark:text-[#A3AAB2]">
              Collect directly from Bandaranaike International Airport, Colombo 03, Kandy, or Galle Fort with transparent LKR rates and SLTDA-licensed chauffeur options.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onExploreFleet}
              className="min-h-[44px] rounded-lg bg-[#0F5E4D] px-6 py-3 text-sm font-medium text-white hover:bg-[#0A4538] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Browse Curated Fleet
            </button>
            <span className="text-xs text-[#525860] dark:text-[#A3AAB2] tabular-nums">
              5 Sri Lanka Hubs · Instant LKR Quote · Refundable Deposit
            </span>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="relative h-full min-h-[240px] sm:min-h-[280px] overflow-hidden rounded-xl border border-[#E5E5E0] bg-[#E5E5E0] dark:border-[#262C33] dark:bg-[#15191C]">
            {!imgError ? (
              <img
                src="/src/assets/images/hero_drivora_coast_1795752070510.jpg"
                alt="Matte black luxury SUV parked along Sri Lanka's southern coastal overlook at golden hour"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover lg:h-full aspect-[16/9]"
              />
            ) : (
              <div className="flex h-full min-h-[320px] items-center justify-center bg-gradient-to-br from-[#1C2421] to-[#0F5E4D] p-8 text-white">
                <span className="font-display text-lg font-semibold">DRIVORA Sri Lanka Coastal Fleet</span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-5 sm:p-6">
              <p className="text-xs font-medium text-white/85">
                Southern Expressway &amp; Coastal Circuit · Colombo to Galle in 95 Minutes
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Full-width mobile-friendly availability search strip */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-8 rounded-xl border border-[#E5E5E0] bg-white p-4 sm:p-5 dark:border-[#262C33] dark:bg-[#15191C] space-y-3"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-2">
            <label
              htmlFor="hero-pickup-hub"
              className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5"
            >
              <MapPin className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" />
              <span>Pickup Hub</span>
            </label>
            <select
              id="hero-pickup-hub"
              value={locationCode}
              onChange={(e) => setLocationCode(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2.5 text-sm text-[#111315] focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
            >
              <option value="">All Sri Lanka Hubs</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.code}>
                  {loc.city} · {loc.code}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" />
              <span>Pickup Date &amp; Time</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Search pickup date"
                min={todayDateStr}
                required
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-2 text-xs sm:text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] focus:outline-none"
              />
              <select
                aria-label="Search pickup time"
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-2 text-xs sm:text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] focus:outline-none"
              >
                {TIME_SLOTS_30M.map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lg:col-span-3">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" />
              <span>Return Date &amp; Time</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Search return date"
                min={pickupDate || todayDateStr}
                required
                value={dropoffDate}
                onChange={(e) => setDropoffDate(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-2 text-xs sm:text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] focus:outline-none"
              />
              <select
                aria-label="Search return time"
                value={dropoffTime}
                onChange={(e) => setDropoffTime(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-2 text-xs sm:text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] focus:outline-none"
              >
                {TIME_SLOTS_30M.map((slot) => (
                  <option key={slot.value} value={slot.value}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="hero-vehicle-class"
              className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5"
            >
              Vehicle Class
            </label>
            <select
              id="hero-vehicle-class"
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2.5 text-sm text-[#111315] focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] focus:outline-none"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 lg:col-span-2">
            <button
              type="submit"
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#111315] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0F5E4D] dark:bg-[#0F5E4D] dark:hover:bg-[#14745F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-4 w-4" />
              <span>Check Availability</span>
            </button>
          </div>
        </div>

        {searchError && (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{searchError}</span>
          </p>
        )}
      </form>
    </section>
  );
}
