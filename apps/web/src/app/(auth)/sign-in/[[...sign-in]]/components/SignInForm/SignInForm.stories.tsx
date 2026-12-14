import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, mocked, userEvent, waitFor, within } from "storybook/test";
import { AuthBrandPanel } from "@/app/(auth)/components/AuthBrandPanel";
import { SignInForm } from "./SignInForm";

const meta = {
	title: "Auth/Sign-in form",
	component: SignInForm,
	args: {
		redirect: null,
		callbackErrorParam: null,
		connectorName: null,
		sessionExpired: false,
		ssoIssuer: "https://auth.closo.io",
		hasGithub: false,
		hasGoogle: false,
	},
	parameters: {
		layout: "fullscreen",
	},
	decorators: [
		(Story) => (
			<div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
				<AuthBrandPanel />
				<div className="flex min-h-screen items-center justify-center p-6 lg:p-10">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof SignInForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CompanySsoOnly: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Welcome back")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Continue with Company SSO" }),
		).toBeEnabled();
		await expect(canvas.queryByRole("button", { name: /GitHub/ })).toBeNull();
		await expect(canvas.queryByRole("button", { name: /Google/ })).toBeNull();
		await expect(canvas.queryByText(/Don't have an account/)).toBeNull();
		await expect(canvas.getByRole("link", { name: "macOS" })).toBeVisible();
		await expect(canvas.getByRole("button", { name: /Windows/ })).toBeVisible();
	},
};

export const CompanySsoLastUsed: Story = {
	beforeEach: () => {
		window.localStorage.setItem("superset-last-auth-method", "company-sso");
		mocked(authClient.signIn.oauth2).mockResolvedValue({
			data: null,
			error: null,
		} as never);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const ssoButton = canvas.getByRole("button", {
			name: /Continue with Company SSO/,
		});
		const badge = await within(ssoButton).findByText("Last used");
		await expect(badge).toBeVisible();
		await expect(badge).toHaveClass("ml-auto");
		await expect(badge).not.toHaveClass("absolute");

		await userEvent.click(ssoButton);
		await waitFor(() =>
			expect(mocked(authClient.signIn.oauth2)).toHaveBeenCalledWith(
				expect.objectContaining({ providerId: "company-sso" }),
			),
		);
	},
};

export const CompanySsoLoading: Story = {
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.oauth2).mockImplementation(
			() => new Promise(() => {}),
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Continue with Company SSO" }),
		);
		const pending = await canvas.findByRole("button", {
			name: "Opening Company SSO…",
		});
		await expect(pending).toHaveAttribute("aria-busy", "true");
		await expect(pending).toBeDisabled();
	},
};

export const CompanySsoFailed: Story = {
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.oauth2).mockResolvedValue({
			data: null,
			error: { message: "SSO state mismatch", status: 400 },
		} as never);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const sso = canvas.getByRole("button", {
			name: "Continue with Company SSO",
		});
		const top = sso.getBoundingClientRect().top;
		await userEvent.click(sso);
		await waitFor(() =>
			expect(canvas.getByRole("alert")).toHaveTextContent(
				"Failed to sign in. Please try again.",
			),
		);
		await expect(
			canvas
				.getByRole("button", { name: "Continue with Company SSO" })
				.getBoundingClientRect().top,
		).toBe(top);
	},
};

export const WithGitHubAndGoogle: Story = {
	args: {
		ssoIssuer: "https://auth.closo.io",
		hasGithub: true,
		hasGoogle: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Continue with Company SSO" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign in with GitHub" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeEnabled();
		await expect(canvas.getByText(/Don't have an account/)).toBeVisible();
	},
};

export const SocialOnly: Story = {
	args: {
		ssoIssuer: null,
		hasGithub: true,
		hasGoogle: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Sign in with GitHub" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeEnabled();
	},
};

export const SessionExpired: Story = {
	args: { sessionExpired: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Your Paradev session in this browser has expired. Sign in again to continue.",
			),
		).toBeVisible();
	},
};

export const ForConnector: Story = {
	args: { connectorName: "Claude" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Sign in to connect Claude")).toBeVisible();
		await expect(
			canvas.getByText(
				"This browser is not signed in to Paradev. Sign in to continue to Claude.",
			),
		).toBeVisible();
	},
};

export const ForConnectorSessionExpired: Story = {
	args: { connectorName: "Claude", sessionExpired: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Your Paradev session in this browser has expired. Sign in again to continue to Claude.",
			),
		).toBeVisible();
	},
};

export const CallbackError: Story = {
	args: { callbackErrorParam: "access_denied" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Sign-in failed (access_denied). Please try again.",
			),
		).toBeVisible();
	},
};

export const AccountNotLinked: Story = {
	args: { callbackErrorParam: "account_not_linked" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				/This email is already registered with another sign-in method/,
			),
		).toBeVisible();
	},
};

export const LastUsedGitHub: Story = {
	args: { hasGithub: true, hasGoogle: true },
	beforeEach: () => {
		window.localStorage.setItem("superset-last-auth-method", "github");
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const github = within(canvasElement).getByRole("button", {
			name: /Sign in with GitHub/,
		});
		await waitFor(() =>
			expect(within(github).getByText("Last used")).toBeVisible(),
		);
	},
};

export const SigningInWithGitHub: Story = {
	args: { hasGithub: true, hasGoogle: true },
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.social).mockImplementation(
			() => new Promise(() => {}),
		);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign in with GitHub" }),
		);
		const pending = await canvas.findByRole("button", {
			name: "Opening GitHub…",
		});
		await expect(pending).toHaveAttribute("aria-busy", "true");
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeDisabled();
	},
};

export const SignInFailed: Story = {
	args: { hasGithub: true, hasGoogle: true },
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.social).mockResolvedValue({
			data: null,
			error: { message: "OAuth state mismatch", status: 400 },
		} as never);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const github = canvas.getByRole("button", { name: "Sign in with GitHub" });
		const top = github.getBoundingClientRect().top;
		await userEvent.click(github);
		await waitFor(() =>
			expect(canvas.getByRole("alert")).toHaveTextContent(
				"Failed to sign in. Please try again.",
			),
		);
		await expect(
			canvas
				.getByRole("button", { name: /Sign in with GitHub/ })
				.getBoundingClientRect().top,
		).toBe(top);
	},
};
