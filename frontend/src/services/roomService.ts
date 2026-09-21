import { apiClient } from "./apiClient";

export type RoomStatus = "available" | "occupied" | "maintenance" | "archived";

export interface RoomImage {
  id: number;
  file_path: string;
  is_primary: boolean;
}

// available | partially_occupied | full | reserved | inactive | archived -
// computed server-side, always present on every room response.
export type RoomDisplayStatus =
  | "available"
  | "partially_occupied"
  | "full"
  | "reserved"
  | "inactive"
  | "archived";

export interface RoomOccupancySummary {
  capacity: number;
  occupant_count: number;
  reserved_count: number;
  remaining_slots: number;
  display_status: RoomDisplayStatus;
}

export interface Room {
  id: number;
  room_number: string;
  type: string;
  price: number;
  capacity: number;
  status: RoomStatus;
  description: string | null;
  amenities: string[] | null;
  images: RoomImage[];
  occupancy: RoomOccupancySummary;
}

// Admin components use this alias for readability; the shape is identical to
// Room now that images are returned on both public and admin endpoints.
export type AdminRoom = Room;

export interface PaginatedRooms {
  items: AdminRoom[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface RoomFormData {
  room_number: string;
  type: string;
  price: number;
  capacity: number;
  status: RoomStatus;
  description: string | null;
  amenities: string[] | null;
}

export interface ListAdminRoomsParams {
  page?: number;
  page_size?: number;
  status?: RoomDisplayStatus;
  search?: string;
}

export async function listRooms(): Promise<Room[]> {
  const response = await apiClient.get<Room[]>("/rooms");
  return response.data;
}

export async function getRoom(id: number): Promise<Room> {
  const response = await apiClient.get<Room>(`/rooms/${id}`);
  return response.data;
}

export async function listAdminRooms(params: ListAdminRoomsParams): Promise<PaginatedRooms> {
  const response = await apiClient.get<PaginatedRooms>("/admin/rooms", { params });
  return response.data;
}

export async function createRoom(data: RoomFormData): Promise<AdminRoom> {
  const response = await apiClient.post<AdminRoom>("/admin/rooms", data);
  return response.data;
}

export async function updateRoom(id: number, data: Partial<RoomFormData>): Promise<AdminRoom> {
  const response = await apiClient.put<AdminRoom>(`/admin/rooms/${id}`, data);
  return response.data;
}

export interface RoomDeletionCheck {
  can_delete: boolean;
  reason: string | null;
  pending_reservations: number;
  approved_reservations: number;
  inactive_reservations: number;
  has_assigned_client: boolean;
  has_billing_history: boolean;
}

export async function checkRoomDeletion(id: number): Promise<RoomDeletionCheck> {
  const response = await apiClient.get<RoomDeletionCheck>(`/admin/rooms/${id}/deletion-check`);
  return response.data;
}

export async function deleteRoom(id: number): Promise<void> {
  await apiClient.delete(`/admin/rooms/${id}`);
}

export async function archiveRoom(id: number): Promise<AdminRoom> {
  const response = await apiClient.post<AdminRoom>(`/admin/rooms/${id}/archive`);
  return response.data;
}

export async function reactivateRoom(id: number): Promise<AdminRoom> {
  const response = await apiClient.post<AdminRoom>(`/admin/rooms/${id}/reactivate`);
  return response.data;
}

export async function uploadRoomImage(roomId: number, file: File): Promise<RoomImage> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post<RoomImage>(`/admin/rooms/${roomId}/images`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function deleteRoomImage(roomId: number, imageId: number): Promise<void> {
  await apiClient.delete(`/admin/rooms/${roomId}/images/${imageId}`);
}

export async function setPrimaryImage(roomId: number, imageId: number): Promise<RoomImage> {
  const response = await apiClient.patch<RoomImage>(
    `/admin/rooms/${roomId}/images/${imageId}/primary`
  );
  return response.data;
}

export interface OccupancySummaryCards {
  total_rooms: number;
  available_rooms: number;
  partially_occupied_rooms: number;
  full_rooms: number;
  reserved_rooms: number;
  inactive_rooms: number;
  archived_rooms: number;
  total_capacity: number;
  current_occupants: number;
  remaining_slots: number;
}

export async function getOccupancySummary(): Promise<OccupancySummaryCards> {
  const response = await apiClient.get<OccupancySummaryCards>("/admin/rooms/occupancy-summary");
  return response.data;
}

export interface RoomOccupant {
  client_id: number;
  name: string;
  username: string | null;
  email: string;
  move_in_date: string | null;
  rental_status: string;
  payment_status: string | null;
  outstanding_balance: number | null;
  possible_duplicate: boolean;
}

export interface RoomOccupantsResponse {
  room: Room;
  occupancy: RoomOccupancySummary;
  occupants: RoomOccupant[];
}

export async function getRoomOccupants(roomId: number): Promise<RoomOccupantsResponse> {
  const response = await apiClient.get<RoomOccupantsResponse>(`/admin/rooms/${roomId}/occupants`);
  return response.data;
}
