/**
 * Protocole postMessage SCORM Studio ↔ OpenCut (iframe).
 *
 * Parent → iframe :
 *   scorm-studio:init               — config initiale
 *   scorm-studio:import-media       — importer un média par URL
 *   scorm-studio:media-list         — réponse liste médiathèque
 *   scorm-studio:media-list-error   — échec médiathèque
 *   scorm-studio:tts-error          — échec TTS
 *   scorm-studio:image-error         — échec génération d'image
 *   scorm-studio:ai-delta/response/error — assistant IA
 *   scorm-studio:projects-list      — liste projets cloud
 *   scorm-studio:projects-list-error
 *   scorm-studio:project-saved      — sauvegarde cloud OK
 *   scorm-studio:project-save-error
 *   scorm-studio:project-loaded     — projet cloud chargé
 *   scorm-studio:project-load-error
 *
 * iframe → parent :
 *   scorm-studio:generate-tts       — TTS
 *   scorm-studio:generate-image     — génération d'image Gemini
 *   scorm-studio:list-media         — médiathèque
 *   scorm-studio:import-library-media
 *   scorm-studio:ai-request         — chat IA
 *   scorm-studio:save-project       — sauvegarder en cloud
 *   scorm-studio:list-projects      — lister projets cloud
 *   scorm-studio:load-project       — charger un projet cloud
 *   scorm-studio:ready              — iframe prête
 *   scorm-studio:transcribe-audio   — demande de transcription
 *
 * Parent → iframe :
 *   scorm-studio:transcription-result  — transcription OK
 *   scorm-studio:transcription-error   — transcription KO
 */

export type ScormStudioVoice = {
	id: string;
	label: string;
	cloned?: boolean;
};

export type ScormStudioCourse = {
	id: number;
	title: string;
};

export type ScormStudioImageGenerationOption = {
	id: string;
	label: string;
	description?: string | null;
	eclairs_cost?: number;
};

export type ScormStudioImageGenerationConfig = {
	provider?: string;
	model?: string;
	default_size?: string;
	default_quality?: string;
	default_eclairs_cost?: number;
	configured?: boolean;
	sizes?: ScormStudioImageGenerationOption[];
	qualities?: ScormStudioImageGenerationOption[];
};

export type ScormStudioInitPayload = {
	parentOrigin: string;
	appName?: string;
	appUrl?: string;
	voices: ScormStudioVoice[];
	defaultVoiceId: string | null;
	defaultModel: string;
	imageGeneration?: ScormStudioImageGenerationConfig;
	courses: ScormStudioCourse[];
	defaultCourseId: number | null;
};

export type ScormStudioGenerateTtsPayload = {
	text: string;
	voiceId?: string;
	model?: string;
	courseId?: number;
	addToTimeline?: boolean;
};

export type ScormStudioImportMediaPayload = {
	url?: string;
	fileName: string;
	mimeType: string;
	addToTimeline?: boolean;
	mediaId?: number;
	buffer?: ArrayBuffer;
	/** Offset from playhead position (seconds). Used by sequence generation to place clips sequentially. */
	startAtSeconds?: number;
};

export type ScormStudioMediaItem = {
	id: number;
	file_name: string;
	mime_type: string;
	size: number;
	url: string;
	thumbnail_url?: string | null;
};

export type ScormStudioMediaListPayload = {
	data: ScormStudioMediaItem[];
	current_page: number;
	last_page: number;
};

export type ScormStudioListMediaPayload = {
	courseId?: number;
	page?: number;
	type?: string;
	search?: string;
};

export type ScormStudioImportLibraryMediaPayload = {
	url: string;
	fileName: string;
	mimeType: string;
	mediaId: number;
	courseId?: number;
	addToTimeline?: boolean;
};

export type ScormStudioGenerateImagePayload = {
	prompt: string;
	size?: string;
	quality?: string;
	courseId?: number;
	addToTimeline?: boolean;
};

export type ScormStudioImageErrorPayload = {
	message: string;
	balance?: number;
	required?: number;
};

export type ScormStudioTtsErrorPayload = {
	message: string;
	balance?: number;
	required?: number;
};

export type ScormStudioMediaListErrorPayload = {
	message: string;
};

export type ScormStudioEditorElementContext = {
	type: string;
	name: string;
	trackId: string;
	elementId: string;
	trackType: string;
	durationSeconds: number;
	startSeconds: number;
	params: Record<string, number | string | boolean>;
	effects: Array<{ type: string; params: Record<string, number | string | boolean> }>;
};

export type ScormStudioEditorContext = {
	selectedElements: ScormStudioEditorElementContext[];
	playheadSeconds: number;
	totalDurationSeconds: number;
};

export type ScormStudioAiRequestPayload = {
	message: string;
	courseId?: number;
	conversationId?: string;
	context?: "course" | "settings" | "opencut";
	editorContext?: ScormStudioEditorContext;
};

export type ScormStudioAiDeltaPayload = {
	delta: string;
};

export type ScormStudioAiResponsePayload = {
	content: string;
	conversationId?: string | null;
};

export type ScormStudioAiErrorPayload = {
	message: string;
};

export type ScormStudioCloudProjectSummary = {
	id: number;
	opencut_id: string;
	name: string;
	course_id: number | null;
	thumbnail: string | null;
	visibility: "private" | "organization";
	user_id: number;
	user_name: string | null;
	is_owner: boolean;
	updated_at: string | null;
	created_at: string | null;
};

export type ScormStudioProjectsListPayload = {
	data: ScormStudioCloudProjectSummary[];
};

export type ScormStudioSaveProjectPayload = {
	name: string;
	opencut_id: string;
	course_id?: number | null;
	project_data: Record<string, unknown>;
	thumbnail?: string | null;
	visibility?: "private" | "organization";
};

export type ScormStudioListProjectsPayload = {
	course_id?: number;
};

export type ScormStudioLoadProjectPayload = {
	id: number;
};

export type ScormStudioProjectSavedPayload = {
	project: ScormStudioCloudProjectSummary & {
		project_data?: Record<string, unknown>;
	};
};

export type ScormStudioProjectLoadedPayload = {
	project: ScormStudioCloudProjectSummary & {
		project_data: Record<string, unknown>;
	};
};

export type ScormStudioProjectErrorPayload = {
	message: string;
};

export type ScormStudioTranscribeAudioPayload = {
	buffer: ArrayBuffer;
	mimeType: string;
	fileName: string;
	language?: string;
};

export type ScormStudioTranscriptionWord = {
	text: string;
	start: number;
	end: number;
};

export type ScormStudioTranscriptionResultPayload = {
	text: string;
	words: ScormStudioTranscriptionWord[];
};

export type ScormStudioTranscriptionErrorPayload = {
	message: string;
};

export type ScormStudioGenerateSubtitlesPayload = {
	buffer: ArrayBuffer;
	mimeType: string;
	fileName: string;
	language?: string;
	courseId?: number;
};

export type ScormStudioSubtitleWord = {
	text: string;
	start: number;
	end: number;
};

export type ScormStudioSubtitlesResultPayload = {
	vtt: string;
	srt: string;
	words: ScormStudioSubtitleWord[];
};

export type ScormStudioSubtitlesErrorPayload = {
	message: string;
};

export type ScormStudioEditorContext = {
	totalDurationSeconds?: number;
	selectedElements?: unknown[];
	[key: string]: unknown;
};

export type ScormStudioAnalyzeTimelinePayload = {
	projectData: Record<string, unknown>;
	courseId?: number;
	editorContext?: ScormStudioEditorContext;
	focus?: string;
};

export type ScormStudioTimelineAnalysisDeltaPayload = {
	delta: string;
};

export type ScormStudioTimelineAnalysisCompletePayload = {
	content: string;
};

export type ScormStudioTimelineAnalysisErrorPayload = {
	message: string;
};

export type ScormStudioGenerateSoundEffectPayload = {
	prompt: string;
	duration?: number;
	courseId?: number;
	addToTimeline?: boolean;
};

export type ScormStudioSoundEffectErrorPayload = {
	message: string;
	balance?: number;
	required?: number;
};

export type ScormStudioGenerateSequencePayload = {
	prompt: string;
	slideCount?: number;
	courseId?: number;
	voiceId?: string;
	model?: string;
	withImages?: boolean;
	imageQuality?: "low" | "medium" | "high";
	titleCards?: boolean;
	language?: string;
};

export type ScormStudioSequenceProgressPayload = {
	step: number;
	total: number;
	message: string;
};

export type ScormStudioSequenceCompletePayload = {
	totalSlides: number;
};

export type ScormStudioSequenceErrorPayload = {
	message: string;
};

export function isScormStudioEmbedded(): boolean {
	try {
		return window.parent !== window;
	} catch {
		return false;
	}
}

function normalizeOriginHostname(origin: string): string {
	try {
		const url = new URL(origin);

		if (url.hostname === "127.0.0.1") {
			url.hostname = "localhost";
		}

		return url.origin;
	} catch {
		return origin;
	}
}

function mirrorLocalhostOrigins(origin: string): string[] {
	const mirrored = [origin];

	if (origin.includes("://localhost")) {
		mirrored.push(origin.replace("://localhost", "://127.0.0.1"));
	}

	if (origin.includes("://127.0.0.1")) {
		mirrored.push(origin.replace("://127.0.0.1", "://localhost"));
	}

	return mirrored;
}

export function getConfiguredParentOrigins(): string[] {
	const origins: string[] = [];

	const fromStore =
		typeof window !== "undefined"
			? (window as Window & { __scormStudioParentOrigin?: string }).__scormStudioParentOrigin
			: undefined;

	if (fromStore) {
		for (const origin of mirrorLocalhostOrigins(fromStore)) {
			if (!origins.includes(origin)) {
				origins.push(origin);
			}
		}
	}

	const raw = process.env.NEXT_PUBLIC_SCORM_STUDIO_PARENT_ORIGINS ?? "";

	for (const origin of raw.split(",").map((value) => value.trim()).filter(Boolean)) {
		for (const mirrored of mirrorLocalhostOrigins(origin)) {
			if (!origins.includes(mirrored)) {
				origins.push(mirrored);
			}
		}
	}

	return origins;
}

export function getConfiguredParentOrigin(): string | null {
	return getConfiguredParentOrigins()[0] ?? null;
}

export function isAllowedParentOrigin({ origin }: { origin: string }): boolean {
	const configured = getConfiguredParentOrigins();
	const normalizedOrigin = normalizeOriginHostname(origin);

	if (configured.length > 0) {
		return configured.some(
			(allowed) => normalizeOriginHostname(allowed) === normalizedOrigin,
		);
	}

	return origin !== window.location.origin;
}

export function postToScormStudioParent(
	message: Record<string, unknown>,
	targetOrigin?: string,
): void {
	if (!isScormStudioEmbedded()) {
		return;
	}

	if (targetOrigin) {
		window.parent.postMessage(message, targetOrigin);
		return;
	}

	const origins = getConfiguredParentOrigins();

	if (origins.length === 0) {
		window.parent.postMessage(message, "*");
		return;
	}

	for (const origin of origins) {
		window.parent.postMessage(message, origin);
	}
}

function normalizeImportPayload(data: Record<string, unknown>): ScormStudioImportMediaPayload | null {
	if ("payload" in data && data.payload && typeof data.payload === "object") {
		const payload = data.payload as Record<string, unknown>;

		if (
			typeof payload.fileName === "string" &&
			typeof payload.mimeType === "string" &&
			(typeof payload.url === "string" || payload.buffer instanceof ArrayBuffer)
		) {
			return {
				url: typeof payload.url === "string" ? payload.url : undefined,
				fileName: payload.fileName,
				mimeType: payload.mimeType,
				addToTimeline: payload.addToTimeline !== false,
				mediaId: typeof payload.mediaId === "number" ? payload.mediaId : undefined,
				buffer: payload.buffer instanceof ArrayBuffer ? payload.buffer : undefined,
				startAtSeconds: typeof payload.startAtSeconds === "number" ? payload.startAtSeconds : undefined,
			};
		}
	}

	if (
		typeof data.fileName === "string" &&
		typeof data.mimeType === "string" &&
		(typeof data.url === "string" || data.buffer instanceof ArrayBuffer)
	) {
		return {
			url: typeof data.url === "string" ? data.url : undefined,
			fileName: data.fileName,
			mimeType: data.mimeType,
			addToTimeline: data.addToTimeline !== false,
			mediaId: typeof data.mediaId === "number" ? data.mediaId : undefined,
			buffer: data.buffer instanceof ArrayBuffer ? data.buffer : undefined,
			startAtSeconds: typeof data.startAtSeconds === "number" ? data.startAtSeconds : undefined,
		};
	}

	if (
		type === "scorm-studio:subtitles-result" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSubtitlesResultPayload,
		};
	}

	if (
		type === "scorm-studio:subtitles-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSubtitlesErrorPayload,
		};
	}

	if (
		type === "scorm-studio:timeline-analysis-delta" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTimelineAnalysisDeltaPayload,
		};
	}

	if (
		type === "scorm-studio:timeline-analysis-complete" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTimelineAnalysisCompletePayload,
		};
	}

	if (
		type === "scorm-studio:timeline-analysis-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTimelineAnalysisErrorPayload,
		};
	}

	if (
		type === "scorm-studio:sound-effect-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSoundEffectErrorPayload,
		};
	}

	return null;
}

export function parseScormStudioInboundMessage(data: unknown): {
	type: string;
	requestId?: string;
	payload?: unknown;
} | null {
	if (typeof data !== "object" || data === null || !("type" in data)) {
		return null;
	}

	const message = data as Record<string, unknown>;
	const { type } = message;

	if (typeof type !== "string" || !type.startsWith("scorm-studio:")) {
		return null;
	}

	const requestId = typeof message.requestId === "string" ? message.requestId : undefined;

	if (type === "scorm-studio:init" && message.payload && typeof message.payload === "object") {
		return {
			type,
			payload: message.payload as ScormStudioInitPayload,
		};
	}

	if (type === "scorm-studio:import-media") {
		const payload = normalizeImportPayload(message);

		if (!payload) {
			return null;
		}

		return { type, requestId, payload };
	}

	if (type === "scorm-studio:import-error" && message.payload && typeof message.payload === "object") {
		return {
			type,
			payload: message.payload as { message?: string; mediaId?: number },
		};
	}

	if (type === "scorm-studio:media-list" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioMediaListPayload,
		};
	}

	if (
		type === "scorm-studio:media-list-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioMediaListErrorPayload,
		};
	}

	if (type === "scorm-studio:tts-error" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTtsErrorPayload,
		};
	}

	if (type === "scorm-studio:image-error" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioImageErrorPayload,
		};
	}

	if (type === "scorm-studio:ai-delta" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioAiDeltaPayload,
		};
	}

	if (type === "scorm-studio:ai-response" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioAiResponsePayload,
		};
	}

	if (type === "scorm-studio:ai-error" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioAiErrorPayload,
		};
	}

	if (type === "scorm-studio:projects-list" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectsListPayload,
		};
	}

	if (
		type === "scorm-studio:projects-list-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectErrorPayload,
		};
	}

	if (type === "scorm-studio:project-saved" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectSavedPayload,
		};
	}

	if (
		type === "scorm-studio:project-save-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectErrorPayload,
		};
	}

	if (type === "scorm-studio:project-loaded" && message.payload && typeof message.payload === "object") {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectLoadedPayload,
		};
	}

	if (
		type === "scorm-studio:project-load-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioProjectErrorPayload,
		};
	}

	if (
		type === "scorm-studio:transcription-result" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTranscriptionResultPayload,
		};
	}

	if (
		type === "scorm-studio:transcription-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioTranscriptionErrorPayload,
		};
	}

	if (
		type === "scorm-studio:sequence-progress" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSequenceProgressPayload,
		};
	}

	if (
		type === "scorm-studio:sequence-complete" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSequenceCompletePayload,
		};
	}

	if (
		type === "scorm-studio:sequence-error" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		return {
			type,
			requestId,
			payload: message.payload as ScormStudioSequenceErrorPayload,
		};
	}

	if (
		type === "scorm-studio:editor-action" &&
		message.payload &&
		typeof message.payload === "object"
	) {
		const payload = message.payload as { action?: string };
		if (payload.action === "undo" || payload.action === "redo") {
			return { type, requestId, payload };
		}
	}

	return null;
}

export function mediaKindFromMime(mimeType: string): "image" | "audio" | "video" | "document" {
	if (mimeType.startsWith("image/")) {
		return "image";
	}

	if (mimeType.startsWith("audio/")) {
		return "audio";
	}

	if (mimeType.startsWith("video/")) {
		return "video";
	}

	return "document";
}
