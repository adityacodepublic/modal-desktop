# Modal Desktop

Desktop AI assistant and agent-session workspace combining a **React 19 + Vite** voice/generative-UI client, an **Electrobun** desktop shell, a local **Bun / Hono** session runner, and a **Cloudflare Workers + Durable Objects** relay for routing worker sessions.

I built this to run voice-driven workflows and local coding/browser agent sessions from a single desktop app instead of juggling separate terminals and web tabs.

## Architecture

| App | Tech | Role |
| --- | --- | --- |
| `apps/desktop-shell` | **Electrobun**, TypeScript, Bun | Native desktop wrapper, lifecycle orchestration, and installer builds |
| `apps/modal-client` | **React 19**, **Vite**, **Tailwind CSS**, **`@google/genai`**, **`@json-render/*`**, **MCP SDK** | Live voice/video AI interface with generative UI components |
| `apps/session-service` | **Bun**, **`@opencode-ai/sdk`**, **Puppeteer**, **Tesseract.js**, **docx / exceljs** | Local session orchestration, browser automation, OCR, and document tooling (port `3458`) |
| `apps/session-relay` | **Cloudflare Workers**, **Durable Objects**, **Wrangler** | Edge relay (`NetworkHub` SQLite-backed Durable Object) routing worker requests (port `8787`) |
| `apps/watch-users` | **Cloudflare Workers**, **Hono**, **Cloudflare KV**, **Wrangler** | Lightweight session usage tracking worker (copy `wrangler.example.jsonc` → `wrangler.jsonc`) |

## Quick start

```powershell
# Install workspace dependencies (Bun 1.2+)
bun install

# Start services / dev apps
bun run dev:session-service   # local runner on http://127.0.0.1:3458
bun run dev:session-relay     # Cloudflare Worker relay on http://127.0.0.1:8787
bun run dev:desktop           # modal-client + Electrobun desktop shell
```

### Build & deploy

```powershell
bun run build:modal-client
bun run build:desktop
bun run build:installer       # outputs to apps/desktop-shell/artifacts/ (gitignored)
bun run session-relay:deploy
```

## Configuration

Copy the relevant `.env.example` files into `.env` (gitignored) before running:
- root `.env.example`
- `apps/desktop-shell/.env.example` (`WATCH_USERS_API_TOKEN`, `RELAY_BASE_URL`)
- `apps/modal-client/.env.example`
- `apps/session-service/.env.example`
