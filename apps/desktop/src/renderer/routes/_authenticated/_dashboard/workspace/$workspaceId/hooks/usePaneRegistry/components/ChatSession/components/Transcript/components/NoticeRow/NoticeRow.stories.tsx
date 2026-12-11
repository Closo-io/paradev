import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Notice, SessionTransition } from "@superset/chat/protocol";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, userEvent } from "storybook/test";
import {
	expectContentInside,
	expectNoPageScroll,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { NoticeRow } from "./NoticeRow";

function notice(noticeKind: Notice["noticeKind"], text?: string): Notice {
	return {
		id: `notice-${noticeKind}`,
		kind: "notice",
		noticeKind,
		startedAtMs: STORY_TIME_MS,
		...(text === undefined ? {} : { text }),
	};
}

const LONG_TEXT =
	"The conversation was compacted to stay inside the model's context window. Earlier tool output, file reads and the long test log from the first attempt were summarized, so the agent may ask again for details it saw before.";
const LONG_PATH =
	"Config changed: /Users/dev/workplace/monorepo/apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/settings/agents/claude/settings.local.json";

const meta = {
	component: NoticeRow,
	args: { item: notice("info", "Switched to plan mode") },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof NoticeRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = { tags: ["screenshot"] };

export const Compaction: Story = {
	args: { item: notice("compaction", "Conversation compacted") },
};

export const ConfigChange: Story = {
	args: { item: notice("config_change", "Model changed to Opus") },
};

export const ErrorNotice: Story = {
	args: {
		item: notice(
			"error",
			"The agent stopped: rate limit reached for this hour",
		),
	},
};

/** With no text, the row shows the notice kind. */
export const NoText: Story = {
	args: { item: notice("compaction") },
	play: async ({ canvasElement }) => {
		await expect(storyPane(canvasElement).textContent).toBe("compaction");
	},
};

export const LongTextNarrow: Story = {
	tags: ["screenshot"],
	args: { item: notice("compaction", LONG_TEXT) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectContentInside(storyPane(canvasElement));
		expectNoPageScroll();
	},
};

/** A long path wraps inside the pane. */
export const LongPathNarrow: Story = {
	args: { item: notice("error", LONG_PATH) },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		expectSoundLayout(storyPane(canvasElement));
	},
};

export const LongTextWide: Story = {
	args: { item: notice("info", LONG_TEXT) },
	parameters: { paneWidth: WIDE_PANE_PX },
};

const TRANSITION: SessionTransition = {
	kind: "provider_switch",
	fromSessionId: "8f1c2d3e-1111-4222-8333-444455556666",
	toSessionId: "8f1c2d3e-1111-4222-8333-444455556666",
	fromHarness: "claude-acp",
	toHarness: "kimi-acp",
	fromHarnessSessionId: "native-claude-123",
	toHarnessSessionId: null,
	cwd: "/Users/dev/workplace/monorepo",
	atMs: STORY_TIME_MS,
	context: LONG_TEXT,
};

const TRANSITION_ITEM: Notice = {
	...notice("config_change", "Provider changed: Claude → Kimi"),
	transition: TRANSITION,
};

export const ProviderSwitch: Story = {
	tags: ["screenshot"],
	args: { item: TRANSITION_ITEM },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			canvasElement.querySelector("button") as HTMLButtonElement,
		);
		await expect(storyPane(canvasElement).textContent).toContain(
			"Agent session",
		);
	},
};

export const ResumedNarrow: Story = {
	args: {
		item: {
			...TRANSITION_ITEM,
			text: "Session resumed (Kimi → Kimi)",
			transition: {
				...TRANSITION,
				kind: "resume",
				fromHarness: "kimi-acp",
				toHarness: "kimi-acp",
			},
		},
	},
	parameters: { paneWidth: NARROW_PANE_PX },
};
