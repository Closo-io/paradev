import { expect, test } from "bun:test";
import { formatSessionElapsed } from "./elapsed";

test("time comes from the current turn, including after a clock jump or long suspension", () => {
	expect(formatSessionElapsed(1000, 500)).toBe("00:00");
	expect(formatSessionElapsed(1000, 60999)).toBe("00:59");
	expect(formatSessionElapsed(1000, 61000)).toBe("01:00");
	expect(formatSessionElapsed(1000, 3601000)).toBe("1:00:00");
	expect(formatSessionElapsed(1000, 90062000)).toBe("25:01:01");
});
