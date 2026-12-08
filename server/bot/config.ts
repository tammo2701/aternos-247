import dotenv from 'dotenv';
import { createRequire } from 'node:module';
import type {
  AuthMode,
  BotConfig,
  EditionOption,
  RaknetBackendOption,
  ResolvedEdition,
  SupportedVersionsInfo,
} from './types.ts';

dotenv.config({ quiet: true });

const require = createRequire(import.meta.url);
const mcData = require('minecraft-data');

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parsePositiveInt(value: string | undefined, fallback: number, min = 1): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function parseOptionalPort(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 65535) return null;
  return parsed;
}

function parseEdition(value: string | undefined): EditionOption {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'java' || normalized === 'bedrock' || normalized === 'auto') {
    return normalized;
  }
  return 'auto';
}

function parseAuth(value: string | undefined): AuthMode {
  const normalized = value?.trim().toLowerCase();
  return normalized === 'microsoft' ? 'microsoft' : 'offline';
}

function parseRaknetBackend(value: string | undefined): RaknetBackendOption {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'jsp-raknet' || normalized === 'raknet-native' || normalized === 'auto') {
    return normalized;
  }
  return 'auto';
}

export function loadConfigFromEnv(env: NodeJS.ProcessEnv = process.env): BotConfig {
  return {
    edition: parseEdition(env.MC_EDITION),
    host: (env.MC_HOST ?? '').trim(),
    port: parseOptionalPort(env.MC_PORT),
    version: (env.MC_VERSION ?? 'auto').trim() || 'auto',
    username: (env.MC_USERNAME ?? 'AternosKeeper').trim() || 'AternosKeeper',
    auth: parseAuth(env.MC_AUTH),
    profilesFolder: (env.MC_PROFILES_FOLDER ?? './.mc-auth').trim() || './.mc-auth',
    afkEnabled: parseBool(env.AFK_ENABLED, true),
    afkIntervalMs: parsePositiveInt(env.AFK_INTERVAL_MS, 25000, 3000),
    afkJump: parseBool(env.AFK_JUMP, true),
    afkLook: parseBool(env.AFK_LOOK, true),
    afkSwing: parseBool(env.AFK_SWING, true),
    afkMove: parseBool(env.AFK_MOVE, true),
    afkSneak: parseBool(env.AFK_SNEAK, false),
    afkChatEnabled: parseBool(env.AFK_CHAT_ENABLED, false),
    afkChatMessage: (env.AFK_CHAT_MESSAGE ?? '').trim(),
    afkChatIntervalMs: parsePositiveInt(env.AFK_CHAT_INTERVAL_MS, 300000, 15000),
    autoRespawn: parseBool(env.AUTO_RESPAWN, true),
    reconnectEnabled: parseBool(env.RECONNECT_ENABLED, true),
    reconnectDelayMs: parsePositiveInt(env.RECONNECT_DELAY_MS, 15000, 2000),
    reconnectMaxDelayMs: parsePositiveInt(env.RECONNECT_MAX_DELAY_MS, 120000, 5000),
    bedrockRaknetBackend: parseRaknetBackend(env.BEDROCK_RAKNET_BACKEND),
    autoStartBot: parseBool(env.AUTO_START_BOT, false),
    portHttp: parsePositiveInt(env.PORT, 3000, 1),
  };
}

export function isVersion121OrNewer(versionString: string): boolean {
  const parts = versionString.split(/[-.]/);
  const major = Number.parseInt(parts[0] ?? '0', 10);
  const minor = Number.parseInt(parts[1] ?? '0', 10);
  if (major >= 26) return true;
  if (major === 1 && minor >= 21) return true;
  return false;
}

let cachedNativeRaknet: boolean | null = null;

export function isNativeRaknetAvailable(): boolean {
  if (cachedNativeRaknet !== null) return cachedNativeRaknet;
  try {
    require('raknet-native');
    cachedNativeRaknet = true;
  } catch {
    cachedNativeRaknet = false;
  }
  return cachedNativeRaknet;
}

export function resolveRaknetBackend(preference: RaknetBackendOption): 'jsp-raknet' | 'raknet-native' {
  if (preference === 'jsp-raknet') return 'jsp-raknet';
  if (preference === 'raknet-native') {
    return isNativeRaknetAvailable() ? 'raknet-native' : 'jsp-raknet';
  }
  return isNativeRaknetAvailable() ? 'raknet-native' : 'jsp-raknet';
}

export function getSupportedVersions(): SupportedVersionsInfo {
  const pcReleases: string[] = mcData.versions.pc
    .filter((entry: { releaseType: string; minecraftVersion: string }) =>
      entry.releaseType === 'release' && isVersion121OrNewer(entry.minecraftVersion)
    )
    .map((entry: { minecraftVersion: string }) => entry.minecraftVersion);

  const bedrockReleases: string[] = mcData.versions.bedrock
    .filter((entry: { releaseType: string; minecraftVersion: string }) =>
      entry.releaseType === 'release' && isVersion121OrNewer(entry.minecraftVersion)
    )
    .map((entry: { minecraftVersion: string }) => entry.minecraftVersion);

  return {
    java: pcReleases,
    bedrock: bedrockReleases,
    latestJava: pcReleases[0] ?? '1.21.11',
    latestBedrock: bedrockReleases[0] ?? '1.21.130',
    raknetNativeAvailable: isNativeRaknetAvailable(),
    runningOnReplit: Boolean(process.env.REPL_ID || process.env.REPLIT_ENVIRONMENT),
  };
}

export function getDefaultPortForEdition(edition: ResolvedEdition): number {
  return edition === 'bedrock' ? 19132 : 25565;
}

export function resolveBedrockVersionMatch(
  requestedVersion: string,
  protocolFromPing: number | null,
  versionFromPing: string | null
): { version: string; exact: boolean } {
  const bedrockVersions: Array<{ minecraftVersion: string; version: number; releaseType: string }> =
    mcData.versions.bedrock.filter((entry: { releaseType: string }) => entry.releaseType === 'release');

  if (requestedVersion && requestedVersion.toLowerCase() !== 'auto') {
    const exactRequested = bedrockVersions.find((v) => v.minecraftVersion === requestedVersion);
    if (exactRequested) {
      return { version: exactRequested.minecraftVersion, exact: true };
    }
  }

  if (protocolFromPing !== null) {
    const byProtocol = bedrockVersions.find((v) => v.version === protocolFromPing);
    if (byProtocol) {
      return { version: byProtocol.minecraftVersion, exact: true };
    }
  }

  if (versionFromPing) {
    const exactPing = bedrockVersions.find((v) => v.minecraftVersion === versionFromPing);
    if (exactPing) {
      return { version: exactPing.minecraftVersion, exact: true };
    }
    const majorMinor = versionFromPing.split('.').slice(0, 2).join('.');
    const sameFamily = bedrockVersions.find((v) => v.minecraftVersion.startsWith(`${majorMinor}.`));
    if (sameFamily) {
      return { version: sameFamily.minecraftVersion, exact: false };
    }
  }

  return {
    version: bedrockVersions[0]?.minecraftVersion ?? '1.21.130',
    exact: false,
  };
}

export function resolveJavaVersionMatch(
  requestedVersion: string,
  protocolFromPing: number | null,
  versionFromPing: string | null
): { version: string | false; exact: boolean } {
  if (requestedVersion && requestedVersion.toLowerCase() !== 'auto') {
    const pcVersions: Array<{ minecraftVersion: string; version: number; releaseType: string }> =
      mcData.versions.pc.filter((entry: { releaseType: string }) => entry.releaseType === 'release');
    const exactRequested = pcVersions.find((v) => v.minecraftVersion === requestedVersion);
    if (exactRequested) {
      return { version: exactRequested.minecraftVersion, exact: true };
    }
    return { version: requestedVersion, exact: false };
  }

  if (protocolFromPing !== null) {
    const pcVersions: Array<{ minecraftVersion: string; version: number; releaseType: string }> =
      mcData.versions.pc.filter((entry: { releaseType: string }) => entry.releaseType === 'release');
    const byProtocol = pcVersions.find((v) => v.version === protocolFromPing);
    if (byProtocol) {
      return { version: byProtocol.minecraftVersion, exact: true };
    }
  }

  if (versionFromPing) {
    const cleaned = versionFromPing.replace(/^[^\d]*/, '').trim();
    const pcVersions: Array<{ minecraftVersion: string; releaseType: string }> =
      mcData.versions.pc.filter((entry: { releaseType: string }) => entry.releaseType === 'release');
    const byName = pcVersions.find((v) => cleaned === v.minecraftVersion || cleaned.includes(v.minecraftVersion));
    if (byName) {
      return { version: byName.minecraftVersion, exact: true };
    }
  }

  // Let Mineflayer auto-negotiate via protocol ping
  return { version: false, exact: true };
}

export function formatEnvFile(config: BotConfig): string {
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
