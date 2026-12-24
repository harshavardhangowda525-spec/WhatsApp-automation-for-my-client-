import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = { title: { default: 'Clinic reception', template: '%s · Clinic reception' }, description: 'WhatsApp AI receptionist dashboard', icons: { icon: '/icon.svg' }, robots: { index: false, follow: false } }
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
