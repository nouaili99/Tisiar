import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { AdminAuthGateModal } from './components/AdminAuthGateModal';
import { AdminControlPanel } from './components/AdminControlPanel';
import { BuyerWizardView } from './components/BuyerWizardView';
import { MechanicsSpaceView } from './components/MechanicsSpaceView';
import { MerchantDashboardView } from './components/MerchantDashboardView';
import { MobileBottomDock } from './components/MobileBottomDock';
import { OfflineIndicator } from './components/PWAInstallControl';
import { InstallModal } from './components/InstallModal';
import { QuotesComparisonHub } from './components/QuotesComparisonHub';
import { RulesModal } from './components/RulesModal';
import { TopNavBar } from './components/TopNavBar';
import { TexiarLogoMark } from './components/BrandMark';
import { translations } from './i18n/translations';
import { auth, googleProvider, isFirebaseConfigured } from './lib/firebase';
import {
  PlatformIconId,
  getStoredPlatformIconId,
  setStoredPlatformIconId,
} from './lib/brandIcon';
import {
  CreateMerchantInput,
  buildNewMechanic,
  buildNewMerchant,
  buildNewQuote,
  buildNewRequest,
  fetchFirestoreSnapshot,
  loadMarketplaceSnapshot,
  purgeLegacySeedDataFromFirestore,
  saveMarketplaceSnapshot,
  syncAcceptQuoteToFirestore,
  syncAdCampaignToFirestore,
  syncBrandingIconToFirestore,
  syncCreateMechanicToFirestore,
  syncCreateMerchantToFirestore,
  syncMechanicStatusToFirestore,
  syncMerchantStatusToFirestore,
  syncMonetizationToFirestore,
  syncQuoteToFirestore,
  syncRequestToFirestore,
  syncTrackAdClickToFirestore,
  toggleMerchantTier,
  updateMechanicVerification,
  updateMerchantVerification,
} from './services/marketplaceRepository';
import {
  AdCampaign,
  AdPlacement,
  AppTab,
  BuyerRole,
  CreateMechanicInput,
  CreateQuoteInput,
  CreateRequestInput,
  Language,
  MechanicWorkshop,
  MonetizationConfig,
  PartRequest,
  ThemeMode,
  VerificationStatus,
} from './types/marketplace';

const THEME_STORAGE_KEY = 'qita_tn_theme';
const LANG_STORAGE_KEY = 'qita_tn_lang';
const ADMIN_EMAIL = 'nouailikamel99@gmail.com';

export function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'fr' || saved === 'ar') return saved;
    } catch {
      // Ignore
    }
    return 'ar';
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore
    }
    return 'light';
  });

  const [activeTab, setActiveTab] = useState<AppTab>('buyer');
  const [snapshot, setSnapshot] = useState(() => loadMarketplaceSnapshot());
  const [selectedRequestId, setSelectedRequestId] = useState<string>(
    () => loadMarketplaceSnapshot().requests[0]?.id ?? ''
  );
  const [activeMerchantId, setActiveMerchantId] = useState<string>(
    () => loadMarketplaceSnapshot().merchants[0]?.id ?? ''
  );

  // Admin session kept strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [showAdminGate, setShowAdminGate] = useState(false);

  // Firebase Auth readiness & admin state
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [isPurgingCloud, setIsPurgingCloud] = useState(false);
  const [cloudPurgeDone, setCloudPurgeDone] = useState(false);
  const [prefillBuyer, setPrefillBuyer] = useState<{
    role: BuyerRole;
    name?: string;
    governorateId?: string;
    nonce: number;
  } | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showPwaModal, setShowPwaModal] = useState(false);
  const [activeIconId, setActiveIconId] = useState<PlatformIconId>(() =>
    getStoredPlatformIconId()
  );

  // Auto-prompt install modal on initial visit (unless already running in standalone app or dismissed)
  useEffect(() => {
    const isStandalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true);
    if (isStandalone) return;

    try {
      const dismissed = localStorage.getItem('texiar_install_dismissed');
      if (!dismissed) {
        const timer = setTimeout(() => {
          setShowPwaModal(true);
        }, 700);
        return () => clearTimeout(timer);
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleCloseInstallModal = () => {
    setShowPwaModal(false);
    try {
      localStorage.setItem('texiar_install_dismissed', 'true');
    } catch {
      // Ignore
    }
  };

  const wizardRef = useRef<HTMLDivElement | null>(null);
  const footerTapRef = useRef<{ count: number; lastTap: number }>({
    count: 0,
    lastTap: 0,
  });

  const openHiddenAdminGate = useCallback(() => {
    if (adminToken) {
      setActiveTab('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setShowAdminGate(true);
    }
  }, [adminToken]);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore
    }
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    saveMarketplaceSnapshot(snapshot);
  }, [snapshot]);

  // Firebase Auth Readiness Gate
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const verifiedAdmin = Boolean(
        user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL
      );
      setIsFirebaseAdmin(verifiedAdmin);
      setAuthReady(true);

      if (verifiedAdmin && user) {
        try {
          const idToken = await user.getIdToken();
          const res = await fetch('/api/admin/verify-firebase-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          if (res.ok) {
            const data = (await res.json()) as { token?: string; email?: string };
            if (data.token) {
              setAdminToken((curr) => curr ?? data.token ?? null);
              setAdminEmail((curr) => curr ?? data.email ?? user.email ?? null);
            }
          }
        } catch {
          // Keep current session state on transient errors
        }
      }
    });
    return unsubscribe;
  }, []);

  // Hydrate live Firestore data once Auth readiness is confirmed
  useEffect(() => {
    if (!authReady || !isFirebaseConfigured) return;
    let active = true;
    fetchFirestoreSnapshot(isFirebaseAdmin)
      .then((remote) => {
        if (!active || !remote) return;
        setSnapshot((prev) => ({
          merchants: remote.merchants ?? prev.merchants,
          mechanics: remote.mechanics ?? prev.mechanics,
          requests: remote.requests ?? prev.requests,
          quotes: remote.quotes ?? prev.quotes,
          adCampaigns: remote.adCampaigns ?? prev.adCampaigns,
          monetization: remote.monetization ?? prev.monetization,
        }));
        if (remote.merchants && remote.merchants.length > 0) {
          setActiveMerchantId((curr) => curr || remote.merchants![0].id);
        }
        if (remote.requests && remote.requests.length > 0) {
          setSelectedRequestId((curr) => curr || remote.requests![0].id);
        }
        if (remote.activeIconId) {
          setActiveIconId(remote.activeIconId);
          setStoredPlatformIconId(remote.activeIconId);
        }
      })
      .catch((err) => {
        console.error(err);
      });
    return () => {
      active = false;
    };
  }, [authReady, isFirebaseAdmin]);

  // Secret keyboard shortcut (Ctrl+Shift+A / Cmd+Shift+A)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        openHiddenAdminGate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openHiddenAdminGate]);

  // Secret URL trigger (?gate=admin or #admin-gate) and URL bar cleanup
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasGateParam =
      params.get('gate') === 'admin' || window.location.hash.includes('admin-gate');

    if (hasGateParam && !adminToken) {
      setShowAdminGate(true);
    }

    if (window.location.search || window.location.hash || window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  }, [adminToken]);

  const handleFooterSecretTap = () => {
    const now = Date.now();
    if (now - footerTapRef.current.lastTap > 3000) {
      footerTapRef.current.count = 1;
    } else {
      footerTapRef.current.count += 1;
    }
    footerTapRef.current.lastTap = now;

    if (footerTapRef.current.count >= 5) {
      footerTapRef.current.count = 0;
      openHiddenAdminGate();
    }
  };

  const t = translations[lang];

  const verifiedMerchantCount = useMemo(
    () => snapshot.merchants.filter((m) => m.verificationStatus === 'verified').length,
    [snapshot.merchants]
  );

  const avgResponseMinutes = useMemo(() => {
    const verified = snapshot.merchants.filter((m) => m.verificationStatus === 'verified');
    const pool = verified.length > 0 ? verified : snapshot.merchants;
    if (pool.length === 0) return 11;
    const sum = pool.reduce((acc, m) => acc + m.avgResponseMinutes, 0);
    return Math.round(sum / pool.length);
  }, [snapshot.merchants]);

  const handleCreateRequest = (input: CreateRequestInput): PartRequest => {
    const created = buildNewRequest(input);
    setSnapshot((prev) => ({
      ...prev,
      requests: [created, ...prev.requests],
    }));
    setSelectedRequestId(created.id);
    void syncRequestToFirestore(created).catch((err) => console.error(err));
    return created;
  };

  const handleCreateQuote = (input: CreateQuoteInput) => {
    const created = buildNewQuote(input);
    setSnapshot((prev) => ({
      ...prev,
      quotes: [created, ...prev.quotes],
    }));
    void syncQuoteToFirestore(created).catch((err) => console.error(err));
  };

  const handleAcceptQuote = (requestId: string, quoteId: string) => {
    setSnapshot((prev) => ({
      ...prev,
      requests: prev.requests.map((req) =>
        req.id === requestId
          ? {
              ...req,
              status: 'awarded',
              acceptedQuoteId: quoteId,
            }
          : req
      ),
    }));
    void syncAcceptQuoteToFirestore(requestId, quoteId).catch((err) =>
      console.error(err)
    );
  };

  const handleUpdateVerification = (merchantId: string, status: VerificationStatus) => {
    setSnapshot((prev) => ({
      ...prev,
      merchants: updateMerchantVerification(prev.merchants, merchantId, status),
    }));
    if (isFirebaseAdmin) {
      void syncMerchantStatusToFirestore(merchantId, {
        verificationStatus: status,
      }).catch((err) => console.error(err));
    }
  };

  const handleToggleProTier = (merchantId: string) => {
    const current = snapshot.merchants.find((m) => m.id === merchantId);
    const nextTier = current?.tier === 'pro' ? 'standard' : 'pro';
    setSnapshot((prev) => ({
      ...prev,
      merchants: toggleMerchantTier(prev.merchants, merchantId),
    }));
    if (isFirebaseAdmin) {
      void syncMerchantStatusToFirestore(merchantId, { tier: nextTier }).catch(
        (err) => console.error(err)
      );
    }
  };

  const handleUpdateMonetization = (patch: Partial<MonetizationConfig>) => {
    const nextConfig = {
      ...snapshot.monetization,
      ...patch,
    };
    setSnapshot((prev) => ({
      ...prev,
      monetization: nextConfig,
    }));
    if (isFirebaseAdmin) {
      void syncMonetizationToFirestore(nextConfig).catch((err) =>
        console.error(err)
      );
    }
  };

  const handleSelectPlatformIcon = (iconId: PlatformIconId) => {
    setActiveIconId(iconId);
    setStoredPlatformIconId(iconId);
    if (isFirebaseAdmin) {
      void syncBrandingIconToFirestore(iconId).catch((err) => console.error(err));
    }
  };

  const handleAddAdCampaign = (campaign: AdCampaign) => {
    setSnapshot((prev) => ({
      ...prev,
      adCampaigns: [campaign, ...prev.adCampaigns],
    }));
    if (isFirebaseAdmin) {
      void syncAdCampaignToFirestore(campaign, true).catch((err) =>
        console.error(err)
      );
    }
  };

  const handleUpdateAdPlacement = (id: string, placement: AdPlacement) => {
    let updatedCampaign: AdCampaign | undefined;
    setSnapshot((prev) => ({
      ...prev,
      adCampaigns: prev.adCampaigns.map((ad) => {
        if (ad.id === id) {
          updatedCampaign = { ...ad, placement };
          return updatedCampaign;
        }
        return ad;
      }),
    }));
    if (updatedCampaign && isFirebaseAdmin) {
      void syncAdCampaignToFirestore(updatedCampaign, false).catch((err) =>
        console.error(err)
      );
    }
  };

  const handleTrackAdClick = (campaignId: string) => {
    setSnapshot((prev) => ({
      ...prev,
      adCampaigns: prev.adCampaigns.map((ad) =>
        ad.id === campaignId ? { ...ad, clicks: ad.clicks + 1 } : ad
      ),
    }));
    void syncTrackAdClickToFirestore(campaignId).catch((err) =>
      console.error(err)
    );
  };

  const handleConnectGoogleAdmin = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/admin/verify-firebase-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (res.ok) {
        const data = (await res.json()) as { token?: string; email?: string };
        if (data.token) {
          setAdminToken(data.token);
          setAdminEmail(data.email ?? cred.user.email ?? ADMIN_EMAIL);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateMerchant = (input: CreateMerchantInput) => {
    const created = buildNewMerchant(input);
    setSnapshot((prev) => ({
      ...prev,
      merchants: [created, ...prev.merchants],
    }));
    setActiveMerchantId((curr) => curr || created.id);
    if (isFirebaseAdmin) {
      void syncCreateMerchantToFirestore(created).catch((err) => console.error(err));
    }
  };

  const handleCreateMechanic = (input: CreateMechanicInput) => {
    const created = buildNewMechanic(input);
    setSnapshot((prev) => ({
      ...prev,
      mechanics: [created, ...prev.mechanics],
    }));
    if (created.verificationStatus === 'pending' || isFirebaseAdmin) {
      void syncCreateMechanicToFirestore(created).catch((err) => console.error(err));
    }
  };

  const handleUpdateMechanicVerification = (
    mechanicId: string,
    status: VerificationStatus
  ) => {
    setSnapshot((prev) => ({
      ...prev,
      mechanics: updateMechanicVerification(prev.mechanics, mechanicId, status),
    }));
    if (isFirebaseAdmin) {
      void syncMechanicStatusToFirestore(mechanicId, status).catch((err) =>
        console.error(err)
      );
    }
  };

  const handleOrderPartAsMechanic = (workshop?: MechanicWorkshop) => {
    setPrefillBuyer({
      role: 'mechanic',
      name: workshop
        ? lang === 'ar'
          ? workshop.workshopNameAr
          : workshop.workshopNameFr
        : undefined,
      governorateId: workshop?.governorateId,
      nonce: Date.now(),
    });
    handleStartNewRequest();
  };

  const handlePurgeCloudSeedData = async () => {
    if (!isFirebaseAdmin) return;
    setIsPurgingCloud(true);
    try {
      await purgeLegacySeedDataFromFirestore();
      setCloudPurgeDone(true);
    } catch (err) {
      console.error(err);
    } finally {
      setIsPurgingCloud(false);
    }
  };

  const handleAdminAuthenticated = (token: string, email: string) => {
    setAdminToken(token);
    setAdminEmail(email);
    setShowAdminGate(false);
    setActiveTab('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLockAdmin = async () => {
    if (adminToken) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    if (isFirebaseConfigured) {
      await signOut(auth).catch(() => {});
    }
    setAdminToken(null);
    setAdminEmail(null);
    setActiveTab('buyer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartNewRequest = () => {
    setActiveTab('buyer');
    requestAnimationFrame(() => {
      setTimeout(() => {
        wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
  };

  const handleNavigateToQuotes = (requestId?: string) => {
    if (requestId) {
      setSelectedRequestId(requestId);
    }
    setActiveTab('quotes');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: AppTab) => {
    if (tab === 'admin' && !adminToken) {
      openHiddenAdminGate();
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen mica-backdrop flex flex-col text-[#1B1B1B] dark:text-[#F5F5F5] transition-colors duration-200">
      <TopNavBar
        lang={lang}
        theme={theme}
        activeTab={activeTab}
        t={t}
        onSelectTab={handleSelectTab}
        onToggleLanguage={() => setLang((prev) => (prev === 'ar' ? 'fr' : 'ar'))}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onStartNewRequest={handleStartNewRequest}
        onOpenRulesModal={() => setShowRulesModal(true)}
        onOpenPwaModal={() => setShowPwaModal(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-8 pb-20 md:pb-8">
        {activeTab === 'buyer' && (
          <BuyerWizardView
            lang={lang}
            t={t}
            merchants={snapshot.merchants}
            verifiedMerchantCount={verifiedMerchantCount}
            avgResponseMinutes={avgResponseMinutes}
            wizardRef={wizardRef}
            adCampaigns={snapshot.adCampaigns}
            prefillBuyer={prefillBuyer}
            onTrackAdClick={handleTrackAdClick}
            onCreateRequest={handleCreateRequest}
            onNavigateToQuotes={handleNavigateToQuotes}
          />
        )}

        {activeTab === 'quotes' && (
          <QuotesComparisonHub
            lang={lang}
            t={t}
            requests={snapshot.requests}
            quotes={snapshot.quotes}
            merchants={snapshot.merchants}
            selectedRequestId={selectedRequestId}
            adCampaigns={snapshot.adCampaigns}
            onTrackAdClick={handleTrackAdClick}
            onSelectRequest={setSelectedRequestId}
            onAcceptQuote={handleAcceptQuote}
            onSwitchToMerchant={() => handleSelectTab('merchant')}
            onCreateFirstRequest={handleStartNewRequest}
          />
        )}

        {activeTab === 'mechanics' && (
          <MechanicsSpaceView
            lang={lang}
            t={t}
            mechanics={snapshot.mechanics}
            onRegisterMechanic={handleCreateMechanic}
            onOrderPartAsMechanic={handleOrderPartAsMechanic}
          />
        )}

        {activeTab === 'merchant' && (
          <MerchantDashboardView
            lang={lang}
            t={t}
            merchants={snapshot.merchants}
            activeMerchantId={activeMerchantId}
            requests={snapshot.requests}
            quotes={snapshot.quotes}
            onSelectActiveMerchant={setActiveMerchantId}
            onCreateQuote={handleCreateQuote}
            onInspectInQuotesHub={handleNavigateToQuotes}
          />
        )}

        {activeTab === 'admin' && adminToken && (
          <AdminControlPanel
            lang={lang}
            t={t}
            merchants={snapshot.merchants}
            mechanics={snapshot.mechanics}
            requests={snapshot.requests}
            quotes={snapshot.quotes}
            monetization={snapshot.monetization}
            adCampaigns={snapshot.adCampaigns}
            activeIconId={activeIconId}
            adminEmail={adminEmail}
            isFirebaseAdmin={isFirebaseAdmin}
            isPurgingCloud={isPurgingCloud}
            cloudPurgeDone={cloudPurgeDone}
            onSelectPlatformIcon={handleSelectPlatformIcon}
            onConnectGoogleAdmin={handleConnectGoogleAdmin}
            onPurgeCloudSeedData={handlePurgeCloudSeedData}
            onCreateMerchant={handleCreateMerchant}
            onCreateMechanic={(input) =>
              handleCreateMechanic({ ...input, verificationStatus: 'verified' })
            }
            onUpdateMechanicVerification={handleUpdateMechanicVerification}
            onAddAdCampaign={handleAddAdCampaign}
            onUpdateAdPlacement={handleUpdateAdPlacement}
            onUpdateMonetization={handleUpdateMonetization}
            onUpdateVerification={handleUpdateVerification}
            onToggleProTier={handleToggleProTier}
            onLockAdmin={handleLockAdmin}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-[#1B1B1B]/60 backdrop-blur-md pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
          <div className="flex items-center gap-2.5 text-center sm:text-start">
            <TexiarLogoMark className="w-7 h-7 shrink-0 drop-shadow-xs" />
            <p>{t.footer.tagline}</p>
          </div>
          <button
            type="button"
            onClick={handleFooterSecretTap}
            className="text-inherit cursor-default select-none focus:outline-none"
          >
            {t.footer.copyright}
          </button>
        </div>
      </footer>

      <MobileBottomDock activeTab={activeTab} t={t} onSelectTab={handleSelectTab} />
      <OfflineIndicator lang={lang} />
      <InstallModal
        lang={lang}
        isOpen={showPwaModal}
        onClose={handleCloseInstallModal}
      />

      <RulesModal
        lang={lang}
        t={t}
        isOpen={showRulesModal}
        onClose={() => setShowRulesModal(false)}
      />

      <AdminAuthGateModal
        lang={lang}
        isOpen={showAdminGate}
        onClose={() => setShowAdminGate(false)}
        onAuthenticated={handleAdminAuthenticated}
      />
    </div>
  );
}

export default App;
