import { isAxiosError } from "axios";
import { Eye, KeyRound, Pencil, RotateCcw, Trash2, UserCheck, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { InlineActionBar, type RowAction } from "../../components/InlineActionBar";
import { ChangeClientPasswordModal } from "../../components/clients/ChangeClientPasswordModal";
import { ClientDetailModal } from "../../components/clients/ClientDetailModal";
import { ClientFormModal } from "../../components/clients/ClientFormModal";
import { ResetClientPasswordModal } from "../../components/clients/ResetClientPasswordModal";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import {
  deactivateClient,
  deleteClient,
  listClients,
  reactivateClient,
  type ClientDetail,
} from "../../services/clientService";
import { listRooms, type Room } from "../../services/roomService";

const PAGE_SIZE = 10;

type PendingAction =
  | { type: "deactivate"; client: ClientDetail }
  | { type: "reactivate"; client: ClientDetail }
  | { type: "delete"; client: ClientDetail }
  | null;

export function ClientManagement() {
  const [clients, setClients] = useState<ClientDetail[] | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [formTarget, setFormTarget] = useState<ClientDetail | "new" | null>(null);
  const [detailTarget, setDetailTarget] = useState<ClientDetail | null>(null);
  const [changePasswordTarget, setChangePasswordTarget] = useState<ClientDetail | null>(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<ClientDetail | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  async function load() {
    setError(false);
    try {
      const result = await listClients(page, PAGE_SIZE);
      setClients(result.items);
      setTotalPages(result.total_pages || 1);
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    load();
    listRooms().then(setRooms).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  function roomFor(client: ClientDetail): Room | null {
    return rooms.find((r) => r.id === client.profile?.assigned_room_id) ?? null;
  }

  // Tracks which single client row has an action in flight, so that row's
  // menu is disabled and the admin can't fire a second mutation (e.g.
  // Delete) against the same account while a Deactivate is still pending.
  const [processingClientId, setProcessingClientId] = useState<number | null>(null);

  async function handleConfirmAction() {
    if (!pendingAction) return;
    setIsProcessingAction(true);
    setProcessingClientId(pendingAction.client.id);
    setActionError(null);
    try {
      switch (pendingAction.type) {
        case "deactivate":
          await deactivateClient(pendingAction.client.id);
          setSuccessMessage(`${pendingAction.client.name}'s account was deactivated.`);
          break;
        case "reactivate":
          await reactivateClient(pendingAction.client.id);
          setSuccessMessage(`${pendingAction.client.name}'s account was reactivated.`);
          break;
        case "delete":
          await deleteClient(pendingAction.client.id);
          setSuccessMessage(`${pendingAction.client.name}'s account was deleted.`);
          break;
      }
      setPendingAction(null);
      await load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "This action could not be completed. Please try again.");
    } finally {
      setIsProcessingAction(false);
      setProcessingClientId(null);
    }
  }

  function actionsFor(client: ClientDetail): RowAction[] {
    const isDeactivated = client.status === "deactivated";
    const isRowProcessing = processingClientId === client.id;

    return [
      {
        label: "View Details",
        icon: Eye,
        disabled: isRowProcessing,
        onClick: () => setDetailTarget(client),
      },
      {
        label: "Edit Client",
        icon: Pencil,
        disabled: isRowProcessing,
        onClick: () => setFormTarget(client),
      },
      {
        label: "Change Password",
        icon: KeyRound,
        disabled: isRowProcessing,
        onClick: () => setChangePasswordTarget(client),
      },
      {
        label: "Reset Password",
        icon: RotateCcw,
        disabled: isRowProcessing,
        onClick: () => setResetPasswordTarget(client),
      },
      isDeactivated
        ? {
            label: "Reactivate Account",
            icon: UserCheck,
            disabled: isRowProcessing,
            onClick: () => setPendingAction({ type: "reactivate", client }),
          }
        : {
            label: "Deactivate Account",
            icon: UserX,
            variant: "warning",
            disabled: isRowProcessing,
            onClick: () => setPendingAction({ type: "deactivate", client }),
          },
      {
        label: "Delete Account",
        icon: Trash2,
        variant: "danger",
        disabled: isRowProcessing || !client.can_delete,
        disabledReason: !client.can_delete
          ? "This client has payment or rental history — deactivate instead."
          : undefined,
        onClick: () => setPendingAction({ type: "delete", client }),
      },
    ];
  }

  return (
    <FadeIn>
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Client Management</h1>
        <Button onClick={() => setFormTarget("new")}>Add Client</Button>
      </div>

      <p className="mb-4 text-sm text-slate-600">
        Create an official Client account for a legitimate boarder, with a username and temporary
        password they'll use to sign in — Google sign-in is for website visitors only. If the
        person has already signed in with Google to make a reservation, entering the same email
        connects their existing account instead of creating a duplicate.
      </p>

      {successMessage && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {successMessage}
        </div>
      )}

      {error && (
        <EmptyState title="Unable to load clients" description="Please try again shortly." />
      )}

      {!error && clients === null && <LoadingSpinner label="Loading clients..." />}

      {!error && clients !== null && clients.length === 0 && (
        <EmptyState
          title="No clients yet"
          description="Add your first official client once a reservation is approved."
          action={<Button onClick={() => setFormTarget("new")}>Add Client</Button>}
        />
      )}

      {!error && clients !== null && clients.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Email</th>
                  <th className="hidden px-4 py-3 md:table-cell">Phone</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clients.map((client) => {
                  const room = roomFor(client);
                  return (
                    <tr key={client.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-800">{client.name}</td>
                      <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">
                        {client.email}
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
                        {client.profile?.phone_number ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {room ? room.room_number : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={client.status} />
                      </td>
                      <td className="px-4 py-3">
                        <InlineActionBar
                          ariaLabel={`Actions for ${client.name}`}
                          actions={actionsFor(client)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      <ClientFormModal
        open={formTarget !== null}
        client={formTarget === "new" ? null : formTarget}
        rooms={rooms}
        onClose={() => setFormTarget(null)}
        onSaved={() => {
          setSuccessMessage(
            formTarget === "new" ? "Client account created." : "Client details updated."
          );
          load();
        }}
      />

      <ClientDetailModal
        open={detailTarget !== null}
        client={detailTarget}
        room={detailTarget ? roomFor(detailTarget) : null}
        onClose={() => setDetailTarget(null)}
      />

      <ChangeClientPasswordModal
        open={changePasswordTarget !== null}
        client={changePasswordTarget}
        onClose={() => setChangePasswordTarget(null)}
        onChanged={() => setSuccessMessage(`Password changed for ${changePasswordTarget?.name}.`)}
      />

      <ResetClientPasswordModal
        open={resetPasswordTarget !== null}
        client={resetPasswordTarget}
        onClose={() => setResetPasswordTarget(null)}
        onReset={() => load()}
      />

      <ConfirmDialog
        open={pendingAction?.type === "deactivate"}
        title="Deactivate Account"
        message={`${pendingAction?.client.name} will no longer be able to sign in. Their payment and rental records are kept and can be restored anytime by reactivating the account.`}
        errorMessage={actionError}
        confirmLabel="Deactivate"
        isConfirming={isProcessingAction}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction?.type === "reactivate"}
        title="Reactivate Account"
        message={`${pendingAction?.client.name} will be able to sign in again.`}
        errorMessage={actionError}
        confirmLabel="Reactivate"
        isConfirming={isProcessingAction}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />

      <ConfirmDialog
        open={pendingAction?.type === "delete"}
        title="Delete Account"
        message={`This permanently deletes ${pendingAction?.client.name}'s account. This cannot be undone. Only accounts with no payment or rental history can be deleted.`}
        errorMessage={actionError}
        confirmLabel="Delete"
        isConfirming={isProcessingAction}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
    </FadeIn>
  );
}
