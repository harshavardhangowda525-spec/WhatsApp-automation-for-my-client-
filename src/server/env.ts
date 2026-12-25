import 'server-only'

const opt = (k: string) => process.env[k]?.trim() || undefined
const req = (k: string) => {
  const v = opt(k)
  if (!v) throw new Error(`Missing required environment variable ${k}. See .env.example.`)
  return v
}

const list = (k: string, fallback = '') => (opt(k) ?? fallback).split(',').map((s) => s.trim()).filter(Boolean)

/** Read lazily so a missing optional integration never breaks unrelated features. */
export const env = {
  get databaseUrl() { return req('DATABASE_URL') },
  get appBaseUrl() { return (opt('APP_BASE_URL') ?? 'http://localhost:3000').replace(/\/$/, '') },
  get cronSecret() { return opt('CRON_SECRET') },
  get encryptionKey() { return opt('CREDENTIALS_ENCRYPTION_KEY') },
  get defaultTimezone() { return opt('CLINIC_TIMEZONE') ?? 'Asia/Kolkata' },
  get graphVersion() { return opt('META_GRAPH_API_VERSION') ?? 'v26.0' },
  get graphBaseUrl() { return opt('META_GRAPH_BASE_URL') ?? 'https://graph.facebook.com' },
  whatsapp: {
    get accessToken() { return opt('WHATSAPP_ACCESS_TOKEN') },
    get phoneNumberId() { return opt('WHATSAPP_PHONE_NUMBER_ID') },
    get businessAccountId() { return opt('WHATSAPP_BUSINESS_ACCOUNT_ID') },
    get verifyToken() { return opt('WHATSAPP_VERIFY_TOKEN') },
    get appSecret() { return opt('META_APP_SECRET') },
    get allowedRecipients() { return (opt('WHATSAPP_ALLOWED_RECIPIENTS') ?? '').split(',').map((s) => s.replace(/\D/g, '')).filter(Boolean) },
  },
  ai: {
    get geminiKey() { return opt('GEMINI_API_KEY') },
    get geminiModel() { return opt('GEMINI_MODEL') ?? 'gemini-3.5-flash' },
    get geminiBaseUrl() { return opt('GEMINI_BASE_URL') ?? 'https://generativelanguage.googleapis.com/v1beta' },
    get groq() { return { key: opt('GROQ_API_KEY'), models: list('GROQ_MODEL', 'openai/gpt-oss-120b,openai/gpt-oss-20b'), baseUrl: opt('GROQ_BASE_URL') ?? 'https://api.groq.com/openai/v1' } },
    get openai() { return { key: opt('OPENAI_API_KEY'), models: list('OPENAI_MODEL'), baseUrl: opt('OPENAI_BASE_URL') ?? 'https://api.openai.com/v1' } },
  },
  google: {
    get email() { return opt('GOOGLE_SERVICE_ACCOUNT_EMAIL') },
    get privateKey() { return opt('GOOGLE_PRIVATE_KEY')?.replace(/\\n/g, '\n') },
    get calendarId() { return opt('GOOGLE_CALENDAR_ID') },
  },
}
