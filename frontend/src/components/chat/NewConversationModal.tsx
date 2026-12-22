import { Check, Search, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { listContacts, type ChatUser } from "../../services/chatService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { Avatar } from "../Avatar";
import { Button } from "../Button";
import { Modal } from "../Modal";

interface NewConversationModalProps {
  open: boolean;
  mode: "direct" | "group" | "add";
  /** For "add": people already in the group (hidden from the list). */
  excludeIds?: number[];
  onClose: () => void;
  onOpenDirect?: (user: ChatUser) => Promise<void>;
  onCreateGroup?: (name: string, description: string, memberIds: number[]) => Promise<void>;
  onAddMembers?: (memberIds: number[]) => Promise<void>;
}

export function NewConversationModal({
  open,
  mode,
  excludeIds = [],
  onClose,
  onOpenDirect,
  onCreateGroup,
  onAddMembers,
}: NewConversationModalProps) {
  const [contacts, setContacts] = useState<ChatUser[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected([]);
    setName("");
    setDescription("");
    setError(null);
    listContacts()
      .then(setContacts)
      .catch(() => setError("Couldn't load people. Try again."));
  }, [open]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (contacts ?? [])
      .filter((c) => !excludeIds.includes(c.id))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.subtitle ?? "").toLowerCase().includes(q));
  }, [contacts, excludeIds, query]);

  function toggle(id: number) {
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "direct" ? "New message" : mode === "group" ? "Create a group" : "Add people";
  const multi = mode !== "direct";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="md"
      footer={
        multi ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              disabled={busy || (mode === "group" ? !name.trim() : selected.length === 0)}
              onClick={() =>
                void run(async () => {
                  if (mode === "group") await onCreateGroup?.(name.trim(), description.trim(), selected);
                  else await onAddMembers?.(selected);
                })
              }
            >
              {busy ? "Saving…" : mode === "group" ? "Create group" : `Add ${selected.length || ""}`.trim()}
            </Button>
          </>
        ) : undefined
      }
    >
      {mode === "group" && (
        <div className="mb-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">Group name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="e.g. 2nd floor, Wi-Fi updates"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Description <span className="font-normal text-slate-400">(optional)</span>
            </span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              placeholder="What is this group for?"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <p className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Users className="h-4 w-4 text-slate-400" /> Members{" "}
            {selected.length > 0 && <span className="text-slate-400">· {selected.length} selected</span>}
          </p>
        </div>
      )}

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or room"
          aria-label="Search people"
          className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      </div>

      {error && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {contacts === null && !error ? (
        <p className="py-6 text-center text-sm text-slate-500">Loading people…</p>
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">No one to show.</p>
      ) : (
        <ul className="-mx-2 max-h-80 overflow-y-auto scroll-thin">
          {visible.map((person) => {
            const isSelected = selected.includes(person.id);
            return (
              <li key={person.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    multi ? toggle(person.id) : void run(async () => onOpenDirect?.(person))
                  }
                  className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors ${
                    isSelected ? "bg-brand-50" : "hover:bg-slate-50"
                  }`}
                >
                  <Avatar name={person.name} avatarUrl={person.avatar_url} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.95rem] font-semibold text-ink">{person.name}</span>
                    <span className="block truncate text-sm text-slate-500">{person.subtitle}</span>
                  </span>
                  {multi && (
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                        isSelected ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300"
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
