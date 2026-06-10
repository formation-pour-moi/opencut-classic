"use client";

// scorm-studio-embed: onglet transcription audio dans le panel propriétés

import { useState } from "react";
import { toast } from "sonner";
import type { AudioElement, UploadAudioElement } from "@/timeline/types";
import { useEditor } from "@/editor/use-editor";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	requestScormStudioTranscribeAudio,
	requestScormStudioTts,
} from "@/integrations/scorm-studio-bridge";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	AudioWave01Icon,
	Mic01Icon,
	RefreshIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND } from "@/wasm";

/**
 * Encode a Float32Array of mono PCM samples to a WAV ArrayBuffer.
 */
function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);

	function writeString(offset: number, str: string) {
		for (let i = 0; i < str.length; i++) {
			view.setUint8(offset + i, str.charCodeAt(i));
		}
	}

	writeString(0, "RIFF");
	view.setUint32(4, 36 + samples.length * 2, true);
	writeString(8, "WAVE");
	writeString(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeString(36, "data");
	view.setUint32(40, samples.length * 2, true);

	let offset = 44;
	for (let i = 0; i < samples.length; i++) {
		const s = Math.max(-1, Math.min(1, samples[i]!));
		view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
		offset += 2;
	}

	return buffer;
}

/**
 * Extract the audio slice [startSec, startSec + durationSec) from the file
 * and return it as a mono WAV ArrayBuffer.
 * Falls back to the raw file when no trimming is needed.
 */
async function extractAudioSlice(
	file: File,
	startSec: number,
	durationSec: number,
): Promise<{ buffer: ArrayBuffer; mimeType: string; fileName: string }> {
	const raw = await file.arrayBuffer();

	// No trimming needed — send the original file as-is.
	if (startSec <= 0 && durationSec <= 0) {
		return { buffer: raw, mimeType: file.type || "audio/mpeg", fileName: file.name };
	}

	const ctx = new AudioContext();
	try {
		const decoded = await ctx.decodeAudioData(raw.slice(0));
		const sr = decoded.sampleRate;
		const startSample = Math.max(0, Math.floor(startSec * sr));
		const wantedLen =
			durationSec > 0
				? Math.ceil(durationSec * sr)
				: decoded.length - startSample;
		const len = Math.min(wantedLen, decoded.length - startSample);

		// Mix down all channels to mono for transcription
		const mono = new Float32Array(len);
		const ch = decoded.numberOfChannels;
		for (let c = 0; c < ch; c++) {
			const data = decoded.getChannelData(c).subarray(startSample, startSample + len);
			for (let i = 0; i < len; i++) {
				mono[i] = (mono[i]! * c + data[i]!) / (c + 1);
			}
		}

		return { buffer: encodeWav(mono, sr), mimeType: "audio/wav", fileName: "slice.wav" };
	} finally {
		await ctx.close();
	}
}

type TranscriptionTabProps = {
	element: AudioElement;
	trackId: string;
};

export function TranscriptionTab({ element }: TranscriptionTabProps) {
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const isTranscribing = useScormStudioStore((state) => state.isTranscribing);
	const isGenerating = useScormStudioStore((state) => state.isGenerating);
	const voices = useScormStudioStore((state) => state.voices);
	const defaultVoiceId = useScormStudioStore((state) => state.defaultVoiceId);
	const defaultModel = useScormStudioStore((state) => state.defaultModel);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);
	const courses = useScormStudioStore((state) => state.courses);

	const editor = useEditor();

	// Check if the auto-transcription cache already has a result for this clip
	const cachedEntry = useScormStudioStore((state) =>
		element.sourceType === "upload"
			? state.transcriptions[(element as UploadAudioElement).mediaId]
			: undefined,
	);

	// Pre-fill from cache if the auto-transcription already ran
	const cachedText =
		cachedEntry?.status === "done"
			? cachedEntry.words
					.filter(
						(w) =>
							w.start >= (element as UploadAudioElement).trimStart / TICKS_PER_SECOND &&
							w.start <
								((element as UploadAudioElement).trimStart +
									(element as UploadAudioElement).duration) /
									TICKS_PER_SECOND,
					)
					.map((w) => w.text)
					.join(" ") || cachedEntry.text
			: null;

	const isAutoTranscribing = cachedEntry?.status === "loading";

	const [transcript, setTranscript] = useState<string | null>(cachedText);
	const [error, setError] = useState<string | null>(null);

	const courseId = defaultCourseId ?? courses[0]?.id ?? null;
	const voiceId = defaultVoiceId ?? voices[0]?.id ?? null;

	const canTranscribe =
		isEmbedded &&
		isReady &&
		!isTranscribing &&
		!isAutoTranscribing &&
		element.sourceType === "upload";

	const canRegenerate =
		isEmbedded &&
		isReady &&
		!isGenerating &&
		voices.length > 0 &&
		courseId !== null &&
		voiceId !== null &&
		transcript !== null &&
		transcript.trim().length > 0;

	async function handleTranscribe() {
		if (!canTranscribe) {
			return;
		}

		const uploadElement = element as UploadAudioElement;
		const assets = editor.media.getAssets();
		const asset = assets.find((a) => a.id === uploadElement.mediaId);

		if (!asset?.file) {
			setError("Impossible de lire le fichier audio.");
			return;
		}

		setError(null);

		try {
			// Extract the exact slice corresponding to this clip's trim window.
			const startSec = uploadElement.trimStart / TICKS_PER_SECOND;
			const durationSec = uploadElement.duration / TICKS_PER_SECOND;

			const { buffer, mimeType, fileName } = await extractAudioSlice(
				asset.file,
				startSec,
				durationSec,
			);

			const { text } = await requestScormStudioTranscribeAudio({
				buffer,
				mimeType,
				fileName,
				language: "fr",
			});
			setTranscript(text || "(aucun texte détecté)");
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "La transcription a échoué.";
			setError(message);
			toast.error(message);
		}
	}

	async function handleRegenerate() {
		if (!canRegenerate || transcript === null) {
			return;
		}

		setError(null);

		try {
			await requestScormStudioTts({
				text: transcript.trim(),
				voiceId: voiceId ?? undefined,
				model: defaultModel,
				courseId: courseId ?? undefined,
				addToTimeline: true,
			});
			toast.success("Nouvelle piste audio ajoutée.");
		} catch (err) {
			const message =
				err instanceof Error ? err.message : "La régénération a échoué.";
			setError(message);
		}
	}

	if (!isEmbedded || !isReady) {
		return (
			<EmptyState message="Transcription disponible depuis SCORM Studio (Montage vidéo)." />
		);
	}

	if (element.sourceType !== "upload") {
		return (
			<EmptyState message="La transcription est disponible pour les pistes importées depuis la médiathèque SCORM Studio." />
		);
	}

	return (
		<div className="flex flex-col gap-4 p-3">
			<p className="text-muted-foreground text-xs leading-relaxed">
				Transcrivez la piste audio pour voir et corriger le texte, puis régénérez-la avec une voix.
			</p>

			<Button
				type="button"
				variant="outline"
				className="h-9 w-full gap-2 text-xs"
				disabled={!canTranscribe}
				onClick={handleTranscribe}
			>
				<HugeiconsIcon
					icon={AudioWave01Icon}
					className={cn("size-4", isTranscribing && "animate-pulse")}
				/>
				{isTranscribing || isAutoTranscribing ? "Transcription…" : "Transcrire l'audio"}
			</Button>

			{transcript !== null ? (
				<>
					<div className="flex flex-col gap-1.5">
						<label className="text-muted-foreground text-xs font-medium">
							Transcription
						</label>
						<Textarea
							value={transcript}
							onChange={(e) => setTranscript(e.target.value)}
							rows={6}
							className="min-h-28 resize-y text-xs"
							placeholder="Texte transcrit…"
						/>
					</div>

					<Button
						type="button"
						className="h-9 w-full gap-2 text-xs"
						disabled={!canRegenerate}
						onClick={handleRegenerate}
					>
						<HugeiconsIcon
							icon={isGenerating ? Mic01Icon : RefreshIcon}
							className={cn("size-4", isGenerating && "animate-pulse")}
						/>
						{isGenerating ? "Génération…" : "Régénérer avec cette voix"}
					</Button>
				</>
			) : null}

			{error ? (
				<p className="text-destructive text-xs leading-relaxed">{error}</p>
			) : null}
		</div>
	);
}

function EmptyState({ message }: { message: string }) {
	return (
		<div className="text-muted-foreground flex flex-col items-center gap-2 px-3 py-8 text-center">
			<HugeiconsIcon icon={AudioWave01Icon} className="size-6 opacity-40" />
			<p className="text-xs leading-relaxed">{message}</p>
		</div>
	);
}
