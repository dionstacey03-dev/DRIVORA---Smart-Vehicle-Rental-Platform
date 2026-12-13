import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { formatDateTime, formatLkr, statusColorClass, statusLabel } from '../lib/format.ts';
import {
  HANDOVER_PICKUP_STEPS,
  HANDOVER_RETURN_STEPS,
} from '../lib/domainClientTypes.ts';
import type {
  AuthUser,
  BookingRecord,
  BusinessAnalyticsReport,
  CategoryRecord,
  ComplianceDocType,
  ComplianceDocumentRecord,
  CurrencyDisplayConfig,
  CustomerProfileRecord,
  DeliveryScheduleRecord,
  DeliveryStatus,
  DepositRecordDto,
  DepositStatus,
  HandoverPhase,
  HandoverRecordDto,
  IncidentReportRecord,
  IncidentStatus,
  InspectionType,
  InsuranceBusinessConfig,
  KycStatus,
  LocationRecord,
  LoyaltyAccountRecord,
  PartnerApprovalStatus,
  PartnerPayoutRecord,
  PricingRuleRecord,
  ReviewRecord,
  RoadsideAssistanceRecord,
  RoadsideBusinessConfig,
  TrafficFineRecord,
  TrafficFineStatus,
  VehicleInspectionRecord,
  VehiclePartnerRecord,
  VehicleRecord,
} from '../server/types.ts';
import { AdminBiCharts } from './AdminBiCharts.tsx';
import { PrivateAssetViewer } from './PrivateAssetViewer.tsx';
import { ThemePreferenceControl } from './ThemePreferenceControl.tsx';

export type AdminSectionKey =
  | 'overview'
  | 'bookings'
  | 'fleet'
  | 'inspections'
  | 'handover'
  | 'incidents'
  | 'roadside'
  | 'insurance'
  | 'verifications'
  | 'deliveries'
  | 'reviews'
  | 'rewards'
  | 'maintenance'
  | 'compliance'
  | 'analytics'
  | 'pricing'
  | 'partners'
  | 'deposits'
  | 'fines'
  | 'settings';

interface AdminExpansionSectionsProps {
  section: Exclude<AdminSectionKey, 'overview' | 'bookings' | 'fleet' | 'maintenance'>;
  allBookings: BookingRecord[];
  fleet: VehicleRecord[];
  categories: CategoryRecord[];
  locations: LocationRecord[];
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
  onRefreshCore: () => Promise<void>;
}

export function AdminExpansionSections({
  section,
  allBookings,
  fleet,
  categories,
  locations,
  onNotify,
  onError,
  onRefreshCore,
}: AdminExpansionSectionsProps) {
  const [loading, setLoading] = useState(false);

  // State buckets loaded on demand per section
  const [inspections, setInspections] = useState<VehicleInspectionRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverRecordDto[]>([]);
  const [incidents, setIncidents] = useState<IncidentReportRecord[]>([]);
  const [roadside, setRoadside] = useState<RoadsideAssistanceRecord[]>([]);
  const [insuranceCfg, setInsuranceCfg] = useState<InsuranceBusinessConfig | null>(null);
  const [roadsideCfg, setRoadsideCfg] = useState<RoadsideBusinessConfig | null>(null);
  const [currencyCfg, setCurrencyCfg] = useState<CurrencyDisplayConfig | null>(null);
  const [verifications, setVerifications] = useState<Array<{ user: AuthUser; profile: CustomerProfileRecord }>>([]);
  const [deliveries, setDeliveries] = useState<DeliveryScheduleRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [loyaltyAccounts, setLoyaltyAccounts] = useState<
    Array<LoyaltyAccountRecord & { user?: { email: string; fullName: string } }>
  >([]);
  const [complianceDocs, setComplianceDocs] = useState<ComplianceDocumentRecord[]>([]);
  const [analyticsReport, setAnalyticsReport] = useState<BusinessAnalyticsReport | null>(null);
  const [pricingRules, setPricingRules] = useState<PricingRuleRecord[]>([]);
  const [partnersData, setPartnersData] = useState<{
    partners: VehiclePartnerRecord[];
    payouts: PartnerPayoutRecord[];
  }>({ partners: [], payouts: [] });
  const [deposits, setDeposits] = useState<DepositRecordDto[]>([]);
  const [fines, setFines] = useState<TrafficFineRecord[]>([]);

  // Interactive form states
  const [insBookingId, setInsBookingId] = useState('');
  const [insType, setInsType] = useState<InspectionType>('PICKUP');
  const [insOdometer, setInsOdometer] = useState(24500);
  const [insFuel, setInsFuel] = useState(85);
  const [insNotes, setInsNotes] = useState('');
  const [insDamageDesc, setInsDamageDesc] = useState('');
  const [insPhotoSection, setInsPhotoSection] = useState<'FRONT' | 'REAR' | 'LEFT' | 'RIGHT' | 'INTERIOR' | 'ODOMETER' | 'DAMAGE'>('FRONT');
  const [handoverBookingId, setHandoverBookingId] = useState('');
  const [handoverPhase, setHandoverPhase] = useState<HandoverPhase>('PICKUP');

  // Pricing Rule form
  const [ruleName, setRuleName] = useState('');
  const [rulePromo, setRulePromo] = useState('');
  const [ruleMinDays, setRuleMinDays] = useState(1);
  const [ruleDiscountPct, setRuleDiscountPct] = useState(10);
  const [ruleWeekendPct, setRuleWeekendPct] = useState(0);
  const [ruleSeasonalPct, setRuleSeasonalPct] = useState(0);
  const [rulePriority, setRulePriority] = useState(25);
  const [ruleCategoryId, setRuleCategoryId] = useState('');
  const [ruleLocationId, setRuleLocationId] = useState('');

  // Compliance form
  const [compVehicleId, setCompVehicleId] = useState('');
  const [compDocType, setCompDocType] = useState<ComplianceDocType>('INSURANCE');
  const [compTitle, setCompTitle] = useState('');
  const [compRef, setCompRef] = useState('');
  const [compExpiry, setCompExpiry] = useState(() => new Date(Date.now() + 86400000 * 90).toISOString().slice(0, 10));

  // Fine form
  const [fineBookingId, setFineBookingId] = useState('');
  const [fineRef, setFineRef] = useState('');
  const [fineViolation, setFineViolation] = useState('');
  const [fineAmountLkr, setFineAmountLkr] = useState(5000);

  // Deposit adjustment form
  const [depBookingId, setDepBookingId] = useState('');
  const [depAction, setDepAction] = useState<DepositStatus>('RELEASED');
  const [depAmountLkr, setDepAmountLkr] = useState(0);
  const [depReason, setDepReason] = useState('');
  const [depInspectionId, setDepInspectionId] = useState('');

  // Loyalty adjust form
  const [loyUserId, setLoyUserId] = useState('');
  const [loyDelta, setLoyDelta] = useState(200);
  const [loyReason, setLoyReason] = useState('Operations goodwill adjustment');

  // BI Filter state
  const [biVehicleId, setBiVehicleId] = useState('');
  const [biLocationId, setBiLocationId] = useState('');

  useEffect(() => {
    if (!insBookingId && allBookings[0]) setInsBookingId(allBookings[0].id);
    if (!handoverBookingId && allBookings[0]) setHandoverBookingId(allBookings[0].id);
    if (!fineBookingId && allBookings[0]) setFineBookingId(allBookings[0].id);
    if (!depBookingId && allBookings[0]) setDepBookingId(allBookings[0].id);
    if (!compVehicleId && fleet[0]) setCompVehicleId(fleet[0].id);
  }, [allBookings, fleet, insBookingId, handoverBookingId, fineBookingId, depBookingId, compVehicleId]);

  const loadSectionData = useCallback(async () => {
    setLoading(true);
    try {
      switch (section) {
        case 'inspections':
          setInspections(await api.listInspections());
          break;
        case 'handover':
          setHandovers(await api.listAllHandovers());
          break;
        case 'incidents':
          setIncidents(await api.listIncidents());
          break;
        case 'roadside': {
          const [rList, rCfg] = await Promise.all([api.listRoadside(), api.getRoadsideConfig()]);
          setRoadside(rList);
          setRoadsideCfg(rCfg);
          break;
        }
        case 'insurance':
          setInsuranceCfg(await api.getInsuranceConfig());
          break;
        case 'verifications':
          setVerifications(await api.adminListVerifications());
          break;
        case 'deliveries':
          setDeliveries(await api.listDeliveries());
          break;
        case 'reviews':
          setReviews(await api.listReviews(true));
          break;
        case 'rewards': {
          const accs = await api.adminListLoyaltyAccounts();
          setLoyaltyAccounts(accs);
          if (accs[0] && !loyUserId) setLoyUserId(accs[0].userId);
          break;
        }
        case 'compliance':
          setComplianceDocs(await api.listCompliance());
          break;
        case 'analytics':
          setAnalyticsReport(
            await api.adminAnalytics({
              vehicleId: biVehicleId || undefined,
              locationId: biLocationId || undefined,
            })
          );
          break;
        case 'pricing':
          setPricingRules(await api.adminListPricingRules());
          break;
        case 'partners':
          setPartnersData(await api.adminListPartners());
          break;
        case 'deposits': {
          const [deps, ins] = await Promise.all([api.listDeposits(), api.listInspections()]);
          setDeposits(deps);
          setInspections(ins);
          break;
        }
        case 'fines':
          setFines(await api.listTrafficFines());
          break;
        case 'settings': {
          const [insC, rCfg, curCfg] = await Promise.all([
            api.getInsuranceConfig(),
            api.getRoadsideConfig(),
            api.getCurrencyConfig(),
          ]);
          setInsuranceCfg(insC);
          setRoadsideCfg(rCfg);
          setCurrencyCfg(curCfg);
          break;
        }
      }
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : `Unable to load ${section} workspace.`);
    } finally {
      setLoading(false);
    }
  }, [section, biVehicleId, biLocationId, loyUserId, onError]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  async function handleSaveInspection(e: React.FormEvent) {
    e.preventDefault();
    if (!insBookingId) return;
    try {
      await api.upsertInspection({
        bookingId: insBookingId,
        inspectionType: insType,
        odometerKm: Number(insOdometer),
        fuelLevelPercent: Number(insFuel),
        conditionChecklist: {
          tyresOk: true,
          exteriorOk: !insDamageDesc.trim(),
          interiorOk: true,
          lightsSignalsOk: true,
          accessoriesComplete: true,
          cleanlinessOk: true,
          spareWheelPresent: true,
        },
        damageRecords: insDamageDesc.trim()
          ? [
              {
                id: `dmg-${Date.now()}`,
                section: 'EXTERIOR',
                severity: 'MINOR',
                description: insDamageDesc.trim(),
                isNewAtReturn: insType === 'RETURN',
              },
            ]
          : [],
        notes: insNotes.trim() || undefined,
        staffAcknowledge: true,
      });
      setInsDamageDesc('');
      onNotify(`${insType} inspection recorded and signed off by staff.`);
      await loadSectionData();
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Unable to save inspection.');
    }
  }

  async function handleInspectionPhotoUpload(inspectionId: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.uploadInspectionPhoto(inspectionId, {
          section: insPhotoSection,
          filename: file.name,
          contentType: (file.type || 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp',
          dataBase64: String(reader.result),
        });
        onNotify(`Private ${insPhotoSection} inspection photo uploaded.`);
        await loadSectionData();
      } catch (err) {
        onError(err instanceof ApiClientError ? err.message : 'Photo upload failed.');
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAdvanceHandover(bookingId: string, phase: HandoverPhase, stepKey: string) {
    try {
      await api.advanceHandoverStep({ bookingId, phase, stepKey });
      onNotify(`Handover ${phase} advanced (${stepKey}).`);
      await Promise.all([loadSectionData(), onRefreshCore()]);
    } catch (err) {
      onError(err instanceof ApiClientError ? err.message : 'Handover step blocked by safety gate.');
    }
  }

  // Renderers per section
  if (section === 'inspections') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={handleSaveInspection}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Record Digital Pickup / Return Inspection
            </h2>
            <span className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">
              Photos saved to private inspection storage
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={insBookingId}
              onChange={(e) => setInsBookingId(e.target.value)}
              className="sm:col-span-2 min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              {allBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingCode} · {b.vehicle?.make} {b.vehicle?.model}
                </option>
              ))}
            </select>
            <select
              value={insType}
              onChange={(e) => setInsType(e.target.value as InspectionType)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              <option value="PICKUP">PICKUP Inspection</option>
              <option value="RETURN">RETURN Inspection</option>
            </select>
            <input
              type="number"
              required
              value={insOdometer}
              onChange={(e) => setInsOdometer(Number(e.target.value))}
              placeholder="Odometer km"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <input
              type="number"
              min={0}
              max={100}
              required
              value={insFuel}
              onChange={(e) => setInsFuel(Number(e.target.value))}
              placeholder="Fuel %"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <input
              value={insDamageDesc}
              onChange={(e) => setInsDamageDesc(e.target.value)}
              placeholder="Optional scratch/dent record"
              className="sm:col-span-2 min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <button
              type="submit"
              disabled={!insBookingId}
              className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
            >
              Save &amp; Sign Inspection
            </button>
          </div>
          <input
            value={insNotes}
            onChange={(e) => setInsNotes(e.target.value)}
            placeholder="General tyre, cleanliness, accessories & cabin notes..."
            className="w-full min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
          />
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Inspection History &amp; Photo Uploads ({inspections.length})
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span>Section tag:</span>
              <select
                value={insPhotoSection}
                onChange={(e) => setInsPhotoSection(e.target.value as typeof insPhotoSection)}
                className="rounded border border-[#D4D4CE] bg-[#F8F8F6] px-2 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
              >
                {['FRONT', 'REAR', 'LEFT', 'RIGHT', 'INTERIOR', 'ODOMETER', 'DAMAGE'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          {inspections.length === 0 ? (
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">No vehicle inspections recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {inspections.map((ins) => (
                <div
                  key={ins.id}
                  className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-4 space-y-2 text-xs dark:border-[#262C33] dark:bg-[#1B2025]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        {ins.inspectionType} · {ins.bookingCode || ins.bookingId}
                      </span>
                      <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                        ID: {ins.id.slice(0, 8)} · Odometer {ins.odometerKm} km · Fuel {ins.fuelLevelPercent}% · Customer Ack:{' '}
                        {ins.customerAcknowledgedAt ? 'Yes' : 'Pending'}
                      </p>
                    </div>
                    <label className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1 text-xs font-medium text-[#0F5E4D] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#34C69F] cursor-pointer">
                      + Upload {insPhotoSection} Photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleInspectionPhotoUpload(ins.id, e)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {ins.damageRecords.length > 0 && (
                    <p className="text-[#B45309] dark:text-[#FBBF24]">
                      Damages: {ins.damageRecords.map((d) => d.description).join('; ')}
                    </p>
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
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'handover') {
    const steps = handoverPhase === 'PICKUP' ? HANDOVER_PICKUP_STEPS : HANDOVER_RETURN_STEPS;
    const activeRecord = handovers.find(
      (h) => h.bookingId === handoverBookingId && h.phase === handoverPhase
    );
    const completedStep = activeRecord?.currentStep ?? 0;

    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-5 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Staged Digital Vehicle Handover Workflow
            </h2>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              Enforces sequential steps, KYC verification &amp; expiry, inspection capture, and acknowledgement gates.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={handoverBookingId}
              onChange={(e) => setHandoverBookingId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              {allBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingCode} ({b.status})
                </option>
              ))}
            </select>
            <select
              value={handoverPhase}
              onChange={(e) => setHandoverPhase(e.target.value as HandoverPhase)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              <option value="PICKUP">Pickup (9 Steps)</option>
              <option value="RETURN">Return (10 Steps)</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
          {steps.map((st) => {
            const done = completedStep >= st.stepNumber;
            const isNext = completedStep + 1 === st.stepNumber;
            return (
              <div key={st.key} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                      done
                        ? 'bg-[#0F5E4D] text-white'
                        : isNext
                          ? 'border border-[#0F5E4D] text-[#0F5E4D] dark:border-[#34C69F] dark:text-[#34C69F]'
                          : 'bg-[#EFEFEA] text-[#525860] dark:bg-[#1B2025] dark:text-[#A3AAB2]'
                    }`}
                  >
                    {st.stepNumber}
                  </span>
                  <span className="font-medium text-[#111315] dark:text-[#F3F4F2]">
                    {st.label}
                  </span>
                </div>
                {done ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0F5E4D] dark:text-[#34C69F]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!handoverBookingId || !isNext}
                    onClick={() => handleAdvanceHandover(handoverBookingId, handoverPhase, st.key)}
                    className="rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-40 cursor-pointer"
                  >
                    Complete Step
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (section === 'incidents') {
    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Safety &amp; Incident Triage Queue ({incidents.length})
          </h2>
          <button type="button" onClick={loadSectionData} className="text-xs text-[#0F5E4D] dark:text-[#34C69F] cursor-pointer">
            Refresh
          </button>
        </div>
        <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
          {incidents.length === 0 ? (
            <p className="p-6 text-xs text-[#525860] dark:text-[#A3AAB2]">No incident reports submitted.</p>
          ) : (
            incidents.map((inc) => (
              <div key={inc.id} className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
                <div className="space-y-1">
                  <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    [{inc.category}] {inc.bookingCode || inc.bookingId} · {inc.locationText}
                  </p>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">{inc.description}</p>
                  {inc.photoBlobKeys.length > 0 && (
                    <div className="flex gap-2 pt-1">
                      {inc.photoBlobKeys.map((p, idx) => (
                        <PrivateAssetViewer
                          key={p.id}
                          apiPath={`/api/incidents/${inc.id}/photos/${p.id}`}
                          label={`Scene Photo ${idx + 1}`}
                          compact
                        />
                      ))}
                    </div>
                  )}
                </div>
                <select
                  value={inc.status}
                  onChange={async (e) => {
                    await api.updateIncidentAdmin(inc.id, { status: e.target.value as IncidentStatus });
                    onNotify('Incident status updated.');
                    await loadSectionData();
                  }}
                  className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
                >
                  {['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'roadside') {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 text-xs space-y-1 dark:border-[#262C33] dark:bg-[#15191C]">
          <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
            External Dispatch Integration: {roadsideCfg?.configured ? 'Configured' : 'Unconfigured (Ops Queue Only)'}
          </p>
          <p className="text-[#525860] dark:text-[#A3AAB2]">{roadsideCfg?.dispatchNotice}</p>
          <p className="text-[#525860] dark:text-[#A3AAB2]">{roadsideCfg?.emergencyGuidance}</p>
        </div>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {roadside.length === 0 ? (
            <p className="p-6 text-xs text-[#525860] dark:text-[#A3AAB2]">No active roadside assistance requests.</p>
          ) : (
            roadside.map((r) => (
              <div key={r.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {r.bookingCode || r.bookingId} · {r.issueType}
                  </p>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">
                    Location shared: {r.locationOptIn ? r.sharedLocationText || 'Yes' : 'Not shared'} · Phone:{' '}
                    {r.contactPhone || 'On file'}
                  </p>
                </div>
                <select
                  value={r.status}
                  onChange={async (e) => {
                    await api.updateRoadsideAdmin(r.id, { status: e.target.value as RoadsideAssistanceRecord['status'] });
                    onNotify('Roadside assistance status updated.');
                    await loadSectionData();
                  }}
                  className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
                >
                  {['REQUESTED', 'DISPATCH_PENDING', 'ASSISTED', 'RESOLVED', 'CANCELLED'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'insurance') {
    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Insurance &amp; Protection Coverage Plans
            </h2>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              {insuranceCfg?.isCompanyApproved
                ? 'Company-approved underwriting policy active.'
                : insuranceCfg?.draftNotice}
            </p>
          </div>
          {insuranceCfg && (
            <button
              type="button"
              onClick={async () => {
                const updated = await api.adminSaveSetting('insurance', {
                  ...insuranceCfg,
                  isCompanyApproved: !insuranceCfg.isCompanyApproved,
                });
                setInsuranceCfg(updated as InsuranceBusinessConfig);
                onNotify('Insurance policy approval flag updated.');
              }}
              className="rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] dark:border-[#323A44] dark:text-[#F3F4F2] cursor-pointer"
            >
              {insuranceCfg.isCompanyApproved ? 'Revert to Draft Notice' : 'Mark Underwriting Approved'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {insuranceCfg?.plans.map((p) => (
            <div key={p.code} className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-4 space-y-2 text-xs dark:border-[#262C33] dark:bg-[#1B2025]">
              <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">{p.name}</p>
              <p className="font-mono text-[#0F5E4D] dark:text-[#34C69F]">
                Fee: {p.dailyFeeLkr === 0 ? 'Included' : `${formatLkr(p.dailyFeeLkr)}/day`} · Excess:{' '}
                {formatLkr(p.excessLkr)}
              </p>
              <p className="text-[#525860] dark:text-[#A3AAB2]">Inclusions: {p.inclusions.join(' · ')}</p>
              <p className="text-[#737982] dark:text-[#868F99]">Exclusions: {p.exclusions.join(' · ')}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'verifications') {
    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Driver Eligibility &amp; Multi-Document Verification Queue ({verifications.length})
          </h2>
          <button type="button" onClick={loadSectionData} className="text-xs text-[#0F5E4D] dark:text-[#34C69F] cursor-pointer">
            Refresh
          </button>
        </div>
        <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
          {verifications.length === 0 ? (
            <p className="p-6 text-xs text-[#525860] dark:text-[#A3AAB2]">No driver profiles queued.</p>
          ) : (
            verifications.map(({ user: u, profile }) => (
              <div key={u.id} className="p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {u.fullName} ({u.email}) · {profile.nationalityType ?? 'SRI_LANKAN'}
                  </p>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">
                    NIC/Passport: <span className="font-mono">{profile.nicOrPassport || '—'}</span> · Licence:{' '}
                    <span className="font-mono">{profile.driverLicenseNo || '—'}</span> · Expiry:{' '}
                    {profile.licenseExpiry?.slice(0, 10) || '—'} · Additional Drivers:{' '}
                    {profile.additionalDrivers?.length ?? 0}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {profile.licenseDocKey && (
                      <PrivateAssetViewer
                        apiPath={`/api/admin/customers/${u.id}/document?category=LICENSE`}
                        label="Licence Doc"
                        compact
                      />
                    )}
                    {profile.nicDocKey && (
                      <PrivateAssetViewer
                        apiPath={`/api/admin/customers/${u.id}/document?category=NIC`}
                        label="NIC Doc"
                        compact
                      />
                    )}
                    {profile.passportDocKey && (
                      <PrivateAssetViewer
                        apiPath={`/api/admin/customers/${u.id}/document?category=PASSPORT`}
                        label="Passport Doc"
                        compact
                      />
                    )}
                  </div>
                </div>

                <select
                  value={profile.kycStatus}
                  onChange={async (e) => {
                    await api.adminReviewKyc(u.id, { kycStatus: e.target.value as KycStatus });
                    onNotify(`KYC status updated for ${u.fullName}.`);
                    await loadSectionData();
                  }}
                  className={`rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs font-medium dark:border-[#323A44] dark:bg-[#1B2025] ${statusColorClass(profile.kycStatus)}`}
                >
                  {[
                    'UNVERIFIED',
                    'PENDING_REVIEW',
                    'VERIFIED',
                    'REJECTED',
                    'EXPIRED',
                    'REQUIRES_ADDITIONAL_DOCUMENTS',
                  ].map((st) => (
                    <option key={st} value={st}>{statusLabel(st)}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'deliveries') {
    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-4">
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Airport (BIA), Hotel &amp; Custom Location Deliveries ({deliveries.length})
          </h2>
        </div>
        <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
          {deliveries.length === 0 ? (
            <p className="p-6 text-xs text-[#525860] dark:text-[#A3AAB2]">No scheduled off-hub deliveries yet.</p>
          ) : (
            deliveries.map((del) => (
              <div key={del.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {del.bookingCode || del.bookingId} · {del.locationType} ({formatLkr(del.deliveryFeeLkr)})
                  </p>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">
                    {del.hotelName || del.addressLine || 'Custom Delivery'}
                    {del.flightNumber ? ` · Flight ${del.flightNumber}` : ''} · Scheduled{' '}
                    {formatDateTime(del.scheduledAt)}
                  </p>
                </div>
                <select
                  value={del.deliveryStatus}
                  onChange={async (e) => {
                    await api.updateDeliveryAdmin(del.id, {
                      deliveryStatus: e.target.value as DeliveryStatus,
                      assignedStaffName: del.assignedStaffName || 'Colombo Dispatch Coordinator',
                    });
                    onNotify('Delivery progress updated.');
                    await loadSectionData();
                  }}
                  className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
                >
                  {[
                    'REQUESTED',
                    'CONFIRMED',
                    'PREPARING',
                    'DISPATCHED',
                    'ARRIVED',
                    'DELIVERED',
                    'COLLECTED',
                    'CANCELLED',
                  ].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'reviews') {
    return (
      <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
        <div className="px-5 py-4">
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Verified Customer Reviews &amp; Moderation ({reviews.length})
          </h2>
        </div>
        {reviews.length === 0 ? (
          <p className="p-6 text-xs text-[#525860] dark:text-[#A3AAB2]">No verified customer reviews yet.</p>
        ) : (
          reviews.map((rev) => (
            <div key={rev.id} className="p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {rev.rating}★ — {rev.title} ({rev.authorName})
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">{rev.comment}</p>
              </div>
              <select
                value={rev.moderationStatus ?? 'APPROVED'}
                onChange={async (e) => {
                  await api.adminModerateReview(rev.id, {
                    moderationStatus: e.target.value as 'APPROVED' | 'PENDING' | 'HIDDEN',
                  });
                  onNotify('Review moderation status saved.');
                  await loadSectionData();
                }}
                className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
              >
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending</option>
                <option value="HIDDEN">Hidden</option>
              </select>
            </div>
          ))
        )}
      </div>
    );
  }

  if (section === 'rewards') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!loyUserId) return;
            await api.adminAdjustLoyaltyPoints({
              userId: loyUserId,
              deltaPoints: Number(loyDelta),
              reason: loyReason,
            });
            onNotify('Audit-logged loyalty points adjustment applied.');
            await loadSectionData();
          }}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Adjust Member DRIVORA Rewards Points
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={loyUserId}
              onChange={(e) => setLoyUserId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            >
              {loyaltyAccounts.map((a) => (
                <option key={a.id} value={a.userId}>
                  {a.user?.fullName || a.userId} ({a.pointsBalance} pts)
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              value={loyDelta}
              onChange={(e) => setLoyDelta(Number(e.target.value))}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <input
              required
              value={loyReason}
              onChange={(e) => setLoyReason(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
            <button
              type="submit"
              disabled={!loyUserId}
              className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
            >
              Apply Points
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {loyaltyAccounts.map((a) => (
            <div key={a.id} className="px-5 py-3 flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {a.user?.fullName || a.userId} · {a.tier}
                </p>
                <p className="font-mono text-[#525860] dark:text-[#A3AAB2]">Code: {a.referralCode}</p>
              </div>
              <span className="font-mono font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                {a.pointsBalance} pts ({a.lifetimePoints} lifetime)
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'compliance') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
          <div>
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Fleet Compliance &amp; Expiry Enforcement
            </h2>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              Vehicles with expired mandatory certificates are automatically blocked from customer booking availability.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await api.adminScanComplianceExpiries(30);
              onNotify(`Scanned ${res.checkedCount} compliance documents (${res.alertsGenerated} new expiry notifications sent).`);
              await Promise.all([loadSectionData(), onRefreshCore()]);
            }}
            className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
          >
            Scan Expiring Documents (30d Window)
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!compVehicleId) return;
            await api.createCompliance({
              vehicleId: compVehicleId,
              docType: compDocType,
              title: compTitle,
              referenceNumber: compRef || undefined,
              expiresAt: new Date(`${compExpiry}T23:59:59Z`).toISOString(),
            });
            setCompTitle('');
            setCompRef('');
            onNotify('Vehicle compliance certificate registered.');
            await Promise.all([loadSectionData(), onRefreshCore()]);
          }}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 grid grid-cols-1 gap-3 sm:grid-cols-5 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <select
            value={compVehicleId}
            onChange={(e) => setCompVehicleId(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          >
            {fleet.map((v) => (
              <option key={v.id} value={v.id}>{v.make} {v.model} ({v.plateNumber})</option>
            ))}
          </select>
          <select
            value={compDocType}
            onChange={(e) => setCompDocType(e.target.value as ComplianceDocType)}
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          >
            <option value="INSURANCE">Insurance</option>
            <option value="REVENUE_LICENCE">Revenue Licence</option>
            <option value="EMISSION_CERT">Emission Cert</option>
            <option value="REGISTRATION">Registration</option>
          </select>
          <input
            required
            value={compTitle}
            onChange={(e) => setCompTitle(e.target.value)}
            placeholder="Title"
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          />
          <input
            type="date"
            required
            value={compExpiry}
            onChange={(e) => setCompExpiry(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
          />
          <button
            type="submit"
            className="min-h-[38px] rounded-lg bg-[#111315] px-4 py-1.5 text-xs font-medium text-white dark:bg-[#0F5E4D] cursor-pointer"
          >
            Add Certificate
          </button>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {complianceDocs.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {d.vehicleName} ({d.plateNumber}) · {d.title} [{d.docType}]
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                  Expires: {d.expiresAt.slice(0, 10)} · Ref: {d.referenceNumber || '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`font-semibold ${statusColorClass(d.status)}`}>
                  {statusLabel(d.status)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const nextYear = new Date(Date.now() + 86400000 * 365).toISOString();
                    await api.adminVerifyOrRenewCompliance(d.id, { expiresAt: nextYear, verify: true });
                    onNotify('Compliance certificate renewed for +12 months and verified.');
                    await Promise.all([loadSectionData(), onRefreshCore()]);
                  }}
                  className="rounded border border-[#D4D4CE] px-2.5 py-1 text-xs font-medium text-[#0F5E4D] dark:border-[#323A44] dark:text-[#34C69F] cursor-pointer"
                >
                  Renew +1 Yr
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 flex flex-wrap items-center justify-between gap-3 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Revenue Analytics &amp; Business Intelligence
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={biVehicleId}
              onChange={(e) => setBiVehicleId(e.target.value)}
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              <option value="">All Vehicles</option>
              {fleet.map((v) => (
                <option key={v.id} value={v.id}>{v.make} {v.model}</option>
              ))}
            </select>
            <select
              value={biLocationId}
              onChange={(e) => setBiLocationId(e.target.value)}
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-2.5 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              <option value="">All Hubs</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.city} ({l.code})</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => api.adminDownloadAnalyticsCsv().catch(() => onError('CSV export failed.'))}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </div>

        {analyticsReport && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Confirmed Rental Revenue</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                  {formatLkr(analyticsReport.confirmedRentalRevenueLkr)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Maintenance &amp; Refunds Outflow</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                  {formatLkr(analyticsReport.maintenanceExpenseLkr + analyticsReport.refundsProcessedLkr)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Net Operating Estimate</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                  {formatLkr(analyticsReport.netOperatingEstimateLkr)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E5E0] bg-white p-4 dark:border-[#262C33] dark:bg-[#15191C]">
                <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Avg Booking Value · Cancel Rate</p>
                <p className="mt-1.5 font-mono text-xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                  {formatLkr(analyticsReport.averageBookingValueLkr)} · {analyticsReport.cancellationRatePercent}%
                </p>
              </div>
            </div>

            <AdminBiCharts report={analyticsReport} />
          </>
        )}
      </div>
    );
  }

  if (section === 'pricing') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await api.adminCreatePricingRule({
              name: ruleName,
              ruleType: rulePromo ? 'PROMO' : ruleSeasonalPct > 0 ? 'SEASONAL' : 'STANDARD',
              categoryId: ruleCategoryId || null,
              locationId: ruleLocationId || null,
              promoCode: rulePromo.trim() ? rulePromo.trim().toUpperCase() : null,
              minDays: Number(ruleMinDays),
              discountPercent: Number(ruleDiscountPct),
              weekendSurchargePercent: Number(ruleWeekendPct),
              seasonalPercent: Number(ruleSeasonalPct),
              chauffeurDailyLkr: 6500,
              priority: Number(rulePriority),
              isActive: true,
            });
            setRuleName('');
            setRulePromo('');
            onNotify('Dynamic pricing rule created.');
            await loadSectionData();
          }}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Create Dynamic Pricing or Promo Rule
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Rule Name (e.g. Kandy Esala Peak)"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              value={rulePromo}
              onChange={(e) => setRulePromo(e.target.value)}
              placeholder="Optional Promo Code"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs uppercase dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              type="number"
              value={ruleMinDays}
              onChange={(e) => setRuleMinDays(Number(e.target.value))}
              placeholder="Min Days"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              type="number"
              value={rulePriority}
              onChange={(e) => setRulePriority(Number(e.target.value))}
              placeholder="Priority (higher wins)"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              type="number"
              value={ruleDiscountPct}
              onChange={(e) => setRuleDiscountPct(Number(e.target.value))}
              placeholder="Discount %"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              type="number"
              value={ruleWeekendPct}
              onChange={(e) => setRuleWeekendPct(Number(e.target.value))}
              placeholder="Weekend +%"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <input
              type="number"
              value={ruleSeasonalPct}
              onChange={(e) => setRuleSeasonalPct(Number(e.target.value))}
              placeholder="Seasonal +%"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
            >
              Add Rule
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={ruleCategoryId}
              onChange={(e) => setRuleCategoryId(e.target.value)}
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              value={ruleLocationId}
              onChange={(e) => setRuleLocationId(e.target.value)}
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              <option value="">All Pickup Hubs</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.city} ({l.code})</option>)}
            </select>
          </div>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {pricingRules.map((r) => (
            <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {r.name} {r.promoCode ? `[PROMO: ${r.promoCode}]` : ''}
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                  Priority {r.priority ?? 10} · Min {r.minDays}d · Discount {r.discountPercent}% · Weekend +{r.weekendSurchargePercent}% · Seasonal +{r.seasonalPercent ?? 0}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await api.adminUpdatePricingRule(r.id, { isActive: !r.isActive });
                    await loadSectionData();
                  }}
                  className="rounded border border-[#D4D4CE] px-2.5 py-1 text-xs dark:border-[#323A44] cursor-pointer"
                >
                  {r.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.adminDeletePricingRule(r.id);
                    await loadSectionData();
                  }}
                  className="rounded border border-[#FCA5A5] px-2.5 py-1 text-xs text-[#991B1B] dark:text-[#FCA5A5] cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'partners') {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          <div className="px-5 py-4">
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Vehicle Owner Partners ({partnersData.partners.length})
            </h2>
          </div>
          {partnersData.partners.length === 0 ? (
            <p className="p-5 text-xs text-[#525860] dark:text-[#A3AAB2]">No vehicle owner partner applications yet.</p>
          ) : (
            partnersData.partners.map((p) => (
              <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                    {p.businessName} ({p.ownerName || p.ownerEmail})
                  </p>
                  <p className="text-[#525860] dark:text-[#A3AAB2]">
                    Phone: {p.contactPhone} · Vehicles: {p.vehicleCount ?? 0} · Commission: {p.commissionPercent}%
                  </p>
                </div>
                <select
                  value={p.approvalStatus}
                  onChange={async (e) => {
                    await api.adminUpdatePartner(p.id, {
                      approvalStatus: e.target.value as PartnerApprovalStatus,
                    });
                    onNotify(`Partner status updated for ${p.businessName}.`);
                    await Promise.all([loadSectionData(), onRefreshCore()]);
                  }}
                  className={`rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs font-medium dark:border-[#323A44] dark:bg-[#1B2025] ${statusColorClass(p.approvalStatus)}`}
                >
                  <option value="PENDING_REVIEW">Pending Review</option>
                  <option value="APPROVED">Approved</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>
            ))
          )}
        </div>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          <div className="px-5 py-4">
            <h3 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Partner Settlement Ledger ({partnersData.payouts.length})
            </h3>
          </div>
          {partnersData.payouts.map((po) => (
            <div key={po.id} className="p-4 flex items-center justify-between text-xs">
              <span className="font-mono text-[#111315] dark:text-[#F3F4F2]">
                {po.bookingCode || po.bookingId} · {po.status}
              </span>
              <span className="font-mono font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                Net {formatLkr(po.netPayoutLkr)} (Gross {formatLkr(po.grossAmountLkr)})
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'deposits') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!depBookingId) return;
            try {
              await api.adminUpdateDeposit(depBookingId, {
                action: depAction,
                amountLkr: Number(depAmountLkr),
                deductionReason: depReason.trim() || undefined,
                evidenceInspectionId: depInspectionId.trim() || undefined,
              });
              onNotify(`Security deposit ledger updated (${depAction}).`);
              setDepReason('');
              await loadSectionData();
            } catch (err) {
              onError(err instanceof ApiClientError ? err.message : 'Deposit update failed.');
            }
          }}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Update Security Deposit Ledger
            </h2>
            <span className="text-[11px] text-[#525860] dark:text-[#A3AAB2]">
              Deductions require documented reason + inspection ID
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={depBookingId}
              onChange={(e) => setDepBookingId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              {allBookings.map((b) => (
                <option key={b.id} value={b.id}>{b.bookingCode}</option>
              ))}
            </select>
            <select
              value={depAction}
              onChange={(e) => setDepAction(e.target.value as DepositStatus)}
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              {['COLLECTED', 'HELD', 'RELEASED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'DEDUCTED', 'DISPUTED', 'RECONCILED'].map(
                (st) => <option key={st} value={st}>{st}</option>
              )}
            </select>
            <input
              type="number"
              value={depAmountLkr}
              onChange={(e) => setDepAmountLkr(Number(e.target.value))}
              placeholder="Amount LKR"
              className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <button
              type="submit"
              className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
            >
              Post Ledger Entry
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              value={depReason}
              onChange={(e) => setDepReason(e.target.value)}
              placeholder="Deduction reason or settlement note"
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            />
            <select
              value={depInspectionId}
              onChange={(e) => setDepInspectionId(e.target.value)}
              className="min-h-[36px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
            >
              <option value="">Optional Evidence Inspection ID</option>
              {inspections.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.inspectionType} · {i.bookingCode || i.bookingId} ({i.id.slice(0, 8)})
                </option>
              ))}
            </select>
          </div>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {deposits.map((d) => (
            <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {d.bookingCode || d.bookingId} · {d.status}
                </p>
                {d.deductionReason && <p className="text-[#991B1B] dark:text-[#FCA5A5]">{d.deductionReason}</p>}
              </div>
              <span className="font-mono tabular-nums text-[#111315] dark:text-[#F3F4F2]">
                Held {formatLkr(d.heldAmountLkr)} · Deducted {formatLkr(d.deductedAmountLkr)} · Refunded{' '}
                {formatLkr(d.refundedAmountLkr)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'fines') {
    return (
      <div className="space-y-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!fineBookingId) return;
            await api.adminCreateTrafficFine({
              bookingId: fineBookingId,
              fineRef,
              violation: fineViolation,
              occurredAt: new Date().toISOString(),
              amountLkr: Number(fineAmountLkr),
            });
            setFineRef('');
            setFineViolation('');
            onNotify('Traffic violation recorded and customer alerted.');
            await loadSectionData();
          }}
          className="rounded-xl border border-[#E5E5E0] bg-white p-5 grid grid-cols-1 gap-3 sm:grid-cols-5 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <select
            value={fineBookingId}
            onChange={(e) => setFineBookingId(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          >
            {allBookings.map((b) => <option key={b.id} value={b.id}>{b.bookingCode}</option>)}
          </select>
          <input
            required
            value={fineRef}
            onChange={(e) => setFineRef(e.target.value)}
            placeholder="SL Police Notice Ref"
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          />
          <input
            required
            value={fineViolation}
            onChange={(e) => setFineViolation(e.target.value)}
            placeholder="Violation Summary"
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
          />
          <input
            type="number"
            required
            value={fineAmountLkr}
            onChange={(e) => setFineAmountLkr(Number(e.target.value))}
            placeholder="LKR Amount"
            className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums dark:border-[#323A44] dark:bg-[#1B2025]"
          />
          <button
            type="submit"
            className="min-h-[38px] rounded-lg bg-[#0F5E4D] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            Record Notice
          </button>
        </form>

        <div className="rounded-xl border border-[#E5E5E0] bg-white divide-y divide-[#EFEFEA] dark:border-[#262C33] dark:bg-[#15191C] dark:divide-[#20262C]">
          {fines.map((f) => (
            <div key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  {f.fineRef} · {f.bookingCode || f.bookingId} · {formatLkr(f.amountLkr)}
                </p>
                <p className="text-[#525860] dark:text-[#A3AAB2]">{f.violation}</p>
                {f.customerDisputeNote && (
                  <p className="text-[#B45309] dark:text-[#FBBF24]">Dispute: {f.customerDisputeNote}</p>
                )}
              </div>
              <select
                value={f.status}
                onChange={async (e) => {
                  await api.adminUpdateTrafficFine(f.id, { status: e.target.value as TrafficFineStatus });
                  onNotify('Traffic fine status updated.');
                  await loadSectionData();
                }}
                className="rounded border border-[#D4D4CE] bg-white px-2.5 py-1.5 text-xs dark:border-[#323A44] dark:bg-[#1B2025]"
              >
                {['RECORDED', 'UNDER_REVIEW', 'CUSTOMER_NOTIFIED', 'PAYMENT_PENDING', 'PAID', 'DISPUTED', 'RESOLVED'].map(
                  (st) => <option key={st} value={st}>{st}</option>
                )}
              </select>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // section === 'settings'
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
        <div>
          <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
            Interface Appearance &amp; Theme Preference
          </h2>
          <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
            Choose System default to follow your operating system theme automatically, or lock Light / Dark mode for this console.
          </p>
        </div>
        <ThemePreferenceControl />
      </div>

      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Multi-Currency Display Configuration
            </h2>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              Authoritative settlement remains strictly in LKR. Secondary display options unlock only when configured.
            </p>
          </div>
          {currencyCfg && (
            <button
              type="button"
              onClick={async () => {
                const nextConfigured = !currencyCfg.ratesConfigured;
                const saved = await api.adminSaveSetting('currency', {
                  ...currencyCfg,
                  ratesConfigured: nextConfigured,
                  providerName: nextConfigured ? 'DRIVORA Admin Manual Reference' : 'Unconfigured',
                  updatedAt: new Date().toISOString(),
                  ratesFromLkr: nextConfigured
                    ? { USD: 0.0033, EUR: 0.0031, GBP: 0.0026 }
                    : {},
                });
                setCurrencyCfg(saved as CurrencyDisplayConfig);
                onNotify('Display currency policy updated.');
              }}
              className="rounded-lg border border-[#D4D4CE] px-3 py-1.5 text-xs font-medium text-[#111315] dark:border-[#323A44] dark:text-[#F3F4F2] cursor-pointer"
            >
              {currencyCfg.ratesConfigured ? 'Disable FX Estimates' : 'Configure Display FX Estimates'}
            </button>
          )}
        </div>
        <p className="font-mono text-xs text-[#525860] dark:text-[#A3AAB2]">
          Rates Configured: {currencyCfg?.ratesConfigured ? 'YES (USD/EUR/GBP Estimates Enabled)' : 'NO (Strict LKR Only)'}
        </p>
      </div>

      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-2 text-xs dark:border-[#262C33] dark:bg-[#15191C]">
        <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
          Operational Config Integrity Notice
        </p>
        <p className="text-[#525860] dark:text-[#A3AAB2]">
          Roadside configured: {roadsideCfg?.configured ? 'Yes' : 'No'} · Protection Policy Approved:{' '}
          {insuranceCfg?.isCompanyApproved ? 'Yes' : 'Draft Notice Active'}
        </p>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-[#525860]">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Loading settings...
        </div>
      )}
    </div>
  );
}
