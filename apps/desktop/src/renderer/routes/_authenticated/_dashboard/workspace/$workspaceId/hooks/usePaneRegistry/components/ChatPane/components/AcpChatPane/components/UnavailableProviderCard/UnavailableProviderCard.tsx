import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { useEffect, useState } from "react";
import { LuChevronDown } from "react-icons/lu";
import { AgentIcon } from "renderer/components/AgentIcon";
import type { AgentChoice } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/types";
import type { ProviderUnavailabilityReason } from "../../utils/providerAvailability";

export type ProviderReplacement = {
	presetId: string;
	label: string;
	model: { id: string; label: string } | null;
};

export function UnavailableProviderCard({
	agentLabel,
	currentPresetId,
	reason,
	agents,
	applying = false,
	error,
	onConfirm,
}: {
	agentLabel: string;
	currentPresetId?: string;
	reason: ProviderUnavailabilityReason;
	agents: AgentChoice[];
	applying?: boolean;
	error?: string | null;
	onConfirm: (replacement: ProviderReplacement, applyToAll: boolean) => void;
}) {
	const { t } = useLingui();
	const choices = agents.filter((agent) => agent.presetId !== currentPresetId);
	const firstPresetId = choices[0]?.presetId ?? "";
	const [presetId, setPresetId] = useState(firstPresetId);
	const selected = choices.find((choice) => choice.presetId === presetId);
	const [model, setModel] = useState<{ id: string; label: string } | null>(
		null,
	);
	const [applyToAll, setApplyToAll] = useState(false);
	const loadModels = selected?.onLoad;

	useEffect(() => {
		if (!selected && firstPresetId) setPresetId(firstPresetId);
	}, [firstPresetId, selected]);
	useEffect(() => {
		loadModels?.();
		setModel(null);
	}, [loadModels]);

	const checkboxId = "apply-provider-fallback";
	return (
		<div className="flex w-full justify-center px-4 py-6">
			<div className="flex w-full max-w-md flex-col gap-4 rounded-xl border bg-muted/30 p-4">
				<div className="flex flex-col gap-1.5">
					<div className="flex items-center gap-2">
						<AgentIcon presetId={presetId} className="size-4 shrink-0" />
						<p className="font-medium text-foreground text-sm">
							<Trans>Provider {agentLabel} is unavailable</Trans>
						</p>
					</div>
					<p className="text-pretty text-muted-foreground text-xs leading-relaxed">
						{reason === "hidden" ? (
							<Trans>
								This provider is turned off in the model picker. Pick a
								replacement and this chat's history will carry over to it.
							</Trans>
						) : reason === "outdated" ? (
							<Trans>
								The installed version of this provider is too old for chat. Pick
								a replacement and this chat's history will carry over to it.
							</Trans>
						) : (
							<Trans>
								This provider isn't installed on this machine. Pick a
								replacement and this chat's history will carry over to it.
							</Trans>
						)}
					</p>
				</div>
				<div className="flex flex-col gap-2">
					<div className="flex flex-wrap items-center gap-2">
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button size="sm" variant="outline">
									{selected ? (
										<AgentIcon
											presetId={selected.presetId}
											className="size-3.5"
										/>
									) : null}
									{selected?.label ?? t({ message: "Choose provider" })}
									<LuChevronDown className="size-3" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start">
								{choices.map((choice) => (
									<DropdownMenuItem
										key={choice.presetId}
										onSelect={() => setPresetId(choice.presetId)}
									>
										<AgentIcon
											presetId={choice.presetId}
											className="size-3.5"
										/>
										{choice.label}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button size="sm" variant="ghost">
									{model?.label ??
										selected?.defaultModelLabel ??
										t({ message: "Default model" })}
									<LuChevronDown className="size-3" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start">
								<DropdownMenuItem onSelect={() => setModel(null)}>
									{selected?.defaultModelLabel ??
										t({ message: "Default model" })}
								</DropdownMenuItem>
								{(selected?.models ?? []).map((entry) => (
									<DropdownMenuItem
										key={entry.id}
										onSelect={() =>
											setModel({ id: entry.id, label: entry.label })
										}
									>
										{entry.label}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
					<label
						className="flex cursor-pointer items-center gap-2 text-muted-foreground text-xs"
						htmlFor={checkboxId}
					>
						<Checkbox
							checked={applyToAll}
							id={checkboxId}
							onCheckedChange={(checked) => setApplyToAll(checked === true)}
						/>
						<Trans>Apply to all unavailable sessions</Trans>
					</label>
				</div>
				{error ? (
					<p className="text-destructive text-xs leading-relaxed">{error}</p>
				) : null}
				<div className="flex items-center gap-2">
					<Button
						disabled={!selected || applying}
						onClick={() => {
							if (!selected) return;
							onConfirm(
								{
									presetId: selected.presetId,
									label: selected.label,
									model,
								},
								applyToAll,
							);
						}}
						size="sm"
					>
						{applying ? (
							<Trans>Switching…</Trans>
						) : (
							<Trans>Switch provider</Trans>
						)}
					</Button>
				</div>
			</div>
		</div>
	);
}
