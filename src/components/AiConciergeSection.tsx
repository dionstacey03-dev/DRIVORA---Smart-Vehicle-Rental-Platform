import { useState } from 'react';
import { BookmarkCheck, Compass, MapPinned, MessageSquare, Send } from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { formatLkr } from '../lib/format.ts';
import { useI18n } from '../lib/i18n.tsx';
import type { AuthUser, ItineraryStop, VehicleRecord } from '../server/types.ts';

interface AiConciergeSectionProps {
  pickupAt: string;
  dropoffAt: string;
  user?: AuthUser | null;
  onSelectVehicle: (vehicle: VehicleRecord) => void;
  onRequireAuth?: () => void;
}

const SL_CITY_PRESETS = [
  'Colombo',
  'BIA Katunayake Airport',
  'Kandy',
  'Nuwara Eliya',
  'Ella',
  'Galle',
  'Sigiriya',
  'Yala / Tissamaharama',
  'Trincomalee',
];

export function AiConciergeSection({
  pickupAt,
  dropoffAt,
  user,
  onSelectVehicle,
  onRequireAuth,
}: AiConciergeSectionProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'matcher' | 'planner' | 'chat'>('matcher');

  // Trip Matcher state
  const [tripSummary, setTripSummary] = useState('Colombo BIA to Ella & Yala safari loop with coastal return via Galle');
  const [passengers, setPassengers] = useState(4);
  const [luggageCount, setLuggageCount] = useState(4);
  const [routeRegion, setRouteRegion] = useState('Hill Country & South Coast');
  const [matcherLoading, setMatcherLoading] = useState(false);
  const [matcherError, setMatcherError] = useState<string | null>(null);
  const [matcherResult, setMatcherResult] = useState<{
    summary: string;
    recommendations: Array<{
      vehicleId: string;
      fitReason: string;
      routeTip: string;
      vehicle: VehicleRecord;
    }>;
  } | null>(null);

  // Route Planner state
  const [originCity, setOriginCity] = useState('BIA Katunayake Airport');
  const [destinationCity, setDestinationCity] = useState('Ella');
  const [plannerDays, setPlannerDays] = useState(4);
  const [plannerPassengers, setPlannerPassengers] = useState(4);
  const [maxDailyRateLkr, setMaxDailyRateLkr] = useState(45000);
  const [plannerPreferences, setPlannerPreferences] = useState('Scenic hill-country stops, tea estates, and south coast return');
  const [plannerLoading, setPlannerLoading] = useState(false);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [savingItinerary, setSavingItinerary] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [plannerResult, setPlannerResult] = useState<{
    title: string;
    originCity: string;
    destinationCity: string;
    estimatedDays: number;
    estimatedBudgetLkr: number;
    aiNotes: string;
    aiDisclaimer: string;
    recommendedVehicleId: string | null;
    recommendedVehicle: VehicleRecord | null;
    stops: ItineraryStop[];
  } | null>(null);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<
    Array<{ role: 'user' | 'assistant'; text: string; suggestedVehicles?: VehicleRecord[] }>
  >([
    {
      role: 'assistant',
      text: 'Ask about Sri Lankan road suitability, luggage capacity, electric range between Colombo and Galle, or pickup hubs. All suggestions come directly from DRIVORA’s live fleet database.',
    },
  ]);

  async function handleRunMatcher(e: React.FormEvent) {
    e.preventDefault();
    setMatcherError(null);
    setMatcherLoading(true);
    try {
      const res = await api.aiRecommend({
        tripSummary,
        passengers,
        luggageCount,
        routeRegion,
        pickupAt,
        dropoffAt,
      });
      setMatcherResult(res);
    } catch (err) {
      setMatcherError(err instanceof ApiClientError ? err.message : 'Unable to reach AI recommendation engine.');
    } finally {
      setMatcherLoading(false);
    }
  }

  async function handleRunPlanner(e: React.FormEvent) {
    e.preventDefault();
    setPlannerError(null);
    setSavedNotice(null);
    setPlannerLoading(true);
    try {
      const res = await api.aiTripPlanner({
        originCity,
        destinationCity,
        days: plannerDays,
        passengers: plannerPassengers,
        maxDailyRateLkr: maxDailyRateLkr > 0 ? maxDailyRateLkr : undefined,
        preferences: plannerPreferences.trim() || undefined,
        pickupAt,
        dropoffAt,
      });
      setPlannerResult(res);
    } catch (err) {
      setPlannerError(err instanceof ApiClientError ? err.message : 'Unable to generate AI Sri Lanka route plan.');
    } finally {
      setPlannerLoading(false);
    }
  }

  async function handleSaveItinerary() {
    if (!plannerResult) return;
    if (!user) {
      onRequireAuth?.();
      return;
    }
    setSavingItinerary(true);
    setPlannerError(null);
    setSavedNotice(null);
    try {
      await api.saveItinerary({
        title: plannerResult.title,
        originCity: plannerResult.originCity,
        destinationCity: plannerResult.destinationCity,
        recommendedVehicleId: plannerResult.recommendedVehicleId,
        estimatedDays: plannerResult.estimatedDays,
        estimatedBudgetLkr: plannerResult.estimatedBudgetLkr,
        aiNotes: plannerResult.aiNotes,
        stops: plannerResult.stops,
      });
      setSavedNotice('Itinerary saved to My Trips → Saved Itineraries.');
    } catch (err) {
      setPlannerError(err instanceof ApiClientError ? err.message : 'Unable to save itinerary.');
    } finally {
      setSavingItinerary(false);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setChatInput('');
    setChatError(null);
    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setChatLoading(true);

    try {
      const res = await api.aiChat({
        message: trimmed,
        pickupAt,
        dropoffAt,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, suggestedVehicles: res.suggestedVehicles },
      ]);
    } catch (err) {
      setChatError(err instanceof ApiClientError ? err.message : 'Unable to reach AI concierge.');
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <section id="concierge-section" className="mx-auto max-w-[1280px] px-6 py-12 border-t border-[#E5E5E0] dark:border-[#262C33]">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2] md:text-3xl">
            {t('concierge.title', 'Sri Lanka Route & Fleet Concierge')}
          </h2>
          <p className="mt-1.5 text-sm text-[#525860] dark:text-[#A3AAB2]">
            Powered by Gemini on verified database availability. Pricing and reservation locks remain strictly enforced by the booking engine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFEFEA] dark:bg-[#1B2025] p-1 self-start">
          <button
            type="button"
            onClick={() => setTab('matcher')}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'matcher'
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Trip Matcher
          </button>
          <button
            type="button"
            onClick={() => setTab('planner')}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'planner'
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            <MapPinned className="h-3.5 w-3.5" />
            Route Planner
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'chat'
                ? 'bg-white text-[#111315] shadow-sm dark:bg-[#262D34] dark:text-[#F3F4F2]'
                : 'text-[#525860] hover:text-[#111315] dark:text-[#A3AAB2] dark:hover:text-[#F3F4F2]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Concierge Chat
          </button>
        </div>
      </div>

      {tab === 'matcher' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleRunMatcher}
            className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-5"
          >
            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1.5">
                Planned Sri Lanka Itinerary
              </label>
              <textarea
                rows={3}
                required
                value={tripSummary}
                onChange={(e) => setTripSummary(e.target.value)}
                className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3.5 py-2.5 text-sm text-[#111315] focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Travelers</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={passengers}
                  onChange={(e) => setPassengers(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Suitcases</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={luggageCount}
                  onChange={(e) => setLuggageCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] tabular-nums focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Primary Terrain / Region</label>
              <input
                type="text"
                value={routeRegion}
                onChange={(e) => setRouteRegion(e.target.value)}
                className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-sm text-[#111315] focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
              />
            </div>

            {matcherError && (
              <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
                {matcherError}
              </div>
            )}

            <button
              type="submit"
              disabled={matcherLoading}
              className="w-full rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
            >
              {matcherLoading ? 'Analyzing Available Fleet...' : 'Match Available Vehicles'}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-[#E5E5E0] bg-white p-6 dark:border-[#262C33] dark:bg-[#15191C]">
            {matcherResult ? (
              <div className="space-y-5">
                <p className="text-sm text-[#111315] dark:text-[#F3F4F2] leading-relaxed border-b border-[#EFEFEA] dark:border-[#20262C] pb-4">
                  {matcherResult.summary}
                </p>

                {matcherResult.recommendations.length === 0 ? (
                  <p className="text-sm text-[#525860] dark:text-[#A3AAB2]">
                    No available vehicles matched that exact passenger/luggage constraint for your selected dates.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFEFEA] dark:divide-[#20262C]">
                    {matcherResult.recommendations.map((rec) => (
                      <div key={rec.vehicleId} className="py-4 first:pt-0 last:pb-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                          <h3 className="font-display text-base font-semibold text-[#111315] dark:text-[#F3F4F2]">
                            {rec.vehicle.make} {rec.vehicle.model}
                          </h3>
                          <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">{rec.fitReason}</p>
                          <p className="text-xs text-[#0F5E4D] dark:text-[#34C69F]">Route guidance: {rec.routeTip}</p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <span className="font-mono text-sm font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums">
                            {formatLkr(rec.vehicle.dailyRateLkr)}/day
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectVehicle(rec.vehicle)}
                            className="rounded-lg border border-[#D4D4CE] bg-white px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:hover:bg-[#262D34] cursor-pointer whitespace-nowrap"
                          >
                            Reserve
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[240px] flex-col justify-center text-sm text-[#525860] dark:text-[#A3AAB2]">
                <p className="font-display text-base font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  Database-Grounded Route Matching
                </p>
                <p className="mt-2 max-w-md leading-relaxed">
                  Submit your Sri Lankan itinerary to match against real vehicles currently open in our availability calendar.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'planner' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleRunPlanner}
            className="rounded-xl border border-[#E5E5E0] bg-white p-6 space-y-4 dark:border-[#262C33] dark:bg-[#15191C] lg:col-span-5"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Origin City / Hub</label>
                <select
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  {SL_CITY_PRESETS.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Destination</label>
                <select
                  value={destinationCity}
                  onChange={(e) => setDestinationCity(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                >
                  {SL_CITY_PRESETS.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Days</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={plannerDays}
                  onChange={(e) => setPlannerDays(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Travelers</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={plannerPassengers}
                  onChange={(e) => setPlannerPassengers(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Max / Day (LKR)</label>
                <input
                  type="number"
                  min={10000}
                  step={1000}
                  value={maxDailyRateLkr}
                  onChange={(e) => setMaxDailyRateLkr(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] tabular-nums dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#525860] dark:text-[#A3AAB2] mb-1">Route Notes / Preferences</label>
              <textarea
                rows={2}
                value={plannerPreferences}
                onChange={(e) => setPlannerPreferences(e.target.value)}
                className="w-full rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2]"
              />
            </div>

            {plannerError && (
              <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
                {plannerError}
              </div>
            )}

            <button
              type="submit"
              disabled={plannerLoading}
              className="w-full rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer"
            >
              {plannerLoading ? 'Planning Route...' : 'Generate Sri Lanka Itinerary'}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl border border-[#E5E5E0] bg-white p-6 dark:border-[#262C33] dark:bg-[#15191C]">
            {plannerResult ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E] dark:border-[#92400E] dark:bg-[#451A03]/40 dark:text-[#FCD34D]">
                  <strong>AI Planning Estimate:</strong> {plannerResult.aiDisclaimer}
                </div>

                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFEFEA] dark:border-[#20262C] pb-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#111315] dark:text-[#F3F4F2]">
                      {plannerResult.title}
                    </h3>
                    <p className="text-xs text-[#525860] dark:text-[#A3AAB2] tabular-nums">
                      {plannerResult.originCity} → {plannerResult.destinationCity} · {plannerResult.estimatedDays} days · Est. Rental Budget:{' '}
                      <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        {formatLkr(plannerResult.estimatedBudgetLkr)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingItinerary}
                    onClick={handleSaveItinerary}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#F8F8F6] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#34C69F] cursor-pointer"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    <span>{savingItinerary ? 'Saving...' : user ? 'Save Itinerary' : 'Sign In to Save'}</span>
                  </button>
                </div>

                {savedNotice && (
                  <p className="text-xs font-medium text-[#0F5E4D] dark:text-[#34C69F]">{savedNotice}</p>
                )}

                <p className="text-xs text-[#525860] dark:text-[#A3AAB2] leading-relaxed">{plannerResult.aiNotes}</p>

                <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                  {plannerResult.stops.map((stop) => (
                    <div
                      key={`${stop.day}-${stop.location}`}
                      className="rounded-lg border border-[#EFEFEA] bg-[#F8F8F6] p-3 text-xs dark:border-[#262C33] dark:bg-[#1B2025]"
                    >
                      <p className="font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        Day {stop.day}: {stop.location}
                      </p>
                      <p className="mt-0.5 text-[#525860] dark:text-[#A3AAB2]">{stop.highlights}</p>
                      <p className="mt-1 text-[11px] text-[#0F5E4D] dark:text-[#34C69F]">
                        Stay: {stop.accommodationArea} · Fuel/Charge: {stop.fuelOrChargeTip}
                      </p>
                    </div>
                  ))}
                </div>

                {plannerResult.recommendedVehicle && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#0F5E4D]/35 bg-[#F2F8F6] p-3 dark:border-[#34C69F]/35 dark:bg-[#0F5E4D]/15">
                    <div>
                      <p className="text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                        Recommended Vehicle: {plannerResult.recommendedVehicle.make} {plannerResult.recommendedVehicle.model}
                      </p>
                      <p className="text-[11px] font-mono text-[#0F5E4D] dark:text-[#34C69F] tabular-nums">
                        {formatLkr(plannerResult.recommendedVehicle.dailyRateLkr)} / day
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectVehicle(plannerResult.recommendedVehicle!)}
                      className="rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0A4538] cursor-pointer"
                    >
                      Reserve Vehicle
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[240px] flex-col justify-center text-sm text-[#525860] dark:text-[#A3AAB2]">
                <p className="font-display text-base font-semibold text-[#111315] dark:text-[#F3F4F2]">
                  Sri Lanka Multi-Day Route Planner
                </p>
                <p className="mt-2 max-w-md leading-relaxed">
                  Plan day-by-day stops, hill-country or coastal pacing, and fuel/charging stops matched to DRIVORA’s fleet. All travel times and budgets are advisory AI planning estimates.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'chat' && (
        <div className="mt-8 rounded-xl border border-[#E5E5E0] bg-white p-6 dark:border-[#262C33] dark:bg-[#15191C]">
          <div className="max-h-[340px] space-y-4 overflow-y-auto pr-2">
            {messages.map((msg, idx) => (
              <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-2xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#111315] text-white dark:bg-[#0F5E4D]'
                      : 'border border-[#E5E5E0] bg-[#F8F8F6] text-[#111315] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#F3F4F2]'
                  }`}
                >
                  {msg.text}
                </div>
                {msg.suggestedVehicles && msg.suggestedVehicles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {msg.suggestedVehicles.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onSelectVehicle(v)}
                        className="rounded-lg border border-[#0F5E4D] bg-white px-3 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#F2F8F6] dark:border-[#34C69F] dark:bg-[#15191C] dark:text-[#34C69F] dark:hover:bg-[#0F5E4D]/20 cursor-pointer"
                      >
                        {v.make} {v.model} · {formatLkr(v.dailyRateLkr)}/day →
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {chatError && (
            <div className="mt-4 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] dark:border-[#7F1D1D] dark:bg-[#450A0A]/45 dark:text-[#FCA5A5]">
              {chatError}
            </div>
          )}

          <form onSubmit={handleSendChat} className="mt-5 flex gap-3 border-t border-[#EFEFEA] dark:border-[#20262C] pt-4">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about hill-country SUVs, BIA airport pickup, or electric charging..."
              className="flex-1 rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-4 py-2.5 text-sm text-[#111315] placeholder:text-[#737982] focus:border-[#0F5E4D] focus:bg-white dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] dark:placeholder:text-[#7A848E] dark:focus:border-[#34C69F] dark:focus:bg-[#1E242A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatLoading}
              className="flex items-center gap-2 rounded-lg bg-[#0F5E4D] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#0A4538] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" />
              {chatLoading ? 'Thinking...' : 'Ask'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
