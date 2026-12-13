import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Monitor, Moon, Sun } from "lucide-react";
import { HiCheck } from "react-icons/hi2";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import {
	applyThemeMode,
	resolveThemeMode,
	type ThemeMode,
} from "renderer/routes/_authenticated/_dashboard/components/OrganizationThemeSync/organizationThemes";
import {
	RAIL_ICON_CLASS,
	RAIL_ICON_STROKE_WIDTH,
	railButtonClass,
} from "renderer/routes/_authenticated/_dashboard/components/RailButton";
import { useThemeStore } from "renderer/stores/theme/store";

export function RailThemeModeButton() {
	const { t } = useLingui();
	const organizationId = useActiveOrganizationId();
	const activeThemeId = useThemeStore((state) => state.activeThemeId);
	const activeThemeType = useThemeStore((state) => state.activeTheme?.type);
	const mode = resolveThemeMode({
		activeThemeId,
		activeThemeType: activeThemeType ?? null,
	});

	const modeLabel =
		mode === "light"
			? t({ message: "Theme: Light" })
			: mode === "dark"
				? t({ message: "Theme: Dark" })
				: t({ message: "Theme: Auto" });
	const Icon = mode === "light" ? Sun : mode === "dark" ? Moon : Monitor;

	const options: Array<{
		mode: ThemeMode;
		label: string;
		icon: typeof Sun;
	}> = [
		{ mode: "light", label: t({ message: "Light" }), icon: Sun },
		{ mode: "dark", label: t({ message: "Dark" }), icon: Moon },
		{ mode: "auto", label: t({ message: "Auto" }), icon: Monitor },
	];

	return (
		<DropdownMenu>
			<Tooltip delayDuration={300}>
				<TooltipTrigger asChild>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							aria-label={modeLabel}
							title={modeLabel}
							className={railButtonClass(false)}
						>
							<Icon
								className={RAIL_ICON_CLASS}
								strokeWidth={RAIL_ICON_STROKE_WIDTH}
							/>
						</button>
					</DropdownMenuTrigger>
				</TooltipTrigger>
				<TooltipContent side="right">{modeLabel}</TooltipContent>
			</Tooltip>
			<DropdownMenuContent
				side="right"
				align="end"
				onCloseAutoFocus={(event) => event.preventDefault()}
			>
				<DropdownMenuLabel>
					<Trans>Theme</Trans>
				</DropdownMenuLabel>
				{options.map((option) => (
					<DropdownMenuItem
						key={option.mode}
						onSelect={() =>
							applyThemeMode(useThemeStore, option.mode, organizationId)
						}
					>
						<option.icon className="mr-2 size-4" />
						{option.label}
						{mode === option.mode && (
							<HiCheck className="ml-auto size-4" aria-hidden="true" />
						)}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
