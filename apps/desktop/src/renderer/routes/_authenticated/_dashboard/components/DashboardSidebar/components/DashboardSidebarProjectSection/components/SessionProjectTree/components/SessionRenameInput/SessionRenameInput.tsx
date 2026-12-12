import {
	type ChangeEvent,
	type KeyboardEvent,
	useCallback,
	useRef,
} from "react";

interface SessionRenameInputProps {
	value: string;
	ariaLabel: string;
	onChange: (value: string) => void;
	onSubmit: () => void;
	onCancel: () => void;
}

export function SessionRenameInput({
	value,
	ariaLabel,
	onChange,
	onSubmit,
	onCancel,
}: SessionRenameInputProps) {
	const settledRef = useRef(false);
	const focusOnce = useCallback((element: HTMLInputElement | null) => {
		if (element && document.activeElement !== element) {
			element.focus();
		}
	}, []);
	const submitOnce = () => {
		if (settledRef.current) return;
		settledRef.current = true;
		onSubmit();
	};

	return (
		<input
			ref={focusOnce}
			aria-label={ariaLabel}
			value={value}
			onFocus={(event) => event.currentTarget.select()}
			onChange={(event: ChangeEvent<HTMLInputElement>) =>
				onChange(event.target.value)
			}
			onClick={(event) => event.stopPropagation()}
			onDoubleClick={(event) => event.stopPropagation()}
			onBlur={submitOnce}
			onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
				event.stopPropagation();
				if (event.key === "Enter") submitOnce();
				if (event.key === "Escape") {
					settledRef.current = true;
					onCancel();
				}
			}}
			className="h-5 min-w-0 flex-1 rounded border bg-background px-1 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring"
		/>
	);
}
