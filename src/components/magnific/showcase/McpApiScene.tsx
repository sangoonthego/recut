import { useLandingLanguage } from '@/features/landing-language';
import React, { useState } from 'react';
import {
  Cpu,
  Image as ImageIcon,
  Video,
  Headphones,
  Library,
  Code2,
  Copy,
  Check,
  Folder,
} from 'lucide-react';

const CAPABILITIES = [
  {
    id: 'mcp',
    label: 'MCP',
    icon: Cpu,
    description:
      'All of ReCut in your workspace, through MCP. Use it from Claude, ChatGPT, Cursor, and more.',
  },
  { id: 'image-api', label: 'Image API', icon: ImageIcon },
  { id: 'video-api', label: 'Video API', icon: Video },
  { id: 'audio-api', label: 'Audio API', icon: Headphones },
  { id: 'stock-api', label: 'Stock API', icon: Library },
];

export function McpApiScene() {
  const { translate } = useLandingLanguage();
  const [activeCap, setActiveCap] = useState('mcp');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center select-none">
      {/* Left Column: Headings, Links & API Subtabs */}
      <div className="lg:col-span-4 xl:col-span-4 flex flex-col justify-between h-full py-1 lg:py-2">
        <div>
          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-white tracking-tight leading-[1.2]">{translate("The models, assets, and workflows that run ReCut, now yours")}</h3>

          <p className="mt-3 text-sm sm:text-[15px] text-zinc-400 font-normal leading-relaxed max-w-sm">{translate("Connect via MCP and use ReCut from any AI agent. Or go deeper with the API. Both run on credits, like the rest of your plan.")}</p>

          {/* Links */}
          <div className="mt-4 flex items-center gap-5">
            <a
              href="#mcp-docs"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
            >
              <span>MCP</span>
              <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
                →
              </span>
            </a>
            <a
              href="#api-docs"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-zinc-200 transition-colors group"
            >
              <span>API</span>
              <span className="text-[#FE2C55] transition-transform group-hover:translate-x-1">
                →
              </span>
            </a>
          </div>
        </div>

        {/* Subtabs list */}
        <div className="mt-8 space-y-4">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            const isActive = cap.id === activeCap;
            return (
              <div
                key={cap.id}
                onClick={() => setActiveCap(cap.id)}
                className="cursor-pointer group"
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive ? 'text-white' : 'text-zinc-500 group-hover:text-zinc-300'
                    }`}
                  />
                  <span
                    className={`text-sm sm:text-base font-semibold transition-colors ${
                      isActive ? 'text-white' : 'text-zinc-400 group-hover:text-white'
                    }`}
                  >
                    {translate(cap.label)}
                  </span>
                </div>

                {isActive && (
                  <div className="mt-2 pl-6 animate-in fade-in duration-200">
                    <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed max-w-xs">
                      {translate(cap.description)}
                    </p>
                    <div className="w-12 h-[2px] bg-white/70 mt-3" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right Column: Cinematic Skincare Campaign Visual + Floating Dark Code Editor */}
      <div className="lg:col-span-8 xl:col-span-8 relative h-[380px] sm:h-[480px] lg:h-[540px] flex items-center overflow-hidden">
        {/* Main Cinematic Backdrop */}
        <div className="relative w-full h-full rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-zinc-950">
          <img
            src="/images/inspiration/serum-application.jpg"
            alt={translate("Cinematic Skincare Campaign Commercial Shot")}
            className="w-full h-full object-cover object-center filter brightness-[0.82] contrast-[1.08]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/40 pointer-events-none" />

          {/* Floating Pill Badge Top-Right */}
          <div className="absolute top-4 right-4 z-10 flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-xs text-indigo-300 font-mono">
            <Code2 className="w-3 h-3 text-[#536DFE]" />
            <span>{translate("campaign generation")}</span>
          </div>
        </div>

        {/* Floating Dark Code Editor Window */}
        <div className="absolute bottom-2 right-2 sm:bottom-4 sm:right-4 z-20 w-[95%] sm:w-[420px] lg:w-[450px] rounded-2xl bg-[#131217]/95 backdrop-blur-xl border border-white/15 p-4 shadow-2xl font-mono text-[11px] text-zinc-300">
          {/* Editor Titlebar */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10 select-none">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]" />
            </div>

            <div className="flex items-center gap-1.5 text-zinc-400 text-[10px]">
              <Folder className="w-3 h-3 text-zinc-500" />
              <span>ReCut_API_KEY</span>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="text-zinc-400 hover:text-white transition-colors"
              title={translate("Copy code")}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Code Lines with Syntax Highlighting */}
          <div className="space-y-1 overflow-x-auto no-scrollbar font-mono leading-relaxed text-[10px] sm:text-[11px]">
            <div>
              <span className="text-zinc-500 select-none mr-2">1</span>
              <span className="text-purple-400">const</span>{' '}
              <span className="text-blue-300">API_KEY</span> ={' '}
              <span className="text-emerald-300">"recut-live-key-beauty"</span>;
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">2</span>
              <span className="text-purple-400">const</span>{' '}
              <span className="text-blue-300">headers</span> = {'{'}
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">3</span>
              <span className="text-zinc-500 pl-4">"Content-Type"</span>:{' '}
              <span className="text-emerald-300">"application/json"</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">4</span>
              <span className="text-zinc-500 pl-4">"x-recut-api-key"</span>:{' '}
              <span className="text-blue-300">API_KEY</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">5</span>
              <span>{'}'};</span>
            </div>
            <div className="text-zinc-500 italic">
              <span className="select-none mr-2">6</span>
              <span>// Skincare campaign generation via MCP</span>
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">7</span>
              <span className="text-purple-400">await</span>{' '}
              <span className="text-yellow-300">fetch</span>(
              <span className="text-emerald-300">"https://api.recut.ai/v1/generate"</span>, {'{'}
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">8</span>
              <span className="text-zinc-400 pl-4">method</span>:{' '}
              <span className="text-emerald-300">"POST"</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">9</span>
              <span className="text-zinc-400 pl-4">headers</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">10</span>
              <span className="text-zinc-400 pl-4">body</span>:{' '}
              <span className="text-blue-300">JSON</span>.<span className="text-yellow-300">stringify</span>({'{'}
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">11</span>
              <span className="text-zinc-400 pl-8">prompt</span>:{' '}
              <span className="text-emerald-300">"Luminous hydrating serum packshot"</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">12</span>
              <span className="text-zinc-400 pl-8">model</span>:{' '}
              <span className="text-emerald-300">"beauty-realism-4k"</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">13</span>
              <span className="text-zinc-400 pl-8">aspect_ratio</span>:{' '}
              <span className="text-emerald-300">"16:9"</span>,
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">14</span>
              <span className="pl-4">{'}'}),</span>
            </div>
            <div>
              <span className="text-zinc-500 select-none mr-2">15</span>
              <span>{'});'}</span>
            </div>
          </div>

          {/* Floating code button in editor bottom-right */}
          <div className="mt-3 flex justify-end">
            <div className="p-1.5 rounded-lg bg-[#2A2833] border border-white/10 text-indigo-400">
              <Code2 className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default McpApiScene;
