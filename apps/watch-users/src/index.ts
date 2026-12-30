import { Hono } from "hono";
import { requireBearerAuth } from "./lib/auth";
import { endUsage, getUserStatus, startUsage } from "./lib/usage";
import type { ApiError, AppBindings } from "./types";

const app = new Hono<{ Bindings: AppBindings }>();

const parseJsonBody = async (request: Request) => {
	try {
		return await request.json();
	} catch {
		throw new Error("Invalid JSON body");
	}
};

const errorResponse = (message: string, status: number) =>
	new Response(
		JSON.stringify({
			ok: false,
			error: message,
		} satisfies ApiError),
		{
			status,
			headers: {
				"content-type": "application/json",
			},
		},
	);

app.get("/health", (c) =>
	c.json({
		ok: true,
		service: "watch-users",
		timestamp: new Date().toISOString(),
	}),
);

app.use("/usage/*", requireBearerAuth);
app.use("/user-status", requireBearerAuth);

app.post("/usage/start", async (c) => {
	try {
		const payload = await parseJsonBody(c.req.raw);
		const session = await startUsage(c.env, payload);
		return c.json({ ok: true, session });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to start usage session";
		return message === "Invalid JSON body"
			? errorResponse(message, 400)
			: errorResponse(message, 400);
	}
});

app.post("/usage/end", async (c) => {
	try {
		const payload = await parseJsonBody(c.req.raw);
		const session = await endUsage(c.env, payload);
		return c.json({ ok: true, session });
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Failed to end usage session";
		return message === "No open session found"
			? errorResponse(message, 404)
			: errorResponse(message, 400);
	}
});

app.get("/user-status", async (c) => {
	try {
		const status = await getUserStatus(c.env);
		return c.json({ ok: true, ...status });
	} catch {
		return errorResponse("Failed to fetch user status", 500);
	}
});

export default app;
