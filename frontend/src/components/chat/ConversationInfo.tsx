import {
  LogOut,
  MessageCircle,
  MicOff,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMember, ConversationDetail } from "../../services/chatService";
import { Avatar } from "../Avatar";
import { ChatAvatar } from "./ChatAvatar";

interface ConversationInfoProps {
  detail: ConversationDetail;
  meId: number;
  isSystemAdmin: boolean;
  onlineUserIds: Set<number>;
  onClose: () => void;
  onRename: (name: string, description: string) => Promise<void>;
  onAddPeople: () => void;
  onToggleMute: (member: ChatMember) => Promise<void>;
  onRemove: (member: ChatMember) => void;
  onMessage: (member: ChatMember) => void;
  onLeave: () => void;
  onDelete: () => void;
}

function MemberMenu({
  member,
  canManage,
  isDefault,
  onToggleMute,
  onRemove,
  onMessage,
}: {
  member: ChatMember;
  canManage: boolean;
  isDefault: boolean;
  onToggleMute: () => void;
  onRemove: () => void;
  onMessage: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Options for ${member.user.name}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-xl">
          <button type="button" onClick={() => { setOpen(false); onMessage(); }} className="flex w-full items-center gap-2.5 px-3 py-2 hover:bg-slate-50">
            <MessageCircle className="h-4 w-4 text-slate-400" /> Message privately
          </button>
          {canManage && member.user.role !== "admin" && (
            <button type="button" onClick={() => { setOpen(false); onToggleMute(); }} className="flex w-full items-center gap-2.5 px-3 py-2 hover:bg-slate-50">
              {member.is_muted ? <Volume2 className="h-4 w-4 text-slate-400" /> : <MicOff className="h-4 w-4 text-slate-400" />}
              {member.is_muted ? "Allow to post again" : "Mute in this group"}
            </button>
          )}
          {canManage && !isDefault && (
            <button type="button" onClick={() => { setOpen(false); onRemove(); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-rose-600 hover:bg-rose-50">
              <UserMinus className="h-4 w-4" /> Remove from group
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ConversationInfo({
  detail,
  meId,
  isSystemAdmin,
  onlineUserIds,
  onClose,
  onRename,
  onAddPeople,
  onToggleMute,
  onRemove,
  onMessage,
  onLeave,
  onDelete,
}: ConversationInfoProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(detail.name);
  const [description, setDescription] = useState(detail.description ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(detail.name);
    setDescription(detail.description ?? "");
    setEditing(false);
  }, [detail.id, detail.name, detail.description]);

  const isGroup = detail.kind === "group";
  const other = detail.other_user;
  const online = other ? onlineUserIds.has(other.id) : false;

  return (
    <aside className="flex h-full w-full flex-col bg-white" aria-label="Conversation details">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <p className="font-display text-base font-semibold text-ink">Details</p>
        <button type="button" onClick={onClose} aria-label="Close details" className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scroll-thin">
        <div className="flex flex-col items-center gap-2 px-5 py-6 text-center">
          <ChatAvatar conversation={detail} size="lg" online={online} />
          {editing ? (
            <div className="mt-2 w-full space-y-2 text-left">
              <input
                value={name}
                disabled={detail.is_default}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-[0.95rem] focus:border-brand-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                aria-label="Group name"
              />
              {detail.is_default && (
                <p className="text-xs text-slate-500">Rename the community group in Settings › Messaging.</p>
              )}
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Description"
                className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
                aria-label="Group description"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || !name.trim()}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await onRename(name.trim(), description.trim());
                      setEditing(false);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <h3 className="font-display text-lg font-semibold text-ink">{detail.name}</h3>
              {isGroup ? (
                <p className="text-sm text-slate-500">
                  {detail.member_count} member{detail.member_count === 1 ? "" : "s"}
                  {detail.is_default ? " · Everyone in the boarding house" : ""}
                </p>
              ) : (
                <p className="text-sm text-slate-500">
                  {other?.subtitle} · {online ? "Active now" : "Offline"}
                </p>
              )}
              {detail.description && <p className="max-w-xs text-sm text-slate-600">{detail.description}</p>}
              {detail.can_manage && (
                <button type="button" onClick={() => setEditing(true)} className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200">
                  <Pencil className="h-3.5 w-3.5" /> Edit details
                </button>
              )}
            </>
          )}
        </div>

        {isGroup && (
          <div className="border-t border-slate-100 px-3 py-4">
            <div className="mb-2 flex items-center justify-between px-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Members</p>
              {detail.can_manage && !detail.is_default && (
                <button type="button" onClick={onAddPeople} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                  <UserPlus className="h-4 w-4" /> Add
                </button>
              )}
            </div>
            <ul>
              {detail.members.map((member) => (
                <li key={member.user.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                  <span className="relative">
                    <Avatar name={member.user.name} avatarUrl={member.user.avatar_url} size="md" />
                    {onlineUserIds.has(member.user.id) && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-[0.95rem] font-semibold text-ink">
                      {member.user.name}
                      {member.user.id === meId && <span className="text-xs font-normal text-slate-400">(you)</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      {member.user.subtitle}
                      {member.chat_role === "admin" && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700">
                          <ShieldCheck className="h-3 w-3" /> Admin
                        </span>
                      )}
                      {member.is_muted && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">
                          <MicOff className="h-3 w-3" /> Muted
                        </span>
                      )}
                    </span>
                  </span>
                  {member.user.id !== meId && (
                    <MemberMenu
                      member={member}
                      canManage={detail.can_manage}
                      isDefault={detail.is_default}
                      onToggleMute={() => void onToggleMute(member)}
                      onRemove={() => onRemove(member)}
                      onMessage={() => onMessage(member)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isGroup && !detail.is_default && (
          <div className="space-y-1 border-t border-slate-100 px-3 py-3">
            <button type="button" onClick={onLeave} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium text-slate-700 hover:bg-slate-50">
              <LogOut className="h-5 w-5 text-slate-400" /> Leave group
            </button>
            {isSystemAdmin && (
              <button type="button" onClick={onDelete} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium text-rose-600 hover:bg-rose-50">
                <Trash2 className="h-5 w-5" /> Delete group
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
