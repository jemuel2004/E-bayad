import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { PasswordInput } from "../PasswordInput";
import { changeClientPassword, type ClientDetail } from "../../services/clientService";

interface ChangeClientPasswordModalProps {
  open: boolean;
  client: ClientDetail | null;
  onClose: () => void;
  onChanged: () => void;
}

export function ChangeClientPasswordModal({
  open,
  client,
  onClose,
  onChanged,
}: ChangeClientPasswordModalProps) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNewPassword("");
      setConfirmPassword("");
      setError(null);
    }
  }, [open, client]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!client) return;
    setError(null);

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setIsSaving(true);
    try {
      await changeClientPassword(client.id, newPassword);
      onChanged();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not change this password.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change Password"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form="change-client-password-form" disabled={isSaving}>
            {isSaving ? "Saving..." : "Change Password"}
          </Button>
        </>
      }
    >
      <form id="change-client-password-form" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Set a new password for <strong>{client?.name}</strong>. They can sign in with it
          immediately — this does not require them to change it again.
        </p>
        <PasswordInput
          label="New Password"
          required
          minLength={8}
          autoFocus
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <PasswordInput
          label="Confirm New Password"
          required
          minLength={8}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
