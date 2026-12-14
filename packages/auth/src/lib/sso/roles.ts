import { type OrganizationRole, ROLE_HIERARCHY } from "@superset/shared/auth";

const ROLE_PRIORITY: readonly OrganizationRole[] = ["owner", "admin", "member"];

export function isOrganizationRole(value: unknown): value is OrganizationRole {
	return (
		typeof value === "string" &&
		(ROLE_HIERARCHY as readonly string[]).includes(value)
	);
}

export function extractSsoGroups(profile: Record<string, unknown>): string[] {
	const raw = profile.groups;
	if (Array.isArray(raw)) {
		return raw.filter(
			(group): group is string =>
				typeof group === "string" && group.trim().length > 0,
		);
	}
	if (typeof raw === "string" && raw.trim().length > 0) {
		return raw
			.split(/[\s,]+/)
			.map((group) => group.trim())
			.filter(Boolean);
	}
	return [];
}

export function mapSsoGroupsToExplicitRole(
	groups: readonly string[],
	roleMapping: Record<string, OrganizationRole> | null | undefined,
): OrganizationRole | null {
	const mappedRoles = new Set<OrganizationRole>();
	for (const group of groups) {
		const role = roleMapping?.[group];
		if (isOrganizationRole(role)) mappedRoles.add(role);
	}
	for (const role of ROLE_PRIORITY) {
		if (mappedRoles.has(role)) return role;
	}
	return null;
}

export function mapSsoGroupsToRole(
	groups: readonly string[],
	roleMapping: Record<string, OrganizationRole> | null | undefined,
	defaultRole: OrganizationRole,
): OrganizationRole {
	return (
		mapSsoGroupsToExplicitRole(groups, roleMapping) ??
		(isOrganizationRole(defaultRole) ? defaultRole : "member")
	);
}
