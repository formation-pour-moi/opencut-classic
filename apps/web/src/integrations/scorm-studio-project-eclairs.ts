// scorm-studio-embed: requête du total d'éclairs consommés sur le projet

import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	isScormStudioEmbedded,
	postToScormStudioParent,
} from "@/integrations/scorm-studio-types";

export function requestScormStudioProjectEclairsSpent({
	opencutId,
}: {
	opencutId: string;
}): void {
	if (!isScormStudioEmbedded()) {
		return;
	}

	const { parentOrigin } = useScormStudioStore.getState();

	if (!parentOrigin) {
		return;
	}

	postToScormStudioParent(
		{
			type: "scorm-studio:get-project-eclairs-spent",
			payload: { opencutId },
		},
		parentOrigin,
	);
}
