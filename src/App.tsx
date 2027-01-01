import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import QRCode from 'qrcode';
import { Bell, Check, Copy, Download, QrCode, X } from 'lucide-react';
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
import { TelegramBridgeButton } from './components/TelegramBridgeButton';
import { TopNavBar } from './components/TopNavBar';
import { TexiarLogoMark } from './components/BrandMark';
import {
  getFacebookPageUrl,
  getMessengerUrl,
  getSafeTelegramGroupUrl,
  useAppSettings,
} from './context/SettingsContext';
import { TELEGRAM_DIAG_BOT_URL, TELEGRAM_GROUP_URL } from './config/appConfig';
import { translations } from './i18n/translations';
import { getPlatformShortUrl } from './services/shortLinkService';
import { auth, googleProvider, isFirebaseConfigured } from './lib/firebase';
import { AppNotification } from './lib/nativeNotifications';
import {
  PlatformIconId,
  getStoredPlatformIconId,
  setStoredPlatformIconId,
} from './lib/brandIcon';
import {
  NtfyConfig,
  getStoredNtfyConfig,
  notifyNewMechanicWorkshop,
  notifyNewPartQuote,
  notifyNewPartRequest,
  notifyQuoteAccepted,
  setStoredNtfyConfig,
} from './lib/ntfy';
import {
  CreateMerchantInput,
  buildNewMechanic,
  buildNewMerchant,
  buildNewQuote,
  buildNewRequest,
  fetchFirestoreSnapshot,
  loadMarketplaceSnapshot,
  saveMarketplaceSnapshot,
  syncAcceptQuoteToFirestore,
  syncAdCampaignToFirestore,
  syncBrandingIconToFirestore,
  syncCreateMechanicToFirestore,
  syncCreateMerchantToFirestore,
  syncMechanicStatusToFirestore,
  syncMerchantStatusToFirestore,
  syncMonetizationToFirestore,
  syncNtfyConfigToFirestore,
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
  const { settings: liveSettings } = useAppSettings();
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
  const [tabHistory, setTabHistory] = useState<AppTab[]>([]);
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
  const [footerLinkCopied, setFooterLinkCopied] = useState(false);
  const [footerQrDataUrl, setFooterQrDataUrl] = useState<string>('');
  const [showFooterQrZoom, setShowFooterQrZoom] = useState(false);
  const platformShortUrl = getPlatformShortUrl(liveSettings.custom_promo_url);
  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(platformShortUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setFooterQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFooterQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [platformShortUrl]);
  const handleCopyFooterLink = () => {
    try {
      void navigator.clipboard?.writeText(platformShortUrl);
    } catch {
      // Ignore clipboard failures
    }
    setFooterLinkCopied(true);
    window.setTimeout(() => setFooterLinkCopied(false), 2000);
  };
  const handleDownloadFooterQr = () => {
    if (!footerQrDataUrl) return;
    const a = document.createElement('a');
    a.href = footerQrDataUrl;
    a.download = 'texiar-qr.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Firebase Auth readiness & admin state
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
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
  const [ntfyConfig, setNtfyConfig] = useState<NtfyConfig>(() =>
    getStoredNtfyConfig()
  );
  const [activeToast, setActiveToast] = useState<AppNotification | null>(null);

  // In-app live notification banner listener
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    const handleNewNotif = (e: Event) => {
      const customEvt = e as CustomEvent<AppNotification>;
      if (customEvt.detail) {
        setActiveToast(customEvt.detail);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          setActiveToast(null);
        }, 5500);
      }
    };
    window.addEventListener('texiar:new-notification', handleNewNotif);
    return () => {
      window.removeEventListener('texiar:new-notification', handleNewNotif);
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Install modal is opened strictly on user click (header PWA button) to avoid blocking arrival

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
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const verifiedAdmin = Boolean(
        user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL
      );
      // Track Firebase auth solely for Firestore rule access; NEVER auto-unlock the Admin panel UI.
      setIsFirebaseAdmin(verifiedAdmin);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Auto-lock Admin if the tab/app stays hidden in background for more than 5 minutes
  useEffect(() => {
    if (!adminToken) return;
    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) {
        hiddenAt = null;
        setAdminToken(null);
        setAdminEmail(null);
        setActiveTab((curr) => (curr === 'admin' ? 'buyer' : curr));
      } else {
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [adminToken]);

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
        if (remote.ntfyConfig) {
          setNtfyConfig(remote.ntfyConfig);
          setStoredNtfyConfig(remote.ntfyConfig);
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

  // URL deep-link routing (?join=merchant|mechanic, ?tab=..., ?action=diag, ?gate=admin) + clean URL bar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    const tabParam = params.get('tab');
    const actionParam = params.get('action');
    const promoParam = params.get('promo');
    const hasGateParam =
      params.get('gate') === 'admin' || window.location.hash.includes('admin-gate');

    if (hasGateParam && !adminToken) {
      setShowAdminGate(true);
    } else if (joinParam === 'merchant' || tabParam === 'merchant') {
      setActiveTab('merchant');
    } else if (joinParam === 'mechanic' || tabParam === 'mechanics') {
      setActiveTab('mechanics');
    } else if (tabParam === 'quotes') {
      setActiveTab('quotes');
    } else if (
      actionParam === 'diag' ||
      promoParam === 'diag' ||
      promoParam === 'whatsapp_diag' ||
      window.location.hash === '#ai-diag-section'
    ) {
      setActiveTab('buyer');
      window.setTimeout(() => {
        document.getElementById('ai-diag-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 220);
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
    if (pool.length === 0) return 0;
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
    notifyNewPartRequest(created, lang, ntfyConfig);
    return created;
  };

  const handleCreateQuote = (input: CreateQuoteInput) => {
    const created = buildNewQuote(input);
    const req = snapshot.requests.find((r) => r.id === input.requestId);
    const merchant = snapshot.merchants.find((m) => m.id === input.merchantId);
    const merchantName = merchant
      ? lang === 'ar'
        ? merchant.nameAr
        : merchant.nameFr
      : 'Texiar Partner';
    setSnapshot((prev) => ({
      ...prev,
      quotes: [created, ...prev.quotes],
    }));
    void syncQuoteToFirestore(created).catch((err) => console.error(err));
    notifyNewPartQuote(created, req, merchantName, lang, ntfyConfig);
  };

  const handleAcceptQuote = (requestId: string, quoteId: string) => {
    const req = snapshot.requests.find((r) => r.id === requestId);
    const quote = snapshot.quotes.find((q) => q.id === quoteId);
    const merchant = quote
      ? snapshot.merchants.find((m) => m.id === quote.merchantId)
      : undefined;
    const merchantName = merchant
      ? lang === 'ar'
        ? merchant.nameAr
        : merchant.nameFr
      : 'Texiar Partner';
    setSnapshot((prev) => ({
      ...prev,
      requests: prev.requests.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: 'awarded',
              acceptedQuoteId: quoteId,
            }
          : r
      ),
    }));
    void syncAcceptQuoteToFirestore(requestId, quoteId).catch((err) =>
      console.error(err)
    );
    notifyQuoteAccepted(req, quote, merchantName, lang, ntfyConfig);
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

  const handleUpdateNtfyConfig = (nextConfig: NtfyConfig) => {
    const saved = setStoredNtfyConfig(nextConfig);
    setNtfyConfig(saved);
    if (isFirebaseAdmin) {
      void syncNtfyConfigToFirestore(saved).catch((err) => console.error(err));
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
    notifyNewMechanicWorkshop(created, lang, ntfyConfig);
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

  const handleAdminAuthenticated = (
    token: string,
    email: string,
    _method?: 'pin' | 'email' | 'biometric'
  ) => {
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
    setTabHistory([]);
    setActiveTab('buyer');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToTab = (next: AppTab) => {
    setActiveTab((current) => {
      if (current !== next) {
        setTabHistory((prev) => [...prev.slice(-11), current]);
      }
      return next;
    });
  };

  const handleGoBack = () => {
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((prev) => prev.slice(0, -1));
      setActiveTab(prevTab);
    } else if (activeTab !== 'buyer') {
      setActiveTab('buyer');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartNewRequest = () => {
    navigateToTab('buyer');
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
    navigateToTab('quotes');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectTab = (tab: AppTab) => {
    if (tab === 'admin' && !adminToken) {
      openHiddenAdminGate();
      return;
    }
    navigateToTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToastAction = () => {
    if (!activeToast) return;
    const type = activeToast.type;
    setActiveToast(null);
    if (type === 'request') {
      handleSelectTab('merchant');
    } else if (type === 'quote' || type === 'accepted') {
      handleSelectTab('quotes');
    } else if (type === 'mechanic') {
      handleSelectTab('mechanics');
    }
  };

  return (
    <div className="min-h-screen mica-backdrop flex flex-col text-[#1B1B1B] dark:text-[#F5F5F5] transition-colors duration-200">
      <TopNavBar
        lang={lang}
        theme={theme}
        activeTab={activeTab}
        t={t}
        canGoBack={tabHistory.length > 0 || activeTab !== 'buyer'}
        onGoBack={handleGoBack}
        onSelectTab={handleSelectTab}
        onToggleLanguage={() => setLang((prev) => (prev === 'ar' ? 'fr' : 'ar'))}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onStartNewRequest={handleStartNewRequest}
        onOpenPwaModal={() => setShowPwaModal(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 md:pt-8 pb-24 lg:pb-8">
        {activeTab === 'buyer' && (
          <BuyerWizardView
            lang={lang}
            t={t}
            merchants={snapshot.merchants}
            mechanics={snapshot.mechanics}
            verifiedMerchantCount={verifiedMerchantCount}
            avgResponseMinutes={avgResponseMinutes}
            wizardRef={wizardRef}
            adCampaigns={snapshot.adCampaigns}
            prefillBuyer={prefillBuyer}
            onTrackAdClick={handleTrackAdClick}
            onCreateRequest={handleCreateRequest}
            onNavigateToQuotes={handleNavigateToQuotes}
            onOpenMechanicsSpace={() => handleSelectTab('mechanics')}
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
            merchants={snapshot.merchants}
            onRegisterMechanic={handleCreateMechanic}
            onOrderPartAsMechanic={handleOrderPartAsMechanic}
          />
        )}

        {activeTab === 'merchant' && (
          <MerchantDashboardView
            lang={lang}
            t={t}
            merchants={snapshot.merchants}
            mechanics={snapshot.mechanics}
            activeMerchantId={activeMerchantId}
            requests={snapshot.requests}
            quotes={snapshot.quotes}
            ntfyConfig={ntfyConfig}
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
            ntfyConfig={ntfyConfig}
            adminEmail={adminEmail}
            adminToken={adminToken}
            isFirebaseAdmin={isFirebaseAdmin}
            onSelectPlatformIcon={handleSelectPlatformIcon}
            onUpdateNtfyConfig={handleUpdateNtfyConfig}
            onConnectGoogleAdmin={handleConnectGoogleAdmin}
            onCreateMerchant={handleCreateMerchant}
            onCreateMechanic={(input) =>
              handleCreateMechanic({
                ...input,
                verificationStatus: input.verificationStatus || 'verified',
              })
            }
            onUpdateMechanicVerification={handleUpdateMechanicVerification}
            onAddAdCampaign={handleAddAdCampaign}
            onUpdateAdPlacement={handleUpdateAdPlacement}
            onUpdateMonetization={handleUpdateMonetization}
            onUpdateVerification={handleUpdateVerification}
            onToggleProTier={handleToggleProTier}
            onLockAdmin={handleLockAdmin}
            onBack={handleGoBack}
          />
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-[#1B1B1B]/60 backdrop-blur-md pb-20 lg:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-center sm:text-start">
            <div className="flex items-center gap-2.5">
              <TexiarLogoMark className="w-7 h-7 shrink-0 drop-shadow-xs" />
              <p>{t.footer.tagline}</p>
            </div>
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFooterQrZoom(true)}
                title={
                  lang === 'ar'
                    ? 'عرض وتنزيل رمز QR للمنصة'
                    : 'Agrandir et télécharger le QR code'
                }
                className="w-12 h-12 p-1 rounded-xl bg-white border border-[#D4DBE4] hover:border-[#0067C0] shadow-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                {footerQrDataUrl ? (
                  <img
                    src={footerQrDataUrl}
                    alt={`QR ${platformShortUrl}`}
                    className="w-full h-full object-contain rounded-md"
                  />
                ) : (
                  <QrCode className="w-6 h-6 text-[#0F172A]" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyFooterLink}
                title={platformShortUrl}
                className="btn-secondary !min-h-[36px] h-9 !px-3 text-xs whitespace-nowrap shrink-0"
              >
                {footerLinkCopied ? (
                  <Check className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                )}
                <span>
                  {footerLinkCopied
                    ? lang === 'ar'
                      ? 'تم نسخ الرابط!'
                      : 'Lien copié !'
                    : lang === 'ar'
                      ? 'نسخ رابط المنصة'
                      : 'Copier le lien'}
                </span>
                <span
                  dir="ltr"
                  className="font-mono text-[11px] opacity-75 hidden sm:inline"
                >
                  {platformShortUrl.replace(/^https?:\/\//i, '')}
                </span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <a
              href={TELEGRAM_DIAG_BOT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'بوت التشخيص (@Diagnostictexiar_bot)' : 'Bot Diagnostic (@Diagnostictexiar_bot)'}
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <a
              href={
                getSafeTelegramGroupUrl(liveSettings.telegram_group_url) || TELEGRAM_GROUP_URL
              }
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'Texiar Club (تليغرام)' : 'Club Texiar (Telegram)'}
            </a>
            {getMessengerUrl(liveSettings.messenger_username, liveSettings.facebook_page_url) && (
              <>
                <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
                <a
                  href={getMessengerUrl(liveSettings.messenger_username, liveSettings.facebook_page_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0084FF] dark:text-[#60A5FA] hover:underline transition-colors whitespace-nowrap"
                >
                  Messenger
                </a>
              </>
            )}
            {getFacebookPageUrl(liveSettings.facebook_page_url) && (
              <>
                <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
                <a
                  href={getFacebookPageUrl(liveSettings.facebook_page_url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1877F2] dark:text-[#60A5FA] hover:underline transition-colors whitespace-nowrap"
                >
                  Facebook
                </a>
              </>
            )}
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline transition-colors whitespace-nowrap cursor-pointer"
            >
              {t.rulesModal.aboutBtn}
            </button>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'سياسة الخصوصية' : 'Confidentialité'}
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'الشروط' : 'Conditions'}
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <a
              href="/data-deletion"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline transition-colors whitespace-nowrap"
            >
              {lang === 'ar' ? 'حذف البيانات' : 'Suppression'}
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1] dark:text-white/20">·</span>
            <button
              type="button"
              onClick={handleFooterSecretTap}
              className="text-inherit cursor-default select-none focus:outline-none"
            >
              {t.footer.copyright}
            </button>
          </div>
        </div>
      </footer>

      <MobileBottomDock
        lang={lang}
        activeTab={activeTab}
        t={t}
        onSelectTab={handleSelectTab}
        onStartNewRequest={handleStartNewRequest}
      />
      {activeTab !== 'admin' && <TelegramBridgeButton lang={lang} />}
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

      {/* Floating In-App Live Notification Toast */}
      {activeToast && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed top-16 sm:top-20 start-4 end-4 sm:start-auto sm:end-6 max-w-sm sm:max-w-md z-50 animate-in slide-in-from-top-3 fade-in duration-200"
        >
          <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E20] border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 shadow-2xl flex items-start gap-3 backdrop-blur-md">
            <div className="w-9 h-9 rounded-xl bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B1B1B] dark:text-white truncate">
                  {activeToast.title}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveToast(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                  className="text-[#8A8A8A] hover:text-[#1B1B1B] dark:hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] line-clamp-2 leading-relaxed">
                {activeToast.message}
              </p>
              <div className="pt-0.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToastAction}
                  className="btn-primary min-h-[34px] px-3.5 py-1.5 text-xs rounded-lg"
                >
                  {lang === 'ar' ? 'عرض الآن' : 'Consulter'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveToast(null)}
                  className="btn-secondary min-h-[34px] px-3 py-1.5 text-xs rounded-lg"
                >
                  {lang === 'ar' ? 'إغلاق' : 'Fermer'}
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}
      {showFooterQrZoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowFooterQrZoom(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#202023] p-5 space-y-4 shadow-2xl text-center">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#1B1B1B] dark:text-white">
                <QrCode className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>{lang === 'ar' ? 'رمز QR السريع للمنصة' : 'QR Code Texiar'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowFooterQrZoom(false)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {footerQrDataUrl && (
              <div className="mx-auto w-60 h-60 p-3 rounded-2xl bg-white border border-[#E2E8F0] shadow-xs flex items-center justify-center">
                <img
                  src={footerQrDataUrl}
                  alt={`QR ${platformShortUrl}`}
                  className="w-full h-full object-contain"
                />
              </div>
            )}

            <p dir="ltr" className="text-xs font-mono font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              {platformShortUrl}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyFooterLink}
                className="btn-secondary h-10 px-3 text-xs flex-1"
              >
                {footerLinkCopied ? (
                  <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {footerLinkCopied
                    ? lang === 'ar'
                      ? 'تم النسخ!'
                      : 'Copié !'
                    : lang === 'ar'
                      ? 'نسخ الرابط'
                      : 'Copier'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadFooterQr}
                className="btn-primary h-10 px-3 text-xs flex-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'تحميل QR' : 'Télécharger'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
