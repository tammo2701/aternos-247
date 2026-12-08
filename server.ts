import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatEnvFile, loadConfigFromEnv } from './server/bot/config.ts';
import { BotManager } from './server/bot/botManager.ts';
import { probeBedrockServer, probeJavaServer, probeServerAuto } from './server/bot/probe.ts';
import type { BotConfig, EditionOption } from './server/bot/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = loadConfigFromEnv();
const botManager = new BotManager(config);

const app = express();
app.use(express.json({ limit: '256kb' }));

// Replit / UptimeRobot keep-alive health check
app.get('/health', (_req, res) => {
  const snapshot = botManager.getSnapshot();
  res.status(200).json({
    ok: true,
    state: snapshot.state,
    edition: snapshot.metrics.resolvedEdition ?? snapshot.config.edition,
    version: snapshot.metrics.resolvedVersion ?? snapshot.config.version,
    uptimeSeconds: snapshot.metrics.uptimeSeconds,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/status', (_req, res) => {
  res.json(botManager.getSnapshot());
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSnapshot = () => {
    res.write(`event: snapshot\ndata: ${JSON.stringify(botManager.getSnapshot())}\n\n`);
  };

  sendSnapshot();

  const onUpdate = () => sendSnapshot();
  botManager.on('update', onUpdate);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    botManager.off('update', onUpdate);
    res.end();
  });
});

app.post('/api/config', (req, res) => {
  const patch = sanitizeConfigPatch(req.body);
  const updated = botManager.updateConfig(patch);
  res.json({
    config: updated,
    envText: formatEnvFile(updated),
  });
});

app.post('/api/bot/start', async (req, res) => {
  try {
    const patch = req.body && typeof req.body === 'object' ? sanitizeConfigPatch(req.body) : undefined;
    await botManager.start(patch);
    res.json({ ok: true, snapshot: botManager.getSnapshot() });
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post('/api/bot/stop', async (_req, res) => {
  await botManager.stop();
  res.json({ ok: true, snapshot: botManager.getSnapshot() });
});

app.post('/api/bot/reconnect', async (_req, res) => {
  await botManager.reconnectNow();
  res.json({ ok: true, snapshot: botManager.getSnapshot() });
});

app.post('/api/bot/afk-pulse', async (_req, res) => {
  try {
    const action = await botManager.triggerAfkPulse();
    res.json({ ok: true, action });
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post('/api/bot/chat', async (req, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ ok: false, error: 'Message cannot be empty' });
    return;
  }
  try {
    await botManager.sendChat(message);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post('/api/probe', async (req, res) => {
  const host = typeof req.body?.host === 'string' ? req.body.host.trim() : '';
  const edition: EditionOption =
    req.body?.edition === 'java' || req.body?.edition === 'bedrock' ? req.body.edition : 'auto';
  const rawPort = req.body?.port;
  const parsedPort =
    typeof rawPort === 'number' && Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535
      ? rawPort
      : typeof rawPort === 'string' && rawPort.trim()
        ? Number.parseInt(rawPort.trim(), 10)
        : null;
  const port = parsedPort && Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : null;

  if (!host) {
    res.status(400).json({ ok: false, error: 'Host is required' });
    return;
  }

  try {
    if (edition === 'java') {
      const result = await probeJavaServer(host, port ?? 25565);
      res.json({ ok: true, result });
      return;
    }
    if (edition === 'bedrock') {
      const result = await probeBedrockServer(host, port ?? 19132, 4500, config.bedrockRaknetBackend);
      res.json({ ok: true, result });
      return;
    }
    const auto = await probeServerAuto(host, port, 'auto', config.bedrockRaknetBackend);
    res.json({ ok: true, result: auto.probe });
  } catch (error) {
    res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});

function sanitizeConfigPatch(body: unknown): Partial<BotConfig> {
  if (!body || typeof body !== 'object') return {};
  const input = body as Record<string, unknown>;
  const patch: Partial<BotConfig> = {};

  if (input.edition === 'auto' || input.edition === 'java' || input.edition === 'bedrock') {
    patch.edition = input.edition;
  }
  if (typeof input.host === 'string') {
    patch.host = input.host.trim();
  }
  if (input.port === null || input.port === '') {
    patch.port = null;
  } else if (typeof input.port === 'number' && Number.isFinite(input.port) && input.port >= 1 && input.port <= 65535) {
    patch.port = Math.floor(input.port);
  }
  if (typeof input.version === 'string' && input.version.trim()) {
    patch.version = input.version.trim();
  }
  if (typeof input.username === 'string' && input.username.trim()) {
    patch.username = input.username.trim();
  }
  if (input.auth === 'offline' || input.auth === 'microsoft') {
    patch.auth = input.auth;
  }
  if (typeof input.afkEnabled === 'boolean') patch.afkEnabled = input.afkEnabled;
  if (typeof input.afkIntervalMs === 'number' && input.afkIntervalMs >= 3000) {
    patch.afkIntervalMs = Math.floor(input.afkIntervalMs);
  }
  if (typeof input.afkJump === 'boolean') patch.afkJump = input.afkJump;
  if (typeof input.afkLook === 'boolean') patch.afkLook = input.afkLook;
  if (typeof input.afkSwing === 'boolean') patch.afkSwing = input.afkSwing;
  if (typeof input.afkMove === 'boolean') patch.afkMove = input.afkMove;
  if (typeof input.afkSneak === 'boolean') patch.afkSneak = input.afkSneak;
  if (typeof input.afkChatEnabled === 'boolean') patch.afkChatEnabled = input.afkChatEnabled;
  if (typeof input.afkChatMessage === 'string') patch.afkChatMessage = input.afkChatMessage.trim();
  if (typeof input.afkChatIntervalMs === 'number' && input.afkChatIntervalMs >= 15000) {
    patch.afkChatIntervalMs = Math.floor(input.afkChatIntervalMs);
  }
  if (typeof input.autoRespawn === 'boolean') patch.autoRespawn = input.autoRespawn;
  if (typeof input.reconnectEnabled === 'boolean') patch.reconnectEnabled = input.reconnectEnabled;
  if (typeof input.reconnectDelayMs === 'number' && input.reconnectDelayMs >= 2000) {
    patch.reconnectDelayMs = Math.floor(input.reconnectDelayMs);
  }
  if (typeof input.reconnectMaxDelayMs === 'number' && input.reconnectMaxDelayMs >= 5000) {
    patch.reconnectMaxDelayMs = Math.floor(input.reconnectMaxDelayMs);
  }
  if (
    input.bedrockRaknetBackend === 'auto' ||
    input.bedrockRaknetBackend === 'jsp-raknet' ||
    input.bedrockRaknetBackend === 'raknet-native'
  ) {
    patch.bedrockRaknetBackend = input.bedrockRaknetBackend;
  }

  return patch;
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpPort = Number(process.env.PORT) || config.portHttp || 3000;
  const server = app.listen(httpPort, '0.0.0.0', () => {
    console.log(`[server] Listening on http://0.0.0.0:${httpPort} (health: /health)`);
    if (config.autoStartBot && config.host) {
      console.log(`[server] AUTO_START_BOT=true -> connecting to ${config.host}`);
      void botManager.start();
    }
  });

  const shutdown = async () => {
    console.log('[server] Shutting down gracefully...');
    await botManager.stop();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void startServer();
