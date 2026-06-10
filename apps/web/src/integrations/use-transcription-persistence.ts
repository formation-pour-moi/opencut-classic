"use client";

// scorm-studio-embed: restaure et sauvegarde les transcriptions audio par projet

import { useEffect, useRef } from "react";
import { useEditor } from "@/editor/use-editor";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	extractPersistableTranscriptions,
	loadLocalTranscriptionCache,
	saveLocalTranscriptionCache,
} from "@/integrations/scorm-studio-transcription-cache";
import { notifyScormStudioCloudSave } from "@/integrations/scorm-studio-cloud-sync";

const SAVE_DEBOUNCE_MS = 1_000;

export function useTranscriptionPersistence(projectId: string): void {
	if (!isScormStudioEmbedded()) {
		return;
	}

	// eslint-disable-next-line react-hooks/rules-of-hooks
	const editor = useEditor();
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const transcriptions = useScormStudioStore((state) => state.transcriptions);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const hydrateTranscriptions = useScormStudioStore((state) => state.hydrateTranscriptions);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const clearTranscriptions = useScormStudioStore((state) => state.clearTranscriptions);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const setTranscriptionCacheHydrated = useScormStudioStore(
		(state) => state.setTranscriptionCacheHydrated,
	);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const loadedProjectRef = useRef<string | null>(null);

	// eslint-disable-next-line react-hooks/rules-of-hooks
	useEffect(() => {
		let cancelled = false;

		if (loadedProjectRef.current === projectId) {
			return;
		}

		loadedProjectRef.current = projectId;
		clearTranscriptions();

		void (async () => {
			try {
				const cached = await loadLocalTranscriptionCache(projectId);

				if (cancelled) {
					return;
				}

				if (Object.keys(cached).length > 0) {
					hydrateTranscriptions(cached);
				}
			} finally {
				if (!cancelled) {
					setTranscriptionCacheHydrated(true);
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [projectId, clearTranscriptions, hydrateTranscriptions, setTranscriptionCacheHydrated]);

	// eslint-disable-next-line react-hooks/rules-of-hooks
	useEffect(() => {
		const persistable = extractPersistableTranscriptions(transcriptions);

		if (Object.keys(persistable).length === 0) {
			return;
		}

		if (saveTimerRef.current) {
			clearTimeout(saveTimerRef.current);
		}

		saveTimerRef.current = setTimeout(() => {
			void saveLocalTranscriptionCache({ projectId, transcriptions: persistable }).then(() => {
				notifyScormStudioCloudSave({ editor });
			});
		}, SAVE_DEBOUNCE_MS);

		return () => {
			if (saveTimerRef.current) {
				clearTimeout(saveTimerRef.current);
			}
		};
	}, [editor, projectId, transcriptions]);
}
