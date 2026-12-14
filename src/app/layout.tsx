import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { BgBlobs } from '@/components/layout/BgBlobs'
import { AppNavbar } from '@/components/layout/AppNavbar'
import { THEME_INIT_SCRIPT } from '@/lib/theme'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
})

export const metadata: Metadata = {
  metadataBase: new URL('https://mail.gateways.global'),
  applicationName: 'Dispatch',
  title: { default: 'Dispatch', template: '%s · Dispatch' },
  description: 'Cold email sending, warmup and deliverability for gateways.global.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Dispatch',
    statusBarStyle: 'black-translucent',
  },
}

export const viewport: Viewport = {
  themeColor: '#0A041A',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased h-full`}
      // The inline theme script adds `dark` before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Plain inline script, so it runs before first paint (next/script's
            beforeInteractive only queues it for the Next runtime). React logs a
            dev-only "script tag" warning for this; it is harmless. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[#F6F8FC] text-slate-900 relative flex flex-col">
        {/* GSAP-animated drifting atmospheric gradient blobs */}
        <BgBlobs />

        {/* Behance-Style Floating Top Navigation Pill Bar */}
        <AppNavbar />

        {/* Main Application Container */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6">
          {children}
        </main>
      </body>
    </html>
  )
}
