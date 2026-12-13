import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BadgeDollarSign,
  Building2,
  CalendarCheck2,
  Car,
  ClipboardCheck,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FileWarning,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareText,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Truck,
  UserCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  categorizeAdminQueues,
  filterAndSortAdminBookings,
  getOverdueHours,
  type AdminBookingQueuePreset,
  type AdminBookingSort,
} from '../lib/adminOperations.ts';
import { api, ApiClientError, setAuthToken } from '../lib/api.ts';
import { formatDateTime, formatLkr, statusColorClass, statusLabel } from '../lib/format.ts';
import { downloadRentalAgreementPdf } from '../lib/rentalAgreementPdf.ts';
import type {
  AuditLogRecord,
  AuthUser,
  BookingRecord,
  BookingStatus,
  CategoryRecord,
  LocationRecord,
  MaintenanceRecordDto,
  MaintenanceStatus,
  VehicleRecord,
  VehicleStatus,
} from '../server/types.ts';
import { BookingStatusBadge } from './BookingStatusBadge.tsx';
import { BookingTimeline } from './BookingTimeline.tsx';
import { RentalAgreementModal } from './RentalAgreementModal.tsx';
import { SkeletonBlock, SkeletonPulse } from './Skeleton.tsx';
import { AdminExpansionSections, type AdminSectionKey } from './AdminExpansionSections.tsx';

interface AdminConsoleProps {
  user: AuthUser | null;
  categories: CategoryRecord[];
  locations: LocationRecord[];
  onAuthenticated: (user: AuthUser) => void;
  onRequireAuth: () => void;
}

type OperationsQueueKey =
  | 'todaysPickups'
  | 'todaysReturns'
  | 'pendingReservations'
  | 'activeRentals'
  | 'overdueReturns'
  | 'vehiclesRequiringMaintenance';

export function AdminConsole({
  user,
  categories,
  locations,
  onAuthenticated,
  onRequireAuth,
}: AdminConsoleProps) {
  const [section, setSection] = useState<AdminSectionKey>('overview');
  const [activeQueue, setActiveQueue] = useState<OperationsQueueKey>('todaysPickups');
  const [bootstrapStatus, setBootstrapStatus] = useState<{
    adminClaimed: boolean;
    requiresSecret: boolean;
    bootstrapEnabled?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Admin claim form state
  const [claimName, setClaimName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimSecret, setClaimSecret] = useState('');

  // Dashboard data
  const [dashboard, setDashboard] = useState<{
    totalRevenueLkr: number;
    confirmedRevenueLkr: number;
    activeBookingsCount: number;
    totalBookingsCount: number;
    fleetTotal: number;
    fleetAvailable: number;
    fleetMaintenance: number;
    utilizationPercent: number;
    openMaintenanceCount: number;
    recentBookings: BookingRecord[];
    recentAuditLogs: AuditLogRecord[];
  } | null>(null);
  const [fleet, setFleet] = useState<VehicleRecord[]>([]);
  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceRecordDto[]>([]);

  // Search, filter & sort state for Reservations Ledger
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'ALL' | BookingStatus>('ALL');
  const [bookingQueuePreset, setBookingQueuePreset] = useState<AdminBookingQueuePreset>('ALL');
  const [bookingHubFilter, setBookingHubFilter] = useState('');
  const [bookingSort, setBookingSort] = useState<AdminBookingSort>('NEWEST');

  // Booking inspection & agreement modal
  const [inspectedBooking, setInspectedBooking] = useState<BookingRecord | null>(null);
  const [agreementBooking, setAgreementBooking] = useState<BookingRecord | null>(null);

  // New vehicle form
  const [newMake, setNewMake] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newVin, setNewVin] = useState('');
  const [newRate, setNewRate] = useState(28000);
  const [newDeposit, setNewDeposit] = useState(50000);
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newLocationId, setNewLocationId] = useState('');

  // New maintenance form
  const [maintVehicleId, setMaintVehicleId] = useState('');
  const [maintTitle, setMaintTitle] = useState('');
  const [maintServiceCenter, setMaintServiceCenter] = useState('');
  const [maintCost, setMaintCost] = useState(25000);
  const [maintOdometer, setMaintOdometer] = useState(15000);

  useEffect(() => {
    api
      .bootstrapStatus()
      .then(setBootstrapStatus)
      .catch(() => setBootstrapStatus(null));
  }, [user]);

  useEffect(() => {
    if (categories.length && !newCategoryId) setNewCategoryId(categories[0].id);
    if (locations.length && !newLocationId) setNewLocationId(locations[0].id);
  }, [categories, locations, newCategoryId, newLocationId]);

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    setLoading(true);
    setError(null);
    try {
      const [dash, fl, bks, mnt] = await Promise.all([
        api.adminDashboard(),
        api.adminFleet(),
        api.adminBookings(),
        api.adminMaintenance(),
      ]);
      setDashboard(dash);
      setFleet(fl);
      setAllBookings(bks);
      setMaintenance(mnt);
      if (fl.length && !maintVehicleId) setMaintVehicleId(fl[0].id);
      setInspectedBooking((prev) => (prev ? bks.find((b) => b.id === prev.id) ?? null : null));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load admin operations data.');
    } finally {
      setLoading(false);
    }
  }, [user, maintVehicleId]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const queues = useMemo(
    () => categorizeAdminQueues(allBookings, fleet, maintenance),
    [allBookings, fleet, maintenance]
  );

  const filteredBookings = useMemo(
    () =>
      filterAndSortAdminBookings(allBookings, {
        search: bookingSearch,
        statusFilter: bookingStatusFilter,
        queuePreset: bookingQueuePreset,
        locationId: bookingHubFilter,
        sort: bookingSort,
      }),
    [allBookings, bookingSearch, bookingStatusFilter, bookingQueuePreset, bookingHubFilter, bookingSort]
  );

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.bootstrapAdmin({
        fullName: claimName.trim(),
        email: claimEmail.trim(),
        password: claimPassword,
        bootstrapSecret: claimSecret.trim() || undefined,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      setBootstrapStatus({ adminClaimed: true, requiresSecret: false });
      setNotice('First administrator account claimed and locked.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Admin bootstrap failed.');
    }
  }

  if (bootstrapStatus && !bootstrapStatus.adminClaimed && (!user || user.role !== 'ADMIN')) {
    return (
      <section className="mx-auto max-w-[1280px] px-6 py-12">
        <div className="mx-auto max-w-lg rounded-xl border border-[#E5E5E0] bg-white p-8 dark:border-[#262C33] dark:bg-[#15191C]">
          <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">First-Run Operations Setup</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            Claim Primary Administrator Account
          </h1>
          <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
            No administrator exists yet in the database. Create the first verified operator account below; this setup route automatically locks once claimed.
          </p>
          {bootstrapStatus.bootstrapEnabled === false && (
            <div className="mt-4 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]">
              Production bootstrap requires <code className="font-mono font-semibold">ADMIN_BOOTSTRAP_SECRET</code> (12+ chars) in Vercel Environment Variables before claiming the first administrator.
            </div>
          )}

          <form onSubmit={handleClaimAdmin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                placeholder="Operations Director"
                className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
                placeholder="ops@drivora.lk"
                className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                Password (min 10 chars)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
              />
            </div>
            {bootstrapStatus.requiresSecret && (
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                  ADMIN_BOOTSTRAP_SECRET
                </label>
                <input
                  type="password"
                  required
                  value={claimSecret}
                  onChange={(e) => setClaimSecret(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
            >
              Claim &amp; Lock Administrator Access
            </button>
          </form>
        </div>
      </section>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <section className="mx-auto max-w-[1280px] px-6 py-16">
        <div className="mx-auto max-w-lg rounded-xl border border-[#E5E5E0] bg-white p-8 text-center dark:border-[#262C33] dark:bg-[#15191C]">
          <ShieldAlert className="mx-auto h-8 w-8 text-[#B45309] dark:text-[#FBBF24]" />
          <h1 className="mt-3 font-display text-2xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            Administrator Verification Required
          </h1>
          <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2]">
            Every fleet management, pricing, and booking audit endpoint is strictly protected on the server by verified administrator role checks.
          </p>
          {!user && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="mt-6 min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
            >
              Sign In as Administrator
            </button>
          )}
        </div>
      </section>
    );
  }

  async function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.adminCreateVehicle({
        plateNumber: newPlate.trim(),
        vin: newVin.trim(),
        make: newMake.trim(),
        model: newModel.trim(),
        year: 2025,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        luggageCapacity: 3,
        dailyRateLkr: Number(newRate),
        securityDepositLkr: Number(newDeposit),
        mileageKm: 5000,
        categoryId: newCategoryId,
        locationId: newLocationId,
        features: ['Apple CarPlay', 'Dual-Zone Climate', 'Reverse Camera'],
        description: `${newMake} ${newModel} prepared for Sri Lanka island touring.`,
      });
      setNewMake('');
      setNewModel('');
      setNewPlate('');
      setNewVin('');
      setNotice('Vehicle added to fleet.');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create vehicle.');
    }
  }

  async function handleVehicleStatus(vehicleId: string, status: VehicleStatus) {
    setBusyActionId(vehicleId);
    setError(null);
    setNotice(null);
    try {
      await api.adminUpdateVehicle(vehicleId, { status });
      setNotice(`Vehicle status updated to ${statusLabel(status)}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update vehicle status.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleVehicleImageUpload(vehicleId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.adminUploadVehicleImage(vehicleId, {
          filename: file.name,
          contentType: (file.type || 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp',
          dataBase64: String(reader.result),
          altText: file.name,
          isPrimary: true,
        });
        setNotice('Fleet image uploaded and attached.');
        await loadAdminData();
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Image upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleBookingStatusChange(bookingId: string, status: BookingStatus) {
    setBusyActionId(bookingId);
    setError(null);
    setNotice(null);
    try {
      if (status === 'CANCELLED') {
        const cancelled = await api.cancelBooking(bookingId, 'Cancelled by fleet operations');
        const hasRefund = (cancelled.refunds?.length ?? 0) > 0;
        setNotice(
          hasRefund
            ? `Booking ${cancelled.bookingCode} cancelled and refund recorded.`
            : `Booking ${cancelled.bookingCode} cancelled.`
        );
      } else {
        const updated = await api.adminUpdateBookingStatus(bookingId, status);
        setNotice(`Booking ${updated.bookingCode} moved to ${statusLabel(updated.status)}.`);
      }
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update booking.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCreateMaintenance(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.adminCreateMaintenance({
        vehicleId: maintVehicleId,
        title: maintTitle,
        description: 'Routine Sri Lanka inspection & preventative servicing.',
        serviceCenter: maintServiceCenter,
        costLkr: Number(maintCost),
        odometerKm: Number(maintOdometer),
        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
        status: 'IN_PROGRESS',
      });
      setMaintTitle('');
      setMaintServiceCenter('');
      setNotice('Maintenance work order logged.');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to log maintenance.');
    }
  }

  async function handleCompleteMaintenance(id: string, status: MaintenanceStatus) {
    setBusyActionId(id);
    setError(null);
    setNotice(null);
    try {
      await api.adminUpdateMaintenance(id, { status });
      setNotice(`Maintenance order marked ${statusLabel(status)}.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update maintenance.');
    } finally {
      setBusyActionId(null);
    }
  }

  function openLedgerPreset(preset: AdminBookingQueuePreset) {
    setBookingQueuePreset(preset);
    setBookingStatusFilter('ALL');
    setSection('bookings');
  }

  const queueTabs: Array<{
    key: OperationsQueueKey;
    label: string;
    count: number;
    preset?: AdminBookingQueuePreset;
    urgent?: boolean;
  }> = [
    { key: 'todaysPickups', label: "Today's Pickups", count: queues.todaysPickups.length, preset: 'TODAYS_PICKUPS' },
    { key: 'todaysReturns', label: "Today's Returns", count: queues.todaysReturns.length, preset: 'TODAYS_RETURNS' },
    { key: 'pendingReservations', label: 'Pending Holds', count: queues.pendingReservations.length, preset: 'PENDING' },
    { key: 'activeRentals', label: 'Active Rentals', count: queues.activeRentals.length, preset: 'ACTIVE' },
    {
      key: 'overdueReturns',
      label: 'Overdue Returns',
      count: queues.overdueReturns.length,
      preset: 'OVERDUE',
      urgent: queues.overdueReturns.length > 0,
    },
    {
      key: 'vehiclesRequiringMaintenance',
      label: 'Maintenance Queue',
      count: queues.vehiclesRequiringMaintenance.length,
    },
  ];

  const activeQueueBookings: BookingRecord[] =
    activeQueue === 'todaysPickups'
      ? queues.todaysPickups
      : activeQueue === 'todaysReturns'
        ? queues.todaysReturns
        : activeQueue === 'pendingReservations'
          ? queues.pendingReservations
          : activeQueue === 'activeRentals'
            ? queues.activeRentals
            : activeQueue === 'overdueReturns'
              ? queues.overdueReturns.map((item) => item.booking)
              : [];

  const activePreset = queueTabs.find((q) => q.key === activeQueue)?.preset;
  const hasBookingFilters = Boolean(
    bookingSearch.trim() ||
      bookingStatusFilter !== 'ALL' ||
      bookingQueuePreset !== 'ALL' ||
      bookingHubFilter ||
      bookingSort !== 'NEWEST'
  );
  const isOverlayOpen = Boolean(inspectedBooking || agreementBooking);

  return (
    <>
      <section className={`${isOverlayOpen ? 'no-print ' : ''}mx-auto max-w-[1400px] px-4 sm:px-6 py-8`}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Sidebar Navigation */}
          <aside className="lg:col-span-3 space-y-2">
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
              <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">Fleet Operations</p>
              <p className="mt-1 font-display text-base font-bold text-[#111315] dark:text-[#F3F4F2]">
                {user.fullName}
              </p>
              <p className="text-xs text-[#525860] dark:text-[#A3AAB2] truncate">{user.email}</p>

              <nav className="mt-5 space-y-1 max-h-[70vh] overflow-y-auto pr-1">
                {(
                  [
                    { id: 'overview' as const, label: 'Operations Overview', icon: LayoutDashboard },
                    { id: 'bookings' as const, label: `Reservations (${allBookings.length})`, icon: CalendarCheck2 },
                    { id: 'fleet' as const, label: `Fleet Inventory (${fleet.length})`, icon: Car },
                    { id: 'inspections' as const, label: 'Vehicle Inspections', icon: ClipboardCheck },
                    { id: 'handover' as const, label: 'Staged Handover', icon: KeyRound },
                    { id: 'deliveries' as const, label: 'Delivery & Dispatch', icon: Truck },
                    { id: 'verifications' as const, label: 'Driver Verification', icon: UserCheck },
                    { id: 'deposits' as const, label: 'Security Deposits', icon: Wallet },
                    { id: 'incidents' as const, label: 'Incident Reports', icon: ShieldAlert },
                    { id: 'roadside' as const, label: 'Roadside Assistance', icon: LifeBuoy },
                    { id: 'insurance' as const, label: 'Insurance Plans', icon: ShieldCheck },
                    { id: 'fines' as const, label: 'Traffic Fines', icon: FileWarning },
                    { id: 'maintenance' as const, label: 'Maintenance Logs', icon: Wrench },
                    { id: 'compliance' as const, label: 'Compliance & Docs', icon: FileCheck2 },
                    { id: 'analytics' as const, label: 'Revenue & BI Analytics', icon: TrendingUp },
                    { id: 'pricing' as const, label: 'Dynamic Pricing Rules', icon: BadgeDollarSign },
                    { id: 'rewards' as const, label: 'Loyalty & Rewards', icon: Award },
                    { id: 'reviews' as const, label: 'Reviews Moderation', icon: MessageSquareText },
                    { id: 'partners' as const, label: 'Vehicle Partners', icon: Building2 },
                    { id: 'settings' as const, label: 'Business Settings', icon: Settings },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111315] text-white dark:bg-[#0F5E4D]'
                          : 'text-[#525860] hover:bg-[#F3F3EF] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:bg-[#1E242A] dark:hover:text-[#F3F4F2]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          {/* Main Operations Workspace */}
          <div className="lg:col-span-9 space-y-6">
            {notice && (
              <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]">
                {notice}
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={loadAdminData}
                  className="inline-flex items-center gap-1.5 rounded-md border border-current px-3 py-1.5 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {loading && !dashboard ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((k) => (
                    <SkeletonBlock
                      key={k}
                      className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-2 dark:border-[#262C33] dark:bg-[#15191C]"
                    >
                      <SkeletonPulse className="h-3 w-28" />
                      <SkeletonPulse tone="strong" className="h-7 w-32" />
                    </SkeletonBlock>
                  ))}
                </div>
                <SkeletonBlock className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]">
                  <SkeletonPulse tone="strong" className="h-5 w-48" />
                  <SkeletonPulse className="h-12 w-full" />
                  <SkeletonPulse className="h-12 w-full" />
                </SkeletonBlock>
              </div>
            ) : null}

            {section === 'overview' && dashboard && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Confirmed Revenue</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                      {formatLkr(dashboard.confirmedRevenueLkr)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Active Reservations</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                      {dashboard.activeBookingsCount} / {dashboard.totalBookingsCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Fleet Utilization</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                      {dashboard.utilizationPercent}%
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Overdue / Maintenance</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                      {queues.overdueReturns.length} / {queues.vehiclesRequiringMaintenance.length}
                    </p>
                  </div>
                </div>

                {/* Inline Daily Operations Queues */}
                <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                        Live Dispatch &amp; Operations Queues
                      </h2>
                      <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
                        Process handovers, returns, pending holds, overdue alerts, and workshop vehicles directly inline.
                      </p>
                    </div>
                    {activePreset && (
                      <button
                        type="button"
                        onClick={() => openLedgerPreset(activePreset)}
                        className="rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#34C69F] dark:hover:bg-[#1B2025] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open in Full Ledger
                      </button>
                    )}
                  </div>

                  {/* Queue Selector Strip */}
                  <div className="flex flex-wrap gap-2 border-b border-[#EFEFEA] bg-[#F8F8F6] px-5 py-3 dark:border-[#20262C] dark:bg-[#1B2025]">
                    {queueTabs.map((qt) => {
                      const isActive = activeQueue === qt.key;
                      return (
                        <button
                          key={qt.key}
                          type="button"
                          onClick={() => setActiveQueue(qt.key)}
                          className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-[#111315] text-white dark:bg-[#0F5E4D]'
                              : qt.urgent
                                ? 'border border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]'
                                : 'border border-[#D4D4CE] bg-white text-[#525860] hover:text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
                          }`}
                        >
                          {qt.label} ({qt.count})
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Queue Rows */}
                  {activeQueue === 'vehiclesRequiringMaintenance' ? (
                    queues.vehiclesRequiringMaintenance.length === 0 ? (
                      <p className="px-5 py-8 text-center text-xs text-[#525860] dark:text-[#A3AAB2]">
                        No vehicles currently flagged for maintenance or open workshop orders.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                        {queues.vehiclesRequiringMaintenance.map(({ vehicle, openOrders }) => {
                          const isBusy = busyActionId === vehicle.id;
                          const primaryOrder = openOrders[0];
                          return (
                            <div
                              key={vehicle.id}
                              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div>
                                <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                                  {vehicle.year} {vehicle.make} {vehicle.model}{' '}
                                  <span className="font-mono text-[#525860] dark:text-[#A3AAB2]">
                                    ({vehicle.plateNumber})
                                  </span>
                                </p>
                                <p className="mt-0.5 text-xs text-[#525860] dark:text-[#A3AAB2]">
                                  Status:{' '}
                                  <span className={`font-semibold ${statusColorClass(vehicle.status)}`}>
                                    {statusLabel(vehicle.status)}
                                  </span>
                                  {primaryOrder ? ` · ${primaryOrder.title} (${primaryOrder.serviceCenter})` : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {primaryOrder && (
                                  <button
                                    type="button"
                                    disabled={busyActionId === primaryOrder.id}
                                    onClick={() => handleCompleteMaintenance(primaryOrder.id, 'COMPLETED')}
                                    className="min-h-[36px] rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                  >
                                    Complete Work Order
                                  </button>
                                )}
                                {vehicle.status !== 'AVAILABLE' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleVehicleStatus(vehicle.id, 'AVAILABLE')}
                                    className="min-h-[36px] rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] disabled:opacity-50 dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap cursor-pointer"
                                  >
                                    Mark Available
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : activeQueueBookings.length === 0 ? (
                    <p className="px-5 py-8 text-center text-xs text-[#525860] dark:text-[#A3AAB2]">
                      No bookings currently in this queue.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                      {activeQueueBookings.map((b) => {
                        const isBusy = busyActionId === b.id;
                        const overdueHrs = getOverdueHours(b);
                        return (
                          <div
                            key={b.id}
                            className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                                  {b.bookingCode}
                                </span>
                                <BookingStatusBadge status={b.status} size="sm" />
                                {overdueHrs > 0 && (
                                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#B91C1C] dark:text-[#F87171]">
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    Overdue {overdueHrs}h
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium text-[#111315] dark:text-[#F3F4F2]">
                                {b.user?.fullName || b.user?.email} —{' '}
                                {b.vehicle ? `${b.vehicle.make} ${b.vehicle.model} (${b.vehicle.plateNumber})` : b.vehicleId}
                              </p>
                              <p className="text-xs text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                                {formatDateTime(b.pickupAt)} → {formatDateTime(b.dropoffAt)} ·{' '}
                                {b.pickupLocation?.code ?? b.pickupLocationId} → {b.dropoffLocation?.code ?? b.dropoffLocationId}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {b.status === 'PENDING_PAYMENT' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleBookingStatusChange(b.id, 'CONFIRMED')}
                                  className="min-h-[36px] rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  Confirm Hold
                                </button>
                              )}
                              {b.status === 'CONFIRMED' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleBookingStatusChange(b.id, 'ACTIVE')}
                                  className="min-h-[36px] rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  Start Trip
                                </button>
                              )}
                              {b.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleBookingStatusChange(b.id, 'COMPLETED')}
                                  className="min-h-[36px] rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                >
                                  Complete Return
                                </button>
                              )}
                              {['PENDING_PAYMENT', 'CONFIRMED'].includes(b.status) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleBookingStatusChange(b.id, 'CANCELLED')}
                                  className="min-h-[36px] rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-50 dark:border-[#323A44] dark:text-[#FCA5A5] dark:hover:bg-[#450A0A]/45 whitespace-nowrap cursor-pointer"
                                >
                                  Cancel &amp; Refund
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setInspectedBooking(b)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Inspect</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Audit Trail */}
                <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4">
                    <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                      Recent Audit Trail
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E5E0] bg-[#F8F8F6] text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Timestamp</th>
                          <th className="px-4 py-3 font-medium">Actor</th>
                          <th className="px-4 py-3 font-medium">Action</th>
                          <th className="px-4 py-3 font-medium">Entity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                        {dashboard.recentAuditLogs.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-6 text-center text-[#525860] dark:text-[#A3AAB2]">
                              Audit events will appear as reservations and fleet actions occur.
                            </td>
                          </tr>
                        ) : (
                          dashboard.recentAuditLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#1B2025]">
                              <td className="px-4 py-3 font-mono text-[#525860] dark:text-[#A3AAB2] tabular-nums whitespace-nowrap">
                                {formatDateTime(log.createdAt)}
                              </td>
                              <td className="px-4 py-3 text-[#111315] dark:text-[#F3F4F2]">
                                {log.actorName || 'System'}
                              </td>
                              <td className="px-4 py-3 font-mono text-[#0F5E4D] dark:text-[#34C69F]">{log.action}</td>
                              <td className="px-4 py-3 font-mono text-[#525860] dark:text-[#A3AAB2]">
                                {log.entityType}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {section === 'fleet' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleAddVehicle}
                  className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]"
                >
                  <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                    Register New Vehicle
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      required
                      placeholder="Make (e.g. Toyota)"
                      value={newMake}
                      onChange={(e) => setNewMake(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      required
                      placeholder="Model (e.g. Land Cruiser Prado)"
                      value={newModel}
                      onChange={(e) => setNewModel(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      required
                      placeholder="Plate (e.g. WP CBL-5520)"
                      value={newPlate}
                      onChange={(e) => setNewPlate(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      required
                      placeholder="VIN / Chassis Code"
                      value={newVin}
                      onChange={(e) => setNewVin(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Daily Rate LKR"
                      value={newRate}
                      onChange={(e) => setNewRate(Number(e.target.value))}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Deposit LKR"
                      value={newDeposit}
                      onChange={(e) => setNewDeposit(Number(e.target.value))}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    />
                    <select
                      value={newCategoryId}
                      onChange={(e) => setNewCategoryId(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newLocationId}
                      onChange={(e) => setNewLocationId(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.city} ({l.code})
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                    >
                      Add to Fleet
                    </button>
                  </div>
                </form>

                <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E5E0] bg-[#F8F8F6] text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Vehicle</th>
                          <th className="px-4 py-3 font-medium">Plate</th>
                          <th className="px-4 py-3 font-medium">Hub</th>
                          <th className="px-4 py-3 font-medium text-right">Daily Rate</th>
                          <th className="px-4 py-3 font-medium">Compliance</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium">Blob Photo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                        {fleet.map((v) => (
                          <tr key={v.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#1B2025]">
                            <td className="px-4 py-3 font-medium text-[#111315] dark:text-[#F3F4F2]">
                              {v.make} {v.model}
                            </td>
                            <td className="px-4 py-3 font-mono text-[#525860] dark:text-[#A3AAB2]">{v.plateNumber}</td>
                            <td className="px-4 py-3 text-[#525860] dark:text-[#A3AAB2]">{v.location?.code}</td>
                            <td className="px-4 py-3 font-mono text-right text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                              {formatLkr(v.dailyRateLkr)}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className={`font-semibold ${statusColorClass(v.complianceStatus ?? 'VALID')}`}>
                                  {statusLabel(v.complianceStatus ?? 'VALID')}
                                </span>
                                <button
                                  type="button"
                                  disabled={busyActionId === v.id}
                                  onClick={async () => {
                                    setBusyActionId(v.id);
                                    try {
                                      await api.adminUpdateVehicle(v.id, {
                                        isAdminBlocked: !v.isAdminBlocked,
                                        blockReason: !v.isAdminBlocked ? 'Blocked by admin operations' : null,
                                      });
                                      setNotice(v.isAdminBlocked ? 'Vehicle unblocked.' : 'Vehicle booking-blocked.');
                                      await loadAdminData();
                                    } catch (err) {
                                      setError(err instanceof ApiClientError ? err.message : 'Failed to update block.');
                                    } finally {
                                      setBusyActionId(null);
                                    }
                                  }}
                                  className="text-[11px] font-medium text-[#0F5E4D] dark:text-[#34C69F] hover:underline cursor-pointer"
                                >
                                  {v.isAdminBlocked ? 'Unblock' : 'Block'}
                                </button>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                disabled={busyActionId === v.id}
                                value={v.status}
                                onChange={(e) => handleVehicleStatus(v.id, e.target.value as VehicleStatus)}
                                className={`rounded border border-[#D4D4CE] bg-white dark:border-[#323A44] dark:bg-[#1B2025] px-2 py-1 text-xs font-medium ${statusColorClass(v.status)}`}
                              >
                                <option value="AVAILABLE">Available</option>
                                <option value="MAINTENANCE">In Maintenance</option>
                                <option value="RETIRED">Retired</option>
                              </select>
                            </td>
                            <td className="px-4 py-3">
                              <label className="cursor-pointer text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F] hover:underline">
                                Upload Photo
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) => handleVehicleImageUpload(v.id, e)}
                                  className="sr-only"
                                />
                              </label>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {section === 'bookings' && (
              <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
                <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                      Reservations Ledger ({filteredBookings.length} of {allBookings.length})
                    </h2>
                    {hasBookingFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setBookingSearch('');
                          setBookingStatusFilter('ALL');
                          setBookingQueuePreset('ALL');
                          setBookingHubFilter('');
                          setBookingSort('NEWEST');
                        }}
                        className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F] hover:underline cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>

                  {/* Search, Filters & Sort Controls */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="relative lg:col-span-2">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#737982]" />
                      <input
                        type="search"
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                        placeholder="Search code, driver, vehicle, plate, hub..."
                        className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] pl-8 pr-3 py-1.5 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                      />
                    </div>

                    <select
                      aria-label="Filter by operational queue"
                      value={bookingQueuePreset}
                      onChange={(e) => setBookingQueuePreset(e.target.value as AdminBookingQueuePreset)}
                      className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      <option value="ALL">Queue: All Reservations</option>
                      <option value="TODAYS_PICKUPS">Queue: Today&apos;s Pickups</option>
                      <option value="TODAYS_RETURNS">Queue: Today&apos;s Returns</option>
                      <option value="PENDING">Queue: Pending Holds</option>
                      <option value="ACTIVE">Queue: Active Rentals</option>
                      <option value="OVERDUE">Queue: Overdue Returns</option>
                    </select>

                    <select
                      aria-label="Filter by booking status"
                      value={bookingStatusFilter}
                      onChange={(e) => setBookingStatusFilter(e.target.value as 'ALL' | BookingStatus)}
                      className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      <option value="ALL">Status: All</option>
                      <option value="PENDING_PAYMENT">Awaiting Payment</option>
                      <option value="CONFIRMED">Confirmed</option>
                      <option value="ACTIVE">On Trip</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="CANCELLED">Cancelled</option>
                    </select>

                    <select
                      aria-label="Sort reservations"
                      value={bookingSort}
                      onChange={(e) => setBookingSort(e.target.value as AdminBookingSort)}
                      className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      <option value="NEWEST">Sort: Newest Created</option>
                      <option value="PICKUP_ASC">Sort: Pickup Soonest</option>
                      <option value="DROPOFF_ASC">Sort: Return Soonest</option>
                      <option value="TOTAL_DESC">Sort: Highest Value</option>
                    </select>
                  </div>

                  {locations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#525860] dark:text-[#A3AAB2]">Hub:</span>
                      <button
                        type="button"
                        onClick={() => setBookingHubFilter('')}
                        className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                          bookingHubFilter === ''
                            ? 'bg-[#111315] text-white dark:bg-[#0F5E4D]'
                            : 'bg-[#EFEFEA] text-[#525860] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                        }`}
                      >
                        All Hubs
                      </button>
                      {locations.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() => setBookingHubFilter(loc.id)}
                          className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                            bookingHubFilter === loc.id
                              ? 'bg-[#111315] text-white dark:bg-[#0F5E4D]'
                              : 'bg-[#EFEFEA] text-[#525860] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                          }`}
                        >
                          {loc.code}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E5E5E0] bg-[#F8F8F6] text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Code</th>
                        <th className="px-4 py-3 font-medium">Customer</th>
                        <th className="px-4 py-3 font-medium">Vehicle</th>
                        <th className="px-4 py-3 font-medium">Window</th>
                        <th className="px-4 py-3 font-medium text-right">Total</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                      {filteredBookings.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#525860] dark:text-[#A3AAB2]">
                            {allBookings.length === 0
                              ? 'No bookings recorded yet.'
                              : 'No reservations match your active search or filters.'}
                          </td>
                        </tr>
                      ) : (
                        filteredBookings.map((b) => {
                          const overdueHrs = getOverdueHours(b);
                          const payment = b.payments?.[0];
                          return (
                            <tr key={b.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#1B2025]">
                              <td className="px-4 py-3 font-mono font-semibold text-[#111315] dark:text-[#F3F4F2] whitespace-nowrap">
                                {b.bookingCode}
                                {overdueHrs > 0 && (
                                  <span className="block text-[10px] text-[#B91C1C] dark:text-[#F87171]">
                                    Overdue {overdueHrs}h
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-[#111315] dark:text-[#F3F4F2]">
                                {b.user?.fullName || b.user?.email}
                              </td>
                              <td className="px-4 py-3 text-[#525860] dark:text-[#A3AAB2]">
                                {b.vehicle ? `${b.vehicle.make} ${b.vehicle.model}` : b.vehicleId}
                              </td>
                              <td className="px-4 py-3 text-[#525860] dark:text-[#A3AAB2] tabular-nums whitespace-nowrap">
                                {formatDateTime(b.pickupAt)} → {formatDateTime(b.dropoffAt)}
                              </td>
                              <td className="px-4 py-3 font-mono text-right text-[#111315] dark:text-[#F3F4F2] tabular-nums whitespace-nowrap">
                                <span>{formatLkr(b.totalAmountLkr)}</span>
                                <span className="block text-[10px] text-[#737982] dark:text-[#868F99]">
                                  {payment ? statusLabel(payment.status) : 'Unpaid'}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <BookingStatusBadge status={b.status} size="sm" />
                                  <select
                                    aria-label={`Change status for ${b.bookingCode}`}
                                    disabled={busyActionId === b.id}
                                    value={b.status}
                                    onChange={(e) => handleBookingStatusChange(b.id, e.target.value as BookingStatus)}
                                    className="rounded border border-[#D4D4CE] bg-white dark:border-[#323A44] dark:bg-[#1B2025] px-2 py-1 text-xs font-medium text-[#111315] dark:text-[#F3F4F2]"
                                  >
                                    <option value="PENDING_PAYMENT">Awaiting Payment</option>
                                    <option value="CONFIRMED">Confirmed</option>
                                    <option value="ACTIVE">On Trip</option>
                                    <option value="COMPLETED">Completed</option>
                                    <option value="CANCELLED">Cancelled</option>
                                  </select>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setInspectedBooking(b)}
                                  className="inline-flex items-center gap-1 rounded border border-[#D4D4CE] px-2.5 py-1 text-xs font-medium text-[#111315] hover:bg-white dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] cursor-pointer"
                                >
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                  <span>Inspect</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {section === 'maintenance' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateMaintenance}
                  className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]"
                >
                  <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                    Schedule / Log Vehicle Maintenance
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={maintVehicleId}
                      onChange={(e) => setMaintVehicleId(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      {fleet.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.make} {v.model} ({v.plateNumber})
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Service Title"
                      value={maintTitle}
                      onChange={(e) => setMaintTitle(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      required
                      placeholder="Service Center (e.g. Colombo Workshop)"
                      value={maintServiceCenter}
                      onChange={(e) => setMaintServiceCenter(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Cost LKR"
                      value={maintCost}
                      onChange={(e) => setMaintCost(Number(e.target.value))}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Odometer km"
                      value={maintOdometer}
                      onChange={(e) => setMaintOdometer(Number(e.target.value))}
                      className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                    >
                      Log Work Order
                    </button>
                  </div>
                </form>

                <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E5E5E0] bg-[#F8F8F6] text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
                        <tr>
                          <th className="px-4 py-3 font-medium">Vehicle</th>
                          <th className="px-4 py-3 font-medium">Work Order</th>
                          <th className="px-4 py-3 font-medium">Workshop</th>
                          <th className="px-4 py-3 font-medium text-right">Cost</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                        {maintenance.map((m) => (
                          <tr key={m.id} className="hover:bg-[#F8F8F6] dark:hover:bg-[#1B2025]">
                            <td className="px-4 py-3 font-medium text-[#111315] dark:text-[#F3F4F2]">{m.vehicleName}</td>
                            <td className="px-4 py-3 text-[#525860] dark:text-[#A3AAB2]">{m.title}</td>
                            <td className="px-4 py-3 text-[#525860] dark:text-[#A3AAB2]">{m.serviceCenter}</td>
                            <td className="px-4 py-3 font-mono text-right text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                              {formatLkr(m.costLkr)}
                            </td>
                            <td className="px-4 py-3">
                              <select
                                disabled={busyActionId === m.id}
                                value={m.status}
                                onChange={(e) =>
                                  handleCompleteMaintenance(m.id, e.target.value as MaintenanceStatus)
                                }
                                className={`rounded border border-[#D4D4CE] bg-white dark:border-[#323A44] dark:bg-[#1B2025] px-2 py-1 text-xs font-medium ${statusColorClass(m.status)}`}
                              >
                                <option value="SCHEDULED">Scheduled</option>
                                <option value="IN_PROGRESS">In Service</option>
                                <option value="COMPLETED">Completed</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {section !== 'overview' &&
              section !== 'bookings' &&
              section !== 'fleet' &&
              section !== 'maintenance' && (
                <AdminExpansionSections
                  section={section}
                  allBookings={allBookings}
                  fleet={fleet}
                  categories={categories}
                  locations={locations}
                  onNotify={(msg) => setNotice(msg)}
                  onError={(msg) => setError(msg)}
                  onRefreshCore={loadAdminData}
                />
              )}
          </div>
        </div>
      </section>

      {/* Admin Booking Inspection Modal */}
      {inspectedBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect reservation ${inspectedBooking.bookingCode}`}
          className="no-print fixed inset-0 z-50 overflow-y-auto bg-black/55 dark:bg-black/75 p-0 sm:p-4 md:p-8"
        >
          <div className="mx-auto max-w-3xl sm:rounded-xl border border-[#E5E5E0] bg-white p-5 sm:p-6 space-y-5 dark:border-[#262C33] dark:bg-[#15191C] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E5E5E0] dark:border-[#262C33] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {inspectedBooking.bookingCode}
                  </span>
                  <BookingStatusBadge status={inspectedBooking.status} size="sm" />
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                  {inspectedBooking.vehicle
                    ? `${inspectedBooking.vehicle.year} ${inspectedBooking.vehicle.make} ${inspectedBooking.vehicle.model}`
                    : inspectedBooking.vehicleId}
                </h3>
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
                  {inspectedBooking.user?.fullName || 'Account Holder'} ({inspectedBooking.user?.email})
                  {inspectedBooking.user?.phone ? ` · ${inspectedBooking.user.phone}` : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setInspectedBooking(null)}
                aria-label="Close inspection panel"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[#D4D4CE] text-[#525860] hover:text-[#111315] dark:border-[#323A44] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-3.5 space-y-1 dark:border-[#262C33] dark:bg-[#1B2025]">
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Route &amp; Schedule</p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">
                  Pickup: {inspectedBooking.pickupLocation?.name} ({formatDateTime(inspectedBooking.pickupAt)})
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">
                  Return: {inspectedBooking.dropoffLocation?.name} ({formatDateTime(inspectedBooking.dropoffAt)})
                </p>
                {inspectedBooking.notes && (
                  <p className="text-[#111315] dark:text-[#F3F4F2] pt-1">Notes: {inspectedBooking.notes}</p>
                )}
              </div>

              <div className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-3.5 space-y-1 dark:border-[#262C33] dark:bg-[#1B2025]">
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Ledger Totals</p>
                <p className="font-mono text-sm font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                  {formatLkr(inspectedBooking.totalAmountLkr)}
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                  Deposit: {formatLkr(inspectedBooking.depositAmountLkr)}
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">
                  Payment:{' '}
                  {inspectedBooking.payments?.[0]
                    ? `${statusLabel(inspectedBooking.payments[0].status)} (${inspectedBooking.payments[0].method})`
                    : 'Pending'}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-[#E5E5E0] p-4 dark:border-[#262C33]">
              <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] mb-3">
                Verified Booking Timeline
              </p>
              <BookingTimeline booking={inspectedBooking} compact />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E0] dark:border-[#262C33] pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAgreementBooking(inspectedBooking)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Preview Agreement</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadRentalAgreementPdf(inspectedBooking)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download PDF</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {inspectedBooking.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    disabled={busyActionId === inspectedBooking.id}
                    onClick={() => handleBookingStatusChange(inspectedBooking.id, 'ACTIVE')}
                    className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
                  >
                    Start Trip
                  </button>
                )}
                {inspectedBooking.status === 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={busyActionId === inspectedBooking.id}
                    onClick={() => handleBookingStatusChange(inspectedBooking.id, 'COMPLETED')}
                    className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
                  >
                    Complete Return
                  </button>
                )}
                {['PENDING_PAYMENT', 'CONFIRMED'].includes(inspectedBooking.status) && (
                  <button
                    type="button"
                    disabled={busyActionId === inspectedBooking.id}
                    onClick={() => handleBookingStatusChange(inspectedBooking.id, 'CANCELLED')}
                    className="min-h-[38px] rounded-lg border border-[#FCA5A5] px-3.5 py-1.5 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-50 dark:border-[#7F1D1D] dark:text-[#FCA5A5] dark:hover:bg-[#450A0A]/45 cursor-pointer"
                  >
                    Cancel &amp; Refund
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <RentalAgreementModal booking={agreementBooking} onClose={() => setAgreementBooking(null)} />
    </>
  );
}
