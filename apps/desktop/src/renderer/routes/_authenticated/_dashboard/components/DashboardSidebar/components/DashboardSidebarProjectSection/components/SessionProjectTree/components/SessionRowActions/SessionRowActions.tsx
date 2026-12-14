import "./SessionRowActions.css";
import { useLingui } from "@lingui/react/macro";
import { Ellipsis } from "lucide-react";

export function SessionRowActions({ disabled }: { disabled: boolean }) {
	const { t } = useLingui();
	return (
		<button
			type="button"
			disabled={disabled}
			className="session-row-actions"
			aria-haspopup="menu"
			aria-label={t({ message: "More" })}
			onDoubleClick={(event) => event.stopPropagation()}
			onClick={(event) => {
				event.stopPropagation();
				const button = event.currentTarget;
				const rect = button.getBoundingClientRect();
				button.dispatchEvent(
					new MouseEvent("contextmenu", {
						bubbles: true,
						cancelable: true,
						clientX: rect.left,
						clientY: rect.bottom,
						button: 2,
					}),
				);
			}}
		>
			<Ellipsis className="size-4" />
		</button>
	);
}
