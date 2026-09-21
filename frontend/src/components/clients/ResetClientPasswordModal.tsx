import { isAxiosError } from "axios";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { PasswordInput } from "../PasswordInput";
import { resetClientPassword, type ClientDetail } from "../../services/clientService";

interface ResetClientPasswordModalProps {
  open: boolean;
  client: ClientDetail | null;
  onClose: () => void;
  onReset: () => void;
}

export function ResetClientPasswordModal({
  open,
  client,
  onClose,
  onReset,
}: ResetClientPasswordModalProps) {
  const [customPassword, setCustomPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [resultPassword, setResultPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setCustomPassword("");
      setError(null);
      setResultPassword(null);
      setCopied(false);
    }
  }, [open, client]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!client) return;
    setError(null);
    setIsSaving(true);
    try {
      const result = await resetClientPassword(client.id, customPassword.trim() || undefined);
      setResultPassword(result.temporary_password);
      onReset();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not reset this password.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopy() {
    if (!resultPassword) return;
    await navigator.clipboard.writeText(resultPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleClose() {
    // The temporary password is never retrievable again after this closes —
    // it only ever existed in this component's local state.
    setResultPassword(null);
    onClose();
  }

  if (resultPassword) {
    return (
      <Modal open={open} onClose={handleClose} title="Temporary Password">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Share this password with <strong>{client?.name}</strong> securely. It will not be
            shown again — they must change it on their next sign-in.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2">
            <code className="flex-1 select-all text-sm font-medium text-slate-800">
              {resultPassword}
            </code>
            <Button type="button" variant="secondary" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy
                </>
              )}
            </Button>
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={handleClose}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Reset Password"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={handleClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form="reset-client-password-form" disabled={isSaving}>
            {isSaving ? "Resetting..." : "Reset Password"}
          </Button>
        </>
      }
    >
      <form id="reset-client-password-form" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Set a temporary password for <strong>{client?.name}</strong>. They will be required to
          change it the next time they sign in.
        </p>
        <div>
          <PasswordInput
            label="Temporary Password (optional)"
            minLength={8}
            autoComplete="new-password"
            placeholder="Leave blank to auto-generate"
            value={customPassword}
            onChange={(e) => setCustomPassword(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank to let the system generate a secure random password automatically.
          </p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
