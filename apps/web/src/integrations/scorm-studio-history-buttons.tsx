"use client";

// scorm-studio-embed: boutons Annuler / Rétablir dans l'en-tête éditeur

import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { ArrowTurnBackwardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "@/utils/ui";

export function ScormStudioHistoryButtons() {
	const editor = useEditor();
	const canUndo = useEditor((instance) => instance.command.canUndo());
	const canRedo = useEditor((instance) => instance.command.canRedo());

	return (
		<div className="flex items-center gap-0.5 border-l border-border pl-1.5 ml-1.5">
			<Button
				variant="ghost"
				size="icon"
				className="size-8"
				disabled={!canUndo}
				title="Annuler (Ctrl+Z)"
				aria-label="Annuler"
				onClick={() => {
					editor.command.undo();
				}}
			>
				<HugeiconsIcon icon={ArrowTurnBackwardIcon} className="size-4" />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				className="size-8"
				disabled={!canRedo}
				title="Rétablir (Ctrl+Shift+Z)"
				aria-label="Rétablir"
				onClick={() => {
					editor.command.redo();
				}}
			>
				<HugeiconsIcon
					icon={ArrowTurnBackwardIcon}
					className={cn("size-4 scale-x-[-1]")}
				/>
			</Button>
		</div>
	);
}
