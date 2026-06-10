// scorm-studio-embed: identifiant du projet OpenCut actif

import type { EditorCore } from "@/core";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";

export function resolveActiveOpenCutProjectId(
	editor: EditorCore,
): string | null {
	return editor.project.getActiveOrNull()?.metadata.id ?? null;
}

export function resolveSessionProjectEclairsSpent(
	opencutId: string | null,
): number {
	if (!opencutId) {
		return 0;
	}

	return useScormStudioStore.getState().projectEclairsSpent[opencutId] ?? 0;
}
