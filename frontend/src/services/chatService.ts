import { API_BASE_URL, apiClient } from "./apiClient";

export interface ChatUser {
  id: number;
  name: string;
  avatar_url: string | null;
  role: "admin" | "client";
  subtitle: string | null;
}

export interface Attachment {
  url: string;
  download_url: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
}

export interface ReplyPreview {
  id: number;
  kind: string;
  preview: string;
  sender_name: string | null;
  is_deleted: boolean;
}

export interface Reaction {
  emoji: string;
  count: number;
  user_ids: number[];
}

export type MessageKind = "text" | "image" | "video" | "audio" | "file" | "system" | "call";

export interface ChatMessage {
  id: number;
  conversation_id: number;
  kind: MessageKind;
  body: string | null;
  sender: ChatUser | null;
  created_at: string;
  attachment: Attachment | null;
  meta: { media?: "video" | "audio"; status?: string; duration?: number } | null;
  reply_to: ReplyPreview | null;
  reactions: Reaction[];
  is_deleted: boolean;
}

export interface MessagePreview {
  id: number;
  kind: MessageKind;
  preview: string;
  sender_id: number | null;
  sender_name: string | null;
  created_at: string;
}

export interface Conversation {
  id: number;
  kind: "group" | "direct";
  name: string;
  description: string | null;
  is_default: boolean;
  avatar_url: string | null;
  other_user: ChatUser | null;
  member_count: number;
  last_message: MessagePreview | null;
  last_message_at: string | null;
  unread_count: number;
  is_muted: boolean;
  can_post: boolean;
  can_manage: boolean;
  can_call: boolean;
}

export interface ChatMember {
  user: ChatUser;
  chat_role: "admin" | "member";
  is_muted: boolean;
  is_online: boolean;
  last_read_message_id: number | null;
}

export interface ConversationDetail extends Conversation {
  members: ChatMember[];
}

export interface ChatBootstrap {
  me: ChatUser;
  permissions: {
    can_create_groups: boolean;
    allow_video_uploads: boolean;
    allow_calls: boolean;
    client_direct_messages: boolean;
  };
  limits: { image_mb: number; video_mb: number; audio_mb: number; file_mb: number };
  ice_servers: RTCIceServer[];
  unread_total: number;
}

export interface CallSummary {
  call_id: string;
  conversation_id: number;
  conversation_kind: "group" | "direct";
  conversation_name: string | null;
  media: "video" | "audio";
  caller: ChatUser;
  participant_ids: number[];
  answered: boolean;
}

/** Absolute URL for a signed attachment path returned by the API. */
export function fileUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export function chatSocketUrl(): string {
  return `${API_BASE_URL.replace(/^http/, "ws")}/chat/ws`;
}

export async function getChatBootstrap(): Promise<ChatBootstrap> {
  const { data } = await apiClient.get<ChatBootstrap>("/chat/bootstrap");
  return data;
}

export async function getUnreadTotal(): Promise<number> {
  const { data } = await apiClient.get<{ total: number }>("/chat/unread");
  return data.total;
}

export async function listConversations(): Promise<Conversation[]> {
  const { data } = await apiClient.get<Conversation[]>("/chat/conversations");
  return data;
}

export async function getConversation(id: number): Promise<ConversationDetail> {
  const { data } = await apiClient.get<ConversationDetail>(`/chat/conversations/${id}`);
  return data;
}

export async function listContacts(): Promise<ChatUser[]> {
  const { data } = await apiClient.get<ChatUser[]>("/chat/contacts");
  return data;
}

export async function openDirect(userId: number): Promise<Conversation> {
  const { data } = await apiClient.post<Conversation>("/chat/conversations/direct", {
    user_id: userId,
  });
  return data;
}

export async function createGroup(body: {
  name: string;
  description?: string | null;
  member_ids: number[];
}): Promise<ConversationDetail> {
  const { data } = await apiClient.post<ConversationDetail>("/chat/conversations", body);
  return data;
}

export async function updateGroup(
  id: number,
  body: { name?: string; description?: string | null },
): Promise<ConversationDetail> {
  const { data } = await apiClient.patch<ConversationDetail>(`/chat/conversations/${id}`, body);
  return data;
}

export async function deleteGroup(id: number): Promise<void> {
  await apiClient.delete(`/chat/conversations/${id}`);
}

export async function addMembers(id: number, userIds: number[]): Promise<ConversationDetail> {
  const { data } = await apiClient.post<ConversationDetail>(
    `/chat/conversations/${id}/members`,
    { user_ids: userIds },
  );
  return data;
}

export async function removeMember(id: number, userId: number): Promise<void> {
  await apiClient.delete(`/chat/conversations/${id}/members/${userId}`);
}

export async function updateMember(
  id: number,
  userId: number,
  body: { is_muted?: boolean; chat_role?: "admin" | "member" },
): Promise<ConversationDetail> {
  const { data } = await apiClient.patch<ConversationDetail>(
    `/chat/conversations/${id}/members/${userId}`,
    body,
  );
  return data;
}

export async function listMessages(
  id: number,
  beforeId?: number,
): Promise<{ items: ChatMessage[]; has_more: boolean }> {
  const { data } = await apiClient.get<{ items: ChatMessage[]; has_more: boolean }>(
    `/chat/conversations/${id}/messages`,
    { params: { before_id: beforeId, limit: 40 } },
  );
  return data;
}

export async function sendText(
  id: number,
  body: string,
  replyToId?: number | null,
): Promise<ChatMessage> {
  const { data } = await apiClient.post<ChatMessage>(`/chat/conversations/${id}/messages`, {
    body,
    reply_to_id: replyToId ?? null,
  });
  return data;
}

export async function sendAttachment(
  id: number,
  file: File | Blob,
  options: { filename?: string; caption?: string; replyToId?: number | null; onProgress?: (p: number) => void } = {},
): Promise<ChatMessage> {
  const form = new FormData();
  form.append("file", file, options.filename ?? (file instanceof File ? file.name : "upload"));
  if (options.caption) form.append("body", options.caption);
  if (options.replyToId) form.append("reply_to_id", String(options.replyToId));
  const { data } = await apiClient.post<ChatMessage>(`/chat/conversations/${id}/attachments`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    // Videos can take a while on slow connections.
    timeout: 5 * 60_000,
    onUploadProgress: (event) => {
      if (options.onProgress && event.total) options.onProgress(event.loaded / event.total);
    },
  });
  return data;
}

export async function deleteMessage(messageId: number): Promise<ChatMessage> {
  const { data } = await apiClient.delete<ChatMessage>(`/chat/messages/${messageId}`);
  return data;
}

export async function reactToMessage(messageId: number, emoji: string): Promise<ChatMessage> {
  const { data } = await apiClient.put<ChatMessage>(`/chat/messages/${messageId}/reaction`, { emoji });
  return data;
}

export async function removeReaction(messageId: number): Promise<ChatMessage> {
  const { data } = await apiClient.delete<ChatMessage>(`/chat/messages/${messageId}/reaction`);
  return data;
}

export async function markConversationRead(id: number, messageId: number): Promise<number> {
  const { data } = await apiClient.post<{ total: number }>(`/chat/conversations/${id}/read`, {
    message_id: messageId,
  });
  return data.total;
}
