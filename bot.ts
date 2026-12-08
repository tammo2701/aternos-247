import http from 'node:http';
import { loadConfigFromEnv } from './server/bot/config.ts';
import { BotManager } from './server/bot/botManager.ts';

const config = loadConfigFromEnv();

if (!config.host) {
  console.error('[bot] Missing MC_HOST in .env or environment variables. Copy .env.example to .env and set MC_HOST.');
  process.exit(1);
}

const botManager = new BotManager(config);

// Minimal HTTP keep-alive server for Replit + UptimeRobot in headless mode
const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    const snapshot = botManager.getSnapshot();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        state: snapshot.state,
        edition: snapshot.metrics.resolvedEdition ?? snapshot.config.edition,
        version: snapshot.metrics.resolvedVersion ?? snapshot.config.version,
        uptimeSeconds: snapshot.metrics.uptimeSeconds,
      })
    );
    return;
  }
  res.writeHead(404);
  res.end('Not Found');
});

const port = Number(process.env.PORT) || config.portHttp || 3000;
server.listen(port, '0.0.0.0', () => {
  console.log(`[bot] Headless keep-alive server listening on port ${port}`);
  void botManager.start();
});

const shutdown = async () => {
  await botManager.stop();
  server.close(() => process.exit(0));
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
