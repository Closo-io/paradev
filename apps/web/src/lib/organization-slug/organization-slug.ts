export function slugifyOrganizationName(name: string): string {
	return name
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 50)
		.replace(/-+$/g, "");
}

export function isValidOrganizationSlug(slug: string): boolean {
	return (
		slug.length >= 3 &&
		slug.length <= 50 &&
		/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
	);
}
