import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FLEET_FILTERS,
  filterFleetVehicles,
  getAvailableSeatCounts,
  hasActiveFleetFilters,
} from '../src/lib/fleetFilters.ts';
import type { FuelType, TransmissionType } from '../src/server/types.ts';

interface TestVehicle {
  id: string;
  fuelType: FuelType;
  transmission: TransmissionType;
  seats: number;
}

const SAMPLE_FLEET: TestVehicle[] = [
  { id: 'defender', fuelType: 'DIESEL', transmission: 'AUTOMATIC', seats: 7 },
  { id: 'lucid', fuelType: 'ELECTRIC', transmission: 'AUTOMATIC', seats: 5 },
  { id: 'lexus', fuelType: 'HYBRID', transmission: 'AUTOMATIC', seats: 5 },
  { id: 'vclass', fuelType: 'DIESEL', transmission: 'AUTOMATIC', seats: 8 },
  { id: 'vespa', fuelType: 'PETROL', transmission: 'AUTOMATIC', seats: 2 },
  { id: 'hilux-manual', fuelType: 'DIESEL', transmission: 'MANUAL', seats: 5 },
];

describe('FleetGrid client-side refinement filters', () => {
  it('returns all vehicles when default filters are active', () => {
    assert.equal(hasActiveFleetFilters(DEFAULT_FLEET_FILTERS), false);
    const result = filterFleetVehicles(SAMPLE_FLEET, DEFAULT_FLEET_FILTERS);
    assert.equal(result.length, SAMPLE_FLEET.length);
  });

  it('filters vehicles by fuel type', () => {
    const result = filterFleetVehicles(SAMPLE_FLEET, {
      ...DEFAULT_FLEET_FILTERS,
      fuelType: 'DIESEL',
    });
    assert.deepEqual(
      result.map((v) => v.id),
      ['defender', 'vclass', 'hilux-manual']
    );
  });

  it('filters vehicles by transmission', () => {
    const result = filterFleetVehicles(SAMPLE_FLEET, {
      ...DEFAULT_FLEET_FILTERS,
      transmission: 'MANUAL',
    });
    assert.deepEqual(
      result.map((v) => v.id),
      ['hilux-manual']
    );
  });

  it('filters vehicles by number of seats', () => {
    const result = filterFleetVehicles(SAMPLE_FLEET, {
      ...DEFAULT_FLEET_FILTERS,
      seats: '5',
    });
    assert.deepEqual(
      result.map((v) => v.id),
      ['lucid', 'lexus', 'hilux-manual']
    );
  });

  it('combines fuel type, transmission, and number of seats simultaneously', () => {
    const filters = {
      fuelType: 'DIESEL' as const,
      transmission: 'AUTOMATIC' as const,
      seats: '7',
    };
    assert.equal(hasActiveFleetFilters(filters), true);
    const result = filterFleetVehicles(SAMPLE_FLEET, filters);
    assert.deepEqual(
      result.map((v) => v.id),
      ['defender']
    );
  });

  it('extracts sorted distinct seat counts and preserves the active seat selection if absent from current results', () => {
    assert.deepEqual(getAvailableSeatCounts(SAMPLE_FLEET, 'ALL'), [2, 5, 7, 8]);
    assert.deepEqual(
      getAvailableSeatCounts([{ seats: 5 }], '7'),
      [5, 7]
    );
  });
});
