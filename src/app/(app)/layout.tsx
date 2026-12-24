import { Shell } from '@/components/shell'
import { requirePage } from '@/server/auth'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const m = await requirePage()
  const { count } = await m.db.from('conversations').select('id', { count: 'exact', head: true }).eq('clinic_id', m.clinicId).eq('status', 'needs_human')
  return <Shell clinic={m.clinicName} email={m.email} role={m.role} isDemo={m.isDemo} attention={count ?? 0}>{children}</Shell>
}
