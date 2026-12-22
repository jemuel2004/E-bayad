import { apiClient } from "./apiClient";

export interface NotificationActor {
  id: number;
  name: string;
  avatar_url: string | null;
}

export interface AppNotification {
  id: number;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
  link: string | null;
  actor: NotificationActor | null;
}

export interface NotificationPage {
  items: AppNotification[];
  unread_count: number;
  has_more: boolean;
}

export async function listNotifications(params: {
  filter?: "all" | "unread";
  beforeId?: number;
  limit?: number;
}): Promise<NotificationPage> {
  const { data } = await apiClient.get<NotificationPage>("/notifications", {
    params: { filter: params.filter ?? "all", before_id: params.beforeId, limit: params.limit ?? 20 },
  });
  return data;
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data } = await apiClient.get<{ unread_count: number }>("/notifications/unread-count");
  return data.unread_count;
}

export async function markNotificationRead(id: number): Promise<AppNotification> {
  const { data } = await apiClient.post<AppNotification>(`/notifications/${id}/read`);
  return data;
}

export async function markNotificationUnread(id: number): Promise<AppNotification> {
  const { data } = await apiClient.post<AppNotification>(`/notifications/${id}/unread`);
  return data;
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.post("/notifications/read-all");
}

export async function removeNotification(id: number): Promise<void> {
  await apiClient.delete(`/notifications/${id}`);
}
