import { create } from "zustand";

export interface SessionOpenError {
	code: string;
	message: string;
	sessionId?: string;
	workspaceId?: string;
	terminalId?: string;
	retry?: () => void | Promise<void>;
}

interface SessionOpenErrorState {
	error: SessionOpenError | null;
	isOpen: boolean;
	show: (error: SessionOpenError) => void;
	close: () => void;
}

export const useSessionOpenErrorStore = create<SessionOpenErrorState>()(
	(set) => ({
		error: null,
		isOpen: false,
		show: (error) => set({ error, isOpen: true }),
		close: () => set({ isOpen: false }),
	}),
);

export function reportSessionOpenError(error: SessionOpenError): void {
	useSessionOpenErrorStore.getState().show(error);
}

export function extractSessionOpenErrorCode(
	error: unknown,
	fallback = "OPEN_FAILED",
): string {
	if (error && typeof error === "object") {
		const data = (error as { data?: { code?: unknown } }).data;
		if (typeof data?.code === "string" && data.code) return data.code;
		const code = (error as { code?: unknown }).code;
		if (typeof code === "string" && code) return code;
	}
	return fallback;
}
