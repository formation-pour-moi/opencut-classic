"use client";

// scorm-studio-embed: indicateur de synchronisation cloud dans l'éditeur

import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useEditor } from "@/editor/use-editor";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import {
	flushScormStudioCloudSync,
	saveActiveProjectToCloud,
} from "@/integrations/scorm-studio-cloud-sync";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { HugeiconsIcon } from "@hugeicons/react";
import { CloudIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";

function statusLabel(status: string): string {
	switch (status) {
		case "syncing":
			return "Synchronisation…";
		case "saved":
			return "Sauvegardé";
		case "error":
			return "Erreur sync";
		default:
			return "Cloud";
	}
}

export function CloudSyncIndicator() {
	const editor = useEditor();
	const isEmbedded = isScormStudioEmbedded();
	const cloudSyncStatus = useScormStudioStore((state) => state.cloudSyncStatus);
	const cloudVisibility = useScormStudioStore((state) => state.cloudVisibility);
	const setCloudProjectMeta = useScormStudioStore((state) => state.setCloudProjectMeta);

	if (!isEmbedded) {
		return null;
	}

	const handleSaveNow = async () => {
		try {
			await saveActiveProjectToCloud({ editor });
			toast.success("Projet sauvegardé sur SCORM Studio.");
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Sauvegarde cloud impossible.",
			);
		}
	};

	const handleVisibilityChange = async (visibility: "private" | "organization") => {
		setCloudProjectMeta({ cloudVisibility: visibility });

		try {
			await flushScormStudioCloudSync({ editor });
			toast.success(
				visibility === "organization"
					? "Projet partagé avec l'organisation."
					: "Projet visible uniquement par vous.",
			);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Mise à jour impossible.",
			);
		}
	};

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" size="sm" className="gap-1.5">
					<HugeiconsIcon
						icon={CloudIcon}
						className={cloudSyncStatus === "syncing" ? "animate-pulse" : ""}
					/>
					<span className="hidden sm:inline">{statusLabel(cloudSyncStatus)}</span>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-56">
				<DropdownMenuItem onClick={() => void handleSaveNow()}>
					Sauvegarder maintenant
				</DropdownMenuItem>
				<DropdownMenuItem
					onClick={() => void handleVisibilityChange("private")}
					disabled={cloudVisibility === "private"}
				>
					Visibilité : privé
				</DropdownMenuItem>
				<DropdownMenuItem
					onClick={() => void handleVisibilityChange("organization")}
					disabled={cloudVisibility === "organization"}
				>
					Visibilité : organisation
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
