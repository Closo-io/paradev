export interface ShellTint {
	frame: string;
	sidebar: string;
	selected: string;
	fillSelected: string;
	fillHover: string;
}

export function buildOrganizationShellCss(input: {
	fonts?: { sans?: string; display?: string; mono?: string };
	radius?: string;
	light: ShellTint;
	dark: ShellTint;
}): string {
	const fontVars = [
		input.fonts?.sans ? `--font-sans: ${input.fonts.sans};` : "",
		input.fonts?.display ? `--font-display: ${input.fonts.display};` : "",
		input.fonts?.mono ? `--font-mono: ${input.fonts.mono};` : "",
		input.radius ? `--radius: ${input.radius};` : "",
	]
		.filter(Boolean)
		.join(" ");
	const tint = (value: ShellTint) =>
		`--shell-frame: ${value.frame}; --shell-sidebar: ${value.sidebar}; --shell-tab-selected: ${value.selected}; --fill-selected: ${value.fillSelected}; --fill-hover: ${value.fillHover};`;
	return `:root { ${fontVars} ${tint(input.light)} } .dark { ${tint(input.dark)} }${input.fonts?.display ? " h1, h2, h3, h4, h5, h6 { font-family: var(--font-display); }" : ""}`;
}
