// scorm-studio-embed: fond vidéo par défaut avec nom de l'app
import { DEFAULT_BACKGROUND_COLOR } from "@/background/color";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	buildTransformFromParams,
	readBlendModeFromParams,
	readOpacityFromParams,
} from "@/rendering";
import { TextNode } from "@/services/renderer/nodes/text-node";
import type { TextElement } from "@/timeline";
import { buildTextElement } from "@/timeline/element-utils";
import type { TBackground, TCanvasSize } from "@/project/types";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import { generateUUID } from "@/utils/id";
import { mediaTimeFromSeconds, ZERO_MEDIA_TIME, type MediaTime } from "@/wasm";

export const SCORM_STUDIO_LEGACY_BACKGROUND_COLOR = "#000000";

export function resolveScormStudioAppName(): string | null {
	const appName = useScormStudioStore.getState().appName?.trim();

	return appName || null;
}

export function resolveScormStudioAppUrl(): string | null {
	const appUrl = useScormStudioStore.getState().appUrl?.trim();

	if (!appUrl) {
		return null;
	}

	return appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function isScormStudioDefaultBackgroundColor({
	color,
}: {
	color: string | undefined;
}): boolean {
	if (!color) {
		return false;
	}

	const normalized = color.toLowerCase();

	return (
		normalized === DEFAULT_BACKGROUND_COLOR.toLowerCase() ||
		normalized === SCORM_STUDIO_LEGACY_BACKGROUND_COLOR
	);
}

export function shouldShowScormStudioBackgroundBranding({
	background,
}: {
	background: TBackground;
}): boolean {
	if (!isScormStudioEmbedded() || background.type !== "color") {
		return false;
	}

	if (!resolveScormStudioAppName()) {
		return false;
	}

	return isScormStudioDefaultBackgroundColor({ color: background.color });
}

export function resolveScormStudioBackgroundColor({
	background,
}: {
	background: TBackground;
}): string {
	if (background.type !== "color") {
		return DEFAULT_BACKGROUND_COLOR;
	}

	if (
		isScormStudioEmbedded() &&
		isScormStudioDefaultBackgroundColor({ color: background.color })
	) {
		return DEFAULT_BACKGROUND_COLOR;
	}

	return background.color;
}

function resolveBrandingDuration({ duration }: { duration: number }): MediaTime {
	if (duration > 0) {
		return duration as MediaTime;
	}

	return mediaTimeFromSeconds({ seconds: 300 });
}

function resolveBrandingFontSize({
	canvasSize,
	label,
	maxCap = 8,
}: {
	canvasSize: TCanvasSize;
	label: string;
	maxCap?: number;
}): number {
	const fontScale = canvasSize.height / FONT_SIZE_SCALE_REFERENCE;
	const charCount = Math.max(label.length, 1);
	const maxWidthPx = canvasSize.width * 0.72;
	const sizeFromWidth = maxWidthPx / (charCount * 0.6 * fontScale);
	const targetHeightPx = canvasSize.height * 0.058;
	const sizeFromHeight = targetHeightPx / fontScale;

	return (
		Math.round(
			Math.max(2.5, Math.min(sizeFromWidth, sizeFromHeight, maxCap)) * 10,
		) / 10
	);
}

function resolveBrandingVerticalOffsets({
	canvasSize,
	nameFontSize,
	urlFontSize,
	hasUrl,
}: {
	canvasSize: TCanvasSize;
	nameFontSize: number;
	urlFontSize: number;
	hasUrl: boolean;
}): { nameOffsetY: number; urlOffsetY: number } {
	if (!hasUrl) {
		return { nameOffsetY: 0, urlOffsetY: 0 };
	}

	const fontScale = canvasSize.height / FONT_SIZE_SCALE_REFERENCE;
	const nameHeightPx = nameFontSize * fontScale * 1.2;
	const urlHeightPx = urlFontSize * fontScale * 1.2;
	const gapPx = canvasSize.height * 0.014;
	const blockHeight = nameHeightPx + gapPx + urlHeightPx;

	return {
		nameOffsetY: -(blockHeight / 2 - nameHeightPx / 2),
		urlOffsetY: blockHeight / 2 - urlHeightPx / 2,
	};
}

function buildBrandingTextNode({
	canvasSize,
	duration,
	content,
	fontSize,
	positionY,
	opacity,
}: {
	canvasSize: TCanvasSize;
	duration: number;
	content: string;
	fontSize: number;
	positionY: number;
	opacity: number;
}): TextNode {
	const textElement = buildTextElement({
		raw: {
			name: content,
			duration: resolveBrandingDuration({ duration }),
			params: {
				content,
				fontSize,
				fontFamily: "Inter",
				color: "#78716c",
				textAlign: "center",
				fontWeight: "normal",
				opacity,
				"transform.positionX": 0,
				"transform.positionY": positionY,
			},
		},
		startTime: ZERO_MEDIA_TIME,
	}) as Omit<TextElement, "id">;

	return new TextNode({
		...textElement,
		id: generateUUID(),
		transform: buildTransformFromParams({ params: textElement.params }),
		opacity: readOpacityFromParams({ params: textElement.params }),
		blendMode: readBlendModeFromParams({ params: textElement.params }),
		canvasCenter: {
			x: canvasSize.width / 2,
			y: canvasSize.height / 2,
		},
		canvasHeight: canvasSize.height,
		textBaseline: "middle",
		effects: [],
	});
}

export function buildScormStudioBackgroundBrandingNodes({
	canvasSize,
	duration,
}: {
	canvasSize: TCanvasSize;
	duration: number;
}): TextNode[] {
	const appName = resolveScormStudioAppName();

	if (!appName) {
		throw new Error("Nom d'application indisponible pour le branding de fond.");
	}

	const appUrl = resolveScormStudioAppUrl();
	const nameFontSize = resolveBrandingFontSize({ canvasSize, label: appName });
	const urlFontSize = resolveBrandingFontSize({
		canvasSize,
		label: appUrl ?? appName,
		maxCap: Math.max(4.5, nameFontSize * 0.65),
	});
	const { nameOffsetY, urlOffsetY } = resolveBrandingVerticalOffsets({
		canvasSize,
		nameFontSize,
		urlFontSize,
		hasUrl: appUrl !== null,
	});

	const nodes = [
		buildBrandingTextNode({
			canvasSize,
			duration,
			content: appName,
			fontSize: nameFontSize,
			positionY: nameOffsetY,
			opacity: 0.38,
		}),
	];

	if (appUrl) {
		nodes.push(
			buildBrandingTextNode({
				canvasSize,
				duration,
				content: appUrl,
				fontSize: urlFontSize,
				positionY: urlOffsetY,
				opacity: 0.30,
			}),
		);
	}

	return nodes;
}
