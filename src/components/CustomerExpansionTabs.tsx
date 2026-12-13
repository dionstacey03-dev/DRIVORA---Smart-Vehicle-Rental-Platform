import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileWarning,
  LifeBuoy,
  MapPin,
  Printer,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { formatDateTime, formatLkr, statusColorClass, statusLabel } from '../lib/format.ts';
import type { LoyaltyConfig } from '../lib/domainClientTypes.ts';
import type {
  BookingRecord,
  DeliveryScheduleRecord,
  DepositRecordDto,
  HandoverRecordDto,
  IncidentCategory,
  IncidentReportRecord,
  InsuranceBusinessConfig,
  LoyaltyAccountRecord,
  RoadsideAssistanceRecord,
  RoadsideBusinessConfig,
  SavedItineraryRecord,
  TrafficFineRecord,
  VehicleInspectionRecord,
} from '../server/types.ts';
import { PrivateAssetViewer } from './PrivateAssetViewer.tsx';

interface CustomerExpansionTabsProps {
  activePanel: 'safety' | 'rewards' | 'itineraries' | 'fines';
  bookings: BookingRecord[];
  inspections: VehicleInspectionRecord[];
  handovers: HandoverRecordDto[];
  deliveries: DeliveryScheduleRecord[];
  deposits: DepositRecordDto[];
  incidents: IncidentReportRecord[];
  roadsideRequests: RoadsideAssistanceRecord[];
  roadsideConfig: RoadsideBusinessConfig | null;
  insuranceConfig: InsuranceBusinessConfig | null;
  loyaltyAccount: LoyaltyAccountRecord | null;
  loyaltyConfig: LoyaltyConfig | null;
  itineraries: SavedItineraryRecord[];
  fines: TrafficFineRecord[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onExploreFleet?: () => void;
}

const DELIVERY_STAGE_ORDER = [
  'REQUESTED',
  'CONFIRMED',
  'PREPARING',
  'DISPATCHED',
  'ARRIVED',
  'DELIVERED',
  'COLLECTED',
];

export function CustomerExpansionTabs({
  activePanel,
  bookings,
  inspections,
  handovers,
  deliveries,
  deposits,
  incidents,
  roadsideRequests,
  roadsideConfig,
  insuranceConfig,
  loyaltyAccount,
  loyaltyConfig,
  itineraries,
  fines,
  onRefresh,
  onNotify,
  onError,
  onExploreFleet,
}: CustomerExpansionTabsProps) {
  const [ackNoteByInspection, setAckNoteByInspection] = useState<Record<string, string>>({});
  const [referralInput, setReferralInput] = useState('');
  const [disputeFineId, setDisputeFineId] = useState<string | null>(null);
  const [disputeNote, setDisputeNote] = useState('');

  // Incident form state
  const [incBookingId, setIncBookingId] = useState(bookings[0]?.id ?? '');
  const [incCategory, setIncCategory] = useState<IncidentCategory>('FLAT_TYRE');
  const [incLocation, setIncLocation] = useState('');
  const [incDescription, setIncDescription] = useState('');

  // Roadside form state
  const [roadBookingId, setRoadBookingId] = useState(bookings[0]?.id ?? '');
  const [roadIssueType, setRoadIssueType] = useState('Tyre / Battery / Immobilizer');
  const [roadLocationOptIn, setRoadLocationOptIn] = useState(false);
  const [roadLocationText, setRoadLocationText] = useState('');
  const [roadPhone, setRoadPhone] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleAckInspection(inspectionId: string) {
    setBusyId(inspectionId);
    try {
      await api.acknowledgeInspection(inspectionId, ackNoteByInspection[inspectionId] || undefined);
      onNotify('Inspection condition visibility acknowledgement recorded.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to record acknowledgement.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleApplyReferral(e: React.FormEvent) {
    e.preventDefault();
    if (!referralInput.trim()) return;
    setBusyId('referral');
    try {
      await api.applyReferralCode(referralInput.trim());
      setReferralInput('');
      onNotify('DRIVORA referral code verified and bonus points credited.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to apply referral code.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteItinerary(id: string) {
    setBusyId(id);
    try {
      await api.deleteItinerary(id);
      onNotify('Saved itinerary removed.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to delete itinerary.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisputeFine(e: React.FormEvent) {
    e.preventDefault();
    if (!disputeFineId) return;
    setBusyId(disputeFineId);
    try {
      await api.disputeTrafficFine(disputeFineId, disputeNote);
      setDisputeFineId(null);
      setDisputeNote('');
      onNotify('Traffic fine dispute note submitted for administrative review.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to submit dispute.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateIncident(e: React.FormEvent) {
    e.preventDefault();
    const targetBookingId = incBookingId || bookings[0]?.id;
    if (!targetBookingId) return;
    setBusyId('incident');
    try {
      await api.createIncident({
        bookingId: targetBookingId,
        category: incCategory,
        locationText: incLocation,
        description: incDescription,
      });
      setIncLocation('');
      setIncDescription('');
      onNotify('Incident report logged to DRIVORA Safety Operations.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to submit incident report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateRoadside(e: React.FormEvent) {
    e.preventDefault();
    const targetBookingId = roadBookingId || bookings[0]?.id;
    if (!targetBookingId) return;
    setBusyId('roadside');
    try {
      await api.createRoadside({
        bookingId: targetBookingId,
        issueType: roadIssueType,
        locationOptIn: roadLocationOptIn,
        sharedLocationText: roadLocationOptIn ? roadLocationText : undefined,
        contactPhone: roadPhone || undefined,
      });
      setRoadLocationText('');
      onNotify('Roadside assistance request logged.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to request roadside assistance.');
    } finally {
      setBusyId(null);
    }
  }

  if (activePanel === 'rewards') {
    const pointVal = loyaltyConfig?.pointValueLkr ?? 25;
    return (
      <div className="mt-8 space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Available Points Balance</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
              {loyaltyAccount?.pointsBalance ?? 0} pts
            </p>
            <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
              Redeemable value: {formatLkr((loyaltyAccount?.pointsBalance ?? 0) * pointVal)}
            </p>
          </div>
          <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Current Membership Tier</p>
            <p className="mt-2 font-display text-2xl font-bold text-[#111315] dark:text-[#F3F4F2]">
              {loyaltyAccount?.tier ?? 'MEMBER'}
            </p>
            <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
              Lifetime Points: <span className="font-mono">{loyaltyAccount?.lifetimePoints ?? 0}</span>
            </p>
          </div>
          <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Your Referral Code</p>
            <p className="mt-2 font-mono text-xl font-bold text-[#111315] dark:text-[#F3F4F2]">
              {loyaltyAccount?.referralCode ?? '—'}
            </p>
            <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
              {loyaltyConfig?.referralBonusPoints ?? 250} bonus pts per valid referral
            </p>
          </div>
        </div>

        <form
          onSubmit={handleApplyReferral}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 flex flex-col gap-3 sm:flex-row sm:items-end dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
              Redeem Friend Referral Code
            </label>
            <input
              type="text"
              value={referralInput}
              onChange={(e) => setReferralInput(e.target.value)}
              disabled={Boolean(loyaltyAccount?.referredByUserId)}
              placeholder={
                loyaltyAccount?.referredByUserId
                  ? 'Referral bonus already redeemed'
                  : 'Enter referral code (e.g. DRV-...)'
              }
              className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] disabled:opacity-60 dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
          </div>
          <button
            type="submit"
            disabled={Boolean(loyaltyAccount?.referredByUserId) || busyId === 'referral'}
            className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
          >
            Apply Referral Code
          </button>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-3.5 flex items-center gap-2">
            <Award className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Points Ledger History
            </h2>
          </div>
          <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
            {(loyaltyAccount?.transactions ?? []).length === 0 ? (
              <p className="p-5 text-xs text-[#525860] dark:text-[#A3AAB2]">
                Confirmed rental settlements automatically earn DRIVORA Rewards points.
              </p>
            ) : (
              loyaltyAccount?.transactions?.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <p className="font-medium text-[#111315] dark:text-[#F3F4F2]">{tx.reason}</p>
                    <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">
                      {formatDateTime(tx.createdAt)} · Ref: <span className="font-mono">{tx.referenceKey}</span>
                    </p>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      tx.deltaPoints >= 0
                        ? 'text-[#0F5E4D] dark:text-[#34C69F]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {tx.deltaPoints >= 0 ? `+${tx.deltaPoints}` : tx.deltaPoints} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activePanel === 'itineraries') {
    return (
      <div className="mt-8 space-y-4">
        {itineraries.length === 0 ? (
          <div className="rounded-xl border border-[#E5E5E0] bg-white p-8 text-center dark:border-[#262C33] dark:bg-[#15191C]">
            <Compass className="mx-auto h-7 w-7 text-[#0F5E4D] dark:text-[#34C69F]" />
            <p className="mt-2 font-display text-base font-bold text-[#111315] dark:text-[#F3F4F2]">
              No Saved Trip Itineraries Yet
            </p>
            <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
              Use the Sri Lanka Route &amp; Trip Planner in the AI Concierge section to generate and save routes.
            </p>
            {onExploreFleet && (
              <button
                type="button"
                onClick={onExploreFleet}
                className="mt-4 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
              >
                Open Fleet &amp; Route Planner
              </button>
            )}
          </div>
        ) : (
          itineraries.map((it) => (
            <div
              key={it.id}
              className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
                    {it.originCity} → {it.destinationCity} · {it.estimatedDays} Days
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
                    {it.title}
                  </h3>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                    AI Est. Budget: {formatLkr(it.estimatedBudgetLkr)}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === it.id}
                    onClick={() => handleDeleteItinerary(it.id)}
                    className="rounded border border-[#D4D4CE] px-2.5 py-1 text-xs text-[#991B1B] hover:bg-[#FEF2F2] dark:border-[#323A44] dark:text-[#FCA5A5] cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {it.aiNotes && (
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">{it.aiNotes}</p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {it.stops.map((stop) => (
                  <div
                    key={stop.day}
                    className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-3 text-xs dark:border-[#262C33] dark:bg-[#1B2025]"
                  >
                    <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                      Day {stop.day}: {stop.location}
                    </p>
                    <p className="mt-1 text-[#525860] dark:text-[#A3AAB2]">{stop.highlights}</p>
                    <p className="mt-1 text-[11px] text-[#737982] dark:text-[#868F99]">
                      Stay: {stop.accommodationArea} · {stop.fuelOrChargeTip}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  if (activePanel === 'fines') {
    return (
      <div className="mt-8 space-y-4">
        <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]">
          Traffic fines and violation notices logged here do not assign automated legal liability or deduct security deposits without an evidence review. You may attach a dispute note for fleet operations review.
        </div>

        {fines.length === 0 ? (
          <div className="rounded-xl border border-[#E5E5E0] bg-white p-8 text-center text-xs text-[#525860] dark:border-[#262C33] dark:bg-[#15191C] dark:text-[#A3AAB2]">
            No traffic fine or violation records associated with your reservations.
          </div>
        ) : (
          fines.map((fine) => (
            <div
              key={fine.id}
              className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {fine.fineRef} · {fine.bookingCode || fine.bookingId}
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                    {fine.violation}
                  </p>
                  <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
                    {fine.vehicleName} · Date: {formatDateTime(fine.occurredAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-base font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                    {formatLkr(fine.amountLkr)}
                  </p>
                  <span className={`text-xs font-semibold ${statusColorClass(fine.status)}`}>
                    {statusLabel(fine.status)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {fine.supportingDocKey && (
                  <PrivateAssetViewer
                    apiPath={`/api/fines/${fine.id}/document`}
                    label="Supporting Notice"
                    compact
                  />
                )}
                {!['PAID', 'RESOLVED', 'DISPUTED'].includes(fine.status) && (
                  <button
                    type="button"
                    onClick={() => setDisputeFineId(fine.id)}
                    className="rounded border border-[#D4D4CE] px-2.5 py-1 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:text-[#F3F4F2] cursor-pointer"
                  >
                    Submit Dispute Note
                  </button>
                )}
              </div>

              {fine.customerDisputeNote && (
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
                  Your Dispute Note: {fine.customerDisputeNote}
                </p>
              )}
              {fine.resolutionNote && (
                <p className="text-xs text-[#0F5E4D] dark:text-[#34C69F]">
                  Operations Review: {fine.resolutionNote}
                </p>
              )}

              {disputeFineId === fine.id && (
                <form onSubmit={handleDisputeFine} className="space-y-2 pt-2 border-t border-[#EFEFEA] dark:border-[#20262C]">
                  <textarea
                    required
                    rows={2}
                    value={disputeNote}
                    onChange={(e) => setDisputeNote(e.target.value)}
                    placeholder="Provide explanation or supporting context (min 6 characters)..."
                    className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busyId === fine.id}
                      className="rounded-lg bg-[#0F5E4D] px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                    >
                      Submit Dispute
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisputeFineId(null)}
                      className="rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs text-[#525860] dark:border-[#323A44] dark:text-[#A3AAB2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))
        )}
      </div>
    );
  }

  // activePanel === 'safety': Handover & Inspections, Delivery Progress, Deposits, Incidents, Roadside & Insurance
  return (
    <div className="mt-8 space-y-6">
      {/* Roadside Emergency & Insurance Banner */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-2 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="flex items-center gap-2 text-[#B45309] dark:text-[#FBBF24]">
            <LifeBuoy className="h-4 w-4" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Sri Lanka Roadside &amp; Emergency Info
            </h2>
          </div>
          <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
            {roadsideConfig?.emergencyGuidance ?? 'Dial 119 (Police) or 1990 (Suwa Seriya Ambulance) for urgent medical or safety emergencies.'}
          </p>
          <p className="text-[11px] text-[#737982] dark:text-[#868F99]">
            {roadsideConfig?.dispatchNotice ?? 'Dispatch phone integration is not active; requests are routed directly to DRIVORA Fleet Operations.'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-2 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="flex items-center gap-2 text-[#0F5E4D] dark:text-[#34C69F]">
            <ShieldCheck className="h-4 w-4" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Protection &amp; Insurance Disclosures
            </h2>
          </div>
          {insuranceConfig && !insuranceConfig.isCompanyApproved && (
            <p className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
              {insuranceConfig.draftNotice}
            </p>
          )}
          <div className="space-y-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
            {(insuranceConfig?.plans ?? []).map((p) => (
              <p key={p.code}>
                <strong className="text-[#111315] dark:text-[#F3F4F2]">{p.name}</strong> ·{' '}
                {p.dailyFeeLkr === 0 ? 'Included' : `${formatLkr(p.dailyFeeLkr)}/day`} · Excess cap:{' '}
                {formatLkr(p.excessLkr)}
              </p>
            ))}
          </div>
        </div>
      </div>

      {/* Airport / Hotel Delivery Tracking */}
      {deliveries.length > 0 && (
        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Vehicle Delivery &amp; Airport Progress Tracker ({deliveries.length})
            </h2>
          </div>
          <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">
            Real staff delivery milestones are displayed below. Live GPS vehicle telemetry is not claimed.
          </p>
          <div className="space-y-3">
            {deliveries.map((del) => {
              const stageIdx = DELIVERY_STAGE_ORDER.indexOf(del.deliveryStatus);
              return (
                <div
                  key={del.id}
                  className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-4 space-y-2.5 text-xs dark:border-[#262C33] dark:bg-[#1B2025]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                      {del.bookingCode || del.bookingId} · {del.locationType}
                    </span>
                    <span className="font-semibold text-[#0F5E4D] dark:text-[#34C69F]">
                      {statusLabel(del.deliveryStatus)}
                    </span>
                  </div>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">
                    {del.hotelName || del.addressLine || 'Hub Pickup'}
                    {del.flightNumber ? ` · Flight ${del.flightNumber}` : ''}
                    {del.assignedStaffName ? ` · Assigned Coordinator: ${del.assignedStaffName}` : ''}
                  </p>
                  <div className="grid grid-cols-7 gap-1 pt-1">
                    {DELIVERY_STAGE_ORDER.map((st, idx) => (
                      <div key={st} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full ${
                            del.deliveryStatus === 'CANCELLED'
                              ? 'bg-[#FCA5A5]'
                              : stageIdx >= idx
                                ? 'bg-[#0F5E4D] dark:bg-[#34C69F]'
                                : 'bg-[#D4D4CE] dark:bg-[#323A44]'
                          }`}
                        />
                        <p className="text-[9px] text-[#525860] dark:text-[#A3AAB2] truncate">{st}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Digital Vehicle Inspections & Customer Acknowledgement */}
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Digital Handover &amp; Inspection Reports ({inspections.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded border border-[#D4D4CE] px-2.5 py-1 text-xs font-medium text-[#111315] dark:border-[#323A44] dark:text-[#F3F4F2] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print Reports
          </button>
        </div>

        {inspections.length === 0 ? (
          <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
            Inspection reports and staged handover logs appear once operations record pickup or return verification.
          </p>
        ) : (
          <div className="space-y-4">
            {inspections.map((ins) => (
              <div
                key={ins.id}
                className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-4 space-y-2.5 text-xs dark:border-[#262C33] dark:bg-[#1B2025]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                      {ins.inspectionType} INSPECTION · {ins.bookingCode || ins.bookingId}
                    </span>
                    <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                      Odometer: {ins.odometerKm.toLocaleString()} km · Fuel: {ins.fuelLevelPercent}% · Recorded{' '}
                      {formatDateTime(ins.createdAt)}
                    </p>
                  </div>
                  {ins.customerAcknowledgedAt ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F5E4D] dark:text-[#34C69F]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledged
                    </span>
                  ) : null}
                </div>

                {ins.damageRecords.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Documented Condition / Damage:</p>
                    {ins.damageRecords.map((d) => (
                      <p key={d.id} className="text-[#B45309] dark:text-[#FBBF24]">
                        • [{d.section} · {d.severity}] {d.description}
                        {d.isNewAtReturn ? ' (New at return)' : ''}
                      </p>
                    ))}
                  </div>
                )}

                {ins.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {ins.photos.map((p) => (
                      <PrivateAssetViewer
                        key={p.id}
                        apiPath={`/api/inspections/${ins.id}/photos/${p.id}`}
                        label={`${p.section} Photo`}
                        compact
                      />
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-[#737982] dark:text-[#868F99] italic">{ins.legalNotice}</p>

                {!ins.customerAcknowledgedAt && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#D4D4CE] dark:border-[#323A44]">
                    <input
                      type="text"
                      value={ackNoteByInspection[ins.id] ?? ''}
                      onChange={(e) =>
                        setAckNoteByInspection((prev) => ({ ...prev, [ins.id]: e.target.value }))
                      }
                      placeholder="Optional condition observation note"
                      className="flex-1 min-h-[34px] rounded border border-[#D4D4CE] bg-white px-2.5 py-1 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2]"
                    />
                    <button
                      type="button"
                      disabled={busyId === ins.id}
                      onClick={() => handleAckInspection(ins.id)}
                      className="min-h-[34px] rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                    >
                      Acknowledge Inspection Condition
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {handovers.length > 0 && (
          <div className="pt-2 border-t border-[#EFEFEA] dark:border-[#20262C] space-y-2 text-xs">
            <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">Staged Handover Progress</p>
            {handovers.map((h) => (
              <div key={h.id} className="flex items-center justify-between text-[#525860] dark:text-[#A3AAB2]">
                <span>
                  Booking {h.bookingId.slice(0, 8)}… · {h.phase} Handover
                </span>
                <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  Step {h.currentStep} / {h.phase === 'PICKUP' ? 9 : 10}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Security Deposit Ledger */}
      {deposits.length > 0 && (
        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]">
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Security Deposit Ledger ({deposits.length})
          </h2>
          <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
            {deposits.map((d) => (
              <div key={d.id} className="py-3 first:pt-0 last:pb-0 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {d.bookingCode || d.bookingId} · Status: {d.status}
                  </p>
                  {d.deductionReason && (
                    <p className="text-[#991B1B] dark:text-[#FCA5A5]">
                      Deduction Reason: {d.deductionReason}
                    </p>
                  )}
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    Deposit: {formatLkr(d.amountLkr)}
                  </p>
                  <p className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">
                    Held {formatLkr(d.heldAmountLkr)} · Refunded {formatLkr(d.refundedAmountLkr)} · Deducted{' '}
                    {formatLkr(d.deductedAmountLkr)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incident Reporting & Roadside Assistance Request */}
      {bookings.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleCreateIncident}
            className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
          >
            <div className="flex items-center gap-2">
              <FileWarning className="h-4 w-4 text-[#B45309] dark:text-[#FBBF24]" />
              <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                Log Vehicle Incident Report
              </h2>
            </div>
            <select
              value={incBookingId || bookings[0]?.id}
              onChange={(e) => setIncBookingId(e.target.value)}
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>{b.bookingCode} · {b.vehicle?.make} {b.vehicle?.model}</option>
              ))}
            </select>
            <select
              value={incCategory}
              onChange={(e) => setIncCategory(e.target.value as IncidentCategory)}
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              <option value="FLAT_TYRE">Flat Tyre</option>
              <option value="BREAKDOWN">Breakdown / Electrical</option>
              <option value="ACCIDENT">Road Accident</option>
              <option value="DAMAGE">Minor Body Scratch / Damage</option>
              <option value="LOST_KEYS">Lost / Locked Keys</option>
              <option value="OTHER">Other Issue</option>
            </select>
            <input
              required
              value={incLocation}
              onChange={(e) => setIncLocation(e.target.value)}
              placeholder="Location (e.g. Southern Expressway KM 42)"
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <textarea
              required
              rows={2}
              value={incDescription}
              onChange={(e) => setIncDescription(e.target.value)}
              placeholder="Describe what happened..."
              className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <button
              type="submit"
              disabled={busyId === 'incident'}
              className="min-h-[38px] rounded-lg bg-[#111315] px-4 py-2 text-xs font-medium text-white dark:bg-[#0F5E4D] cursor-pointer"
            >
              Submit Incident Report
            </button>

            {incidents.length > 0 && (
              <div className="pt-3 border-t border-[#EFEFEA] dark:border-[#20262C] space-y-2 text-xs">
                {incidents.map((inc) => (
                  <div key={inc.id} className="flex items-center justify-between">
                    <span className="text-[#111315] dark:text-[#F3F4F2]">
                      [{inc.category}] {inc.locationText}
                    </span>
                    <span className="font-mono text-[#525860] dark:text-[#A3AAB2]">{inc.status}</span>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form
            onSubmit={handleCreateRoadside}
            className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#B45309] dark:text-[#FBBF24]" />
              <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                Request Roadside Assistance
              </h2>
            </div>
            <select
              value={roadBookingId || bookings[0]?.id}
              onChange={(e) => setRoadBookingId(e.target.value)}
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>{b.bookingCode} · {b.vehicle?.make} {b.vehicle?.model}</option>
              ))}
            </select>
            <input
              required
              value={roadIssueType}
              onChange={(e) => setRoadIssueType(e.target.value)}
              placeholder="Issue type"
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <label className="flex items-center gap-2 text-xs text-[#525860] dark:text-[#A3AAB2] cursor-pointer">
              <input
                type="checkbox"
                checked={roadLocationOptIn}
                onChange={(e) => setRoadLocationOptIn(e.target.checked)}
                className="h-4 w-4 accent-[#0F5E4D]"
              />
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> Opt-in to share my breakdown location
              </span>
            </label>
            {roadLocationOptIn && (
              <input
                required
                value={roadLocationText}
                onChange={(e) => setRoadLocationText(e.target.value)}
                placeholder="Landmark / Road / Town in Sri Lanka"
                className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
              />
            )}
            <input
              value={roadPhone}
              onChange={(e) => setRoadPhone(e.target.value)}
              placeholder="Contact phone (+94 ...)"
              className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <button
              type="submit"
              disabled={busyId === 'roadside'}
              className="min-h-[38px] rounded-lg bg-[#B45309] px-4 py-2 text-xs font-medium text-white hover:bg-[#92400E] cursor-pointer"
            >
              Send Assistance Request
            </button>

            {roadsideRequests.length > 0 && (
              <div className="pt-3 border-t border-[#EFEFEA] dark:border-[#20262C] space-y-2 text-xs">
                {roadsideRequests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between">
                    <span className="text-[#111315] dark:text-[#F3F4F2]">{r.issueType}</span>
                    <span className="font-mono text-[#525860] dark:text-[#A3AAB2]">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
