import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import {
  TIME_SLOTS_30M,
  combineLocalDateAndTime,
  formatDateOnly,
  formatLkr,
  splitLocalDateTime,
} from '../lib/format.ts';
import type {
  AuthUser,
  BookingRecord,
  CustomerProfileRecord,
  DeliveryLocationType,
  DriverOption,
  ExtraRecord,
  InsuranceBusinessConfig,
  LocationRecord,
  LoyaltyAccountRecord,
  PriceQuoteBreakdown,
  ReviewRecord,
  VehicleRecord,
} from '../server/types.ts';
import type { DeliveryRateConfig } from '../lib/domainClientTypes.ts';
import { BookingConfirmation } from './BookingConfirmation.tsx';
import { RentalAgreementModal } from './RentalAgreementModal.tsx';
import { SkeletonBlock, SkeletonPulse } from './Skeleton.tsx';

interface VehicleBookingModalProps {
  vehicle: VehicleRecord | null;
  locations: LocationRecord[];
  extras: ExtraRecord[];
  initialPickupAt: string;
  initialDropoffAt: string;
  user: AuthUser | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onBookingCompleted: (booking: BookingRecord) => void;
  onReturnToDashboard: (focusBookingId?: string) => void;
}

export function VehicleBookingModal({
  vehicle,
  locations,
  extras,
  initialPickupAt,
  initialDropoffAt,
  user,
  onClose,
  onRequireAuth,
  onBookingCompleted,
  onReturnToDashboard,
}: VehicleBookingModalProps) {
  const initPickup = splitLocalDateTime(initialPickupAt);
  const initDropoff = splitLocalDateTime(initialDropoffAt);

  const [pickupLocationId, setPickupLocationId] = useState('');
  const [dropoffLocationId, setDropoffLocationId] = useState('');
  const [sameAsPickup, setSameAsPickup] = useState(true);

  const [pickupDateStr, setPickupDateStr] = useState(initPickup.date);
  const [pickupTimeStr, setPickupTimeStr] = useState(initPickup.time);
  const [dropoffDateStr, setDropoffDateStr] = useState(initDropoff.date);
  const [dropoffTimeStr, setDropoffTimeStr] = useState(initDropoff.time);

  const [driverOption, setDriverOption] = useState<DriverOption>('SELF_DRIVE');
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // Phase 2 Booking Expansion: Delivery, Insurance, Promo, Loyalty
  const [deliveryType, setDeliveryType] = useState<DeliveryLocationType>('HUB');
  const [deliveryAddressLine, setDeliveryAddressLine] = useState('');
  const [deliveryHotelName, setDeliveryHotelName] = useState('');
  const [deliveryFlightNumber, setDeliveryFlightNumber] = useState('');
  const [deliveryMeetAndGreet, setDeliveryMeetAndGreet] = useState(false);
  const [insuranceOptionCode, setInsuranceOptionCode] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);

  const [insuranceConfig, setInsuranceConfig] = useState<InsuranceBusinessConfig | null>(null);
  const [deliveryRates, setDeliveryRates] = useState<DeliveryRateConfig | null>(null);
  const [loyaltyAccount, setLoyaltyAccount] = useState<LoyaltyAccountRecord | null>(null);

  const [quote, setQuote] = useState<PriceQuoteBreakdown | null>(null);
  const [isWindowAvailable, setIsWindowAvailable] = useState<boolean | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);

  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfileRecord | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const [paymentMethod, setPaymentMethod] = useState<'CARD' | 'LANKAQR' | 'BANK_TRANSFER'>('CARD');
  const [heldBooking, setHeldBooking] = useState<BookingRecord | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const todayDateStr = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }, []);

  useEffect(() => {
    if (!vehicle) return;
    const defaultLoc = vehicle.locationId || locations[0]?.id || '';
    const nextPickup = splitLocalDateTime(initialPickupAt);
    const nextDropoff = splitLocalDateTime(initialDropoffAt);

    setPickupLocationId(defaultLoc);
    setDropoffLocationId(defaultLoc);
    setSameAsPickup(true);
    setPickupDateStr(nextPickup.date);
    setPickupTimeStr(nextPickup.time);
    setDropoffDateStr(nextDropoff.date);
    setDropoffTimeStr(nextDropoff.time);
    setSelectedExtraIds([]);
    setNotes('');
    setDeliveryType('HUB');
    setDeliveryAddressLine('');
    setDeliveryHotelName('');
    setDeliveryFlightNumber('');
    setDeliveryMeetAndGreet(false);
    setInsuranceOptionCode('');
    setPromoCode('');
    setRedeemPoints(0);
    setHeldBooking(null);
    setConfirmedBooking(null);
    setAgreementOpen(false);
    setError(null);
    setQuoteError(null);
    submitLockRef.current = false;

    api
      .getVehicle(vehicle.id)
      .then((detail) => setReviews(detail.reviews ?? []))
      .catch(() => setReviews([]));

    api
      .getMeta()
      .then((m) => {
        if (m.insuranceConfig) {
          setInsuranceConfig(m.insuranceConfig);
          setInsuranceOptionCode(m.insuranceConfig.plans[0]?.code ?? '');
        }
        if (m.deliveryRates) setDeliveryRates(m.deliveryRates);
      })
      .catch(() => undefined);

    if (user) {
      api
        .getCustomerProfile()
        .then(setCustomerProfile)
        .catch(() => setCustomerProfile(null));
      api
        .getRewardsMe()
        .then((r) => setLoyaltyAccount(r.account))
        .catch(() => setLoyaltyAccount(null));
    } else {
      setCustomerProfile(null);
      setLoyaltyAccount(null);
    }
  }, [vehicle, locations, initialPickupAt, initialDropoffAt, user]);

  useEffect(() => {
    if (sameAsPickup && pickupLocationId) {
      setDropoffLocationId(pickupLocationId);
    }
  }, [sameAsPickup, pickupLocationId]);

  const pickupDate = useMemo(
    () => combineLocalDateAndTime(pickupDateStr, pickupTimeStr),
    [pickupDateStr, pickupTimeStr]
  );
  const dropoffDate = useMemo(
    () => combineLocalDateAndTime(dropoffDateStr, dropoffTimeStr),
    [dropoffDateStr, dropoffTimeStr]
  );

  const validationError = useMemo(() => {
    if (!pickupLocationId || !dropoffLocationId) {
      return 'Select both pickup and return hubs.';
    }
    if (!pickupDate || !dropoffDate) {
      return 'Choose valid pickup and return dates and times.';
    }
    if (pickupDate.getTime() < Date.now() - 15 * 60 * 1000) {
      return 'Pickup time cannot be in the past.';
    }
    const diffHours = (dropoffDate.getTime() - pickupDate.getTime()) / (1000 * 60 * 60);
    if (diffHours < 1) {
      return 'Return time must be at least 1 hour after pickup.';
    }
    return null;
  }, [pickupLocationId, dropoffLocationId, pickupDate, dropoffDate]);

  const fetchQuoteAndAvailability = useCallback(() => {
    if (!vehicle || validationError || !pickupDate || !dropoffDate) {
      setQuote(null);
      setIsWindowAvailable(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }

    let cancelled = false;
    setQuoteLoading(true);
    setQuoteError(null);

    Promise.all([
      api.getQuote({
        vehicleId: vehicle.id,
        pickupAt: pickupDate.toISOString(),
        dropoffAt: dropoffDate.toISOString(),
        driverOption,
        extraIds: selectedExtraIds,
        pickupLocationId,
        promoCode: promoCode.trim() || undefined,
        redeemLoyaltyPoints: user && redeemPoints > 0 ? redeemPoints : undefined,
        insuranceOptionCode: insuranceOptionCode || undefined,
        delivery: {
          locationType: deliveryType,
          meetAndGreet: deliveryType === 'AIRPORT_BIA' ? deliveryMeetAndGreet : false,
        },
      }),
      api.checkAvailability({
        vehicleId: vehicle.id,
        pickupAt: pickupDate.toISOString(),
        dropoffAt: dropoffDate.toISOString(),
      }),
    ])
      .then(([quoteRes, availRes]) => {
        if (cancelled) return;
        setQuote(quoteRes);
        const matched = availRes.find((v) => v.id === vehicle.id);
        setIsWindowAvailable(
          matched
            ? matched.isAvailableForWindow
            : vehicle.status === 'AVAILABLE' && vehicle.complianceStatus !== 'EXPIRED' && !vehicle.isAdminBlocked
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setQuote(null);
        setIsWindowAvailable(null);
        setQuoteError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to verify live availability and pricing. Check your connection and retry.'
        );
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    vehicle,
    validationError,
    pickupDate,
    dropoffDate,
    driverOption,
    selectedExtraIds,
    pickupLocationId,
    promoCode,
    redeemPoints,
    user,
    insuranceOptionCode,
    deliveryType,
    deliveryMeetAndGreet,
  ]);

  useEffect(() => {
    return fetchQuoteAndAvailability();
  }, [fetchQuoteAndAvailability, quoteNonce]);

  if (!vehicle) return null;

  const primaryImg = vehicle.images.find((i) => i.isPrimary) ?? vehicle.images[0];
  const selectedPickupHub = locations.find((l) => l.id === pickupLocationId);
  const selectedDropoffHub = locations.find((l) => l.id === dropoffLocationId);

  function toggleExtra(id: string) {
    setSelectedExtraIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function applyDurationDays(days: number) {
    const base = pickupDate ?? new Date(Date.now() + 86400000);
    const target = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
    const next = splitLocalDateTime(target.toISOString());
    setDropoffDateStr(next.date);
    setDropoffTimeStr(next.time);
  }

  async function handleReserve(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (submitLockRef.current || submitting || validationError || !pickupDate || !dropoffDate || !quote) {
      return;
    }
    if (isWindowAvailable === false) {
      setError('This vehicle is not available for the selected dates. Choose different dates.');
      return;
    }

    submitLockRef.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const booking = await api.createBooking({
        vehicleId: vehicle!.id,
        pickupLocationId,
        dropoffLocationId,
        pickupAt: pickupDate.toISOString(),
        dropoffAt: dropoffDate.toISOString(),
        driverOption,
        extraIds: selectedExtraIds,
        notes: notes.trim() || undefined,
        promoCode: promoCode.trim() || undefined,
        redeemLoyaltyPoints: redeemPoints > 0 ? redeemPoints : undefined,
        insuranceOptionCode: insuranceOptionCode || undefined,
        delivery:
          deliveryType !== 'HUB'
            ? {
                locationType: deliveryType,
                addressLine: deliveryAddressLine.trim() || undefined,
                hotelName: deliveryHotelName.trim() || undefined,
                flightNumber: deliveryFlightNumber.trim() || undefined,
                meetAndGreet: deliveryType === 'AIRPORT_BIA' ? deliveryMeetAndGreet : false,
              }
            : { locationType: 'HUB' },
      });
      setHeldBooking(booking);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to create reservation. Please try again.');
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleConfirmPayment() {
    if (!heldBooking || submitLockRef.current || submitting) return;
    submitLockRef.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const confirmed = await api.confirmPayment({
        bookingId: heldBooking.id,
        method: paymentMethod,
      });
      setConfirmedBooking(confirmed);
      onBookingCompleted(confirmed);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Payment verification failed. Your reservation hold remains in My Trips.');
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reserve ${vehicle.year} ${vehicle.make} ${vehicle.model}`}
      className="print-modal-root fixed inset-0 z-50 overflow-y-auto bg-black/55 dark:bg-black/75 p-0 sm:p-4 md:p-8"
    >
      <div
        className={`${
          agreementOpen ? 'no-print ' : ''
        }mx-auto min-h-screen sm:min-h-0 max-w-5xl sm:rounded-xl border-0 sm:border border-[#E5E5E0] bg-[#F8F8F6] dark:border-[#262C33] dark:bg-[#0D1012] shadow-2xl`}
      >
        {/* Sticky Mobile-Friendly Header */}
        <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#E5E5E0] bg-white px-4 py-3.5 sm:px-6 sm:py-4 sm:rounded-t-xl dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="min-w-0">
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2] truncate">
              {vehicle.category?.name ?? 'Fleet'} · {vehicle.plateNumber} · {vehicle.seats} Seats
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#111315] dark:text-[#F3F4F2] truncate">
              {vehicle.year} {vehicle.make} {vehicle.model}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vehicle reservation panel"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[#525860] hover:bg-[#F3F3EF] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:bg-[#1E242A] dark:hover:text-[#F3F4F2] shrink-0 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-12 lg:gap-8">
          {/* Booking Flow Column (Shown FIRST on mobile for effortless checkout) */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 sm:p-6 dark:border-[#262C33] dark:bg-[#15191C]">
              {confirmedBooking ? (
                <BookingConfirmation
                  booking={confirmedBooking}
                  customer={user}
                  customerProfile={customerProfile}
                  onViewDetails={() => onReturnToDashboard(confirmedBooking.id)}
                  onOpenAgreement={() => setAgreementOpen(true)}
                  onReturnToDashboard={() => onReturnToDashboard(confirmedBooking.id)}
                />
              ) : heldBooking ? (
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
                      Step 2 of 2 · Settlement
                    </p>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                      Complete Payment for {heldBooking.bookingCode}
                    </h3>
                    <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
                      Your reservation dates are atomically held in PostgreSQL. Select a payment method to confirm.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {[
                      { id: 'CARD' as const, label: 'Visa / Mastercard (PayHere LK)' },
                      { id: 'LANKAQR' as const, label: 'LankaQR Instant Mobile Transfer' },
                      { id: 'BANK_TRANSFER' as const, label: 'CEFTS Local Bank Transfer' },
                    ].map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex min-h-[48px] items-center justify-between rounded-lg border px-4 py-3 text-sm cursor-pointer ${
                          paymentMethod === opt.id
                            ? 'border-[#0F5E4D] bg-[#F2F8F6] text-[#111315] dark:border-[#34C69F] dark:bg-[#0F5E4D]/20 dark:text-[#F3F4F2]'
                            : 'border-[#E5E5E0] bg-white text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === opt.id}
                          onChange={() => setPaymentMethod(opt.id)}
                          className="h-4 w-4 accent-[#0F5E4D]"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-4 flex items-center justify-between dark:border-[#262C33] dark:bg-[#1B2025]">
                    <span className="text-sm font-medium text-[#111315] dark:text-[#F3F4F2]">
                      Amount Due Now
                    </span>
                    <span className="font-mono text-lg font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                      {formatLkr(heldBooking.totalAmountLkr)}
                    </span>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmPayment}
                      className="w-full min-h-[48px] rounded-lg bg-[#0F5E4D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0A4538] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting
                        ? 'Verifying Payment...'
                        : `Pay ${formatLkr(heldBooking.totalAmountLkr)} & Confirm`}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => onReturnToDashboard(heldBooking.id)}
                      className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-white px-4 py-2.5 text-xs font-medium text-[#111315] hover:bg-[#EFEFEA] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] dark:hover:bg-[#1E242A] cursor-pointer"
                    >
                      Save Hold &amp; View in Customer Dashboard
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReserve} noValidate className="space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#EFEFEA] dark:border-[#20262C] pb-3">
                    <div>
                      <span className="font-mono text-2xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                        {formatLkr(vehicle.dailyRateLkr)}
                      </span>
                      <span className="text-xs text-[#525860] dark:text-[#A3AAB2]"> / day</span>
                    </div>
                    <span className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
                      Step 1 of 2 · Dates &amp; Hubs
                    </span>
                  </div>

                  {/* Live Vehicle Availability Banner */}
                  {quoteLoading ? (
                    <SkeletonBlock className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-3 dark:border-[#262C33] dark:bg-[#1B2025]">
                      <SkeletonPulse className="h-4 w-56" />
                    </SkeletonBlock>
                  ) : !validationError && isWindowAvailable !== null ? (
                    <div
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                        isWindowAvailable
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]'
                          : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]'
                      }`}
                    >
                      {isWindowAvailable ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div>
                        <p className="font-semibold">
                          {isWindowAvailable
                            ? 'Available for selected dates'
                            : vehicle.complianceStatus === 'EXPIRED' || vehicle.isAdminBlocked
                              ? 'Blocked — expired compliance or operations hold'
                              : vehicle.status !== 'AVAILABLE'
                                ? 'Vehicle currently in maintenance'
                                : 'Unavailable — overlapping reservation'}
                        </p>
                        <p className="mt-0.5 opacity-90">
                          {isWindowAvailable
                            ? 'Ready for atomic booking hold at checkout.'
                            : 'Select another date window or choose a different vehicle.'}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Location Selection */}
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="booking-pickup-hub"
                        className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5"
                      >
                        <MapPin className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
                        <span>Pickup Hub</span>
                      </label>
                      <select
                        id="booking-pickup-hub"
                        value={pickupLocationId}
                        onChange={(e) => setPickupLocationId(e.target.value)}
                        className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2.5 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                      >
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.city} — {loc.name} ({loc.code})
                          </option>
                        ))}
                      </select>
                      {selectedPickupHub && (
                        <p className="mt-1 text-[11px] text-[#737982] dark:text-[#868F99]">
                          {selectedPickupHub.address} · Hours: {selectedPickupHub.openingHours}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor="booking-dropoff-hub"
                          className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2]"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
                          <span>Return Hub</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#0F5E4D] dark:text-[#34C69F] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sameAsPickup}
                            onChange={(e) => setSameAsPickup(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#0F5E4D]"
                          />
                          <span>Same as pickup</span>
                        </label>
                      </div>
                      <select
                        id="booking-dropoff-hub"
                        disabled={sameAsPickup}
                        value={dropoffLocationId}
                        onChange={(e) => {
                          setSameAsPickup(false);
                          setDropoffLocationId(e.target.value);
                        }}
                        className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2.5 text-sm text-[#111315] disabled:opacity-65 dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                      >
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.city} — {loc.name} ({loc.code})
                          </option>
                        ))}
                      </select>
                      {selectedDropoffHub && (
                        <p className="mt-1 text-[11px] text-[#737982] dark:text-[#868F99]">
                          {selectedDropoffHub.address} · Hours: {selectedDropoffHub.openingHours}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Mobile-Friendly Separate Date + 30m Time Selection */}
                  <div className="space-y-3">
                    <div>
                      <span className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
                        <CalendarClock className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
                        <span>Pickup Date &amp; Time</span>
                      </span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="date"
                          aria-label="Pickup date"
                          min={todayDateStr}
                          required
                          value={pickupDateStr}
                          onChange={(e) => setPickupDateStr(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                        />
                        <select
                          aria-label="Pickup time"
                          value={pickupTimeStr}
                          onChange={(e) => setPickupTimeStr(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                        >
                          {TIME_SLOTS_30M.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3AAB2]">
                          <CalendarClock className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
                          <span>Return Date &amp; Time</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {[1, 3, 7].map((days) => (
                            <button
                              key={days}
                              type="button"
                              onClick={() => applyDurationDays(days)}
                              className="rounded-md border border-[#D4D4CE] bg-white px-2 py-1 text-[11px] font-medium text-[#525860] hover:border-[#0F5E4D] hover:text-[#0F5E4D] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#A3AAB2] dark:hover:border-[#34C69F] dark:hover:text-[#34C69F] whitespace-nowrap cursor-pointer"
                            >
                              {days}d
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="date"
                          aria-label="Return date"
                          min={pickupDateStr || todayDateStr}
                          required
                          value={dropoffDateStr}
                          onChange={(e) => setDropoffDateStr(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                        />
                        <select
                          aria-label="Return time"
                          value={dropoffTimeStr}
                          onChange={(e) => setDropoffTimeStr(e.target.value)}
                          className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                        >
                          {TIME_SLOTS_30M.map((slot) => (
                            <option key={slot.value} value={slot.value}>
                              {slot.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Driving Mode */}
                  <div>
                    <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
                      Driving Mode
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setDriverOption('SELF_DRIVE')}
                        className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          driverOption === 'SELF_DRIVE'
                            ? 'border-[#0F5E4D] bg-[#F2F8F6] text-[#0F5E4D] dark:border-[#34C69F] dark:bg-[#0F5E4D]/20 dark:text-[#34C69F]'
                            : 'border-[#D4D4CE] bg-white text-[#525860] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                        }`}
                      >
                        Self-Drive
                      </button>
                      <button
                        type="button"
                        onClick={() => setDriverOption('WITH_CHAUFFEUR')}
                        className={`min-h-[44px] rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          driverOption === 'WITH_CHAUFFEUR'
                            ? 'border-[#0F5E4D] bg-[#F2F8F6] text-[#0F5E4D] dark:border-[#34C69F] dark:bg-[#0F5E4D]/20 dark:text-[#34C69F]'
                            : 'border-[#D4D4CE] bg-white text-[#525860] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                        }`}
                      >
                        With Chauffeur (+LKR 6,500/day)
                      </button>
                    </div>
                  </div>

                  {/* Add-On Equipment */}
                  <div>
                    <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
                      Add-On Equipment
                    </label>
                    <div className="space-y-2">
                      {extras.map((extra) => (
                        <label
                          key={extra.id}
                          className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-[#E5E5E0] px-3 py-2 text-xs cursor-pointer hover:bg-[#F8F8F6] dark:border-[#262C33] dark:hover:bg-[#1B2025]"
                        >
                          <span className="flex items-center gap-2.5 text-[#111315] dark:text-[#F3F4F2]">
                            <input
                              type="checkbox"
                              checked={selectedExtraIds.includes(extra.id)}
                              onChange={() => toggleExtra(extra.id)}
                              className="h-4 w-4 accent-[#0F5E4D]"
                            />
                            <span>{extra.name}</span>
                          </span>
                          <span className="font-mono text-[#525860] dark:text-[#A3AAB2] tabular-nums whitespace-nowrap">
                            {formatLkr(extra.pricePerDayLkr)}
                            {extra.isFlatFee ? ' flat' : '/day'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Delivery Destination Options (BIA Airport, Hotel, Custom Address) */}
                  <div className="space-y-2.5">
                    <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2]">
                      Handover / Delivery Mode
                    </label>
                    <select
                      aria-label="Handover or delivery location mode"
                      value={deliveryType}
                      onChange={(e) => setDeliveryType(e.target.value as DeliveryLocationType)}
                      className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                    >
                      <option value="HUB">DRIVORA Hub Pickup (Free)</option>
                      <option value="AIRPORT_BIA">
                        Bandaranaike Intl Airport (BIA) — +{formatLkr(deliveryRates?.AIRPORT_BIA ?? 4500)}
                      </option>
                      <option value="HOTEL">
                        Hotel Delivery — +{formatLkr(deliveryRates?.HOTEL ?? 2500)}
                      </option>
                      <option value="TOURIST_SPOT">
                        Tourist Destination Delivery — +{formatLkr(deliveryRates?.TOURIST_SPOT ?? 5500)}
                      </option>
                      <option value="CUSTOM_ADDRESS">
                        Custom Street Address — +{formatLkr(deliveryRates?.CUSTOM_ADDRESS ?? 3500)}
                      </option>
                    </select>

                    {deliveryType === 'AIRPORT_BIA' && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={deliveryFlightNumber}
                          onChange={(e) => setDeliveryFlightNumber(e.target.value)}
                          placeholder="Flight No. (e.g. UL 226)"
                          className="min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                        />
                        <label className="flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] px-3 text-xs text-[#111315] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#F3F4F2] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={deliveryMeetAndGreet}
                            onChange={(e) => setDeliveryMeetAndGreet(e.target.checked)}
                            className="h-4 w-4 accent-[#0F5E4D]"
                          />
                          <span>BIA Meet &amp; Greet (+{formatLkr(deliveryRates?.MEET_AND_GREET_FEE_LKR ?? 2000)})</span>
                        </label>
                      </div>
                    )}

                    {deliveryType === 'HOTEL' && (
                      <input
                        type="text"
                        value={deliveryHotelName}
                        onChange={(e) => setDeliveryHotelName(e.target.value)}
                        placeholder="Hotel name & city (e.g. Shangri-La Colombo)"
                        className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      />
                    )}

                    {(deliveryType === 'TOURIST_SPOT' || deliveryType === 'CUSTOM_ADDRESS') && (
                      <input
                        type="text"
                        value={deliveryAddressLine}
                        onChange={(e) => setDeliveryAddressLine(e.target.value)}
                        placeholder="Exact delivery address / landmark in Sri Lanka"
                        className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      />
                    )}
                  </div>

                  {/* Insurance Plan Selection (honest draft status when unapproved) */}
                  {insuranceConfig && insuranceConfig.plans.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2]">
                        Protection &amp; Coverage Plan
                      </label>
                      <select
                        aria-label="Protection and coverage plan"
                        value={insuranceOptionCode}
                        onChange={(e) => setInsuranceOptionCode(e.target.value)}
                        className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      >
                        {insuranceConfig.plans.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.name} — {p.dailyFeeLkr === 0 ? 'Included' : `+${formatLkr(p.dailyFeeLkr)}/day`} (Excess: {formatLkr(p.excessLkr)})
                          </option>
                        ))}
                      </select>
                      {!insuranceConfig.isCompanyApproved && (
                        <p className="text-[11px] text-[#92400E] dark:text-[#FCD34D]">
                          {insuranceConfig.draftNotice}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Promo Code & DRIVORA Rewards Redemption */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="booking-promo-code"
                        className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1"
                      >
                        Promo Code (e.g. ISLAND10)
                      </label>
                      <input
                        id="booking-promo-code"
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="Optional promo code"
                        className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs font-mono uppercase text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="booking-loyalty-points"
                        className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1"
                      >
                        Redeem Rewards {loyaltyAccount ? `(Bal: ${loyaltyAccount.pointsBalance} pts)` : ''}
                      </label>
                      <input
                        id="booking-loyalty-points"
                        type="number"
                        min={0}
                        max={loyaltyAccount?.pointsBalance ?? 0}
                        disabled={!user || !loyaltyAccount || loyaltyAccount.pointsBalance <= 0}
                        value={redeemPoints}
                        onChange={(e) =>
                          setRedeemPoints(
                            Math.max(0, Math.min(loyaltyAccount?.pointsBalance ?? 0, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs font-mono text-[#111315] disabled:opacity-60 tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-arrival-notes"
                      className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1"
                    >
                      Arrival / Special Notes
                    </label>
                    <input
                      id="booking-arrival-notes"
                      type="text"
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Child seat notes or special handover timing"
                      className="w-full min-h-[44px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] placeholder:text-[#737982] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] focus:border-[#0F5E4D] dark:focus:border-[#34C69F] focus:outline-none"
                    />
                  </div>

                  {/* Validation Error */}
                  {validationError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{validationError}</span>
                    </div>
                  )}

                  {/* Live Rental Price Breakdown */}
                  {quoteLoading ? (
                    <SkeletonBlock className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-4 space-y-2.5 dark:border-[#262C33] dark:bg-[#1B2025]">
                      <div className="flex justify-between">
                        <SkeletonPulse className="h-3.5 w-36" />
                        <SkeletonPulse className="h-3.5 w-20" />
                      </div>
                      <div className="flex justify-between">
                        <SkeletonPulse className="h-3.5 w-28" />
                        <SkeletonPulse className="h-3.5 w-16" />
                      </div>
                      <div className="flex justify-between border-t border-[#D4D4CE] dark:border-[#323A44] pt-2">
                        <SkeletonPulse tone="strong" className="h-4 w-32" />
                        <SkeletonPulse tone="strong" className="h-4 w-24" />
                      </div>
                    </SkeletonBlock>
                  ) : quoteError ? (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]"
                    >
                      <span>{quoteError}</span>
                      <button
                        type="button"
                        onClick={() => setQuoteNonce((n) => n + 1)}
                        className="inline-flex items-center gap-1 rounded-md border border-current px-2.5 py-1.5 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Retry</span>
                      </button>
                    </div>
                  ) : quote ? (
                    <div className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] p-4 space-y-2 text-xs dark:border-[#262C33] dark:bg-[#1B2025]">
                      <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                        <span>
                          Base Rental ({quote.days} {quote.days === 1 ? 'day' : 'days'} ×{' '}
                          {formatLkr(quote.dailyRateLkr)})
                        </span>
                        <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                          {formatLkr(quote.baseAmountLkr)}
                        </span>
                      </div>
                      {quote.chauffeurAmountLkr > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>SLTDA Licensed Chauffeur</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.chauffeurAmountLkr)}
                          </span>
                        </div>
                      )}
                      {quote.extrasAmountLkr > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>Equipment Add-Ons</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.extrasAmountLkr)}
                          </span>
                        </div>
                      )}
                      {(quote.deliveryFeeLkr ?? 0) > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>Vehicle Delivery &amp; Handover</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.deliveryFeeLkr!)}
                          </span>
                        </div>
                      )}
                      {(quote.insuranceAmountLkr ?? 0) > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>Protection Plan</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.insuranceAmountLkr!)}
                          </span>
                        </div>
                      )}
                      {quote.weekendSurchargeLkr > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>Weekend / Peak Surcharge</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.weekendSurchargeLkr)}
                          </span>
                        </div>
                      )}
                      {(quote.seasonalAdjustmentLkr ?? 0) > 0 && (
                        <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                          <span>Seasonal Adjustment</span>
                          <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(quote.seasonalAdjustmentLkr!)}
                          </span>
                        </div>
                      )}
                      {quote.discountAmountLkr > 0 && (
                        <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
                          <span>{quote.appliedRuleName || 'Multi-day Discount'}</span>
                          <span className="font-mono tabular-nums">
                            -{formatLkr(quote.discountAmountLkr)}
                          </span>
                        </div>
                      )}
                      {(quote.promoDiscountLkr ?? 0) > 0 && (
                        <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
                          <span>Promo Discount ({promoCode})</span>
                          <span className="font-mono tabular-nums">
                            -{formatLkr(quote.promoDiscountLkr!)}
                          </span>
                        </div>
                      )}
                      {(quote.loyaltyDiscountLkr ?? 0) > 0 && (
                        <div className="flex justify-between text-[#0F5E4D] dark:text-[#34C69F]">
                          <span>DRIVORA Rewards Redemption</span>
                          <span className="font-mono tabular-nums">
                            -{formatLkr(quote.loyaltyDiscountLkr!)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#525860] dark:text-[#A3AAB2]">
                        <span>Road &amp; Service Levy (5%)</span>
                        <span className="font-mono text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                          {formatLkr(quote.taxAmountLkr)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-[#D4D4CE] dark:border-[#323A44] pt-2 text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                        <span>Total Rental Payable</span>
                        <span className="font-mono tabular-nums">
                          {formatLkr(quote.totalAmountLkr)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px] text-[#525860] dark:text-[#A3AAB2]">
                        <span>Refundable Security Deposit (collected at pickup)</span>
                        <span className="font-mono tabular-nums">
                          {formatLkr(quote.depositAmountLkr)}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      quoteLoading ||
                      Boolean(validationError) ||
                      !quote ||
                      isWindowAvailable === false
                    }
                    className="w-full min-h-[48px] rounded-lg bg-[#0F5E4D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0A4538] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {!user
                      ? 'Sign In to Reserve Vehicle'
                      : submitting
                        ? 'Locking Dates...'
                        : isWindowAvailable === false
                          ? 'Unavailable for Selected Window'
                          : 'Reserve & Proceed to Checkout'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Vehicle Details Column (Shown below booking flow on mobile, left on desktop) */}
          <div className="no-print order-2 lg:order-1 space-y-6 lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-[#E5E5E0] bg-white dark:border-[#262C33] dark:bg-[#15191C]">
              {primaryImg?.url && (
                <img
                  src={primaryImg.url}
                  alt={primaryImg.altText}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              )}
            </div>

            <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
              <h3 className="font-display text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">
                Technical Specifications
              </h3>
              <dl className="mt-4 grid grid-cols-2 gap-y-3 gap-x-6 text-sm">
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Transmission</dt>
                  <dd className="font-medium text-[#111315] dark:text-[#F3F4F2]">
                    {vehicle.transmission}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Powertrain</dt>
                  <dd className="font-medium text-[#111315] dark:text-[#F3F4F2]">
                    {vehicle.fuelType}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Passenger Capacity</dt>
                  <dd className="font-medium text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                    {vehicle.seats} Adults
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Luggage Capacity</dt>
                  <dd className="font-medium text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                    {vehicle.luggageCapacity} Suitcases
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Home Hub</dt>
                  <dd className="font-medium text-[#111315] dark:text-[#F3F4F2]">
                    {vehicle.location?.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#525860] dark:text-[#A3AAB2]">Refundable Deposit</dt>
                  <dd className="font-mono font-medium text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                    {formatLkr(vehicle.securityDepositLkr)}
                  </dd>
                </div>
              </dl>

              <p className="mt-4 border-t border-[#EFEFEA] dark:border-[#20262C] pt-4 text-sm text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
                {vehicle.description}
              </p>

              <p className="mt-3 text-xs text-[#525860] dark:text-[#A3AAB2]">
                Included equipment: {vehicle.features.join(' · ')}
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
              <h3 className="font-display text-sm font-semibold text-[#111315] dark:text-[#F3F4F2]">
                Verified Driver Reviews ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <p className="mt-3 text-xs text-[#525860] dark:text-[#A3AAB2]">
                  No reviews logged for this vehicle yet. Verified renters can review after booking confirmation.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                  {reviews.map((r) => (
                    <div key={r.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                          {r.title}
                        </span>
                        <span className="flex items-center gap-1 text-xs font-mono text-[#0F5E4D] dark:text-[#34C69F]">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {r.rating}.0
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
                        {r.comment}
                      </p>
                      <p className="mt-1 text-[11px] text-[#737982] dark:text-[#868F99]">
                        {r.authorName} · {formatDateOnly(r.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {agreementOpen && confirmedBooking && (
        <RentalAgreementModal
          booking={confirmedBooking}
          customerProfile={customerProfile}
          onClose={() => setAgreementOpen(false)}
        />
      )}
    </div>
  );
}
