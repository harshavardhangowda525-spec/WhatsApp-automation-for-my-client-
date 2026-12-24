import Link from 'next/link'
import { ClinicForm, Doctors, Faqs, KnowledgeTest, PolicyForm, Services } from '@/components/knowledge'
import { PageHead } from '@/components/static'
import { isAdmin, requirePage } from '@/server/auth'
import { must } from '@/server/db'

const TABS = [['clinic', 'Clinic'], ['doctors', 'Doctors'], ['services', 'Services and fees'], ['faqs', 'FAQs'], ['policies', 'Policies and rules'], ['test', 'Preview and test']]
export default async function Knowledge({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const m = await requirePage(); const t = (await searchParams).tab; const tab = TABS.some(([k]) => k === t) ? t! : 'clinic'; const admin = isAdmin(m); const sb = m.supabase
  const get = async (table: string, order: string) => must(await sb.from(table).select('*').eq('clinic_id', m.clinicId).order(order)) as any[]
  let body
  if (tab === 'clinic' || tab === 'policies') { const c = must(await sb.from('clinics').select('*').eq('id', m.clinicId).single()) as any; body = tab === 'clinic' ? <ClinicForm c={c} admin={admin} /> : <PolicyForm c={c} admin={admin} /> }
  else if (tab === 'doctors') { const [rows, services, links] = await Promise.all([get('doctors', 'name'), get('services', 'name'), get('doctor_services', 'doctor_id')]); body = <Doctors {...{ rows, services, links, admin }} /> }
  else if (tab === 'services') body = <Services rows={await get('services', 'name')} admin={admin} />
  else if (tab === 'faqs') body = <Faqs rows={await get('knowledge_base', 'created_at')} admin={admin} />
  else body = <KnowledgeTest />
  return <><PageHead title="Knowledge base" note="The assistant answers only from what is written here. Changes reach patients within 30 seconds." />
    <nav aria-label="Knowledge base sections" className="mb-7 flex gap-1 overflow-x-auto border-b border-line">{TABS.map(([k, l]) => <Link key={k} href={`/knowledge?tab=${k}`} aria-current={tab === k ? 'page' : undefined} className={`-mb-px border-b-2 px-3 py-2 whitespace-nowrap ${tab === k ? 'border-teal-700 font-medium text-teal-800' : 'border-transparent text-soft hover:text-ink'}`}>{l}</Link>)}</nav>{body}</>
}
