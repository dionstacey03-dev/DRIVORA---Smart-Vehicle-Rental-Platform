import type {
  BookingRecord,
  BookingStatus,
  MaintenanceRecordDto,
  VehicleRecord,
} from '../server/types.ts';

export type AdminBookingQueuePreset =
  | 'ALL'
  | 'TODAYS_PICKUPS'
  | 'TODAYS_RETURNS'
  | 'PENDING'
  | 'ACTIVE'
  | 'OVERDUE';

export type AdminBookingSort = 'NEWEST' | 'PICKUP_ASC' | 'DROPOFF_ASC' | 'TOTAL_DESC';

export interface OverdueBookingItem {
  booking: BookingRecord;
  overdueHours: number;
}

export interface AdminOperationalQueues {
  todaysPickups: BookingRecord[];
  todaysReturns: BookingRecord[];
  pendingReservations: BookingRecord[];
  activeRentals: BookingRecord[];
  overdueReturns: OverdueBookingItem[];
  vehiclesRequiringMaintenance: Array<{
    vehicle: VehicleRecord;
    openOrders: MaintenanceRecordDto[];
  }>;
}

function toLocalDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isSameLocalDay(iso: string, reference: Date): boolean {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return toLocalDayKey(parsed) === toLocalDayKey(reference);
}

export function getOverdueHours(booking: BookingRecord, now: Date = new Date()): number {
  if (booking.status !== 'ACTIVE') return 0;
  const dropoffMs = new Date(booking.dropoffAt).getTime();
  if (!Number.isFinite(dropoffMs) || dropoffMs >= now.getTime()) return 0;
  return Math.max(1, Math.ceil((now.getTime() - dropoffMs) / (1000 * 60 * 60)));
}

export function categorizeAdminQueues(
  bookings: ReadonlyArray<BookingRecord>,
  fleet: ReadonlyArray<VehicleRecord>,
  maintenance: ReadonlyArray<MaintenanceRecordDto>,
  now: Date = new Date()
): AdminOperationalQueues {
  const todaysPickups = bookings
    .filter(
      (b) =>
        b.status !== 'CANCELLED' &&
        b.status !== 'COMPLETED' &&
        isSameLocalDay(b.pickupAt, now)
    )
    .sort((a, b) => new Date(a.pickupAt).getTime() - new Date(b.pickupAt).getTime());

  const todaysReturns = bookings
    .filter(
      (b) =>
        (b.status === 'ACTIVE' || b.status === 'CONFIRMED') &&
        isSameLocalDay(b.dropoffAt, now)
    )
    .sort((a, b) => new Date(a.dropoffAt).getTime() - new Date(b.dropoffAt).getTime());

  const pendingReservations = bookings
    .filter((b) => b.status === 'PENDING_PAYMENT')
    .sort((a, b) => new Date(a.pickupAt).getTime() - new Date(b.pickupAt).getTime());

  const activeRentals = bookings
    .filter((b) => b.status === 'ACTIVE')
    .sort((a, b) => new Date(a.dropoffAt).getTime() - new Date(b.dropoffAt).getTime());

  const overdueReturns = bookings
    .map((b) => ({ booking: b, overdueHours: getOverdueHours(b, now) }))
    .filter((item) => item.overdueHours > 0)
    .sort((a, b) => b.overdueHours - a.overdueHours);

  const openMaintByVehicle = new Map<string, MaintenanceRecordDto[]>();
  for (const m of maintenance) {
    if (m.status !== 'COMPLETED') {
      const list = openMaintByVehicle.get(m.vehicleId) ?? [];
      list.push(m);
      openMaintByVehicle.set(m.vehicleId, list);
    }
  }

  const vehiclesRequiringMaintenance = fleet
    .filter((v) => v.status === 'MAINTENANCE' || openMaintByVehicle.has(v.id))
    .map((v) => ({
      vehicle: v,
      openOrders: openMaintByVehicle.get(v.id) ?? [],
    }));

  return {
    todaysPickups,
    todaysReturns,
    pendingReservations,
    activeRentals,
    overdueReturns,
    vehiclesRequiringMaintenance,
  };
}

export function filterAndSortAdminBookings(
  bookings: ReadonlyArray<BookingRecord>,
  options: {
    search: string;
    statusFilter: 'ALL' | BookingStatus;
    queuePreset: AdminBookingQueuePreset;
    locationId: string;
    sort: AdminBookingSort;
    now?: Date;
  }
): BookingRecord[] {
  const now = options.now ?? new Date();
  const q = options.search.trim().toLowerCase();

  const filtered = bookings.filter((b) => {
    if (options.statusFilter !== 'ALL' && b.status !== options.statusFilter) {
      return false;
    }

    if (options.locationId && b.pickupLocationId !== options.locationId && b.dropoffLocationId !== options.locationId) {
      return false;
    }

    switch (options.queuePreset) {
      case 'TODAYS_PICKUPS':
        if (b.status === 'CANCELLED' || b.status === 'COMPLETED' || !isSameLocalDay(b.pickupAt, now)) {
          return false;
        }
        break;
      case 'TODAYS_RETURNS':
        if ((b.status !== 'ACTIVE' && b.status !== 'CONFIRMED') || !isSameLocalDay(b.dropoffAt, now)) {
          return false;
        }
        break;
      case 'PENDING':
        if (b.status !== 'PENDING_PAYMENT') return false;
        break;
      case 'ACTIVE':
        if (b.status !== 'ACTIVE') return false;
        break;
      case 'OVERDUE':
        if (getOverdueHours(b, now) <= 0) return false;
        break;
      default:
        break;
    }

    if (q) {
      const hay = [
        b.bookingCode,
        b.user?.fullName ?? '',
        b.user?.email ?? '',
        b.vehicle?.make ?? '',
        b.vehicle?.model ?? '',
        b.vehicle?.plateNumber ?? '',
        b.pickupLocation?.name ?? '',
        b.pickupLocation?.code ?? '',
        b.dropoffLocation?.name ?? '',
        b.dropoffLocation?.code ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (options.sort) {
      case 'PICKUP_ASC':
        return new Date(a.pickupAt).getTime() - new Date(b.pickupAt).getTime();
      case 'DROPOFF_ASC':
        return new Date(a.dropoffAt).getTime() - new Date(b.dropoffAt).getTime();
      case 'TOTAL_DESC':
        return b.totalAmountLkr - a.totalAmountLkr;
      case 'NEWEST':
      default:
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
  });
}
