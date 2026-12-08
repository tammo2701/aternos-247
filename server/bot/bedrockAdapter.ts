import { createRequire } from 'node:module';
import type {
  BotAdapterCallbacks,
  BotAdapterHandle,
  BotConfig,
  ProbeResult,
} from './types.ts';
import { resolveBedrockVersionMatch, resolveRaknetBackend } from './config.ts';

const require = createRequire(import.meta.url);
const bedrockProtocol = require('bedrock-protocol');
const mcData = require('minecraft-data');

function extractBedrockChatText(packet: Record<string, unknown>): { sender: string; text: string } | null {
  const rawMessage = typeof packet.message === 'string' ? packet.message.trim() : '';
  if (!rawMessage) return null;
  const sender = typeof packet.source_name === 'string' && packet.source_name.trim()
    ? packet.source_name.trim()
    : 'server';
  return { sender, text: rawMessage.replace(/§[0-9a-fk-or]/gi, '') };
}

function buildBedrockTextPacket(version: string, username: string, message: string): Record<string, unknown> {
  const data = mcData(`bedrock_${version}`);
  const textFields: Array<{ name?: string }> = data?.protocol?.types?.packet_text?.[1] ?? [];
  const hasCategory = textFields.some((field) => field.name === 'category');
  const hasFilteredFlag = textFields.some((field) => field.name === 'has_filtered_message');

  const packet: Record<string, unknown> = {
    type: 'chat',
    needs_translation: false,
    source_name: username,
    message,
    xuid: '',
    platform_chat_id: '',
  };

  if (hasCategory) {
    packet.category = 'authored';
  }
  if (hasFilteredFlag) {
    packet.has_filtered_message = false;
  } else {
    packet.filtered_message = '';
  }

  return packet;
}

function buildPlayerAuthInputPacket(
  version: string,
  state: {
    position: { x: number; y: number; z: number };
    yaw: number;
    pitch: number;
    tick: bigint;
    jump: boolean;
    sneak: boolean;
    moveForward: number;
  }
): Record<string, unknown> {
  const data = mcData(`bedrock_${version}`);
  const fields: Array<{ name?: string }> = data?.protocol?.types?.packet_player_auth_input?.[1] ?? [];
  const fieldNames = new Set(fields.map((f) => f.name).filter(Boolean));

  const packet: Record<string, unknown> = {
    pitch: state.pitch,
    yaw: state.yaw,
    position: state.position,
    move_vector: { x: 0, z: state.moveForward },
    head_yaw: state.yaw,
    input_data: {
      up: state.moveForward > 0,
      down: state.moveForward < 0,
      jumping: state.jump,
      jump_down: state.jump,
      start_jumping: state.jump,
      sneaking: state.sneak,
      sneak_down: state.sneak,
    },
    input_mode: 'mouse',
    play_mode: 'normal',
    interaction_model: 'touch',
    tick: state.tick,
    delta: { x: 0, y: 0, z: 0 },
    analogue_move_vector: { x: 0, z: state.moveForward },
  };

  if (fieldNames.has('gaze_direction')) {
    packet.gaze_direction = { x: 0, y: 0, z: 0 };
  }
  if (fieldNames.has('interact_rotation')) {
    packet.interact_rotation = { x: state.pitch, z: state.yaw };
  }
  if (fieldNames.has('camera_orientation')) {
    packet.camera_orientation = { x: 0, y: 0, z: 0 };
  }
  if (fieldNames.has('raw_move_vector')) {
    packet.raw_move_vector = { x: 0, z: state.moveForward };
  }
  if (fieldNames.has('vehicle_rotation')) {
    packet.vehicle_rotation = { x: 0, z: 0 };
  }
  if (fieldNames.has('predicted_vehicle')) {
    packet.predicted_vehicle = 0n;
  }

  return packet;
}

export async function startBedrockBot(
  config: BotConfig,
  port: number,
  probe: ProbeResult | null,
  callbacks: BotAdapterCallbacks
): Promise<BotAdapterHandle> {
  const versionMatch = resolveBedrockVersionMatch(
    config.version,
    probe?.protocol ?? null,
    probe?.version ?? null
  );
  const resolvedVersion = versionMatch.version;
  const raknetBackend = resolveRaknetBackend(config.bedrockRaknetBackend);

  if (!versionMatch.exact) {
    callbacks.onLog(
      'warn',
      'bedrock',
      `Exact Bedrock version "${probe?.version || config.version}" not found in local registry; using closest compatible release ${resolvedVersion}`
    );
  }

  callbacks.onLog(
    'info',
    'bedrock',
    `Connecting to ${config.host}:${port} as ${config.username} (auth=${config.auth}, version=${resolvedVersion}, transport=${raknetBackend})`
  );
  callbacks.onStateChange('connecting');

  let disconnectedByUs = false;
  let afkTimer: NodeJS.Timeout | null = null;
  let chatTimer: NodeJS.Timeout | null = null;
  let runtimeEntityId: bigint = 0n;
  let position = { x: 0, y: 64, z: 0 };
  let yaw = 0;
  let pitch = 0;
  let tick = 1n;
  let movementAuthority = 'server';
  let afkPulses = 0;
  let stepToggle = 1;

  const clientOptions: Record<string, unknown> = {
    host: config.host,
    port,
    username: config.username,
    version: resolvedVersion,
    offline: config.auth === 'offline',
    raknetBackend,
    useRaknetWorkers: false,
    // Skip internal ping when using jsp-raknet so bedrock-protocol does not force raknet-native
    skipPing: raknetBackend === 'jsp-raknet',
    followPort: raknetBackend !== 'jsp-raknet',
    connectTimeout: 12000,
    conLog: (msg: string) => {
      if (msg && msg.trim()) callbacks.onLog('info', 'bedrock', msg.trim());
    },
  };

  if (config.auth === 'microsoft') {
    clientOptions.profilesFolder = config.profilesFolder;
    clientOptions.onMsaCode = (data: {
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
        `Xbox Live / Microsoft Login Required: open ${data.verification_uri} and enter code ${data.user_code}`
      );
    };
  }

  const client = bedrockProtocol.createClient(clientOptions);

  const clearLoops = () => {
    if (afkTimer) {
      clearInterval(afkTimer);
      afkTimer = null;
    }
    if (chatTimer) {
      clearInterval(chatTimer);
      chatTimer = null;
    }
  };

  const sendText = (message: string) => {
    const packet = buildBedrockTextPacket(resolvedVersion, config.username, message);
    client.queue('text', packet);
  };

  const performAfkAction = async (): Promise<string> => {
    const actions: string[] = [];
    try {
      if (config.afkLook) {
        yaw = (yaw + 35) % 360;
        pitch = pitch > 10 ? -8 : 8;
        actions.push('look');
      }

      if (config.afkSwing && runtimeEntityId > 0n) {
        client.queue('animate', {
          action_id: 'swing_arm',
          runtime_entity_id: runtimeEntityId,
        });
        actions.push('swing');
      }

      const moveForward = config.afkMove ? stepToggle * 0.25 : 0;
      if (config.afkMove) {
        stepToggle *= -1;
        actions.push(moveForward > 0 ? 'forward' : 'back');
      }

      if (config.afkJump) actions.push('jump');
      if (config.afkSneak) actions.push('sneak');

      tick += 1n;

      if (movementAuthority === 'client' && runtimeEntityId > 0n) {
        client.queue('move_player', {
          runtime_id: Number(runtimeEntityId),
          position,
          pitch,
          yaw,
          head_yaw: yaw,
          mode: 'normal',
          on_ground: !config.afkJump,
          ridden_runtime_id: 0,
          tick,
        });
      } else {
        const authInput = buildPlayerAuthInputPacket(resolvedVersion, {
          position,
          yaw,
          pitch,
          tick,
          jump: config.afkJump,
          sneak: config.afkSneak,
          moveForward,
        });
        client.queue('player_auth_input', authInput);
      }
    } catch (error) {
      callbacks.onLog(
        'warn',
        'bedrock-afk',
        `Bedrock anti-AFK packet skipped: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    const summary = actions.length > 0 ? actions.join(', ') : 'heartbeat';
    afkPulses += 1;
    callbacks.onTelemetry({
      afkPulsesSent: afkPulses,
      lastAfkAction: summary,
      lastAfkAt: new Date().toISOString(),
    });
    return summary;
  };

  client.on('start_game', (packet: Record<string, unknown>) => {
    if (packet.runtime_entity_id !== undefined) {
      runtimeEntityId = BigInt(packet.runtime_entity_id as string | number | bigint);
    }
    if (packet.player_position && typeof packet.player_position === 'object') {
      const p = packet.player_position as { x: number; y: number; z: number };
      position = { x: p.x ?? 0, y: p.y ?? 64, z: p.z ?? 0 };
    }
    if (typeof packet.movement_authority === 'string') {
      movementAuthority = packet.movement_authority;
    }
    callbacks.onTelemetry({
      resolvedEdition: 'bedrock',
      resolvedVersion,
      resolvedPort: port,
      position: {
        x: Number(position.x.toFixed(1)),
        y: Number(position.y.toFixed(1)),
        z: Number(position.z.toFixed(1)),
      },
    });
  });

  client.on('move_player', (packet: Record<string, unknown>) => {
    if (packet.position && typeof packet.position === 'object') {
      const p = packet.position as { x: number; y: number; z: number };
      position = { x: p.x ?? position.x, y: p.y ?? position.y, z: p.z ?? position.z };
      callbacks.onTelemetry({
        position: {
          x: Number(position.x.toFixed(1)),
          y: Number(position.y.toFixed(1)),
          z: Number(position.z.toFixed(1)),
        },
      });
    }
  });

  client.once('spawn', () => {
    callbacks.onMsaCode(null);
    callbacks.onStateChange('online');
    callbacks.onTelemetry({ connectedAt: new Date().toISOString() });
    callbacks.onLog('info', 'bedrock', `Spawned in world on Bedrock ${resolvedVersion}`);

    if (config.afkEnabled) {
      afkTimer = setInterval(() => {
        void performAfkAction();
      }, config.afkIntervalMs);
    }

    if (config.afkChatEnabled && config.afkChatMessage) {
      chatTimer = setInterval(() => {
        try {
          sendText(config.afkChatMessage);
          callbacks.onLog('info', 'afk-chat', `Sent scheduled chat: "${config.afkChatMessage}"`);
        } catch (err) {
          callbacks.onLog('warn', 'afk-chat', `Failed to send chat: ${String(err)}`);
        }
      }, config.afkChatIntervalMs);
    }
  });

  client.on('respawn', (packet: Record<string, unknown>) => {
    if (config.autoRespawn && packet.state === 1 && runtimeEntityId > 0n) {
      try {
        client.queue('respawn', {
          position: packet.position ?? position,
          state: 2,
          runtime_entity_id: runtimeEntityId,
        });
        callbacks.onLog('info', 'bedrock', 'Auto-respawned on Bedrock server');
      } catch {
        // ignore if unsupported
      }
    }
  });

  client.on('text', (packet: Record<string, unknown>) => {
    const chat = extractBedrockChatText(packet);
    if (chat) {
      callbacks.onChat(chat.sender, chat.text);
    }
  });

  client.on('disconnect', (packet: Record<string, unknown>) => {
    const reason = typeof packet.message === 'string' && packet.message
      ? packet.message
      : 'Disconnected by server';
    callbacks.onLog('warn', 'bedrock', `Server disconnect packet: ${reason}`);
  });

  client.on('error', (err: Error) => {
    const isReplitEnv = Boolean(process.env.REPL_ID || process.env.REPLIT_ENVIRONMENT);
    if (isReplitEnv && /timed out|ETIMEDOUT/i.test(err.message)) {
      callbacks.onLog(
        'error',
        'bedrock',
        `${err.message}. Note: free Replit containers often block outbound UDP required by Bedrock Edition (Java TCP works on Replit).`
      );
    } else {
      callbacks.onLog('error', 'bedrock', `Bedrock client error: ${err.message}`);
    }
  });

  client.on('close', (reason: string) => {
    clearLoops();
    if (!disconnectedByUs) {
      callbacks.onDisconnect(reason || 'Bedrock connection closed');
    }
  });

  return {
    edition: 'bedrock',
    resolvedVersion,
    sendChat: async (message: string) => {
      if (!message.trim()) return;
      sendText(message);
      callbacks.onChat(config.username, message);
    },
    triggerAfkPulse: async () => performAfkAction(),
    disconnect: async () => {
      disconnectedByUs = true;
      clearLoops();
      try {
        client.disconnect();
      } catch {
        try {
          client.close();
        } catch {
          // ignore
        }
      }
    },
  };
}
