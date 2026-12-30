export type AppBindings = {
	API_TOKEN: string;
	USER_TRACKING_KV: KVNamespace;
};

export type SessionStatus = "open" | "closed";

export type SessionRecord = {
	sessionId: string;
	userId: string;
	userName: string;
	projectName: string;
	startedAt: string;
	endedAt: string | null;
	durationMs: number | null;
	status: SessionStatus;
};

export type UserMeta = {
	userId: string;
	userName: string;
};

export type UserProjectSummary = UserMeta & {
	projectName: string;
	totalSessionCount: number;
	totalUsageMs: number;
	lastStartedAt: string | null;
	lastEndedAt: string | null;
};

export type StartUsageRequest = {
	userId: string;
	userName: string;
	projectName: string;
};

export type EndUsageRequest = {
	userId: string;
	projectName: string;
};

export type ApiSuccess<T> = {
	ok: true;
} & T;

export type ApiError = {
	ok: false;
	error: string;
};
