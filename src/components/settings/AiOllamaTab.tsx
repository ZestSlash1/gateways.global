'use client'

import React, { useState } from 'react'
import {
  useSettingsStore,
} from '@/lib/settings-store'
import {
  Sparkles,
  Bot,
  RefreshCw,
  Sliders,
  CheckCircle2,
  XCircle,
  Play,
  Copy,
  Check,
  Zap,
  PhoneCall,
  Flame,
} from 'lucide-react'

export function AiOllamaTab() {
  const {
    ollamaSettings,
    setOllamaUrl,
    setOllamaModel,
    updateOllamaSettings,
    testOllamaConnection,
  } = useSettingsStore()

  const [testingPing, setTestingPing] = useState(false)
  const [testLeadCompany, setTestLeadCompany] = useState('Acme Logistics')
  const [testInboundPhone, setTestInboundPhone] = useState('+1 (888) 492-7100')
  const [testLeadFirstName, setTestLeadFirstName] = useState('Jordan')
  const [generatedOutput, setGeneratedOutput] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleTestPing = async () => {
    setTestingPing(true)
    await testOllamaConnection()
    setTestingPing(false)
  }

  const handleSimulateGeneration = async () => {
    setGenerating(true)
    setGeneratedOutput(null)

    // Simulate AI LLM stream / inference delay
    await new Promise((res) => setTimeout(res, 950))

    const promptSamples = [
      `Hi ${testLeadFirstName},\n\nNoticed ${testLeadCompany} expanded outbound routes this quarter. Our deliverability engine guarantees 99.2% inbox placement without landing in spam traps.\n\nCould we do a quick 3-minute check? Give our dedicated dispatch line a ring directly at ${testInboundPhone} (Alex is on standby).\n\nBest,\nAlex Falcon\nGateways Global`,
      `Hey ${testLeadFirstName} — quick heads-up on ${testLeadCompany}'s deliverability:\n\nWe saw teams like yours drop ~18% of emails to promo folders due to DKIM 2048-bit rotation errors. We solved this with automated mailbox pooling.\n\nIf you have 60 seconds, call our priority routing desk at ${testInboundPhone} to test real-time phone bridge callback.\n\nCheers,\nDispatch Team`,
      `${testLeadFirstName}, are inbound phone callbacks converting higher for ${testLeadCompany} than cold email replies?\n\nOur client benchmark shows an immediate phone callback CTA converts 4.2× higher than standard "book a link" buttons.\n\nTry dialing ${testInboundPhone} right now to experience the automated callback trigger workflow live.\n\nAlex`,
    ]

    const choice = promptSamples[Math.floor(Math.random() * promptSamples.length)]
    setGeneratedOutput(choice)
    setGenerating(false)
  }

  const handleCopy = () => {
    if (!generatedOutput) return
    navigator.clipboard.writeText(generatedOutput)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Bot className="w-4 h-4 text-purple-600" />
            <span>Local AI Copilot & Ollama Neural Inference</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Connect zero-data-leakage local Ollama instances for generating high-converting copy and inbound call hooks.
          </p>
        </div>

        <button
          type="button"
          disabled={testingPing}
          onClick={handleTestPing}
          className="px-4 py-2 rounded-full bg-[#0A041A] hover:bg-[#1A1230] text-white text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${testingPing ? 'animate-spin' : ''}`} />
          <span>Test Ollama Ping</span>
        </button>
      </div>

      {/* Ollama Host Configuration & Status Card */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Endpoint & Model Configuration</h3>
              <p className="text-xs text-slate-500">Local or private remote Ollama cluster URL</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                ollamaSettings.connectionStatus === 'connected'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : ollamaSettings.connectionStatus === 'checking'
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {ollamaSettings.connectionStatus === 'connected' ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Ollama Connected</span>
                  {ollamaSettings.lastLatencyMs && (
                    <span className="font-mono text-[10px] text-emerald-600 font-normal">
                      ({ollamaSettings.lastLatencyMs}ms)
                    </span>
                  )}
                </>
              ) : ollamaSettings.connectionStatus === 'checking' ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin text-blue-600" />
                  <span>Pinging host...</span>
                </>
              ) : (
                <>
                  <XCircle className="w-3 h-3 text-rose-600" />
                  <span>Disconnected</span>
                </>
              )}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-800 block">
              Ollama Server Endpoint URL
            </label>
            <input
              type="text"
              value={ollamaSettings.ollamaUrl}
              onChange={(e) => setOllamaUrl(e.target.value)}
              placeholder="http://localhost:11434"
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-purple-600 font-mono"
            />
            <p className="text-[11px] text-slate-400">
              Default is `http://localhost:11434` on your local workstation.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-800 block">
              Active Neural Model
            </label>
            <select
              value={ollamaSettings.selectedModel}
              onChange={(e) => setOllamaModel(e.target.value)}
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-purple-600 bg-white font-mono"
            >
              {ollamaSettings.availableModels.map((m) => (
                <option key={m} value={m}>
                  {m} {m === 'llama3.2' ? '(Recommended • 3B Fast)' : ''}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400">
              Select any model pulled via `ollama run [model]`.
            </p>
          </div>
        </div>

        {/* Hyperparameters Slider Controls */}
        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
              <span>Temperature:</span>
              <span className="font-mono text-purple-700 font-bold">{ollamaSettings.temperature}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.2}
              step={0.05}
              value={ollamaSettings.temperature}
              onChange={(e) => updateOllamaSettings({ temperature: Number(e.target.value) })}
              className="w-full accent-purple-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Precise (0.1)</span>
              <span>Creative (1.0)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
              <span>Top-P Sampling:</span>
              <span className="font-mono text-purple-700 font-bold">{ollamaSettings.topP}</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={ollamaSettings.topP}
              onChange={(e) => updateOllamaSettings({ topP: Number(e.target.value) })}
              className="w-full accent-purple-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Focused (0.5)</span>
              <span>Diverse (0.95)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
              <span>Max Tokens:</span>
              <span className="font-mono text-purple-700 font-bold">{ollamaSettings.maxTokens}</span>
            </div>
            <input
              type="range"
              min={128}
              max={1024}
              step={64}
              value={ollamaSettings.maxTokens}
              onChange={(e) => updateOllamaSettings({ maxTokens: Number(e.target.value) })}
              className="w-full accent-purple-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Short (128)</span>
              <span>Full (1024)</span>
            </div>
          </div>
        </div>
      </div>

      {/* System Prompt Template */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              System Instruction Prompt Template
            </h3>
            <p className="text-xs text-slate-500">
              Directs Ollama how to format callbacks, subject lines, and personalizations.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Available: {'{{company}}'}, {'{{inboundPhone}}'}, {'{{firstName}}'}
          </span>
        </div>

        <textarea
          rows={3}
          value={ollamaSettings.systemPromptTemplate}
          onChange={(e) => updateOllamaSettings({ systemPromptTemplate: e.target.value })}
          className="w-full p-3 text-xs rounded-xl border border-slate-200 font-mono text-slate-800 focus:outline-none focus:border-purple-600 leading-relaxed"
        />
      </div>

      {/* Interactive AI Inbound CTA Generator Playground */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-50/40 via-white to-indigo-50/40 border border-purple-100 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Inbound Phone Callback CTA Copilot Test
              </h3>
              <p className="text-xs text-slate-500">
                Test Ollama generation on sample prospect parameters before dispatching blasts.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleSimulateGeneration}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            {generating ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Copy...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Generate Test CTA</span>
              </>
            )}
          </button>
        </div>

        {/* Input variables row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 block">Lead Company</label>
            <input
              type="text"
              value={testLeadCompany}
              onChange={(e) => setTestLeadCompany(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 block">Lead First Name</label>
            <input
              type="text"
              value={testLeadFirstName}
              onChange={(e) => setTestLeadFirstName(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-700 block">Direct Inbound Phone</label>
            <input
              type="text"
              value={testInboundPhone}
              onChange={(e) => setTestInboundPhone(e.target.value)}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-mono"
            />
          </div>
        </div>

        {/* Output display */}
        {generatedOutput && (
          <div className="p-4 rounded-xl bg-white border border-purple-200/80 shadow-xs space-y-3 animate-in fade-in duration-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-purple-900 flex items-center gap-1.5">
                <PhoneCall className="w-3.5 h-3.5 text-purple-600" />
                Generated Cold Email with Inbound Phone CTA:
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1 text-[11px] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span className="text-emerald-600 font-bold">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-slate-500" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <pre className="p-3.5 rounded-lg bg-slate-50 border border-slate-100 text-xs font-sans text-slate-800 whitespace-pre-wrap leading-relaxed">
              {generatedOutput}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}
