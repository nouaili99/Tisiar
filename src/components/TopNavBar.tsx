import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCheck,
  Clock,
  Globe,
  Inbox,
  MessageCircle,
  Moon,
  Plus,
  Smartphone,
  Sun,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { getPlatformShortUrl } from '../services/shortLinkService';
import { AppTab, Language, ThemeMode } from '../types/marketplace';
import { TranslationBundle } from '../i18n/translations';
import { QitaLogoMark } from './BrandMark';
import { PWAInstallControl } from './PWAInstallControl';
import {
  AppNotification,
  clearAllNotifications,
  getDeviceNotificationPermission,
  getStoredAppNotifications,
  markAllNotificationsAsRead,
  requestDeviceNotificationPermission,
  saveAppNotifications,
} from '../lib/nativeNotifications';
import { formatRelativeTime } from '../services/marketplaceRepository';

interface TopNavBarProps {
  lang: Language;
  theme: ThemeMode;
  activeTab: AppTab;
  t: TranslationBundle;
  onSelectTab: (tab: AppTab) => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onStartNewRequest: () => void;
  onOpenPwaModal: () => void;
  canGoBack?: boolean;
  onGoBack?: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  lang,
  theme,
  activeTab,
  t,
  onSelectTab,
  onToggleLanguage,
  onToggleTheme,
  onStartNewRequest,
  onOpenPwaModal,
  canGoBack = false,
  onGoBack,
}) => {
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    getStoredAppNotifications()
  );
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const { settings } = useAppSettings();
  const [devicePerm, setDevicePerm] = useState<NotificationPermission>(() =>
    getDeviceNotificationPermission()
  );
  const notifDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleUpdate = () => {
      setNotifications(getStoredAppNotifications());
      setDevicePerm(getDeviceNotificationPermission());
    };

    window.addEventListener('texiar:new-notification', handleUpdate);
    window.addEventListener('texiar:notifications-changed', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    return () => {
      window.removeEventListener('texiar:new-notification', handleUpdate);
      window.removeEventListener('texiar:notifications-changed', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        notifDropdownRef.current &&
        !notifDropdownRef.current.contains(e.target as Node)
      ) {
        setIsNotifOpen(false);
      }
    };
    if (isNotifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotifOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = () => {
    markAllNotificationsAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleClearAll = () => {
    clearAllNotifications();
    setNotifications([]);
  };

  const handleNotificationClick = (notif: AppNotification) => {
    const updated = notifications.map((n) =>
      n.id === notif.id ? { ...n, read: true } : n
    );
    saveAppNotifications(updated);
    setNotifications(updated);
    setIsNotifOpen(false);

    if (notif.type === 'request') {
      onSelectTab('merchant');
    } else if (notif.type === 'quote' || notif.type === 'accepted') {
      onSelectTab('quotes');
    } else if (notif.type === 'mechanic') {
      onSelectTab('mechanics');
    }
  };

  const handleRequestPerm = async () => {
    const perm = await requestDeviceNotificationPermission();
    setDevicePerm(perm);
  };

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'buyer', label: t.nav.buyer },
    { id: 'quotes', label: t.nav.quotes },
    { id: 'mechanics', label: t.nav.mechanics },
    { id: 'merchant', label: t.nav.merchant },
  ];

  return (
    <header className="sticky top-0 z-40 w-full fluent-acrylic border-b border-[#E2E8F0] dark:border-white/[0.08]">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-1.5 sm:gap-3 lg:gap-5 min-w-0">
        {/* Zone 1: Optional Icon-Only Back Arrow + Clean Brand Wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
          {canGoBack && onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              aria-label={lang === 'ar' ? 'رجوع' : 'Retour'}
              title={lang === 'ar' ? 'رجوع' : 'Retour'}
              className="btn-crystal-soft w-8 h-8 sm:w-9 sm:h-9 !p-0 rounded-xl shrink-0"
            >
              {lang === 'ar' ? (
                <ArrowRight className="w-4 h-4" />
              ) : (
                <ArrowLeft className="w-4 h-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTab('buyer')}
            className="inline-flex items-center gap-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] rounded-xl px-1 py-1 min-w-0 shrink cursor-pointer active:scale-[0.98] transition-transform"
          >
            <QitaLogoMark className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            <span className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#1B1B1B] dark:text-[#F5F5F5] whitespace-nowrap truncate">
              {t.brandName}
            </span>
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Text Navigation (Desktop lg+) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden lg:flex items-center gap-3 xl:gap-6 text-[13px] xl:text-sm font-medium min-w-0 shrink"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative h-16 px-1 inline-flex items-center transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] rounded cursor-pointer ${
                  isActive
                    ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    : 'text-[#525252] dark:text-[#B3B3B3] hover:text-[#1B1B1B] dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0 h-[2.5px] rounded-t-full bg-[#0067C0] dark:bg-[#4CC2FF]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quiet Utility Icons + Primary Action CTA */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0 max-w-full">
          <a
            href={getWhatsAppUrl(
              settings.whatsapp_number,
              lang === 'ar'
                ? `السلام عليكم، أتواصل معكم عبر منصة قطعة تونس (Qit'a TN): ${getPlatformShortUrl(settings.custom_promo_url)}`
                : `Bonjour, je vous contacte via Qit'a TN (${getPlatformShortUrl(settings.custom_promo_url)}).`
            )}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={lang === 'ar' ? 'تواصل عبر واتساب' : 'Contacter via WhatsApp'}
            title={lang === 'ar' ? 'واتساب الرسمي' : 'WhatsApp officiel'}
            className="hidden sm:inline-flex btn-icon-ghost text-[#16A34A] dark:text-[#4ADE80] hover:bg-[#16A34A]/12"
          >
            <MessageCircle className="w-[18px] h-[18px]" />
          </a>

          {/* In-App Notification Center Trigger & Dropdown */}
          <div className="relative" ref={notifDropdownRef}>
            <button
              type="button"
              onClick={() => setIsNotifOpen((prev) => !prev)}
              aria-label={lang === 'ar' ? 'مركز الإشعارات' : 'Centre de notifications'}
              title={lang === 'ar' ? 'الإشعارات المباشرة' : 'Notifications'}
              className="btn-icon-ghost relative"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute top-1 end-1 min-w-[17px] h-[17px] px-1 bg-[#D13438] text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div
                className={`absolute ${
                  lang === 'ar' ? 'left-0' : 'right-0'
                } mt-2 w-[320px] sm:w-[372px] max-w-[calc(100vw-24px)] rounded-2xl bg-white dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.12] shadow-2xl z-50 overflow-hidden text-start`}
              >
                <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                    <span className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                      {lang === 'ar' ? 'التنبيهات المباشرة' : 'Notifications'}
                    </span>
                    {unreadCount > 0 && (
                      <span className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] tabular-nums">
                        · {unreadCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        title={lang === 'ar' ? 'تحديد الكل كمقروء' : 'Tout marquer comme lu'}
                        className="p-2 text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <CheckCheck className="w-4 h-4" />
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAll}
                        title={lang === 'ar' ? 'مسح الكل' : 'Effacer tout'}
                        className="p-2 text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#D13438] rounded-lg hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsNotifOpen(false)}
                      aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                      className="p-2 text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {devicePerm !== 'granted' && (
                  <div className="px-4 py-2.5 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] border-b border-[#0067C0]/15 flex items-center justify-between gap-2.5 text-xs">
                    <div className="flex items-center gap-2 text-[#0067C0] dark:text-[#4CC2FF] min-w-0">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span className="truncate font-medium">
                        {lang === 'ar'
                          ? 'تفعيل إشعارات الجهاز'
                          : 'Activer les alertes appareil'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestPerm}
                      className="btn-primary !min-h-[30px] !px-3 !py-1 !rounded-lg text-xs shrink-0"
                    >
                      {lang === 'ar' ? 'تفعيل' : 'Activer'}
                    </button>
                  </div>
                )}

                <div className="max-h-[340px] overflow-y-auto divide-y divide-[#E2E8F0] dark:divide-white/[0.06]">
                  {notifications.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <Inbox className="w-8 h-8 mx-auto text-[#8A8A8A] dark:text-[#6E6E6E]" />
                      <p className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {lang === 'ar'
                          ? 'لا توجد إشعارات جديدة حالياً'
                          : 'Aucune notification pour le moment'}
                      </p>
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => handleNotificationClick(notif)}
                        className={`w-full px-4 py-3 text-start transition-colors flex items-start gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer ${
                          !notif.read ? 'bg-[#0067C0]/[0.035] dark:bg-[#4CC2FF]/[0.05]' : ''
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            notif.type === 'quote' || notif.type === 'accepted'
                              ? 'bg-[#0F7B0F]/12 text-[#0F7B0F] dark:text-[#6CCB5F]'
                              : notif.type === 'mechanic'
                                ? 'bg-[#8950FC]/12 text-[#8950FC]'
                                : 'bg-[#0067C0]/12 text-[#0067C0] dark:text-[#4CC2FF]'
                          }`}
                        >
                          <Wrench className="w-4 h-4" />
                        </div>

                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-bold truncate ${
                                !notif.read
                                  ? 'text-[#1B1B1B] dark:text-white'
                                  : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                              }`}
                            >
                              {notif.title}
                            </span>
                            {!notif.read && (
                              <span className="w-2 h-2 rounded-full bg-[#0067C0] dark:bg-[#4CC2FF] shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] line-clamp-2 leading-relaxed">
                            {notif.message}
                          </p>
                          <div className="flex items-center gap-1 text-[11px] text-[#7A7A7A] pt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>{formatRelativeTime(notif.timestamp, lang)}</span>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={lang === 'ar' ? 'Passer en Français' : 'التبديل إلى العربية'}
            title={lang === 'ar' ? 'Passer en Français' : 'التبديل إلى العربية'}
            className="btn-icon-ghost px-2 gap-1 text-xs font-bold"
          >
            <Globe className="w-[17px] h-[17px] shrink-0" />
            <span className="hidden sm:inline">{lang === 'ar' ? 'FR' : 'ع'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? t.theme.toDark : t.theme.toLight}
            title={theme === 'light' ? t.theme.toDark : t.theme.toLight}
            className="btn-icon-ghost"
          >
            {theme === 'light' ? (
              <Moon className="w-[18px] h-[18px]" />
            ) : (
              <Sun className="w-[18px] h-[18px] text-[#E5BD4B]" />
            )}
          </button>

          <PWAInstallControl lang={lang} onOpenModal={onOpenPwaModal} />

          <button
            type="button"
            onClick={onStartNewRequest}
            className="hidden md:inline-flex btn-primary !min-h-[36px] h-9 !px-3 xl:h-10 xl:!px-4 ms-1 text-xs xl:text-sm max-w-[150px] xl:max-w-none truncate"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="xl:hidden truncate">{lang === 'ar' ? 'طلب قطعة' : 'Demande'}</span>
            <span className="hidden xl:inline truncate">{t.nav.newRequest}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
