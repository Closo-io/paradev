import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { SessionRenameInput } from "./SessionRenameInput";

afterEach(() => {
	cleanup();
});

function Harness({ onSubmit }: { onSubmit: (value: string) => void }) {
	const [value, setValue] = useState("Old title");
	return (
		<SessionRenameInput
			value={value}
			ariaLabel="Session name"
			onChange={setValue}
			onSubmit={() => onSubmit(value)}
			onCancel={() => {}}
		/>
	);
}

describe("SessionRenameInput", () => {
	test("keeps every typed character across re-renders and selects only once on mount", () => {
		const selectSpy = spyOn(HTMLInputElement.prototype, "select");
		const onSubmit = (value: string) => submitted.push(value);
		const submitted: string[] = [];
		const view = render(<Harness onSubmit={onSubmit} />);
		const input = view.getByLabelText("Session name") as HTMLInputElement;
		expect(input.value).toBe("Old title");
		expect(selectSpy).toHaveBeenCalledTimes(1);

		let accumulated = "";
		for (const char of "New name") {
			accumulated += char;
			fireEvent.change(input, { target: { value: accumulated } });
		}
		expect(input.value).toBe("New name");
		expect(selectSpy).toHaveBeenCalledTimes(1);

		fireEvent.keyDown(input, { key: "Enter" });
		fireEvent.blur(input);
		expect(submitted).toEqual(["New name"]);
		selectSpy.mockRestore();
	});
});
