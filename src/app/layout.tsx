import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { AppNavbar } from '@/components/layout/AppNavbar'
import { THEME_INIT_SCRIPT } from '@/lib/theme'

// Use the variable fonts shipped in our pinned Next distribution. Builds
// must be reproducible when the release host cannot contact Google Fonts.
const geistSans = localFont({
  src: '../../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2',
  variable: '--font-geist-sans',
  weight: '100 900',
})
const geistMono = localFont({
  src: '../../node_modules/next/dist/next-devtools/server/font/geist-mono-latin.woff2',
  variable: '--font-geist-mono',
  weight: '100 900',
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
  themeColor: '#10212a',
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
      <body className="min-h-full flex flex-col">
        <a href="#main" className="skip-link">Skip to content</a>
        <AppNavbar />
        <main id="main" className="ops-container flex-1 py-6 sm:py-8">
          {children}
        </main>
      </body>
    </html>
  )
}
