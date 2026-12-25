import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Play,
  Save,
  Webhook,
  Zap,
} from 'lucide-react';
import { Language } from '../types/marketplace';

interface AutomationEventEntry {
  id: string;
  type: string;
  summary: string;
  createdAt: string;
  webhookStatus: 'internal_only' | 'forwarded' | 'failed';
  httpStatus?: number;
}

interface AdminAutomationCardProps {
  lang: Language;
  adminToken?: string | null;
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const N8N_WORKFLOW_TEMPLATE = {
  name: 'Texiar Auto-Leads Workflow',
  nodes: [
    {
      parameters: { httpMethod: 'POST', path: 'texiar-leads', responseMode: 'onReceived' },
      name: 'Texiar Webhook',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 1,
      position: [260, 300],
    },
    {
      parameters: {
        keepOnlySet: true,
        values: {
          string: [
            { name: 'event', value: '={{ $json.body.event }}' },
            { name: 'summary', value: '={{ $json.body.summary }}' },
            { name: 'name', value: '={{ $json.body.data.firstName || "" }}' },
            { name: 'phone', value: '={{ $json.body.data.phone || "" }}' },
            { name: 'source', value: '={{ $json.body.data.source || "" }}' },
            { name: 'timestamp', value: '={{ $json.body.timestamp }}' },
          ],
        },
      },
      name: 'Format Lead Data',
      type: 'n8n-nodes-base.set',
      typeVersion: 2,
      position: [520, 300],
    },
  ],
  connections: {
    'Texiar Webhook': { main: [[{ node: 'Format Lead Data', type: 'main', index: 0 }]] },
  },
  active: false,
};

const MAKE_BLUEPRINT_TEMPLATE = {
  name: 'Texiar Auto-Leads Scenario',
  flow: [
    {
      id: 1,
      module: 'gateway:CustomWebHook',
      version: 1,
      parameters: {},
      mapper: {},
      metadata: { expect: [{ name: 'event', type: 'text' }, { name: 'summary', type: 'text' }, { name: 'data', type: 'collection' }] },
    },
    {
      id: 2,
      module: 'util:SetVariables',
      version: 1,
      mapper: {
        scope: 'roundtrip',
        variables: [
          { name: 'event', value: '{{1.event}}' },
          { name: 'summary', value: '{{1.summary}}' },
          { name: 'phone', value: '{{1.data.phone}}' },
          { name: 'source', value: '{{1.data.source}}' },
        ],
      },
    },
  ],
};

export const AdminAutomationCard: React.FC<AdminAutomationCardProps> = ({
  lang,
  adminToken = null,
}) => {
  const isAr = lang === 'ar';
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookConfigured, setWebhookConfigured] = useState(false);
  const [events, setEvents] = useState<AutomationEventEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const flash = (text: string, ok = true) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice((cur) => (cur?.text === text ? null : cur)), 5000);
  };

  const loadStatus = async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/automation/status', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        webhookUrl?: string;
        webhookConfigured?: boolean;
        events?: AutomationEventEntry[];
      };
      setWebhookUrl(data.webhookUrl || '');
      setWebhookConfigured(Boolean(data.webhookConfigured));
      setEvents(Array.isArray(data.events) ? data.events : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, [adminToken]);

  const handleSaveWebhook = async () => {
    if (!adminToken) {
      flash(isAr ? 'سجّل دخول الإدارة بـ Google أولاً.' : 'Connexion Google admin requise.', false);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/automation/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; webhookConfigured?: boolean };
      if (!res.ok || !data.ok) {
        flash(
          isAr ? 'الرابط غير صالح — لازم يبدأ بـ https:// ويكون عام.' : 'URL HTTPS publique invalide.',
          false
        );
        return;
      }
      setWebhookConfigured(Boolean(data.webhookConfigured));
      flash(
        data.webhookConfigured
          ? isAr
            ? 'تم ربط Make / n8n بنجاح! أي حدث جديد سيتحوّل أوتوماتيكياً.'
            : 'Webhook Make / n8n enregistré !'
          : isAr
            ? 'تم إيقاف الربط الخارجي — الأتمتة الداخلية ما زالت شغّالة.'
            : 'Relais externe désactivé.'
      );
    } catch {
      flash(isAr ? 'تعذّر حفظ الإعداد توا.' : 'Erreur de sauvegarde.', false);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!adminToken) {
      flash(isAr ? 'سجّل دخول الإدارة بـ Google أولاً.' : 'Connexion Google admin requise.', false);
      return;
    }
    setTesting(true);
    try {
      const res = await fetch('/api/automation/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; entry?: AutomationEventEntry };
      if (!res.ok || !data.ok) throw new Error('failed');
      if (data.entry) {
        setEvents((prev) => [data.entry!, ...prev].slice(0, 20));
      }
      flash(
        data.entry?.webhookStatus === 'forwarded'
          ? isAr
            ? 'ممتاز! الحدث تسجّل وتبعث أوتوماتيكياً لـ Make / n8n.'
            : 'Événement enregistré et transmis au webhook.'
          : data.entry?.webhookStatus === 'failed'
            ? isAr
              ? 'الحدث تسجّل داخلياً لكن رابط Make / n8n ما جاوبش.'
              : 'Enregistré en interne, mais le webhook externe a échoué.'
            : isAr
              ? 'الأتمتة الداخلية شغّالة 100% وتسجّل الحدث بنجاح.'
              : 'Automatisation interne opérationnelle.'
      );
    } catch {
      flash(isAr ? 'تعذّر اختبار الأتمتة توا.' : 'Échec du test.', false);
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="fluent-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            <Zap className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
            <span>
              {isAr
                ? 'محرّك الأتمتة التلقائية (مدمج — يخدم بلا Make ولا n8n)'
                : 'Moteur d’automatisation intégré'}
            </span>
          </div>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {webhookConfigured
              ? isAr
                ? 'شغّال داخلياً + يحوّل كل الأحداث أوتوماتيكياً لرابط Make / n8n.'
                : 'Actif en interne + relais automatique Make / n8n.'
              : isAr
                ? 'شغّال وحده بلا أي تدخّل: يسجّل العملاء، ينبّهك على تليغرام، ويبعث تذكير الصباح.'
                : 'Actif sans aucune configuration externe.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing}
          className="h-9 px-3.5 rounded-lg bg-[#0F7B0F] hover:bg-[#0C660C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
        >
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isAr ? 'اختبر الأتمتة توا' : 'Tester'}</span>
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
            notice.ok
              ? 'bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'bg-[#D13438]/10 text-[#A4262C] dark:text-[#FF99A4]'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Optional Make / n8n External Webhook */}
      <div className="rounded-xl bg-black/[0.025] dark:bg-white/[0.03] border border-[#E2E8F0] dark:border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          <Webhook className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
          <span>
            {isAr
              ? 'ربط اختياري مع Make / n8n (فقط كان تحب تزيد أدوات خارجية)'
              : 'Relais optionnel Make / n8n'}
          </span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            dir="ltr"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://hook.eu2.make.com/... أو https://your-n8n.app/webhook/..."
            className="flex-1 h-9 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => void handleSaveWebhook()}
            disabled={saving}
            className="h-9 px-4 rounded-lg bg-[#0067C0] hover:bg-[#005A9E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isAr ? 'حفظ' : 'Enregistrer'}</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadJsonFile('texiar-n8n-workflow.json', N8N_WORKFLOW_TEMPLATE)}
            className="h-8 px-3 rounded-lg border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[#0067C0]"
          >
            <Download className="w-3 h-3" />
            <span>{isAr ? 'تحميل ملف n8n جاهز' : 'Blueprint n8n (.json)'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadJsonFile('texiar-make-blueprint.json', MAKE_BLUEPRINT_TEMPLATE)}
            className="h-8 px-3 rounded-lg border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[#0067C0]"
          >
            <Download className="w-3 h-3" />
            <span>{isAr ? 'تحميل ملف Make جاهز' : 'Blueprint Make (.json)'}</span>
          </button>
        </div>
      </div>

      {/* Recent Automated Events */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
          {isAr
            ? `آخر الأحداث المنفّذة تلقائياً (${events.length})`
            : `Derniers événements automatiques (${events.length})`}
        </div>
        {loading ? (
          <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'جارٍ التحميل...' : 'Chargement...'}
          </div>
        ) : events.length === 0 ? (
          <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] rounded-lg border border-dashed border-[#CBD5E1] dark:border-white/[0.12] px-3 py-2.5">
            {isAr
              ? 'مازال ما تسجّلش حدث — اضغط «اختبر الأتمتة توا» ولا استنّى أول عميل يدخل من تليغرام.'
              : 'Aucun événement encore — cliquez sur Tester.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.06] rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] overflow-hidden">
            {events.slice(0, 8).map((ev) => (
              <div key={ev.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white/60 dark:bg-white/[0.02]">
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">{ev.summary}</span>
                </div>
                <span className="text-[10px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0">
                  {ev.webhookStatus === 'forwarded'
                    ? isAr
                      ? 'تم التحويل ✓'
                      : 'Relayé ✓'
                    : ev.webhookStatus === 'failed'
                      ? isAr
                        ? 'فشل الرابط'
                        : 'Échec relais'
                      : isAr
                        ? 'داخلي ✓'
                        : 'Interne ✓'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
