"use client";

// scorm-studio-embed: handshake postMessage (ready + init) sur toutes les pages iframe

import { useEffect } from "react";
import {
	isAllowedParentOrigin,
	isScormStudioEmbedded,
	parseScormStudioInboundMessage,
	postToScormStudioParent,
	type ScormStudioInitPayload,
	type ScormStudioProjectErrorPayload,
	type ScormStudioProjectLoadedPayload,
	type ScormStudioProjectsListPayload,
} from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";

const MESSAGE_READY = "scorm-studio:ready";

export function ScormStudioHandshake() {
	const applyInit = useScormStudioStore((state) => state.applyInit);
	const resolvePendingProjectsList = useScormStudioStore(
		(state) => state.resolvePendingProjectsList,
	);
	const clearPendingProjectsList = useScormStudioStore(
		(state) => state.clearPendingProjectsList,
	);
	const clearPendingProjectLoad = useScormStudioStore(
		(state) => state.clearPendingProjectLoad,
	);
	const isReady = useScormStudioStore((state) => state.isReady);

	useEffect(() => {
		if (!isScormStudioEmbedded()) {
			return;
		}

		const announceReady = () => {
			postToScormStudioParent({ type: MESSAGE_READY });
		};

		announceReady();

		const retryInterval = window.setInterval(() => {
			if (!useScormStudioStore.getState().isReady) {
				announceReady();
			}
		}, 2_000);

		const handleMessage = (event: MessageEvent) => {
			if (event.source !== window.parent) {
				return;
			}

			if (!isAllowedParentOrigin({ origin: event.origin })) {
				return;
			}

			const message = parseScormStudioInboundMessage(event.data);

			if (!message) {
				return;
			}

			if (message.type === "scorm-studio:init") {
				applyInit(message.payload as ScormStudioInitPayload);
				return;
			}

			// Réponses projets cloud — nécessaires sur /projects (bridge complet monté seulement dans l'éditeur)
			if (message.type === "scorm-studio:projects-list" && message.requestId) {
				resolvePendingProjectsList(
					message.requestId,
					message.payload as ScormStudioProjectsListPayload,
				);
				return;
			}

			if (message.type === "scorm-studio:projects-list-error" && message.requestId) {
				const errorPayload = message.payload as ScormStudioProjectErrorPayload;
				clearPendingProjectsList(
					message.requestId,
					new Error(errorPayload.message || "Impossible de charger les projets cloud."),
				);
				return;
			}

			if (message.type === "scorm-studio:project-loaded" && message.requestId) {
				clearPendingProjectLoad(
					message.requestId,
					message.payload as ScormStudioProjectLoadedPayload,
				);
				return;
			}

			if (message.type === "scorm-studio:project-load-error" && message.requestId) {
				const errorPayload = message.payload as ScormStudioProjectErrorPayload;
				clearPendingProjectLoad(
					message.requestId,
					undefined,
					new Error(errorPayload.message || "Chargement cloud impossible."),
				);
				return;
			}

			if (message.type === "scorm-studio:project-eclairs-spent") {
				const payload = message.payload as {
					opencutId?: string;
					eclairsSpent?: number;
				};

				if (payload.opencutId && typeof payload.eclairsSpent === "number") {
					useScormStudioStore
						.getState()
						.setProjectEclairsSpent(payload.opencutId, payload.eclairsSpent);
				}

				return;
			}
		};

		window.addEventListener("message", handleMessage);

		return () => {
			window.clearInterval(retryInterval);
			window.removeEventListener("message", handleMessage);
		};
	}, [
		applyInit,
		clearPendingProjectLoad,
		clearPendingProjectsList,
		resolvePendingProjectsList,
	]);

	useEffect(() => {
		if (!isScormStudioEmbedded() || isReady) {
			return;
		}

		postToScormStudioParent({ type: MESSAGE_READY });
	}, [isReady]);

	return null;
}
