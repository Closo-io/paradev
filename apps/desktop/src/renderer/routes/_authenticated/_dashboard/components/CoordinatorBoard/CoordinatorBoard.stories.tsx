import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { BoardView } from "./CoordinatorBoard";

const meta = {
	title: "Desktop/Coordinator/Board",
	component: BoardView,
	args: {
		overview: {
			director: {
				sessionId: "coordinator",
				workspaceId: "workspace",
				waitingCount: 0,
				runningCount: 0,
				status: "calm",
			},
			stats: { running: 0, waiting: 0, unread: 0, backgroundTasks: 0 },
			projects: [],
			attention: [],
		},
		data: { requests: [], goals: [] },
		change: fn(async () => true),
		open: fn(async () => {}),
		pending: false,
		error: null,
		refresh: fn(),
		historyId: null,
		toggleHistory: fn(),
	},
} satisfies Meta<typeof BoardView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CreateGoal: Story = {
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: "New goal" }));
		await userEvent.type(
			canvas.getByRole("textbox", { name: "Title" }),
			"Review unanswered sessions",
		);
		await userEvent.selectOptions(
			canvas.getByRole("combobox", { name: "Schedule" }),
			"monthly",
		);
		await userEvent.click(canvas.getByRole("button", { name: "Save" }));
		await expect(args.change).toHaveBeenCalledWith({
			action: "create",
			projectId: null,
			dueAt: null,
			cadence: "monthly",
			title: "Review unanswered sessions",
		});
	},
};

export const Request: Story = {
	args: {
		data: {
			requests: [
				{
					id: "req",
					title: "Review project ownership",
					outcome: "Identify missing project leads before the next release.",
					createdAt: 1797306100000,
					sourceTitle: "Release planning",
					sourceSessionId: "source",
					workspaceId: "ws",
				},
			],
			goals: [],
		},
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: /Requests/ }));
		await userEvent.click(canvas.getByRole("button", { name: /Accept/ }));
		await expect(args.change).toHaveBeenCalledWith({
			action: "accept",
			id: "req",
			cadence: "weekly",
		});
	},
};
export const HostUnavailable: Story = {
	args: { error: new Error("Could not connect to the host") },
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: /Goals/ }));
		await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
		await expect(args.refresh).toHaveBeenCalled();
	},
};
