'use client'
import { useActionState } from 'react'
import { signIn } from '@/app/actions/session'
import { Button, TextField } from '@/components/ui'

export default function Login() {
  const [error, action, busy] = useActionState(signIn, null)
  return <main className="grid min-h-dvh place-items-center bg-wash px-4">
    <form action={action} className="w-full max-w-sm rounded-xl border border-line bg-white p-7">
      <img src="/icon.svg" alt="" width={34} height={34} /><h1 className="mt-4 mb-6 text-[19px] font-semibold">Sign in to clinic reception</h1>
      <div className="space-y-4"><TextField label="Email" name="email" type="email" autoComplete="username" required /><TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className="text-[13px] text-[#96241a]">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</Button></div>
    </form></main>
}
