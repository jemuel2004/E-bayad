import type { LatLng, RouteStep, TravelMode } from "../../services/geoService";
import type { Room } from "../../services/roomService";

export type AssistantRole = "guest" | "visitor" | "client" | "admin";

export type AssistantAction =
  | { type: "link"; label: string; to: string; primary?: boolean }
  | { type: "href"; label: string; href: string; primary?: boolean }
  | { type: "ask"; label: string; text: string; primary?: boolean }
  | { type: "directions"; label: string; mode: TravelMode; primary?: boolean };

export interface StatItem {
  label: string;
  value: string;
  tone?: "default" | "good" | "warn" | "bad" | "brand";
}

export interface PaymentChannel {
  name: string;
  accountName: string;
  number: string;
  qrUrl?: string | null;
}

export type AssistantBlock =
  | { kind: "text"; text: string }
  | { kind: "steps"; title?: string; steps: string[] }
  | { kind: "rooms"; rooms: Room[] }
  | { kind: "room"; room: Room }
  | {
      kind: "location";
      lat: number;
      lng: number;
      zoom: number;
      label: string;
      address: string;
      landmarks: string;
    }
  | {
      kind: "route";
      mode: TravelMode;
      from: LatLng;
      fromLabel: string;
      to: LatLng;
      distance: number;
      duration: number;
      path: [number, number][];
      steps: RouteStep[];
    }
  | {
      kind: "contact";
      owner: string;
      phone: string;
      email: string;
      facebookLabel: string;
      facebookUrl: string;
      hours: string;
    }
  | { kind: "payment"; channels: PaymentChannel[]; cash: boolean; instructions: string; minimum: number | null }
  | { kind: "stats"; title?: string; items: StatItem[] }
  | { kind: "status"; title: string; status: string; lines: string[]; tone: "good" | "warn" | "bad" | "info" }
  | { kind: "image"; src: string; alt: string; caption?: string }
  | { kind: "actions"; actions: AssistantAction[] };

export interface AssistantMemory {
  lastIntent: string | null;
  lastRoomNumber: string | null;
  /** The assistant asked "where are you coming from?". */
  awaitingOrigin: boolean;
  travelMode: TravelMode;
  /** Where the last route started, so "walking instead" can redo it. */
  lastOrigin: { lat: number; lng: number; label: string } | null;
  /** What a plain "yes" should do next. */
  offer: string | null;
}

export const EMPTY_MEMORY: AssistantMemory = {
  lastIntent: null,
  lastRoomNumber: null,
  awaitingOrigin: false,
  travelMode: "car",
  lastOrigin: null,
  offer: null,
};

export interface AssistantReply {
  blocks: AssistantBlock[];
  suggestions: string[];
  memory: Partial<AssistantMemory>;
}

/** Everything the assistant knows about the boarding house (from Settings). */
export interface AssistantKnowledge {
  businessName: string;
  owner: string;
  email: string;
  phone: string;
  address: string;
  officeHours: string;
  facebookLabel: string;
  facebookUrl: string;
  mapsUrl: string;
  pinned: boolean;
  lat: number;
  lng: number;
  zoom: number;
  landmarks: string;
  reservationFee: number | null;
  payment: {
    gcashName: string;
    gcashNumber: string;
    gcashQrUrl: string | null;
    mayaName: string;
    mayaNumber: string;
    bankName: string;
    bankAccountName: string;
    bankAccountNumber: string;
    acceptCash: boolean;
    instructions: string;
  };
}

export interface AssistantContext {
  role: AssistantRole;
  firstName: string;
  knowledge: AssistantKnowledge;
}
