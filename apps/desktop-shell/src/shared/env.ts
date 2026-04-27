export const SESSION_SERVICE_PORT = Number(process.env.SESSION_SERVICE_PORT || "3458");
export const MODAL_APP_SERVER_PORT = Number(process.env.MODAL_APP_SERVER_PORT || "39201");

export const SESSION_SERVICE_BASE_URL = `http://127.0.0.1:${SESSION_SERVICE_PORT}`;
export const MODAL_APP_SERVER_URL = `http://127.0.0.1:${MODAL_APP_SERVER_PORT}`;
export const RELAY_BASE_URL =
  process.env.RELAY_BASE_URL || "https://session-relay.simpelskiff.workers.dev";
export const WATCH_USERS_API_TOKEN =
  process.env.WATCH_USERS_API_TOKEN ||
  "";

export const MODAL_CLIENT_DEV_URL = process.env.MODAL_CLIENT_DEV_URL || "http://127.0.0.1:5174";
export const OPENCHAMBER_URL = process.env.OPENCHAMBER_URL || "http://127.0.0.1:39200";

export const SERVICE_READY_TIMEOUT_MS = Number(
  process.env.SESSION_SERVICE_READY_TIMEOUT_MS || "20000"
);

export const SERVICE_READY_POLL_MS = Number(process.env.SESSION_SERVICE_READY_POLL_MS || "400");
