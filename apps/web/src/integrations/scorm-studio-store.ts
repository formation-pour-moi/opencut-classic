import { create } from "zustand";
import type {
	ScormStudioCloudProjectSummary,
	ScormStudioCourse,
	ScormStudioInitPayload,
	ScormStudioImageGenerationConfig,
	ScormStudioMediaListPayload,
	ScormStudioProjectLoadedPayload,
	ScormStudioProjectSavedPayload,
	ScormStudioProjectsListPayload,
	ScormStudioVoice,
	ScormStudioTranscriptionWord,
} from "@/integrations/scorm-studio-types";

export type TranscriptionEntry =
	| { status: "loading" }
	| { status: "done"; text: string; words: ScormStudioTranscriptionWord[] }
	| { status: "error"; message: string };

type PendingTtsRequest = {
	requestId: string;
	resolve: () => void;
	reject: (error: Error) => void;
};

type PendingImageRequest = {
	requestId: string;
	resolve: () => void;
	reject: (error: Error) => void;
};

type PendingMediaListRequest = {
	requestId: string;
	resolve: (payload: ScormStudioMediaListPayload) => void;
	reject: (error: Error) => void;
};

type PendingAiRequest = {
	requestId: string;
	onDelta?: (delta: string) => void;
	resolve: (payload: { content: string; conversationId?: string | null }) => void;
	reject: (error: Error) => void;
};

type PendingProjectsListRequest = {
	requestId: string;
	resolve: (payload: ScormStudioProjectsListPayload) => void;
	reject: (error: Error) => void;
};

type PendingProjectSaveRequest = {
	requestId: string;
	resolve: (payload: ScormStudioProjectSavedPayload) => void;
	reject: (error: Error) => void;
};

type PendingProjectLoadRequest = {
	requestId: string;
	resolve: (payload: ScormStudioProjectLoadedPayload) => void;
	reject: (error: Error) => void;
};

type PendingSequenceRequest = {
	requestId: string;
	onProgress?: (step: number, total: number, message: string) => void;
	resolve: () => void;
	reject: (error: Error) => void;
};

type PendingTranscriptionRequest = {
	requestId: string;
	resolve: (result: { text: string; words: ScormStudioTranscriptionWord[] }) => void;
	reject: (error: Error) => void;
};

export type CloudSyncStatus = "idle" | "syncing" | "saved" | "error";

interface ScormStudioStore {
	isEmbedded: boolean;
	isReady: boolean;
	parentOrigin: string | null;
	appName: string | null;
	appUrl: string | null;
	voices: ScormStudioVoice[];
	defaultVoiceId: string | null;
	defaultModel: string;
	imageGeneration: ScormStudioImageGenerationConfig | null;
	courses: ScormStudioCourse[];
	defaultCourseId: number | null;
	pendingTts: PendingTtsRequest | null;
	pendingImage: PendingImageRequest | null;
	pendingMediaList: PendingMediaListRequest | null;
	pendingAi: PendingAiRequest | null;
	pendingProjectsList: PendingProjectsListRequest | null;
	pendingProjectSave: PendingProjectSaveRequest | null;
	pendingProjectLoad: PendingProjectLoadRequest | null;
	pendingTranscriptions: Map<string, PendingTranscriptionRequest>;
	isTranscribing: boolean;
	transcriptions: Record<string, TranscriptionEntry>;
	isTranscriptionCacheHydrated: boolean;
	lastError: string | null;
	lastImageError: string | null;
	lastAiError: string | null;
	isGenerating: boolean;
	isGeneratingImage: boolean;
	isAiLoading: boolean;
	pendingTtsScript: string | null;
	requestedAssetsTab: string | null;
	cloudSyncStatus: CloudSyncStatus;
	cloudProjectId: number | null;
	cloudVisibility: "private" | "organization";
	lastCloudSyncAt: string | null;
	cloudSyncError: string | null;
	isGeneratingSequence: boolean;
	pendingSequence: PendingSequenceRequest | null;
	projectEclairsSpent: Record<string, number>;
	orgProjectsUpdatedAt: string | null;

	applyInit: (payload: ScormStudioInitPayload) => void;
	setGenerating: (value: boolean) => void;
	setGeneratingImage: (value: boolean) => void;
	setLastError: (message: string | null) => void;
	setLastImageError: (message: string | null) => void;
	registerPendingTts: (pending: PendingTtsRequest) => void;
	clearPendingTts: (requestId: string, error?: Error) => void;
	registerPendingImage: (pending: PendingImageRequest) => void;
	clearPendingImage: (requestId: string, error?: Error) => void;
	registerPendingMediaList: (pending: PendingMediaListRequest) => void;
	clearPendingMediaList: (requestId: string, error?: Error) => void;
	resolvePendingMediaList: (requestId: string, payload: ScormStudioMediaListPayload) => void;
	registerPendingAi: (pending: PendingAiRequest) => void;
	appendPendingAiDelta: (requestId: string, delta: string) => void;
	clearPendingAi: (
		requestId: string,
		result?: { content: string; conversationId?: string | null },
		error?: Error,
	) => void;
	setLastAiError: (message: string | null) => void;
	setAiLoading: (value: boolean) => void;
	setPendingTtsScript: (text: string | null) => void;
	requestAssetsTab: (tab: string | null) => void;
	registerPendingProjectsList: (pending: PendingProjectsListRequest) => void;
	clearPendingProjectsList: (requestId: string, error?: Error) => void;
	resolvePendingProjectsList: (requestId: string, payload: ScormStudioProjectsListPayload) => void;
	registerPendingProjectSave: (pending: PendingProjectSaveRequest) => void;
	clearPendingProjectSave: (
		requestId: string,
		result?: ScormStudioProjectSavedPayload,
		error?: Error,
	) => void;
	registerPendingProjectLoad: (pending: PendingProjectLoadRequest) => void;
	clearPendingProjectLoad: (
		requestId: string,
		result?: ScormStudioProjectLoadedPayload,
		error?: Error,
	) => void;
	setCloudSyncStatus: (status: CloudSyncStatus) => void;
	setGeneratingSequence: (value: boolean) => void;
	registerPendingSequence: (pending: PendingSequenceRequest) => void;
	notifySequenceProgress: (requestId: string, step: number, total: number, message: string) => void;
	clearPendingSequence: (requestId: string, error?: Error) => void;
	setProjectEclairsSpent: (opencutId: string, eclairsSpent: number) => void;
	setOrgProjectsUpdatedAt: (timestamp: string) => void;
	setCloudProjectMeta: (meta: {
		cloudProjectId?: number | null;
		cloudVisibility?: "private" | "organization";
		lastCloudSyncAt?: string | null;
		cloudSyncError?: string | null;
	}) => void;
	registerPendingTranscription: (pending: PendingTranscriptionRequest) => void;
	clearPendingTranscription: (requestId: string, result?: { text: string; words: ScormStudioTranscriptionWord[] }, error?: Error) => void;
	setTranscribing: (value: boolean) => void;
	setTranscription: (mediaId: string, entry: TranscriptionEntry) => void;
	clearTranscriptions: () => void;
	hydrateTranscriptions: (
		entries: Record<
			string,
			{ status: "done"; text: string; words: ScormStudioTranscriptionWord[] }
		>,
	) => void;
	setTranscriptionCacheHydrated: (value: boolean) => void;
}

export const useScormStudioStore = create<ScormStudioStore>((set, get) => ({
	isEmbedded: false,
	isReady: false,
	parentOrigin: null,
	appName: null,
	appUrl: null,
	voices: [],
	defaultVoiceId: null,
	defaultModel: "eleven_multilingual_v2",
	imageGeneration: null,
	courses: [],
	defaultCourseId: null,
	pendingTts: null,
	pendingImage: null,
	pendingMediaList: null,
	pendingAi: null,
	pendingProjectsList: null,
	pendingProjectSave: null,
	pendingProjectLoad: null,
	pendingTranscriptions: new Map(),
	isTranscribing: false,
	transcriptions: {},
	isTranscriptionCacheHydrated: false,
	lastError: null,
	lastImageError: null,
	lastAiError: null,
	isGenerating: false,
	isGeneratingImage: false,
	isAiLoading: false,
	pendingTtsScript: null,
	requestedAssetsTab: null,
	cloudSyncStatus: "idle",
	cloudProjectId: null,
	cloudVisibility: "private",
	lastCloudSyncAt: null,
	cloudSyncError: null,
	isGeneratingSequence: false,
	pendingSequence: null,
	projectEclairsSpent: {},
	orgProjectsUpdatedAt: null,

	applyInit: (payload) => {
		(window as Window & { __scormStudioParentOrigin?: string }).__scormStudioParentOrigin =
			payload.parentOrigin;

		set({
			isEmbedded: true,
			isReady: true,
			parentOrigin: payload.parentOrigin,
			appName: payload.appName?.trim() || null,
			appUrl: payload.appUrl?.trim() || null,
			voices: payload.voices,
			defaultVoiceId: payload.defaultVoiceId,
			defaultModel: payload.defaultModel,
			imageGeneration: payload.imageGeneration ?? null,
			courses: payload.courses,
			defaultCourseId: payload.defaultCourseId,
			lastError: null,
		});
	},

	setGenerating: (value) => set({ isGenerating: value }),

	setGeneratingImage: (value) => set({ isGeneratingImage: value }),

	setLastError: (message) => set({ lastError: message }),

	setLastImageError: (message) => set({ lastImageError: message }),

	registerPendingTts: (pending) => set({ pendingTts: pending, lastError: null }),

	clearPendingTts: (requestId, error) => {
		const pending = get().pendingTts;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else {
			pending.resolve();
		}

		set({ pendingTts: null, isGenerating: false });
	},

	registerPendingImage: (pending) => set({ pendingImage: pending, lastImageError: null }),

	clearPendingImage: (requestId, error) => {
		const pending = get().pendingImage;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else {
			pending.resolve();
		}

		set({ pendingImage: null, isGeneratingImage: false });
	},

	registerPendingMediaList: (pending) => set({ pendingMediaList: pending, lastError: null }),

	clearPendingMediaList: (requestId, error) => {
		const pending = get().pendingMediaList;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		}

		set({ pendingMediaList: null });
	},

	resolvePendingMediaList: (requestId, payload) => {
		const pending = get().pendingMediaList;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		pending.resolve(payload);
		set({ pendingMediaList: null });
	},

	registerPendingAi: (pending) => set({ pendingAi: pending, lastAiError: null }),

	appendPendingAiDelta: (requestId, delta) => {
		const pending = get().pendingAi;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		pending.onDelta?.(delta);
	},

	clearPendingAi: (requestId, result, error) => {
		const pending = get().pendingAi;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else if (result) {
			pending.resolve(result);
		}

		set({ pendingAi: null, isAiLoading: false });
	},

	setLastAiError: (message) => set({ lastAiError: message }),

	setAiLoading: (value) => set({ isAiLoading: value }),

	setPendingTtsScript: (text) => set({ pendingTtsScript: text }),

	requestAssetsTab: (tab) => set({ requestedAssetsTab: tab }),

	registerPendingProjectsList: (pending) =>
		set({ pendingProjectsList: pending, lastError: null }),

	clearPendingProjectsList: (requestId, error) => {
		const pending = get().pendingProjectsList;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		}

		set({ pendingProjectsList: null });
	},

	resolvePendingProjectsList: (requestId, payload) => {
		const pending = get().pendingProjectsList;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		pending.resolve(payload);
		set({ pendingProjectsList: null });
	},

	registerPendingProjectSave: (pending) =>
		set({ pendingProjectSave: pending, lastError: null }),

	clearPendingProjectSave: (requestId, result, error) => {
		const pending = get().pendingProjectSave;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else if (result) {
			pending.resolve(result);
		}

		set({ pendingProjectSave: null });
	},

	registerPendingProjectLoad: (pending) =>
		set({ pendingProjectLoad: pending, lastError: null }),

	clearPendingProjectLoad: (requestId, result, error) => {
		const pending = get().pendingProjectLoad;

		if (!pending || pending.requestId !== requestId) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else if (result) {
			pending.resolve(result);
		}

		set({ pendingProjectLoad: null });
	},

	setCloudSyncStatus: (status) => set({ cloudSyncStatus: status }),

	registerPendingTranscription: (pending) => {
		const map = new Map(get().pendingTranscriptions);
		map.set(pending.requestId, pending);
		set({ pendingTranscriptions: map, isTranscribing: true });
	},

	clearPendingTranscription: (requestId, result, error) => {
		const map = new Map(get().pendingTranscriptions);
		const pending = map.get(requestId);

		if (!pending) {
			return;
		}

		if (error) {
			pending.reject(error);
		} else if (result !== undefined) {
			pending.resolve(result);
		}

		map.delete(requestId);
		set({ pendingTranscriptions: map, isTranscribing: map.size > 0 });
	},

	setTranscribing: (value) => set({ isTranscribing: value }),

	setTranscription: (mediaId, entry) =>
		set((state) => ({ transcriptions: { ...state.transcriptions, [mediaId]: entry } })),

	clearTranscriptions: () => set({ transcriptions: {}, isTranscriptionCacheHydrated: false }),

	hydrateTranscriptions: (entries) =>
		set((state) => ({
			transcriptions: {
				...state.transcriptions,
				...entries,
			},
		})),

	setTranscriptionCacheHydrated: (value) => set({ isTranscriptionCacheHydrated: value }),

	setGeneratingSequence: (value) => set({ isGeneratingSequence: value }),

	registerPendingSequence: (pending) => set({ pendingSequence: pending }),

	notifySequenceProgress: (requestId, step, total, message) => {
		const pending = get().pendingSequence;
		if (!pending || pending.requestId !== requestId) return;
		pending.onProgress?.(step, total, message);
	},

	clearPendingSequence: (requestId, error) => {
		const pending = get().pendingSequence;
		if (!pending || pending.requestId !== requestId) return;
		if (error) { pending.reject(error); } else { pending.resolve(); }
		set({ pendingSequence: null, isGeneratingSequence: false });
	},

	setProjectEclairsSpent: (opencutId, eclairsSpent) =>
		set((state) => ({
			projectEclairsSpent: {
				...state.projectEclairsSpent,
				[opencutId]: eclairsSpent,
			},
		})),

	setOrgProjectsUpdatedAt: (timestamp) => set({ orgProjectsUpdatedAt: timestamp }),

	setCloudProjectMeta: (meta) =>
		set((state) => ({
			cloudProjectId: meta.cloudProjectId ?? state.cloudProjectId,
			cloudVisibility: meta.cloudVisibility ?? state.cloudVisibility,
			lastCloudSyncAt: meta.lastCloudSyncAt ?? state.lastCloudSyncAt,
			cloudSyncError:
				meta.cloudSyncError !== undefined ? meta.cloudSyncError : state.cloudSyncError,
		})),
}));
