import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Upload, X } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { ProjectIconPicker } from "renderer/routes/_authenticated/_dashboard/components/ProjectIconPicker";
import { TaskProjectIcon } from "renderer/routes/_authenticated/_dashboard/components/TaskProjectIcon";
import type { SessionProject } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

async function fileToIconDataUrl(file: File): Promise<string> {
	const bitmap = await createImageBitmap(file);
	try {
		const size = 96;
		const canvas = document.createElement("canvas");
		canvas.width = size;
		canvas.height = size;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("No canvas context");
		const scale = Math.max(size / bitmap.width, size / bitmap.height);
		const w = bitmap.width * scale;
		const h = bitmap.height * scale;
		ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
		return canvas.toDataURL("image/png");
	} finally {
		bitmap.close();
	}
}

export function ProjectDashboardHeader({
	project,
}: {
	project: SessionProject;
}) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [editingName, setEditingName] = useState(false);
	const [nameValue, setNameValue] = useState(project.name);
	const [uploading, setUploading] = useState(false);

	const save = async (changes: {
		name?: string;
		icon?: string | null;
		iconUrl?: string | null;
		color?: string | null;
	}) => {
		if (!activeHostUrl) return;
		try {
			await getHostServiceClientByUrl(
				activeHostUrl,
			).sessionProjects.updateAppearance.mutate({
				projectId: project.id,
				...changes,
			});
			await queryClient.invalidateQueries({
				queryKey: ["session-projects", activeHostUrl],
			});
		} catch (error) {
			toast.error(
				t({ message: `Failed to update project: ${errorMessage(error)}` }),
			);
		}
	};

	const submitName = () => {
		const trimmed = nameValue.trim();
		setEditingName(false);
		if (!trimmed || trimmed === project.name) {
			setNameValue(project.name);
			return;
		}
		void save({ name: trimmed });
	};

	const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		setUploading(true);
		try {
			const iconUrl = await fileToIconDataUrl(file);
			await save({ iconUrl, icon: null });
		} catch (error) {
			toast.error(
				t({ message: `Failed to upload icon: ${errorMessage(error)}` }),
			);
		} finally {
			setUploading(false);
		}
	};

	return (
		<header className="flex items-start gap-4">
			<div className="flex shrink-0 flex-col items-center gap-1">
				<ProjectIconPicker
					icon={project.icon}
					color={project.color}
					onChange={(value) => void save({ ...value, iconUrl: null })}
				>
					<button
						type="button"
						aria-label={t({ message: "Change icon" })}
						className="flex size-14 items-center justify-center overflow-hidden rounded-xl border bg-muted/40 transition-colors hover:bg-muted"
						style={
							project.color && !project.iconUrl
								? {
										borderColor: `${project.color}55`,
										backgroundColor: `${project.color}14`,
									}
								: undefined
						}
					>
						{project.iconUrl ? (
							<img
								src={project.iconUrl}
								alt={project.name}
								className="size-full object-cover"
							/>
						) : (
							<TaskProjectIcon
								icon={project.icon}
								color={project.color}
								className="size-7"
							/>
						)}
					</button>
				</ProjectIconPicker>
				<div className="flex items-center gap-0.5">
					<input
						ref={fileInputRef}
						type="file"
						accept="image/*"
						className="hidden"
						onChange={(event) => void handleFile(event)}
					/>
					<button
						type="button"
						disabled={uploading}
						onClick={() => fileInputRef.current?.click()}
						title={t({ message: "Upload image" })}
						aria-label={t({ message: "Upload image" })}
						className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
					>
						<Upload className="size-3.5" />
					</button>
					{project.iconUrl && (
						<button
							type="button"
							onClick={() => void save({ iconUrl: null })}
							title={t({ message: "Remove image" })}
							aria-label={t({ message: "Remove image" })}
							className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
						>
							<X className="size-3.5" />
						</button>
					)}
				</div>
			</div>

			<div className="min-w-0 flex-1">
				{editingName ? (
					<div className="flex items-center gap-2">
						<input
							ref={(element) => {
								if (element && document.activeElement !== element) {
									element.focus();
								}
							}}
							onFocus={(event) => event.currentTarget.select()}
							value={nameValue}
							onChange={(event) => setNameValue(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === "Enter") submitName();
								if (event.key === "Escape") {
									setNameValue(project.name);
									setEditingName(false);
								}
							}}
							className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-xl font-semibold outline-none focus-visible:ring-1 focus-visible:ring-ring"
						/>
						<button
							type="button"
							onClick={submitName}
							aria-label={t({ message: "Save" })}
							className="flex size-8 items-center justify-center rounded-md border hover:bg-accent"
						>
							<Check className="size-4" />
						</button>
					</div>
				) : (
					<div className="group/title flex items-center gap-2">
						<h1 className="truncate text-2xl font-semibold tracking-tight">
							{project.name}
						</h1>
						<button
							type="button"
							onClick={() => {
								setNameValue(project.name);
								setEditingName(true);
							}}
							aria-label={t({ message: "Rename" })}
							className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/title:opacity-100"
						>
							<Pencil className="size-3.5" />
						</button>
					</div>
				)}
				<p
					className="mt-1 truncate text-sm text-muted-foreground"
					title={project.path}
				>
					{project.path}
				</p>
				<p className="mt-1 text-xs text-muted-foreground/80">
					<Trans>
						Click the icon to customize the project's icon and color
					</Trans>
				</p>
			</div>
		</header>
	);
}
