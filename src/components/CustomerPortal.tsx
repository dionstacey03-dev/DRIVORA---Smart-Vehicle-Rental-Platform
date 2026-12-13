import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Download,
  FileCheck2,
  FileText,
  Printer,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { submitPayHereCheckout } from '../lib/payhereCheckout.ts';
import { useI18n, type SupportedLanguage } from '../lib/i18n.tsx';
import {
  formatDateTime,
  formatLkr,
  notificationTypeLabel,
  statusColorClass,
  statusLabel,
} from '../lib/format.ts';
import { downloadRentalAgreementHtml } from '../lib/rentalAgreementHtml.ts';
import { downloadRentalAgreementPdf } from '../lib/rentalAgreementPdf.ts';
import { formatRentalDuration } from '../lib/rentalPolicies.ts';
import type {
  AdditionalDriverEntry,
  AuthUser,
  BookingRecord,
  CustomerProfileRecord,
  DeliveryScheduleRecord,
  DepositRecordDto,
  HandoverRecordDto,
  IncidentReportRecord,
  InsuranceBusinessConfig,
  LoyaltyAccountRecord,
  NotificationRecord,
  RoadsideAssistanceRecord,
  RoadsideBusinessConfig,
  SavedItineraryRecord,
  TrafficFineRecord,
  VehicleInspectionRecord,
} from '../server/types.ts';
import type { EligibilityChecklistConfig, LoyaltyConfig } from '../lib/domainClientTypes.ts';
import { BookingConfirmation } from './BookingConfirmation.tsx';
import { BookingStatusBadge } from './BookingStatusBadge.tsx';
import { BookingTimeline } from './BookingTimeline.tsx';
import { CustomerExpansionTabs } from './CustomerExpansionTabs.tsx';
import { PrivateAssetViewer } from './PrivateAssetViewer.tsx';
import { RentalAgreementModal } from './RentalAgreementModal.tsx';
import { SkeletonBlock, SkeletonPulse } from './Skeleton.tsx';
import { ThemePreferenceControl } from './ThemePreferenceControl.tsx';

interface CustomerPortalProps {
  user: AuthUser | null;
  focusedBookingId?: string | null;
  onClearFocusedBooking?: () => void;
  onExploreFleet?: () => void;
  onNotificationsUpdated?: (unreadCount: number) => void;
  onRequireAuth: () => void;
}

type CustomerTabKey =
  | 'bookings'
  | 'safety'
  | 'profile'
  | 'rewards'
  | 'itineraries'
  | 'fines'
  | 'notifications'
  | 'settings';

export function CustomerPortal({
  user,
  focusedBookingId,
  onClearFocusedBooking,
  onExploreFleet,
  onNotificationsUpdated,
  onRequireAuth,
}: CustomerPortalProps) {
  const { language, setLanguage, t } = useI18n();
  const [tab, setTab] = useState<CustomerTabKey>('bookings');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [profile, setProfile] = useState<CustomerProfileRecord | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  // Expansion datasets
  const [inspections, setInspections] = useState<VehicleInspectionRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRecordDto[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryScheduleRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecordDto[]>([]);
  const [incidents, setIncidents] = useState<IncidentReportRecord[]>([]);
  const [roadsideRequests, setRoadsideRequests] = useState<RoadsideAssistanceRecord[]>([]);
  const [roadsideConfig, setRoadsideConfig] = useState<RoadsideBusinessConfig | null>(null);
  const [insuranceConfig, setInsuranceConfig] = useState<InsuranceBusinessConfig | null>(null);
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccountRecord | null>(null);
  const [loyaltyConfig, setLoyaltyConfig] = useState<LoyaltyConfig | null>(null);
  const [itineraries, setItineraries] = useState<SavedItineraryRecord[]>([]);
  const [fines, setFines] = useState<TrafficFineRecord[]>([]);
  const [checklists, setChecklists] = useState<EligibilityChecklistConfig | null>(null);

  // Expanded details / confirmation / agreement / private asset overlays
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [confirmationBooking, setConfirmationBooking] = useState<BookingRecord | null>(null);
  const [agreementBooking, setAgreementBooking] = useState<BookingRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ apiPath: string; title: string } | null>(null);

  // Notifications filter & busy state
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [markingNotifId, setMarkingNotifId] = useState<string | null>(null);
  const [markingAllNotifs, setMarkingAllNotifs] = useState(false);

  // Multi-Doc KYC & Additional Drivers form
  const [nationalityType, setNationalityType] = useState<'SRI_LANKAN' | 'FOREIGN'>('SRI_LANKAN');
  const [nicOrPassport, setNicOrPassport] = useState('');
  const [driverLicenseNo, setDriverLicenseNo] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [additionalDrivers, setAdditionalDrivers] = useState<AdditionalDriverEntry[]>([]);
  const [addDrvName, setAddDrvName] = useState('');
  const [addDrvNationality, setAddDrvNationality] = useState<'SRI_LANKAN' | 'FOREIGN'>('SRI_LANKAN');
  const [addDrvNic, setAddDrvNic] = useState('');
  const [addDrvLicense, setAddDrvLicense] = useState('');

  // Verified 5-category review inline state
  const [reviewBookingId, setReviewBookingId] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [ratingCondition, setRatingCondition] = useState(5);
  const [ratingCleanliness, setRatingCleanliness] = useState(5);
  const [ratingPickup, setRatingPickup] = useState(5);
  const [ratingReturn, setRatingReturn] = useState(5);
  const [ratingCommunication, setRatingCommunication] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');

  const loadPortalData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [
        bk,
        prof,
        notifs,
        insps,
        dels,
        deps,
        incs,
        roads,
        roadCfg,
        insCfg,
        rewardsRes,
        itin,
        finesRes,
        checkRes,
      ] = await Promise.all([
        api.listMyBookings(),
        api.getCustomerProfile(),
        api.listNotifications(),
        api.listInspections().catch(() => []),
        api.listDeliveries().catch(() => []),
        api.listDeposits().catch(() => []),
        api.listIncidents().catch(() => []),
        api.listRoadside().catch(() => []),
        api.getRoadsideConfig().catch(() => null),
        api.getInsuranceConfig().catch(() => null),
        api.getRewardsMe().catch(() => null),
        api.listItineraries().catch(() => []),
        api.listTrafficFines().catch(() => []),
        api.getVerificationChecklists().catch(() => null),
      ]);

      setBookings(bk);
      setProfile(prof);
      setNotifications(notifs);
      setInspections(insps);
      setDeliveries(dels);
      setDeposits(deps);
      setIncidents(incs);
      setRoadsideRequests(roads);
      setRoadsideConfig(roadCfg);
      setInsuranceConfig(insCfg);
      if (rewardsRes) {
        setLoyaltyAccount(rewardsRes.account);
        setLoyaltyConfig(rewardsRes.config);
      }
      setItineraries(itin);
      setFines(finesRes);
      setChecklists(checkRes);

      if (bk.length > 0) {
        const handoverLists = await Promise.all(
          bk.slice(0, 10).map((item) => api.getBookingHandovers(item.id).catch(() => []))
        );
        setHandovers(handoverLists.flat());
      } else {
        setHandovers([]);
      }

      onNotificationsUpdated?.(notifs.filter((n) => !n.isRead).length);
      if (prof) {
        setNationalityType(prof.nationalityType ?? 'SRI_LANKAN');
        setNicOrPassport(prof.nicOrPassport ?? '');
        setDriverLicenseNo(prof.driverLicenseNo ?? '');
        setCity(prof.city ?? '');
        setAddress(prof.address ?? '');
        setEmergencyContact(prof.emergencyContact ?? '');
        setAdditionalDrivers(prof.additionalDrivers ?? []);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load your trips and account alerts.');
    } finally {
      setLoading(false);
    }
  }, [user, onNotificationsUpdated]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  useEffect(() => {
    if (focusedBookingId) {
      setTab('bookings');
      setExpandedBookingId(focusedBookingId);
    }
  }, [focusedBookingId]);

  if (!user) {
    return (
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 py-16">
        <div className="mx-auto max-w-lg rounded-xl border border-[#E5E5E0] bg-white p-8 text-center dark:border-[#262C33] dark:bg-[#15191C]">
          <h1 className="font-display text-2xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            Driver Trips &amp; KYC Portal
          </h1>
          <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2]">
            Sign in to view your active reservations, settle pending payments, download rental agreements, upload your driver license privately, or track alerts.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
          >
            Sign In to Continue
          </button>
        </div>
      </section>
    );
  }


  async function handleCancelBooking(bookingId: string) {
    if (busyBookingId) return;
    setBusyBookingId(bookingId);
    setError(null);
    setMessage(null);
    try {
      const cancelled = await api.cancelBooking(bookingId, 'Traveler cancelled via My Trips portal');
      const hasRefund = (cancelled.refunds?.length ?? 0) > 0;
      setMessage(
        hasRefund
          ? `Reservation ${cancelled.bookingCode} cancelled. Refund is pending provider processing.`
          : `Reservation ${cancelled.bookingCode} cancelled.`
      );
      await loadPortalData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to cancel reservation.');
    } finally {
      setBusyBookingId(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const updated = await api.updateCustomerProfile({
        nationalityType,
        nicOrPassport: nicOrPassport || undefined,
        driverLicenseNo: driverLicenseNo || undefined,
        city: city || undefined,
        address: address || undefined,
        emergencyContact: emergencyContact || undefined,
      });
      setProfile(updated);
      setMessage('Driver profile saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save driver profile.');
    }
  }

  async function handleAddAdditionalDriver(e: React.FormEvent) {
    e.preventDefault();
    if (!addDrvName.trim() || !addDrvNic.trim() || !addDrvLicense.trim()) return;
    setError(null);
    setMessage(null);
    const nextList: AdditionalDriverEntry[] = [
      ...additionalDrivers,
      {
        id: crypto.randomUUID(),
        fullName: addDrvName.trim(),
        nationalityType: addDrvNationality,
        nicOrPassport: addDrvNic.trim(),
        driverLicenseNo: addDrvLicense.trim(),
        licenseExpiry: null,
      },
    ];
    try {
      const updated = await api.updateAdditionalDrivers(nextList);
      setProfile(updated);
      setAdditionalDrivers(updated.additionalDrivers ?? nextList);
      setAddDrvName('');
      setAddDrvNic('');
      setAddDrvLicense('');
      setMessage('Additional authorized driver saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save additional driver.');
    }
  }

  async function handleRemoveAdditionalDriver(id: string) {
    setError(null);
    try {
      const nextList = additionalDrivers.filter((d) => d.id !== id);
      const updated = await api.updateAdditionalDrivers(nextList);
      setProfile(updated);
      setAdditionalDrivers(updated.additionalDrivers ?? nextList);
      setMessage('Additional driver removed.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove driver.');
    }
  }

  async function handleDocumentUpload(
    docCategory: 'LICENSE' | 'NIC' | 'PASSPORT',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setMessage(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api.uploadPrivateDocument({
          docCategory,
          filename: file.name,
          contentType: (file.type || 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf',
          dataBase64: String(reader.result),
        });
        setProfile(res.profile);
        setMessage(`Private ${docCategory} document stored securely (${res.storageProvider}).`);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Document upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewBookingId) return;
    setError(null);
    try {
      await api.createReview({
        bookingId: reviewBookingId,
        rating: reviewRating,
        ratingCondition,
        ratingCleanliness,
        ratingPickup,
        ratingReturn,
        ratingCommunication,
        title: reviewTitle,
        comment: reviewComment,
      });
      setReviewBookingId(null);
      setReviewTitle('');
      setReviewComment('');
      setMessage('Verified driver review published.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not publish review.');
    }
  }

  async function handleMarkRead(notificationId: string) {
    setMarkingNotifId(notificationId);
    setError(null);
    try {
      await api.markNotificationRead(notificationId);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n));
        onNotificationsUpdated?.(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to mark notification as read.');
    } finally {
      setMarkingNotifId(null);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAllNotifs(true);
    setError(null);
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onNotificationsUpdated?.(0);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to mark notifications as read.');
    } finally {
      setMarkingAllNotifs(false);
    }
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visibleNotifications = notifFilter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;
  const isOverlayOpen = Boolean(confirmationBooking || agreementBooking);

  return (
    <>
      <section className={`${isOverlayOpen ? 'no-print ' : ''}mx-auto max-w-[1280px] px-4 sm:px-6 py-8 sm:py-10`}>
        <div className="flex flex-col gap-4 border-b border-[#E5E5E0] dark:border-[#262C33] pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
              Customer Account · {user.email}
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]">
              {user.fullName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFEFEA] dark:bg-[#1B2025] p-1 self-start">
            {(
              [
                { id: 'bookings' as const, label: `Reservations (${bookings.length})` },
                { id: 'safety' as const, label: 'Handover & Safety' },
                { id: 'profile' as const, label: 'Verification & Drivers' },
                { id: 'rewards' as const, label: `Rewards (${loyaltyAccount?.pointsBalance ?? 0})` },
                { id: 'itineraries' as const, label: `Itineraries (${itineraries.length})` },
                { id: 'fines' as const, label: `Fines (${fines.length})` },
                { id: 'notifications' as const, label: `Notifications (${unreadCount})` },
                { id: 'settings' as const, label: t('nav.settings', 'Settings') },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                    : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {message && (
          <div className="mt-6 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]">
            {message}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={loadPortalData}
              className="inline-flex items-center gap-1.5 rounded-md border border-current px-3 py-1.5 font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="mt-8 space-y-4">
            {loading ? (
              <div className="space-y-4">
                {[0, 1].map((item) => (
                  <SkeletonBlock
                    key={item}
                    className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]"
                  >
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div className="space-y-2.5 flex-1">
                        <SkeletonPulse className="h-3.5 w-44" />
                        <SkeletonPulse tone="strong" className="h-6 w-64" />
                        <SkeletonPulse className="h-3.5 w-72" />
                      </div>
                      <div className="flex flex-col items-start md:items-end gap-2">
                        <SkeletonPulse tone="strong" className="h-6 w-28" />
                        <SkeletonPulse className="h-3 w-40" />
                      </div>
                    </div>
                  </SkeletonBlock>
                ))}
              </div>
            ) : bookings.length === 0 ? (
              <div className="rounded-xl border border-[#E5E5E0] bg-white p-10 text-center dark:border-[#262C33] dark:bg-[#15191C]">
                <p className="font-display text-lg font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  No reservations yet
                </p>
                <p className="mt-1 text-sm text-[#525860] dark:text-[#A3AAB2]">
                  Select any vehicle from the Sri Lanka fleet to calculate an instant LKR quote and lock dates.
                </p>
                {onExploreFleet && (
                  <button
                    type="button"
                    onClick={onExploreFleet}
                    className="mt-5 min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0A4538] cursor-pointer"
                  >
                    Browse Available Fleet
                  </button>
                )}
              </div>
            ) : (
              bookings.map((bk) => {
                const isExpanded = expandedBookingId === bk.id;
                const isBusy = busyBookingId === bk.id;
                const payment = bk.payments?.[0];
                const refund = bk.refunds?.[0];
                const duration = formatRentalDuration(bk.pickupAt, bk.dropoffAt);

                return (
                  <div
                    key={bk.id}
                    className={`rounded-xl border bg-white p-5 sm:p-6 dark:bg-[#15191C] transition-colors ${
                      focusedBookingId === bk.id
                        ? 'border-[#0F5E4D] dark:border-[#34C69F]'
                        : 'border-[#E5E5E0] dark:border-[#262C33]'
                    }`}
                  >
                    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                            {bk.bookingCode}
                          </span>
                          <BookingStatusBadge status={bk.status} size="sm" />
                          <span aria-hidden="true" className="text-[#525860] dark:text-[#A3AAB2]">·</span>
                          <span className="text-[#525860] dark:text-[#A3AAB2]">
                            {payment ? `Payment: ${statusLabel(payment.status)}` : 'Payment Pending'}
                          </span>
                          <span aria-hidden="true" className="text-[#525860] dark:text-[#A3AAB2]">·</span>
                          <span className="text-[#525860] dark:text-[#A3AAB2]">
                            {bk.driverOption === 'WITH_CHAUFFEUR' ? 'Chauffeur Included' : 'Self-Drive'}
                          </span>
                        </div>

                        <h3 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                          {bk.vehicle
                            ? `${bk.vehicle.year} ${bk.vehicle.make} ${bk.vehicle.model}`
                            : 'Vehicle Reservation'}
                        </h3>

                        <p className="text-xs text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                          {formatDateTime(bk.pickupAt)} → {formatDateTime(bk.dropoffAt)} ({duration.label})
                        </p>

                        <p className="text-xs text-[#737982] dark:text-[#868F99]">
                          Pickup: {bk.pickupLocation?.name ?? bk.pickupLocationId} · Return:{' '}
                          {bk.dropoffLocation?.name ?? bk.dropoffLocationId}
                        </p>
                      </div>

                      <div className="flex flex-col items-start gap-3 md:items-end">
                        <div className="text-left md:text-right">
                          <p className="font-mono text-lg font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(bk.totalAmountLkr)}
                          </p>
                          <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                            Refundable deposit: {formatLkr(bk.depositAmountLkr)}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {bk.status === 'PENDING_PAYMENT' && (
                            <>
                              <span className="max-w-[220px] text-[11px] leading-4 text-amber-700 dark:text-amber-300">
                                Awaiting verified PayHere payment
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  if (busyBookingId) return;
                                  setBusyBookingId(bk.id);
                                  setError(null);
                                  try {
                                    const checkout = await api.createPayHereCheckout(bk.id);
                                    submitPayHereCheckout(checkout);
                                  } catch (err) {
                                    setError(err instanceof ApiClientError ? err.message : 'Unable to start secure PayHere checkout.');
                                  } finally {
                                    setBusyBookingId(null);
                                  }
                                }}
                                className="inline-flex min-h-[40px] items-center rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A4538] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {isBusy ? 'Opening PayHere...' : 'Pay with PayHere'}
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (isExpanded) {
                                setExpandedBookingId(null);
                                onClearFocusedBooking?.();
                              } else {
                                setExpandedBookingId(bk.id);
                              }
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>{isExpanded ? 'Hide Details' : 'Details & Timeline'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>

                          {['CONFIRMED', 'ACTIVE', 'COMPLETED'].includes(bk.status) && (
                            <button
                              type="button"
                              onClick={() => setConfirmationBooking(bk)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Confirmation</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setAgreementBooking(bk)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Agreement</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => downloadRentalAgreementPdf(bk, profile)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>PDF</span>
                          </button>

                          {['PENDING_PAYMENT', 'CONFIRMED'].includes(bk.status) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCancelBooking(bk.id)}
                              className="min-h-[40px] rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#FEF2F2] hover:text-[#991B1B] disabled:opacity-50 dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#450A0A]/50 dark:hover:text-[#FCA5A5] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {isBusy ? 'Updating...' : 'Cancel'}
                            </button>
                          )}

                          {bk.status === 'COMPLETED' && (
                            <button
                              type="button"
                              onClick={() => setReviewBookingId(bk.id)}
                              className="min-h-[40px] rounded-lg border border-[#D4D4CE] px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Write Verified Review
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-5 border-t border-[#EFEFEA] dark:border-[#20262C] pt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                        <div className="lg:col-span-7">
                          <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] mb-3">
                            Verified Booking Timeline
                          </p>
                          <BookingTimeline booking={bk} />
                        </div>

                        <div className="lg:col-span-5 rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-4 space-y-2 text-xs dark:border-[#262C33] dark:bg-[#1B2025]">
                          <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                            Charges &amp; Settlement Record
                          </p>
                          <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                            <span>Base Rental &amp; Driver</span>
                            <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                              {formatLkr(bk.baseAmountLkr)}
                            </span>
                          </div>
                          {bk.extras?.map((extra) => (
                            <div key={extra.id} className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                              <span>
                                {extra.name} (×{extra.quantity})
                              </span>
                              <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                                {formatLkr(extra.totalPriceLkr)}
                              </span>
                            </div>
                          ))}
                          {bk.discountAmountLkr > 0 && (
                            <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
                              <span>Multi-day Discount</span>
                              <span className="font-mono tabular-nums">-{formatLkr(bk.discountAmountLkr)}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                            <span>Road &amp; Service Levy (5%)</span>
                            <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                              {formatLkr(bk.taxAmountLkr)}
                            </span>
                          </div>
                          <div className="flex justify-between border-t border-[#D4D4CE] dark:border-[#323A44] pt-2 font-bold text-[#111315] dark:text-[#F3F4F2]">
                            <span>Total Booking Value</span>
                            <span className="font-mono tabular-nums">{formatLkr(bk.totalAmountLkr)}</span>
                          </div>
                          {payment && (
                            <div className="pt-1 text-[11px] text-[#525860] dark:text-[#A3AAB2]">
                              Payment Ref:{' '}
                              <span className="font-mono text-[#111315] dark:text-[#F3F4F2]">
                                {payment.transactionRef || payment.method} ({statusLabel(payment.status)})
                              </span>
                            </div>
                          )}
                          {refund && (
                            <div className="pt-1 text-[11px] text-[#92400E] dark:text-[#FCD34D]">
                              Refund Status:{' '}
                              <span className="font-mono">
                                {statusLabel(refund.status)} · {formatLkr(refund.amountLkr)}
                              </span>
                            </div>
                          )}
                          <div className="pt-3 border-t border-[#D4D4CE] dark:border-[#323A44] flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => downloadRentalAgreementHtml(bk, profile)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0A4538] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Download Rental Agreement</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAgreementBooking(bk)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Preview &amp; Print</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {reviewBookingId === bk.id && (
                      <form
                        onSubmit={handleSubmitReview}
                        className="mt-5 border-t border-[#EFEFEA] dark:border-[#20262C] pt-4 space-y-3"
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                          <select
                            aria-label="Overall rating"
                            value={reviewRating}
                            onChange={(e) => setReviewRating(Number(e.target.value))}
                            className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                Overall: {n} Stars
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            required
                            placeholder="Headline (e.g. Smooth coastal drive)"
                            value={reviewTitle}
                            onChange={(e) => setReviewTitle(e.target.value)}
                            className="sm:col-span-3 min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-[11px]">
                          {(
                            [
                              ['Condition', ratingCondition, setRatingCondition],
                              ['Cleanliness', ratingCleanliness, setRatingCleanliness],
                              ['Pickup', ratingPickup, setRatingPickup],
                              ['Return', ratingReturn, setRatingReturn],
                              ['Support', ratingCommunication, setRatingCommunication],
                            ] as const
                          ).map(([label, val, setter]) => (
                            <label key={label} className="space-y-1 text-[#525860] dark:text-[#A3AAB2]">
                              <span className="block">{label}</span>
                              <select
                                value={val}
                                onChange={(e) => setter(Number(e.target.value))}
                                className="w-full rounded border border-[#D4D4CE] bg-[#F8F8F6] px-2 py-1 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>{n}/5</option>
                                ))}
                              </select>
                            </label>
                          ))}
                        </div>

                        <textarea
                          required
                          rows={2}
                          placeholder="Share road conditions, pickup experience, and vehicle readiness..."
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                          >
                            Publish Verified Review
                          </button>
                          <button
                            type="button"
                            onClick={() => setReviewBookingId(null)}
                            className="min-h-[40px] rounded-lg border border-[#D4D4CE] px-4 py-2 text-xs font-medium text-[#525860] hover:text-[#111315] dark:border-[#323A44] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'profile' && (
          <div className="mt-8 space-y-6">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {loading && !profile ? (
                <>
                  <SkeletonBlock className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-7">
                    <SkeletonPulse tone="strong" className="h-6 w-52" />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <SkeletonPulse className="h-10 w-full" />
                      <SkeletonPulse className="h-10 w-full" />
                    </div>
                  </SkeletonBlock>
                  <SkeletonBlock className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-5">
                    <SkeletonPulse tone="strong" className="h-6 w-44" />
                    <SkeletonPulse className="h-28 w-full" />
                  </SkeletonBlock>
                </>
              ) : (
                <>
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-7"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                        Driver Eligibility &amp; Licensing
                      </h2>
                      <span className={`text-xs font-semibold ${statusColorClass(profile?.kycStatus ?? 'UNVERIFIED')}`}>
                        {statusLabel(profile?.kycStatus ?? 'UNVERIFIED')}
                      </span>
                    </div>

                    {profile?.kycStaffNotes && (
                      <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/40 dark:text-[#FCD34D]">
                        Staff Verification Note: {profile.kycStaffNotes}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                        Driver Residency Classification
                      </label>
                      <select
                        value={nationalityType}
                        onChange={(e) => setNationalityType(e.target.value as 'SRI_LANKAN' | 'FOREIGN')}
                        className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      >
                        <option value="SRI_LANKAN">Sri Lankan Citizen / Resident Driver</option>
                        <option value="FOREIGN">Foreign Visitor (IDP / AAC Temporary Permit)</option>
                      </select>
                    </div>

                    {checklists && (
                      <div className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-3 text-xs dark:border-[#262C33] dark:bg-[#1B2025]">
                        <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                          Required Documents Checklist ({nationalityType === 'SRI_LANKAN' ? 'Sri Lankan Driver' : 'Foreign Driver'}):
                        </p>
                        <ul className="mt-1.5 list-disc pl-4 space-y-1 text-[#525860] dark:text-[#A3AAB2]">
                          {(checklists[nationalityType] ?? []).map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                          Sri Lanka NIC / Passport No.
                        </label>
                        <input
                          type="text"
                          value={nicOrPassport}
                          onChange={(e) => setNicOrPassport(e.target.value)}
                          placeholder="199421800451 / N8941201"
                          className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                          Driver License / IDP No.
                        </label>
                        <input
                          type="text"
                          value={driverLicenseNo}
                          onChange={(e) => setDriverLicenseNo(e.target.value)}
                          placeholder="B4419201"
                          className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">City</label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Colombo"
                          className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                          Emergency Contact
                        </label>
                        <input
                          type="text"
                          value={emergencyContact}
                          onChange={(e) => setEmergencyContact(e.target.value)}
                          placeholder="+94 77 987 6543"
                          className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
                        Residential / Hotel Address
                      </label>
                      <input
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="24 Horton Place, Colombo 07"
                        className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E]"
                      />
                    </div>

                    <button
                      type="submit"
                      className="min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                    >
                      Save Driver Profile
                    </button>
                  </form>

                  <div className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-5">
                    <div className="flex items-center gap-2 text-[#0F5E4D] dark:text-[#34C69F]">
                      <ShieldCheck className="h-5 w-5" />
                      <h2 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                        Private Verification Documents
                      </h2>
                    </div>
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
                      Upload Driving License, NIC, or Passport/IDP separately. Files are encrypted in private object storage and streamed only via authenticated sessions.
                    </p>

                    {(
                      [
                        {
                          category: 'LICENSE' as const,
                          label: 'Driving License / IDP',
                          storedKey: profile?.licenseDocKey,
                        },
                        {
                          category: 'NIC' as const,
                          label: 'National Identity Card (NIC)',
                          storedKey: profile?.nicDocKey,
                        },
                        {
                          category: 'PASSPORT' as const,
                          label: 'Passport Bio / Visa Page',
                          storedKey: profile?.passportDocKey,
                        },
                      ] as const
                    ).map((slot) => (
                      <div
                        key={slot.category}
                        className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-3.5 text-xs dark:border-[#262C33] dark:bg-[#1B2025] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#111315] dark:text-[#F3F4F2]">{slot.label}</span>
                          {slot.storedKey && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  apiPath: `/api/customers/documents?category=${slot.category}`,
                                  title: `${slot.label} (${user.fullName})`,
                                })
                              }
                              className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F] hover:underline cursor-pointer"
                            >
                              View Private Copy
                            </button>
                          )}
                        </div>
                        <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#C7C7BF] bg-white px-3 py-2 cursor-pointer hover:border-[#0F5E4D] dark:border-[#3A434D] dark:bg-[#15191C] dark:hover:border-[#34C69F]">
                          <FileCheck2 className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                          <span className="font-medium text-[#111315] dark:text-[#F3F4F2]">
                            {slot.storedKey ? `Replace ${slot.category}` : `Upload ${slot.category} (Max 5MB)`}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => handleDocumentUpload(slot.category, e)}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Additional Authorized Drivers */}
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
              <h2 className="font-display text-base font-bold text-[#111315] dark:text-[#F3F4F2]">
                Additional Authorized Drivers ({additionalDrivers.length}/4)
              </h2>
              <form onSubmit={handleAddAdditionalDriver} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                <input
                  required
                  placeholder="Driver full name"
                  value={addDrvName}
                  onChange={(e) => setAddDrvName(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <select
                  value={addDrvNationality}
                  onChange={(e) => setAddDrvNationality(e.target.value as 'SRI_LANKAN' | 'FOREIGN')}
                  className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  <option value="SRI_LANKAN">Sri Lankan</option>
                  <option value="FOREIGN">Foreign Visitor</option>
                </select>
                <input
                  required
                  placeholder="NIC / Passport"
                  value={addDrvNic}
                  onChange={(e) => setAddDrvNic(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  required
                  placeholder="Driver License No."
                  value={addDrvLicense}
                  onChange={(e) => setAddDrvLicense(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <button
                  type="submit"
                  disabled={additionalDrivers.length >= 4}
                  className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
                >
                  Add Driver
                </button>
              </form>

              {additionalDrivers.length > 0 && (
                <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C] text-xs">
                  {additionalDrivers.map((d) => (
                    <div key={d.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <span className="font-semibold text-[#111315] dark:text-[#F3F4F2]">{d.fullName}</span>
                        <span className="text-[#525860] dark:text-[#A3AAB2] ml-2">
                          ({d.nationalityType}) · ID: {d.nicOrPassport} · License: {d.driverLicenseNo}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAdditionalDriver(d.id)}
                        className="text-[#991B1B] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {(tab === 'safety' || tab === 'rewards' || tab === 'itineraries' || tab === 'fines') && (
          <CustomerExpansionTabs
            activePanel={tab}
            bookings={bookings}
            inspections={inspections}
            handovers={handovers}
            deliveries={deliveries}
            deposits={deposits}
            incidents={incidents}
            roadsideRequests={roadsideRequests}
            roadsideConfig={roadsideConfig}
            insuranceConfig={insuranceConfig}
            loyaltyAccount={loyaltyAccount}
            loyaltyConfig={loyaltyConfig}
            itineraries={itineraries}
            fines={fines}
            onRefresh={loadPortalData}
            onNotify={(msg) => setMessage(msg)}
            onError={(msg) => setError(msg)}
            onExploreFleet={onExploreFleet}
          />
        )}

        {tab === 'notifications' && (
          <div className="mt-8 rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="flex items-center gap-2 text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  <Bell className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                  <span>Account &amp; Reservation Alerts</span>
                  {unreadCount > 0 && (
                    <span className="font-mono text-xs text-[#0F5E4D] dark:text-[#34C69F]">
                      ({unreadCount} unread)
                    </span>
                  )}
                </span>
                <p className="mt-1 text-[11px] text-[#525860] dark:text-[#A3AAB2]">
                  Alerts are stored persistently in your account inbox for requests, confirmations, payments, reminders, cancellations, and refunds. External email/SMS delivery is not active.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex rounded-lg bg-[#EFEFEA] dark:bg-[#1B2025] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setNotifFilter('all')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                      notifFilter === 'all'
                        ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                        : 'text-[#525860] dark:text-[#A3AAB2]'
                    }`}
                  >
                    All ({notifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifFilter('unread')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                      notifFilter === 'unread'
                        ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                        : 'text-[#525860] dark:text-[#A3AAB2]'
                    }`}
                  >
                    Unread ({unreadCount})
                  </button>
                </div>

                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markingAllNotifs}
                    onClick={handleMarkAllRead}
                    className="min-h-[34px] rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#F8FAF9] disabled:opacity-50 dark:border-[#323A44] dark:text-[#34C69F] dark:hover:bg-[#1E242A] whitespace-nowrap cursor-pointer"
                  >
                    {markingAllNotifs ? 'Updating...' : 'Mark all read'}
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                {[0, 1, 2].map((idx) => (
                  <SkeletonBlock key={idx} className="p-4 space-y-2">
                    <SkeletonPulse className="h-3 w-28" />
                    <SkeletonPulse tone="strong" className="h-4 w-56" />
                    <SkeletonPulse className="h-3.5 w-full max-w-md" />
                  </SkeletonBlock>
                ))}
              </div>
            ) : visibleNotifications.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-[#111315] dark:text-[#F3F4F2]">
                  {notifFilter === 'unread' ? 'All notifications read' : 'No notifications yet'}
                </p>
                <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
                  {notifFilter === 'unread'
                    ? 'Switch to All to review past reservation and payment events.'
                    : 'Booking requests, payment confirmations, reminders, cancellations, and refunds will appear here.'}
                </p>
              </div>
            ) : (
              visibleNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between p-4 ${
                    n.isRead ? 'opacity-75' : 'bg-[#F8FAF9] dark:bg-[#0F5E4D]/15'
                  }`}
                >
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0F5E4D] dark:text-[#34C69F]">
                      {notificationTypeLabel(n.type)}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#111315] dark:text-[#F3F4F2]">{n.title}</p>
                    <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">{n.message}</p>
                    <p className="mt-1.5 text-[11px] font-mono text-[#737982] dark:text-[#868F99] tabular-nums">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      disabled={markingNotifId === n.id}
                      onClick={() => handleMarkRead(n.id)}
                      className="self-start rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-white disabled:opacity-50 dark:border-[#323A44] dark:text-[#34C69F] dark:hover:bg-[#1E242A] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {markingNotifId === n.id ? 'Marking...' : 'Mark read'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'settings' && (
          <div className="mt-8 space-y-6">
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
              <div className="flex items-center gap-2 text-[#0F5E4D] dark:text-[#34C69F]">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                  {t('settings.title', 'Display & Interface Settings')}
                </h2>
              </div>
              <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
                Choose your preferred color theme. Selecting System default automatically matches your device light or dark appearance.
              </p>
              <ThemePreferenceControl />
            </div>

            <div className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]">
              <label
                htmlFor="portal-language-select"
                className="block text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]"
              >
                Preferred Display Language
              </label>
              <select
                id="portal-language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="w-full max-w-xs min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] cursor-pointer"
              >
                <option value="en">English (EN)</option>
                <option value="si">සිංහල (Sinhala)</option>
                <option value="ta">தமிழ் (Tamil)</option>
              </select>
            </div>
          </div>
        )}
      </section>

      {/* Printable Booking Confirmation Modal */}
      {confirmationBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Booking confirmation ${confirmationBooking.bookingCode}`}
          className="print-modal-root fixed inset-0 z-50 overflow-y-auto bg-black/55 dark:bg-black/75 p-0 sm:p-4 md:p-8"
        >
          <div
            className={`${
              agreementBooking ? 'no-print ' : ''
            }mx-auto max-w-3xl sm:rounded-xl border border-[#E5E5E0] bg-white p-5 sm:p-8 dark:border-[#262C33] dark:bg-[#15191C] shadow-2xl`}
          >
            <div className="no-print mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => setConfirmationBooking(null)}
                aria-label="Close booking confirmation"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#D4D4CE] text-[#525860] hover:text-[#111315] dark:border-[#323A44] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <BookingConfirmation
              booking={confirmationBooking}
              customer={user}
              customerProfile={profile}
              onOpenAgreement={() => setAgreementBooking(confirmationBooking)}
              onReturnToDashboard={() => {
                setExpandedBookingId(confirmationBooking.id);
                setConfirmationBooking(null);
              }}
            />
          </div>
        </div>
      )}

      {/* Printable & Downloadable Rental Agreement Modal */}
      <RentalAgreementModal
        booking={agreementBooking}
        customerProfile={profile}
        onClose={() => setAgreementBooking(null)}
      />

      {previewDoc && (
        <PrivateAssetViewer
          apiPath={previewDoc.apiPath}
          title={previewDoc.title}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </>
  );
}
