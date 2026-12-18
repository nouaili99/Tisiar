import React from 'react';
import { Check, Clock, Lock, ShieldCheck, Truck } from 'lucide-react';
import { EscrowStatus } from '../services/billingService';
import { Language } from '../types/marketplace';

interface EscrowStatusTrackerProps {
  lang: Language;
  status: EscrowStatus;
  compact?: boolean;
}

const ESCROW_STEPS: {
  key: EscrowStatus;
  labelAr: string;
  labelFr: string;
  shortAr: string;
  shortFr: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    key: 'awaiting_payment',
    labelAr: 'في انتظار تحويل المبلغ عبر D17',
    labelFr: 'En attente du transfert D17',
    shortAr: 'انتظار D17',
    shortFr: 'Attente D17',
    icon: Clock,
  },
  {
    key: 'funds_held',
    labelAr: 'المبلغ مؤمّن لدى الإدارة — يمكن للتاجر شحن القطعة',
    labelFr: 'Fonds sécurisés — le vendeur peut expédier',
    shortAr: 'المبلغ مؤمّن',
    shortFr: 'Sécurisé',
    icon: Lock,
  },
  {
    key: 'shipped',
    labelAr: 'تم الشحن',
    labelFr: 'Expédié',
    shortAr: 'تم الشحن',
    shortFr: 'Expédié',
    icon: Truck,
  },
  {
    key: 'completed_released',
    labelAr: 'تأكد الاستلام — تم تحويل المستحقات للتاجر',
    labelFr: 'Livré — fonds versés au vendeur',
    shortAr: 'مكتمل ومحول',
    shortFr: 'Versé',
    icon: ShieldCheck,
  },
];

const STATUS_INDEX: Record<EscrowStatus, number> = {
  awaiting_payment: 0,
  funds_held: 1,
  shipped: 2,
  completed_released: 3,
  disputed: -1,
  refunded: -1,
};

export const EscrowStatusTracker: React.FC<EscrowStatusTrackerProps> = ({
  lang,
  status,
  compact = false,
}) => {
  const currentIdx = STATUS_INDEX[status];
  const isSpecial = status === 'disputed' || status === 'refunded';

  if (isSpecial) {
    return (
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
          status === 'disputed'
            ? 'bg-[#DC2626]/10 border-[#DC2626]/25 text-[#B91C1C] dark:text-[#FCA5A5]'
            : 'bg-[#64748B]/10 border-[#64748B]/25 text-[#334155] dark:text-[#CBD5E1]'
        }`}
      >
        {status === 'disputed'
          ? lang === 'ar'
            ? 'الطلب قيد مراجعة نزاع لدى الإدارة'
            : 'Commande en litige — vérification Admin'
          : lang === 'ar'
            ? 'تم استرجاع المبلغ للمشتري'
            : 'Montant remboursé à l’acheteur'}
      </div>
    );
  }

  const activeStep = ESCROW_STEPS[Math.max(0, currentIdx)];

  return (
    <div className="space-y-2.5 w-full min-w-0">
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 w-full min-w-0">
        {ESCROW_STEPS.map((step, idx) => {
          const isCompleted = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const Icon = step.icon;
          return (
            <div
              key={step.key}
              className={`min-w-0 rounded-xl border px-2 py-2 flex flex-col items-center text-center gap-1 transition-colors ${
                isCompleted
                  ? 'bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/14 border-[#0F7B0F]/30 dark:border-[#6CCB5F]/35 text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : isCurrent
                    ? 'bg-[#0EA5E9]/12 dark:bg-[#38BDF8]/18 border-[#0EA5E9]/45 dark:border-[#7DD3FC]/45 text-[#0369A1] dark:text-[#BAE6FD]'
                    : 'bg-black/[0.025] dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#737373] dark:text-[#8A8A8A]'
              }`}
            >
              <span className="w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 bg-white/70 dark:bg-white/[0.08]">
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Icon className="w-3.5 h-3.5" />
                )}
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold leading-tight truncate max-w-full">
                {lang === 'ar' ? step.shortAr : step.shortFr}
              </span>
            </div>
          );
        })}
      </div>

      {!compact && activeStep && (
        <p className="text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
          <span className="font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
            {currentIdx + 1}/4
          </span>{' '}
          · {lang === 'ar' ? activeStep.labelAr : activeStep.labelFr}
        </p>
      )}
    </div>
  );
};
