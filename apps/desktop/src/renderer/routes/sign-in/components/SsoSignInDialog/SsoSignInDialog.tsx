import { Trans, useLingui } from "@lingui/react/macro";
import { DEFAULT_SSO_ISSUER } from "@superset/shared/sso-issuer";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { type ReactNode, useEffect, useState } from "react";
import { normalizeSsoIssuerInput } from "../../utils/last-used-method";

interface SsoSignInDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (issuer: string) => void;
	isPending: boolean;
	error?: ReactNode;
}

export function SsoSignInDialog({
	open,
	onOpenChange,
	onSubmit,
	isPending,
	error,
}: SsoSignInDialogProps) {
	const { t } = useLingui();
	const [issuer, setIssuer] = useState(DEFAULT_SSO_ISSUER);
	const [validationError, setValidationError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setValidationError(null);
		}
	}, [open]);

	const submit = () => {
		const normalized = normalizeSsoIssuerInput(issuer);
		if (!normalized) {
			setValidationError(
				t({
					message:
						"Enter a valid HTTPS issuer URL, for example https://auth.closo.io",
				}),
			);
			return;
		}
		setValidationError(null);
		onSubmit(normalized);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange} modal>
			<DialogContent className="max-w-[420px]">
				<DialogHeader>
					<DialogTitle>
						<Trans>Sign in with Company SSO</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>Enter your organization's OpenID Connect issuer URL.</Trans>
					</DialogDescription>
				</DialogHeader>

				<form
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!isPending) submit();
					}}
				>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="sso-issuer" className="text-xs">
							<Trans>Issuer URL</Trans>
						</Label>
						<Input
							id="sso-issuer"
							value={issuer}
							onChange={(event) => {
								setIssuer(event.target.value);
								setValidationError(null);
							}}
							placeholder={DEFAULT_SSO_ISSUER}
							disabled={isPending}
							autoFocus
							spellCheck={false}
							autoCapitalize="off"
							autoCorrect="off"
						/>
					</div>
					{(validationError || error) && (
						<p
							role="alert"
							className="cursor-text select-text break-words text-xs text-destructive"
						>
							{validationError || error}
						</p>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="ghost"
							onClick={() => onOpenChange(false)}
							disabled={isPending}
						>
							<Trans>Cancel</Trans>
						</Button>
						<Button type="submit" disabled={isPending || !issuer.trim()}>
							<Trans>Continue</Trans>
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
