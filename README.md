# Openmodal

**Talk through your work while your coding agent builds it, all inside one desktop window.** Openmodal brings a live **Gemini 4 Live** voice and multimodal assistant, an embedded **OpenChamber** coding workspace, and a shared **Markdown card board** together so you never have to juggle terminals, browser tabs, or copy-pasted prompts.

Talk naturally with your screen, camera, or attached files as context, and keep the mic active even while you code inside OpenChamber. Spin up and check on coding sessions by voice, render charts, structured UI, or board notes on the fly, and connect your other devices so one machine can run and monitor sessions across all of them.

## What you can do

Three horizontal panes live side by side (`Shift + Scroll` or trackpad swipe to move between them):

- **OpenChamber workspace**: full embedded coding environment connected to OpenCode v2, with live sessions, skills, and MCP tools.
- **Voice & multimodal chat**: real-time Gemini 4 Live conversation with screen/camera snapshots, file attachments, Altair/Vega charts, and generative UI cards. Your mic and snapshot tools keep working even while you are focused on OpenChamber.
- **Markdown card board**: persistent side board the assistant can update as you brainstorm, plan, or review tasks.

Built-in voice tools let you:
- **Start and follow coding sessions** directly inside OpenChamber (`startSession`, `listSessions`, `getSessionUpdates`).
- **Capture screen or camera snapshots** when you want the assistant to inspect what you are looking at.
- **Control multiple devices from one place**: connect your other devices by code and let one leader machine list, start, and monitor coding sessions across all of them.

## Architecture

```mermaid
flowchart LR
  subgraph Desktop["Openmodal Desktop (Electrobun)"]
    UI["modal-client (React 19)<br/>OpenChamber | Voice Chat | Board"]
    OC["OpenChamber + OpenCode v2<br/>:39200"]
    SS["session-service (Bun / Hono)<br/>:3458"]
  end

  G["Gemini 4 Live API"]
  R["session-relay<br/>(Cloudflare Durable Objects)"]
  F["Follower Devices<br/>(session-service nodes)"]
  W["watch-users<br/>(Cloudflare Worker + KV)"]

  UI <-->|audio / video / tools| G
  UI --> OC
  UI --> SS
  SS --> OC
  SS <-->|WebSocket: leader/follower| R
  R <--> F
  Desktop -->|session telemetry| W
```

| App | Tech | Role |
| --- | --- | --- |
| `apps/desktop-shell` | **Electrobun**, TypeScript, Bun | Native desktop shell, setup wizard, lifecycle management, and installer builds |
| `apps/modal-client` | **React 19**, **Vite**, **Tailwind CSS**, **`@google/genai`**, **`@json-render/*`**, **MCP SDK** | 3-pane UI, Gemini 4 Live voice/video client, generative UI, and OpenChamber embed |
| `apps/session-service` | **Bun**, **Hono**, **Puppeteer**, **Tesseract.js**, **docx / exceljs** | Local session bridge (port `3458`) reusing OpenChamber's OpenCode v2 API, leader/follower election & multi-device session control, screen capture, and document tools |
| `apps/session-relay` | **Cloudflare Workers**, **Durable Objects**, **Wrangler** | Edge WebSocket relay (`NetworkHub`) routing commands across leader/follower nodes (port `8787`) |
| `apps/watch-users` | **Cloudflare Workers**, **Hono**, **Cloudflare KV**, **Wrangler** | Lightweight session usage tracking worker (copy `wrangler.example.jsonc` → `wrangler.jsonc`) |

## Download & try

Grab the latest Windows x64 installer from the [**v0.1.0 release**](https://github.com/adityacodepublic/modal-desktop/releases/tag/v0.1.0):

1. Download and extract **`stable-win-x64-Openmodal-Setup.zip`**.
2. Run **`Openmodal-Setup.exe`** (keep **`Openmodal-Setup.tar.zst`** in the same folder).
3. Enter your Gemini API key and display name in the first-run setup wizard.

> [!NOTE]
> First-run setup installs/checks **Bun**, **OpenChamber**, and **OpenCode** automatically. Voice-started sessions live in `%USERPROFILE%\.modal-desktop\session-service\workspace`. Add that folder under **Projects** in OpenChamber to view them live.

## Run from source

```powershell
# Install workspace dependencies (Bun 1.2+)
bun install

# Start desktop app (reuses ~/.modal-desktop/config.json if already set up)
bun run build:modal-client
bun run dev:desktop-shell

# Optional: run individual services standalone
bun run dev:session-service   # http://127.0.0.1:3458
bun run dev:session-relay     # http://127.0.0.1:8787
```

### Build & deploy

```powershell
bun run build:modal-client
bun run build:desktop
bun run build:installer       # outputs to apps/desktop-shell/artifacts/ (gitignored)
bun run session-relay:deploy
```

### Configuration

Copy the `.env.example` files you need into `.env` (gitignored):
- `apps/desktop-shell/.env.example` (`WATCH_USERS_API_TOKEN`, `RELAY_BASE_URL`)
- `apps/modal-client/.env.example`
- `apps/session-service/.env.example`

Currently ships for **Windows x64** as an unsigned installer (Windows SmartScreen shows **More info → Run anyway**).
