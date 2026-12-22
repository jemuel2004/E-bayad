/**
 * Decides what a message is asking for. Pure logic (no API calls) so it can
 * be tested on its own.
 */
import type { Concept, Understanding } from "./lexicon";
import type { AssistantMemory, AssistantRole } from "./types";

export type Feature =
  | "reservations" | "payments" | "history" | "notifications" | "messages" | "settings" | "profile" | "password"
  | "myRoom" | "rooms" | "location" | "contact" | "clients" | "reports" | "dashboard" | "emailSettings"
  | "paymentSettings" | "locationSettings" | "contactSettings" | "branding" | "login";

export function featureFrom(c: Set<Concept>, role: AssistantRole): Feature | null {
  if (role === "admin") {
    if (c.has("emailSetup")) return "emailSettings";
    if (c.has("branding")) return "branding";
    if (c.has("qr") || (c.has("methods") && c.has("settings"))) return "paymentSettings";
    if (c.has("client")) return "clients";
    if (c.has("report")) return "reports";
  }
  if (c.has("reserve") || c.has("proof")) return "reservations";
  if (c.has("history")) return "history";
  if (c.has("pay") || c.has("balance") || c.has("bills") || c.has("nextDate")) return "payments";
  if (c.has("notif")) return "notifications";
  if (c.has("messages")) return "messages";
  if (c.has("password")) return "password";
  if (c.has("profile")) return "profile";
  if (c.has("settings")) return "settings";
  if (c.has("myRoom")) return "myRoom";
  if (c.has("dashboard")) return "dashboard";
  if (c.has("room")) return "rooms";
  if (c.has("contact")) return "contact";
  if (c.has("login")) return "login";
  return null;
}

export type Intent =
  | "greet" | "thanks" | "bye" | "help" | "decline"
  | "navigate" | "directions" | "location" | "contact" | "owner" | "hours" | "rules" | "about"
  | "rooms" | "room" | "prices" | "amenities" | "photos"
  | "reserveHow" | "downPayment" | "paymentMethods" | "payHow" | "balance" | "nextPayment" | "history"
  | "reservationStatus" | "cancelReservation" | "proofHelp"
  | "loginHelp" | "forgotPassword" | "changePassword" | "notifications" | "messages" | "settings" | "myRoom"
  | "adminAttention" | "adminApprove" | "adminVerifyOnline" | "adminRecord" | "adminEdit" | "adminReverse"
  | "adminBills" | "adminNextDate" | "adminRooms" | "adminClients" | "adminLoginDetails" | "adminPaymentSettings"
  | "adminMapPin" | "adminEmail" | "adminReports" | "adminContactSettings"
  | "fallback";

export function decide(u: Understanding, role: AssistantRole, memory: AssistantMemory): { intent: Intent; feature?: Feature } {
  const c = u.concepts;
  const has = (...list: Concept[]) => list.some((x) => c.has(x));
  const content = [...c].filter((x) => !["greet", "thanks", "bye", "yes", "no", "my", "what", "how", "where"].includes(x));

  if (memory.offer && c.has("yes") && content.length === 0) return { intent: memory.offer as Intent };
  if (c.has("no") && content.length === 0 && u.tokens.length <= 3) return { intent: "decline" };
  if (c.has("greet") && content.length === 0) return { intent: "greet" };
  if (c.has("thanks") && content.length === 0) return { intent: "thanks" };
  if (c.has("bye") && content.length === 0) return { intent: "bye" };

  // Directions before anything location-ish ("how do I get to you from the market").
  if (c.has("directions") || u.origin) return { intent: "directions" };

  // Admin work.
  if (role === "admin") {
    if (has("attention") && !has("reserve", "pay")) return { intent: "adminAttention" };
    if (c.has("reverse")) return { intent: "adminReverse" };
    if (c.has("edit") && has("pay", "downpayment")) return { intent: "adminEdit" };
    if (c.has("approve") && has("reserve", "proof", "downpayment")) return { intent: "adminApprove" };
    if (c.has("approve") && has("online", "pay")) return { intent: "adminVerifyOnline" };
    if (c.has("record") || (c.has("add") && c.has("pay"))) return { intent: "adminRecord" };
    if (c.has("bills")) return { intent: "adminBills" };
    if (c.has("nextDate") && has("set", "change", "how", "add")) return { intent: "adminNextDate" };
    if (has("qr") || (c.has("methods") && has("set", "change", "add", "edit"))) return { intent: "adminPaymentSettings" };
    if (c.has("map") && has("set", "change", "edit", "how")) return { intent: "adminMapPin" };
    if (c.has("emailSetup") || (c.has("login") && c.has("contact"))) return { intent: "adminEmail" };
    if ((c.has("password") || c.has("login")) && (c.has("client") || c.has("forgot"))) return { intent: "adminLoginDetails" };
    if (c.has("room") && has("add", "edit", "change", "remove", "photos")) return { intent: "adminRooms" };
    if (c.has("client") && has("add", "edit", "change", "remove", "how")) return { intent: "adminClients" };
    if (c.has("report")) return { intent: "adminReports" };
    if (c.has("contact") && has("change", "edit", "set")) return { intent: "adminContactSettings" };
    if (c.has("status") && c.has("what") && !c.has("reserve")) return { intent: "adminAttention" };
  }

  // "Where do I find X" / "how do I open X" / "can you guide me to X".
  const feature = featureFrom(c, role);
  const explicitPlace = c.has("where") || /\b(page|tab|section|open|go to|goto|navigate|menu|button)\b/.test(u.text);
  const liveAnswer =
    feature === "contact" ||
    feature === "location" ||
    feature === "rooms" ||
    (role === "client" && (feature === "payments" || feature === "history" || feature === "myRoom") && has("balance", "nextDate", "history", "myRoom"));
  const wantsPlace = c.has("find") || (c.has("where") && feature !== null);
  if (wantsPlace && feature && !(c.has("methods") && role !== "client") && !(liveAnswer && !explicitPlace) && feature !== "contact" && feature !== "location") {
    return { intent: "navigate", feature };
  }

  if (c.has("cancel") && has("reserve", "room")) return { intent: "cancelReservation" };
  if (c.has("proof")) return { intent: role === "admin" ? "adminApprove" : "proofHelp" };
  if (c.has("forgot") && has("password", "login")) return { intent: "forgotPassword" };
  if (c.has("password") && c.has("change")) return { intent: "changePassword" };
  if (c.has("reserve") && (has("status", "my") || (c.has("what") && c.has("status")))) return { intent: "reservationStatus" };
  if (c.has("nextDate") || (c.has("when") && c.has("pay"))) return { intent: role === "admin" ? "adminNextDate" : "nextPayment" };
  if (c.has("balance") || (c.has("howMuch") && c.has("my") && !c.has("room"))) return { intent: "balance" };
  if (c.has("history")) return { intent: "history" };
  if (has("downpayment") || (c.has("howMuch") && c.has("reserve"))) return { intent: "downPayment" };
  if (has("methods", "qr")) return { intent: "paymentMethods" };
  if (c.has("pay") && (c.has("how") || c.has("online"))) return { intent: "payHow" };
  if (u.roomNumber) return { intent: "room" };
  if (c.has("amenities")) return { intent: "amenities" };
  if (c.has("photos") && c.has("room")) return { intent: "photos" };
  if ((c.has("howMuch") || c.has("rent")) && !c.has("reserve")) {
    if (memory.lastRoomNumber && !c.has("room")) return { intent: "room" };
    return { intent: "prices" };
  }
  if (c.has("reserve")) return { intent: "reserveHow" };
  if (c.has("myRoom")) return { intent: "myRoom" };
  if (has("room", "available")) return { intent: "rooms" };
  if (c.has("settings") || c.has("profile")) return { intent: "settings" };
  if (c.has("notif")) return { intent: "notifications" };
  if (c.has("messages")) return { intent: "messages" };
  if (c.has("hours")) return { intent: "hours" };
  if (c.has("contact")) return { intent: "contact" };
  if (c.has("owner")) return { intent: "owner" };
  if (has("where", "location", "map")) return { intent: "location" };
  if (has("login", "password")) return { intent: "loginHelp" };
  if (c.has("rules")) return { intent: "rules" };
  if (c.has("pay")) return { intent: role === "client" ? "payHow" : role === "admin" ? "adminRecord" : "paymentMethods" };
  if (c.has("about")) return { intent: "about" };
  if (role === "admin" && has("attention", "status", "dashboard")) return { intent: "adminAttention" };
  if (c.has("dashboard") && feature) return { intent: "navigate", feature };
  if (c.has("help")) return { intent: "help" };
  if (c.has("greet")) return { intent: "greet" };
  if (c.has("thanks")) return { intent: "thanks" };
  return { intent: "fallback" };
}
