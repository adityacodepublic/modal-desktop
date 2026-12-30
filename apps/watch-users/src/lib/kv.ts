const MAX_FIELD_LENGTH = 128;

const encodeKeyPart = (value: string) => encodeURIComponent(value);

export const keyBuilders = {
	session: (sessionId: string) => `session:${sessionId}`,
	openSession: (userId: string, projectName: string) =>
		`open:user:${encodeKeyPart(userId)}:project:${encodeKeyPart(projectName)}`,
	userMeta: (userId: string) => `user-meta:${encodeKeyPart(userId)}`,
	projectList: () => "project-list",
	projectUsers: (projectName: string) =>
		`project-users:${encodeKeyPart(projectName)}`,
	userSessions: (userId: string, projectName: string) =>
		`user-sessions:${encodeKeyPart(userId)}:project:${encodeKeyPart(projectName)}`,
	userSummary: (userId: string, projectName: string) =>
		`user-summary:${encodeKeyPart(userId)}:project:${encodeKeyPart(projectName)}`,
	openSessionsIndex: () => "open-sessions-index",
};

export const validateRequiredString = (
	value: unknown,
	fieldName: string,
): string => {
	if (typeof value !== "string") {
		throw new Error(`${fieldName} must be a string`);
	}

	const trimmed = value.trim();
	if (!trimmed) {
		throw new Error(`${fieldName} is required`);
	}

	if (trimmed.length > MAX_FIELD_LENGTH) {
		throw new Error(`${fieldName} must be at most ${MAX_FIELD_LENGTH} characters`);
	}

	return trimmed;
};

export const nowIso = () => new Date().toISOString();

export const durationMs = (startedAt: string, endedAt: string) =>
	Math.max(0, Date.parse(endedAt) - Date.parse(startedAt));

export const readJson = async <T>(
	kv: KVNamespace,
	key: string,
	fallback: T,
): Promise<T> => {
	const value = await kv.get(key, "json");
	return (value as T | null) ?? fallback;
};

export const writeJson = async (
	kv: KVNamespace,
	key: string,
	value: unknown,
): Promise<void> => {
	await kv.put(key, JSON.stringify(value));
};

export const addUnique = <T>(items: T[], item: T): T[] =>
	items.includes(item) ? items : [...items, item];

export const removeItem = <T>(items: T[], item: T): T[] =>
	items.filter((candidate) => candidate !== item);
