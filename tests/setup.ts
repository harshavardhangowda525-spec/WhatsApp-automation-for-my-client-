import { config } from 'dotenv'
config({ path: '.env.local', quiet: true })
// Never let a developer's real credentials leak into a test run.
for (const k of Object.keys(process.env)) if (/^(WHATSAPP_|META_|GEMINI_|GROQ_|OPENAI_|GOOGLE_)/.test(k)) delete process.env[k]
process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
