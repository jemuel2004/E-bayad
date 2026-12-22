import { isAxiosError } from "axios";
import {
  AlertTriangle,
  CreditCard,
  KeyRound,
  Mail,
  Pencil,
  Search,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ChangeClientPasswordModal } from "../../components/clients/ChangeClientPasswordModal";
import { ClientDetailModal } from "../../components/clients/ClientDetailModal";
import { ClientFormModal } from "../../components/clients/ClientFormModal";
import { SendLoginDetailsModal } from "../../components/clients/SendLoginDetailsModal";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { PageHeader } from "../../components/PageHeader";
import { Pagination } from "../../components/Pagination";
import { ClientPaymentDetailModal } from "../../components/payments/ClientPaymentDetailModal";
import { StatusBadge } from "../../components/StatusBadge";
import { ActionButton, MoreMenu, RowActions, type MenuEntry } from "../../components/ui/RowActions";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  deactivateClient,
  deleteClient,
  listClients,
  reactivateClient,
  type ClientDetail,
} from "../../services/clientService";
import { listRooms, type Room } from "../../services/roomService";
import { useToast } from "../../context/ToastContext";
import { useRowEffects } from "../../hooks/useRowEffects";
import { TableSkeleton } from "../../components/ui/TableSkeleton";

const PAGE_SIZE = 10;

/** The login email didn't go out - only matters until they've signed in and set their own password. */
function loginEmailProblem(client: ClientDetail) {
  return client.must_change_password && client.login_email && client.login_email.status !== "sent"
    ? client.login_email
    : null;
}

type PendingAction =
  | { type: "deactivate"; client: ClientDetail }
  | { type: "reactivate"; client: ClientDetail }
  | { type: "delete"; client: ClientDetail }
  | null;

export function ClientManagement() {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const [clients, setClients] = useState<ClientDetail[] | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const toast = useToast();
  const rows = useRowEffects<number>();

  const [formTarget, setFormTarget] = useState<ClientDetail | "new" | null>(null);
  const [detailTarget, setDetailTarget] = useState<ClientDetail | null>(null);
  const [paymentsTarget, setPaymentsTarget] = useState<ClientDetail | null>(null);
  const [changePasswordTarget, setChangePasswordTarget] = useState<ClientDetail | null>(null);
  const [loginDetailsTarget, setLoginDetailsTarget] = useState<ClientDetail | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  async function load() {
    setError(false);
    try {
      const result = await listClients(page, PAGE_SIZE, search);
      setClients(result.items);
      setTotalPages(result.total_pages || 1);
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    void load();
    listRooms().then(setRooms).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search]);

  useEffect(() => setSearchInput(search), [search]);

  function applySearch(value: string) {
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (value.trim()) next.set("search", value.trim());
    else next.delete("search");
    setSearchParams(next, { replace: true });
  }

  // New tenants appear the moment a reservation payment is approved.
  useLiveRefresh(["clients"], () => void load());

  useEffect(() => {
    if (!successMessage) return;
    toast.success(successMessage);
    setSuccessMessage(null);
  }, [successMessage, toast]);

  function roomFor(client: ClientDetail): Room | null {
    return rooms.find((r) => r.id === client.profile?.assigned_room_id) ?? null;
  }

  async function handleConfirmAction() {
    if (!pendingAction) return;
    setIsProcessingAction(true);
    setActionError(null);
    const target = pendingAction.client;
    try {
      switch (pendingAction.type) {
        case "deactivate":
          await deactivateClient(target.id);
          setSuccessMessage(`${target.name}'s account was deactivated.`);
          break;
        case "reactivate":
          await reactivateClient(target.id);
          setSuccessMessage(`${target.name}'s account was reactivated.`);
          break;
        case "delete":
          await deleteClient(target.id);
          setSuccessMessage(`${target.name}'s account was deleted.`);
          setPendingAction(null);
          await rows.leave(target.id); // slide the row away, then reload
          break;
      }
      const deleted = pendingAction.type === "delete";
      setPendingAction(null);
      await load();
      rows.settle();
      if (!deleted) rows.flash(target.id);
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "This action could not be completed. Please try again.");
    } finally {
      setIsProcessingAction(false);
    }
  }

  function menuFor(client: ClientDetail): MenuEntry[] {
    const isDeactivated = client.status === "deactivated";
    return [
      { label: "Edit details", icon: Pencil, onClick: () => setFormTarget(client) },
      {
        label: "Payments & balance",
        icon: CreditCard,
        hint: "Bills, down payment, next payment date",
        onClick: () => setPaymentsTarget(client),
      },
      { section: "Sign-in" },
      {
        label: "Send new login details",
        icon: Mail,
        hint: "Emails a new temporary password",
        disabled: !client.username,
        onClick: () => setLoginDetailsTarget(client),
      },
      {
        label: "Set a password",
        icon: KeyRound,
        disabled: !client.username,
        onClick: () => setChangePasswordTarget(client),
      },
      "divider",
      isDeactivated
        ? {
            label: "Reactivate account",
            icon: UserCheck,
            onClick: () => {
              setActionError(null);
              setPendingAction({ type: "reactivate", client });
            },
          }
        : {
            label: "Deactivate account",
            icon: UserX,
            danger: true,
            hint: "They can't sign in; records are kept",
            onClick: () => {
              setActionError(null);
              setPendingAction({ type: "deactivate", client });
            },
          },
      {
        label: "Delete account",
        icon: Trash2,
        danger: true,
        disabled: !client.can_delete,
        hint: client.can_delete ? undefined : "Has payment or rental history - deactivate instead",
        onClick: () => {
          setActionError(null);
          setPendingAction({ type: "delete", client });
        },
      },
    ];
  }

  return (
    <FadeIn>
      <div>
        <PageHeader
          icon={Users}
          title="Clients"
          description="Tenant accounts, rooms and sign-in. New tenants are added automatically when you approve their reservation payment."
          actions={<Button onClick={() => setFormTarget("new")}>Add walk-in client</Button>}
        />


        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            applySearch(searchInput);
          }}
          className="mb-4 flex flex-wrap gap-2"
        >
          <label className="relative min-w-0 flex-1 sm:max-w-md">
            <span className="sr-only">Search clients</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value === "" && search) applySearch("");
              }}
              placeholder="Search by name, email or username"
              className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <Button type="submit" variant="secondary" className="h-11">
            Search
          </Button>
        </form>

        {error && <EmptyState title="Unable to load clients" description="Please try again shortly." />}
        {!error && clients === null && <TableSkeleton label="Loading clients…" />}
        {!error && clients !== null && clients.length === 0 && search && (
          <EmptyState
            title="No matching clients"
            description={`Nobody matches "${search}". Check the spelling or clear the search.`}
            action={<Button variant="secondary" onClick={() => applySearch("")}>Clear search</Button>}
          />
        )}
        {!error && clients !== null && clients.length === 0 && !search && (
          <EmptyState
            title="No clients yet"
            description="Approve a reservation payment and the tenant's account is created for you. For walk-in tenants, add them here."
            action={<Button onClick={() => setFormTarget("new")}>Add walk-in client</Button>}
          />
        )}

        {!error && clients !== null && clients.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {/* Phones: one card per client. */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {clients.map((client, index) => {
                const fx = rows.rowProps(client.id, index);
                const room = roomFor(client);
                const emailProblem = loginEmailProblem(client);
                return (
                  <li key={client.id} className={`space-y-3 px-4 py-4 ${fx.className}`} style={fx.style}>
                    <div className="flex items-start gap-3">
                      <Avatar name={client.name} avatarUrl={client.avatar_url} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate font-semibold text-slate-800">{client.name}</p>
                          <StatusBadge status={client.status} />
                        </div>
                        <p className="truncate text-sm text-slate-500">{client.email}</p>
                        <p className="text-sm text-slate-500">
                          {client.username ? `@${client.username}` : "No sign-in yet"}
                          {room && ` · Room ${room.room_number}`}
                        </p>
                        {emailProblem && (
                          <button
                            type="button"
                            onClick={() => setLoginDetailsTarget(client)}
                            className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            {emailProblem.status === "failed" ? "Login email failed - resend" : "Login details not emailed"}
                          </button>
                        )}
                      </div>
                    </div>
                    <RowActions>
                      <ActionButton onClick={() => setDetailTarget(client)}>View</ActionButton>
                      <MoreMenu entries={menuFor(client)} ariaLabel={`More actions for ${client.name}`} />
                    </RowActions>
                  </li>
                );
              })}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-[0.95rem]">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Client</th>
                    <th className="hidden px-4 py-3 md:table-cell">Phone</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clients.map((client, index) => {
                const fx = rows.rowProps(client.id, index);
                    const room = roomFor(client);
                    const emailProblem = loginEmailProblem(client);
                    return (
                      <tr key={client.id} className={`transition-colors hover:bg-slate-50/70 ${fx.className}`} style={fx.style}>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar name={client.name} avatarUrl={client.avatar_url} size="md" />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800">{client.name}</p>
                              <p className="truncate text-sm text-slate-500">
                                {client.email}
                                {client.username && <span className="text-slate-400"> · @{client.username}</span>}
                              </p>
                              {emailProblem && (
                                <button
                                  type="button"
                                  onClick={() => setLoginDetailsTarget(client)}
                                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                                  title={emailProblem.error ?? undefined}
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  {emailProblem.status === "failed" ? "Login email failed - resend" : "Login details not emailed"}
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-4 py-3.5 text-slate-600 md:table-cell">
                          {client.profile?.phone_number ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-slate-700">
                          {room ? `Room ${room.room_number}` : "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={client.status} />
                            {client.must_change_password && !emailProblem && client.status === "approved" && (
                              <span className="text-xs text-slate-500">Hasn't set own password yet</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <RowActions>
                            <ActionButton onClick={() => setDetailTarget(client)}>View</ActionButton>
                            <MoreMenu entries={menuFor(client)} ariaLabel={`More actions for ${client.name}`} />
                          </RowActions>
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
            const editedId = formTarget && formTarget !== "new" ? formTarget.id : null;
            setSuccessMessage(formTarget === "new" ? "Client account created." : "Client details updated.");
            void load().then(() => {
              if (editedId !== null) rows.flash(editedId);
            });
          }}
        />

        <ClientDetailModal
          open={detailTarget !== null}
          client={detailTarget}
          room={detailTarget ? roomFor(detailTarget) : null}
          onClose={() => setDetailTarget(null)}
        />

        <ClientPaymentDetailModal
          open={paymentsTarget !== null}
          clientId={paymentsTarget?.id ?? null}
          onClose={() => setPaymentsTarget(null)}
          onChanged={() => void load()}
        />

        <ChangeClientPasswordModal
          open={changePasswordTarget !== null}
          client={changePasswordTarget}
          onClose={() => setChangePasswordTarget(null)}
          onChanged={() => setSuccessMessage(`Password changed for ${changePasswordTarget?.name}.`)}
        />

        <SendLoginDetailsModal
          client={loginDetailsTarget}
          onClose={() => setLoginDetailsTarget(null)}
          onSent={() => void load()}
        />

        <ConfirmDialog
          open={pendingAction?.type === "deactivate"}
          title="Deactivate account"
          message={`${pendingAction?.client.name} will no longer be able to sign in. Their payment and rental records are kept and can be restored anytime by reactivating the account.`}
          errorMessage={actionError}
          confirmLabel="Deactivate"
          isConfirming={isProcessingAction}
          onConfirm={handleConfirmAction}
          onCancel={() => setPendingAction(null)}
        />

        <ConfirmDialog
          open={pendingAction?.type === "reactivate"}
          title="Reactivate account"
          message={`${pendingAction?.client.name} will be able to sign in again.`}
          errorMessage={actionError}
          confirmLabel="Reactivate"
          isConfirming={isProcessingAction}
          onConfirm={handleConfirmAction}
          onCancel={() => setPendingAction(null)}
        />

        <ConfirmDialog
          open={pendingAction?.type === "delete"}
          title="Delete account"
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
