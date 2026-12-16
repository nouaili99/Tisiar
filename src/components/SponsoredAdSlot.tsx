import React from 'react';
import { ExternalLink } from 'lucide-react';
import { sanitizeHttpUrl } from '../services/marketplaceRepository';
import { AdCampaign, Language } from '../types/marketplace';
import { PartImage } from './BrandMark';

interface SponsoredAdSlotProps {
  lang: Language;
  campaigns: AdCampaign[];
  placement: 'buyer_banner' | 'quotes_banner';
  onTrackClick: (campaignId: string) => void;
}

export const SponsoredAdSlot: React.FC<SponsoredAdSlotProps> = ({
  lang,
  campaigns,
  placement,
  onTrackClick,
}) => {
  const activeAd = campaigns.find((ad) => ad.placement === placement);
  if (!activeAd) return null;

  const safeHref = sanitizeHttpUrl(activeAd.targetUrl);
  if (!safeHref) return null;

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => onTrackClick(activeAd.id)}
      className="block fluent-card fluent-reveal rounded-xl overflow-hidden group"
    >
      <div className="flex flex-col sm:flex-row items-stretch">
        <div className="sm:w-48 h-28 sm:h-auto shrink-0 overflow-hidden">
          <PartImage
            src={activeAd.imageUrl}
            alt={lang === 'ar' ? activeAd.titleAr : activeAd.titleFr}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        </div>
        <div className="flex-1 p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar' ? 'إعلان شريك موثق' : 'Partenaire officiel'}
            </div>
            <h3 className="text-sm sm:text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
              {lang === 'ar' ? activeAd.titleAr : activeAd.titleFr}
            </h3>
            <p className="text-xs text-[#525252] dark:text-[#B3B3B3] line-clamp-1">
              {lang === 'ar' ? activeAd.subtitleAr : activeAd.subtitleFr}
            </p>
          </div>
          <span className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
            <span>{lang === 'ar' ? 'اكتشف' : 'Découvrir'}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </a>
  );
};
