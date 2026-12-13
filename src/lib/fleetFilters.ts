import type { FuelType, TransmissionType, VehicleRecord } from '../server/types.ts';

export type FuelFilterValue = 'ALL' | FuelType;
export type TransmissionFilterValue = 'ALL' | TransmissionType;
export type SeatsFilterValue = 'ALL' | string;

export interface FleetFilterState {
  fuelType: FuelFilterValue;
  transmission: TransmissionFilterValue;
  seats: SeatsFilterValue;
}

export const DEFAULT_FLEET_FILTERS: FleetFilterState = {
  fuelType: 'ALL',
  transmission: 'ALL',
  seats: 'ALL',
};

export const FUEL_TYPE_OPTIONS: ReadonlyArray<{ value: FuelType; label: string }> = [
  { value: 'PETROL', label: 'Petrol' },
  { value: 'DIESEL', label: 'Diesel' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ELECTRIC', label: 'Electric' },
];

export const TRANSMISSION_OPTIONS: ReadonlyArray<{ value: TransmissionType; label: string }> = [
  { value: 'AUTOMATIC', label: 'Automatic' },
  { value: 'MANUAL', label: 'Manual' },
];

export function formatEnumLabel(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

export function getAvailableSeatCounts(
  vehicles: ReadonlyArray<Pick<VehicleRecord, 'seats'>>,
  selectedSeats: SeatsFilterValue
): number[] {
  const counts = new Set<number>();
  for (const vehicle of vehicles) {
    if (Number.isInteger(vehicle.seats) && vehicle.seats > 0) {
      counts.add(vehicle.seats);
    }
  }
  if (selectedSeats !== 'ALL') {
    const parsed = Number(selectedSeats);
    if (Number.isInteger(parsed) && parsed > 0) {
      counts.add(parsed);
    }
  }
  return Array.from(counts).sort((a, b) => a - b);
}

export function hasActiveFleetFilters(filters: FleetFilterState): boolean {
  return (
    filters.fuelType !== 'ALL' ||
    filters.transmission !== 'ALL' ||
    filters.seats !== 'ALL'
  );
}

export function filterFleetVehicles<T extends Pick<VehicleRecord, 'fuelType' | 'transmission' | 'seats'>>(
  vehicles: ReadonlyArray<T>,
  filters: FleetFilterState
): T[] {
  const targetSeats = filters.seats !== 'ALL' ? Number(filters.seats) : null;

  return vehicles.filter((vehicle) => {
    if (filters.fuelType !== 'ALL' && vehicle.fuelType !== filters.fuelType) {
      return false;
    }
    if (filters.transmission !== 'ALL' && vehicle.transmission !== filters.transmission) {
      return false;
    }
    if (targetSeats !== null && Number.isFinite(targetSeats) && vehicle.seats !== targetSeats) {
      return false;
    }
    return true;
  });
}
