import EventEmitter from "eventemitter3";

import {
	Output,
	Mp4OutputFormat,
	WebMOutputFormat,
	BufferTarget,
	CanvasSource,
	AudioBufferSource,
	QUALITY_LOW,
	QUALITY_MEDIUM,
	QUALITY_HIGH,
	QUALITY_VERY_HIGH,
	getFirstEncodableVideoCodec,
	getFirstEncodableAudioCodec,
	type VideoCodec,
	type AudioCodec,
} from "mediabunny";
import type { FrameRate } from "opencut-wasm";
import { mediaTimeToSeconds } from "opencut-wasm";
import { TICKS_PER_SECOND } from "@/wasm";
import { frameRateToFloat } from "@/fps/utils";
import type { RootNode } from "./nodes/root-node";
import type { ExportFormat, ExportQuality } from "@/export";
import { CanvasRenderer } from "./canvas-renderer";

type ExportParams = {
	width: number;
	height: number;
	fps: FrameRate;
	format: ExportFormat;
	quality: ExportQuality;
	shouldIncludeAudio?: boolean;
	audioBuffer?: AudioBuffer;
};

const qualityMap = {
	low: QUALITY_LOW,
	medium: QUALITY_MEDIUM,
	high: QUALITY_HIGH,
	very_high: QUALITY_VERY_HIGH,
};

export type SceneExportResult = {
	buffer: ArrayBuffer | null;
	format: ExportFormat;
	warning?: string;
};

export type SceneExporterEvents = {
	progress: [progress: number];
	complete: [buffer: ArrayBuffer];
	error: [error: Error];
	cancelled: [];
};

function formatForVideoCodec(codec: VideoCodec): ExportFormat {
	return codec === "avc" ? "mp4" : "webm";
}

async function resolveExportEncoding({
	requestedFormat,
	width,
	height,
	quality,
	shouldIncludeAudio,
	audioBuffer,
}: {
	requestedFormat: ExportFormat;
	width: number;
	height: number;
	quality: ExportQuality;
	shouldIncludeAudio: boolean;
	audioBuffer?: AudioBuffer;
}): Promise<{
	format: ExportFormat;
	videoCodec: VideoCodec;
	includeAudio: boolean;
	audioCodec: AudioCodec | null;
	warning?: string;
}> {
	const bitrate = qualityMap[quality];
	const videoOptions = { width, height, bitrate };
	const warnings: string[] = [];

	const mp4Codecs: VideoCodec[] = ["avc"];
	const webmCodecs: VideoCodec[] = ["vp9", "vp8"];
	const preferredVideoCodecs =
		requestedFormat === "mp4" ? mp4Codecs : webmCodecs;

	let videoCodec = await getFirstEncodableVideoCodec(
		preferredVideoCodecs,
		videoOptions,
	);

	if (!videoCodec) {
		const fallbackCodecs =
			requestedFormat === "mp4" ? webmCodecs : mp4Codecs;
		videoCodec = await getFirstEncodableVideoCodec(
			fallbackCodecs,
			videoOptions,
		);

		if (videoCodec) {
			warnings.push(
				requestedFormat === "mp4"
					? "H.264 indisponible dans ce navigateur : export WebM à la place."
					: "VP9 indisponible : export MP4 à la place.",
			);
		}
	}

	if (!videoCodec) {
		throw new Error(
			"L'encodage vidéo n'est pas pris en charge par ce navigateur. Essayez Chrome.",
		);
	}

	const format = formatForVideoCodec(videoCodec);

	let includeAudio = shouldIncludeAudio && !!audioBuffer;
	let audioCodec: AudioCodec | null = null;

	if (includeAudio && audioBuffer) {
		const preferredAudio: AudioCodec[] =
			format === "webm" ? ["opus"] : ["aac"];
		audioCodec = await getFirstEncodableAudioCodec(preferredAudio, {
			numberOfChannels: audioBuffer.numberOfChannels,
			sampleRate: audioBuffer.sampleRate,
			bitrate,
		});

		if (!audioCodec) {
			includeAudio = false;
			warnings.push(
				"Encodage audio indisponible : export vidéo sans piste audio.",
			);
		}
	}

	return {
		format,
		videoCodec,
		includeAudio,
		audioCodec,
		warning: warnings.length > 0 ? warnings.join(" ") : undefined,
	};
}

export class SceneExporter extends EventEmitter<SceneExporterEvents> {
	private renderer: CanvasRenderer;
	private format: ExportFormat;
	private quality: ExportQuality;
	private shouldIncludeAudio: boolean;
	private audioBuffer?: AudioBuffer;

	private isCancelled = false;

	constructor({
		width,
		height,
		fps,
		format,
		quality,
		shouldIncludeAudio,
		audioBuffer,
	}: ExportParams) {
		super();
		this.renderer = new CanvasRenderer({
			width,
			height,
			fps,
		});

		this.format = format;
		this.quality = quality;
		this.shouldIncludeAudio = shouldIncludeAudio ?? false;
		this.audioBuffer = audioBuffer;
	}

	cancel(): void {
		this.isCancelled = true;
	}

	async export({
		rootNode,
	}: {
		rootNode: RootNode;
	}): Promise<SceneExportResult> {
		const fps = this.renderer.fps;
		const fpsFloat = frameRateToFloat(fps);
		const ticksPerFrame = Math.round(
			(TICKS_PER_SECOND * fps.denominator) / fps.numerator,
		);
		const frameCount = Math.floor(rootNode.duration / ticksPerFrame);

		const encoding = await resolveExportEncoding({
			requestedFormat: this.format,
			width: this.renderer.width,
			height: this.renderer.height,
			quality: this.quality,
			shouldIncludeAudio: this.shouldIncludeAudio,
			audioBuffer: this.audioBuffer,
		});

		const outputFormat =
			encoding.format === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat();

		const output = new Output({
			format: outputFormat,
			target: new BufferTarget(),
		});

		const videoSource = new CanvasSource(this.renderer.getOutputCanvas(), {
			codec: encoding.videoCodec,
			bitrate: qualityMap[this.quality],
		});

		output.addVideoTrack(videoSource, { frameRate: fpsFloat });

		let audioSource: AudioBufferSource | null = null;
		if (encoding.includeAudio && this.audioBuffer && encoding.audioCodec) {
			audioSource = new AudioBufferSource({
				codec: encoding.audioCodec,
				bitrate: qualityMap[this.quality],
			});
			output.addAudioTrack(audioSource);
		}

		await output.start();

		if (audioSource && this.audioBuffer) {
			await audioSource.add(this.audioBuffer);
			audioSource.close();
		}

		for (let i = 0; i < frameCount; i++) {
			if (this.isCancelled) {
				await output.cancel();
				this.emit("cancelled");
				return { buffer: null, format: encoding.format, warning: encoding.warning };
			}

			const timeTicks = i * ticksPerFrame;
			const timeSeconds = mediaTimeToSeconds({ time: timeTicks });
			await this.renderer.render({ node: rootNode, time: timeTicks });
			await videoSource.add(timeSeconds, 1 / fpsFloat);

			this.emit("progress", i / frameCount);
		}

		if (this.isCancelled) {
			await output.cancel();
			this.emit("cancelled");
			return { buffer: null, format: encoding.format, warning: encoding.warning };
		}

		videoSource.close();
		await output.finalize();
		this.emit("progress", 1);

		const buffer = output.target.buffer;
		if (!buffer) {
			this.emit("error", new Error("Failed to export video"));
			return { buffer: null, format: encoding.format, warning: encoding.warning };
		}

		this.emit("complete", buffer);
		return { buffer, format: encoding.format, warning: encoding.warning };
	}
}
