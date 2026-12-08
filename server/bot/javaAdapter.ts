import { createRequire } from 'node:module';
import type {
  BotAdapterCallbacks,
  BotAdapterHandle,
  BotConfig,
  ProbeResult,
} from './types.ts';
import { resolveJavaVersionMatch } from './config.ts';

const require = createRequire(import.meta.url);
const mineflayer = require('mineflayer');

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function startJavaBot(
  config: BotConfig,
  port: number,
  probe: ProbeResult | null,
  callbacks: BotAdapterCallbacks
): Promise<BotAdapterHandle> {
  const versionMatch = resolveJavaVersionMatch(
    config.version,
    probe?.protocol ?? null,
    probe?.version ?? null
  );

  const requestedVersionLabel = versionMatch.version === false ? 'auto' : versionMatch.version;
  callbacks.onLog(
    'info',
    'java',
    `Connecting to ${config.host}:${port} as ${config.username} (auth=${config.auth}, version=${requestedVersionLabel})`
  );
  callbacks.onStateChange('connecting');

  let disconnectedByUs = false;
  let afkTimer: NodeJS.Timeout | null = null;
  let chatTimer: NodeJS.Timeout | null = null;
  let telemetryTimer: NodeJS.Timeout | null = null;
  let stepDirection = 1;
  let afkPulses = 0;

  const botOptions: Record<string, unknown> = {
    host: config.host,
    port,
    username: config.username,
    auth: config.auth,
    version: versionMatch.version,
    checkTimeoutInterval: 60000,
    hideErrors: false,
    respawn: config.autoRespawn,
  };

  if (config.auth === 'microsoft') {
    botOptions.profilesFolder = config.profilesFolder;
    botOptions.onMsaCode = (data: {
      user_code: string;
      verification_uri: string;
      expires_in: number;
      message: string;
    }) => {
      callbacks.onStateChange('authenticating');
      const expiresAt = new Date(Date.now() + (data.expires_in || 900) * 1000).toISOString();
      callbacks.onMsaCode({
        userCode: data.user_code,
        verificationUri: data.verification_uri,
        expiresAt,
        message: data.message,
      });
      callbacks.onLog(
        'warn',
        'auth',
        `Microsoft Login Required: open ${data.verification_uri} and enter code ${data.user_code}`
      );
    };
  }

  const bot = mineflayer.createBot(botOptions);

  const clearLoops = () => {
    if (afkTimer) {
      clearInterval(afkTimer);
      afkTimer = null;
    }
    if (chatTimer) {
      clearInterval(chatTimer);
      chatTimer = null;
    }
    if (telemetryTimer) {
      clearInterval(telemetryTimer);
      telemetryTimer = null;
    }
  };

  const performAfkAction = async (): Promise<string> => {
    if (!bot.entity) return 'skipped (not spawned)';
    const actionsPerformed: string[] = [];

    try {
      if (config.afkLook) {
        const yaw = (Math.random() - 0.5) * Math.PI * 2;
        const pitch = (Math.random() - 0.5) * 0.6;
        await bot.look(yaw, pitch, false);
        actionsPerformed.push('look');
      }

      if (config.afkSwing) {
        bot.swingArm('right');
        actionsPerformed.push('swing');
      }

      if (config.afkJump) {
        bot.setControlState('jump', true);
        await sleep(180);
        bot.setControlState('jump', false);
        actionsPerformed.push('jump');
      }

      if (config.afkMove) {
        const control = stepDirection > 0 ? 'forward' : 'back';
        stepDirection *= -1;
        bot.setControlState(control, true);
        await sleep(320);
        bot.setControlState(control, false);
        actionsPerformed.push(control);
      }

      if (config.afkSneak) {
        bot.setControlState('sneak', true);
        await sleep(250);
        bot.setControlState('sneak', false);
        actionsPerformed.push('sneak');
      }
    } catch (error) {
      callbacks.onLog(
        'warn',
        'afk',
        `Anti-AFK tick skipped: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    const summary = actionsPerformed.length > 0 ? actionsPerformed.join(', ') : 'heartbeat';
    afkPulses += 1;
    callbacks.onTelemetry({
      afkPulsesSent: afkPulses,
      lastAfkAction: summary,
      lastAfkAt: new Date().toISOString(),
    });
    return summary;
  };

  bot.once('login', () => {
    callbacks.onMsaCode(null);
    callbacks.onLog('info', 'java', `Logged in as ${bot.username} (protocol ${bot.version})`);
    callbacks.onTelemetry({
      resolvedVersion: String(bot.version),
      resolvedEdition: 'java',
      resolvedPort: port,
    });
  });

  bot.once('spawn', () => {
    callbacks.onStateChange('online');
    callbacks.onLog('info', 'java', `Spawned in world on Java ${bot.version}`);

    const pos = bot.entity?.position;
    callbacks.onTelemetry({
      connectedAt: new Date().toISOString(),
      position: pos ? { x: Number(pos.x.toFixed(1)), y: Number(pos.y.toFixed(1)), z: Number(pos.z.toFixed(1)) } : null,
      health: typeof bot.health === 'number' ? Math.round(bot.health) : null,
      food: typeof bot.food === 'number' ? Math.round(bot.food) : null,
    });

    if (config.afkEnabled) {
      afkTimer = setInterval(() => {
        void performAfkAction();
      }, config.afkIntervalMs);
    }

    if (config.afkChatEnabled && config.afkChatMessage) {
      chatTimer = setInterval(() => {
        try {
          bot.chat(config.afkChatMessage);
          callbacks.onLog('info', 'afk-chat', `Sent scheduled chat: "${config.afkChatMessage}"`);
        } catch (err) {
          callbacks.onLog('warn', 'afk-chat', `Failed to send chat: ${String(err)}`);
        }
      }, config.afkChatIntervalMs);
    }

    telemetryTimer = setInterval(() => {
      const currentPos = bot.entity?.position;
      const onlineCount = bot.players ? Object.keys(bot.players).length : null;
      callbacks.onTelemetry({
        position: currentPos
          ? {
              x: Number(currentPos.x.toFixed(1)),
              y: Number(currentPos.y.toFixed(1)),
              z: Number(currentPos.z.toFixed(1)),
            }
          : null,
        health: typeof bot.health === 'number' ? Math.round(bot.health) : null,
        food: typeof bot.food === 'number' ? Math.round(bot.food) : null,
        playersOnline: onlineCount,
      });
    }, 5000);
  });

  bot.on('death', () => {
    callbacks.onLog('warn', 'java', 'Bot died in-game; waiting for respawn');
    if (config.autoRespawn) {
      setTimeout(() => {
        try {
          bot.respawn();
        } catch {
          // ignore if already respawning
        }
      }, 1000);
    }
  });

  bot.on('messagestr', (message: string) => {
    const clean = message.trim();
    if (!clean) return;
    callbacks.onChat('server', clean);
  });

  bot.on('kicked', (reason: string) => {
    callbacks.onLog('warn', 'java', `Kicked by server: ${reason}`);
  });

  bot.on('error', (err: Error) => {
    callbacks.onLog('error', 'java', `Java client error: ${err.message}`);
  });

  bot.on('end', (reason: string) => {
    clearLoops();
    if (!disconnectedByUs) {
      callbacks.onDisconnect(reason || 'Connection ended');
    }
  });

  return {
    edition: 'java',
    resolvedVersion: String(bot.version || requestedVersionLabel),
    sendChat: async (message: string) => {
      if (!message.trim()) return;
      bot.chat(message);
      callbacks.onChat(bot.username || config.username, message);
    },
    triggerAfkPulse: async () => performAfkAction(),
    disconnect: async (reason = 'Stopped by user') => {
      disconnectedByUs = true;
      clearLoops();
      try {
        bot.quit(reason);
      } catch {
        try {
          bot.end(reason);
        } catch {
          // ignore
        }
      }
    },
  };
}
