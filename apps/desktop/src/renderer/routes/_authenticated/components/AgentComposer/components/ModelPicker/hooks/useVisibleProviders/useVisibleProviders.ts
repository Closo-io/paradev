import { useCallback, useEffect, useState } from "react";
import { isDefaultVisibleProvider } from "../../utils/providerVisibility";

const STORAGE_KEY = "modelPickerVisibleProviders";

function readVisibleProviders(): string[] | null {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((entry): entry is string => typeof entry === "string")
			: null;
	} catch {
		return null;
	}
}

export function useVisibleProviders() {
	const [visiblePresetIds, setVisiblePresetIds] = useState<string[] | null>(
		readVisibleProviders,
	);

	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			if (event.key === STORAGE_KEY)
				setVisiblePresetIds(readVisibleProviders());
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);

	const setProviderVisible = useCallback(
		(presetId: string, visible: boolean, knownIds: readonly string[]) => {
			setVisiblePresetIds((prev) => {
				const base =
					prev ?? knownIds.filter((id) => isDefaultVisibleProvider(id));
				const next = visible
					? [...new Set([...base, presetId])]
					: base.filter((id) => id !== presetId);
				try {
					window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
				} catch {}
				return next;
			});
		},
		[],
	);

	return { visiblePresetIds, setProviderVisible };
}
