"use client";

// scorm-studio-embed: panneau génération d'images Gemini

import { useEffect, useMemo, useState } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { requestScormStudioGenerateImage } from "@/integrations/scorm-studio-bridge";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { cn } from "@/utils/ui";
import { Image02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function ImageGeneratorView() {
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const imageGeneration = useScormStudioStore((state) => state.imageGeneration);
	const courses = useScormStudioStore((state) => state.courses);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);
	const isGeneratingImage = useScormStudioStore((state) => state.isGeneratingImage);
	const lastImageError = useScormStudioStore((state) => state.lastImageError);
	const setLastImageError = useScormStudioStore((state) => state.setLastImageError);

	const [prompt, setPrompt] = useState("");
	const [size, setSize] = useState("1:1");
	const [quality, setQuality] = useState("medium");
	const [courseId, setCourseId] = useState<string>("");

	useEffect(() => {
		if (imageGeneration?.default_size) {
			setSize(imageGeneration.default_size);
		}

		if (imageGeneration?.default_quality) {
			setQuality(imageGeneration.default_quality);
		}
	}, [imageGeneration?.default_quality, imageGeneration?.default_size]);

	useEffect(() => {
		if (defaultCourseId) {
			setCourseId(String(defaultCourseId));
		} else if (courses[0]?.id) {
			setCourseId(String(courses[0].id));
		}
	}, [courses, defaultCourseId]);

	const selectedQuality = useMemo(
		() => imageGeneration?.qualities?.find((item) => item.id === quality) ?? null,
		[imageGeneration?.qualities, quality],
	);

	const eclairsCost = selectedQuality?.eclairs_cost ?? imageGeneration?.default_eclairs_cost ?? 150;

	const canGenerate = useMemo(() => {
		return (
			isEmbedded &&
			isReady &&
			imageGeneration?.configured !== false &&
			prompt.trim().length >= 3 &&
			courseId !== "" &&
			courses.length > 0 &&
			!isGeneratingImage
		);
	}, [courseId, imageGeneration?.configured, isEmbedded, isGeneratingImage, isReady, prompt, courses.length]);

	async function handleGenerate() {
		if (!canGenerate) {
			return;
		}

		setLastImageError(null);

		try {
			await requestScormStudioGenerateImage({
				prompt: prompt.trim(),
				size,
				quality,
				courseId: Number(courseId),
				addToTimeline: true,
			});
			setPrompt("");
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "La génération d'image a échoué.";
			setLastImageError(message);
		}
	}

	return (
		<PanelView title="Images IA" contentClassName="pb-4">
			<div className="flex flex-col gap-4">
				{!isEmbedded ? (
					<EmptyState message="Le générateur d'images est disponible depuis SCORM Studio (Montage vidéo)." />
				) : !isReady ? (
					<EmptyState message="Connexion à SCORM Studio…" />
				) : imageGeneration?.configured === false ? (
					<EmptyState message="Gemini n'est pas configuré (GEMINI_API_KEY)." />
				) : courses.length === 0 ? (
					<EmptyState message="Créez une formation pour enregistrer les images dans la médiathèque." />
				) : (
					<>
						{courses.length > 1 ? (
							<div className="flex flex-col gap-1.5">
								<label className="text-muted-foreground text-xs font-medium">
									Formation (médiathèque)
								</label>
								<Select value={courseId} onValueChange={setCourseId}>
									<SelectTrigger className="w-full">
										<SelectValue placeholder="Choisir une formation" />
									</SelectTrigger>
									<SelectContent>
										{courses.map((course) => (
											<SelectItem key={course.id} value={String(course.id)}>
												{course.title}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						) : null}

						<div className="flex flex-col gap-1.5">
							<label className="text-muted-foreground text-xs font-medium">Description</label>
							<Textarea
								value={prompt}
								onChange={(event) => setPrompt(event.target.value)}
								placeholder="Décrivez l'image à générer…"
								rows={5}
								className="min-h-24 resize-y"
								disabled={isGeneratingImage}
							/>
						</div>

						<div className="grid grid-cols-2 gap-2">
							<div className="flex flex-col gap-1.5">
								<label className="text-muted-foreground text-xs font-medium">Format</label>
								<Select value={size} onValueChange={setSize}>
									<SelectTrigger className="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{(imageGeneration?.sizes ?? []).map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>

							<div className="flex flex-col gap-1.5">
								<label className="text-muted-foreground text-xs font-medium">Qualité</label>
								<Select value={quality} onValueChange={setQuality}>
									<SelectTrigger className="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{(imageGeneration?.qualities ?? []).map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.label} — {item.eclairs_cost} ⚡
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>

						<p className="text-muted-foreground text-[11px]">
							Coût : {eclairsCost} ⚡ · Gemini
						</p>

						{lastImageError ? (
							<p className="text-destructive text-xs leading-relaxed">{lastImageError}</p>
						) : null}

						<Button
							type="button"
							className="h-9 w-full gap-2 text-xs"
							disabled={!canGenerate}
							onClick={() => void handleGenerate()}
						>
							<HugeiconsIcon
								icon={Image02Icon}
								className={cn("size-4", isGeneratingImage && "animate-pulse")}
							/>
							{isGeneratingImage ? "Génération…" : "Générer l'image"}
						</Button>
					</>
				)}
			</div>
		</PanelView>
	);
}

function EmptyState({ message }: { message: string }) {
	return (
		<div className="text-muted-foreground flex flex-col items-center gap-2 px-2 py-8 text-center">
			<HugeiconsIcon icon={Image02Icon} className="size-6 opacity-40" />
			<p className="text-xs leading-relaxed">{message}</p>
		</div>
	);
}
