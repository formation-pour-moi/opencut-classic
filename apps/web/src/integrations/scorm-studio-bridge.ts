"use client";

// scorm-studio-embed: parent-mediated TTS + médiathèque bridge (postMessage)

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { EditorCore, type EditorCore as EditorCoreType } from "@/core";
import { useEditor } from "@/editor/use-editor";
import {
	isAllowedParentOrigin,
	isScormStudioEmbedded,
	parseScormStudioInboundMessage,
	postToScormStudioParent,
	type ScormStudioAiRequestPayload,
	type ScormStudioGenerateTtsPayload,
	type ScormStudioGenerateImagePayload,
	type ScormStudioImportLibraryMediaPayload,
	type ScormStudioImportMediaPayload,
	type ScormStudioInitPayload,
	type ScormStudioListMediaPayload,
	type ScormStudioMediaListPayload,
	type ScormStudioProjectErrorPayload,
	type ScormStudioProjectLoadedPayload,
	type ScormStudioProjectSavedPayload,
	type ScormStudioProjectsListPayload,
	type ScormStudioTranscribeAudioPayload,
	type ScormStudioGenerateSequencePayload,
	type ScormStudioSequenceProgressPayload,
	type ScormStudioSequenceCompletePayload,
	type ScormStudioSequenceErrorPayload,
} from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { resolveActiveOpenCutProjectId } from "@/integrations/scorm-studio-opencut-context";
import { processMediaAssets } from "@/media/processing";
import { showMediaUploadToast } from "@/media/upload-toast";
import { DEFAULT_NEW_ELEMENT_DURATION } from "@/timeline/creation";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds } from "@/wasm";

const MESSAGE_READY = "scorm-studio:ready";
const MESSAGE_SUCCESS = "scorm-studio:import-success";
const MESSAGE_ERROR = "scorm-studio:import-error";

function createRequestId(prefix: string): string {
	return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function fetchAsFile({
	url,
	fileName,
	mimeType,
	signal,
}: {
	url: string;
	fileName: string;
	mimeType: string;
	signal?: AbortSignal;
}): Promise<File> {
	const response = await fetch(url, {
		mode: "cors",
		credentials: "omit",
		signal,
	});

	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}

	const blob = await response.blob();

	if (signal?.aborted) {
		throw new DOMException("Fetch aborted.", "AbortError");
	}

	return new File([blob], fileName, {
		type: mimeType || blob.type || "application/octet-stream",
	});
}

async function importFilesIntoProject({
	editor,
	files,
	addToTimeline = true,
	startAtSeconds,
	signal,
}: {
	editor: EditorCoreType;
	files: File[];
	addToTimeline?: boolean;
	/** Offset from current playhead in seconds. When provided, each clip is placed at playhead + startAtSeconds instead of the raw playhead. */
	startAtSeconds?: number;
	signal?: AbortSignal;
}): Promise<void> {
	if (signal?.aborted) {
		return;
	}

	const activeProject = editor.project.getActiveOrNull();

	if (!activeProject) {
		throw new Error("Ouvrez un projet avant d'importer un média.");
	}

	if (files.length === 0) {
		throw new Error("Aucun fichier à importer.");
	}

	await showMediaUploadToast({
		filesCount: files.length,
		promise: async () => {
			const processedAssets = await processMediaAssets({ files });

			for (const asset of processedAssets) {
				if (signal?.aborted) {
					return {
						uploadedCount: 0,
						assetNames: [],
					};
				}

				const added = await editor.media.addMediaAsset({
					projectId: activeProject.metadata.id,
					asset,
				});

				if (!added) {
					throw new Error("Impossible d'enregistrer le média dans le projet.");
				}

				if (addToTimeline) {
					const duration =
						asset.duration != null
							? mediaTimeFromSeconds({ seconds: asset.duration })
							: DEFAULT_NEW_ELEMENT_DURATION;
					const trackType = asset.type === "audio" ? "audio" : "video";

					const baseTime = editor.playback.getCurrentTime();
					const startTime =
						startAtSeconds != null
							? baseTime + mediaTimeFromSeconds({ seconds: startAtSeconds })
							: baseTime;

					const element = buildElementFromMedia({
						mediaId: added.id,
						mediaType: asset.type,
						name: asset.name,
						duration,
						startTime,
					});

					editor.timeline.insertElement({
						element,
						placement: { mode: "auto", trackType },
					});
				}
			}

			return {
				uploadedCount: processedAssets.length,
				assetNames: processedAssets.map((asset) => asset.name),
			};
		},
	});
}

async function importMediaIntoProject({
	editor,
	payload,
	signal,
}: {
	editor: EditorCoreType;
	payload: ScormStudioImportMediaPayload;
	signal?: AbortSignal;
}): Promise<void> {
	if (signal?.aborted) {
		return;
	}

	if (!(payload.buffer instanceof ArrayBuffer) && !payload.url) {
		throw new Error("URL du média manquante.");
	}

	const file =
		payload.buffer instanceof ArrayBuffer
			? new File([payload.buffer], payload.fileName, {
					type: payload.mimeType || "application/octet-stream",
				})
			: await fetchAsFile({
					url: payload.url!,
					fileName: payload.fileName,
					mimeType: payload.mimeType,
					signal,
				});

	if (signal?.aborted) {
		return;
	}

	await importFilesIntoProject({
		editor,
		files: [file],
		addToTimeline: payload.addToTimeline !== false,
		startAtSeconds: payload.startAtSeconds,
		signal,
	});
}

export async function importLocalMediaFiles({
	editor,
	files,
	addToTimeline = true,
}: {
	editor: EditorCoreType;
	files: File[];
	addToTimeline?: boolean;
}): Promise<void> {
	await importFilesIntoProject({
		editor,
		files,
		addToTimeline,
	});
}

function importSuccessMessage(mimeType: string): string {
	if (mimeType.startsWith("audio/")) {
		return "Piste audio ajoutée au projet.";
	}

	if (mimeType.startsWith("video/")) {
		return "Vidéo ajoutée au projet.";
	}

	if (mimeType.startsWith("image/")) {
		return "Image ajoutée au projet.";
	}

	return "Média ajouté au projet.";
}

export function useScormStudioBridge(): void {
	const editor = useEditor();
	const applyInit = useScormStudioStore((state) => state.applyInit);
	const clearPendingTts = useScormStudioStore((state) => state.clearPendingTts);
	const clearPendingImage = useScormStudioStore((state) => state.clearPendingImage);
	const clearPendingMediaList = useScormStudioStore((state) => state.clearPendingMediaList);
	const clearPendingAi = useScormStudioStore((state) => state.clearPendingAi);
	const appendPendingAiDelta = useScormStudioStore((state) => state.appendPendingAiDelta);
	const resolvePendingMediaList = useScormStudioStore((state) => state.resolvePendingMediaList);
	const resolvePendingProjectsList = useScormStudioStore((state) => state.resolvePendingProjectsList);
	const clearPendingProjectsList = useScormStudioStore((state) => state.clearPendingProjectsList);
	const clearPendingProjectSave = useScormStudioStore((state) => state.clearPendingProjectSave);
	const clearPendingProjectLoad = useScormStudioStore((state) => state.clearPendingProjectLoad);
	const clearPendingTranscription = useScormStudioStore((state) => state.clearPendingTranscription);
	const setCloudSyncStatus = useScormStudioStore((state) => state.setCloudSyncStatus);
	const setCloudProjectMeta = useScormStudioStore((state) => state.setCloudProjectMeta);
	const setLastError = useScormStudioStore((state) => state.setLastError);
	const setLastImageError = useScormStudioStore((state) => state.setLastImageError);
	const setLastAiError = useScormStudioStore((state) => state.setLastAiError);
	const notifySequenceProgress = useScormStudioStore((state) => state.notifySequenceProgress);
	const clearPendingSequence = useScormStudioStore((state) => state.clearPendingSequence);
	const setProjectEclairsSpent = useScormStudioStore((state) => state.setProjectEclairsSpent);
	const parentOrigin = useScormStudioStore((state) => state.parentOrigin);
	const importAbortRef = useRef<AbortController | null>(null);
	const hasAnnouncedReadyRef = useRef(false);

	useEffect(() => {
		if (!isScormStudioEmbedded() || hasAnnouncedReadyRef.current) {
			return;
		}

		hasAnnouncedReadyRef.current = true;
		postToScormStudioParent({ type: MESSAGE_READY });
	}, []);

	useEffect(() => {
		if (!isScormStudioEmbedded()) {
			return;
		}

		const handleMessage = async (event: MessageEvent) => {
			if (event.source !== window.parent) {
				return;
			}

			if (!isAllowedParentOrigin({ origin: event.origin })) {
				return;
			}

			const message = parseScormStudioInboundMessage(event.data);

			if (!message) {
				return;
			}

			if (message.type === "scorm-studio:init") {
				applyInit(message.payload as ScormStudioInitPayload);
				return;
			}

			if (message.type === "scorm-studio:media-list" && message.requestId) {
				resolvePendingMediaList(
					message.requestId,
					message.payload as ScormStudioMediaListPayload,
				);
				return;
			}

			if (message.type === "scorm-studio:media-list-error" && message.requestId) {
				const errorPayload = message.payload as { message?: string };
				const errorMessage = errorPayload.message || "Impossible de charger la médiathèque.";
				clearPendingMediaList(message.requestId, new Error(errorMessage));
				return;
			}

			if (message.type === "scorm-studio:ai-delta" && message.requestId) {
				const deltaPayload = message.payload as { delta?: string };
				if (deltaPayload.delta) {
					appendPendingAiDelta(message.requestId, deltaPayload.delta);
				}

				return;
			}

			if (message.type === "scorm-studio:ai-response" && message.requestId) {
				const responsePayload = message.payload as {
					content?: string;
					conversationId?: string | null;
				};

				clearPendingAi(message.requestId, {
					content: responsePayload.content ?? "",
					conversationId: responsePayload.conversationId,
				});

				return;
			}

			if (message.type === "scorm-studio:ai-error" && message.requestId) {
				const errorPayload = message.payload as { message?: string };
				const errorMessage = errorPayload.message || "La génération IA a échoué.";
				setLastAiError(errorMessage);
				toast.error(errorMessage);
				clearPendingAi(message.requestId, undefined, new Error(errorMessage));

				return;
			}

			if (message.type === "scorm-studio:tts-error") {
				const errorPayload = message.payload as { message?: string };
				const errorMessage = errorPayload.message || "La génération audio a échoué.";
				setLastError(errorMessage);
				toast.error(errorMessage);

				if (message.requestId) {
					clearPendingTts(message.requestId, new Error(errorMessage));
				}

				return;
			}

			if (message.type === "scorm-studio:image-error") {
				const errorPayload = message.payload as { message?: string };
				const errorMessage = errorPayload.message || "La génération d'image a échoué.";
				setLastImageError(errorMessage);
				toast.error(errorMessage);

				if (message.requestId) {
					clearPendingImage(message.requestId, new Error(errorMessage));
				}

				return;
			}

			if (message.type === "scorm-studio:projects-list" && message.requestId) {
				resolvePendingProjectsList(
					message.requestId,
					message.payload as ScormStudioProjectsListPayload,
				);
				return;
			}

			if (message.type === "scorm-studio:projects-list-error" && message.requestId) {
				const errorPayload = message.payload as ScormStudioProjectErrorPayload;
				clearPendingProjectsList(
					message.requestId,
					new Error(errorPayload.message || "Impossible de charger les projets cloud."),
				);
				return;
			}

			if (message.type === "scorm-studio:projects-updated") {
				useScormStudioStore.getState().setOrgProjectsUpdatedAt(new Date().toISOString());
				return;
			}

			if (message.type === "scorm-studio:project-saved" && message.requestId) {
				const savedPayload = message.payload as ScormStudioProjectSavedPayload & {
					eclairsSpent?: number;
				};
				setCloudProjectMeta({
					cloudProjectId: savedPayload.project.id,
					cloudVisibility: savedPayload.project.visibility,
					lastCloudSyncAt: new Date().toISOString(),
					cloudSyncError: null,
				});
				setCloudSyncStatus("saved");
				clearPendingProjectSave(message.requestId, savedPayload);

				if (
					savedPayload.eclairsSpent != null &&
					savedPayload.project.opencut_id
				) {
					setProjectEclairsSpent(
						savedPayload.project.opencut_id,
						savedPayload.eclairsSpent,
					);
				}

				return;
			}

			if (message.type === "scorm-studio:project-save-error" && message.requestId) {
				const errorPayload = message.payload as ScormStudioProjectErrorPayload;
				const errorMessage = errorPayload.message || "Sauvegarde cloud impossible.";
				setCloudProjectMeta({ cloudSyncError: errorMessage });
				setCloudSyncStatus("error");
				clearPendingProjectSave(message.requestId, undefined, new Error(errorMessage));
				return;
			}

			if (message.type === "scorm-studio:project-loaded" && message.requestId) {
				clearPendingProjectLoad(
					message.requestId,
					message.payload as ScormStudioProjectLoadedPayload,
				);
				return;
			}

			if (message.type === "scorm-studio:project-load-error" && message.requestId) {
				const errorPayload = message.payload as ScormStudioProjectErrorPayload;
				clearPendingProjectLoad(
					message.requestId,
					undefined,
					new Error(errorPayload.message || "Chargement cloud impossible."),
				);
				return;
			}

			if (message.type === "scorm-studio:transcription-result" && message.requestId) {
				const payload = message.payload as { text?: string; words?: Array<{ text: string; start: number; end: number }> };
				clearPendingTranscription(message.requestId, { text: payload.text ?? "", words: payload.words ?? [] });
				return;
			}

			if (message.type === "scorm-studio:transcription-error" && message.requestId) {
				const payload = message.payload as { message?: string };
				const errorMessage = payload.message || "La transcription a échoué.";
				clearPendingTranscription(message.requestId, undefined, new Error(errorMessage));
				return;
			}

			if (message.type === "scorm-studio:sequence-progress" && message.requestId) {
				const p = message.payload as ScormStudioSequenceProgressPayload;
				notifySequenceProgress(message.requestId, p.step, p.total, p.message);
				return;
			}

			if (message.type === "scorm-studio:sequence-complete" && message.requestId) {
				clearPendingSequence(message.requestId);
				return;
			}

			if (message.type === "scorm-studio:sequence-error" && message.requestId) {
				const e = message.payload as ScormStudioSequenceErrorPayload;
				clearPendingSequence(message.requestId, new Error(e.message || "Génération échouée."));
				return;
			}

			if (message.type === "scorm-studio:import-error") {
				const errorPayload = message.payload as { message?: string; mediaId?: number };
				const errorMessage = errorPayload.message || "Import impossible.";
				setLastError(errorMessage);
				toast.error(errorMessage);

				return;
			}

			if (message.type === "scorm-studio:editor-action") {
				const payload = message.payload as { action?: string };

				if (payload.action === "undo") {
					editor.command.undo();
				} else if (payload.action === "redo") {
					editor.command.redo();
				}

				return;
			}

			if (message.type === "scorm-studio:project-eclairs-spent") {
				const payload = message.payload as {
					opencutId?: string;
					eclairsSpent?: number;
				};

				if (payload.opencutId && typeof payload.eclairsSpent === "number") {
					setProjectEclairsSpent(payload.opencutId, payload.eclairsSpent);
				}

				return;
			}

			if (message.type === "scorm-studio:import-media") {
				const payload = message.payload as ScormStudioImportMediaPayload;

				// #region agent log
				const importDebugId = `${payload.fileName ?? "media"}-${Date.now()}`;
				fetch("http://127.0.0.1:7694/ingest/96433fc9-3c32-4ee7-b3e7-f6f543dc4c02", {
					method: "POST",
					headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "9b7b83" },
					body: JSON.stringify({
						sessionId: "9b7b83",
						location: "scorm-studio-bridge.ts:import-media:start",
						message: "import-media received",
						data: {
							importDebugId,
							fileName: payload.fileName,
							mimeType: payload.mimeType,
							startAtSeconds: payload.startAtSeconds,
							hadPendingAbort: importAbortRef.current !== null,
						},
						timestamp: Date.now(),
						hypothesisId: "H1",
					}),
				}).catch(() => {});
				// #endregion

				importAbortRef.current?.abort();
				const importController = new AbortController();
				importAbortRef.current = importController;

				try {
					await importMediaIntoProject({
						editor,
						payload,
						signal: importController.signal,
					});

					if (importController.signal.aborted) {
						// #region agent log
						fetch("http://127.0.0.1:7694/ingest/96433fc9-3c32-4ee7-b3e7-f6f543dc4c02", {
							method: "POST",
							headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "9b7b83" },
							body: JSON.stringify({
								sessionId: "9b7b83",
								location: "scorm-studio-bridge.ts:import-media:aborted",
								message: "import aborted before completion",
								data: { importDebugId, fileName: payload.fileName },
								timestamp: Date.now(),
								hypothesisId: "H1",
							}),
						}).catch(() => {});
						// #endregion
						return;
					}

					// #region agent log
					fetch("http://127.0.0.1:7694/ingest/96433fc9-3c32-4ee7-b3e7-f6f543dc4c02", {
						method: "POST",
						headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "9b7b83" },
						body: JSON.stringify({
							sessionId: "9b7b83",
							location: "scorm-studio-bridge.ts:import-media:success",
							message: "import completed",
							data: {
								importDebugId,
								fileName: payload.fileName,
								startAtSeconds: payload.startAtSeconds,
							},
							timestamp: Date.now(),
							hypothesisId: "H1",
						}),
					}).catch(() => {});
					// #endregion

					toast.success(importSuccessMessage(payload.mimeType));

					if (message.requestId) {
						clearPendingTts(message.requestId);
						clearPendingImage(message.requestId);
					}

					if (payload.mediaId != null) {
						postToScormStudioParent(
							{ type: MESSAGE_SUCCESS, mediaId: payload.mediaId },
							parentOrigin ?? undefined,
						);
					}
				} catch (error) {
					if (
						error instanceof DOMException &&
						error.name === "AbortError"
					) {
						return;
					}

					const errorMessage =
						error instanceof Error ? error.message : "Import impossible.";
					setLastError(errorMessage);
					toast.error(errorMessage);

					if (message.requestId) {
						clearPendingTts(message.requestId, new Error(errorMessage));
						clearPendingImage(message.requestId, new Error(errorMessage));
					}

					if (payload.mediaId != null) {
						postToScormStudioParent(
							{
								type: MESSAGE_ERROR,
								mediaId: payload.mediaId,
								message: errorMessage,
							},
							parentOrigin ?? undefined,
						);
					}
				}
			}
		};

		window.addEventListener("message", handleMessage);

		return () => {
			importAbortRef.current?.abort();
			importAbortRef.current = null;
			window.removeEventListener("message", handleMessage);
		};
	}, [
		applyInit,
		appendPendingAiDelta,
		clearPendingAi,
		clearPendingImage,
		clearPendingMediaList,
		clearPendingProjectLoad,
		clearPendingProjectSave,
		clearPendingProjectsList,
		clearPendingTranscription,
		clearPendingTts,
		editor,
		parentOrigin,
		resolvePendingMediaList,
		resolvePendingProjectsList,
		notifySequenceProgress,
		clearPendingSequence,
		setProjectEclairsSpent,
		setCloudProjectMeta,
		setCloudSyncStatus,
		setLastAiError,
		setLastError,
		setLastImageError,
	]);
}

export async function requestScormStudioGenerateImage(
	payload: ScormStudioGenerateImagePayload,
): Promise<void> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Génération d'images disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingImage, setGeneratingImage } =
		useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("image");

	setGeneratingImage(true);

	const promise = new Promise<void>((resolve, reject) => {
		registerPendingImage({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:generate-image",
			requestId,
			payload: {
				...payload,
				opencutId:
					payload.opencutId ??
					resolveActiveOpenCutProjectId(
						EditorCore.getInstance(),
					) ??
					undefined,
			},
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingImage(
			requestId,
			new Error("Délai dépassé. Réessayez."),
		);
	}, 120_000);

	try {
		await promise;
	} finally {
		window.clearTimeout(timeout);
		useScormStudioStore.getState().setGeneratingImage(false);
	}
}

export async function requestScormStudioAi({
	message,
	courseId,
	conversationId,
	context = "course",
	editorContext,
	onDelta,
}: ScormStudioAiRequestPayload & {
	onDelta?: (delta: string) => void;
}): Promise<{ content: string; conversationId?: string | null }> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Assistant IA disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingAi, setAiLoading } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("ai");

	setAiLoading(true);

	const promise = new Promise<{ content: string; conversationId?: string | null }>(
		(resolve, reject) => {
			registerPendingAi({ requestId, onDelta, resolve, reject });
		},
	);

	postToScormStudioParent(
		{
			type: "scorm-studio:ai-request",
			requestId,
			payload: {
				message,
				courseId,
				conversationId,
				context,
				opencutId:
					resolveActiveOpenCutProjectId(
						EditorCore.getInstance(),
					) ?? undefined,
				...(editorContext ? { editorContext } : {}),
			},
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingAi(
			requestId,
			undefined,
			new Error("Délai dépassé. Réessayez."),
		);
	}, 180_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
		useScormStudioStore.getState().setAiLoading(false);
	}
}

export async function requestScormStudioTts(
	payload: ScormStudioGenerateTtsPayload,
): Promise<void> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Génération vocale disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingTts, setGenerating } =
		useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("tts");

	setGenerating(true);

	const promise = new Promise<void>((resolve, reject) => {
		registerPendingTts({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:generate-tts",
			requestId,
			payload: {
				...payload,
				opencutId:
					payload.opencutId ??
					resolveActiveOpenCutProjectId(
						EditorCore.getInstance(),
					) ??
					undefined,
			},
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingTts(
			requestId,
			new Error("Délai dépassé. Réessayez."),
		);
	}, 120_000);

	try {
		await promise;
	} finally {
		window.clearTimeout(timeout);
		useScormStudioStore.getState().setGenerating(false);
	}
}

export async function requestScormStudioMediaList(
	payload: ScormStudioListMediaPayload,
): Promise<ScormStudioMediaListPayload> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Médiathèque disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingMediaList } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("media");

	const promise = new Promise<ScormStudioMediaListPayload>((resolve, reject) => {
		registerPendingMediaList({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:list-media",
			requestId,
			payload,
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingMediaList(
			requestId,
			new Error("Délai dépassé. Réessayez."),
		);
	}, 30_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function requestScormStudioImportLibraryMedia(
	payload: ScormStudioImportLibraryMediaPayload,
): Promise<void> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Import médiathèque disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	postToScormStudioParent(
		{
			type: "scorm-studio:import-library-media",
			payload: {
				...payload,
				addToTimeline: payload.addToTimeline ?? false,
			},
		},
		parentOrigin,
	);
}

export async function requestScormStudioTranscribeAudio(
	payload: ScormStudioTranscribeAudioPayload,
): Promise<{ text: string; words: Array<{ text: string; start: number; end: number }> }> {
	if (!isScormStudioEmbedded()) {
		throw new Error("La transcription est disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingTranscription } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("transcription");

	const promise = new Promise<{ text: string; words: Array<{ text: string; start: number; end: number }> }>(
		(resolve, reject) => {
			registerPendingTranscription({ requestId, resolve, reject });
		},
	);

	window.parent.postMessage(
		{
			type: "scorm-studio:transcribe-audio",
			requestId,
			payload: {
				buffer: payload.buffer,
				mimeType: payload.mimeType,
				fileName: payload.fileName,
				language: payload.language,
			},
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingTranscription(
			requestId,
			undefined,
			new Error("Délai dépassé. Réessayez."),
		);
	}, 120_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function requestScormStudioGenerateSequence(
	payload: ScormStudioGenerateSequencePayload,
	onProgress?: (step: number, total: number, message: string) => void,
): Promise<void> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Génération de séquence disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingSequence, setGeneratingSequence } =
		useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours… Réessayez dans un instant.");
	}

	const requestId = createRequestId("seq");
	setGeneratingSequence(true);

	const promise = new Promise<void>((resolve, reject) => {
		registerPendingSequence({ requestId, onProgress, resolve, reject });
	});

	postToScormStudioParent({ type: "scorm-studio:generate-sequence", requestId, payload }, parentOrigin);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingSequence(requestId, new Error("Délai dépassé. Réessayez."));
	}, 300_000);

	try {
		await promise;
	} finally {
		window.clearTimeout(timeout);
		useScormStudioStore.getState().setGeneratingSequence(false);
	}
}
