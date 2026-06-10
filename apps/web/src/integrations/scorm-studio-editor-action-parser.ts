export type RotateAction = { type: "rotate"; degrees: number };
export type FlipHAction = { type: "flip-h" };
export type FlipVAction = { type: "flip-v" };
export type SetOpacityAction = { type: "set-opacity"; value: number };
export type SetScaleAction = { type: "set-scale"; x: number; y?: number };
export type SetPositionAction = { type: "set-position"; x: number; y: number };
export type SetVolumeAction = { type: "set-volume"; value: number };
export type MuteAction = { type: "mute" };
export type UnmuteAction = { type: "unmute" };
export type AddBlurAction = { type: "add-blur"; intensity?: number };
export type RemoveEffectAction = { type: "remove-effect"; effectType: string };
export type SetBlurIntensityAction = {
	type: "set-blur-intensity";
	intensity: number;
};
export type SplitAtPlayheadAction = { type: "split-at-playhead" };
export type SplitAtTimeAction = { type: "split-at-time"; seconds: number };
export type DeleteAction = { type: "delete" };
export type DuplicateAction = { type: "duplicate" };
export type SetSpeedAction = { type: "set-speed"; rate: number };
export type TrimStartAction = { type: "trim-start"; seconds: number };
export type TrimEndAction = { type: "trim-end"; seconds: number };

export type OpenCutEditorAction =
	| RotateAction
	| FlipHAction
	| FlipVAction
	| SetOpacityAction
	| SetScaleAction
	| SetPositionAction
	| SetVolumeAction
	| MuteAction
	| UnmuteAction
	| AddBlurAction
	| RemoveEffectAction
	| SetBlurIntensityAction
	| SplitAtPlayheadAction
	| SplitAtTimeAction
	| DeleteAction
	| DuplicateAction
	| SetSpeedAction
	| TrimStartAction
	| TrimEndAction;

/**
 * Extract ```opencut-action blocks from AI response text.
 */
export function parseEditorActionsFromText(
	text: string,
): OpenCutEditorAction[] {
	const actions: OpenCutEditorAction[] = [];
	const regex = /```opencut-action\s*([\s\S]*?)```/g;
	let match: RegExpExecArray | null;

	while ((match = regex.exec(text)) !== null) {
		const raw = match[1]?.trim();
		if (!raw) continue;
		try {
			const parsed = JSON.parse(raw);
			const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
			for (const item of items) {
				if (item && typeof item === "object" && "type" in item) {
					actions.push(item as OpenCutEditorAction);
				}
			}
		} catch {
			// JSON invalide — ignorer ce bloc
		}
	}

	return actions;
}

export function currentRotation(
	params: Record<string, number | string | boolean>,
): number {
	const value = params["transform.rotate"];

	return typeof value === "number" ? value : 0;
}

export function normalizeRotation(degrees: number): number {
	const normalized = degrees % 360;

	return normalized < 0 ? normalized + 360 : normalized;
}

export function computeRelativeRotation(
	currentDegrees: number,
	deltaDegrees: number,
): number {
	return normalizeRotation(currentDegrees + deltaDegrees);
}
