'use client'
import { Button } from '@/components/ui'

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="py-20 text-center"><h1 className="text-[18px] font-semibold">This page could not be loaded</h1><p className="mt-1 mb-5 text-soft">The database may be unreachable. Your data has not been changed.</p><Button variant="primary" onClick={reset}>Try again</Button></div>
}
