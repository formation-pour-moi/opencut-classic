"use client";

// scorm-studio-embed: médiathèque inline dans l'onglet Projet (clic → import)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	requestScormStudioImportLibraryMedia,
	requestScormStudioMediaList,
} from "@/integrations/scorm-studio-bridge";
import {
	isAllowedParentOrigin,
	isScormStudioEmbedded,
	mediaKindFromMime,
	type ScormStudioMediaItem,
} from "@/integrations/scorm-studio-types";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { cn } from "@/utils/ui";
import {
	Image02Icon,
	MusicNote03Icon,
	Video01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

const FILTER_LABELS = {
	"": "Tous",
	image: "Images",
	audio: "Audio",
	video: "Vidéos",
} as const;

const IMPORTABLE_TYPES = new Set(["image", "audio", "video"]);
const SKELETON_COUNT = 4;

function formatMediaSize(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} o`;
	}

	if (bytes < 1048576) {
		return `${(bytes / 1024).toFixed(1)} Ko`;
	}

	return `${(bytes / 1048576).toFixed(1)} Mo`;
}

function typeIcon(mimeType: string): IconSvgElement {
	const kind = mediaKindFromMime(mimeType);

	if (kind === "audio") {
		return MusicNote03Icon;
	}

	if (kind === "video") {
		return Video01Icon;
	}

	return Image02Icon;
}

function MediaSkeletonGrid() {
	return (
		<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
			{Array.from({ length: SKELETON_COUNT }, (_, index) => (
				<div key={index} className="overflow-hidden rounded-lg border border-border/50">
					<div className="aspect-video animate-pulse bg-muted" />
					<div className="h-3 w-4/5 animate-pulse rounded bg-muted p-2" />
				</div>
			))}
		</div>
	);
}

function MediaThumbnail({ item }: { item: ScormStudioMediaItem }) {
	const kind = mediaKindFromMime(item.mime_type);

	if (kind === "image") {
		return (
			<img
				src={item.thumbnail_url || item.url}
				alt=""
				className="h-full w-full object-cover"
				loading="lazy"
				decoding="async"
			/>
		);
	}

	if (kind === "video") {
		return (
			<>
				{item.thumbnail_url ? (
					<img
						src={item.thumbnail_url}
						alt=""
						className="h-full w-full object-cover"
						loading="lazy"
						decoding="async"
					/>
				) : (
					<video
						src={item.url}
						preload="metadata"
						muted
						playsInline
						className="h-full w-full object-cover"
					/>
				)}
				<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
					<span className="flex size-7 items-center justify-center rounded-full bg-black/45 text-white">
						<HugeiconsIcon icon={Video01Icon} className="size-3.5" />
					</span>
				</div>
			</>
		);
	}

	return (
		<div className="flex h-full w-full items-center justify-center bg-muted/40">
			<HugeiconsIcon icon={MusicNote03Icon} className="size-6 text-muted-foreground/60" />
		</div>
	);
}

export function MediathequeSection() {
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const courses = useScormStudioStore((state) => state.courses);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);

	const courseId = defaultCourseId ?? courses[0]?.id ?? null;

	const [filterType, setFilterType] = useState<string>("");
	const [searchInput, setSearchInput] = useState("");
	const [searchQuery, setSearchQuery] = useState("");
	const [media, setMedia] = useState<ScormStudioMediaItem[]>([]);
	const [page, setPage] = useState(1);
	const [lastPage, setLastPage] = useState(1);
	const [loading, setLoading] = useState(false);
	const [fetchError, setFetchError] = useState<string | null>(null);
	const [importStates, setImportStates] = useState<
		Record<number, "importing" | "success" | { error: string } | null>
	>({});

	const fetchIdRef = useRef(0);

	useEffect(() => {
		const timeout = window.setTimeout(() => {
			setSearchQuery(searchInput.trim());
		}, 300);

		return () => window.clearTimeout(timeout);
	}, [searchInput]);

	const visibleMedia = useMemo(
		() => media.filter((item) => IMPORTABLE_TYPES.has(mediaKindFromMime(item.mime_type))),
		[media],
	);

	const hasMore = page < lastPage;

	const fetchMedia = useCallback(
		async ({ append = false, targetPage = 1 }: { append?: boolean; targetPage?: number } = {}) => {
			if (!isReady || !courseId) {
				if (!courseId) {
					setMedia([]);
					setLastPage(1);
				}

				return;
			}

			const fetchId = ++fetchIdRef.current;
			setLoading(true);
			setFetchError(null);

			try {
				const result = await requestScormStudioMediaList({
					courseId: Number(courseId),
					page: targetPage,
					type: filterType || undefined,
					search: searchQuery || undefined,
				});

				if (fetchId !== fetchIdRef.current) {
					return;
				}

				setMedia((current) => (append ? [...current, ...result.data] : result.data));
				setPage(result.current_page);
				setLastPage(result.last_page);
			} catch (error) {
				if (fetchId !== fetchIdRef.current) {
					return;
				}

				const message =
					error instanceof Error ? error.message : "Impossible de charger la médiathèque.";
				setFetchError(message);

				if (!append) {
					setMedia([]);
					setLastPage(1);
				}
			} finally {
				if (fetchId === fetchIdRef.current) {
					setLoading(false);
				}
			}
		},
		[courseId, filterType, isReady, searchQuery],
	);

	useEffect(() => {
		if (!isEmbedded || !isReady) {
			setLoading(false);

			return;
		}

		if (!courseId) {
			return;
		}

		void fetchMedia({ targetPage: 1 });
	}, [courseId, fetchMedia, filterType, isEmbedded, isReady, searchQuery]);

	useEffect(() => {
		if (!isEmbedded || !isReady) {
			return;
		}

		const handleMessage = (event: MessageEvent) => {
			if (event.source !== window.parent) {
				return;
			}

			if (!isAllowedParentOrigin({ origin: event.origin })) {
				return;
			}

			const data = event.data;

			if (
				typeof data !== "object" ||
				data === null ||
				data.type !== "scorm-studio:media-changed"
			) {
				return;
			}

			const changedCourseId = data.payload?.courseId;

			if (changedCourseId != null && String(changedCourseId) !== String(courseId)) {
				return;
			}

			void fetchMedia({ targetPage: 1 });
		};

		window.addEventListener("message", handleMessage);

		return () => {
			window.removeEventListener("message", handleMessage);
		};
	}, [courseId, fetchMedia, isEmbedded, isReady]);

	async function handleImport(item: ScormStudioMediaItem) {
		if (!courseId) {
			return;
		}

		setImportStates((current) => ({ ...current, [item.id]: "importing" }));

		try {
			await requestScormStudioImportLibraryMedia({
				url: item.url,
				fileName: item.file_name,
				mimeType: item.mime_type,
				mediaId: item.id,
				courseId: Number(courseId),
				addToTimeline: false,
			});

			setImportStates((current) => ({ ...current, [item.id]: "success" }));
			window.setTimeout(() => {
				setImportStates((current) =>
					current[item.id] === "success" ? { ...current, [item.id]: null } : current,
				);
			}, 2000);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Import impossible.";
			setImportStates((current) => ({ ...current, [item.id]: { error: message } }));
		}
	}

	if (!isEmbedded) {
		return null;
	}

	if (!isReady) {
		return <MediaSkeletonGrid />;
	}

	if (!courseId) {
		return (
			<p className="text-muted-foreground py-4 text-center text-xs">
				Créez une formation pour accéder à la médiathèque.
			</p>
		);
	}

	return (
		<div className="flex flex-col gap-2.5">
			<p className="text-muted-foreground text-[11px] font-medium">Médiathèque</p>

			<Input
				value={searchInput}
				onChange={(event) => setSearchInput(event.target.value)}
				placeholder="Rechercher…"
				type="search"
				className="h-8 text-xs"
			/>

			<div className="flex flex-wrap gap-1">
				{(Object.entries(FILTER_LABELS) as [string, string][]).map(([value, label]) => (
					<button
						key={value || "all"}
						type="button"
						className={cn(
							"rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
							filterType === value
								? "border-foreground/20 bg-foreground text-background"
								: "border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground",
						)}
						onClick={() => setFilterType(value)}
					>
						{label}
					</button>
				))}
			</div>

			{fetchError ? (
				<p className="text-destructive text-xs leading-relaxed">{fetchError}</p>
			) : null}

			{loading && visibleMedia.length === 0 ? (
				<MediaSkeletonGrid />
			) : visibleMedia.length === 0 ? (
				<p className="text-muted-foreground py-6 text-center text-xs">Aucun média</p>
			) : (
				<ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
					{visibleMedia.map((item) => {
						const importState = importStates[item.id];
						const isImporting = importState === "importing";
						const isSuccess = importState === "success";
						const importError =
							importState && typeof importState === "object" && "error" in importState
								? importState.error
								: null;

						return (
							<li key={item.id}>
								<button
									type="button"
									disabled={isImporting}
									onClick={() => void handleImport(item)}
									className={cn(
										"group relative w-full overflow-hidden rounded-lg border border-border/60 bg-background text-left transition-colors",
										"hover:border-border hover:bg-accent/30",
										"disabled:pointer-events-none disabled:opacity-70",
										isSuccess && "border-green-500/50",
										importError && "border-destructive/50",
									)}
								>
									<div className="relative aspect-video overflow-hidden bg-muted">
										<MediaThumbnail item={item} />
										{isImporting ? (
											<div className="absolute inset-0 flex items-center justify-center bg-black/50">
												<span className="text-xs font-medium text-white">Import…</span>
											</div>
										) : null}
										{isSuccess ? (
											<div className="absolute inset-0 flex items-center justify-center bg-green-600/60">
												<span className="text-xs font-medium text-white">Ajouté</span>
											</div>
										) : null}
									</div>

									<div className="space-y-0.5 p-2">
										<p className="truncate text-[11px] font-medium leading-tight">
											{item.file_name}
										</p>
										<p className="text-muted-foreground text-[10px]">
											{formatMediaSize(item.size)}
										</p>
										{importError ? (
											<p className="text-destructive text-[10px] leading-tight">{importError}</p>
										) : null}
									</div>
								</button>
							</li>
						);
					})}
				</ul>
			)}

			{hasMore ? (
				<div className="flex justify-center pt-1">
					<Button
						type="button"
						size="sm"
						variant="ghost"
						className="h-7 text-xs"
						disabled={loading}
						onClick={() => void fetchMedia({ append: true, targetPage: page + 1 })}
					>
						{loading ? "Chargement…" : "Charger plus"}
					</Button>
				</div>
			) : null}
		</div>
	);
}
