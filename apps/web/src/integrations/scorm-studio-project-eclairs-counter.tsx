"use client";

// scorm-studio-embed: compteur d'éclairs consommés sur le projet vidéo

import { useEffect } from "react";
import { useEditor } from "@/editor/use-editor";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	resolveActiveOpenCutProjectId,
} from "@/integrations/scorm-studio-opencut-context";
import { requestScormStudioProjectEclairsSpent } from "@/integrations/scorm-studio-project-eclairs";

export function ScormStudioProjectEclairsCounter() {
	const opencutId = useEditor((editor) => resolveActiveOpenCutProjectId(editor));
	const eclairsSpent = useScormStudioStore((state) =>
		opencutId ? (state.projectEclairsSpent[opencutId] ?? null) : null,
	);

	useEffect(() => {
		if (!isScormStudioEmbedded() || !opencutId) {
			return;
		}

		void requestScormStudioProjectEclairsSpent({ opencutId });
	}, [opencutId]);

	if (!isScormStudioEmbedded() || !opencutId || eclairsSpent === null) {
		return null;
	}

	return (
		<div
			className="flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
			title="Éclairs consommés sur ce projet (actions IA payantes)"
		>
			<span aria-hidden="true">⚡</span>
			<span>{eclairsSpent.toLocaleString("fr-FR")}</span>
		</div>
	);
}
