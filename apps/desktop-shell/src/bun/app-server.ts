import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODAL_APP_SERVER_PORT,
  MODAL_APP_SERVER_URL,
  MODAL_CLIENT_DEV_URL,
  OPENCHAMBER_URL,
} from "../shared/env";

const OPENCHAMBER_PROXY_BASE = "/openchamber";
const PROXY_TIMEOUT_MS = 30_000;
const OPENCHAMBER_RUNTIME_PATCH = `
(() => {
  const PREFIX = "/openchamber";
  const ABSOLUTE_PATH_PATTERN = /^\\/(?!openchamber(?:\\/|$))/;
  const ROOTED_PROTOCOL_PATTERN = /^(wss?:|https?:)?\\/\\//i;

  const rewritePath = (value) => {
    if (typeof value !== "string" || !ABSOLUTE_PATH_PATTERN.test(value)) {
      return value;
    }
    return PREFIX + value;
  };

  const rewriteUrlLike = (value) => {
    if (typeof value !== "string") {
      return value;
    }

    if (ROOTED_PROTOCOL_PATTERN.test(value)) {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin) {
        return value;
      }
      url.pathname = rewritePath(url.pathname);
      return url.toString();
    }

    return rewritePath(value);
  };

  const NativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === "string") {
      return NativeFetch(rewriteUrlLike(input), init);
    }
    if (input instanceof URL) {
      return NativeFetch(new URL(rewriteUrlLike(input.toString())), init);
    }
    if (input instanceof Request) {
      return NativeFetch(new Request(rewriteUrlLike(input.url), input), init);
    }
    return NativeFetch(input, init);
  };

  const NativeEventSource = window.EventSource;
  if (typeof NativeEventSource === "function") {
    window.EventSource = function EventSourceProxy(url, config) {
      return new NativeEventSource(rewriteUrlLike(String(url)), config);
    };
    window.EventSource.prototype = NativeEventSource.prototype;
  }

  const NativeWebSocket = window.WebSocket;
  if (typeof NativeWebSocket === "function") {
    window.WebSocket = function WebSocketProxy(url, protocols) {
      return new NativeWebSocket(rewriteUrlLike(String(url)), protocols);
    };
    window.WebSocket.prototype = NativeWebSocket.prototype;
  }

  const wrapHistory = (methodName) => {
    const original = window.history[methodName].bind(window.history);
    window.history[methodName] = (state, title, url) => {
      return original(state, title, typeof url === "string" ? rewriteUrlLike(url) : url);
    };
  };

  wrapHistory("pushState");
  wrapHistory("replaceState");

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest("a[href]")
      : null;
    if (!(target instanceof HTMLAnchorElement)) {
      return;
    }

    const href = target.getAttribute("href");
    if (!href) {
      return;
    }

    const nextHref = rewriteUrlLike(href);
    if (nextHref !== href) {
      target.setAttribute("href", nextHref);
    }
  }, true);
})();
`;

type ProxyWebSocketData = {
  upstream: WebSocket | null;
  upstreamUrl: string;
  protocols: string[];
};

let appServer: Bun.Server<ProxyWebSocketData> | null = null;

function withTimeout(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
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

function getUpstreamWebSocketUrl(requestUrl: URL): string {
  const upstreamPath = requestUrl.pathname.replace(
    new RegExp(`^${OPENCHAMBER_PROXY_BASE}`),
    "",
  ) || "/";
  const upstream = new URL(upstreamPath + requestUrl.search, OPENCHAMBER_URL);
  upstream.protocol = upstream.protocol === "https:" ? "wss:" : "ws:";
  return upstream.toString();
}

function getUpstreamHttpUrl(requestUrl: URL): string {
  const upstreamPath = requestUrl.pathname.replace(
    new RegExp(`^${OPENCHAMBER_PROXY_BASE}`),
    "",
  ) || "/";
  return new URL(upstreamPath + requestUrl.search, OPENCHAMBER_URL).toString();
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

async function serveStaticModalClient(requestUrl: URL, staticRoot: string): Promise<Response> {
  let relativePath = requestUrl.pathname;
  if (!relativePath || relativePath === "/") {
    relativePath = "/index.html";
  }

  let resolvedPath = path.resolve(staticRoot, `.${relativePath}`);
  if (!resolvedPath.startsWith(staticRoot)) {
    return new Response("Not found", { status: 404 });
  }

  const hasExtension = path.extname(resolvedPath).length > 0;
  if (!fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
    if (!hasExtension) {
      resolvedPath = path.join(staticRoot, "index.html");
    } else {
      return new Response("Not found", { status: 404 });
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
  const proxiedRequest = new Request(upstreamUrl, {
    method: request.method,
    headers,
    body: request.body,
    duplex: "half",
    signal: withTimeout(PROXY_TIMEOUT_MS),
  });

  return fetch(proxiedRequest);
}

function rewriteOpenChamberHtml(html: string): string {
  const prefixed = html.replace(
    /\b(href|src|action|content)=("|')\/(?!openchamber(?:\/|["']))/g,
    (_match, attr, quote) => `${attr}=${quote}${OPENCHAMBER_PROXY_BASE}/`,
  );

  if (prefixed.includes("__MODAL_OPENCHAMBER_PROXY_PATCH__")) {
    return prefixed;
  }

  const injection = `<script id="__MODAL_OPENCHAMBER_PROXY_PATCH__">${OPENCHAMBER_RUNTIME_PATCH}</script>`;
  if (prefixed.includes("</head>")) {
    return prefixed.replace("</head>", `${injection}</head>`);
  }

  return `${injection}${prefixed}`;
}

async function proxyOpenChamberRequest(request: Request, requestUrl: URL): Promise<Response> {
  const upstreamUrl = getUpstreamHttpUrl(requestUrl);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("host", new URL(OPENCHAMBER_URL).host);
  requestHeaders.set("origin", new URL(OPENCHAMBER_URL).origin);

  const proxiedRequest = new Request(upstreamUrl, {
    method: request.method,
    headers: requestHeaders,
    body: request.body,
    duplex: "half",
    signal: withTimeout(PROXY_TIMEOUT_MS),
  });

  const upstreamResponse = await fetch(proxiedRequest);
  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete("content-length");

  const contentType = responseHeaders.get("content-type") || "";
  if (contentType.includes("text/html")) {
    const html = await upstreamResponse.text();
    return new Response(rewriteOpenChamberHtml(html), {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export async function startAppServer(): Promise<string> {
  if (appServer) {
    return MODAL_APP_SERVER_URL;
  }

  const useDevServer = await isModalClientDevServerReachable();
  const staticRoot = useDevServer ? null : resolveStaticRoot();

  appServer = Bun.serve<ProxyWebSocketData>({
    hostname: "127.0.0.1",
    port: MODAL_APP_SERVER_PORT,
    idleTimeout: 120,
    fetch(request, server) {
      const requestUrl = new URL(request.url);
      const isWebSocketUpgrade =
        request.headers.get("upgrade")?.toLowerCase() === "websocket";

      if (requestUrl.pathname === OPENCHAMBER_PROXY_BASE) {
        return Response.redirect(`${MODAL_APP_SERVER_URL}${OPENCHAMBER_PROXY_BASE}/`, 302);
      }

      if (requestUrl.pathname.startsWith(OPENCHAMBER_PROXY_BASE)) {
        if (!isWebSocketUpgrade) {
          return proxyOpenChamberRequest(request, requestUrl);
        }

        const protocols = (request.headers.get("sec-websocket-protocol") || "")
          .split(",")
          .map(value => value.trim())
          .filter(Boolean);
        if (
          server.upgrade(request, {
            data: {
              upstream: null,
              upstreamUrl: getUpstreamWebSocketUrl(requestUrl),
              protocols,
            },
          })
        ) {
          return;
        }

        return new Response("WebSocket upgrade failed", { status: 500 });
      }

      if (isWebSocketUpgrade) {
        return new Response("Modal client websocket upgrades are not supported", {
          status: 400,
        });
      }

      return useDevServer
        ? proxyModalClientRequest(request, requestUrl)
        : serveStaticModalClient(requestUrl, staticRoot!);
    },
    websocket: {
      open(ws) {
        const upstream = new WebSocket(
          ws.data.protocols.length > 0 ? ws.data.upstreamUrl : ws.data.upstreamUrl,
          ws.data.protocols.length > 0 ? ws.data.protocols : undefined,
        );
        upstream.binaryType = "arraybuffer";

        upstream.onopen = () => {
          ws.data.upstream = upstream;
        };
        upstream.onmessage = event => {
          ws.send(event.data);
        };
        upstream.onerror = () => {
          ws.close(1011, "Upstream websocket error");
        };
        upstream.onclose = event => {
          if (ws.readyState === 1) {
            ws.close(event.code || 1000, event.reason || undefined);
          }
        };
      },
      message(ws, message) {
        if (ws.data.upstream?.readyState === WebSocket.OPEN) {
          ws.data.upstream.send(message);
        }
      },
      close(ws, code, reason) {
        if (ws.data.upstream && ws.data.upstream.readyState < WebSocket.CLOSING) {
          ws.data.upstream.close(code, reason);
        }
      },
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
