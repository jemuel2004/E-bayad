import { isAxiosError } from "axios";
import { AlertTriangle, CheckCircle2, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { sendLoginDetails, type ClientDetail, type SendLoginDetailsResult } from "../../services/clientService";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { CopyField } from "../ui/CopyField";

interface SendLoginDetailsModalProps {
  client: ClientDetail | null;
  onClose: () => void;
  onSent: () => void;
}

/**
 * Issues a fresh temporary password and emails it with the username. Used
 * when the first email failed or a tenant forgot their password. Never
 * creates a second account.
 */
export function SendLoginDetailsModal({ client, onClose, onSent }: SendLoginDetailsModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SendLoginDetailsResult | null>(null);

  useEffect(() => {
    setBusy(false);
    setError(null);
    setResult(null);
  }, [client?.id]);

  if (!client) return null;

  async function send() {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await sendLoginDetails(client.id);
      setResult(outcome);
      onSent();
    } catch (err) {
      setError(
        isAxiosError(err) && typeof err.response?.data?.detail === "string"
          ? err.response.data.detail
          : "Couldn't create new login details. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const firstName = client.name.split(" ")[0];

  if (result) {
    return (
      <Modal open onClose={onClose} title="New login details" footer={<Button onClick={onClose}>Done</Button>}>
        {result.email_status === "sent" ? (
          <p className="flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-[0.95rem] text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
            Sent to {result.email}. {firstName} signs in with username{" "}
            <span className="font-mono font-semibold">{result.username}</span> and will set a new password right away.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              {result.email_status === "failed"
                ? `The email couldn't be sent (${result.email_error}). Give these details to ${firstName} in person.`
                : `Email isn't set up yet (Settings › Email). Give these details to ${firstName} in person - they won't be shown again.`}
            </p>
            <CopyField label="Username" value={result.username} />
            {result.temporary_password && <CopyField label="Temporary password" value={result.temporary_password} />}
          </div>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Send new login details"
      closeOnBackdrop={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void send()} disabled={busy}>
            <Mail size={16} /> {busy ? "Sending…" : "Send login details"}
          </Button>
        </>
      }
    >
      <p className="text-[0.95rem] text-slate-600">
        A new temporary password is created and emailed to <strong>{client.email}</strong> with the
        username <span className="font-mono font-semibold">{client.username ?? "—"}</span>. {firstName}'s
        current password stops working, and they'll set their own after signing in.
      </p>
      {error && <p className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{error}</p>}
    </Modal>
  );
}
