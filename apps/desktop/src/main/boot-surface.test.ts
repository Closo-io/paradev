import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

const html = readFileSync(
	resolve(import.meta.dir, "../renderer/index.html"),
	"utf8",
);
const boot = readFileSync(
	resolve(import.meta.dir, "../resources/public/theme-boot.js"),
	"utf8",
);

test("startup surface precedes the renderer and is hidden once app has content", () => {
	expect(html).toMatch(
		/<app id="paradev-root"><\/app>\s*<div class="paradev-start">/,
	);
	expect(html).toContain(
		"#paradev-root:not(:empty) + .paradev-start { display: none; }",
	);
	expect(html.indexOf('id="boot-reload"')).toBeLessThan(
		html.indexOf('src="index.tsx"'),
	);
});

test("a stalled renderer offers manual recovery without discarding its route", () => {
	let retries = 0;
	let click = () => {};
	let show = () => {};
	const button = {
		hidden: true,
		textContent: "",
		addEventListener(event: string, handler: () => void) {
			if (event === "click") click = handler;
		},
	};
	runInNewContext(boot, {
		document: {
			documentElement: { classList: { add() {} } },
			getElementById: (id: string) => (id === "boot-reload" ? button : null),
		},
		navigator: { language: "ru-RU" },
		window: {
			setTimeout(handler: () => void, delay: number) {
				expect(delay).toBe(15_000);
				show = handler;
			},
			location: {
				reload() {
					retries++;
				},
			},
		},
	});
	expect(button.hidden).toBe(true);
	show();
	expect(button.hidden).toBe(false);
	expect(button.textContent).toBe("Перезагрузить");
	expect(retries).toBe(0);
	click();
	expect(retries).toBe(1);
});
