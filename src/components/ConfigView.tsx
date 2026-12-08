import { useMemo, useState } from 'react';
import { Check, Copy, Play, Radio } from 'lucide-react';
import {
  serializeConfigToEnv,
  type BotConfig,
  type ProbeResult,
  type SupportedVersionsInfo,
} from '../types.ts';

interface ConfigViewProps {
  initialConfig: BotConfig;
  supportedVersions: SupportedVersionsInfo;
  onSaveConfig: (config: BotConfig) => Promise<void>;
  onSaveAndStart: (config: BotConfig) => Promise<void>;
}

export function ConfigView({
  initialConfig,
  supportedVersions,
  onSaveConfig,
  onSaveAndStart,
}: ConfigViewProps) {
  const [draft, setDraft] = useState<BotConfig>(initialConfig);
  const [probeState, setProbeState] = useState<{
    loading: boolean;
    result: ProbeResult | null;
    error: string | null;
  }>({ loading: false, result: null, error: null });
  const [saving, setSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const envPreview = useMemo(() => serializeConfigToEnv(draft), [draft]);

  const versionOptions = useMemo(() => {
    if (draft.edition === 'java') return ['auto', ...supportedVersions.java];
    if (draft.edition === 'bedrock') return ['auto', ...supportedVersions.bedrock];
    return [
      'auto',
      ...supportedVersions.java.slice(0, 12),
      ...supportedVersions.bedrock.slice(0, 12),
    ];
  }, [draft.edition, supportedVersions]);

  const handleProbe = async () => {
    if (!draft.host.trim()) {
      setProbeState({ loading: false, result: null, error: 'Enter a server host first.' });
      return;
    }
    setProbeState({ loading: true, result: null, error: null });
    try {
      const response = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: draft.host.trim(),
          port: draft.port,
          edition: draft.edition,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Probe failed');
      }
      setProbeState({ loading: false, result: data.result, error: null });
    } catch (err) {
      setProbeState({
        loading: false,
        result: null,
        error: err instanceof Error ? err.message : 'Probe request failed',
      });
    }
  };

  const handleSave = async (connectAfter: boolean) => {
    setSaving(true);
    setStatusNote(null);
    try {
      if (connectAfter) {
        await onSaveAndStart(draft);
        setStatusNote('Configuration applied and bot connection started.');
      } else {
        await onSaveConfig(draft);
        setStatusNote('Runtime configuration updated. Copy the .env block to persist across restarts.');
      }
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Failed to update configuration');
    } finally {
      setSaving(false);
    }
  };

  const copyEnv = async () => {
    await navigator.clipboard.writeText(envPreview);
    setCopiedEnv(true);
    setTimeout(() => setCopiedEnv(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: Configuration Form */}
      <div className="xl:col-span-7 border border-slate-800 rounded-lg bg-[#111827] divide-y divide-slate-800">
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Server Target & Edition</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Supports Java and Bedrock Edition 1.21+ servers. Changes apply to the running session; copy the .env block for permanent storage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleProbe()}
              disabled={probeState.loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Radio className="w-3.5 h-3.5" />
              {probeState.loading ? 'Pinging...' : 'Ping Server'}
            </button>
          </div>

          {probeState.result && (
            <div className="rounded-md border border-slate-800 bg-[#0B0F17] px-4 py-3 text-xs space-y-1">
              {probeState.result.reachable ? (
                <>
                  <div className="font-medium text-emerald-400">
                    Reachable ({probeState.result.edition.toUpperCase()} · {probeState.result.latencyMs}ms)
                  </div>
                  <div className="text-slate-300 font-mono">
                    {probeState.result.motd} · Version {probeState.result.version}
                    {probeState.result.protocol !== null ? ` (protocol ${probeState.result.protocol})` : ''}
                    {probeState.result.playersOnline !== null
                      ? ` · Players ${probeState.result.playersOnline}/${probeState.result.playersMax ?? '?'}`
                      : ''}
                  </div>
                </>
              ) : (
                <div className="text-amber-300">
                  Server unreachable ({probeState.result.error || 'Offline or UDP blocked'}). Make sure the Aternos server is started first.
                </div>
              )}
            </div>
          )}

          {probeState.error && (
            <div className="text-xs text-red-400">{probeState.error}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Server Host (MC_HOST)</span>
              <input
                type="text"
                value={draft.host}
                onChange={(e) => setDraft({ ...draft, host: e.target.value })}
                placeholder="yourserver.aternos.me"
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Port (MC_PORT, optional)</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={draft.port ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setDraft({ ...draft, port: val ? Number.parseInt(val, 10) || null : null });
                }}
                placeholder={draft.edition === 'bedrock' ? '19132 (or Aternos port)' : '25565 (auto)'}
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Edition (MC_EDITION)</span>
              <select
                value={draft.edition}
                onChange={(e) =>
                  setDraft({ ...draft, edition: e.target.value as BotConfig['edition'] })
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                <option value="auto">Auto-detect (Java TCP / Bedrock UDP)</option>
                <option value="java">Java Edition (TCP / Mineflayer)</option>
                <option value="bedrock">Bedrock Edition (UDP / RakNet)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Version (MC_VERSION)</span>
              <select
                value={versionOptions.includes(draft.version) ? draft.version : 'auto'}
                onChange={(e) => setDraft({ ...draft, version: e.target.value })}
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {versionOptions.map((ver) => (
                  <option key={ver} value={ver}>
                    {ver === 'auto' ? 'auto (negotiate from server)' : ver}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Bot Username (MC_USERNAME)</span>
              <input
                type="text"
                value={draft.username}
                onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Auth Mode (MC_AUTH)</span>
              <select
                value={draft.auth}
                onChange={(e) =>
                  setDraft({ ...draft, auth: e.target.value as BotConfig['auth'] })
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                <option value="offline">Offline / Cracked (Aternos Cracked ON)</option>
                <option value="microsoft">Microsoft / Xbox Live (Device Code)</option>
              </select>
            </label>
          </div>
        </div>

        {/* Anti-AFK Settings */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Anti-AFK Behavior</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Periodic inputs keep Aternos from kicking the bot for inactivity.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.afkEnabled}
                onChange={(e) => setDraft({ ...draft, afkEnabled: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(
              [
                ['afkJump', 'Jump'],
                ['afkLook', 'Look'],
                ['afkSwing', 'Swing Arm'],
                ['afkMove', 'Micro-Step'],
                ['afkSneak', 'Sneak'],
              ] as const
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-200 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={draft[field]}
                  onChange={(e) => setDraft({ ...draft, [field]: e.target.checked })}
                  className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                />
                {label}
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">AFK Interval (ms)</span>
              <input
                type="number"
                min={3000}
                step={1000}
                value={draft.afkIntervalMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    afkIntervalMs: Math.max(3000, Number.parseInt(e.target.value, 10) || 25000),
                  })
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Reconnect Delay (ms)</span>
              <input
                type="number"
                min={2000}
                step={1000}
                value={draft.reconnectDelayMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    reconnectDelayMs: Math.max(2000, Number.parseInt(e.target.value, 10) || 15000),
                  })
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Max Backoff (ms)</span>
              <input
                type="number"
                min={5000}
                step={5000}
                value={draft.reconnectMaxDelayMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    reconnectMaxDelayMs: Math.max(5000, Number.parseInt(e.target.value, 10) || 120000),
                  })
                }
                className="w-full bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoRespawn}
                onChange={(e) => setDraft({ ...draft, autoRespawn: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
              />
              Auto-respawn on death
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.reconnectEnabled}
                onChange={(e) => setDraft({ ...draft, reconnectEnabled: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
              />
              Auto-reconnect on kick / drop
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoStartBot}
                onChange={(e) => setDraft({ ...draft, autoStartBot: e.target.checked })}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
              />
              Auto-connect on server boot (in .env)
            </label>
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {statusNote || 'Test with Ping Server before connecting.'}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void handleSave(false)}
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              Apply Config
            </button>
            <button
              type="button"
              onClick={() => void handleSave(true)}
              disabled={saving || !draft.host.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Apply & Connect
            </button>
          </div>
        </div>
      </div>

      {/* Right: .env & Replit Secrets Generator */}
      <div className="xl:col-span-5 border border-slate-800 rounded-lg bg-[#111827] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Generated .env / Replit Secrets</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Paste into <span className="font-mono">.env</span> locally or Replit Secrets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyEnv()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedEnv ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedEnv ? 'Copied' : 'Copy .env'}
          </button>
        </div>

        <pre className="p-4 bg-[#090D14] text-xs font-mono text-slate-300 overflow-x-auto leading-6">
          {envPreview}
        </pre>

        {(draft.edition === 'bedrock' || draft.edition === 'auto') && (
          <div className="px-5 py-4 border-t border-slate-800 text-xs text-slate-400 space-y-1.5">
            <div className="font-medium text-slate-200">
              Bedrock Edition on Replit Note
            </div>
            <p className="leading-relaxed">
              Java Edition uses TCP and runs reliably on standard Replit containers. Bedrock Edition uses UDP (RakNet); free Replit sandboxes may block outbound UDP, in which case a Replit Reserved VM, local Node.js, or a VPS is required. Pure-JS <span className="font-mono text-slate-300">jsp-raknet</span> is enabled automatically when native C++ bindings are unavailable.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
