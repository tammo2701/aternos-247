import { createRequire } from 'node:module';
import { getDefaultPortForEdition, resolveRaknetBackend } from './config.ts';
import type { EditionOption, ProbeResult, RaknetBackendOption, ResolvedEdition } from './types.ts';

const require = createRequire(import.meta.url);
const mcProtocol = require('minecraft-protocol');
const jspRaknet = require('jsp-raknet');

function extractJavaMotd(description: unknown): string {
  if (typeof description === 'string') {
    return description.replace(/§[0-9a-fk-or]/gi, '').trim();
  }
  if (description && typeof description === 'object') {
    const obj = description as { text?: string; extra?: Array<{ text?: string } | string> };
    const base = typeof obj.text === 'string' ? obj.text : '';
    const extra = Array.isArray(obj.extra)
      ? obj.extra
          .map((part) => (typeof part === 'string' ? part : part?.text ?? ''))
          .join('')
      : '';
    return `${base}${extra}`.replace(/§[0-9a-fk-or]/gi, '').trim();
  }
  return '';
}

function parseBedrockAdvertisement(raw: string): {
  motd: string;
  protocol: number | null;
  version: string;
  playersOnline: number | null;
  playersMax: number | null;
  portV4: number | null;
} {
  const parts = raw.split(';');
  const motd = (parts[1] ?? '').replace(/§[0-9a-fk-or]/gi, '').trim();
  const protocol = parts[2] ? Number.parseInt(parts[2], 10) : null;
  const version = (parts[3] ?? '').trim();
  const playersOnline = parts[4] ? Number.parseInt(parts[4], 10) : null;
  const playersMax = parts[5] ? Number.parseInt(parts[5], 10) : null;
  const portV4 = parts[10] ? Number.parseInt(parts[10], 10) : null;
  return {
    motd,
    protocol: Number.isFinite(protocol) ? protocol : null,
    version,
    playersOnline: Number.isFinite(playersOnline) ? playersOnline : null,
    playersMax: Number.isFinite(playersMax) ? playersMax : null,
    portV4: Number.isFinite(portV4) ? portV4 : null,
  };
}

export async function probeJavaServer(
  host: string,
  port = 25565,
  timeoutMs = 5000
): Promise<ProbeResult> {
  const started = Date.now();
  try {
    const response = await mcProtocol.ping({
      host,
      port,
      closeTimeout: timeoutMs,
      noPongTimeout: Math.min(timeoutMs, 3000),
    });
    const latencyMs = typeof response.latency === 'number' ? response.latency : Date.now() - started;
    return {
      reachable: true,
      edition: 'java',
      host,
      port,
      motd: extractJavaMotd(response.description) || 'Minecraft Java Server',
      version: response.version?.name ?? 'unknown',
      protocol: typeof response.version?.protocol === 'number' ? response.version.protocol : null,
      playersOnline: typeof response.players?.online === 'number' ? response.players.online : null,
      playersMax: typeof response.players?.max === 'number' ? response.players.max : null,
      latencyMs,
    };
  } catch (error) {
    return {
      reachable: false,
      edition: 'java',
      host,
      port,
      motd: '',
      version: '',
      protocol: null,
      playersOnline: null,
      playersMax: null,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function probeBedrockServer(
  host: string,
  port = 19132,
  timeoutMs = 4500,
  raknetPreference: RaknetBackendOption = 'auto'
): Promise<ProbeResult> {
  const started = Date.now();
  const backend = resolveRaknetBackend(raknetPreference);

  if (backend === 'raknet-native') {
    try {
      const bedrockProtocol = require('bedrock-protocol');
      const ad = await bedrockProtocol.ping({ host, port, timeout: timeoutMs });
      return {
        reachable: true,
        edition: 'bedrock',
        host,
        port: ad.portV4 || port,
        motd: String(ad.motd ?? 'Minecraft Bedrock Server').replace(/§[0-9a-fk-or]/gi, '').trim(),
        version: String(ad.version ?? 'unknown'),
        protocol: ad.protocol ? Number.parseInt(String(ad.protocol), 10) : null,
        playersOnline: typeof ad.playersOnline === 'number' ? ad.playersOnline : null,
        playersMax: typeof ad.playersMax === 'number' ? ad.playersMax : null,
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      return {
        reachable: false,
        edition: 'bedrock',
        host,
        port,
        motd: '',
        version: '',
        protocol: null,
        playersOnline: null,
        playersMax: null,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  // Pure-JS RakNet probe via jsp-raknet (works without native C++ addons)
  return new Promise<ProbeResult>((resolve) => {
    let settled = false;
    let client: {
      ping: (cb: (raw: string | Buffer) => void) => void;
      close: () => void;
      on?: (ev: string, fn: (err: Error) => void) => void;
    } | null = null;

    const finish = (result: ProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        client?.close();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        reachable: false,
        edition: 'bedrock',
        host,
        port,
        motd: '',
        version: '',
        protocol: null,
        playersOnline: null,
        playersMax: null,
        latencyMs: Date.now() - started,
        error: 'Bedrock RakNet ping timed out (UDP may be blocked or server is offline)',
      });
    }, timeoutMs);

    try {
      client = new jspRaknet.Client(host, port);
      if (typeof client?.on === 'function') {
        client.on('error', (err: Error) => {
          finish({
            reachable: false,
            edition: 'bedrock',
            host,
            port,
            motd: '',
            version: '',
            protocol: null,
            playersOnline: null,
            playersMax: null,
            latencyMs: Date.now() - started,
            error: err.message,
          });
        });
      }
      client!.ping((raw: string | Buffer) => {
        const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
        const parsed = parseBedrockAdvertisement(text);
        finish({
          reachable: true,
          edition: 'bedrock',
          host,
          port: parsed.portV4 || port,
          motd: parsed.motd || 'Minecraft Bedrock Server',
          version: parsed.version || 'unknown',
          protocol: parsed.protocol,
          playersOnline: parsed.playersOnline,
          playersMax: parsed.playersMax,
          latencyMs: Date.now() - started,
        });
      });
    } catch (error) {
      finish({
        reachable: false,
        edition: 'bedrock',
        host,
        port,
        motd: '',
        version: '',
        protocol: null,
        playersOnline: null,
        playersMax: null,
        latencyMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
}

export async function probeServerAuto(
  host: string,
  port: number | null,
  preferredEdition: EditionOption,
  raknetPreference: RaknetBackendOption = 'auto'
): Promise<{ edition: ResolvedEdition; port: number; probe: ProbeResult }> {
  if (preferredEdition === 'java') {
    const resolvedPort = port ?? getDefaultPortForEdition('java');
    const probe = await probeJavaServer(host, resolvedPort);
    return { edition: 'java', port: resolvedPort, probe };
  }

  if (preferredEdition === 'bedrock') {
    const resolvedPort = port ?? getDefaultPortForEdition('bedrock');
    const probe = await probeBedrockServer(host, resolvedPort, 4500, raknetPreference);
    return { edition: 'bedrock', port: resolvedPort, probe };
  }

  // Edition is "auto": infer or probe both Java (TCP) and Bedrock (UDP)
  const javaPort = port ?? 25565;
  const bedrockPort = port ?? 19132;

  if (port === 19132) {
    const bedrockProbe = await probeBedrockServer(host, bedrockPort, 4500, raknetPreference);
    if (bedrockProbe.reachable) {
      return { edition: 'bedrock', port: bedrockProbe.port, probe: bedrockProbe };
    }
  }

  const [javaProbe, bedrockProbe] = await Promise.all([
    probeJavaServer(host, javaPort, 4500),
    probeBedrockServer(host, bedrockPort, 4500, raknetPreference),
  ]);

  if (javaProbe.reachable) {
    return { edition: 'java', port: javaPort, probe: javaProbe };
  }
  if (bedrockProbe.reachable) {
    return { edition: 'bedrock', port: bedrockProbe.port, probe: bedrockProbe };
  }

  // Default fallback when both probes failed (e.g. Aternos still booting)
  if (port !== null && port !== 25565 && port > 20000) {
    // Aternos Bedrock servers commonly assign random ports above 20000
    return { edition: 'bedrock', port, probe: bedrockProbe };
  }
  return { edition: 'java', port: javaPort, probe: javaProbe };
}
