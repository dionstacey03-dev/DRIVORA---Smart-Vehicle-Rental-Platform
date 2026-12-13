import { useMemo, useState } from 'react';
import { Car } from 'lucide-react';
import type { CategoryRecord, VehicleRecord } from '../server/types.ts';
import { useI18n } from '../lib/i18n.tsx';
import { useCurrency } from '../lib/currency.tsx';
import {
  DEFAULT_FLEET_FILTERS,
  FUEL_TYPE_OPTIONS,
  TRANSMISSION_OPTIONS,
  filterFleetVehicles,
  formatEnumLabel,
  getAvailableSeatCounts,
  hasActiveFleetFilters,
  type FleetFilterState,
  type FuelFilterValue,
  type SeatsFilterValue,
  type TransmissionFilterValue,
} from '../lib/fleetFilters.ts';
import { SkeletonBlock, SkeletonPulse } from './Skeleton.tsx';

export type FleetVehicleItem = VehicleRecord & { isAvailableForWindow?: boolean };

interface FleetGridProps {
  vehicles: FleetVehicleItem[];
  categories: CategoryRecord[];
  activeCategory: string;
  onSelectCategory: (slug: string) => void;
  onSelectVehicle: (vehicle: FleetVehicleItem) => void;
  availabilityActive: boolean;
  loading: boolean;
}

function VehicleImage({ vehicle }: { vehicle: FleetVehicleItem }) {
  const [failed, setFailed] = useState(false);
  const primary = vehicle.images.find((i) => i.isPrimary) ?? vehicle.images[0];

  if (!primary?.url || failed) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center bg-gradient-to-br from-[#EFEFEA] to-[#E2E2DC] text-[#525860] dark:from-[#1B2025] dark:to-[#242B32] dark:text-[#A3AAB2]">
        <Car className="h-8 w-8 mb-2" />
        <span className="text-xs font-medium">{vehicle.make} {vehicle.model}</span>
      </div>
    );
  }

  return (
    <img
      src={primary.url}
      alt={primary.altText}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="aspect-[4/3] w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
    />
  );
}

const SELECT_CONTROL_CLASSES =
  'h-10 rounded-lg border border-[#D9D9D3] bg-white px-3 text-xs font-medium text-[#111315] transition-colors focus:border-[#0F5E4D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E4D]/25 dark:border-[#2C333B] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus-visible:ring-[#34C69F]/25 cursor-pointer';

export function FleetGrid({
  vehicles,
  categories,
  activeCategory,
  onSelectCategory,
  onSelectVehicle,
  availabilityActive,
  loading,
}: FleetGridProps) {
  const { t } = useI18n();
  const { formatDisplayAmount } = useCurrency();
  const [filters, setFilters] = useState<FleetFilterState>(DEFAULT_FLEET_FILTERS);

  const availableSeatCounts = useMemo(
    () => getAvailableSeatCounts(vehicles, filters.seats),
    [vehicles, filters.seats]
  );

  const filteredVehicles = useMemo(
    () => filterFleetVehicles(vehicles, filters),
    [vehicles, filters]
  );

  const filtersActive = hasActiveFleetFilters(filters);

  function resetAttributeFilters() {
    setFilters(DEFAULT_FLEET_FILTERS);
  }

  function resetAllFilters() {
    setFilters(DEFAULT_FLEET_FILTERS);
    if (activeCategory !== '') {
      onSelectCategory('');
    }
  }

  return (
    <section id="fleet-section" className="mx-auto max-w-[1280px] px-6 py-12 border-t border-[#E5E5E0] dark:border-[#262C33]">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2] md:text-3xl">
            {t('fleet.title', 'Curated Sri Lanka Fleet')}
          </h2>
          <p className="mt-1.5 text-sm text-[#525860] dark:text-[#A3AAB2]">
            {availabilityActive
              ? 'Showing real-time reservation availability for your selected dates.'
              : 'Inspected before every handover with full island roadside coverage.'}
          </p>
        </div>

        {/* Interactive segmented category filter buttons */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFEFEA] dark:bg-[#1B2025] p-1">
          <button
            type="button"
            onClick={() => onSelectCategory('')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeCategory === ''
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            All Fleet
          </button>
          {loading && categories.length === 0
            ? [1, 2, 3, 4].map((idx) => (
                <SkeletonPulse key={idx} tone="strong" className="h-7 w-24 rounded-md" />
              ))
            : categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.slug)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCategory === cat.slug
                      ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                      : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
        </div>
      </div>

      {/* Client-side refinement controls: fuel type, transmission, number of seats */}
      <div
        aria-label="Refine search results"
        className="mt-6 flex flex-col gap-3 border-y border-[#E5E5E0] dark:border-[#262C33] py-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="fleet-filter-fuel"
              className="text-xs font-medium text-[#525860] dark:text-[#A3AAB2] whitespace-nowrap"
            >
              Fuel type
            </label>
            <select
              id="fleet-filter-fuel"
              value={filters.fuelType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  fuelType: e.target.value as FuelFilterValue,
                }))
              }
              className={SELECT_CONTROL_CLASSES}
            >
              <option value="ALL">All fuels</option>
              {FUEL_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="fleet-filter-transmission"
              className="text-xs font-medium text-[#525860] dark:text-[#A3AAB2] whitespace-nowrap"
            >
              Transmission
            </label>
            <select
              id="fleet-filter-transmission"
              value={filters.transmission}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  transmission: e.target.value as TransmissionFilterValue,
                }))
              }
              className={SELECT_CONTROL_CLASSES}
            >
              <option value="ALL">All transmissions</option>
              {TRANSMISSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="fleet-filter-seats"
              className="text-xs font-medium text-[#525860] dark:text-[#A3AAB2] whitespace-nowrap"
            >
              Seats
            </label>
            <select
              id="fleet-filter-seats"
              value={filters.seats}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  seats: e.target.value as SeatsFilterValue,
                }))
              }
              className={SELECT_CONTROL_CLASSES}
            >
              <option value="ALL">Any seats</option>
              {availableSeatCounts.map((count) => (
                <option key={count} value={String(count)}>
                  {count} Seats
                </option>
              ))}
            </select>
          </div>

          {filtersActive && (
            <button
              type="button"
              onClick={resetAttributeFilters}
              className="h-10 rounded-lg border border-[#D9D9D3] bg-white px-3 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] transition-colors whitespace-nowrap shrink-0 cursor-pointer dark:border-[#2C333B] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242B]"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="text-xs text-[#525860] dark:text-[#A3AAB2] tabular-nums whitespace-nowrap">
          {loading ? (
            <SkeletonPulse className="h-4 w-32" />
          ) : (
            <span>
              Showing {filteredVehicles.length} of {vehicles.length}{' '}
              {vehicles.length === 1 ? 'vehicle' : 'vehicles'}
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading curated Sri Lanka fleet"
          className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <SkeletonBlock
              key={idx}
              className="flex flex-col overflow-hidden rounded-xl border border-[#E5E5E0] bg-white dark:border-[#262C33] dark:bg-[#15191C]"
            >
              <SkeletonPulse className="aspect-[4/3] w-full rounded-none" />
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <SkeletonPulse className="h-3.5 w-3/4" />
                  <SkeletonPulse tone="strong" className="mt-3 h-5 w-2/3" />
                  <SkeletonBlock lines={2} className="mt-2.5" />
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#EFEFEA] dark:border-[#20262C] pt-4">
                  <SkeletonPulse tone="strong" className="h-5 w-28" />
                  <SkeletonPulse className="h-3.5 w-24" />
                </div>
              </div>
            </SkeletonBlock>
          ))}
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#E5E5E0] bg-white p-10 text-center dark:border-[#262C33] dark:bg-[#15191C]">
          <p className="font-display text-lg font-semibold text-[#111315] dark:text-[#F3F4F2]">
            No vehicles matched your current filters
          </p>
          <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2]">
            {vehicles.length > 0 && filtersActive
              ? 'Adjust your fuel type, transmission, or seat selection to see available vehicles.'
              : 'Try selecting All Fleet or shifting your pickup location.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {vehicles.length > 0 && filtersActive && (
              <button
                type="button"
                onClick={resetAttributeFilters}
                className="rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear Attribute Filters
              </button>
            )}
            {(activeCategory !== '' || vehicles.length === 0) && (
              <button
                type="button"
                onClick={resetAllFilters}
                className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  vehicles.length > 0 && filtersActive
                    ? 'border border-[#D9D9D3] bg-white text-[#111315] hover:bg-[#EFEFEA] dark:border-[#2C333B] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242B]'
                    : 'bg-[#0F5E4D] text-white hover:bg-[#0A4538]'
                }`}
              >
                Reset Fleet Filter
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredVehicles.map((vehicle) => {
            const complianceBlocked = vehicle.complianceStatus === 'EXPIRED' || Boolean(vehicle.isAdminBlocked);
            const unavailable =
              complianceBlocked || vehicle.isAvailableForWindow === false || vehicle.status !== 'AVAILABLE';
            const displayPrice = formatDisplayAmount(vehicle.dailyRateLkr);
            return (
              <article
                key={vehicle.id}
                onClick={() => onSelectVehicle(vehicle)}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#E5E5E0] bg-white dark:border-[#262C33] dark:bg-[#15191C] transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="overflow-hidden bg-[#F3F3EF] dark:bg-[#1B2025]">
                  <VehicleImage vehicle={vehicle} />
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    {/* Zero-pill unboxed metadata with typographic separators */}
                    <div className="flex items-center gap-2 text-xs text-[#525860] dark:text-[#A3AAB2] truncate">
                      <span>{vehicle.category?.name ?? 'Fleet'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatEnumLabel(vehicle.fuelType)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatEnumLabel(vehicle.transmission)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{vehicle.seats} Seats</span>
                      <span aria-hidden="true">·</span>
                      <span>{vehicle.location?.city ?? 'Sri Lanka'}</span>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-semibold text-[#111315] dark:text-[#F3F4F2]">
                      {vehicle.make} {vehicle.model}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-sm text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
                      {vehicle.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#EFEFEA] dark:border-[#20262C] pt-4">
                    <div>
                      <span className="font-mono text-base font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                        {displayPrice.primary}
                      </span>
                      <span className="text-xs text-[#525860] dark:text-[#A3AAB2]"> / day</span>
                      {displayPrice.estimateSubtext && (
                        <p className="text-[10px] text-[#737982] dark:text-[#868F99] tabular-nums">
                          {displayPrice.estimateSubtext}
                        </p>
                      )}
                    </div>

                    <span
                      className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                        unavailable
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#0F5E4D] dark:text-[#34C69F]'
                      }`}
                    >
                      {complianceBlocked
                        ? 'Compliance Hold'
                        : unavailable
                          ? 'Reserved / Maintenance'
                          : 'Inspect & Reserve →'}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
