import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODAL_APP_SERVER_PORT,
  MODAL_APP_SERVER_URL,
  MODAL_CLIENT_DEV_URL,
} from "../shared/env";

const PROXY_TIMEOUT_MS = 30_000;
const MODAL_CLIENT_DEV_WAIT_ATTEMPTS = 15;
const MODAL_CLIENT_DEV_WAIT_DELAY_MS = 1_000;

let appServer: Bun.Server<unknown> | null = null;

function withTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getSourceDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

function resolveStaticRoot(): string {
  const sourceDir = getSourceDir();
  const candidates = [
    path.resolve(sourceDir, "../views/mainview"),
    path.resolve(sourceDir, "../../../modal-client/dist"),
    path.resolve(process.cwd(), "../modal-client/dist"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }

  throw new Error("Unable to locate modal-client static build for local app server");
}

async function isModalClientDevServerReachable(): Promise<boolean> {
  try {
    const response = await fetch(new URL("/", MODAL_CLIENT_DEV_URL), {
      method: "HEAD",
      signal: withTimeout(2_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForModalClientDevServer(): Promise<boolean> {
  for (let attempt = 1; attempt <= MODAL_CLIENT_DEV_WAIT_ATTEMPTS; attempt += 1) {
    if (await isModalClientDevServerReachable()) {
      console.log(
        `[desktop-shell] modal-client dev server reachable at ${MODAL_CLIENT_DEV_URL}`,
      );
      return true;
    }

    if (attempt < MODAL_CLIENT_DEV_WAIT_ATTEMPTS) {
      await sleep(MODAL_CLIENT_DEV_WAIT_DELAY_MS);
    }
  }

  console.warn(
    `[desktop-shell] modal-client dev server was not reachable at ${MODAL_CLIENT_DEV_URL}; falling back to built assets`,
  );
  return false;
}

async function readRequestBody(request: Request): Promise<BodyInit | undefined> {
  if (request.method === "GET" || request.method === "HEAD") {
    return undefined;
  }

  const buffer = await request.arrayBuffer();
  return buffer.byteLength > 0 ? buffer : undefined;
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    case ".ico":
      return "image/x-icon";
    case ".txt":
      return "text/plain; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

async function serveStaticModalClient(
  requestUrl: URL,
  staticRoot: string,
): Promise<Response | null> {
  let relativePath = requestUrl.pathname;
  if (!relativePath || relativePath === "/") {
    relativePath = "/index.html";
  }

  let resolvedPath = path.resolve(staticRoot, `.${relativePath}`);
  if (!resolvedPath.startsWith(staticRoot)) {
    return null;
  }

  const hasExtension = path.extname(resolvedPath).length > 0;
  if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
    if (!hasExtension) {
      resolvedPath = path.join(staticRoot, "index.html");
    } else {
      return null;
    }
  }

  const file = Bun.file(resolvedPath);
  return new Response(file, {
    headers: {
      "content-type": getContentType(resolvedPath),
      "cache-control": resolvedPath.endsWith("index.html")
        ? "no-cache"
        : "public, max-age=31536000, immutable",
    },
  });
}

async function proxyModalClientRequest(request: Request, requestUrl: URL): Promise<Response> {
  const upstreamUrl = new URL(requestUrl.pathname + requestUrl.search, MODAL_CLIENT_DEV_URL);
  const headers = new Headers(request.headers);
  headers.set("host", upstreamUrl.host);
  headers.set("origin", upstreamUrl.origin);
  headers.delete("accept-encoding");
  const body = await readRequestBody(request);

  const proxiedRequest = new Request(upstreamUrl, {
    method: request.method,
    headers,
    body,
    signal: withTimeout(PROXY_TIMEOUT_MS),
  });

  const upstreamResponse = await fetch(proxiedRequest);
  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete("content-length");
  responseHeaders.delete("content-encoding");

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

async function resolveMainAppRequest(
  request: Request,
  requestUrl: URL,
  useDevServer: boolean,
  staticRoot: string | null,
): Promise<Response> {
  if (useDevServer) {
    return proxyModalClientRequest(request, requestUrl);
  }

  const staticResponse = staticRoot
    ? await serveStaticModalClient(requestUrl, staticRoot)
    : null;
  if (staticResponse) {
    return staticResponse;
  }

  return new Response("Not Found", { status: 404 });
}

export async function startAppServer(): Promise<string> {
  if (appServer) {
    return MODAL_APP_SERVER_URL;
  }

  const useDevServer = await waitForModalClientDevServer();
  const staticRoot = useDevServer ? null : resolveStaticRoot();

  appServer = Bun.serve({
    hostname: "127.0.0.1",
    port: MODAL_APP_SERVER_PORT,
    idleTimeout: 120,
    fetch(request) {
      const requestUrl = new URL(request.url);
      const isWebSocketUpgrade =
        request.headers.get("upgrade")?.toLowerCase() === "websocket";

      if (isWebSocketUpgrade) {
        return new Response("WebSocket upgrades are not supported", {
          status: 400,
        });
      }

      return resolveMainAppRequest(request, requestUrl, useDevServer, staticRoot);
    },
  });

  console.log(
    `[desktop-shell] local app server ready at ${MODAL_APP_SERVER_URL} (${useDevServer ? "proxying dev server" : `serving ${staticRoot}`})`,
  );

  return MODAL_APP_SERVER_URL;
}

export async function stopAppServer(): Promise<void> {
  if (!appServer) {
    return;
  }

  appServer.stop(true);
  appServer = null;
}
