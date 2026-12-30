import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { AppBindings } from "../src/types";

class MockKVNamespace implements KVNamespace {
	private store = new Map<string, string>();

	async put(key: string, value: string): Promise<void> {
		this.store.set(key, value);
	}

	async get(
		key: string,
		type?: "text" | "json" | "arrayBuffer" | "stream",
	): Promise<any> {
		const value = this.store.get(key);
		if (value == null) {
			return null;
		}

		if (type === "json") {
			return JSON.parse(value);
		}

		if (type === "arrayBuffer") {
			return new TextEncoder().encode(value).buffer;
		}

		if (type === "stream") {
			return new ReadableStream({
				start(controller) {
					controller.enqueue(new TextEncoder().encode(value));
					controller.close();
				},
			});
		}

		return value;
	}

	async getWithMetadata(): Promise<any> {
		throw new Error("Not implemented");
	}

	async delete(key: string): Promise<void> {
		this.store.delete(key);
	}

	async list(): Promise<any> {
		throw new Error("Not implemented");
	}
}

const createEnv = (): AppBindings => ({
	API_TOKEN: "test-token",
	USER_TRACKING_KV: new MockKVNamespace(),
});

const createRequest = (path: string, init?: RequestInit) =>
	new Request(`https://example.com${path}`, init);

const authHeaders = {
	Authorization: "Bearer test-token",
	"content-type": "application/json",
};

describe("watch-users worker", () => {
	it("returns health without auth", async () => {
		const env = createEnv();
		const response = await worker.fetch(createRequest("/health"), env);
		expect(response.status).toBe(200);
		const body = await response.json<any>();
		expect(body.ok).toBe(true);
		expect(body.service).toBe("watch-users");
	});

	it("rejects protected endpoints without a bearer token", async () => {
		const env = createEnv();
		const response = await worker.fetch(
			createRequest("/usage/start", {
				method: "POST",
				body: JSON.stringify({
					userId: "u1",
					userName: "Alice",
					projectName: "proj",
				}),
			}),
			env,
		);
		expect(response.status).toBe(401);
	});

	it("tracks start, end, and status details", async () => {
		const env = createEnv();

		const startResponse = await worker.fetch(
			createRequest("/usage/start", {
				method: "POST",
				headers: authHeaders,
				body: JSON.stringify({
					userId: "u1",
					userName: "Alice",
					projectName: "proj-a",
				}),
			}),
			env,
		);
		expect(startResponse.status).toBe(200);
		const started = await startResponse.json<any>();
		expect(started.session.status).toBe("open");

		const statusWhileOpen = await worker.fetch(
			createRequest("/user-status", {
				headers: { Authorization: "Bearer test-token" },
			}),
			env,
		);
		expect(statusWhileOpen.status).toBe(200);
		const openBody = await statusWhileOpen.json<any>();
		expect(openBody.projects).toHaveLength(1);
		expect(openBody.projects[0].projectName).toBe("proj-a");
		expect(openBody.projects[0].userCount).toBe(1);
		expect(openBody.projects[0].users[0].openSession.sessionId).toBe(
			started.session.sessionId,
		);
		expect(openBody.openSessions).toHaveLength(1);

		const endResponse = await worker.fetch(
			createRequest("/usage/end", {
				method: "POST",
				headers: authHeaders,
				body: JSON.stringify({
					userId: "u1",
					projectName: "proj-a",
				}),
			}),
			env,
		);
		expect(endResponse.status).toBe(200);
		const ended = await endResponse.json<any>();
		expect(ended.session.status).toBe("closed");
		expect(ended.session.endedAt).not.toBeNull();
		expect(typeof ended.session.durationMs).toBe("number");

		const finalStatus = await worker.fetch(
			createRequest("/user-status", {
				headers: { Authorization: "Bearer test-token" },
			}),
			env,
		);
		const finalBody = await finalStatus.json<any>();
		expect(finalBody.projects[0].users[0].totalSessionCount).toBe(1);
		expect(finalBody.projects[0].users[0].sessions).toHaveLength(1);
		expect(finalBody.openSessions).toHaveLength(0);
	});

	it("auto-closes an existing open session when start is called twice", async () => {
		const env = createEnv();

		const firstStart = await worker.fetch(
			createRequest("/usage/start", {
				method: "POST",
				headers: authHeaders,
				body: JSON.stringify({
					userId: "u1",
					userName: "Alice",
					projectName: "proj-a",
				}),
			}),
			env,
		);
		const firstSession = (await firstStart.json<any>()).session;

		const secondStart = await worker.fetch(
			createRequest("/usage/start", {
				method: "POST",
				headers: authHeaders,
				body: JSON.stringify({
					userId: "u1",
					userName: "Alice",
					projectName: "proj-a",
				}),
			}),
			env,
		);
		const secondSession = (await secondStart.json<any>()).session;

		const statusResponse = await worker.fetch(
			createRequest("/user-status", {
				headers: { Authorization: "Bearer test-token" },
			}),
			env,
		);
		const body = await statusResponse.json<any>();
		const sessions = body.projects[0].users[0].sessions;

		expect(secondSession.sessionId).not.toBe(firstSession.sessionId);
		expect(sessions).toHaveLength(2);
		expect(sessions[0].status).toBe("closed");
		expect(sessions[1].status).toBe("open");
		expect(body.projects[0].users[0].totalSessionCount).toBe(1);
		expect(body.openSessions).toHaveLength(1);
	});
});
