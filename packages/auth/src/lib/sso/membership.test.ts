import { describe, expect, mock, test } from "bun:test";
import type { SyncSsoMembershipDeps } from "./membership";
import { syncSsoMembership } from "./membership";

function makeDeps(overrides: Partial<SyncSsoMembershipDeps> = {}) {
	const deps: SyncSsoMembershipDeps = {
		resolveProvider: mock(async () => ({
			issuer: "https://auth.closo.io",
			organizationId: "org-1",
			roleMapping: { admins: "admin" as const, owners: "owner" as const },
			defaultRole: "member" as const,
		})),
		findMember: mock(async () => undefined),
		updateMemberRole: mock(async () => {}),
		findDomainOrg: mock(async () => undefined),
		findFirstOrg: mock(async () => ({ id: "org-fallback" })),
		seedEnvProvider: mock(async () => {}),
		setLastActiveOrganization: mock(async () => {}),
		...overrides,
	};
	return deps;
}

describe("syncSsoMembership", () => {
	test("adds a new member with the mapped role and remembers the active org", async () => {
		const deps = makeDeps();
		const addMember = mock(async () => {});

		const result = await syncSsoMembership(
			{
				userId: "user-1",
				userEmail: "dev@closo.io",
				issuer: "https://auth.closo.io",
				groups: ["admins"],
			},
			addMember,
			deps,
		);

		expect(result).toEqual({ organizationId: "org-1", role: "admin" });
		expect(addMember).toHaveBeenCalledWith({
			organizationId: "org-1",
			userId: "user-1",
			role: "admin",
		});
		expect(deps.setLastActiveOrganization).toHaveBeenCalledWith(
			"user-1",
			"org-1",
		);
	});

	test("updates an existing member when their SSO groups change", async () => {
		const deps = makeDeps({
			findMember: mock(async () => ({ id: "member-1", role: "member" })),
		});
		const addMember = mock(async () => {});

		await syncSsoMembership(
			{
				userId: "user-1",
				userEmail: "dev@closo.io",
				issuer: "https://auth.closo.io",
				groups: ["owners"],
			},
			addMember,
			deps,
		);

		expect(addMember).not.toHaveBeenCalled();
		expect(deps.updateMemberRole).toHaveBeenCalledWith("member-1", "owner");
	});

	test("falls back to the default role and email-domain organization", async () => {
		const deps = makeDeps({
			resolveProvider: mock(async () => ({
				issuer: "https://auth.closo.io",
				organizationId: null,
				roleMapping: {},
				defaultRole: "member" as const,
			})),
			findDomainOrg: mock(async (domain: string) =>
				domain === "closo.io" ? { id: "org-closo" } : undefined,
			),
		});

		const result = await syncSsoMembership(
			{
				userId: "user-1",
				userEmail: "newcomer@closo.io",
				issuer: "https://auth.closo.io",
				groups: [],
			},
			mock(async () => {}),
			deps,
		);

		expect(result?.organizationId).toBe("org-closo");
		expect(result?.role).toBe("member");
	});
});
