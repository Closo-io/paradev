import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import type { ProjectSession } from "../../hooks/useSessionProjects";

export function CoordinatorRequestDialog({
	source,
	hostUrl,
	onClose,
}: {
	source: ProjectSession;
	hostUrl: string;
	onClose: () => void;
}) {
	const { t } = useLingui();
	const cache = useQueryClient();
	const api = getHostServiceClientByUrl(hostUrl).companyDirector;
	const sessionId = source.sessionId;
	const queryKey = ["coordinator-requests", hostUrl, sessionId];
	const previous = useQuery({
		queryKey,
		queryFn: () => api.requests.query({ sessionId }),
		retry: false,
	});
	const send = useMutation({
		mutationFn: ({ title, outcome }: { title: string; outcome: string }) =>
			api.request.mutate({ sessionId, title, outcome }),
		retry: false,
		onSuccess: () => {
			for (const key of [
				queryKey,
				["coordinator-board", hostUrl],
				["company-director-overview", hostUrl],
			])
				void cache.invalidateQueries({ queryKey: key });
			toast.success(t({ message: "Sent to coordinator" }));
			onClose();
		},
	});
	const status = {
		pending: t({ message: "Requests" }),
		accepted: t({ message: "In progress" }),
		returned: t({ message: "Needs input" }),
		completed: t({ message: "Completed" }),
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[85vh] overflow-auto sm:max-w-[490px]">
				<DialogHeader>
					<DialogTitle>
						<Trans>Delegate to coordinator</Trans>
					</DialogTitle>
					<DialogDescription className="truncate">
						{source.title || t({ message: "Coordinator" })}
					</DialogDescription>
				</DialogHeader>
				<form
					className="space-y-3 text-[13px]"
					onSubmit={(event) => {
						event.preventDefault();
						const fields = new FormData(event.currentTarget);
						if (!send.isPending)
							send.mutate({
								title: String(fields.get("title")).trim(),
								outcome: String(fields.get("outcome")).trim(),
							});
					}}
				>
					<input
						required
						name="title"
						maxLength={200}
						aria-label={t({ message: "Title" })}
						defaultValue={source.title?.slice(0, 200)}
						placeholder={t({ message: "Title" })}
						className="w-full rounded-md border px-3 py-2"
					/>
					<textarea
						required
						name="outcome"
						rows={3}
						maxLength={1200}
						aria-label={t({ message: "Expected outcome" })}
						placeholder={t({ message: "Expected outcome" })}
						className="w-full resize-y rounded-md border px-3 py-2"
					/>
					{send.error && (
						<p role="alert" className="text-destructive">
							{t({
								message: `Failed to delegate to coordinator: ${errorMessage(send.error)}`,
							})}
						</p>
					)}
					<div className="flex justify-end gap-2">
						<Button type="button" size="sm" variant="ghost" onClick={onClose}>
							<Trans>Cancel</Trans>
						</Button>
						<Button type="submit" size="sm" disabled={send.isPending}>
							<Trans>Send</Trans>
						</Button>
					</div>
				</form>
				{previous.data?.requests.map((request) => (
					<div className="border-t pt-2 text-[13px]" key={request.id}>
						<span className="mr-2 text-muted-foreground">
							{status[request.status]}
						</span>
						{request.title}
						{request.reply && (
							<p className="mt-1 break-words">{request.reply}</p>
						)}
					</div>
				))}
			</DialogContent>
		</Dialog>
	);
}
