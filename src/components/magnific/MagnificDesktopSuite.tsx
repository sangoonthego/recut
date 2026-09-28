import React, { useState } from 'react';
import {
  Monitor,
  Terminal,
  Bot,
  Plug,
  Library,
  ArrowRight,
  Download,
  Copy,
  Check,
} from 'lucide-react';

export function MagnificDesktopSuite() {
  const [copied, setCopied] = useState(false);

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full bg-[#F5F5F3] px-4 sm:px-8 xl:px-12 pb-16 space-y-16">
      {/* 05. Magnific, at home on your desktop */}
      <section
        id="desktop-app"
        className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 border border-white/10 shadow-2xl relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold text-white mb-4 w-fit border border-white/10">
              <Monitor className="w-3.5 h-3.5 text-[#ff007a]" />
              <span>Native Performance</span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white tracking-tight leading-[1.2]">
              Magnific, at home on your desktop
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 font-normal leading-relaxed">
              Experience zero-latency rendering, global system shortcuts, and direct background upscaling without keeping browser tabs open. Built natively for macOS and Windows.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <a
                href="#download"
                className="bg-white text-black font-semibold text-sm h-11 px-6 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-2 shadow-lg"
              >
                <Download className="w-4 h-4" />
                <span>Download for macOS</span>
              </a>
              <span className="text-xs text-zinc-400">Also available for Windows 11</span>
            </div>
          </div>

          <div className="lg:col-span-7 relative">
            <div className="rounded-2xl border border-white/15 bg-zinc-900/90 shadow-2xl overflow-hidden">
              {/* Window Titlebar */}
              <div className="h-10 bg-zinc-950/80 px-4 flex items-center justify-between border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-500/80" />
                  <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
                  <div className="w-3 h-3 rounded-full bg-green-500/80" />
                </div>
                <span className="text-xs text-zinc-400 font-mono">Magnific Desktop — v2.4.1</span>
                <div className="w-12" />
              </div>
              <div className="p-6 grid grid-cols-3 gap-4">
                <div className="col-span-2 rounded-xl bg-zinc-950/60 border border-white/10 p-4">
                  <img
                    src="/magnific/production-camera.jpg"
                    alt="Desktop App Canvas"
                    className="w-full h-48 sm:h-64 object-cover rounded-lg"
                  />
                  <div className="mt-3 flex items-center justify-between text-xs text-zinc-400">
                    <span>Batch Queue: 14 Completed</span>
                    <span className="text-emerald-400">GPU Accelerated</span>
                  </div>
                </div>
                <div className="col-span-1 rounded-xl bg-zinc-950/60 border border-white/10 p-3 space-y-3 text-xs">
                  <div className="font-semibold text-white">Shortcuts</div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Upscale</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">⌘U</kbd>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Relight</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">⌘L</kbd>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Spaces</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">⌘K</kbd>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 06. The models, assets, and workflows that run Magnific, now yours (MCP & API) */}
      <section
        id="mcp-api"
        className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 border border-white/10 shadow-2xl relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ff007a]/20 text-[#ff007a] text-xs font-semibold mb-4 w-fit border border-[#ff007a]/30">
              <Terminal className="w-3.5 h-3.5" />
              <span>Model Context Protocol & APIs</span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white tracking-tight leading-[1.2]">
              The models, assets, and workflows that run Magnific, now yours
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 font-normal leading-relaxed">
              Connect Magnific directly to Claude Desktop, Cursor, or your backend pipeline with our official Model Context Protocol (MCP) server and high-throughput REST API.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <a
                href="#docs"
                className="bg-white text-black font-semibold text-sm h-11 px-6 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-2"
              >
                <span>Read API Documentation</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/15 bg-[#0d0d0f] shadow-2xl overflow-hidden">
              <div className="h-10 bg-zinc-950 px-4 flex items-center justify-between border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-zinc-700" />
                  <div className="w-3 h-3 rounded-full bg-zinc-700" />
                  <div className="w-3 h-3 rounded-full bg-zinc-700" />
                  <span className="text-xs text-zinc-400 font-mono ml-2">mcp_config.json</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyCode(`{\n  "mcpServers": {\n    "magnific": {\n      "command": "npx",\n      "args": ["-y", "@magnific/mcp-server"]\n    }\n  }\n}`)
                  }
                  className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-5 font-mono text-xs sm:text-sm text-zinc-300 overflow-x-auto leading-relaxed">
{`{
  "mcpServers": {
    "magnific": {
      "command": "npx",
      "args": ["-y", "@magnific/mcp-server"],
      "env": {
        "MAGNIFIC_API_KEY": "mg_live_..."
      }
    }
  }
}`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 07. Design the agent. Direct the work. */}
      <section
        id="agents"
        className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 border border-white/10 shadow-2xl relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-400 text-xs font-semibold mb-4 w-fit border border-blue-500/30">
              <Bot className="w-3.5 h-3.5" />
              <span>Autonomous Workflow Agents</span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white tracking-tight leading-[1.2]">
              Design the agent. Direct the work.
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 font-normal leading-relaxed">
              Assemble intelligent agents that reason across storyboard frames, automate color grading, generate localized variations, and execute end-to-end creative campaigns without manual friction.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <a
                href="#agent-builder"
                className="bg-white text-black font-semibold text-sm h-11 px-6 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-2"
              >
                <span>Launch Agent Studio</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/15 bg-zinc-950/80 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <span className="text-xs font-mono text-zinc-400">AGENT CANVAS: Campaign_Automation_v3</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-400">ACTIVE</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-zinc-900 border border-white/10 p-3 text-xs space-y-2">
                  <div className="text-zinc-400 font-mono">01. INGESTION</div>
                  <div className="font-semibold text-white">Product Angles</div>
                  <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-emerald-400 h-full w-full" />
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-900 border border-white/10 p-3 text-xs space-y-2">
                  <div className="text-zinc-400 font-mono">02. GENERATION</div>
                  <div className="font-semibold text-white">Scene Directing</div>
                  <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-blue-400 h-full w-4/5 animate-pulse" />
                  </div>
                </div>
                <div className="rounded-lg bg-zinc-900 border border-white/10 p-3 text-xs space-y-2">
                  <div className="text-zinc-400 font-mono">03. UPSCALE</div>
                  <div className="font-semibold text-white">Precision 4K</div>
                  <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-zinc-700 h-full w-0" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 08. Magnific, where you already create (Plugins) */}
      <section
        id="plugins"
        className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 border border-white/10 shadow-2xl relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 text-purple-400 text-xs font-semibold mb-4 w-fit border border-purple-500/30">
              <Plug className="w-3.5 h-3.5" />
              <span>Ecosystem Integrations</span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white tracking-tight leading-[1.2]">
              Magnific, where you already create.
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 font-normal leading-relaxed">
              Use Magnific directly inside Adobe Photoshop, Premiere Pro, After Effects, and Figma. Seamlessly export, upscale, relight, and re-import with one click.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {['Photoshop', 'Premiere Pro', 'Figma', 'After Effects', 'DaVinci Resolve'].map((app) => (
                <span key={app} className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/10 text-xs text-white font-medium">
                  {app}
                </span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 flex items-center justify-center">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full">
              {[
                { name: 'Photoshop', badge: 'v3.2' },
                { name: 'Premiere', badge: 'v2.8' },
                { name: 'Figma', badge: 'v4.0' },
                { name: 'After Effects', badge: 'v1.9' },
              ].map((plugin) => (
                <div key={plugin.name} className="p-5 rounded-2xl bg-zinc-900/90 border border-white/10 text-center hover:border-white/30 transition-all">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-zinc-800 flex items-center justify-center text-lg font-bold text-white mb-3">
                    {plugin.name[0]}
                  </div>
                  <div className="text-sm font-semibold text-white">{plugin.name}</div>
                  <div className="text-[11px] text-zinc-400 mt-1">{plugin.badge} Plugin</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 09. The world's creative library. Ready to use. (Stock) */}
      <section
        id="stock"
        className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[32px] bg-[#18181B] text-white p-6 sm:p-10 lg:p-12 border border-white/10 shadow-2xl relative overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 text-xs font-semibold mb-4 w-fit border border-amber-500/30">
              <Library className="w-3.5 h-3.5" />
              <span>Curated Media Library</span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-[34px] font-bold text-white tracking-tight leading-[1.2]">
              The world's creative library. Ready to use.
            </h3>
            <p className="mt-4 text-sm sm:text-base text-zinc-400 font-normal leading-relaxed">
              Explore hundreds of millions of commercial-grade photos, vectors, 3D assets, and cinematic video clips ready to enhance, stylize, or drop straight into your production workflows.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <a
                href="#stock-library"
                className="bg-white text-black font-semibold text-sm h-11 px-6 rounded-lg hover:bg-white/90 active:scale-[0.98] transition-all flex items-center gap-2"
              >
                <span>Browse Stock Library</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="grid grid-cols-3 gap-3">
              <img
                src="/magnific/production-director.jpg"
                alt="Stock Creative Reference 1"
                className="w-full h-36 sm:h-48 object-cover rounded-xl border border-white/10"
              />
              <img
                src="/magnific/production-camera.jpg"
                alt="Stock Creative Reference 2"
                className="w-full h-36 sm:h-48 object-cover rounded-xl border border-white/10"
              />
              <img
                src="/magnific/production-rider.jpg"
                alt="Stock Creative Reference 3"
                className="w-full h-36 sm:h-48 object-cover rounded-xl border border-white/10"
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default MagnificDesktopSuite;
