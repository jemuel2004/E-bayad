import { apiClient } from "./apiClient";

export interface AdminNotification {
  id: number;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  items: AdminNotification[];
  total: number;
  unread_count: number;
}

export async function listAdminNotifications(
  unreadOnly = false,
): Promise<NotificationListResponse> {
  const { data } = await apiClient.get<NotificationListResponse>("/admin/notifications", {
    params: { unread_only: unreadOnly },
  });
  return data;
}

export async function markNotificationRead(id: number): Promise<AdminNotification> {
  const { data } = await apiClient.post<AdminNotification>(`/admin/notifications/${id}/read`);
  return data;
}

export async function markAllNotificationsRead(): Promise<{ updated: number }> {
  const { data } = await apiClient.post<{ updated: number }>("/admin/notifications/read-all");
  return data;
}
