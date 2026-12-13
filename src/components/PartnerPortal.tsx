import { useCallback, useEffect, useState } from 'react';
import { Building2, Car, CheckCircle2, FileCheck2, RefreshCw, ShieldAlert } from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { formatDateTime, formatLkr, statusColorClass, statusLabel } from '../lib/format.ts';
import type {
  AuthUser,
  BookingRecord,
  CategoryRecord,
  ComplianceDocType,
  ComplianceDocumentRecord,
  LocationRecord,
  PartnerPayoutRecord,
  VehiclePartnerRecord,
  VehicleRecord,
} from '../server/types.ts';
import { BookingStatusBadge } from './BookingStatusBadge.tsx';

interface PartnerPortalProps {
  user: AuthUser | null;
  categories: CategoryRecord[];
  locations: LocationRecord[];
  onRequireAuth: () => void;
  onUserUpdated: (user: AuthUser) => void;
}

export function PartnerPortal({
  user,
  categories,
  locations,
  onRequireAuth,
  onUserUpdated,
}: PartnerPortalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [partner, setPartner] = useState<VehiclePartnerRecord | null>(null);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [payouts, setPayouts] = useState<PartnerPayoutRecord[]>([]);
  const [complianceDocs, setComplianceDocs] = useState<ComplianceDocumentRecord[]>([]);

  // Partner application form
  const [businessName, setBusinessName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [bankSummary, setBankSummary] = useState('');

  // Partner vehicle listing form
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [vin, setVin] = useState('');
  const [dailyRateLkr, setDailyRateLkr] = useState(24000);
  const [securityDepositLkr, setSecurityDepositLkr] = useState(50000);
  const [categoryId, setCategoryId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [description, setDescription] = useState('');

  // Compliance doc form
  const [compVehicleId, setCompVehicleId] = useState('');
  const [compDocType, setCompDocType] = useState<ComplianceDocType>('INSURANCE');
  const [compTitle, setCompTitle] = useState('');
  const [compRef, setCompRef] = useState('');
  const [compExpiry, setCompExpiry] = useState(() => {
    const d = new Date(Date.now() + 86400000 * 180);
    return d.toISOString().slice(0, 10);
  });

  useEffect(() => {
    if (categories.length && !categoryId) setCategoryId(categories[0].id);
    if (locations.length && !locationId) setLocationId(locations[0].id);
  }, [categories, locations, categoryId, locationId]);

  const loadPartnerWorkspace = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getPartnerMe();
      setPartner(data.partner);
      setVehicles(data.vehicles);
      setBookings(data.bookings);
      setPayouts(data.payouts);
      if (data.vehicles.length && !compVehicleId) {
        setCompVehicleId(data.vehicles[0].id);
      }
      if (data.partner && (user.role === 'PARTNER' || user.role === 'ADMIN')) {
        const docs = await api.listCompliance().catch(() => []);
        setComplianceDocs(docs);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load partner portal.');
    } finally {
      setLoading(false);
    }
  }, [user, compVehicleId]);

  useEffect(() => {
    loadPartnerWorkspace();
  }, [loadPartnerWorkspace]);

  if (!user) {
    return (
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 py-14">
        <div className="mx-auto max-w-xl rounded-xl border border-[#E5E5E0] bg-white p-8 text-center dark:border-[#262C33] dark:bg-[#15191C]">
          <Building2 className="mx-auto h-8 w-8 text-[#0F5E4D] dark:text-[#34C69F]" />
          <h1 className="mt-3 font-display text-2xl font-bold text-[#111315] dark:text-[#F3F4F2]">
            DRIVORA Vehicle Partner Portal
          </h1>
          <p className="mt-2 text-sm text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
            List inspected Sri Lankan fleet vehicles with DRIVORA operations oversight, isolated booking visibility, compliance verification, and itemized LKR payout ledgers.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
          >
            Sign In to Apply or Manage Fleet
          </button>
        </div>
      </section>
    );
  }

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const created = await api.applyAsPartner({
        businessName: businessName.trim(),
        contactPhone: contactPhone.trim(),
        bankAccountSummary: bankSummary.trim() || undefined,
      });
      setPartner(created);
      const meRes = await api.me().catch(() => ({ user }));
      if (meRes.user) onUserUpdated(meRes.user);
      setNotice('Partner application submitted. An administrator must approve your partner account before vehicles go live.');
      await loadPartnerWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit partner application.');
    }
  }

  async function handleAddPartnerVehicle(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.partnerCreateVehicle({
        plateNumber: plateNumber.trim(),
        vin: vin.trim(),
        make: make.trim(),
        model: model.trim(),
        year: 2024,
        transmission: 'AUTOMATIC',
        fuelType: 'HYBRID',
        seats: 5,
        luggageCapacity: 3,
        dailyRateLkr: Number(dailyRateLkr),
        securityDepositLkr: Number(securityDepositLkr),
        mileageKm: 12000,
        categoryId,
        locationId,
        features: ['A/C', 'Reverse Camera', 'Bluetooth Audio'],
        description: description.trim() || `${make} ${model} listed via verified Sri Lanka partner fleet.`,
      });
      setMake('');
      setModel('');
      setPlateNumber('');
      setVin('');
      setDescription('');
      setNotice('Partner vehicle registered cleanly.');
      await loadPartnerWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to list vehicle.');
    }
  }

  async function handleAddComplianceDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!compVehicleId) return;
    setError(null);
    setNotice(null);
    try {
      await api.createCompliance({
        vehicleId: compVehicleId,
        docType: compDocType,
        title: compTitle.trim(),
        referenceNumber: compRef.trim() || undefined,
        expiresAt: new Date(`${compExpiry}T23:59:59Z`).toISOString(),
      });
      setCompTitle('');
      setCompRef('');
      setNotice('Compliance certificate logged for operations verification.');
      await loadPartnerWorkspace();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add compliance record.');
    }
  }

  const totalNetPayoutsLkr = payouts.reduce((s, p) => s + p.netPayoutLkr, 0);

  return (
    <section className="mx-auto max-w-[1280px] px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col gap-3 border-b border-[#E5E5E0] dark:border-[#262C33] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">
            Partner Operations · {user.email}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]">
            {partner ? partner.businessName : 'Vehicle Owner & Fleet Partner Onboarding'}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {partner && (
            <span className="rounded-lg border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs font-semibold text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2]">
              Status:{' '}
              <span className={statusColorClass(partner.approvalStatus)}>
                {statusLabel(partner.approvalStatus)}
              </span>{' '}
              · {partner.commissionPercent}% Platform Fee
            </span>
          )}
          <button
            type="button"
            onClick={loadPartnerWorkspace}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
          {error}
        </div>
      )}

      {!partner ? (
        <form
          onSubmit={handleApply}
          className="max-w-xl rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C]"
        >
          <h2 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
            Submit Vehicle Partner Application
          </h2>
          <p className="text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">
            Upon submission, DRIVORA administrators review your Sri Lanka registration, revenue licences, and insurance coverage prior to enabling active vehicle listings.
          </p>
          <div>
            <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
              Business / Fleet Owner Name
            </label>
            <input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Ceylon Touring Holdings (Pvt) Ltd"
              className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
              Primary Operations Contact Number
            </label>
            <input
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+94 77 123 4567"
              className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">
              Bank Settlement Summary (Optional Reference)
            </label>
            <input
              value={bankSummary}
              onChange={(e) => setBankSummary(e.target.value)}
              placeholder="Sampath Bank · Colombo Corporate Branch · Ref ending 4821"
              className="w-full min-h-[42px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] cursor-pointer"
          >
            Submit Partner Onboarding Application
          </button>
        </form>
      ) : (
        <>
          {partner.approvalStatus !== 'APPROVED' && (
            <div className="flex items-start gap-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-xs text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/45 dark:text-[#FCD34D]">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Partner Approval Status: {statusLabel(partner.approvalStatus)}
                </p>
                <p className="mt-1">
                  Vehicle creation and public marketplace visibility remain locked until a DRIVORA administrator approves your partner account.
                </p>
              </div>
            </div>
          )}

          {/* KPI Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
              <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Assigned Partner Vehicles</p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                {vehicles.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
              <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Partner Reservations</p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                {bookings.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
              <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">Recorded Net Earnings Ledger</p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                {formatLkr(totalNetPayoutsLkr)}
              </p>
            </div>
          </div>

          {/* Payout Provider Transparency Notice */}
          <div className="rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] px-4 py-3 text-xs text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
            Automated bank payout rail is not configured in this environment. All settled rental splits are recorded honestly as <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">PENDING_PROVIDER_CONFIG</span> for Sri Lanka bank settlement reconciliation.
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* List New Vehicle */}
            <form
              onSubmit={handleAddPartnerVehicle}
              className="lg:col-span-6 rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
            >
              <div className="flex items-center gap-2">
                <Car className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  List Partner Vehicle
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Make (e.g. Honda)"
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  required
                  placeholder="Model (e.g. Vezel RS)"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  required
                  placeholder="Plate (e.g. WP CAK-7120)"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  required
                  placeholder="VIN / Chassis No."
                  value={vin}
                  onChange={(e) => setVin(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  type="number"
                  required
                  value={dailyRateLkr}
                  onChange={(e) => setDailyRateLkr(Number(e.target.value))}
                  placeholder="Daily LKR"
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  type="number"
                  required
                  value={securityDepositLkr}
                  onChange={(e) => setSecurityDepositLkr(Number(e.target.value))}
                  placeholder="Deposit LKR"
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>{l.city} ({l.code})</option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe vehicle service history, trim, and Sri Lanka touring readiness..."
                className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
              />
              <button
                type="submit"
                disabled={partner.approvalStatus !== 'APPROVED'}
                className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
              >
                {partner.approvalStatus === 'APPROVED' ? 'Publish Partner Vehicle' : 'Awaiting Admin Approval'}
              </button>
            </form>

            {/* Add Compliance Certificate */}
            <form
              onSubmit={handleAddComplianceDoc}
              className="lg:col-span-6 rounded-xl border border-[#E5E5E0] bg-white p-5 space-y-3 dark:border-[#262C33] dark:bg-[#15191C]"
            >
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  Submit Vehicle Compliance Document
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={compVehicleId}
                  onChange={(e) => setCompVehicleId(e.target.value)}
                  className="col-span-2 min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  {vehicles.length === 0 && <option value="">No partner vehicles yet</option>}
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>{v.make} {v.model} ({v.plateNumber})</option>
                  ))}
                </select>
                <select
                  value={compDocType}
                  onChange={(e) => setCompDocType(e.target.value as ComplianceDocType)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  <option value="INSURANCE">Insurance Policy</option>
                  <option value="REVENUE_LICENCE">DMT Revenue Licence</option>
                  <option value="EMISSION_CERT">Emission Certificate</option>
                  <option value="REGISTRATION">Registration (CR)</option>
                  <option value="PARTNER_AGREEMENT">Partner Agreement</option>
                </select>
                <input
                  type="date"
                  required
                  value={compExpiry}
                  onChange={(e) => setCompExpiry(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs tabular-nums text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  required
                  placeholder="Document Title (e.g. Sri Lanka Insurance Comprehensive)"
                  value={compTitle}
                  onChange={(e) => setCompTitle(e.target.value)}
                  className="col-span-2 min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
                <input
                  placeholder="Policy / Certificate Reference No."
                  value={compRef}
                  onChange={(e) => setCompRef(e.target.value)}
                  className="col-span-2 min-h-[38px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-1.5 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
              </div>
              <button
                type="submit"
                disabled={vehicles.length === 0}
                className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
              >
                Upload Compliance Metadata
              </button>
            </form>
          </div>

          {/* Partner Fleet & Bookings */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
              <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-3.5">
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  Partner Fleet ({vehicles.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                {vehicles.length === 0 ? (
                  <p className="p-5 text-xs text-[#525860] dark:text-[#A3AAB2]">No vehicles listed yet.</p>
                ) : (
                  vehicles.map((v) => (
                    <div key={v.id} className="flex items-center justify-between px-5 py-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                          {v.year} {v.make} {v.model} ({v.plateNumber})
                        </p>
                        <p className="text-[#525860] dark:text-[#A3AAB2]">
                          Compliance: {v.complianceStatus ?? 'VALID'} · {v.location?.city}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                        {formatLkr(v.dailyRateLkr)}/day
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
              <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-3.5">
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  Partner Earnings &amp; Payout Ledger ({payouts.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                {payouts.length === 0 ? (
                  <p className="p-5 text-xs text-[#525860] dark:text-[#A3AAB2]">
                    Payout entries appear when confirmed payments settle for your fleet.
                  </p>
                ) : (
                  payouts.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-5 py-3 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                          {p.bookingCode || p.bookingId}
                        </p>
                        <p className="text-[#525860] dark:text-[#A3AAB2]">
                          Gross {formatLkr(p.grossAmountLkr)} − Fee {formatLkr(p.commissionLkr)} · {p.status}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                        {formatLkr(p.netPayoutLkr)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {bookings.length > 0 && (
            <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
              <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-3.5">
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  Scoped Reservations on Partner Fleet ({bookings.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                {bookings.map((bk) => (
                  <div key={bk.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        {bk.bookingCode}
                      </span>{' '}
                      <BookingStatusBadge status={bk.status} size="sm" />
                      <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">
                        {formatDateTime(bk.pickupAt)} → {formatDateTime(bk.dropoffAt)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                      {formatLkr(bk.totalAmountLkr)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {complianceDocs.length > 0 && (
            <div className="rounded-xl border border-[#E5E5E0] bg-white overflow-hidden dark:border-[#262C33] dark:bg-[#15191C]">
              <div className="border-b border-[#E5E5E0] dark:border-[#262C33] px-5 py-3.5 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" />
                <h2 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
                  Submitted Compliance Certificates ({complianceDocs.length})
                </h2>
              </div>
              <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                {complianceDocs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-5 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        {d.title} ({d.docType})
                      </p>
                      <p className="text-[#525860] dark:text-[#A3AAB2]">
                        {d.vehicleName} · Expires {d.expiresAt.slice(0, 10)}
                      </p>
                    </div>
                    <span className={`font-semibold ${statusColorClass(d.status)}`}>
                      {statusLabel(d.status)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
