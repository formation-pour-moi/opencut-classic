"use client";

// scorm-studio-embed: persistance locale + sérialisation cloud des transcriptions audio

import type { ScormStudioTranscriptionWord } from "@/integrations/scorm-studio-types";
import type { TranscriptionEntry } from "@/integrations/scorm-studio-store";
import { IndexedDBAdapter } from "@/services/storage/indexeddb-adapter";

export type PersistedTranscriptionEntry = {
	status: "done";
	text: string;
	words: ScormStudioTranscriptionWord[];
};

export type ScormStudioProjectExtras = {
	transcriptions: Record<string, PersistedTranscriptionEntry>;
};

type TranscriptionCacheRecord = {
	projectId: string;
	transcriptions: Record<string, PersistedTranscriptionEntry>;
};

const CACHE_DB = "scorm-studio-transcriptions";
const CACHE_STORE = "transcriptions";

const cacheAdapter = new IndexedDBAdapter<Omit<TranscriptionCacheRecord, "projectId">>({
	dbName: CACHE_DB,
	storeName: CACHE_STORE,
	version: 1,
});

export function extractPersistableTranscriptions(
	entries: Record<string, TranscriptionEntry>,
): Record<string, PersistedTranscriptionEntry> {
	const result: Record<string, PersistedTranscriptionEntry> = {};

	for (const [mediaId, entry] of Object.entries(entries)) {
		if (entry.status === "done") {
			result[mediaId] = entry;
		}
	}

	return result;
}

export function readScormStudioExtras(
	projectData: Record<string, unknown>,
): ScormStudioProjectExtras | null {
	const raw = projectData.scormStudio;

	if (typeof raw !== "object" || raw === null) {
		return null;
	}

	const transcriptions = (raw as ScormStudioProjectExtras).transcriptions;

	if (typeof transcriptions !== "object" || transcriptions === null) {
		return null;
	}

	const parsed: Record<string, PersistedTranscriptionEntry> = {};

	for (const [mediaId, entry] of Object.entries(transcriptions)) {
		if (
			typeof entry !== "object" ||
			entry === null ||
			entry.status !== "done" ||
			typeof entry.text !== "string" ||
			!Array.isArray(entry.words)
		) {
			continue;
		}

		parsed[mediaId] = {
			status: "done",
			text: entry.text,
			words: entry.words.filter(
				(word): word is ScormStudioTranscriptionWord =>
					typeof word === "object" &&
					word !== null &&
					typeof word.text === "string" &&
					typeof word.start === "number" &&
					typeof word.end === "number",
			),
		};
	}

	return { transcriptions: parsed };
}

export function mergeScormStudioExtras({
	projectData,
	extras,
}: {
	projectData: Record<string, unknown>;
	extras: ScormStudioProjectExtras | null;
}): Record<string, unknown> {
	if (!extras || Object.keys(extras.transcriptions).length === 0) {
		return projectData;
	}

	return {
		...projectData,
		scormStudio: extras,
	};
}

export async function loadLocalTranscriptionCache(
	projectId: string,
): Promise<Record<string, PersistedTranscriptionEntry>> {
	const record = await cacheAdapter.get(projectId);

	if (!record || typeof record.transcriptions !== "object" || record.transcriptions === null) {
		return {};
	}

	return record.transcriptions;
}

export async function saveLocalTranscriptionCache({
	projectId,
	transcriptions,
}: {
	projectId: string;
	transcriptions: Record<string, PersistedTranscriptionEntry>;
}): Promise<void> {
	if (Object.keys(transcriptions).length === 0) {
		return;
	}

	await cacheAdapter.set({
		key: projectId,
		value: { transcriptions },
	});
}
