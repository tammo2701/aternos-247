import { EventEmitter } from 'node:events';
import {
  getDefaultPortForEdition,
  getSupportedVersions,
  loadConfigFromEnv,
} from './config.ts';
import { probeServerAuto } from './probe.ts';
import { startJavaBot } from './javaAdapter.ts';
import { startBedrockBot } from './bedrockAdapter.ts';
import type {
  BotAdapterCallbacks,
  BotAdapterHandle,
  BotChatMessage,
  BotConfig,
  BotLogEntry,
  BotSessionMetrics,
  BotState,
  BotStatusSnapshot,
  MsaCodePrompt,
} from './types.ts';

const MAX_LOGS = 250;
const MAX_CHAT = 100;

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createInitialMetrics(): BotSessionMetrics {
  return {
    connectedAt: null,
    uptimeSeconds: 0,
    reconnectAttempts: 0,
    afkPulsesSent: 0,
    lastAfkAction: null,
    lastAfkAt: null,
    lastDisconnectReason: null,
    nextReconnectAt: null,
    resolvedEdition: null,
    resolvedVersion: null,
    resolvedPort: null,
    serverMotd: null,
    playersOnline: null,
    playersMax: null,
    latencyMs: null,
    position: null,
    health: null,
    food: null,
  };
}

export class BotManager extends EventEmitter {
  private config: BotConfig;
  private state: BotState = 'idle';
  private metrics: BotSessionMetrics = createInitialMetrics();
  private msaPrompt: MsaCodePrompt | null = null;
  private logs: BotLogEntry[] = [];
  private chat: BotChatMessage[] = [];
  private activeAdapter: BotAdapterHandle | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private stopRequested = false;
  private connectInFlight = false;

  constructor(initialConfig: BotConfig = loadConfigFromEnv()) {
    super();
    this.config = initialConfig;
    this.addLog('info', 'system', 'Bot manager initialized from environment configuration');
  }

  private emitUpdate() {
    this.emit('update', this.getSnapshot());
  }

  private addLog(level: BotLogEntry['level'], source: string, message: string) {
    const entry: BotLogEntry = {
      id: makeId(),
      timestamp: new Date().toISOString(),
      level,
      source,
      message,
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.shift();
    }

    const prefix = `[${entry.timestamp.slice(11, 19)}] [${level.toUpperCase()}] [${source}]`;
    if (level === 'error') {
      console.error(`${prefix} ${message}`);
    } else if (level === 'warn') {
      console.warn(`${prefix} ${message}`);
    } else {
      console.log(`${prefix} ${message}`);
    }

    this.emit('log', entry);
    this.emitUpdate();
  }

  private addChat(sender: string, message: string) {
    const edition = this.metrics.resolvedEdition ?? 'java';
    const entry: BotChatMessage = {
      id: makeId(),
      timestamp: new Date().toISOString(),
      sender,
      message,
      edition,
    };
    this.chat.push(entry);
    if (this.chat.length > MAX_CHAT) {
      this.chat.shift();
    }
    this.addLog('chat', sender, message);
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.metrics.nextReconnectAt = null;
  }

  public getConfig(): BotConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<BotConfig>): BotConfig {
    this.config = {
      ...this.config,
      ...patch,
    };
    this.addLog(
      'info',
      'config',
      `Updated runtime config (${this.config.edition} · ${this.config.host || 'no-host'}:${this.config.port ?? 'auto'})`
    );
    this.emitUpdate();
    return this.getConfig();
  }

  public getSnapshot(): BotStatusSnapshot {
    const uptimeSeconds = this.metrics.connectedAt && this.state === 'online'
      ? Math.max(0, Math.floor((Date.now() - Date.parse(this.metrics.connectedAt)) / 1000))
      : 0;

    return {
      state: this.state,
      config: { ...this.config },
      metrics: {
        ...this.metrics,
        uptimeSeconds,
      },
      msaPrompt: this.msaPrompt,
      supportedVersions: getSupportedVersions(),
      logs: [...this.logs],
      chat: [...this.chat],
    };
  }

  public async start(overrideConfig?: Partial<BotConfig>): Promise<void> {
    if (overrideConfig) {
      this.config = { ...this.config, ...overrideConfig };
    }

    if (!this.config.host) {
      this.state = 'error';
      this.addLog('error', 'config', 'MC_HOST is empty. Set MC_HOST in .env or Replit Secrets before starting.');
      this.emitUpdate();
      return;
    }

    if (this.connectInFlight) {
      this.addLog('warn', 'system', 'Connection attempt already in progress');
      return;
    }

    this.stopRequested = false;
    this.clearReconnectTimer();

    if (this.activeAdapter) {
      await this.activeAdapter.disconnect('Restarting connection');
      this.activeAdapter = null;
    }

    await this.connectOnce();
  }

  private async connectOnce(): Promise<void> {
    if (this.stopRequested || this.connectInFlight) return;
    this.connectInFlight = true;
    this.msaPrompt = null;
    this.state = 'probing';
    this.emitUpdate();

    try {
      this.addLog(
        'info',
        'probe',
        `Probing ${this.config.host}${this.config.port ? `:${this.config.port}` : ''} (edition=${this.config.edition})`
      );

      const probed = await probeServerAuto(
        this.config.host,
        this.config.port,
        this.config.edition,
        this.config.bedrockRaknetBackend
      );

      const resolvedEdition = probed.edition;
      const resolvedPort = probed.port ?? getDefaultPortForEdition(resolvedEdition);
      const probe = probed.probe;

      if (probe.reachable) {
        this.addLog(
          'info',
          'probe',
          `Detected ${resolvedEdition.toUpperCase()} server "${probe.motd}" (${probe.version}, ${probe.latencyMs}ms)`
        );
        this.metrics.serverMotd = probe.motd;
        this.metrics.playersOnline = probe.playersOnline;
        this.metrics.playersMax = probe.playersMax;
        this.metrics.latencyMs = probe.latencyMs;
      } else {
        this.addLog(
          'warn',
          'probe',
          `Probe did not reach server (${probe.error || 'offline or booting'}); attempting direct ${resolvedEdition.toUpperCase()} connection on port ${resolvedPort}`
        );
      }

      this.metrics.resolvedEdition = resolvedEdition;
      this.metrics.resolvedPort = resolvedPort;

      const callbacks: BotAdapterCallbacks = {
        onLog: (level, source, message) => this.addLog(level, source, message),
        onChat: (sender, message) => this.addChat(sender, message),
        onStateChange: (nextState) => {
          this.state = nextState;
          if (nextState === 'online') {
            this.metrics.reconnectAttempts = 0;
          }
          this.emitUpdate();
        },
        onMsaCode: (prompt) => {
          this.msaPrompt = prompt;
          this.emitUpdate();
        },
        onTelemetry: (patch) => {
          this.metrics = { ...this.metrics, ...patch };
          this.emitUpdate();
        },
        onDisconnect: (reason, fatal) => {
          this.activeAdapter = null;
          this.msaPrompt = null;
          this.metrics.connectedAt = null;
          this.metrics.lastDisconnectReason = reason;
          this.addLog('warn', resolvedEdition, `Disconnected: ${reason}`);
          this.handleDisconnect(fatal);
        },
      };

      if (resolvedEdition === 'bedrock') {
        this.activeAdapter = await startBedrockBot(
          this.config,
          resolvedPort,
          probe.reachable ? probe : null,
          callbacks
        );
      } else {
        this.activeAdapter = await startJavaBot(
          this.config,
          resolvedPort,
          probe.reachable ? probe : null,
          callbacks
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.addLog('error', 'system', `Failed to start bot: ${message}`);
      this.metrics.lastDisconnectReason = message;
      this.handleDisconnect(false);
    } finally {
      this.connectInFlight = false;
    }
  }

  private handleDisconnect(fatal = false) {
    if (this.stopRequested) {
      this.state = 'stopped';
      this.emitUpdate();
      return;
    }

    if (fatal || !this.config.reconnectEnabled) {
      this.state = 'error';
      this.emitUpdate();
      return;
    }

    this.metrics.reconnectAttempts += 1;
    const exponent = Math.min(this.metrics.reconnectAttempts - 1, 5);
    const delayMs = Math.min(
      this.config.reconnectDelayMs * Math.pow(1.5, exponent),
      this.config.reconnectMaxDelayMs
    );
    const roundedDelay = Math.round(delayMs);

    this.state = 'reconnecting';
    this.metrics.nextReconnectAt = new Date(Date.now() + roundedDelay).toISOString();
    this.addLog(
      'info',
      'reconnect',
      `Scheduling reconnect #${this.metrics.reconnectAttempts} in ${Math.round(roundedDelay / 1000)}s`
    );
    this.emitUpdate();

    this.clearReconnectTimer();
    this.metrics.nextReconnectAt = new Date(Date.now() + roundedDelay).toISOString();
    this.reconnectTimer = setTimeout(() => {
      this.metrics.nextReconnectAt = null;
      void this.connectOnce();
    }, roundedDelay);
  }

  public async stop(): Promise<void> {
    this.stopRequested = true;
    this.clearReconnectTimer();
    this.msaPrompt = null;
    if (this.activeAdapter) {
      await this.activeAdapter.disconnect('Stopped by user');
      this.activeAdapter = null;
    }
    this.metrics.connectedAt = null;
    this.state = 'stopped';
    this.addLog('info', 'system', 'Bot stopped');
    this.emitUpdate();
  }

  public async reconnectNow(): Promise<void> {
    this.addLog('info', 'system', 'Manual reconnect requested');
    this.clearReconnectTimer();
    this.metrics.reconnectAttempts = 0;
    await this.start();
  }

  public async sendChat(message: string): Promise<void> {
    if (!this.activeAdapter || this.state !== 'online') {
      throw new Error('Bot must be online to send chat messages');
    }
    await this.activeAdapter.sendChat(message);
  }

  public async triggerAfkPulse(): Promise<string> {
    if (!this.activeAdapter || this.state !== 'online') {
      throw new Error('Bot must be online to trigger an anti-AFK pulse');
    }
    const result = await this.activeAdapter.triggerAfkPulse();
    this.addLog('info', 'afk', `Manual anti-AFK pulse executed: ${result}`);
    return result;
  }
}
