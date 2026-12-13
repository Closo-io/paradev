import { describe, expect, spyOn, test } from "bun:test";
import * as fs from "node:fs";
import {
	isWindowsNamedPipePath,
	Server,
	shouldManageSocketFile,
} from "./Server.ts";

describe("Windows named pipe handling", () => {
	test("recognizes named pipes and skips file management only on win32", () => {
		const pipe = "\\\\.\\pipe\\superset-ptyd-abcdef012345";
		expect(isWindowsNamedPipePath(pipe)).toBe(true);
		expect(shouldManageSocketFile(pipe, "win32")).toBe(false);
		expect(shouldManageSocketFile(pipe, "darwin")).toBe(true);
		expect(shouldManageSocketFile("/tmp/ptyd.sock", "win32")).toBe(true);
	});

	test("listen and close do not touch the filesystem for a Windows named pipe", async () => {
		const mkdir = spyOn(fs, "mkdirSync");
		const unlink = spyOn(fs, "unlinkSync");
		const chmod = spyOn(fs, "chmodSync");
		const server = new Server({
			socketPath: "\\\\.\\pipe\\superset-ptyd-abcdef012345",
			platform: "win32",
			daemonVersion: "test",
			spawnPty: () => {
				throw new Error("not used");
			},
		});
		const netServer = (
			server as unknown as {
				server: {
					listen(path: string, cb: () => void): void;
					close(cb: () => void): void;
				};
			}
		).server;
		netServer.listen = (_path, cb) => cb();
		netServer.close = (cb) => cb();
		try {
			await server.listen();
			await server.close();
			expect(mkdir).not.toHaveBeenCalled();
			expect(unlink).not.toHaveBeenCalled();
			expect(chmod).not.toHaveBeenCalled();
		} finally {
			mkdir.mockRestore();
			unlink.mockRestore();
			chmod.mockRestore();
		}
	});
});
