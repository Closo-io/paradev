import type { RouterInputs, RouterOutputs } from "@superset/trpc";

export type OpenProjectTask = RouterOutputs["openProject"]["getTask"];
export type OpenProjectStatus =
	RouterOutputs["openProject"]["listStatuses"][number];
export type OpenProjectPriority =
	RouterOutputs["openProject"]["listPriorities"][number];
export type OpenProjectType = RouterOutputs["openProject"]["listTypes"][number];
export type OpenProjectUser = RouterOutputs["openProject"]["listUsers"][number];
export type OpenProjectVersion =
	RouterOutputs["openProject"]["listProjectVersions"][number];
export type OpenProjectActivity =
	RouterOutputs["openProject"]["listActivities"]["items"][number];
export type OpenProjectAttachment =
	RouterOutputs["openProject"]["listAttachments"][number];
export type UpdateWorkPackagePatch = Omit<
	RouterInputs["openProject"]["updateTask"],
	"id" | "lockVersion"
> & {
	lockVersion?: number;
};
