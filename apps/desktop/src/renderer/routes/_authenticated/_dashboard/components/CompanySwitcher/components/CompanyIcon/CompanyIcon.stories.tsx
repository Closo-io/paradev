import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { CompanyIcon } from "./CompanyIcon";

const meta = {
	component: CompanyIcon,
	args: { name: "Acme", slug: "acme", isActive: false, onClick: fn() },
} satisfies Meta<typeof CompanyIcon>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Idle: Story = {};
export const Current: Story = { args: { isActive: true } };
export const Attention: Story = {
	args: {
		badge: {
			running: 3,
			needsInput: 2,
			attention: true,
			firstAttentionSessionId: "one",
		},
	},
	play: async ({ canvasElement, args }) => {
		const button = within(canvasElement).getByRole("button", { name: /Acme/ });
		const before = button.getBoundingClientRect();
		await userEvent.hover(button);
		await expect(button.getBoundingClientRect().toJSON()).toEqual(
			before.toJSON(),
		);
		await expect(button).toHaveTextContent("2");
		await userEvent.click(button);
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};
