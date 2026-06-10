"use client";

// scorm-studio-embed: enregistrement écran / caméra / micro (MediaRecorder API)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { importLocalMediaFiles, requestScormStudioAi } from "@/integrations/scorm-studio-bridge";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { cn } from "@/utils/ui";
import {
	Camera01Icon,
	ComputerVideoIcon,
	Mic01Icon,
	Video01Icon,
	MagicWand05Icon,
	TextIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { toast } from "sonner";

type RecMode = "screen" | "camera" | "mic";
type RecPhase = "idle" | "recording" | "preview" | "importing";

const MODE_OPTIONS: Array<{
	value: RecMode;
	label: string;
	icon: IconSvgElement;
	description: string;
}> = [
	{
		value: "screen",
		label: "Écran",
		icon: ComputerVideoIcon,
		description: "Capture d'écran avec micro optionnel",
	},
	{
		value: "camera",
		label: "Caméra",
		icon: Camera01Icon,
		description: "Vidéo webcam et micro",
	},
	{
		value: "mic",
		label: "Micro",
		icon: Mic01Icon,
		description: "Piste audio uniquement",
	},
];

function getSupportedVideoMimeType(): string {
	const candidates = [
		"video/webm;codecs=vp9,opus",
		"video/webm;codecs=vp8,opus",
		"video/webm",
		"video/mp4",
	];

	return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function getSupportedAudioMimeType(): string {
	const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

	return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function extensionFromMimeType(mimeType: string): string {
	const normalized = mimeType.split(";")[0];

	if (normalized.startsWith("video/webm")) {
		return "webm";
	}

	if (normalized.startsWith("video/mp4")) {
		return "mp4";
	}

	if (normalized.startsWith("audio/webm")) {
		return "webm";
	}

	if (normalized.startsWith("audio/mp4")) {
		return "m4a";
	}

	return "webm";
}

function formatDuration(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	const remaining = seconds % 60;

	return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function buildRecordedFileName(mode: RecMode, mimeType: string): string {
	const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
	const extension = extensionFromMimeType(mimeType);
	const prefix =
		mode === "screen" ? "ecran" : mode === "camera" ? "camera" : "micro";

	return `${prefix}-${timestamp}.${extension}`;
}

async function buildCaptureStream({
	mode,
	includeMic,
}: {
	mode: RecMode;
	includeMic: boolean;
}): Promise<MediaStream> {
	if (mode === "mic") {
		return navigator.mediaDevices.getUserMedia({ audio: true });
	}

	if (mode === "camera") {
		return navigator.mediaDevices.getUserMedia({
			video: {
				width: { ideal: 1280 },
				height: { ideal: 720 },
				frameRate: { ideal: 30 },
			},
			audio: includeMic,
		});
	}

	const displayStream = await navigator.mediaDevices.getDisplayMedia({
		video: {
			frameRate: { ideal: 30 },
		},
		audio: true,
	});

	if (!includeMic) {
		return displayStream;
	}

	try {
		const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
		const tracks = [
			...displayStream.getVideoTracks(),
			...displayStream.getAudioTracks(),
			...micStream.getAudioTracks(),
		];

		return new MediaStream(tracks);
	} catch {
		return displayStream;
	}
}

export function RecView() {
	const editor = useEditor();
	const isEmbedded = isScormStudioEmbedded();

	const [mode, setMode] = useState<RecMode>("screen");
	const [includeMic, setIncludeMic] = useState(true);
	const [addToTimeline, setAddToTimeline] = useState(true);
	const [phase, setPhase] = useState<RecPhase>("idle");
	const [elapsedSeconds, setElapsedSeconds] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [recordedFile, setRecordedFile] = useState<File | null>(null);
	const [isVideoPreview, setIsVideoPreview] = useState(true);

	const [scriptText, setScriptText] = useState("");
	const [scriptPrompt, setScriptPrompt] = useState("");
	const [scriptLoading, setScriptLoading] = useState(false);
	const [scriptExpanded, setScriptExpanded] = useState(false);
	const [scriptPrompterActive, setScriptPrompterActive] = useState(false);

	const streamRef = useRef<MediaStream | null>(null);
	const recorderRef = useRef<MediaRecorder | null>(null);
	const previewRef = useRef<HTMLVideoElement | null>(null);
	const timerRef = useRef<number | null>(null);
	const chunksRef = useRef<BlobPart[]>([]);

	const isRecording = phase === "recording";
	const isBusy = phase === "recording" || phase === "importing";
	const showMicToggle = mode === "screen" || mode === "camera";

	const canRecord = useMemo(() => {
		return (
			typeof window !== "undefined" &&
			typeof navigator !== "undefined" &&
			Boolean(navigator.mediaDevices?.getUserMedia) &&
			(mode !== "screen" || Boolean(navigator.mediaDevices.getDisplayMedia))
		);
	}, [mode]);

	const cleanupStream = useCallback(() => {
		if (streamRef.current) {
			for (const track of streamRef.current.getTracks()) {
				track.stop();
			}

			streamRef.current = null;
		}

		if (previewRef.current) {
			previewRef.current.srcObject = null;
		}
	}, []);

	const clearTimer = useCallback(() => {
		if (timerRef.current != null) {
			window.clearInterval(timerRef.current);
			timerRef.current = null;
		}
	}, []);

	const resetPreview = useCallback(() => {
		if (previewUrl) {
			URL.revokeObjectURL(previewUrl);
		}

		setPreviewUrl(null);
		setRecordedFile(null);
		setIsVideoPreview(true);
	}, [previewUrl]);

	const discardRecording = useCallback(() => {
		resetPreview();
		setElapsedSeconds(0);
		setError(null);
		setPhase("idle");
	}, [resetPreview]);

	useEffect(() => {
		return () => {
			clearTimer();
			cleanupStream();

			if (previewUrl) {
				URL.revokeObjectURL(previewUrl);
			}
		};
	}, [cleanupStream, clearTimer, previewUrl]);

	useEffect(() => {
		if (phase !== "idle" && phase !== "recording") {
			return;
		}

		discardRecording();
		// eslint-disable-next-line react-hooks/exhaustive-deps -- reset when mode changes
	}, [mode]);

	async function generateScript() {
		const topic = scriptPrompt.trim();

		if (!topic) {
			return;
		}

		setScriptLoading(true);
		setScriptText("");

		try {
			let accumulated = "";

			await requestScormStudioAi({
				message: `Génère un script de narration vidéo (environ 30 à 60 secondes à l'oral) pour une vidéo de formation sur le sujet suivant : "${topic}". Retourne uniquement le texte du script, sans titres, sans numérotation, sans commentaires — juste le texte naturel à lire à voix haute devant la caméra.`,
				context: "course",
				onDelta: (delta) => {
					accumulated += delta;
					setScriptText(accumulated);
				},
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : "Génération du script échouée.";
			toast.error(message);
		} finally {
			setScriptLoading(false);
		}
	}

	async function startRecording() {
		if (!canRecord || isBusy) {
			return;
		}

		setError(null);
		resetPreview();
		chunksRef.current = [];

		try {
			const stream = await buildCaptureStream({
				mode,
				includeMic: mode === "mic" ? true : includeMic,
			});

			streamRef.current = stream;

			if (previewRef.current && mode !== "mic") {
				previewRef.current.srcObject = stream;
				previewRef.current.muted = true;
				void previewRef.current.play().catch(() => undefined);
			}

			const mimeType =
				mode === "mic" ? getSupportedAudioMimeType() : getSupportedVideoMimeType();
			const recorder = mimeType
				? new MediaRecorder(stream, { mimeType })
				: new MediaRecorder(stream);

			recorderRef.current = recorder;

			recorder.addEventListener("dataavailable", (event) => {
				if (event.data.size > 0) {
					chunksRef.current.push(event.data);
				}
			});

			recorder.addEventListener("stop", () => {
				const rawMimeType = recorder.mimeType || (mode === "mic" ? "audio/webm" : "video/webm");
				const normalizedMimeType = rawMimeType.split(";")[0];
				const blob = new Blob(chunksRef.current, { type: normalizedMimeType });
				const file = new File([blob], buildRecordedFileName(mode, normalizedMimeType), {
					type: normalizedMimeType,
				});

				cleanupStream();
				clearTimer();

				const objectUrl = URL.createObjectURL(blob);
				setPreviewUrl(objectUrl);
				setRecordedFile(file);
				setIsVideoPreview(!normalizedMimeType.startsWith("audio/"));
				setPhase("preview");
			});

			recorder.addEventListener("error", () => {
				setError("L'enregistrement a échoué.");
				cleanupStream();
				clearTimer();
				setPhase("idle");
			});

			for (const track of stream.getVideoTracks()) {
				track.addEventListener("ended", () => {
					if (recorderRef.current?.state === "recording") {
						recorderRef.current.stop();
					}
				});
			}

			setElapsedSeconds(0);
			setPhase("recording");
			recorder.start(1000);
			timerRef.current = window.setInterval(() => {
				setElapsedSeconds((current) => current + 1);
			}, 1000);
		} catch (captureError) {
			cleanupStream();
			clearTimer();

			const message =
				captureError instanceof DOMException && captureError.name === "NotAllowedError"
					? "Accès refusé. Autorisez caméra, micro ou partage d'écran dans le navigateur."
					: captureError instanceof Error
						? captureError.message
						: "Impossible de démarrer l'enregistrement.";

			setError(message);
			setPhase("idle");
		}
	}

	function stopRecording() {
		if (!isRecording) {
			return;
		}

		clearTimer();

		const recorder = recorderRef.current;
		recorderRef.current = null;

		if (recorder && recorder.state !== "inactive") {
			recorder.stop();
			return;
		}

		cleanupStream();
		setPhase("idle");
	}

	async function handleImport() {
		if (!recordedFile) {
			return;
		}

		setError(null);
		setPhase("importing");

		try {
			await importLocalMediaFiles({
				editor,
				files: [recordedFile],
				addToTimeline,
			});

			const successMessage = recordedFile.type.startsWith("audio/")
				? "Piste audio ajoutée au projet."
				: "Vidéo ajoutée au projet.";
			toast.success(successMessage);
			discardRecording();
		} catch (importError) {
			const message =
				importError instanceof Error
					? importError.message
					: "Import impossible.";
			setError(message);
			toast.error(message);
			setPhase("preview");
		}
	}

	return (
		<PanelView title="Enregistrement" contentClassName="pb-4">
			<div className="flex flex-col gap-4">
				{!canRecord ? (
					<EmptyState message="Enregistrement non pris en charge par ce navigateur." />
				) : (
					<>
						<div className="flex flex-wrap gap-1.5">
							{MODE_OPTIONS.map((option) => (
								<button
									key={option.value}
									type="button"
									disabled={isBusy}
									className={cn(
										"inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
										mode === option.value
											? "border-foreground/20 bg-foreground text-background"
											: "border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground",
										isBusy && "cursor-not-allowed opacity-60",
									)}
									onClick={() => setMode(option.value)}
								>
									<HugeiconsIcon icon={option.icon} className="size-3.5" />
									{option.label}
								</button>
							))}
						</div>

						<p className="text-muted-foreground text-[11px] leading-relaxed">
							{MODE_OPTIONS.find((option) => option.value === mode)?.description}
						</p>

						{showMicToggle ? (
							<label className="flex items-center gap-2 text-xs">
								<input
									type="checkbox"
									checked={includeMic}
									disabled={isBusy}
									onChange={(event) => setIncludeMic(event.target.checked)}
									className="size-3.5 rounded border-border"
								/>
								Inclure le micro
							</label>
						) : null}

						{/* Script / Prompteur IA */}
						{isEmbedded ? (
							<div className="rounded-lg border border-border/60 overflow-hidden">
								<button
									type="button"
									className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-foreground hover:bg-muted/50 transition-colors"
									onClick={() => setScriptExpanded((prev) => !prev)}
								>
									<span className="flex items-center gap-1.5">
										<HugeiconsIcon icon={TextIcon} className="size-3.5 text-muted-foreground" />
										Script / Prompteur
									</span>
									<span className={cn("text-muted-foreground transition-transform text-[10px]", scriptExpanded && "rotate-180")}>▾</span>
								</button>

								{scriptExpanded ? (
									<div className="border-t border-border/60 flex flex-col gap-2.5 p-3 bg-muted/20">
										{/* Génération IA */}
										<div className="flex gap-1.5">
											<input
												type="text"
												value={scriptPrompt}
												disabled={scriptLoading}
												onChange={(e) => setScriptPrompt(e.target.value)}
												onKeyDown={(e) => { if (e.key === "Enter") { void generateScript(); } }}
												placeholder="Sujet de la vidéo…"
												className="h-7 flex-1 rounded-md border border-border/70 bg-background px-2.5 text-[11px] placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
											/>
											<button
												type="button"
												disabled={scriptLoading || !scriptPrompt.trim()}
												onClick={() => void generateScript()}
												className={cn(
													"inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors",
													"border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
													(scriptLoading || !scriptPrompt.trim()) && "cursor-not-allowed opacity-50",
												)}
											>
											<HugeiconsIcon
												icon={MagicWand05Icon}
												className={cn("size-3", scriptLoading && "animate-pulse")}
											/>
												{scriptLoading ? "…" : "Générer"}
											</button>
										</div>

										{/* Textarea script éditable */}
										<textarea
											value={scriptText}
											onChange={(e) => setScriptText(e.target.value)}
											placeholder="Votre script apparaît ici…"
											rows={5}
											className="w-full resize-none rounded-md border border-border/70 bg-background px-2.5 py-2 text-[11px] leading-relaxed placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
										/>

										{scriptText ? (
											<label className="flex items-center gap-2 text-xs">
												<input
													type="checkbox"
													checked={scriptPrompterActive}
													onChange={(e) => setScriptPrompterActive(e.target.checked)}
													className="size-3.5 rounded border-border"
												/>
												Afficher le prompteur pendant l'enregistrement
											</label>
										) : null}
									</div>
								) : null}
							</div>
						) : null}

						<div className="overflow-hidden rounded-lg border border-border/60 bg-muted/30">
							{mode === "mic" ? (
								<div className="relative flex aspect-video items-center justify-center">
									<HugeiconsIcon
										icon={Mic01Icon}
										className={cn(
											"size-10 text-muted-foreground/50",
											isRecording && "animate-pulse text-red-500/70",
										)}
									/>
									{isRecording && scriptPrompterActive && scriptText ? (
										<div className="absolute inset-0 flex items-end">
											<div className="w-full overflow-y-auto rounded-b-lg bg-black/80 px-3 py-2.5 backdrop-blur-sm max-h-[70%]">
												<p className="text-[12px] leading-relaxed text-white/90 whitespace-pre-wrap">{scriptText}</p>
											</div>
										</div>
									) : null}
								</div>
							) : (
								<div className="relative">
									<video
										ref={previewRef}
										className="aspect-video w-full bg-black object-contain"
										playsInline
										muted
									/>
									{isRecording && scriptPrompterActive && scriptText ? (
										<div className="absolute inset-x-0 bottom-0 flex items-end">
											<div className="w-full overflow-y-auto bg-black/75 px-3 py-2.5 backdrop-blur-sm max-h-24">
												<p className="text-[12px] leading-relaxed text-white/90 whitespace-pre-wrap">{scriptText}</p>
											</div>
										</div>
									) : null}
								</div>
							)}

							{previewUrl && (phase === "preview" || phase === "importing") ? (
								isVideoPreview ? (
									<video
										src={previewUrl}
										controls
										className="aspect-video w-full border-t border-border/60 bg-black object-contain"
									/>
								) : (
									<audio
										src={previewUrl}
										controls
										className="w-full border-t border-border/60 bg-background p-3"
									/>
								)
							) : null}
						</div>

						<div className="flex items-center justify-between gap-3">
							<span
								className={cn(
									"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium",
									isRecording
										? "bg-red-500/10 text-red-600"
										: "bg-muted text-muted-foreground",
								)}
							>
								<span
									className={cn(
										"size-2 rounded-full",
										isRecording ? "animate-pulse bg-red-500" : "bg-muted-foreground/50",
									)}
								/>
								{isRecording ? "Enregistrement" : phase === "preview" ? "Aperçu" : "Prêt"}
							</span>
							<span className="font-mono text-xs text-muted-foreground">
								{formatDuration(elapsedSeconds)}
							</span>
						</div>

						{error ? (
							<p className="text-destructive text-xs leading-relaxed">{error}</p>
						) : null}

						{recordedFile && (phase === "preview" || phase === "importing") ? (
							<div className="space-y-2">
								<label className="flex items-center gap-2 text-xs">
									<input
										type="checkbox"
										checked={addToTimeline}
										disabled={phase === "importing"}
										onChange={(event) => setAddToTimeline(event.target.checked)}
										className="size-3.5 rounded border-border"
									/>
									Ajouter à la timeline
								</label>

								<div className="flex gap-2">
									<Button
										type="button"
										className="h-9 flex-1 gap-2 text-xs"
										disabled={phase === "importing"}
										onClick={() => void handleImport()}
									>
										<HugeiconsIcon icon={Video01Icon} className="size-4" />
										{phase === "importing" ? "Import…" : "Ajouter au projet"}
									</Button>
									<Button
										type="button"
										variant="outline"
										className="h-9 text-xs"
										disabled={phase === "importing"}
										onClick={discardRecording}
									>
										Recommencer
									</Button>
								</div>
							</div>
						) : (
							<Button
								type="button"
								className={cn(
									"h-9 w-full gap-2 text-xs",
									isRecording && "bg-red-600 hover:bg-red-700",
								)}
								disabled={!canRecord || phase === "importing"}
								onClick={isRecording ? stopRecording : () => void startRecording()}
							>
								<span
									className={cn(
										"size-2.5 rounded-full",
										isRecording ? "bg-white" : "bg-red-500",
									)}
								/>
								{isRecording ? "Arrêter" : "Démarrer l'enregistrement"}
							</Button>
						)}

						{isEmbedded ? (
							<p className="text-muted-foreground text-[10px] leading-relaxed">
								Les permissions caméra, micro et partage d'écran sont demandées par le
								navigateur. Le son système dépend du navigateur et de la source
								sélectionnée.
							</p>
						) : null}
					</>
				)}
			</div>
		</PanelView>
	);
}

function EmptyState({ message }: { message: string }) {
	return (
		<div className="text-muted-foreground flex flex-col items-center gap-2 px-2 py-8 text-center">
			<HugeiconsIcon icon={Video01Icon} className="size-6 opacity-40" />
			<p className="text-xs leading-relaxed">{message}</p>
		</div>
	);
}
