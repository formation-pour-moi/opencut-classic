"use client";

// scorm-studio-embed: auto-transcription des pistes audio importées depuis SCORM Studio

import { useEffect, useRef } from "react";
import { useEditor } from "@/editor/use-editor";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { requestScormStudioTranscribeAudio } from "@/integrations/scorm-studio-bridge";
import { TICKS_PER_SECOND } from "@/wasm";

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);
	function ws(offset: number, str: string) {
		for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
	}
	ws(0, "RIFF");
	view.setUint32(4, 36 + samples.length * 2, true);
	ws(8, "WAVE");
	ws(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	ws(36, "data");
	view.setUint32(40, samples.length * 2, true);
	let off = 44;
	for (let i = 0; i < samples.length; i++) {
		const s = Math.max(-1, Math.min(1, samples[i]!));
		view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
		off += 2;
	}
	return buffer;
}

async function fileToWav(file: File): Promise<{ buffer: ArrayBuffer; mimeType: string; fileName: string }> {
	const raw = await file.arrayBuffer();
	const ctx = new AudioContext();
	try {
		const decoded = await ctx.decodeAudioData(raw.slice(0));
		const sr = decoded.sampleRate;
		const len = decoded.length;
		const mono = new Float32Array(len);
		const ch = decoded.numberOfChannels;
		for (let c = 0; c < ch; c++) {
			const data = decoded.getChannelData(c);
			for (let i = 0; i < len; i++) mono[i] = (mono[i]! * c + data[i]!) / (c + 1);
		}
		return { buffer: encodeWav(mono, sr), mimeType: "audio/wav", fileName: "audio.wav" };
	} finally {
		await ctx.close();
	}
}

/**
 * Hook monté dans la page éditeur. Surveille les pistes audio du projet et
 * lance automatiquement la transcription via SCORM Studio dès qu'une nouvelle
 * piste apparaît.
 */
export function useAutoTranscription(): void {
	if (!isScormStudioEmbedded()) {
		return;
	}

	// eslint-disable-next-line react-hooks/rules-of-hooks
	const editor = useEditor();
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const isReady = useScormStudioStore((state) => state.isReady);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const isTranscriptionCacheHydrated = useScormStudioStore(
		(state) => state.isTranscriptionCacheHydrated,
	);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const transcriptions = useScormStudioStore((state) => state.transcriptions);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const setTranscription = useScormStudioStore((state) => state.setTranscription);
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const inProgressRef = useRef<Set<string>>(new Set());

	// Watch all audio media assets in the project
	// eslint-disable-next-line react-hooks/rules-of-hooks
	const audioAssets = useEditor((e) =>
		e.media.getAssets().filter((a) => a.type === "audio"),
	);

	// eslint-disable-next-line react-hooks/rules-of-hooks
	useEffect(() => {
		if (!isReady || !isTranscriptionCacheHydrated) {
			return;
		}

		for (const asset of audioAssets) {
			if (
				transcriptions[asset.id] !== undefined ||
				inProgressRef.current.has(asset.id)
			) {
				continue;
			}

			if (!asset.file) {
				continue;
			}

			inProgressRef.current.add(asset.id);
			setTranscription(asset.id, { status: "loading" });

			const assetFile = asset.file;
			const assetId = asset.id;

			void fileToWav(assetFile)
				.then(({ buffer, mimeType, fileName }) =>
					requestScormStudioTranscribeAudio({ buffer, mimeType, fileName, language: "fr" }),
				)
				.then(({ text, words }) => {
					setTranscription(assetId, { status: "done", text, words });
				})
				.catch((err: unknown) => {
					const message =
						err instanceof Error ? err.message : "Transcription impossible.";
					setTranscription(assetId, { status: "error", message });
				})
				.finally(() => {
					inProgressRef.current.delete(assetId);
				});
		}
	}, [audioAssets, isReady, isTranscriptionCacheHydrated, transcriptions, setTranscription]);
}
