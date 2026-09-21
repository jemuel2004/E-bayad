import { apiClient } from "./apiClient";

export interface ClientNotification {
  id: number;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface ClientNotificationListResponse {
  items: ClientNotification[];
  total: number;
  unread_count: number;
}

export async function listClientNotifications(
  unreadOnly = false,
): Promise<ClientNotificationListResponse> {
  const { data } = await apiClient.get<ClientNotificationListResponse>("/client/notifications", {
    params: { unread_only: unreadOnly },
  });
  return data;
}

export async function markClientNotificationRead(id: number): Promise<ClientNotification> {
  const { data } = await apiClient.post<ClientNotification>(`/client/notifications/${id}/read`);
  return data;
}

export async function markAllClientNotificationsRead(): Promise<{ updated: number }> {
  const { data } = await apiClient.post<{ updated: number }>("/client/notifications/read-all");
  return data;
}
