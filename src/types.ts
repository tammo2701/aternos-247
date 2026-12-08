export type EditionOption = 'auto' | 'java' | 'bedrock';
export type ResolvedEdition = 'java' | 'bedrock';
export type AuthMode = 'offline' | 'microsoft';
export type RaknetBackendOption = 'auto' | 'jsp-raknet' | 'raknet-native';

export type BotState =
  | 'idle'
  | 'probing'
  | 'connecting'
  | 'authenticating'
  | 'online'
  | 'reconnecting'
  | 'error'
  | 'stopped';

export interface BotConfig {
  edition: EditionOption;
  host: string;
  port: number | null;
  version: string;
  username: string;
  auth: AuthMode;
  profilesFolder: string;
  afkEnabled: boolean;
  afkIntervalMs: number;
  afkJump: boolean;
  afkLook: boolean;
  afkSwing: boolean;
  afkMove: boolean;
  afkSneak: boolean;
  afkChatEnabled: boolean;
  afkChatMessage: string;
  afkChatIntervalMs: number;
  autoRespawn: boolean;
  reconnectEnabled: boolean;
  reconnectDelayMs: number;
  reconnectMaxDelayMs: number;
  bedrockRaknetBackend: RaknetBackendOption;
  autoStartBot: boolean;
  portHttp: number;
}

export interface BotLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'chat';
  source: string;
  message: string;
}

export interface BotChatMessage {
  id: string;
  timestamp: string;
  sender: string;
  message: string;
  edition: ResolvedEdition;
}

export interface MsaCodePrompt {
  userCode: string;
  verificationUri: string;
  expiresAt: string;
  message: string;
}

export interface ProbeResult {
  reachable: boolean;
  edition: ResolvedEdition;
  host: string;
  port: number;
  motd: string;
  version: string;
  protocol: number | null;
  playersOnline: number | null;
  playersMax: number | null;
  latencyMs: number;
  error?: string;
}

export interface SupportedVersionsInfo {
  java: string[];
  bedrock: string[];
  latestJava: string;
  latestBedrock: string;
  raknetNativeAvailable: boolean;
  runningOnReplit: boolean;
}

export interface BotSessionMetrics {
  connectedAt: string | null;
  uptimeSeconds: number;
  reconnectAttempts: number;
  afkPulsesSent: number;
  lastAfkAction: string | null;
  lastAfkAt: string | null;
  lastDisconnectReason: string | null;
  nextReconnectAt: string | null;
  resolvedEdition: ResolvedEdition | null;
  resolvedVersion: string | null;
  resolvedPort: number | null;
  serverMotd: string | null;
  playersOnline: number | null;
  playersMax: number | null;
  latencyMs: number | null;
  position: { x: number; y: number; z: number } | null;
  health: number | null;
  food: number | null;
}

export interface BotStatusSnapshot {
  state: BotState;
  config: BotConfig;
  metrics: BotSessionMetrics;
  msaPrompt: MsaCodePrompt | null;
  supportedVersions: SupportedVersionsInfo;
  logs: BotLogEntry[];
  chat: BotChatMessage[];
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function serializeConfigToEnv(config: BotConfig): string {
  return [
    `MC_EDITION=${config.edition}`,
    `MC_HOST=${config.host}`,
    `MC_PORT=${config.port ?? ''}`,
    `MC_VERSION=${config.version}`,
    `MC_USERNAME=${config.username}`,
    `MC_AUTH=${config.auth}`,
    `MC_PROFILES_FOLDER=${config.profilesFolder}`,
    `AFK_ENABLED=${config.afkEnabled}`,
    `AFK_INTERVAL_MS=${config.afkIntervalMs}`,
    `AFK_JUMP=${config.afkJump}`,
    `AFK_LOOK=${config.afkLook}`,
    `AFK_SWING=${config.afkSwing}`,
    `AFK_MOVE=${config.afkMove}`,
    `AFK_SNEAK=${config.afkSneak}`,
    `AFK_CHAT_ENABLED=${config.afkChatEnabled}`,
    `AFK_CHAT_MESSAGE=${config.afkChatMessage}`,
    `AFK_CHAT_INTERVAL_MS=${config.afkChatIntervalMs}`,
    `AUTO_RESPAWN=${config.autoRespawn}`,
    `RECONNECT_ENABLED=${config.reconnectEnabled}`,
    `RECONNECT_DELAY_MS=${config.reconnectDelayMs}`,
    `RECONNECT_MAX_DELAY_MS=${config.reconnectMaxDelayMs}`,
    `BEDROCK_RAKNET_BACKEND=${config.bedrockRaknetBackend}`,
    `AUTO_START_BOT=${config.autoStartBot}`,
    `PORT=${config.portHttp}`,
  ].join('\n');
}
