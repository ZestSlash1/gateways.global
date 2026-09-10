import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { BgBlobs } from '@/components/layout/BgBlobs'
import { Sidebar } from '@/components/layout/Sidebar'
import { Topbar } from '@/components/layout/Topbar'
import { LaunchSequence } from '@/components/settings/LaunchSequence'
import { BlastStudioModal } from '@/components/campaigns/BlastStudioModal'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
})

export const metadata: Metadata = {
  title: 'Gateways Global — Production Email Infrastructure & Ramp Dashboard',
  description: 'Enterprise email deliverability, mailbox warmup schedule, and live dispatch orchestration.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${inter.variable} font-sans antialiased h-full`}>
      <body className="min-h-full bg-slate-50 text-slate-900 relative">
        {/* Global SVG displacement filter definition for liquid glass refraction */}
        <svg
          className="fixed -z-50 w-0 h-0 pointer-events-none opacity-0"
          aria-hidden="true"
        >
          <defs>
            <filter id="liquid-refract-filter" x="0" y="0" width="100%" height="100%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.03"
                numOctaves="2"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="10"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>

        {/* GSAP-animated drifting gradient blobs */}
        <BgBlobs />

        <div className="flex min-h-screen">
          {/* Glass Sidebar */}
          <Sidebar />

          {/* Main Dashboard Area */}
          <div className="pl-0 lg:pl-[240px] flex-1 flex flex-col min-w-0 transition-all duration-200">
            <Topbar />
            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
              {children}
            </main>
          </div>
        </div>

        {/* Global Launch Sequence Modal */}
        <LaunchSequence />

        {/* Flagship Blast Studio Wizard Modal */}
        <BlastStudioModal />
      </body>
    </html>
  )
}
