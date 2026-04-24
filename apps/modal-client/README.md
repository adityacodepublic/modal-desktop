# Multimodal Live API - Web console

This repository contains a financial assistant app with voice, video, and screen sharing capabilities over a websocket. It now also supports an embedded OpenChamber/OpenCode text pane, so the host shell can switch between:

- `voice` mode for the Gemini live workflow
- `text` mode for embedded OpenChamber/OpenCode chat

The current layout is:

- left: embedded OpenChamber text pane
- middle: current voice chat pane
- right: markdown board

![Screenshot 2025-01-07 232624](https://github.com/user-attachments/assets/0b18134d-61c7-46fc-99f4-e97d9b4af434)

## Development

Project consists of:

- an Event-emitting websocket-client to ease communication between the websocket and the front-end
- communication layer for processing audio in and out
- a boilerplate view for starting to build your apps and view logs

## OpenChamber Embed Setup

The host app expects a running OpenChamber web instance. Configure the host with:

```bash
VITE_GEMINI_API_KEY=your_gemini_api_key
VITE_OPENCHAMBER_URL=http://127.0.0.1:39200
```

In desktop builds, the Gemini Live API key is normally injected by `desktop-shell`
through `window.__MODAL_CONFIG__.GEMINI_API_KEY`, so a local `.env` key is mainly a
dev fallback.

### Recommended local ports

- OpenChamber: `http://127.0.0.1:39200`
- Vite host shell: `http://localhost:5173`

### Start OpenChamber against your local OpenCode instance

From `D:\Adu\col\js\project\openchamber`:

```powershell
$env:OPENCODE_SKIP_START="true"
$env:OPENCODE_PORT="4096"
bun run dev:web:full
```

If your existing OpenCode instance is exposed on a custom URL instead of a local port:

```powershell
$env:OPENCODE_SKIP_START="true"
$env:OPENCODE_HOST="http://localhost:4096"
bun run dev:web:full
```

### Start the host shell

From `D:\Adu\col\js\project\vite`:

```powershell
npm run dev
```

### Embedded workflow

1. Open the host shell.
2. The left pane loads OpenChamber in hosted `session-chat` mode.
3. Use the shared bottom tray.
4. Click the waveform button to toggle modes.
5. In `text` mode:
   - the shell scrolls to the OpenChamber pane
   - voice disconnects
   - tray submit goes to OpenChamber
6. In `voice` mode:
   - the shell scrolls to the voice pane
   - Gemini live reconnects
   - tray submit goes to the current voice workflow

## Available Scripts

In the project directory, you can run:

### `npm run dev`

Runs the app in development mode.\
Open [http://localhost:5173](http://localhost:5173) to view it in the browser.

The page will reload if you make edits.\
You will also see any lint errors in the console.

### `npm run build`

Builds the app for production.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!
