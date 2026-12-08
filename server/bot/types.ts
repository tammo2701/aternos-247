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

export interface BotAdapterHandle {
  edition: ResolvedEdition;
  resolvedVersion: string;
  sendChat: (message: string) => Promise<void>;
  triggerAfkPulse: () => Promise<string>;
  disconnect: (reason?: string) => Promise<void>;
}

export interface BotAdapterCallbacks {
  onLog: (level: BotLogEntry['level'], source: string, message: string) => void;
  onChat: (sender: string, message: string) => void;
  onStateChange: (state: BotState) => void;
  onMsaCode: (prompt: MsaCodePrompt | null) => void;
  onTelemetry: (patch: Partial<BotSessionMetrics>) => void;
  onDisconnect: (reason: string, fatal?: boolean) => void;
}
