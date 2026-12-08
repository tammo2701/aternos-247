import { useMemo, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import type { SupportedVersionsInfo } from '../types.ts';

interface VersionsViewProps {
  supportedVersions: SupportedVersionsInfo;
}

export function VersionsView({ supportedVersions }: VersionsViewProps) {
  const [query, setQuery] = useState('');
  const [copiedHealth, setCopiedHealth] = useState(false);

  const healthUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/health`
      : 'https://your-repl-url.replit.app/health';

  const filteredJava = useMemo(() => {
    const q = query.trim().toLowerCase();
    return supportedVersions.java.filter((v) => !q || v.toLowerCase().includes(q));
  }, [supportedVersions.java, query]);

  const filteredBedrock = useMemo(() => {
    const q = query.trim().toLowerCase();
    return supportedVersions.bedrock.filter((v) => !q || v.toLowerCase().includes(q));
  }, [supportedVersions.bedrock, query]);

  const copyHealthUrl = async () => {
    await navigator.clipboard.writeText(healthUrl);
    setCopiedHealth(true);
    setTimeout(() => setCopiedHealth(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Replit & UptimeRobot Setup */}
      <div className="border border-slate-800 rounded-lg bg-[#111827] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Replit 24/7 Keep-Alive Endpoint
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Point an HTTP monitor (e.g. UptimeRobot every 5 minutes) to your <span className="font-mono">/health</span> route, or deploy on a Replit Reserved VM with <span className="font-mono">AUTO_START_BOT=true</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyHealthUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedHealth ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedHealth ? 'Copied URL' : 'Copy /health URL'}
          </button>
        </div>

        <div className="rounded-md border border-slate-800 bg-[#090D14] px-4 py-2.5 text-xs font-mono text-emerald-300 break-all">
          {healthUrl}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1 text-xs text-slate-300">
          <div className="space-y-1">
            <div className="font-semibold text-slate-100">1. Add Replit Secrets</div>
            <p className="text-slate-400 leading-relaxed">
              Set <span className="font-mono text-slate-300">MC_HOST</span>, <span className="font-mono text-slate-300">MC_EDITION</span>, <span className="font-mono text-slate-300">MC_VERSION=auto</span>, and <span className="font-mono text-slate-300">AUTO_START_BOT=true</span> in Replit Secrets or <span className="font-mono text-slate-300">.env</span>.
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-slate-100">2. Start Your Aternos Server</div>
            <p className="text-slate-400 leading-relaxed">
              Start Aternos once from the Aternos dashboard. Once online, the bot connects and keeps at least 1 active player in the world.
            </p>
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-slate-100">3. Keep Replit Awake</div>
            <p className="text-slate-400 leading-relaxed">
              For headless CLI mode without the web dashboard, run <span className="font-mono text-slate-300">npm run bot</span>; both modes expose <span className="font-mono text-slate-300">/health</span>.
            </p>
          </div>
        </div>
      </div>

      {/* Supported 1.21+ Version Matrix */}
      <div className="border border-slate-800 rounded-lg bg-[#111827] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Supported Versions (1.21+ Registry)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Java ({supportedVersions.java.length} releases) · Bedrock ({supportedVersions.bedrock.length} releases) · RakNet transport: {supportedVersions.raknetNativeAvailable ? 'native + jsp-raknet' : 'jsp-raknet (pure JS)'}
            </p>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search e.g. 1.21.4..."
              className="w-56 bg-slate-900 border border-slate-800 rounded-md pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-800">
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">Java Edition (Mineflayer)</h3>
              <span className="text-xs font-mono text-slate-400">
                Latest: {supportedVersions.latestJava}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {filteredJava.map((ver) => (
                <div
                  key={ver}
                  className="px-2.5 py-1.5 rounded border border-slate-800 bg-[#0B0F17] text-xs font-mono text-slate-200 text-center"
                >
                  {ver}
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">Bedrock Edition (bedrock-protocol)</h3>
              <span className="text-xs font-mono text-slate-400">
                Latest: {supportedVersions.latestBedrock}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {filteredBedrock.map((ver) => (
                <div
                  key={ver}
                  className="px-2.5 py-1.5 rounded border border-slate-800 bg-[#0B0F17] text-xs font-mono text-slate-200 text-center"
                >
                  {ver}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
