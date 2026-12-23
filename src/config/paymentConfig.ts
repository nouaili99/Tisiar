export {
  APP_CONFIG,
  PAYMENT_CONFIG,
  ADMIN_D17_PHONE,
  ADMIN_EDINAR_CARD,
  ADMIN_ACCOUNT_NAME,
  ESCROW_FEE_PERCENT,
  TELEGRAM_HANDLE,
  TELEGRAM_URL,
  NTFY_SERVER_URL,
  NTFY_TOPIC,
  OUTREACH_WEBHOOK_URL,
  OUTREACH_AI_SYSTEM_PROMPT,
  BILLING_PLANS,
  DIAGNOSTIC_PASS_PACKS,
  getBillingPlanById,
  calculateEscrowBreakdown,
  buildTelegramShareUrl,
} from './appConfig';

export type { BillingPlanId, BillingPlanSpec } from './appConfig';
