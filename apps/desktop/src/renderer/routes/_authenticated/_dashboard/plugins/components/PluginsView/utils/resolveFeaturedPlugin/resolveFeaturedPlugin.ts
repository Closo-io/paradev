import type { CatalogPlugin } from "renderer/hooks/usePluginCatalog";

export function findOrganizationCatalogPlugin(
	catalog: readonly CatalogPlugin[],
	organizationId: string,
	name: string,
): CatalogPlugin | undefined {
	return (
		catalog.find(
			(plugin) =>
				plugin.name === name &&
				plugin.marketplace === `organization-${organizationId}`,
		) ?? catalog.find((plugin) => plugin.name === name)
	);
}
