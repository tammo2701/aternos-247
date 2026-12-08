# Aternos 24/7 Keep-Alive Bot

A lightweight Node.js keep-alive bot and web console designed to keep an Aternos Minecraft server occupied 24/7. It supports both **Java Edition** and **Bedrock Edition** across all releases from `1.21` onward, reads configuration from `.env` or Replit Secrets, and includes an HTTP `/health` endpoint for Replit and UptimeRobot.

## How it works with Aternos

Aternos automatically stops an empty server after a few minutes. Keeping a bot logged in with periodic movement, look, jump, and arm-swing inputs prevents the idle shutdown timer from triggering.

Two practical limitations to keep in mind:
1. **Manual start when offline:** Aternos requires a server to be started from the Aternos web panel when it is completely stopped. Once online, this bot connects and keeps it running, and automatically reconnects after transient kicks or restarts.
2. **Bedrock UDP on free Replit containers:** Java Edition uses TCP and runs reliably on standard Replit containers. Bedrock Edition uses UDP (RakNet); free Replit sandboxes may block outbound UDP traffic. If Bedrock connections time out on Replit, run the bot on a Replit Reserved VM, a standard Linux VPS, or locally.

## Supported Editions and Versions

All version metadata is resolved through `minecraft-data`:

- **Java Edition (`mineflayer`)**: `1.21` through `1.21.11`, plus `26.1`–`26.3`, or `MC_VERSION=auto` to negotiate the server protocol automatically via ping.
- **Bedrock Edition (`bedrock-protocol`)**: `1.21.0` through `1.21.130`, plus `1.26.0`–`1.26.60`, or `MC_VERSION=auto` to detect the protocol from RakNet server advertisement. Uses pure-JS `jsp-raknet` automatically when `raknet-native` C++ bindings are not built.

## Quick Start (Local)

1. Install dependencies (requires Node.js 22+):

```bash
npm install
```

2. Create your `.env` file from the example template:

```bash
cp .env.example .env
```

3. Edit `.env` with your Aternos server details:

```env
MC_EDITION=auto
MC_HOST=yourserver.aternos.me
MC_PORT=
MC_VERSION=auto
MC_USERNAME=AternosKeeper
MC_AUTH=offline
AUTO_START_BOT=true
```

4. Build the web console and start the bot server:

```bash
npm run build
npm start
```

Open `http://localhost:3000` to view the live console, test server pings, or adjust anti-AFK options.

If you prefer headless CLI mode without the web dashboard:

```bash
npm run bot
```

## Deploying on Replit

1. Push this repository to GitHub and import it into Replit (Node.js 22).
2. Open **Secrets** in Replit and add your environment variables from `.env.example` (at minimum `MC_HOST`, `MC_EDITION`, `MC_VERSION=auto`, `MC_USERNAME`, `MC_AUTH`, and `AUTO_START_BOT=true`).
3. Click **Run** (`.replit` runs `npm start`, or `npm run build && npm start` in deployment).
4. Copy your Replit web URL + `/health` (for example `https://your-repl.replit.app/health`) and add an HTTP monitor in UptimeRobot or cron-job.org every 5 minutes so Replit stays awake, or use a Replit Reserved VM.

## Authentication Modes

- **`MC_AUTH=offline`**: Works immediately without a Microsoft account if **Cracked** is enabled in your Aternos server options (or offline mode on Bedrock). Set `MC_USERNAME` to any valid Minecraft name.
- **`MC_AUTH=microsoft`**: Required when Cracked mode is disabled (online-mode servers). On first connection, the bot logs a Microsoft device code and verification URL (`https://www.microsoft.com/link`) in both the console output and the web UI banner. Cached tokens are stored in `MC_PROFILES_FOLDER` (`.mc-auth/` by default, ignored by Git).

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `MC_EDITION` | `auto` | `auto`, `java`, or `bedrock` |
| `MC_HOST` | *(required)* | Server hostname or IP (e.g. `example.aternos.me`) |
| `MC_PORT` | *(empty)* | Optional port. Defaults to `25565` (Java) or `19132` (Bedrock). Set explicitly for Aternos Bedrock ports. |
| `MC_VERSION` | `auto` | `auto` or an explicit `1.21.*` / `26.*` / `1.26.*` release |
| `MC_USERNAME` | `AternosKeeper` | In-game username in offline mode |
| `MC_AUTH` | `offline` | `offline` or `microsoft` |
| `MC_PROFILES_FOLDER` | `./.mc-auth` | Directory for cached Microsoft / Xbox Live tokens |
| `AFK_ENABLED` | `true` | Enable periodic anti-AFK actions |
| `AFK_INTERVAL_MS` | `25000` | Delay between anti-AFK pulses in milliseconds |
| `AFK_JUMP` | `true` | Jump during anti-AFK pulse |
| `AFK_LOOK` | `true` | Randomize yaw and pitch subtly |
| `AFK_SWING` | `true` | Swing arm during anti-AFK pulse |
| `AFK_MOVE` | `true` | Alternating short forward/back step |
| `AFK_SNEAK` | `false` | Toggle sneak briefly during pulse |
| `AFK_CHAT_ENABLED` | `false` | Send a periodic chat message |
| `AFK_CHAT_MESSAGE` | *(empty)* | Message text when `AFK_CHAT_ENABLED=true` |
| `AFK_CHAT_INTERVAL_MS` | `300000` | Interval between scheduled chat messages (ms) |
| `AUTO_RESPAWN` | `true` | Automatically respawn if killed |
| `RECONNECT_ENABLED` | `true` | Reconnect automatically after kicks or drops |
| `RECONNECT_DELAY_MS` | `15000` | Initial reconnect delay in milliseconds |
| `RECONNECT_MAX_DELAY_MS` | `120000` | Maximum exponential backoff delay in milliseconds |
| `BEDROCK_RAKNET_BACKEND` | `auto` | `auto`, `jsp-raknet`, or `raknet-native` |
| `AUTO_START_BOT` | `false` | Connect automatically when `server.ts` starts |
| `PORT` | `3000` | HTTP port for web dashboard and `/health` |

## Project Structure

```text
├── bot.ts                      # Headless CLI entrypoint with minimal /health server
├── server.ts                   # Express server, SSE stream, API routes, Vite/static hosting
├── server/bot/
│   ├── bedrockAdapter.ts       # Bedrock 1.21+ / 1.26+ client & anti-AFK packet handling
│   ├── botManager.ts           # Lifecycle, backoff reconnects, log buffer, telemetry
│   ├── config.ts               # .env loader and 1.21+ version resolver
│   ├── javaAdapter.ts          # Java 1.21+ / 26+ Mineflayer client & anti-AFK
│   ├── probe.ts                # Java TCP SLP & Bedrock pure-JS RakNet ping probe
│   └── types.ts                # Shared backend TypeScript definitions
├── src/                        # React web control console
├── .env.example                # Documented environment template
├── .replit                     # Replit run & deployment configuration
└── .gitignore                  # Excludes .env, node_modules, dist, and .mc-auth
```

## Scripts

- `npm run dev`: Start Express + Vite dev server on port `3000`
- `npm run build`: Build the frontend bundle into `dist/`
- `npm start`: Run production/Node 22 server (`node server.ts`)
- `npm run bot`: Run headless CLI bot (`node bot.ts`)
- `npm run lint`: Run TypeScript type checking (`tsc --noEmit`)

## Pushing to GitHub

`.gitignore` is already configured to exclude `.env`, `.mc-auth/`, `dist/`, and `node_modules/`. Verify before pushing:

```bash
git status
git add .
git commit -m "Initial commit: Aternos 24/7 Java & Bedrock bot"
git push -u origin main
```

## License

MIT
