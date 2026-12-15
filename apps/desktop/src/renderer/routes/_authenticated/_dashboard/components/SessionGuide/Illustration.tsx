import {
	ArrowUpRight,
	BellRing,
	BookOpenCheck,
	Boxes,
	CalendarCheck,
	Check,
	CheckCheck,
	CircleDashed,
	Clock3,
	CodeXml,
	Compass,
	FileText,
	FolderGit2,
	GitPullRequest,
	Inbox,
	ListChecks,
	type LucideIcon,
	MessageSquareText,
	Moon,
	PanelsTopLeft,
	Play,
	Send,
	Sunrise,
	Target,
	Workflow,
} from "lucide-react";
import type { Chapter, Scene } from "./chapters";

const symbols: Record<Scene, [LucideIcon, LucideIcon, LucideIcon]> = {
	inbox: [Boxes, Play, Inbox],
	handoff: [MessageSquareText, Send, CheckCheck],
	tree: [FolderGit2, CodeXml, PanelsTopLeft],
	timeline: [Target, CalendarCheck, CheckCheck],
	clock: [Sunrise, Clock3, Moon],
	workspace: [FolderGit2, Compass, Workflow],
	review: [GitPullRequest, ListChecks, BookOpenCheck],
	artifact: [FileText, Check, CircleDashed],
	tracker: [ListChecks, CircleDashed, BookOpenCheck],
	alert: [BellRing, Inbox, ArrowUpRight],
};
export function Illustration({ page: { scene, labels } }: { page: Chapter }) {
	const [First, Middle, Last] = symbols[scene];
	const fork = scene === "tree";
	const time = scene === "clock" || scene === "timeline";
	const file = scene === "artifact" || scene === "alert";
	const badge = scene === "inbox" ? ["4", "6", "2"] : null;
	return (
		<div aria-hidden="true" className={"pd-art pd-" + scene}>
			<svg
				viewBox="0 0 600 164"
				preserveAspectRatio="none"
				width="100%"
				height="100%"
				fill="none"
				stroke="currentColor"
			>
				<title>{labels.join(" → ")}</title>
				<g opacity=".14" strokeWidth=".8">
					{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => (
						<path
							key={i + 1}
							d={
								time
									? "M-2 " +
										(138 - i * 3) +
										" Q 150 " +
										(153 - i * 6) +
										" 300 " +
										(72 - i * 4) +
										" T604 " +
										(115 + i * 3)
									: "M-4 " +
										(75 + i * 6) +
										" C145 " +
										(182 - i * 9) +
										" 420 " +
										(12 + i * 10) +
										" 606 " +
										(37 - i * 3)
							}
						/>
					))}
				</g>
				{!file && (
					<path
						strokeDasharray={fork ? undefined : "4 5"}
						strokeWidth="1.6"
						opacity=".65"
						d={
							fork
								? "M140 82H278 Q300 82 300 60 Q300 43 322 43 H449 M278 82 Q300 82 300 104 Q300 121 322 121 H449"
								: time
									? "M100 103Q300 -12 500 103"
									: "M92 82H508"
						}
					/>
				)}
			</svg>
			{file ? (
				<div className="pd-sheet">
					<div>
						<i>
							<First size={20} />
						</i>
						<b>{labels[0]}</b>
						{scene === "alert" && <em>OP-51</em>}
					</div>
					<div>
						<Middle size={15} />
						{labels[1]}
						<span />
					</div>
					<div>
						<Last size={15} />
						{labels[2]}
						<span />
					</div>
				</div>
			) : (
				<>
					{symbols[scene].map((Icon, i) => (
						<div
							className="pd-point"
							key={labels[i]}
							style={{
								left: (fork ? [25, 74, 74][i] : [17, 50, 83][i]) + "%",
								top:
									(fork ? [50, 26, 74][i] : time ? [64, 29, 64][i] : 50) + "%",
							}}
						>
							<i>
								<Icon size={20} strokeWidth={1.7} />
							</i>
							<b>{labels[i]}</b>
							{badge && <em>{badge[i]}</em>}
						</div>
					))}
				</>
			)}
		</div>
	);
}
