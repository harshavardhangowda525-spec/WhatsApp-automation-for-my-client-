import { Simulator } from '@/components/simulator'
import { PageHead } from '@/components/static'
import { requirePage } from '@/server/auth'

export default async function Page() {
  const m = await requirePage(); const { data } = await m.supabase.from('ai_settings').select('receptionist_name').eq('clinic_id', m.clinicId).single()
  return <><PageHead title="WhatsApp simulator" note="Test the assistant without WhatsApp. Bookings made here are real entries in this clinic's calendar, marked as simulated. Nothing is sent to a phone." /><Simulator tz={m.timezone} receptionist={data?.receptionist_name ?? 'Asha'} clinic={m.clinicName} /></>
}
