"use client";

// scorm-studio-embed: assistant IA montage vidéo (pont postMessage)

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { requestScormStudioAi, requestScormStudioGenerateSequence } from "@/integrations/scorm-studio-bridge";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import {
	parseEditorActionsFromText,
	executeEditorActions,
	buildEditorContextFromSelection,
} from "@/integrations/scorm-studio-editor-actions";
import { useEditor } from "@/editor/use-editor";
import { cn } from "@/utils/ui";
import { MagicWand05Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

type ChatMessage = {
	role: "user" | "assistant";
	content: string;
	streaming?: boolean;
	error?: boolean;
	hasActions?: boolean;
};

const QUICK_ACTIONS = [
	{
		label: "Script de narration",
		prompt:
			"Rédige un script de narration voix-off pour une vidéo de formation. Un paragraphe par segment, ton naturel et pédagogique. Réponds uniquement avec le script, sans introduction.",
	},
	{
		label: "Titre de la vidéo",
		prompt:
			"Propose 3 titres courts et percutants pour une vidéo de formation. Un titre par ligne, sans numérotation ni guillemets.",
	},
	{
		label: "Description",
		prompt:
			"Rédige une description courte (2 à 3 phrases) pour présenter une vidéo de formation. Ton professionnel, en français. Réponds uniquement avec le texte final.",
	},
	{
		label: "Sous-titres",
		prompt:
			"Génère des sous-titres pour une vidéo de formation d'environ 2 minutes. Format : une phrase par ligne, phrases courtes, lisibles à l'écran. Réponds uniquement avec les lignes de sous-titres.",
	},
	{
		label: "Points clés",
		prompt:
			"Liste 5 points clés que l'apprenant doit retenir après avoir regardé la vidéo. Une puce par ligne, sans numérotation.",
	},
	{
		label: "Intro avant la vidéo",
		prompt:
			"Rédige un court texte d'introduction (3 à 4 phrases) à afficher avant une vidéo de formation. Ton engageant, en français.",
	},
] as const;

const SELECTION_QUICK_ACTIONS = [
	{
		label: "Rotation 90°",
		prompt: "Fais une rotation de 90° à droite sur l'élément sélectionné.",
	},
	{
		label: "Retourner ↔",
		prompt: "Retourne horizontalement l'élément sélectionné.",
	},
	{
		label: "Opacité 50 %",
		prompt: "Règle l'opacité de l'élément sélectionné à 50 %.",
	},
	{
		label: "Ajouter flou",
		prompt: "Ajoute un effet de flou modéré à l'élément sélectionné.",
	},
	{
		label: "Couper ici",
		prompt: "Coupe l'élément sélectionné à la position actuelle de la tête de lecture.",
	},
	{
		label: "Vitesse ×2",
		prompt: "Passe l'élément sélectionné à vitesse double (×2).",
	},
	{
		label: "Volume 50 %",
		prompt: "Règle le volume de l'élément sélectionné à 50 %.",
	},
	{
		label: "Centrer",
		prompt: "Centre l'élément sélectionné (position 0, 0).",
	},
] as const;

function storageKey(courseId: string): string {
	return `scorm-studio-ai-opencut-${courseId}`;
}

export function AiAssistantSection() {
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const courses = useScormStudioStore((state) => state.courses);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);
	const isAiLoading = useScormStudioStore((state) => state.isAiLoading);
	const lastAiError = useScormStudioStore((state) => state.lastAiError);
	const setLastAiError = useScormStudioStore((state) => state.setLastAiError);
	const setPendingTtsScript = useScormStudioStore((state) => state.setPendingTtsScript);
	const requestAssetsTab = useScormStudioStore((state) => state.requestAssetsTab);
	const isGeneratingSequence = useScormStudioStore((state) => state.isGeneratingSequence);

	const editor = useEditor();
	const selectedElements = useEditor(
		(e) => e.selection.getSelectedElements(),
	);
	const hasSelection = selectedElements.length > 0;

	const [selectedCourseId, setSelectedCourseId] = useState("");
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [input, setInput] = useState("");
	const [conversationId, setConversationId] = useState<string | null>(null);
	const messagesRef = useRef<HTMLDivElement>(null);
	const [mode, setMode] = useState<"chat" | "director">("chat");
	const [directorPrompt, setDirectorPrompt] = useState("");
	const [directorSlideCount, setDirectorSlideCount] = useState(4);
	const [directorWithImages, setDirectorWithImages] = useState(true);
	const [directorProgress, setDirectorProgress] = useState<{ step: number; total: number; message: string } | null>(null);
	const [directorError, setDirectorError] = useState<string | null>(null);
	const [directorDone, setDirectorDone] = useState(false);

	useEffect(() => {
		if (defaultCourseId) {
			setSelectedCourseId(String(defaultCourseId));
		} else if (courses[0]?.id) {
			setSelectedCourseId(String(courses[0].id));
		}
	}, [courses, defaultCourseId]);

	useEffect(() => {
		if (!selectedCourseId) {
			return;
		}

		try {
			const raw = localStorage.getItem(storageKey(selectedCourseId));
			if (!raw) {
				setMessages([]);
				setConversationId(null);

				return;
			}

			const saved = JSON.parse(raw) as {
				conversationId?: string;
				messages?: ChatMessage[];
			};

			if (saved.conversationId && Array.isArray(saved.messages) && saved.messages.length > 0) {
				setConversationId(saved.conversationId);
				setMessages(saved.messages.filter((message) => !message.streaming && !message.error));
			} else {
				setMessages([]);
				setConversationId(null);
			}
		} catch {
			setMessages([]);
			setConversationId(null);
		}
	}, [selectedCourseId]);

	const scrollToBottom = useCallback(() => {
		window.requestAnimationFrame(() => {
			if (messagesRef.current) {
				messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
			}
		});
	}, []);

	useEffect(() => {
		void scrollToBottom();
	}, [messages, scrollToBottom]);

	function saveConversation(nextMessages: ChatMessage[], nextConversationId: string | null) {
		if (!selectedCourseId || !nextConversationId) {
			return;
		}

		const completed = nextMessages.filter((message) => !message.streaming && !message.error);
		if (completed.length === 0) {
			return;
		}

		try {
			localStorage.setItem(
				storageKey(selectedCourseId),
				JSON.stringify({
					conversationId: nextConversationId,
					messages: completed,
				}),
			);
		} catch {
			// quota ou mode privé
		}
	}

	async function sendMessage(text: string) {
		const trimmed = text.trim();

		if (!trimmed || isAiLoading || !selectedCourseId) {
			return;
		}

		setLastAiError(null);
		setInput("");

		// Capture editor context before sending (selection may change during streaming)
		const editorCtx = buildEditorContextFromSelection(editor);
		const hasEditorSelection = editorCtx.selectedElements.length > 0;
		const context = hasEditorSelection ? "opencut" : "course";

		const userMessage: ChatMessage = { role: "user", content: trimmed };
		const assistantMessage: ChatMessage = { role: "assistant", content: "", streaming: true };

		setMessages((current) => [...current, userMessage, assistantMessage]);

		try {
			const result = await requestScormStudioAi({
				message: trimmed,
				courseId: Number(selectedCourseId),
				conversationId: conversationId ?? undefined,
				context,
				editorContext: hasEditorSelection ? editorCtx : undefined,
				onDelta: (delta) => {
					setMessages((current) => {
						const next = [...current];
						const last = next[next.length - 1];

						if (last?.role === "assistant") {
							last.content += delta;
						}

						return next;
					});
					void scrollToBottom();
				},
			});

			// Parse and execute editor actions from the response
			const actions = parseEditorActionsFromText(result.content || "");
			if (actions.length > 0 && editorCtx.selectedElements.length > 0) {
				executeEditorActions({
					editor,
					actions,
					selectedElements: editorCtx.selectedElements,
				});
			}

			setMessages((current) => {
				const next = [...current];
				const last = next[next.length - 1];

				if (last?.role === "assistant") {
					last.streaming = false;
					last.content = result.content || last.content;
					last.hasActions = actions.length > 0;
				}

				saveConversation(next, result.conversationId ?? conversationId);

				return next;
			});

			if (result.conversationId) {
				setConversationId(result.conversationId);
			}
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "La génération a échoué.";

			setMessages((current) => {
				const next = [...current];
				const last = next[next.length - 1];

				if (last?.role === "assistant") {
					last.content = message;
					last.streaming = false;
					last.error = true;
				}

				return next;
			});
		}
	}

	function runQuickAction(prompt: string) {
		void sendMessage(prompt);
	}

	async function handleGenerateSequence() {
		const trimmed = directorPrompt.trim();
		if (!trimmed || isGeneratingSequence || !selectedCourseId) return;
		setDirectorError(null);
		setDirectorDone(false);
		setDirectorProgress({ step: 0, total: directorSlideCount, message: "Génération du script…" });
		try {
			await requestScormStudioGenerateSequence(
				{ prompt: trimmed, slideCount: directorSlideCount, courseId: Number(selectedCourseId), withImages: directorWithImages },
				(step, total, message) => setDirectorProgress({ step, total, message }),
			);
			setDirectorProgress(null);
			setDirectorDone(true);
			setDirectorPrompt("");
		} catch (error) {
			setDirectorProgress(null);
			setDirectorError(error instanceof Error ? error.message : "Génération échouée.");
		}
	}

	function clearConversation() {
		setMessages([]);
		setConversationId(null);
		setInput("");
		setLastAiError(null);

		if (selectedCourseId) {
			try {
				localStorage.removeItem(storageKey(selectedCourseId));
			} catch {
				// rien à faire
			}
		}
	}

	async function copyText(text: string) {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			// clipboard indisponible
		}
	}

	function useForTts(text: string) {
		setPendingTtsScript(text.trim());
		requestAssetsTab("voice");
	}

	const canSend =
		isReady &&
		!isAiLoading &&
		input.trim().length > 0 &&
		selectedCourseId !== "" &&
		courses.length > 0;

	if (!isEmbedded) {
		return null;
	}

	if (!isReady) {
		return (
			<div className="text-muted-foreground flex h-full items-center justify-center px-4 py-10 text-center text-xs">
				Connexion à SCORM Studio…
			</div>
		);
	}

	if (courses.length === 0) {
		return (
			<div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 px-4 py-10 text-center">
				<HugeiconsIcon icon={MagicWand05Icon} className="size-6 opacity-40" />
				<p className="text-xs">Créez une formation pour utiliser l'assistant IA.</p>
			</div>
		);
	}

	if (mode === "director") {
		return (
			<div className="flex h-full min-h-0 flex-col">
				<div className="shrink-0 space-y-2 border-b border-border/60 px-3 py-2.5">
					<div className="flex items-center justify-between gap-2">
						<div className="flex min-w-0 items-center gap-2">
							<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[10px] font-bold text-white">❖</span>
							<div className="min-w-0">
								<p className="truncate text-xs font-semibold">Directeur IA</p>
								<p className="text-muted-foreground truncate text-[10px]">Générer une séquence</p>
							</div>
						</div>
						<div className="flex shrink-0 items-center gap-0.5 rounded-md border border-border/60 bg-muted/40 p-0.5">
							<button type="button" onClick={() => setMode("chat")} className="rounded px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors">Chat</button>
							<button type="button" onClick={() => setMode("director")} className="rounded bg-violet-600 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">❖ Séquence</button>
						</div>
					</div>
					{courses.length > 1 ? (<Select value={selectedCourseId} onValueChange={setSelectedCourseId}><SelectTrigger className="h-8 w-full text-xs"><SelectValue placeholder="Choisir une formation" /></SelectTrigger><SelectContent>{courses.map((course) => (<SelectItem key={course.id} value={String(course.id)}>{course.title}</SelectItem>))}</SelectContent></Select>) : null}
				</div>
				<div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
					{directorDone ? (
						<div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-center">
							<p className="text-xs font-semibold text-green-800">Séquence générée !</p>
							<p className="text-[10px] text-green-700 mt-1">Les médias ont été ajoutés à la timeline.</p>
							<button type="button" onClick={() => { setDirectorDone(false); setDirectorPrompt(""); }} className="mt-2 rounded px-3 py-1 text-[11px] font-medium text-green-700 hover:bg-green-100 transition-colors">Nouvelle séquence</button>
						</div>
					) : directorProgress ? (
						<div className="space-y-3">
							<div className="flex items-center gap-2">
								<svg className="h-4 w-4 animate-spin text-violet-500 shrink-0" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
								<p className="text-xs">{directorProgress.message}</p>
							</div>
							{directorProgress.total > 0 ? (<div className="space-y-1"><div className="flex justify-between text-[10px] text-muted-foreground"><span>Progression</span><span>{directorProgress.step}/{directorProgress.total}</span></div><div className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-violet-600 transition-all duration-300" style={{ width: `${Math.round((directorProgress.step / directorProgress.total) * 100)}%` }} /></div></div>) : null}
						</div>
					) : (
						<div className="space-y-3">
							<div>
								<label className="text-[11px] font-medium">Décrivez votre vidéo</label>
								<Textarea value={directorPrompt} onChange={(e) => setDirectorPrompt(e.target.value)} placeholder="Accueil des nouveaux salariés : process RH, badges, outils…" rows={3} className="mt-1 resize-none text-xs" disabled={isGeneratingSequence} />
							</div>
							<div>
								<label className="text-[11px] font-medium">Nombre de diapositives</label>
								<div className="mt-1 flex items-center gap-2">{[2, 3, 4, 5, 6, 8].map((n) => (<button key={n} type="button" onClick={() => setDirectorSlideCount(n)} className={cn("h-7 w-7 rounded-md border text-[11px] font-medium transition-colors", directorSlideCount === n ? "border-violet-600 bg-violet-600 text-white" : "border-border/70 bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground")} disabled={isGeneratingSequence}>{n}</button>))}</div>
							</div>
							<label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={directorWithImages} onChange={(e) => setDirectorWithImages(e.target.checked)} disabled={isGeneratingSequence} className="accent-violet-600" /><span className="text-[11px]">Générer les images</span></label>
							{directorError ? <p className="text-[10px] text-destructive">{directorError}</p> : null}
						</div>
					)}
				</div>
				{!directorProgress && !directorDone ? (
					<div className="shrink-0 border-t border-border/60 p-3">
						<Button type="button" className="w-full text-xs bg-violet-600 hover:bg-violet-700" disabled={isGeneratingSequence || !directorPrompt.trim() || !selectedCourseId} onClick={() => void handleGenerateSequence()}>{isGeneratingSequence ? "Génération…" : "❖ Générer la séquence"}</Button>
						<p className="text-muted-foreground mt-1.5 text-center text-[10px]">Narration + images ajoutées automatiquement</p>
					</div>
				) : null}
			</div>
		);
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<div className="shrink-0 space-y-2 border-b border-border/60 px-3 py-2.5">
				<div className="flex items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-2">
					<span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[10px] font-bold text-white">
						✦
					</span>
					<div className="min-w-0">
						<p className="truncate text-xs font-semibold">Assistant IA</p>
						<p className="text-muted-foreground truncate text-[10px]">
							{hasSelection ? `${selectedElements.length} élément${selectedElements.length > 1 ? "s" : ""} sélectionné${selectedElements.length > 1 ? "s" : ""}` : "Montage vidéo"}
						</p>
					</div>
				</div>
					<div className="ml-2 flex shrink-0 items-center gap-0.5 rounded-md border border-border/60 bg-muted/40 p-0.5">
						<button type="button" onClick={() => setMode("chat")} className="rounded bg-background px-2 py-0.5 text-[10px] font-medium text-foreground shadow-sm">Chat</button>
						<button type="button" onClick={() => setMode("director")} className="rounded px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground">❖ Séquence</button>
					</div>
					{messages.length > 0 ? (
						<button
							type="button"
							onClick={clearConversation}
							className="text-muted-foreground hover:text-foreground shrink-0 rounded px-2 py-1 text-[10px] transition-colors hover:bg-muted/60"
						>
							Effacer
						</button>
					) : null}
				</div>

				{courses.length > 1 ? (
					<Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
						<SelectTrigger className="h-8 w-full text-xs">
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
				) : null}
			</div>

		<div ref={messagesRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
			{messages.length === 0 ? (
				<>
					{hasSelection ? (
						<>
							<p className="text-muted-foreground px-1 text-center text-[11px] leading-relaxed">
								Élément sélectionné — demandez une modification
							</p>
							<div className="space-y-1.5">
								{SELECTION_QUICK_ACTIONS.map((action) => (
									<button
										key={action.label}
										type="button"
										disabled={isAiLoading}
										onClick={() => runQuickAction(action.prompt)}
										className="hover:border-foreground/20 w-full rounded-lg border border-violet-200/70 px-3 py-2 text-left text-[11px] text-muted-foreground transition-colors hover:bg-violet-50/40 hover:text-foreground disabled:opacity-50"
									>
										<span className="font-medium">{action.label}</span>
									</button>
								))}
							</div>
						</>
					) : (
						<>
							<p className="text-muted-foreground px-1 text-center text-[11px] leading-relaxed">
								Script, titres, sous-titres…
							</p>
							<div className="space-y-1.5">
								{QUICK_ACTIONS.map((action) => (
									<button
										key={action.label}
										type="button"
										disabled={isAiLoading}
										onClick={() => runQuickAction(action.prompt)}
										className="hover:border-foreground/20 w-full rounded-lg border border-border/70 px-3 py-2 text-left text-[11px] text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground disabled:opacity-50"
									>
										<span className="font-medium">{action.label}</span>
									</button>
								))}
							</div>
						</>
					)}
				</>
			) : (
					messages.map((message, index) => (
						<div
							key={index}
							className={cn(
								"flex flex-col gap-1",
								message.role === "user" ? "items-end" : "items-start",
							)}
						>
							{message.role === "user" ? (
								<div className="max-w-[90%] rounded-2xl rounded-br-sm bg-violet-600 px-3 py-2 text-[11px] leading-relaxed text-white">
									{message.content}
								</div>
							) : (
								<div className="w-full">
									<div
										className={cn(
											"rounded-2xl rounded-tl-sm border px-3 py-2.5 text-[11px] leading-relaxed",
											message.error
												? "border-destructive/30 bg-destructive/5 text-destructive"
												: "border-border/70 bg-background",
										)}
									>
										<p className="whitespace-pre-wrap">
											{message.content}
											{message.streaming ? (
												<span className="ml-0.5 inline-block animate-pulse">▍</span>
											) : null}
										</p>
									</div>
									{!message.streaming && !message.error && message.content ? (
											<div className="mt-1 flex flex-wrap gap-1">
												{message.hasActions ? (
													<span className="rounded px-1.5 py-0.5 text-[10px] font-medium text-violet-700 bg-violet-50 border border-violet-200/60">
														✓ Actions appliquées
													</span>
												) : null}
												<button
													type="button"
													onClick={() => void copyText(message.content)}
													className="text-muted-foreground hover:text-foreground rounded px-1.5 py-0.5 text-[10px] transition-colors hover:bg-muted/60"
												>
													Copier
												</button>
												<button
													type="button"
													onClick={() => useForTts(message.content)}
													className="rounded px-1.5 py-0.5 text-[10px] text-violet-600 transition-colors hover:bg-violet-50 hover:text-violet-800"
												>
													Utiliser pour TTS
												</button>
											</div>
										) : null}
								</div>
							)}
						</div>
					))
				)}
			</div>

			<div className="shrink-0 space-y-2 border-t border-border/60 p-3">
				{lastAiError ? (
					<p className="text-destructive text-[10px] leading-relaxed">{lastAiError}</p>
				) : null}

				<div className="flex items-end gap-2">
				<Textarea
					value={input}
					onChange={(event) => setInput(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter" && !event.shiftKey) {
							event.preventDefault();
							void sendMessage(input);
						}
					}}
					placeholder={hasSelection ? "Que faire avec l'élément sélectionné ?" : "Posez votre question…"}
					rows={2}
					disabled={isAiLoading}
					className="min-h-14 resize-none text-xs"
				/>
					<Button
						type="button"
						size="sm"
						className="h-9 shrink-0 px-3 text-xs"
						disabled={!canSend}
						onClick={() => void sendMessage(input)}
					>
						{isAiLoading ? "…" : "Envoyer"}
					</Button>
				</div>
				<p className="text-muted-foreground text-center text-[10px]">Entrée pour envoyer</p>
			</div>
		</div>
	);
}
