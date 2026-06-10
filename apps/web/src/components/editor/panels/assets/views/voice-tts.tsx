"use client";

// scorm-studio-embed: panneau TTS SCORM Studio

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
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { requestScormStudioTts } from "@/integrations/scorm-studio-bridge";
import { cn } from "@/utils/ui";
import { Mic01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function VoiceTtsView() {
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const voices = useScormStudioStore((state) => state.voices);
	const defaultVoiceId = useScormStudioStore((state) => state.defaultVoiceId);
	const defaultModel = useScormStudioStore((state) => state.defaultModel);
	const courses = useScormStudioStore((state) => state.courses);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);
	const isGenerating = useScormStudioStore((state) => state.isGenerating);
	const lastError = useScormStudioStore((state) => state.lastError);
	const setLastError = useScormStudioStore((state) => state.setLastError);
	const pendingTtsScript = useScormStudioStore((state) => state.pendingTtsScript);
	const setPendingTtsScript = useScormStudioStore((state) => state.setPendingTtsScript);

	const [text, setText] = useState("");
	const [voiceId, setVoiceId] = useState<string>("");
	const [courseId, setCourseId] = useState<string>("");

	useEffect(() => {
		if (defaultVoiceId) {
			setVoiceId(defaultVoiceId);
		} else if (voices[0]?.id) {
			setVoiceId(voices[0].id);
		}
	}, [defaultVoiceId, voices]);

	useEffect(() => {
		if (defaultCourseId) {
			setCourseId(String(defaultCourseId));
		} else if (courses[0]?.id) {
			setCourseId(String(courses[0].id));
		}
	}, [courses, defaultCourseId]);

	useEffect(() => {
		if (pendingTtsScript) {
			setText(pendingTtsScript);
			setPendingTtsScript(null);
		}
	}, [pendingTtsScript, setPendingTtsScript]);

	const canGenerate = useMemo(() => {
		return (
			isEmbedded &&
			isReady &&
			text.trim().length > 0 &&
			voiceId !== "" &&
			courseId !== "" &&
			voices.length > 0 &&
			!isGenerating
		);
	}, [courseId, isEmbedded, isGenerating, isReady, text, voiceId, voices.length]);

	async function handleGenerate() {
		if (!canGenerate) {
			return;
		}

		setLastError(null);

		try {
			await requestScormStudioTts({
				text: text.trim(),
				voiceId,
				model: defaultModel,
				courseId: Number(courseId),
				addToTimeline: true,
			});
			setText("");
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "La génération audio a échoué.";
			setLastError(message);
		}
	}

	return (
		<PanelView title="Voix" contentClassName="pb-4">
			<div className="flex flex-col gap-4">
				{!isEmbedded ? (
					<EmptyState message="La synthèse vocale est disponible depuis SCORM Studio (Montage vidéo)." />
				) : !isReady ? (
					<EmptyState message="Connexion à SCORM Studio…" />
				) : voices.length === 0 ? (
					<EmptyState message="Aucune voix configurée." />
				) : courses.length === 0 ? (
					<EmptyState message="Créez une formation pour enregistrer les pistes générées dans la médiathèque." />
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
							<label className="text-muted-foreground text-xs font-medium">Voix</label>
							<Select value={voiceId} onValueChange={setVoiceId}>
								<SelectTrigger className="w-full">
									<SelectValue placeholder="Choisir une voix" />
								</SelectTrigger>
								<SelectContent>
									{voices.map((voice) => (
										<SelectItem key={voice.id} value={voice.id}>
											{voice.label}
											{voice.cloned ? " (clonée)" : ""}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="flex flex-col gap-1.5">
							<label className="text-muted-foreground text-xs font-medium">Script</label>
							<Textarea
								value={text}
								onChange={(event) => setText(event.target.value)}
								placeholder="Texte à lire à voix haute…"
								rows={6}
								className="min-h-28 resize-y"
								disabled={isGenerating}
							/>
						</div>

						{lastError ? (
							<p className="text-destructive text-xs leading-relaxed">{lastError}</p>
						) : null}

						<Button
							type="button"
							className="h-9 w-full gap-2 text-xs"
							disabled={!canGenerate}
							onClick={handleGenerate}
						>
							<HugeiconsIcon
								icon={Mic01Icon}
								className={cn("size-4", isGenerating && "animate-pulse")}
							/>
							{isGenerating ? "Génération…" : "Générer la piste"}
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
			<HugeiconsIcon icon={Mic01Icon} className="size-6 opacity-40" />
			<p className="text-xs leading-relaxed">{message}</p>
		</div>
	);
}
