"use client";

import { Separator } from "@/components/ui/separator";
import { type Tab, useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { TabBar } from "./tabbar";
import { Captions } from "@/subtitles/components/assets-view";
import { MediaView } from "./views/assets";
import { SettingsView } from "./views/settings";
import { SoundsView } from "@/sounds/components/assets-view";
import { StickersView } from "@/stickers/components/assets-view";
import { TextView } from "@/text/components/assets-view";
import { EffectsView } from "@/effects/components/assets-view";
import { useEffect } from "react"; // scorm-studio-embed
import { VoiceTtsView } from "@/components/editor/panels/assets/views/voice-tts"; // scorm-studio-embed
import { RecView } from "@/components/editor/panels/assets/views/rec-section"; // scorm-studio-embed
import { ImageGeneratorView } from "@/components/editor/panels/assets/views/image-generator-section"; // scorm-studio-embed
import { AiAssistantSection } from "@/components/editor/panels/assets/views/ai-assistant-section"; // scorm-studio-embed
import { useScormStudioStore } from "@/integrations/scorm-studio-store"; // scorm-studio-embed

function ScormStudioAssetsTabListener() {
	// scorm-studio-embed: bascule vers Voix quand l'IA envoie un script TTS
	const requestedAssetsTab = useScormStudioStore((state) => state.requestedAssetsTab);
	const requestAssetsTab = useScormStudioStore((state) => state.requestAssetsTab);
	const setActiveTab = useAssetsPanelStore((state) => state.setActiveTab);

	useEffect(() => {
		if (!requestedAssetsTab) {
			return;
		}

		setActiveTab(requestedAssetsTab as Tab);
		requestAssetsTab(null);
	}, [requestedAssetsTab, requestAssetsTab, setActiveTab]);

	return null;
}

export function AssetsPanel() {
	const { activeTab } = useAssetsPanelStore();

	const viewMap: Record<Tab, React.ReactNode> = {
		media: <MediaView />,
		voice: <VoiceTtsView />, // scorm-studio-embed
		rec: <RecView />, // scorm-studio-embed
		images: <ImageGeneratorView />, // scorm-studio-embed
		ai: <AiAssistantSection />, // scorm-studio-embed
		sounds: <SoundsView />,
		text: <TextView />,
		stickers: <StickersView />,
		effects: <EffectsView />,
		transitions: (
			<div className="text-muted-foreground p-4">
				Transitions view coming soon...
			</div>
		),
		captions: <Captions />,
		adjustment: (
			<div className="text-muted-foreground p-4">
				Adjustment view coming soon...
			</div>
		),
		settings: <SettingsView />,
	};

	return (
		<>
			<ScormStudioAssetsTabListener />
			<div className="panel bg-background flex h-full rounded-sm border overflow-hidden">
			<TabBar />
			<Separator orientation="vertical" />
			<div className="flex-1 overflow-hidden">{viewMap[activeTab]}</div>
		</div>
		</>
	);
}
