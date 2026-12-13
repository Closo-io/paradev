import { msg } from "@lingui/core/macro";
import type {
	SessionAuditReasonCode,
	SessionAuditReasonParams,
} from "@superset/chat-runtime";
import { i18n } from "@superset/i18n";

export function formatHygieneReason(item: {
	reason: string;
	reasonCode?: string | null;
	reasonParams?: SessionAuditReasonParams | null;
	reasonParamsJson?: string | null;
}): string {
	if (!item.reasonCode) return item.reason;
	let params: SessionAuditReasonParams = item.reasonParams ?? {};
	if (!item.reasonParams && item.reasonParamsJson) {
		try {
			params = JSON.parse(item.reasonParamsJson) as SessionAuditReasonParams;
		} catch {
			params = {};
		}
	}
	switch (item.reasonCode as SessionAuditReasonCode) {
		case "archive_empty_stub":
			return i18n._(
				msg({
					message: "Empty test or technical stub without messages or children",
				}),
			);
		case "reparent_orphan":
			return params.targetTitle
				? i18n._({
						...msg({
							message:
								"Parent is archived or missing; move under {targetTitle}",
						}),
						values: { targetTitle: params.targetTitle },
					})
				: i18n._(
						msg({
							message: "Parent is archived or missing; promote to root",
						}),
					);
		case "lift_depth":
			return i18n._({
				...msg({
					message:
						"Nesting exceeds {maxDepth} levels; lift under {targetTitle}",
				}),
				values: {
					maxDepth: params.maxDepth ?? 3,
					targetTitle: params.targetTitle ?? "",
				},
			});
		case "reparent_map_repo":
			return i18n._({
				...msg({
					message: "Matches top-level project {mapLabel} by repository",
				}),
				values: { mapLabel: params.mapLabel ?? "" },
			});
		case "reparent_map_keyword":
			return i18n._({
				...msg({
					message: "Matches top-level project {mapLabel} by keywords",
				}),
				values: { mapLabel: params.mapLabel ?? "" },
			});
		case "rename_placeholder":
			return i18n._(msg({ message: "Replace raw or placeholder title" }));
		case "rename_untitled":
			return i18n._(
				msg({ message: "Give the session a clear title from its first task" }),
			);
		case "shorten_title":
			return i18n._({
				...msg({
					message: "Shorten title to {maxTitleLength} characters",
				}),
				values: { maxTitleLength: params.maxTitleLength ?? 45 },
			});
		default:
			return item.reason;
	}
}
