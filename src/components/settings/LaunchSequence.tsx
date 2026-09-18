'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import gsap from 'gsap'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useCampaignStore } from '@/lib/campaign-store'
import { Check, Loader2, Sparkles, Rocket, CheckCircle2 } from 'lucide-react'

export function LaunchSequence() {
  const pathname = usePathname()
  const {
    launchModalOpen,
    setLaunchModalOpen,
    launchSteps,
    launchProgress,
    isLive,
  } = useCampaignStore()

  const celebrationRef = useRef<HTMLDivElement>(null)

  if (pathname.startsWith('/visitor')) {
    return null
  }

  useEffect(() => {
    if (isLive && celebrationRef.current) {
      gsap.fromTo(
        celebrationRef.current,
        { scale: 0.7, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.8)' }
      )
    }
  }, [isLive])

  return (
    <Dialog open={launchModalOpen} onOpenChange={setLaunchModalOpen}>
      <DialogContent open={launchModalOpen} className="sm:max-w-[480px] p-6 glass border-white/60 shadow-2xl rounded-2xl">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
              <Rocket className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                {isLive ? 'Launch Sequence Complete' : 'Executing Go Live Sequence'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Orchestrating production dispatch gates & DNS alignment.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Animated Progress Bar */}
        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden my-2 border border-slate-200/60">
          <div
            className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-full transition-all duration-300 ease-out"
            style={{ width: `${launchProgress}%` }}
          />
        </div>

        {/* Step List */}
        <div className="space-y-3 my-2">
          {launchSteps.map((step) => {
            const isCompleted = step.status === 'completed'
            const isInProgress = step.status === 'in-progress'

            return (
              <div
                key={step.id}
                className={`p-3 rounded-xl border transition-all duration-200 flex items-start gap-3 ${
                  isCompleted
                    ? 'bg-emerald-50/60 border-emerald-200/80 text-emerald-900'
                    : isInProgress
                    ? 'bg-indigo-50/60 border-indigo-200 shadow-sm text-indigo-900'
                    : 'bg-white/40 border-slate-200/60 text-slate-400'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isCompleted ? (
                    <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  ) : isInProgress ? (
                    <div className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                      <Loader2 className="w-3 h-3 animate-spin" />
                    </div>
                  ) : (
                    <div className="w-5 h-5 rounded-full border-2 border-slate-300 flex items-center justify-center" />
                  )}
                </div>

                <div className="flex-1 text-xs">
                  <div className="font-semibold flex items-center justify-between">
                    <span>{step.title}</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider">
                      {step.status}
                    </span>
                  </div>
                  <div className={`text-[11px] mt-0.5 ${isCompleted || isInProgress ? 'text-slate-600' : 'text-slate-400'}`}>
                    {step.description}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Celebration State on Complete */}
        {isLive && (
          <div
            ref={celebrationRef}
            className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/30 flex items-center justify-between mt-2"
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-emerald-600 animate-spin" />
              <div>
                <div className="text-xs font-bold text-emerald-950">System is Officially LIVE</div>
                <div className="text-[11px] text-emerald-800">
                  Real-time dispatch telemetry now streaming to overview dashboard.
                </div>
              </div>
            </div>
            <button
              onClick={() => setLaunchModalOpen(false)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors shrink-0"
            >
              Done
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
