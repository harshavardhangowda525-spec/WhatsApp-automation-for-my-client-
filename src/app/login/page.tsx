'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button, TextField } from '@/components/ui'
import { browserClient } from '@/lib/supabase-browser'

export default function Login() {
  const router = useRouter(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  return <main className="grid min-h-dvh place-items-center bg-wash px-4">
    <form method="post" className="w-full max-w-sm rounded-xl border border-line bg-white p-7" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError('')
      const fd = new FormData(e.currentTarget); const sb = browserClient()
      const { data, error } = await sb.auth.signInWithPassword({ email: String(fd.get('email')), password: String(fd.get('password')) }).catch(() => ({ data: { user: null }, error: { status: 0 } as { status?: number } }))
      if (error || !data.user) { setBusy(false); return setError(error?.status === 400 ? 'The email or password is not correct.' : error?.status === 429 ? 'Too many attempts. Wait a few minutes.' : 'Could not sign in. Check your connection.') }
      const { data: member } = await sb.from('clinic_users').select('role').eq('user_id', data.user.id).limit(1)
      if (!member?.length) { await sb.auth.signOut(); setBusy(false); return setError('This account is not linked to a clinic. Ask your administrator.') }
      router.replace('/'); router.refresh()
    }}>
      <img src="/icon.svg" alt="" width={34} height={34} /><h1 className="mt-4 mb-6 text-[19px] font-semibold">Sign in to clinic reception</h1>
      <div className="space-y-4"><TextField label="Email" name="email" type="email" autoComplete="username" required /><TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className="text-[13px] text-[#96241a]">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</Button></div>
    </form></main>
}
