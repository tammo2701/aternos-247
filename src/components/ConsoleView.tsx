import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Copy, Check, Search, Send } from 'lucide-react';
import { formatDuration, type BotLogEntry, type BotStatusSnapshot } from '../types.ts';

interface ConsoleViewProps {
  snapshot: BotStatusSnapshot;
  onSendChat: (message: string) => Promise<void>;
  onTriggerAfk: () => Promise<void>;
  onOpenConfig: () => void;
}

type LogFilter = 'all' | 'info' | 'warn' | 'error' | 'chat';

const STATE_LABELS: Record<BotStatusSnapshot['state'], string> = {
  idle: 'Idle',
  probing: 'Probing server',
  connecting: 'Connecting',
  authenticating: 'Waiting for Microsoft sign-in',
  online: 'Online',
  reconnecting: 'Reconnecting',
  error: 'Error',
  stopped: 'Stopped',
};

const STATE_TEXT_COLOR: Record<BotStatusSnapshot['state'], string> = {
  idle: 'text-slate-300',
  probing: 'text-amber-400',
  connecting: 'text-amber-400',
  authenticating: 'text-amber-400',
  online: 'text-emerald-400',
  reconnecting: 'text-amber-400',
  error: 'text-red-400',
  stopped: 'text-slate-400',
};

const LEVEL_STYLES: Record<BotLogEntry['level'], string> = {
  info: 'text-slate-300',
  warn: 'text-amber-300',
  error: 'text-red-400',
  chat: 'text-emerald-300',
};

export function ConsoleView({
  snapshot,
  onSendChat,
  onTriggerAfk,
  onOpenConfig,
}: ConsoleViewProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [search, setSearch] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [pulsingAfk, setPulsingAfk] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const logViewportRef = useRef<HTMLDivElement | null>(null);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return snapshot.logs.filter((entry) => {
      if (filter !== 'all' && entry.level !== filter) return false;
      if (!query) return true;
      return (
        entry.message.toLowerCase().includes(query) ||
        entry.source.toLowerCase().includes(query)
      );
    });
  }, [snapshot.logs, filter, search]);

  useEffect(() => {
    if (!autoScroll || !logViewportRef.current) return;
    logViewportRef.current.scrollTop = logViewportRef.current.scrollHeight;
  }, [filteredLogs, autoScroll]);

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg) return;
    setActionError(null);
    setSendingChat(true);
    try {
      await onSendChat(msg);
      setChatInput('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send chat');
    } finally {
      setSendingChat(false);
    }
  };

  const handleAfkPulse = async () => {
    setActionError(null);
    setPulsingAfk(true);
    try {
      await onTriggerAfk();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to trigger AFK pulse');
    } finally {
      setPulsingAfk(false);
    }
  };

  const copyMsaCode = async () => {
    if (!snapshot.msaPrompt) return;
    await navigator.clipboard.writeText(snapshot.msaPrompt.userCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const { config, metrics, state, msaPrompt } = snapshot;
  const effectiveEdition = metrics.resolvedEdition ?? config.edition;
  const effectivePort =
    metrics.resolvedPort ??
    config.port ??
    (effectiveEdition === 'bedrock' ? 19132 : 25565);

  return (
    <div className="space-y-6">
      {/* Missing Host Callout */}
      {!config.host && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-5 py-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-amber-200">
              No Minecraft server host configured
            </h2>
            <p className="text-sm text-amber-200/80">
              Set <span className="font-mono">MC_HOST</span> in your <span className="font-mono">.env</span> file, Replit Secrets, or configure a session target to connect.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenConfig}
            className="px-4 py-2 text-xs font-medium rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            Configure Server
          </button>
        </div>
      )}

      {/* Microsoft / Xbox Live Device Code Banner */}
      {msaPrompt && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-5 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-emerald-200">
                Microsoft Account Authorization Required
              </h2>
              <p className="text-sm text-slate-300">
                Open{' '}
                <a
                  href={msaPrompt.verificationUri}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-emerald-400 underline underline-offset-4 hover:text-emerald-300"
                >
                  {msaPrompt.verificationUri}
                </a>{' '}
                and enter the verification code below.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-base font-semibold tracking-wider text-white bg-slate-900 border border-slate-700 rounded-md px-3 py-1.5">
                {msaPrompt.userCode}
              </span>
              <button
                type="button"
                onClick={() => void copyMsaCode()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Column Tabular Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-800 rounded-lg bg-[#111827] divide-y sm:divide-y-0 sm:divide-x divide-slate-800">
        <div className="p-4 space-y-1.5">
          <div className="text-xs text-slate-400">Connection State</div>
          <div className={`text-base font-semibold ${STATE_TEXT_COLOR[state]}`}>
            {STATE_LABELS[state]}
          </div>
          <div className="text-xs text-slate-400 font-mono truncate">
            {config.host ? `${config.host}:${effectivePort}` : 'Unconfigured'}
            {' · '}
            {effectiveEdition.toUpperCase()}
          </div>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="text-xs text-slate-400">Session Uptime</div>
          <div className="text-base font-semibold font-mono text-slate-100">
            {formatDuration(metrics.uptimeSeconds)}
          </div>
          <div className="text-xs text-slate-400 font-mono">
            Version: {metrics.resolvedVersion ?? config.version}
            {' · '}
            Reconnects: {metrics.reconnectAttempts}
          </div>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="text-xs text-slate-400">Server & Latency</div>
          <div className="text-base font-semibold font-mono text-slate-100">
            {metrics.latencyMs !== null ? `${metrics.latencyMs} ms` : '—'}
            {metrics.playersOnline !== null && (
              <span className="text-sm font-normal text-slate-400">
                {' · '}
                {metrics.playersOnline}
                {metrics.playersMax !== null ? `/${metrics.playersMax}` : ''} online
              </span>
            )}
          </div>
          <div className="text-xs text-slate-400 truncate">
            {metrics.serverMotd || 'Waiting for server status'}
          </div>
        </div>

        <div className="p-4 space-y-1.5">
          <div className="text-xs text-slate-400">Anti-AFK & Coordinates</div>
          <div className="text-base font-semibold font-mono text-slate-100">
            {metrics.afkPulsesSent} pulses
          </div>
          <div className="text-xs text-slate-400 font-mono truncate">
            {metrics.position
              ? `XYZ ${metrics.position.x}, ${metrics.position.y}, ${metrics.position.z}`
              : metrics.lastAfkAction
                ? `Last: ${metrics.lastAfkAction}`
                : 'No position telemetry yet'}
          </div>
        </div>
      </div>

      {/* Live Console Log Viewer */}
      <div className="border border-slate-800 rounded-lg bg-[#111827] overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-md w-fit">
            {(['all', 'info', 'warn', 'error', 'chat'] as LogFilter[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setFilter(item)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 ${
                  filter === item
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter logs..."
                className="w-52 bg-slate-900 border border-slate-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
              />
              Auto-scroll
            </label>

            <button
              type="button"
              onClick={() => void handleAfkPulse()}
              disabled={state !== 'online' || pulsingAfk}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" />
              {pulsingAfk ? 'Pulsing...' : 'Trigger AFK Pulse'}
            </button>
          </div>
        </div>

        <div
          ref={logViewportRef}
          className="h-[360px] overflow-y-auto bg-[#090D14] px-4 py-3 font-mono text-xs leading-6"
        >
          {filteredLogs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-500">
              No log entries match the current filter.
            </div>
          ) : (
            filteredLogs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-baseline gap-3 py-0.5 hover:bg-slate-900/60 px-1.5 rounded"
              >
                <span className="text-slate-500 shrink-0 select-none">
                  {entry.timestamp.slice(11, 19)}
                </span>
                <span className="text-slate-400 w-16 shrink-0 truncate">
                  [{entry.source}]
                </span>
                <span className={`${LEVEL_STYLES[entry.level]} break-all`}>
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Chat / Command Input */}
        <form
          onSubmit={(e) => void handleChatSubmit(e)}
          className="flex items-center gap-3 px-4 py-3 border-t border-slate-800 bg-[#111827]"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            disabled={state !== 'online' || sendingChat}
            placeholder={
              state === 'online'
                ? 'Send in-game chat message or /command as bot...'
                : 'Connect the bot to send in-game chat or commands'
            }
            className="flex-1 bg-slate-900 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={state !== 'online' || !chatInput.trim() || sendingChat}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>

      {actionError && (
        <div className="text-xs text-red-400 font-medium px-1">{actionError}</div>
      )}
    </div>
  );
}
