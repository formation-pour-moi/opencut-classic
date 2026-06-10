"use client";

// scorm-studio-embed: synchronisation cloud des projets OpenCut

import type { EditorCore } from "@/core";
import type { TProject } from "@/project/types";
import { mediaTimeFromSeconds } from "@/wasm";
import {
	isScormStudioEmbedded,
	postToScormStudioParent,
	type ScormStudioListProjectsPayload,
	type ScormStudioLoadProjectPayload,
	type ScormStudioProjectLoadedPayload,
	type ScormStudioProjectSavedPayload,
	type ScormStudioProjectsListPayload,
	type ScormStudioSaveProjectPayload,
} from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { resolveSessionProjectEclairsSpent } from "@/integrations/scorm-studio-opencut-context";
import {
	extractPersistableTranscriptions,
	mergeScormStudioExtras,
	readScormStudioExtras,
	saveLocalTranscriptionCache,
} from "@/integrations/scorm-studio-transcription-cache";
import { storageService } from "@/services/storage/service";
import type { SerializedProject } from "@/services/storage/types";
import { getProjectDurationFromScenes } from "@/timeline/scenes";
import type { SceneTracks } from "@/timeline";

const AUTO_SYNC_DEBOUNCE_MS = 5_000;

function createRequestId(prefix: string): string {
	return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function stripAudioBuffers({ tracks }: { tracks: SceneTracks }): SceneTracks {
	return {
		...tracks,
		audio: tracks.audio.map((track) => ({
			...track,
			elements: track.elements.map((element) => {
				const { buffer: _buffer, ...rest } = element;
				return rest;
			}),
		})),
	};
}

export function serializeProjectForCloud({ project }: { project: TProject }): Record<string, unknown> {
	const duration =
		project.metadata.duration ?? getProjectDurationFromScenes({ scenes: project.scenes });

	const serialized: SerializedProject = {
		metadata: {
			id: project.metadata.id,
			name: project.metadata.name,
			thumbnail: project.metadata.thumbnail,
			duration,
			createdAt: project.metadata.createdAt.toISOString(),
			updatedAt: project.metadata.updatedAt.toISOString(),
		},
		scenes: project.scenes.map((scene) => ({
			id: scene.id,
			name: scene.name,
			isMain: scene.isMain,
			tracks: stripAudioBuffers({ tracks: scene.tracks }),
			bookmarks: scene.bookmarks,
			createdAt: scene.createdAt.toISOString(),
			updatedAt: scene.updatedAt.toISOString(),
		})),
		currentSceneId: project.currentSceneId,
		settings: project.settings,
		version: project.version,
		timelineViewState: project.timelineViewState,
	};

	const persistable = extractPersistableTranscriptions(
		useScormStudioStore.getState().transcriptions,
	);

	return mergeScormStudioExtras({
		projectData: serialized as unknown as Record<string, unknown>,
		extras:
			Object.keys(persistable).length > 0 ? { transcriptions: persistable } : null,
	});
}

function deserializeCloudProjectData(
	projectData: Record<string, unknown>,
): TProject {
	const metadata = projectData.metadata as Record<string, unknown>;
	const scenesRaw = (projectData.scenes as Array<Record<string, unknown>>) ?? [];

	const scenes = scenesRaw.map((scene) => ({
		id: scene.id as string,
		name: scene.name as string,
		isMain: Boolean(scene.isMain),
		tracks: scene.tracks as SceneTracks,
		bookmarks: scene.bookmarks as TProject["scenes"][number]["bookmarks"],
		createdAt: new Date(scene.createdAt as string),
		updatedAt: new Date(scene.updatedAt as string),
	}));

	return {
		metadata: {
			id: metadata.id as string,
			name: metadata.name as string,
			thumbnail: metadata.thumbnail as string | undefined,
			duration: mediaTimeFromSeconds({ seconds: (metadata.duration as number | undefined) ?? 0 }),
			createdAt: new Date(metadata.createdAt as string),
			updatedAt: new Date(metadata.updatedAt as string),
		},
		scenes,
		currentSceneId: (projectData.currentSceneId as string) ?? "",
		settings: projectData.settings as TProject["settings"],
		version: projectData.version as number,
		timelineViewState: projectData.timelineViewState as TProject["timelineViewState"],
	};
}

export async function requestScormStudioSaveProject(
	payload: ScormStudioSaveProjectPayload,
): Promise<ScormStudioProjectSavedPayload> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Sauvegarde cloud disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingProjectSave, setCloudSyncStatus } =
		useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours…");
	}

	const requestId = createRequestId("save-project");

	setCloudSyncStatus("syncing");

	const promise = new Promise<ScormStudioProjectSavedPayload>((resolve, reject) => {
		registerPendingProjectSave({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:save-project",
			requestId,
			payload: {
				...payload,
				session_eclairs_spent: resolveSessionProjectEclairsSpent(
					payload.opencut_id,
				),
			},
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingProjectSave(
			requestId,
			undefined,
			new Error("Délai dépassé lors de la sauvegarde cloud."),
		);
	}, 60_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function requestScormStudioListProjects(
	payload: ScormStudioListProjectsPayload = {},
): Promise<ScormStudioProjectsListPayload> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Projets cloud disponibles uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingProjectsList } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours…");
	}

	const requestId = createRequestId("list-projects");

	const promise = new Promise<ScormStudioProjectsListPayload>((resolve, reject) => {
		registerPendingProjectsList({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:list-projects",
			requestId,
			payload,
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingProjectsList(
			requestId,
			new Error("Délai dépassé lors du chargement des projets."),
		);
	}, 30_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function requestScormStudioLoadProject(
	payload: ScormStudioLoadProjectPayload,
): Promise<ScormStudioProjectLoadedPayload> {
	if (!isScormStudioEmbedded()) {
		throw new Error("Chargement cloud disponible uniquement dans SCORM Studio.");
	}

	const { parentOrigin, registerPendingProjectLoad } = useScormStudioStore.getState();

	if (!parentOrigin) {
		throw new Error("Connexion à SCORM Studio en cours…");
	}

	const requestId = createRequestId("load-project");

	const promise = new Promise<ScormStudioProjectLoadedPayload>((resolve, reject) => {
		registerPendingProjectLoad({ requestId, resolve, reject });
	});

	postToScormStudioParent(
		{
			type: "scorm-studio:load-project",
			requestId,
			payload,
		},
		parentOrigin,
	);

	const timeout = window.setTimeout(() => {
		useScormStudioStore.getState().clearPendingProjectLoad(
			requestId,
			undefined,
			new Error("Délai dépassé lors du chargement du projet."),
		);
	}, 60_000);

	try {
		return await promise;
	} finally {
		window.clearTimeout(timeout);
	}
}

export async function importCloudProjectIntoLocal({
	projectData,
}: {
	projectData: Record<string, unknown>;
}): Promise<string> {
	const project = deserializeCloudProjectData(projectData);
	await storageService.saveProject({ project });

	const extras = readScormStudioExtras(projectData);

	if (extras && Object.keys(extras.transcriptions).length > 0) {
		await saveLocalTranscriptionCache({
			projectId: project.metadata.id,
			transcriptions: extras.transcriptions,
		});
		useScormStudioStore.getState().hydrateTranscriptions(extras.transcriptions);
	}

	return project.metadata.id;
}

let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let autoSyncInFlight = false;

export function scheduleScormStudioCloudSync({ editor }: { editor: EditorCore }): void {
	if (!isScormStudioEmbedded()) {
		return;
	}

	if (autoSyncTimer) {
		clearTimeout(autoSyncTimer);
	}

	autoSyncTimer = setTimeout(() => {
		void flushScormStudioCloudSync({ editor });
	}, AUTO_SYNC_DEBOUNCE_MS);
}

export async function flushScormStudioCloudSync({
	editor,
}: {
	editor: EditorCore;
}): Promise<void> {
	if (!isScormStudioEmbedded() || autoSyncInFlight) {
		return;
	}

	const activeProject = editor.project.getActiveOrNull();

	if (!activeProject) {
		return;
	}

	autoSyncInFlight = true;

	const { defaultCourseId, cloudVisibility, setCloudSyncStatus, setCloudProjectMeta } =
		useScormStudioStore.getState();

	try {
		setCloudSyncStatus("syncing");

		const projectData = serializeProjectForCloud({ project: activeProject });

		const result = await requestScormStudioSaveProject({
			name: activeProject.metadata.name,
			opencut_id: activeProject.metadata.id,
			course_id: defaultCourseId,
			project_data: projectData,
			thumbnail: activeProject.metadata.thumbnail ?? null,
			visibility: cloudVisibility,
		});

		setCloudProjectMeta({
			cloudProjectId: result.project.id,
			cloudVisibility: result.project.visibility,
			lastCloudSyncAt: new Date().toISOString(),
			cloudSyncError: null,
		});
		setCloudSyncStatus("saved");
	} catch (error) {
		const message =
			error instanceof Error ? error.message : "Échec de la synchronisation cloud.";
		setCloudProjectMeta({ cloudSyncError: message });
		setCloudSyncStatus("error");
	} finally {
		autoSyncInFlight = false;
	}
}

export async function saveActiveProjectToCloud({
	editor,
}: {
	editor: EditorCore;
}): Promise<void> {
	await editor.project.saveCurrentProject();
	await flushScormStudioCloudSync({ editor });
}

export function notifyScormStudioCloudSave({ editor }: { editor: EditorCore }): void {
	scheduleScormStudioCloudSync({ editor });
}
