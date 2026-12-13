import { useEffect, useState } from 'react';
import { api, setAuthToken } from './lib/api.ts';
import { useTheme } from './lib/themeContext.tsx';
import { useI18n } from './lib/i18n.tsx';
import type {
  AuthUser,
  CategoryRecord,
  ExtraRecord,
  LocationRecord,
  ReviewRecord,
  VehicleRecord,
} from './server/types.ts';
import { Navbar, type AppView } from './components/Navbar.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { FleetGrid, type FleetVehicleItem } from './components/FleetGrid.tsx';
import { AiConciergeSection } from './components/AiConciergeSection.tsx';
import { LocationsAndReviews } from './components/LocationsAndReviews.tsx';
import { VehicleBookingModal } from './components/VehicleBookingModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CustomerPortal } from './components/CustomerPortal.tsx';
import { PartnerPortal } from './components/PartnerPortal.tsx';
import { AdminConsole } from './components/AdminConsole.tsx';
import { Footer } from './components/Footer.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';

function getDefaultWindow() {
  const start = new Date(Date.now() + 86400000);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start.getTime() + 86400000 * 3);
  return {
    pickupAt: start.toISOString(),
    dropoffAt: end.toISOString(),
  };
}

export default function App() {
  const { t } = useI18n();
  const defaultWindow = getDefaultWindow();

  const [view, setView] = useState<AppView>('discover');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [databaseMode, setDatabaseMode] = useState<string>('');

  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [extras, setExtras] = useState<ExtraRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [vehicles, setVehicles] = useState<FleetVehicleItem[]>([]);
  const [fleetLoading, setFleetLoading] = useState(true);
  const [metaLoading, setMetaLoading] = useState(true);

  const [activeCategory, setActiveCategory] = useState('');
  const [pickupAt, setPickupAt] = useState(defaultWindow.pickupAt);
  const [dropoffAt, setDropoffAt] = useState(defaultWindow.dropoffAt);
  const [availabilityActive, setAvailabilityActive] = useState(false);

  const [selectedVehicle, setSelectedVehicle] = useState<VehicleRecord | null>(null);
  const [focusedBookingId, setFocusedBookingId] = useState<string | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { resolvedTheme, toggleTheme } = useTheme();

  useEffect(() => {
    api
      .health()
      .then((h) => setDatabaseMode(h.databaseMode || ''))
      .catch(() => undefined);

    Promise.all([api.me(), api.getMeta(), api.listVehicles(), api.listReviews()])
      .then(([meRes, metaRes, fleetRes, revRes]) => {
        setUser(meRes.user);
        setCategories(metaRes.categories);
        setLocations(metaRes.locations);
        setExtras(metaRes.extras);
        setVehicles(fleetRes);
        setReviews(revRes);
      })
      .finally(() => {
        setFleetLoading(false);
        setMetaLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!user) {
      setUnreadNotificationCount(0);
      return;
    }
    api
      .listNotifications()
      .then((items) => setUnreadNotificationCount(items.filter((n) => !n.isRead).length))
      .catch(() => undefined);
  }, [user]);

  function refreshUnreadCount() {
    if (!user) return;
    api
      .listNotifications()
      .then((items) => setUnreadNotificationCount(items.filter((n) => !n.isRead).length))
      .catch(() => undefined);
  }

  function handleNavigate(nextView: AppView, anchorId?: string) {
    setView(nextView);
    if (nextView === 'discover' && anchorId) {
      requestAnimationFrame(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function handleSelectCategory(slug: string) {
    setActiveCategory(slug);
    setFleetLoading(true);
    try {
      const list = availabilityActive
        ? await api.checkAvailability({
            pickupAt,
            dropoffAt,
            category: slug || undefined,
          })
        : await api.listVehicles({ category: slug || undefined });
      setVehicles(list);
    } finally {
      setFleetLoading(false);
    }
  }

  async function handleSearchAvailability(params: {
    pickupAt: string;
    dropoffAt: string;
    locationCode: string;
    categorySlug: string;
  }) {
    setPickupAt(params.pickupAt);
    setDropoffAt(params.dropoffAt);
    setActiveCategory(params.categorySlug);
    setAvailabilityActive(true);
    setFleetLoading(true);
    try {
      const list = await api.checkAvailability({
        pickupAt: params.pickupAt,
        dropoffAt: params.dropoffAt,
        location: params.locationCode || undefined,
        category: params.categorySlug || undefined,
      });
      setVehicles(list);
      document.getElementById('fleet-section')?.scrollIntoView({ behavior: 'smooth' });
    } finally {
      setFleetLoading(false);
    }
  }

  async function handleSelectHub(locationCode: string) {
    setFleetLoading(true);
    setAvailabilityActive(false);
    setActiveCategory('');
    try {
      const list = await api.listVehicles({ location: locationCode });
      setVehicles(list);
      document.getElementById('fleet-section')?.scrollIntoView({ behavior: 'smooth' });
    } finally {
      setFleetLoading(false);
    }
  }

  async function handleLogout() {
    await api.logout().catch(() => undefined);
    setAuthToken(null);
    setUser(null);
    setUnreadNotificationCount(0);
    setFocusedBookingId(null);
    if (view !== 'discover') setView('discover');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F6] text-[#111315] dark:bg-[#0D1012] dark:text-[#F3F4F2]">
      <Navbar
        currentView={view}
        onNavigate={handleNavigate}
        user={user}
        unreadNotificationCount={unreadNotificationCount}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        theme={resolvedTheme}
        onToggleTheme={(origin) => toggleTheme(origin)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {databaseMode === 'local-preview-store' && (
        <div className="no-print border-b border-[#FCD34D] bg-[#FFFBEB] px-6 py-2 text-center text-xs font-medium text-[#92400E] dark:border-[#92400E]/60 dark:bg-[#451A03]/45 dark:text-[#FCD34D]">
          {t('preview.banner')}
        </div>
      )}

      <main className={`${selectedVehicle ? 'no-print ' : ''}flex-1`}>
        {view === 'discover' && (
          <>
            <HeroSection
              locations={locations}
              categories={categories}
              initialPickupAt={pickupAt}
              initialDropoffAt={dropoffAt}
              onSearchAvailability={handleSearchAvailability}
              onExploreFleet={() => handleNavigate('discover', 'fleet-section')}
            />
            <FleetGrid
              vehicles={vehicles}
              categories={categories}
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              onSelectVehicle={(v) => setSelectedVehicle(v)}
              availabilityActive={availabilityActive}
              loading={fleetLoading}
            />
            <AiConciergeSection
              pickupAt={pickupAt}
              dropoffAt={dropoffAt}
              user={user}
              onSelectVehicle={(v) => setSelectedVehicle(v)}
              onRequireAuth={() => setAuthModalOpen(true)}
            />
            <LocationsAndReviews
              locations={locations}
              reviews={reviews}
              loading={metaLoading}
              onSelectHub={handleSelectHub}
            />
          </>
        )}

        {view === 'trips' && (
          <CustomerPortal
            user={user}
            focusedBookingId={focusedBookingId}
            onClearFocusedBooking={() => setFocusedBookingId(null)}
            onExploreFleet={() => handleNavigate('discover', 'fleet-section')}
            onNotificationsUpdated={(count) => setUnreadNotificationCount(count)}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {view === 'partner' && (
          <PartnerPortal
            user={user}
            categories={categories}
            locations={locations}
            onRequireAuth={() => setAuthModalOpen(true)}
            onUserUpdated={(u) => setUser(u)}
          />
        )}

        {view === 'admin' && (
          <AdminConsole
            user={user}
            categories={categories}
            locations={locations}
            onAuthenticated={(u) => setUser(u)}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}
      </main>

      <Footer
        theme={resolvedTheme}
        databaseMode={databaseMode}
        onNavigate={handleNavigate}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <VehicleBookingModal
        vehicle={selectedVehicle}
        locations={locations}
        extras={extras}
        initialPickupAt={pickupAt}
        initialDropoffAt={dropoffAt}
        user={user}
        onClose={() => setSelectedVehicle(null)}
        onRequireAuth={() => setAuthModalOpen(true)}
        onBookingCompleted={() => {
          api.listReviews().then(setReviews).catch(() => undefined);
          refreshUnreadCount();
        }}
        onReturnToDashboard={(focusId) => {
          setSelectedVehicle(null);
          setFocusedBookingId(focusId ?? null);
          refreshUnreadCount();
          handleNavigate('trips');
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u) => setUser(u)}
      />

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
