import type {
	AppBindings,
	EndUsageRequest,
	SessionRecord,
	StartUsageRequest,
	UserMeta,
	UserProjectSummary,
} from "../types";
import {
	addUnique,
	durationMs,
	keyBuilders,
	nowIso,
	readJson,
	removeItem,
	validateRequiredString,
	writeJson,
} from "./kv";

type ProjectStatus = {
	projectName: string;
	userCount: number;
	users: Array<
		UserProjectSummary & {
			openSession: { sessionId: string; startedAt: string } | null;
			sessions: SessionRecord[];
		}
	>;
};

type UserStatusResponse = {
	generatedAt: string;
	projects: ProjectStatus[];
	openSessions: SessionRecord[];
};

const parseStartPayload = (payload: unknown): StartUsageRequest => {
	const body = (payload ?? {}) as Record<string, unknown>;
	return {
		userId: validateRequiredString(body.userId, "userId"),
		userName: validateRequiredString(body.userName, "userName"),
		projectName: validateRequiredString(body.projectName, "projectName"),
	};
};

const parseEndPayload = (payload: unknown): EndUsageRequest => {
	const body = (payload ?? {}) as Record<string, unknown>;
	return {
		userId: validateRequiredString(body.userId, "userId"),
		projectName: validateRequiredString(body.projectName, "projectName"),
	};
};

const getSession = async (kv: KVNamespace, sessionId: string) => {
	return readJson<SessionRecord | null>(
		kv,
		keyBuilders.session(sessionId),
		null,
	);
};

const setSession = async (kv: KVNamespace, session: SessionRecord) => {
	await writeJson(kv, keyBuilders.session(session.sessionId), session);
};

const getOpenSessionId = async (
	kv: KVNamespace,
	userId: string,
	projectName: string,
) => readJson<string | null>(kv, keyBuilders.openSession(userId, projectName), null);

const setOpenSessionId = async (
	kv: KVNamespace,
	userId: string,
	projectName: string,
	sessionId: string,
) => {
	await writeJson(kv, keyBuilders.openSession(userId, projectName), sessionId);
};

const clearOpenSessionId = async (
	kv: KVNamespace,
	userId: string,
	projectName: string,
) => {
	await kv.delete(keyBuilders.openSession(userId, projectName));
};

const persistUserMetadata = async (
	kv: KVNamespace,
	userId: string,
	userName: string,
	projectName: string,
) => {
	const userMeta: UserMeta = { userId, userName };
	await writeJson(kv, keyBuilders.userMeta(userId), userMeta);

	const projectList = await readJson<string[]>(kv, keyBuilders.projectList(), []);
	await writeJson(kv, keyBuilders.projectList(), addUnique(projectList, projectName));

	const projectUsers = await readJson<string[]>(
		kv,
		keyBuilders.projectUsers(projectName),
		[],
	);
	await writeJson(
		kv,
		keyBuilders.projectUsers(projectName),
		addUnique(projectUsers, userId),
	);
};

const appendSessionId = async (
	kv: KVNamespace,
	userId: string,
	projectName: string,
	sessionId: string,
) => {
	const key = keyBuilders.userSessions(userId, projectName);
	const sessionIds = await readJson<string[]>(kv, key, []);
	await writeJson(kv, key, [...sessionIds, sessionId]);
};

const updateOpenSessionsIndex = async (
	kv: KVNamespace,
	sessionId: string,
	action: "add" | "remove",
) => {
	const key = keyBuilders.openSessionsIndex();
	const sessionIds = await readJson<string[]>(kv, key, []);
	const nextIds =
		action === "add"
			? addUnique(sessionIds, sessionId)
			: removeItem(sessionIds, sessionId);
	await writeJson(kv, key, nextIds);
};

const updateSummaryFromSession = async (
	kv: KVNamespace,
	session: SessionRecord,
) => {
	const key = keyBuilders.userSummary(session.userId, session.projectName);
	const current = await readJson<UserProjectSummary | null>(kv, key, null);
	const totalUsageMs =
		(current?.totalUsageMs ?? 0) + (session.durationMs ?? 0);
	const totalSessionCount = (current?.totalSessionCount ?? 0) + 1;
	const summary: UserProjectSummary = {
		userId: session.userId,
		userName: session.userName,
		projectName: session.projectName,
		totalSessionCount,
		totalUsageMs,
		lastStartedAt: session.startedAt,
		lastEndedAt: session.endedAt,
	};
	await writeJson(kv, key, summary);
};

const closeSession = async (
	kv: KVNamespace,
	session: SessionRecord,
	endedAt: string,
) => {
	const closedSession: SessionRecord = {
		...session,
		endedAt,
		durationMs: durationMs(session.startedAt, endedAt),
		status: "closed",
	};

	await setSession(kv, closedSession);
	await clearOpenSessionId(kv, session.userId, session.projectName);
	await updateOpenSessionsIndex(kv, session.sessionId, "remove");
	await updateSummaryFromSession(kv, closedSession);

	return closedSession;
};

export const startUsage = async (
	env: AppBindings,
	payload: unknown,
): Promise<SessionRecord> => {
	const { userId, userName, projectName } = parseStartPayload(payload);
	const kv = env.USER_TRACKING_KV;
	const startedAt = nowIso();

	const existingOpenSessionId = await getOpenSessionId(kv, userId, projectName);
	if (existingOpenSessionId) {
		const existingSession = await getSession(kv, existingOpenSessionId);
		if (existingSession?.status === "open") {
			await closeSession(kv, existingSession, startedAt);
		}
	}

	const session: SessionRecord = {
		sessionId: crypto.randomUUID(),
		userId,
		userName,
		projectName,
		startedAt,
		endedAt: null,
		durationMs: null,
		status: "open",
	};

	await persistUserMetadata(kv, userId, userName, projectName);
	await setSession(kv, session);
	await setOpenSessionId(kv, userId, projectName, session.sessionId);
	await appendSessionId(kv, userId, projectName, session.sessionId);
	await updateOpenSessionsIndex(kv, session.sessionId, "add");

	return session;
};

export const endUsage = async (
	env: AppBindings,
	payload: unknown,
): Promise<SessionRecord> => {
	const { userId, projectName } = parseEndPayload(payload);
	const kv = env.USER_TRACKING_KV;
	const openSessionId = await getOpenSessionId(kv, userId, projectName);
	if (!openSessionId) {
		throw new Error("No open session found");
	}

	const session = await getSession(kv, openSessionId);
	if (!session || session.status !== "open") {
		throw new Error("No open session found");
	}

	return closeSession(kv, session, nowIso());
};

export const getUserStatus = async (
	env: AppBindings,
): Promise<UserStatusResponse> => {
	const kv = env.USER_TRACKING_KV;
	const projectNames = await readJson<string[]>(kv, keyBuilders.projectList(), []);
	const projects: ProjectStatus[] = [];

	for (const projectName of projectNames) {
		const userIds = await readJson<string[]>(
			kv,
			keyBuilders.projectUsers(projectName),
			[],
		);
		const users: ProjectStatus["users"] = [];

		for (const userId of userIds) {
			const summary = await readJson<UserProjectSummary | null>(
				kv,
				keyBuilders.userSummary(userId, projectName),
				null,
			);
			const userMeta = await readJson<UserMeta | null>(
				kv,
				keyBuilders.userMeta(userId),
				null,
			);
			const sessionIds = await readJson<string[]>(
				kv,
				keyBuilders.userSessions(userId, projectName),
				[],
			);
			const sessions = (
				await Promise.all(sessionIds.map((sessionId) => getSession(kv, sessionId)))
			).filter((session): session is SessionRecord => Boolean(session));
			const openSessionId = await getOpenSessionId(kv, userId, projectName);
			const openSession = openSessionId
				? await getSession(kv, openSessionId)
				: null;

			users.push({
				userId,
				userName: summary?.userName ?? userMeta?.userName ?? userId,
				projectName,
				totalSessionCount: summary?.totalSessionCount ?? 0,
				totalUsageMs: summary?.totalUsageMs ?? 0,
				lastStartedAt: summary?.lastStartedAt ?? null,
				lastEndedAt: summary?.lastEndedAt ?? null,
				openSession: openSession
					? {
							sessionId: openSession.sessionId,
							startedAt: openSession.startedAt,
						}
					: null,
				sessions,
			});
		}

		projects.push({
			projectName,
			userCount: users.length,
			users,
		});
	}

	const openSessionIds = await readJson<string[]>(
		kv,
		keyBuilders.openSessionsIndex(),
		[],
	);
	const openSessions = (
		await Promise.all(openSessionIds.map((sessionId) => getSession(kv, sessionId)))
	).filter((session): session is SessionRecord => Boolean(session));

	return {
		generatedAt: nowIso(),
		projects,
		openSessions,
	};
};
