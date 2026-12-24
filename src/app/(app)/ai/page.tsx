import { AiForm } from '@/components/ai-form'
import { PageHead } from '@/components/static'
import { availableProviders } from '@/server/ai/providers'
import { requirePage } from '@/server/auth'
import { must } from '@/server/db'

export default async function Page() { const m = await requirePage(true); const s = must(await m.supabase.from('ai_settings').select('*').eq('clinic_id', m.clinicId).single()) as any; return <><PageHead title="AI settings" /><AiForm s={s} on={availableProviders()} /></> }
