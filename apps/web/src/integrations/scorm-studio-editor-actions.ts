// scorm-studio-embed: actions éditeur exécutées par l'assistant IA via blocs ```opencut-action

import { toast } from "sonner";
import type { EditorCore } from "@/core";
import { AddClipEffectCommand } from "@/commands/timeline/element/effects/add-effect";
import { RemoveClipEffectCommand } from "@/commands/timeline/element/effects/remove-effect";
import { UpdateClipEffectParamsCommand } from "@/commands/timeline/element/effects/update-effect-params";
import { UpdateElementsCommand } from "@/commands/timeline/element/update-elements";
import { DeleteElementsCommand } from "@/commands/timeline/element/delete-elements";
import { DuplicateElementsCommand } from "@/commands/timeline/element/duplicate-elements";
import { SplitElementsCommand } from "@/commands/timeline/element/split-elements";
import { findTrackInSceneTracks } from "@/timeline";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import type { ScormStudioEditorElementContext } from "./scorm-studio-types";
import {
	computeRelativeRotation,
	currentRotation,
	parseEditorActionsFromText,
	type OpenCutEditorAction,
} from "./scorm-studio-editor-action-parser";

export {
	parseEditorActionsFromText,
	currentRotation,
	computeRelativeRotation,
	type OpenCutEditorAction,
} from "./scorm-studio-editor-action-parser";

// ---------------------------------------------------------------------------
// Executor — applique les actions sur les éléments sélectionnés
// ---------------------------------------------------------------------------

export function executeEditorActions({
	editor,
	actions,
	selectedElements,
}: {
	editor: EditorCore;
	actions: OpenCutEditorAction[];
	selectedElements: ScormStudioEditorElementContext[];
}): void {
	if (actions.length === 0 || selectedElements.length === 0) {
		return;
	}

	let executedCount = 0;

	for (const action of actions) {
		try {
			const applied = applyAction({ editor, action, selectedElements });
			if (applied) executedCount++;
		} catch (err) {
			const msg =
				err instanceof Error ? err.message : "Action IA échouée.";
			toast.error(msg);
		}
	}

	if (executedCount > 0 && actions.length === 1) {
		const label = actionLabel(actions[0]!);
		if (label) toast.success(label);
	} else if (executedCount > 1) {
		toast.success(`${executedCount} modifications appliquées.`);
	}
}

function actionLabel(action: OpenCutEditorAction): string | null {
	switch (action.type) {
		case "rotate":
			return `Rotation ${action.degrees}°`;
		case "flip-h":
			return "Retourné horizontalement";
		case "flip-v":
			return "Retourné verticalement";
		case "set-opacity":
			return `Opacité ${Math.round(action.value * 100)} %`;
		case "set-scale":
			return `Échelle ${Math.round(action.x * 100)} %`;
		case "set-position":
			return "Position modifiée";
		case "set-volume":
			return `Volume ${Math.round(action.value * 100)} %`;
		case "mute":
			return "Piste muette";
		case "unmute":
			return "Son rétabli";
		case "add-blur":
			return "Flou ajouté";
		case "remove-effect":
			return "Effet retiré";
		case "set-blur-intensity":
			return `Flou intensité ${action.intensity}`;
		case "split-at-playhead":
		case "split-at-time":
			return "Élément découpé";
		case "delete":
			return "Éléments supprimés";
		case "duplicate":
			return "Éléments dupliqués";
		case "set-speed":
			return `Vitesse × ${action.rate}`;
		case "trim-start":
			return "Début rogné";
		case "trim-end":
			return "Fin rognée";
		default:
			return null;
	}
}

function applyAction({
	editor,
	action,
	selectedElements,
}: {
	editor: EditorCore;
	action: OpenCutEditorAction;
	selectedElements: ScormStudioEditorElementContext[];
}): boolean {
	const refs = selectedElements.map((el) => ({
		trackId: el.trackId,
		elementId: el.elementId,
	}));

	switch (action.type) {
		// --- Transform ---
		case "rotate": {
			const updates = selectedElements
				.filter((el) => isVisualElement(el))
				.map((el) => ({
					trackId: el.trackId,
					elementId: el.elementId,
					patch: {
						params: {
							...el.params,
							"transform.rotate": computeRelativeRotation(
								currentRotation(el.params),
								action.degrees,
							),
						},
					},
				}));

			if (updates.length === 0) {
				return false;
			}

			editor.command.execute({
				command: new UpdateElementsCommand({ updates }),
			});

			return true;
		}

		case "flip-h": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => isVisualTrackType(el.trackType))
						.map((el) => {
							const current =
								typeof el.params["transform.scaleX"] === "number"
									? el.params["transform.scaleX"]
									: 1;
							return {
								trackId: el.trackId,
								elementId: el.elementId,
								patch: {
									params: {
										...el.params,
										"transform.scaleX": -current,
									},
								},
							};
						}),
				}),
			});
			return true;
		}

		case "flip-v": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => isVisualTrackType(el.trackType))
						.map((el) => {
							const current =
								typeof el.params["transform.scaleY"] === "number"
									? el.params["transform.scaleY"]
									: 1;
							return {
								trackId: el.trackId,
								elementId: el.elementId,
								patch: {
									params: {
										...el.params,
										"transform.scaleY": -current,
									},
								},
							};
						}),
				}),
			});
			return true;
		}

		case "set-opacity": {
			const clamped = Math.max(0, Math.min(1, action.value));
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => isVisualTrackType(el.trackType))
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: { params: { ...el.params, opacity: clamped } },
						})),
				}),
			});
			return true;
		}

		case "set-scale": {
			const x = action.x;
			const y = action.y ?? action.x;
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => isVisualTrackType(el.trackType))
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: {
								params: {
									...el.params,
									"transform.scaleX": x,
									"transform.scaleY": y,
								},
							},
						})),
				}),
			});
			return true;
		}

		case "set-position": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => isVisualTrackType(el.trackType))
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: {
								params: {
									...el.params,
									"transform.positionX": action.x,
									"transform.positionY": action.y,
								},
							},
						})),
				}),
			});
			return true;
		}

		// --- Audio ---
		case "set-volume": {
			const vol = Math.max(0, Math.min(1, action.value));
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => el.trackType === "audio" || el.type === "video")
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: { params: { ...el.params, volume: vol } },
						})),
				}),
			});
			return true;
		}

		case "mute": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => el.trackType === "audio" || el.type === "video")
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: { params: { ...el.params, volume: 0 } },
						})),
				}),
			});
			return true;
		}

		case "unmute": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) => el.trackType === "audio" || el.type === "video")
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: { params: { ...el.params, volume: 1 } },
						})),
				}),
			});
			return true;
		}

		// --- Effects ---
		case "add-blur": {
			const target = selectedElements.find((el) =>
				isVisualTrackType(el.trackType),
			);
			if (!target) return false;
			const cmd = new AddClipEffectCommand({
				trackId: target.trackId,
				elementId: target.elementId,
				effectType: "blur",
			});
			editor.command.execute({ command: cmd });
			const effectId = cmd.getEffectId();
			if (effectId && action.intensity !== undefined) {
				editor.command.execute({
					command: new UpdateClipEffectParamsCommand({
						trackId: target.trackId,
						elementId: target.elementId,
						effectId,
						params: { intensity: action.intensity },
					}),
				});
			}
			return true;
		}

		case "set-blur-intensity": {
			const target = selectedElements.find((el) =>
				isVisualTrackType(el.trackType),
			);
			if (!target) return false;
			const blurEffect = target.effects.find((e) => e.type === "blur");
			if (!blurEffect) {
				// Aucun flou présent : en ajouter un avec cette intensité
				const addCmd = new AddClipEffectCommand({
					trackId: target.trackId,
					elementId: target.elementId,
					effectType: "blur",
				});
				editor.command.execute({ command: addCmd });
				const newId = addCmd.getEffectId();
				if (newId) {
					editor.command.execute({
						command: new UpdateClipEffectParamsCommand({
							trackId: target.trackId,
							elementId: target.elementId,
							effectId: newId,
							params: { intensity: action.intensity },
						}),
					});
				}
			} else {
				// Mettre à jour l'effet flou existant
				const tracks = editor.scenes.getActiveScene().tracks;
				const track = findTrackInSceneTracks({
					tracks,
					trackId: target.trackId,
				});
				const element = track?.elements.find(
					(el) => el.id === target.elementId,
				);
				const effects =
					"effects" in (element ?? {})
						? ((element as { effects?: { id: string; type: string }[] })
								.effects ?? [])
						: [];
				const existing = effects.find((e) => e.type === "blur");
				if (existing) {
					editor.command.execute({
						command: new UpdateClipEffectParamsCommand({
							trackId: target.trackId,
							elementId: target.elementId,
							effectId: existing.id,
							params: { intensity: action.intensity },
						}),
					});
				}
			}
			return true;
		}

		case "remove-effect": {
			const target = selectedElements.find((el) =>
				isVisualTrackType(el.trackType),
			);
			if (!target) return false;
			const tracks = editor.scenes.getActiveScene().tracks;
			const track = findTrackInSceneTracks({
				tracks,
				trackId: target.trackId,
			});
			const element = track?.elements.find(
				(el) => el.id === target.elementId,
			);
			const effects =
				"effects" in (element ?? {})
					? ((element as { effects?: { id: string; type: string }[] })
							.effects ?? [])
					: [];
			const toRemove = effects.filter(
				(e) => e.type === action.effectType,
			);
			for (const eff of toRemove) {
				editor.command.execute({
					command: new RemoveClipEffectCommand({
						trackId: target.trackId,
						elementId: target.elementId,
						effectId: eff.id,
					}),
				});
			}
			return toRemove.length > 0;
		}

		// --- Timeline ---
		case "split-at-playhead": {
			const splitTime = editor.playback.getCurrentTime();
			editor.command.execute({
				command: new SplitElementsCommand({ elements: refs, splitTime }),
			});
			return true;
		}

		case "split-at-time": {
			// action.seconds is relative to the clip start
			const target = selectedElements[0];
			if (!target) return false;
			const clipStartTime = mediaTimeFromSeconds({
				seconds: target.startSeconds,
			});
			const offsetTime = mediaTimeFromSeconds({ seconds: action.seconds });
			const splitTime = (clipStartTime +
				offsetTime) as ReturnType<typeof mediaTimeFromSeconds>;
			editor.command.execute({
				command: new SplitElementsCommand({ elements: refs, splitTime }),
			});
			return true;
		}

		case "delete": {
			editor.command.execute({
				command: new DeleteElementsCommand({ elements: refs }),
			});
			return true;
		}

		case "duplicate": {
			editor.command.execute({
				command: new DuplicateElementsCommand({ elements: refs }),
			});
			return true;
		}

		case "set-speed": {
			const rate = Math.max(0.1, Math.min(8, action.rate));
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements
						.filter((el) =>
							el.type === "video" || el.type === "audio",
						)
						.map((el) => ({
							trackId: el.trackId,
							elementId: el.elementId,
							patch: { retime: { rate } } as never,
						})),
				}),
			});
			return true;
		}

		case "trim-start": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements.map((el) => ({
						trackId: el.trackId,
						elementId: el.elementId,
						patch: {
							trimStart: mediaTimeFromSeconds({ seconds: action.seconds }),
						} as never,
					})),
				}),
			});
			return true;
		}

		case "trim-end": {
			editor.command.execute({
				command: new UpdateElementsCommand({
					updates: selectedElements.map((el) => ({
						trackId: el.trackId,
						elementId: el.elementId,
						patch: {
							trimEnd: mediaTimeFromSeconds({ seconds: action.seconds }),
						} as never,
					})),
				}),
			});
			return true;
		}

		default:
			return false;
	}
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isVisualTrackType(trackType: string): boolean {
	return ["video", "text", "graphic"].includes(trackType);
}

function isVisualElement(el: ScormStudioEditorElementContext): boolean {
	const visualElementTypes = ["video", "image", "text", "graphic", "sticker"];

	return (
		isVisualTrackType(el.trackType) ||
		visualElementTypes.includes(el.type)
	);
}

/**
 * Build an ScormStudioEditorElementContext from the live editor state for
 * the currently selected elements.
 */
export function buildEditorContextFromSelection(editor: EditorCore): {
	selectedElements: ScormStudioEditorElementContext[];
	playheadSeconds: number;
	totalDurationSeconds: number;
} {
	const selectedRefs = editor.selection.getSelectedElements();
	const tracks = editor.scenes.getActiveSceneOrNull()?.tracks ?? null;
	const playheadSeconds = mediaTimeToSeconds({
		time: editor.playback.getCurrentTime(),
	});

	let totalDuration = 0;
	if (tracks) {
		const allTracks = [
			...tracks.overlay,
			tracks.main,
			...tracks.audio,
		];
		for (const track of allTracks) {
			for (const el of track.elements) {
				const end = el.startTime + el.duration;
				if (end > totalDuration) totalDuration = end;
			}
		}
	}
	const totalDurationSeconds = mediaTimeToSeconds({
		time: totalDuration as ReturnType<typeof mediaTimeFromSeconds>,
	});

	const selectedElements: ScormStudioEditorElementContext[] = [];

	if (!tracks) {
		return { selectedElements, playheadSeconds, totalDurationSeconds };
	}

	for (const ref of selectedRefs) {
		const track = findTrackInSceneTracks({ tracks, trackId: ref.trackId });
		if (!track) continue;
		const element = track.elements.find((el) => el.id === ref.elementId);
		if (!element) continue;

		const effects =
			"effects" in element && Array.isArray(element.effects)
				? (element.effects as { id: string; type: string; params: Record<string, unknown> }[]).map(
						(e) => ({
							type: e.type,
							params: e.params as Record<string, number | string | boolean>,
						}),
					)
				: [];

		selectedElements.push({
			type: element.type,
			name: element.name,
			trackId: ref.trackId,
			elementId: ref.elementId,
			trackType: track.type,
			durationSeconds: mediaTimeToSeconds({ time: element.duration }),
			startSeconds: mediaTimeToSeconds({ time: element.startTime }),
			params: (element.params ?? {}) as Record<
				string,
				number | string | boolean
			>,
			effects,
		});
	}

	return { selectedElements, playheadSeconds, totalDurationSeconds };
}
