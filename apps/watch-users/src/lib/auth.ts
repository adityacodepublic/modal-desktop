import type { Context, Next } from "hono";
import type { AppBindings } from "../types";

export const requireBearerAuth = async (
	c: Context<{ Bindings: AppBindings }>,
	next: Next,
) => {
	const header = c.req.header("Authorization");
	if (!header?.startsWith("Bearer ")) {
		return c.json({ ok: false, error: "Unauthorized" }, 401);
	}

	const token = header.slice("Bearer ".length).trim();
	if (!token || token !== c.env.API_TOKEN) {
		return c.json({ ok: false, error: "Unauthorized" }, 401);
	}

	await next();
};
