"use client";

// scorm-studio-embed: liste des projets cloud sur /projects

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OcVideoIcon } from "@/components/icons";
import { isScormStudioEmbedded } from "@/integrations/scorm-studio-types";
import type { ScormStudioCloudProjectSummary } from "@/integrations/scorm-studio-types";
import {
	importCloudProjectIntoLocal,
	requestScormStudioListProjects,
	requestScormStudioLoadProject,
} from "@/integrations/scorm-studio-cloud-sync";
import { useScormStudioStore } from "@/integrations/scorm-studio-store";
import { formatDate } from "@/utils/date";
import { HugeiconsIcon } from "@hugeicons/react";
import { CloudIcon, RefreshIcon } from "@hugeicons/core-free-icons";

export function CloudProjectsSection() {
	const router = useRouter();
	const [mounted, setMounted] = useState(false);
	const isEmbedded = isScormStudioEmbedded();
	const isReady = useScormStudioStore((state) => state.isReady);
	const parentOrigin = useScormStudioStore((state) => state.parentOrigin);
	const defaultCourseId = useScormStudioStore((state) => state.defaultCourseId);
	const orgProjectsUpdatedAt = useScormStudioStore((state) => state.orgProjectsUpdatedAt);
	const [projects, setProjects] = useState<ScormStudioCloudProjectSummary[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const [loadingProjectId, setLoadingProjectId] = useState<number | null>(null);

	useEffect(() => {
		setMounted(true);
	}, []);

	const loadProjects = useCallback(async () => {
		if (!mounted || !isEmbedded || !isReady || !parentOrigin) {
			return;
		}

		setIsLoading(true);

		try {
			const result = await requestScormStudioListProjects({
				course_id: defaultCourseId ?? undefined,
			});
			setProjects(result.data);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Impossible de charger les projets cloud.",
			);
		} finally {
			setIsLoading(false);
		}
	}, [defaultCourseId, isEmbedded, isReady, mounted, parentOrigin]);

	useEffect(() => {
		void loadProjects();
	}, [loadProjects]);

	useEffect(() => {
		if (orgProjectsUpdatedAt) {
			void loadProjects();
		}
	}, [orgProjectsUpdatedAt, loadProjects]);

	if (!mounted || !isEmbedded) {
		return null;
	}

	const handleOpenProject = async (projectId: number) => {
		setLoadingProjectId(projectId);

		try {
			const result = await requestScormStudioLoadProject({ id: projectId });
			const opencutId = await importCloudProjectIntoLocal({
				projectData: result.project.project_data,
			});

			useScormStudioStore.getState().setCloudProjectMeta({
				cloudProjectId: result.project.id,
				cloudVisibility: result.project.visibility,
				lastCloudSyncAt: result.project.updated_at,
				cloudSyncError: null,
			});
			useScormStudioStore.getState().setCloudSyncStatus("saved");

			router.push(`/editor/${opencutId}`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Impossible d'ouvrir ce projet cloud.",
			);
		} finally {
			setLoadingProjectId(null);
		}
	};

	return (
		<section className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 pb-8">
			<div className="flex items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<HugeiconsIcon icon={CloudIcon} className="text-muted-foreground size-5" />
					<h2 className="text-base font-medium">Projets cloud</h2>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={() => void loadProjects()}
					disabled={isLoading}
					className="gap-1.5"
				>
					<HugeiconsIcon icon={RefreshIcon} className={isLoading ? "animate-spin" : ""} />
					Actualiser
				</Button>
			</div>

			<p className="text-muted-foreground text-sm">
				Sauvegardés sur SCORM Studio. Accessibles sur tous vos appareils.
			</p>

			{isLoading ? (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{Array.from({ length: 3 }).map((_, index) => (
						<Skeleton key={`cloud-skeleton-${index}`} className="aspect-video w-full rounded-xl" />
					))}
				</div>
			) : projects.length === 0 ? (
				<div className="text-muted-foreground rounded-xl border border-dashed px-6 py-10 text-center text-sm">
					Aucun projet cloud pour le moment. Ouvrez un projet et il sera synchronisé
					automatiquement.
				</div>
			) : (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{projects.map((project) => (
						<Card
							key={project.id}
							className="bg-background overflow-hidden border p-0 shadow-none"
						>
							<div className="bg-muted relative aspect-video">
								{project.thumbnail ? (
									<Image
										src={project.thumbnail}
										alt=""
										fill
										className="object-cover"
										unoptimized
									/>
								) : (
									<div className="flex size-full items-center justify-center">
										<OcVideoIcon className="text-muted-foreground size-10" />
									</div>
								)}
							</div>
							<CardContent className="flex flex-col gap-3 p-4">
								<div>
									<h3 className="line-clamp-2 text-sm font-medium">{project.name}</h3>
									<p className="text-muted-foreground mt-1 text-xs">
										{project.is_owner ? "Vous" : project.user_name ?? "Membre"}
										{" · "}
										{project.visibility === "organization" ? "Organisation" : "Privé"}
									</p>
									{project.updated_at ? (
										<p className="text-muted-foreground mt-1 text-xs">
											Modifié {formatDate({ date: new Date(project.updated_at) })}
										</p>
									) : null}
								</div>
								<Button
									size="sm"
									onClick={() => void handleOpenProject(project.id)}
									disabled={loadingProjectId === project.id}
								>
									{loadingProjectId === project.id ? "Chargement…" : "Ouvrir"}
								</Button>
							</CardContent>
						</Card>
					))}
				</div>
			)}
		</section>
	);
}
