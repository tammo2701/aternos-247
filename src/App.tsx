import { useEffect, useState } from 'react';
import {
  Layers,
  Menu,
  Play,
  RotateCw,
  Settings,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { ConsoleView } from './components/ConsoleView.tsx';
import { ConfigView } from './components/ConfigView.tsx';
import { VersionsView } from './components/VersionsView.tsx';
import type { BotConfig, BotStatusSnapshot } from './types.ts';

type ActiveTab = 'console' | 'config' | 'versions';

const TAB_TITLES: Record<ActiveTab, string> = {
  console: 'Live Console',
  config: 'Connection & .env',
  versions: '1.21+ Versions & Replit',
};

export default function App() {
  const [snapshot, setSnapshot] = useState<BotStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('console');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<'start' | 'stop' | 'reconnect' | null>(null);

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/status');
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        const data: BotStatusSnapshot = await res.json();
        if (active) {
          setSnapshot(data);
          setLoadError(null);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to connect to backend');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadInitial();

    const eventSource = new EventSource('/api/events');
    eventSource.addEventListener('snapshot', (evt) => {
      try {
        const next: BotStatusSnapshot = JSON.parse((evt as MessageEvent).data);
        if (active) {
          setSnapshot(next);
          setLoadError(null);
          setLoading(false);
        }
      } catch {
        // ignore malformed frame
      }
    });

    return () => {
      active = false;
      eventSource.close();
    };
  }, []);

  const handleStart = async (overrideConfig?: BotConfig) => {
    setBusyAction('start');
    try {
      const res = await fetch('/api/bot/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: overrideConfig ? JSON.stringify(overrideConfig) : undefined,
      });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to start bot');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStop = async () => {
    setBusyAction('stop');
    try {
      const res = await fetch('/api/bot/stop', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReconnect = async () => {
    setBusyAction('reconnect');
    try {
      const res = await fetch('/api/bot/reconnect', { method: 'POST' });
      const data = await res.json();
      if (data.snapshot) setSnapshot(data.snapshot);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveConfig = async (nextConfig: BotConfig) => {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextConfig),
    });
    if (!res.ok) {
      throw new Error('Failed to save runtime configuration');
    }
    const statusRes = await fetch('/api/status');
    if (statusRes.ok) {
      setSnapshot(await statusRes.json());
    }
  };

  const handleSendChat = async (message: string) => {
    const res = await fetch('/api/bot/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to send message');
    }
  };

  const handleTriggerAfk = async () => {
    const res = await fetch('/api/bot/afk-pulse', { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to trigger AFK pulse');
    }
  };

  const isRunning =
    snapshot?.state === 'online' ||
    snapshot?.state === 'probing' ||
    snapshot?.state === 'connecting' ||
    snapshot?.state === 'authenticating' ||
    snapshot?.state === 'reconnecting';

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof Terminal }> = [
    { id: 'console', label: 'Live Console', icon: Terminal },
    { id: 'config', label: 'Connection & .env', icon: Settings },
    { id: 'versions', label: '1.21+ & Replit', icon: Layers },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] border-r border-slate-800 bg-[#0E131D] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
          <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
            Aternos Keep-Alive
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white p-1"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-800/90 text-white'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2 text-xs text-slate-400">
          <div className="flex items-center justify-between">
            <span>Bot Username</span>
            <span className="font-mono text-slate-200 truncate max-w-[120px]">
              {snapshot?.config.username ?? '—'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Auth Mode</span>
            <span className="font-mono text-slate-200">
              {snapshot?.config.auth ?? 'offline'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Keep-Alive</span>
            <a
              href="/health"
              target="_blank"
              rel="noreferrer"
              className="font-mono text-emerald-400 hover:underline"
            >
              /health
            </a>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800 bg-[#0B0F17] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-white"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">Bot Console</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-100 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isRunning ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleReconnect()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Reconnect
                </button>
                <button
                  type="button"
                  onClick={() => void handleStop()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Bot
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!snapshot?.config.host) {
                    setActiveTab('config');
                    return;
                  }
                  void handleStart();
                }}
                disabled={busyAction !== null || loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {snapshot?.config.host ? 'Connect Bot' : 'Configure Server'}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-24 rounded-lg border border-slate-800 bg-[#111827] animate-pulse" />
              <div className="h-96 rounded-lg border border-slate-800 bg-[#111827] animate-pulse" />
            </div>
          ) : loadError || !snapshot ? (
            <div className="rounded-lg border border-red-500/30 bg-red-950/20 p-5 text-sm text-red-300">
              {loadError || 'Unable to load bot status.'}
            </div>
          ) : (
            <>
              {activeTab === 'console' && (
                <ConsoleView
                  snapshot={snapshot}
                  onSendChat={handleSendChat}
                  onTriggerAfk={handleTriggerAfk}
                  onOpenConfig={() => setActiveTab('config')}
                />
              )}
              {activeTab === 'config' && (
                <ConfigView
                  initialConfig={snapshot.config}
                  supportedVersions={snapshot.supportedVersions}
                  onSaveConfig={handleSaveConfig}
                  onSaveAndStart={async (cfg) => {
                    await handleStart(cfg);
                    setActiveTab('console');
                  }}
                />
              )}
              {activeTab === 'versions' && (
                <VersionsView supportedVersions={snapshot.supportedVersions} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
