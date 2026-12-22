/**
 * The E-Bayad Assistant. Understands questions about the whole system and
 * answers with live data the signed-in person is allowed to see (rooms,
 * their reservation, their balance, the admin's to-do list), plus maps,
 * directions, photos, contact cards and buttons that open the right page.
 * Runs entirely in the browser with the user's own session - no AI service.
 */
import { getAdminDashboard } from "../../services/adminDashboardService";
import { getDashboardSummary } from "../../services/clientDashboardService";
import {
  formatDistance,
  formatDuration,
  getRoute,
  searchPlaces,
  type LatLng,
  type TravelMode,
} from "../../services/geoService";
import { listMyReservations, type Reservation } from "../../services/reservationService";
import { listRooms, type Room } from "../../services/roomService";
import { formatDateOnly, formatPeso } from "../money";
import { decide, type Feature, type Intent } from "./intent";
import { overlapScore, understand, type Understanding } from "./lexicon";
import type {
  AssistantAction,
  AssistantBlock,
  AssistantContext,
  AssistantMemory,
  AssistantReply,
  AssistantRole,
  PaymentChannel,
  StatItem,
} from "./types";

// ------------------------------------------------------------------ helpers

const text = (t: string): AssistantBlock => ({ kind: "text", text: t });
const steps = (list: string[], title?: string): AssistantBlock => ({ kind: "steps", steps: list, title });
const buttons = (...actions: (AssistantAction | false | null | undefined)[]): AssistantBlock => ({
  kind: "actions",
  actions: actions.filter(Boolean) as AssistantAction[],
});
const link = (label: string, to: string, primary = false): AssistantAction => ({ type: "link", label, to, primary });
const ask = (label: string, question = label): AssistantAction => ({ type: "ask", label, text: question });

function reply(blocks: AssistantBlock[], suggestions: string[], memory: Partial<AssistantMemory> = {}): AssistantReply {
  return { blocks, suggestions, memory };
}

const MODE_WORD: Record<TravelMode, string> = { car: "by car or motorbike", bike: "by bicycle", foot: "on foot" };

let roomsCache: { at: number; rooms: Room[] } | null = null;
async function getRooms(): Promise<Room[]> {
  if (roomsCache && Date.now() - roomsCache.at < 30_000) return roomsCache.rooms;
  const rooms = await listRooms();
  roomsCache = { at: Date.now(), rooms };
  return rooms;
}

function hasSlots(room: Room): boolean {
  return (
    room.occupancy.remaining_slots > 0 &&
    (room.occupancy.display_status === "available" || room.occupancy.display_status === "partially_occupied")
  );
}

function home(role: AssistantRole): string {
  return role === "admin" ? "/admin" : role === "client" ? "/client" : "/";
}

function suggestionsFor(role: AssistantRole): string[] {
  switch (role) {
    case "admin":
      return ["What needs my attention?", "How do I approve a reservation?", "How do I edit a payment?", "Show available rooms"];
    case "client":
      return ["What's my balance?", "When is my next payment?", "How do I pay online?", "Directions to the boarding house"];
    case "visitor":
      return ["What's my reservation status?", "Show available rooms", "How much is the down payment?", "Directions to the boarding house"];
    default:
      return ["Show available rooms", "How do I reserve a room?", "Where are you located?", "How do I contact the owner?"];
  }
}

// --------------------------------------------------------------- navigation

interface NavTarget {
  to: string;
  button: string;
  how: string;
}

const SIGN_IN: NavTarget = {
  to: "/login",
  button: "Sign in",
  how: "You'll need to sign in first - visitors use **Continue with Google**, tenants use the username and password from their email.",
};

function navTarget(feature: Feature, role: AssistantRole): NavTarget {
  const portal = role === "admin" ? "/admin" : "/client";
  switch (feature) {
    case "reservations":
      if (role === "guest") return { ...SIGN_IN, how: "Sign in with Google first. Then tap your **profile picture** at the top-right of the website and choose **My Reservations**." };
      if (role === "visitor") return { to: "/my-reservations", button: "Open My Reservations", how: "Tap your **profile picture** at the top-right of the website and choose **My Reservations**. Each request shows its status, your down payment and any note from the owner." };
      if (role === "client") return { to: "/client/reservation-status", button: "Open Reservations", how: "In your portal's left menu go to **My stay → Reservations**." };
      return { to: "/admin/reservations?status=pending", button: "Open pending reservations", how: "In the left menu go to **Manage → Reservations**. Requests waiting for you have a green **Review** button; the **Pending** filter shows only those." };
    case "payments":
      if (role === "client") return { to: "/client/payments", button: "Open Payments", how: "Left menu → **My stay → Payments**. **To pay** lists your bills with a **Pay online** button; **History** shows every payment received." };
      if (role === "admin") return { to: "/admin/payments", button: "Open Payments", how: "Left menu → **Manage → Payments**. **Rent accounts** shows every tenant's balance with **Record payment**; **Online payments** has receipts tenants sent for you to verify." };
      return { to: "/rooms", button: "Browse rooms", how: "Monthly rent starts once your reservation is approved and you become a tenant. Before that, the only payment is the reservation down payment, which you send when you reserve a room." };
    case "history":
      if (role === "client") return { to: "/client/payments?tab=history", button: "Open payment history", how: "Left menu → **Payments**, then the **History** tab. Corrections by the admin are labelled." };
      if (role === "admin") return { to: "/admin/clients", button: "Open Clients", how: "Open **Clients**, then **More → Payments & balance** on a tenant. Every payment, correction and reversal is listed there." };
      return navTarget("payments", role);
    case "notifications":
      if (role === "guest") return SIGN_IN;
      return {
        to: role === "admin" ? "/admin/notifications" : role === "client" ? "/client/notifications" : "/notifications",
        button: "Open notifications",
        how: "Tap the **bell** at the top-right. Unread ones have a dot; the **⋯** menu marks them read or removes them.",
      };
    case "messages":
      if (role === "client" || role === "admin") return { to: `${portal}/messages`, button: "Open Messages", how: "Left menu → **Communicate → Messages**. Chat one-on-one or in groups, send photos, videos and emoji, and start voice or video calls." };
      return { to: "/contact", button: "Open Contact page", how: "The in-app chat is for tenants. You can reach the owner by phone, email or Facebook from the **Contact** page." };
    case "settings":
      if (role === "client" || role === "admin") return { to: `${portal}/settings`, button: "Open Settings", how: role === "admin" ? "Left menu → **System → Settings**: your profile and password, plus Branding, Contact info, Location & map, Payment methods, Messaging and Email." : "Left menu → **Account → Settings**: profile, password and text size." };
      if (role === "visitor") return { to: "/my-reservations", button: "My Reservations", how: "Visitors sign in with Google, so your name and photo come from your Google account - there's nothing else to set up." };
      return SIGN_IN;
    case "profile":
      if (role === "client" || role === "admin") return { to: `${portal}/settings/profile`, button: "Open My profile", how: "**Settings → My profile**: change your photo, name and phone number." };
      return navTarget("settings", role);
    case "password":
      if (role === "client" || role === "admin") return { to: `${portal}/settings/password`, button: "Change password", how: "**Settings → Password**. Type your current password, then the new one twice." };
      return { ...navTarget("settings", role), how: "Visitors sign in with Google, so there's no E-Bayad password. Tenants get a username and password by email once their reservation is approved." };
    case "myRoom":
      if (role === "client") return { to: "/client/room", button: "Open My Room", how: "Left menu → **My stay → My Room**: your room, rent and roommates." };
      return navTarget("rooms", role);
    case "rooms":
      if (role === "admin") return { to: "/admin/rooms", button: "Open Rooms", how: "Left menu → **Manage → Rooms**: add rooms, upload photos, set prices and see who lives where (**Occupants**)." };
      return { to: "/rooms", button: "Browse rooms", how: "Open **Rooms** in the website's top menu. Each card shows the price, photos and free slots." };
    case "location":
      return { to: "/location", button: "Open the map", how: "Open **Location** in the website's top menu for the map, satellite view and step-by-step directions." };
    case "contact":
      return { to: "/contact", button: "Open Contact page", how: "Open **Contact** in the website's top menu." };
    case "clients":
      return { to: "/admin/clients", button: "Open Clients", how: "Left menu → **Manage → Clients**. Search by name, email or username; **More** has payments & balance, login details, deactivate and delete." };
    case "reports":
      return { to: "/admin/reports", button: "Open Reports", how: "Left menu → **Insights → Reports** for collections, occupancy and payment summaries." };
    case "dashboard":
      return { to: home(role), button: "Open dashboard", how: role === "guest" || role === "visitor" ? "The home page is under **Home** in the top menu." : "**Dashboard** is the first item in the left menu." };
    case "emailSettings":
      return { to: "/admin/settings/email", button: "Open Email settings", how: "**Settings → Email** shows whether login emails can be sent, how to connect Gmail, and a test button." };
    case "paymentSettings":
      return { to: "/admin/settings/payments", button: "Open Payment methods", how: "**Settings → Payment methods**: GCash/Maya/bank details, the GCash QR code and the minimum down payment." };
    case "locationSettings":
      return { to: "/admin/settings/location", button: "Open Location & map", how: "**Settings → Location & map**: drag the pin onto your building, choose the default map style and add landmarks." };
    case "contactSettings":
      return { to: "/admin/settings/contact", button: "Open Contact info", how: "**Settings → Contact info**: business name, owner, phone, email, Facebook, address and office hours." };
    case "branding":
      return { to: "/admin/settings/branding", button: "Open Branding", how: "**Settings → Branding**: upload and crop your logo." };
    case "login":
      return { to: "/login", button: "Go to sign in", how: SIGN_IN.how };
  }
}

// ------------------------------------------------------------ knowledge bits

function paymentBlock(ctx: AssistantContext): AssistantBlock | null {
  const p = ctx.knowledge.payment;
  const channels: PaymentChannel[] = [];
  if (p.gcashNumber) channels.push({ name: "GCash", accountName: p.gcashName, number: p.gcashNumber, qrUrl: p.gcashQrUrl });
  if (p.mayaNumber) channels.push({ name: "Maya", accountName: p.mayaName, number: p.mayaNumber });
  if (p.bankAccountNumber) channels.push({ name: p.bankName || "Bank transfer", accountName: p.bankAccountName, number: p.bankAccountNumber });
  if (!channels.length && !p.acceptCash) return null;
  return {
    kind: "payment",
    channels,
    cash: p.acceptCash,
    instructions: p.instructions,
    minimum: ctx.knowledge.reservationFee,
  };
}

function contactBlock(ctx: AssistantContext): AssistantBlock | null {
  const k = ctx.knowledge;
  if (!k.phone && !k.email && !k.facebookUrl && !k.facebookLabel) return null;
  return {
    kind: "contact",
    owner: k.owner,
    phone: k.phone,
    email: k.email,
    facebookLabel: k.facebookLabel,
    facebookUrl: k.facebookUrl,
    hours: k.officeHours,
  };
}

function locationBlock(ctx: AssistantContext): AssistantBlock | null {
  const k = ctx.knowledge;
  if (!k.pinned) return null;
  return {
    kind: "location",
    lat: k.lat,
    lng: k.lng,
    zoom: Math.max(15, Math.min(k.zoom || 17, 18)),
    label: k.businessName,
    address: k.address,
    landmarks: k.landmarks,
  };
}

function directionButtons(ctx: AssistantContext): AssistantBlock {
  return buttons(
    { type: "directions", label: "🚗 Directions from my location", mode: "car", primary: true },
    { type: "directions", label: "🚶 Walking", mode: "foot" },
    link("Open the full map", "/location"),
    ctx.knowledge.pinned && {
      type: "href",
      label: "Google Maps",
      href: `https://www.google.com/maps/search/?api=1&query=${ctx.knowledge.lat},${ctx.knowledge.lng}`,
    },
  );
}

function findRoom(rooms: Room[], number: string | null): Room | null {
  if (!number) return null;
  const wanted = number.toUpperCase().replace(/^0+/, "");
  return rooms.find((r) => r.room_number.toUpperCase().replace(/^0+/, "") === wanted) ?? null;
}

function latestReservation(list: Reservation[]): Reservation | null {
  const active = list.filter((r) => !r.is_archived);
  const pool = active.length ? active : list;
  return [...pool].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function reservationStatusBlock(res: Reservation, role: AssistantRole): AssistantBlock {
  const room = res.room ? `Room ${res.room.room_number}` : "Room";
  const dp = res.down_payment;
  const lines: string[] = [];
  let tone: "good" | "warn" | "bad" | "info" = "info";
  let status = res.status.replace("_", " ");
  if (res.move_in_date) lines.push(`Move-in: ${formatDateOnly(res.move_in_date)}`);
  if (dp) lines.push(`Down payment sent: ${formatPeso(dp.amount)}${dp.recorded_amount ? ` · received ${formatPeso(dp.recorded_amount)}` : ""}`);
  switch (res.status) {
    case "approved":
      tone = "good";
      status = "Approved";
      lines.push(
        role === "client"
          ? "This reservation became your room - your bills and payments are under Payments."
          : "Your tenant account is ready - check your email for your username and temporary password, then sign in with them.",
      );
      break;
    case "rejected":
      tone = "bad";
      status = "Declined";
      lines.push(res.rejection_reason ? `Reason: ${res.rejection_reason}` : "The owner declined this request.");
      break;
    case "cancelled":
      tone = "bad";
      status = "Cancelled";
      break;
    default:
      if (!dp) {
        tone = "warn";
        status = "Waiting for your down payment";
        lines.push("Upload your payment receipt so the owner can review your request.");
      } else if (dp.status === "rejected") {
        tone = "bad";
        status = "New receipt needed";
        lines.push(dp.proof_rejection_reason ? `The owner said: ${dp.proof_rejection_reason}` : "Your receipt couldn't be verified.");
        lines.push("Open My Reservations and choose **Upload replacement proof**.");
      } else {
        tone = "warn";
        status = "Waiting for review";
        lines.push("The owner will check your receipt. You'll get a notification and an email once it's approved.");
      }
  }
  return { kind: "status", title: `${room}${res.room ? ` · ${res.room.type}` : ""}`, status, lines, tone };
}

// ---------------------------------------------------------------- intents

// ---------------------------------------------------------------- handlers

const TOPICS: { label: string; question: string; words: string; roles?: AssistantRole[] }[] = [
  { label: "Available rooms", question: "Show available rooms", words: "rooms available vacant slots kwarto photos price" },
  { label: "Prices", question: "How much is the rent?", words: "price rent monthly cost magkano how much" },
  { label: "How to reserve", question: "How do I reserve a room?", words: "reserve reservation book apply steps" },
  { label: "Down payment", question: "How much is the down payment?", words: "down payment deposit reservation fee minimum" },
  { label: "Payment methods", question: "How can I pay?", words: "gcash maya bank cash qr pay payment method account number" },
  { label: "Location & directions", question: "How do I get to the boarding house?", words: "location address map directions route where" },
  { label: "Contact the owner", question: "How do I contact the owner?", words: "contact phone email facebook owner call text" },
  { label: "My reservation", question: "What's my reservation status?", words: "reservation status pending approved rejected proof", roles: ["visitor", "client"] },
  { label: "My balance", question: "What's my balance?", words: "balance remaining due unpaid utang bill", roles: ["client"] },
  { label: "Next payment", question: "When is my next payment?", words: "next payment due date when schedule", roles: ["client"] },
  { label: "Pay online", question: "How do I pay online?", words: "pay online gcash receipt upload rent", roles: ["client"] },
  { label: "Messages & calls", question: "Where are my messages?", words: "chat messages group video call", roles: ["client", "admin"] },
  { label: "What needs attention", question: "What needs my attention?", words: "pending attention review today dashboard", roles: ["admin"] },
  { label: "Approve a reservation", question: "How do I approve a reservation?", words: "approve review reservation proof account", roles: ["admin"] },
  { label: "Record a payment", question: "How do I record a payment?", words: "record payment cash add", roles: ["admin"] },
  { label: "Edit a payment", question: "How do I edit a payment?", words: "edit change correct wrong amount payment", roles: ["admin"] },
  { label: "Login details", question: "How do I resend a tenant's login details?", words: "password login username email resend forgot", roles: ["admin"] },
];

function topicChips(role: AssistantRole, message?: string): string[] {
  const pool = TOPICS.filter((t) => !t.roles || t.roles.includes(role));
  if (!message) return pool.slice(0, 6).map((t) => t.question);
  return pool
    .map((t) => ({ t, score: overlapScore(message, `${t.label} ${t.words}`) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ t }) => t.question);
}

async function handle(intent: Intent, feature: Feature | undefined, u: Understanding, ctx: AssistantContext, memory: AssistantMemory, raw: string): Promise<AssistantReply> {
  const { role, knowledge: k } = ctx;
  const name = ctx.firstName ? `, ${ctx.firstName}` : "";
  const fee = k.reservationFee;

  switch (intent) {
    case "greet":
      return reply(
        [
          text(
            `Hi${name}! 👋 I'm the **E-Bayad Assistant**. I know this whole system - rooms and prices, reservations, payments, the map and directions${
              role === "client" ? ", plus your own balance and payments" : role === "admin" ? ", plus where to do every admin task" : ""
            }. Ask me anything, in English, Tagalog or Bisaya.`,
          ),
        ],
        suggestionsFor(role),
      );

    case "thanks":
      return reply([text("You're welcome! 😊 Anything else I can help with?")], suggestionsFor(role));

    case "bye":
      return reply([text("Ingat! I'm here whenever you need me. 👋")], suggestionsFor(role));

    case "decline":
      return reply([text("No problem. What else would you like to know?")], suggestionsFor(role), { offer: null });

    case "help": {
      const pool = TOPICS.filter((t) => !t.roles || t.roles.includes(role));
      return reply(
        [
          text("Here's what I can do for you - tap a topic or just ask in your own words:"),
          buttons(...pool.slice(0, 9).map((t) => ask(t.label, t.question))),
        ],
        suggestionsFor(role),
      );
    }

    case "navigate": {
      const target = navTarget(feature ?? "dashboard", role);
      const blocks: AssistantBlock[] = [text(target.how)];
      // Add live data where it helps.
      if (feature === "reservations" && (role === "visitor" || role === "client")) {
        try {
          const latest = latestReservation(await listMyReservations());
          if (latest) {
            blocks.push(text("Here's your latest one:"));
            blocks.push(reservationStatusBlock(latest, role));
          }
        } catch {
          /* the link is still useful */
        }
      }
      if (feature === "reservations" && role === "admin") {
        try {
          const d = await getAdminDashboard();
          blocks.push({
            kind: "stats",
            items: [
              { label: "Pending reservations", value: String(d.pending_reservations), tone: d.pending_reservations ? "warn" : "good" },
              { label: "Receipts to review", value: String(d.awaiting_proof_review), tone: d.awaiting_proof_review ? "warn" : "good" },
            ],
          });
        } catch {
          /* ignore */
        }
      }
      blocks.push(buttons(link(target.button, target.to, true)));
      return reply(blocks, suggestionsFor(role), { lastIntent: "navigate" });
    }

    case "location": {
      const loc = locationBlock(ctx);
      if (!loc) {
        return reply(
          [
            text(k.address ? `📍 We're at **${k.address}**.` : "The owner hasn't added the address yet."),
            text("The map pin isn't set yet, so I can't draw directions. You can ask the owner for the exact spot:"),
            ...(contactBlock(ctx) ? [contactBlock(ctx) as AssistantBlock] : []),
            buttons(k.mapsUrl ? { type: "href", label: "Open map link", href: k.mapsUrl, primary: true } : null, link("Contact page", "/contact")),
          ],
          ["How do I contact the owner?", "Show available rooms"],
        );
      }
      return reply(
        [
          text(`📍 **${k.businessName}** is at **${k.address || "the pinned spot on the map"}**.${k.landmarks ? ` Landmarks: ${k.landmarks}.` : ""}`),
          loc,
          text("Want directions? I can draw the route from where you are."),
          directionButtons(ctx),
        ],
        ["Directions from my location", "How far is it on foot?", "How do I contact the owner?"],
        { offer: "directions" },
      );
    }

    case "directions": {
      if (!k.pinned) return handle("location", undefined, u, ctx, memory, raw);
      const mode = u.travelMode ?? memory.travelMode;
      if (u.origin) return routeFromPlace(u.origin, mode, ctx);
      if (u.travelMode && memory.lastOrigin) {
        return directionsReply(memory.lastOrigin, memory.lastOrigin.label, mode, ctx);
      }
      return reply(
        [
          text(`Sure! Here's the boarding house on the map. Tap a button to use your current location, or **type where you're coming from** (for example "from Cantilan public market").`),
          locationBlock(ctx) as AssistantBlock,
          directionButtons(ctx),
        ],
        ["From Cantilan public market", "From the town hall", "Walking directions"],
        { awaitingOrigin: true, travelMode: mode, offer: null },
      );
    }

    case "contact": {
      const card = contactBlock(ctx);
      return reply(
        [
          text(card ? "Here's how to reach the owner:" : "The contact details haven't been added yet. Please check the Contact page."),
          ...(card ? [card] : []),
          buttons(
            (role === "client" || role === "admin") && link("Message in the app", `${role === "admin" ? "/admin" : "/client"}/messages`, true),
            link("Contact page", "/contact"),
          ),
        ],
        ["Where are you located?", "Show available rooms", "What are your office hours?"],
      );
    }

    case "owner": {
      const card = contactBlock(ctx);
      return reply(
        [
          text(k.owner ? `**${k.owner}** runs ${k.businessName}.` : `${k.businessName} is managed by the owner.`),
          ...(card ? [card] : []),
        ],
        ["How do I contact the owner?", "Where are you located?"],
      );
    }

    case "hours":
      return reply(
        [
          text(k.officeHours ? `🕘 Office hours: **${k.officeHours}**.` : "Office hours haven't been posted. Message or call the owner to arrange a visit."),
          ...(contactBlock(ctx) ? [contactBlock(ctx) as AssistantBlock] : []),
        ],
        ["Where are you located?", "Show available rooms"],
      );

    case "rules":
      return reply(
        [
          text("House rules (visitors, curfew, pets and so on) aren't posted in the system. The owner can tell you directly:"),
          ...(contactBlock(ctx) ? [contactBlock(ctx) as AssistantBlock] : []),
        ],
        ["Show available rooms", "How do I reserve a room?"],
      );

    case "about":
      return reply(
        [
          text(
            `**E-Bayad** is ${k.businessName}'s online system. Visitors browse rooms and reserve with a down payment; the owner approves it and a tenant account is created automatically. Tenants then see their room, bills and balance, pay online, get notifications and chat with the owner.`,
          ),
        ],
        suggestionsFor(role),
      );

    case "rooms":
    case "photos": {
      let rooms: Room[];
      try {
        rooms = await getRooms();
      } catch {
        return reply([text("I couldn't load the rooms just now. Please try again, or open the Rooms page."), buttons(link("Open Rooms", "/rooms", true))], ["Show available rooms"]);
      }
      if (!rooms.length) return reply([text("No rooms are listed yet. Please check back soon or contact the owner.")], ["How do I contact the owner?"]);
      const open = rooms.filter(hasSlots);
      const shown = (open.length ? open : rooms).slice(0, 8);
      return reply(
        [
          text(
            open.length
              ? `🛏️ **${open.length} room${open.length === 1 ? " has" : "s have"} open slots** right now. Swipe to see them all:`
              : "All rooms are full at the moment, but here's what we have - ask the owner about upcoming openings:",
          ),
          { kind: "rooms", rooms: shown },
          buttons(link(role === "admin" ? "Manage rooms" : "See all rooms", role === "admin" ? "/admin/rooms" : "/rooms", true), role !== "admin" && ask("How do I reserve?", "How do I reserve a room?")),
        ],
        [`Tell me about Room ${shown[0].room_number}`, "How much is the down payment?", "How do I reserve a room?"],
        { lastIntent: "rooms" },
      );
    }

    case "room": {
      let rooms: Room[] = [];
      try {
        rooms = await getRooms();
      } catch {
        /* handled below */
      }
      const wanted = u.roomNumber ?? memory.lastRoomNumber;
      const room = findRoom(rooms, wanted);
      if (!room) {
        return reply(
          [
            text(wanted ? `I couldn't find **Room ${wanted}**. Here are the rooms we have:` : "Which room? Here they are:"),
            ...(rooms.length ? [{ kind: "rooms", rooms: rooms.slice(0, 8) } as AssistantBlock] : []),
          ],
          ["Show available rooms"],
        );
      }
      const slots = room.occupancy.remaining_slots;
      return reply(
        [
          text(
            `**Room ${room.room_number}** is a ${room.type.toLowerCase()} room at **${formatPeso(room.price)} a month**. ${
              slots > 0 ? `It has **${slots} of ${room.capacity} slots** open.` : "It's full right now."
            }`,
          ),
          { kind: "room", room },
          buttons(
            link(role === "admin" ? "Manage in Rooms" : slots > 0 ? "View & reserve" : "View room", role === "admin" ? "/admin/rooms" : `/rooms/${room.id}`, true),
            role !== "admin" && ask("Down payment?", "How much is the down payment?"),
          ),
        ],
        ["How do I reserve a room?", "Directions to the boarding house", "Show available rooms"],
        { lastRoomNumber: room.room_number, lastIntent: "room" },
      );
    }

    case "prices": {
      let rooms: Room[] = [];
      try {
        rooms = await getRooms();
      } catch {
        /* below */
      }
      if (!rooms.length) return reply([text("Prices appear once rooms are listed. Please contact the owner for current rates.")], ["How do I contact the owner?"]);
      const sorted = [...rooms].sort((a, b) => Number(a.price) - Number(b.price));
      const low = Number(sorted[0].price);
      const high = Number(sorted[sorted.length - 1].price);
      return reply(
        [
          text(
            `${low === high ? `Rooms are **${formatPeso(low)} a month**.` : `Monthly rent is **${formatPeso(low)} to ${formatPeso(high)}**.`}${
              fee ? ` To reserve, you send a down payment of at least **${formatPeso(fee)}** (you can pay more, up to one month's rent).` : ""
            } Cheapest first:`,
          ),
          { kind: "rooms", rooms: sorted.slice(0, 8) },
        ],
        ["How do I reserve a room?", "How can I pay?", "What's included in the rooms?"],
      );
    }

    case "amenities": {
      let rooms: Room[] = [];
      try {
        rooms = await getRooms();
      } catch {
        /* below */
      }
      const withAmenities = rooms.filter((r) => r.amenities?.length);
      if (!withAmenities.length) {
        return reply([text("The owner hasn't listed amenities yet. Each room page shows photos and the description - or ask the owner directly."), buttons(link("Browse rooms", "/rooms", true))], ["How do I contact the owner?"]);
      }
      return reply(
        [
          text("Here's what each room includes:"),
          steps(withAmenities.slice(0, 8).map((r) => `**Room ${r.room_number}**: ${(r.amenities ?? []).join(", ")}`)),
          { kind: "rooms", rooms: withAmenities.slice(0, 8) },
        ],
        ["Show available rooms", "How much is the rent?"],
      );
    }

    case "reserveHow": {
      if (role === "admin") {
        return handle("adminApprove", undefined, u, ctx, memory, raw);
      }
      const list = [
        "Open **Rooms** and pick a room with free slots.",
        role === "guest" ? "Sign in with **Continue with Google** (it takes a few seconds)." : "Tap **Reserve this room** and choose your move-in date.",
        `Send the down payment${fee ? ` (at least **${formatPeso(fee)}**)` : ""} by GCash, Maya, bank or cash, and enter **the amount you sent**.`,
        "Upload a photo or screenshot of your receipt and submit.",
        "The owner reviews it. Once approved you get an email with your **tenant username and password**.",
      ];
      if (role === "guest") list.splice(2, 0, "Tap **Reserve this room** and choose your move-in date.");
      return reply(
        [
          role === "client" ? text("You already have a room. If you'd like to move, message the admin first. For a new reservation the steps are:") : text("Reserving takes about 5 minutes:"),
          steps(list),
          buttons(link("Browse rooms", "/rooms", true), ask("Payment methods", "How can I pay?"), role === "guest" && link("Sign in", "/login")),
        ],
        ["How much is the down payment?", "Show available rooms", "What's my reservation status?"],
      );
    }

    case "downPayment": {
      const pay = paymentBlock(ctx);
      return reply(
        [
          text(
            fee
              ? `💰 The minimum down payment to reserve is **${formatPeso(fee)}**. You can pay more - up to one month's rent - and it counts toward your first month. Enter the exact amount you sent when you upload your receipt.`
              : "💰 You send a down payment when you reserve. The owner sets the minimum - enter the exact amount you sent when you upload your receipt.",
          ),
          ...(pay ? [text("Send it to:"), pay] : []),
          buttons(link("Browse rooms", "/rooms", true), ask("How to reserve", "How do I reserve a room?")),
        ],
        ["How do I reserve a room?", "Show available rooms"],
      );
    }

    case "paymentMethods": {
      const pay = paymentBlock(ctx);
      if (!pay) {
        return reply([text("The payment accounts haven't been posted yet. Please ask the owner how to pay.")], ["How do I contact the owner?"]);
      }
      return reply(
        [
          text(role === "client" ? "You can pay your rent through any of these. Then upload the receipt in **Payments → Pay online** so it's recorded:" : "You can pay through any of these:"),
          pay,
          buttons(role === "client" && link("Pay rent online", "/client/payments", true), role === "admin" && link("Edit payment methods", "/admin/settings/payments", true)),
        ],
        role === "client" ? ["How do I pay online?", "What's my balance?"] : ["How much is the down payment?", "How do I reserve a room?"],
      );
    }

    case "payHow": {
      if (role === "admin") return handle("adminRecord", undefined, u, ctx, memory, raw);
      if (role !== "client") return handle("downPayment", undefined, u, ctx, memory, raw);
      const blocks: AssistantBlock[] = [
        text("Paying rent online:"),
        steps([
          "Send the money by GCash, Maya or bank transfer (details below).",
          "Open **Payments → To pay** and tap **Pay online** on the bill.",
          "Enter the amount, the reference number and upload your receipt.",
          "The owner verifies it - your balance updates and you get a notification.",
        ]),
      ];
      const pay = paymentBlock(ctx);
      if (pay) blocks.push(pay);
      blocks.push(text("Paying cash? Hand it to the owner and they'll record it for you."));
      blocks.push(buttons(link("Pay rent online", "/client/payments", true), ask("My balance", "What's my balance?")));
      return reply(blocks, ["What's my balance?", "When is my next payment?", "Show my payment history"]);
    }

    case "balance": {
      if (role === "client") {
        try {
          const d = await getDashboardSummary();
          const items: StatItem[] = [
            { label: "Total room payment", value: formatPeso(d.total_due) },
            { label: "Total paid", value: formatPeso(d.total_paid), tone: "good" },
            { label: "Remaining balance", value: formatPeso(d.remaining_balance), tone: d.remaining_balance > 0 ? (d.has_overdue ? "bad" : "brand") : "good" },
            {
              label: "Status",
              value: { paid: "Fully Paid", partially_paid: "Partially Paid", unpaid: "Unpaid", none: "No bills yet" }[d.payment_status],
              tone: d.payment_status === "paid" ? "good" : d.payment_status === "partially_paid" ? "brand" : "warn",
            },
          ];
          return reply(
            [
              text(
                d.remaining_balance > 0
                  ? `You have **${formatPeso(d.remaining_balance)}** left to pay${d.has_overdue ? " - ⚠️ part of it is **overdue**" : ""}.`
                  : "🎉 You're all paid up. Nothing is due right now.",
              ),
              { kind: "stats", items },
              text(d.next_payment_date ? `Next payment date: **${formatDateOnly(d.next_payment_date)}**.` : "Your next payment date isn't scheduled yet."),
              buttons(d.remaining_balance > 0 && link("Pay online", "/client/payments", true), link("Payment history", "/client/payments?tab=history")),
            ],
            ["How do I pay online?", "When is my next payment?", "Show my payment history"],
          );
        } catch {
          return reply([text("I couldn't load your balance right now. You can see it on your dashboard."), buttons(link("Open dashboard", "/client", true))], ["How do I pay online?"]);
        }
      }
      if (role === "admin") {
        try {
          const d = await getAdminDashboard();
          return reply(
            [
              text("Here's where collections stand this month:"),
              {
                kind: "stats",
                items: [
                  { label: "Collected", value: formatPeso(d.collected_this_month), tone: "good" },
                  { label: "Expected", value: formatPeso(d.expected_this_month) },
                  { label: "Outstanding", value: formatPeso(d.outstanding_balance), tone: Number(d.outstanding_balance) > 0 ? "warn" : "good" },
                  { label: "Overdue accounts", value: String(d.overdue_accounts), tone: d.overdue_accounts ? "bad" : "good" },
                ],
              },
              buttons(link("Open Payments", "/admin/payments", true)),
            ],
            ["What needs my attention?", "How do I record a payment?"],
          );
        } catch {
          return reply([buttons(link("Open Payments", "/admin/payments", true))], ["What needs my attention?"]);
        }
      }
      return reply(
        [
          text("Balances start once your reservation is approved and you become a tenant. Before that, you only send the reservation down payment."),
          buttons(link("Browse rooms", "/rooms", true), role === "visitor" && ask("My reservation", "What's my reservation status?")),
        ],
        ["How much is the down payment?", "How do I reserve a room?"],
      );
    }

    case "nextPayment": {
      if (role === "client") {
        try {
          const d = await getDashboardSummary();
          return reply(
            [
              d.next_payment_date
                ? text(`📅 Your next payment date is **${formatDateOnly(d.next_payment_date)}**.${d.remaining_balance > 0 ? ` You currently have ${formatPeso(d.remaining_balance)} left to pay.` : ""}`)
                : text(`📅 Your next payment date **isn't scheduled yet** - the owner will set it and you'll get a notification.${d.next_payment_due_date ? ` Your current bill is due **${formatDateOnly(d.next_payment_due_date)}**.` : ""}`),
              buttons(link("Open Payments", "/client/payments", true)),
            ],
            ["What's my balance?", "How do I pay online?"],
          );
        } catch {
          return reply([buttons(link("Open dashboard", "/client", true))], ["What's my balance?"]);
        }
      }
      return handle("balance", undefined, u, ctx, memory, raw);
    }

    case "history": {
      if (role === "client") {
        try {
          const d = await getDashboardSummary();
          const lines = d.recent_payments.map(
            (p) =>
              `**${formatPeso(p.amount)}** on ${formatDateOnly(p.payment_date)}${p.method ? ` · ${p.method}` : ""}${p.was_edited ? " · corrected by admin" : ""}${p.is_reversed ? " (reversed)" : ""}`,
          );
          return reply(
            [
              text(lines.length ? "Your latest payments:" : "No payments are recorded yet."),
              ...(lines.length ? [steps(lines)] : []),
              buttons(link("Full payment history", "/client/payments?tab=history", true)),
            ],
            ["What's my balance?", "When is my next payment?"],
          );
        } catch {
          /* fall through to navigation */
        }
      }
      return handle("navigate", "history", u, ctx, memory, raw);
    }

    case "reservationStatus": {
      if (role === "guest") return reply([text(navTarget("reservations", role).how), buttons(link("Sign in", "/login", true))], ["How do I reserve a room?"]);
      if (role === "admin") return handle("adminAttention", undefined, u, ctx, memory, raw);
      try {
        const latest = latestReservation(await listMyReservations());
        if (!latest) {
          return reply(
            [text("You don't have any reservations yet. Want to pick a room?"), buttons(link("Browse rooms", "/rooms", true), ask("How to reserve", "How do I reserve a room?"))],
            ["Show available rooms", "How do I reserve a room?"],
          );
        }
        return reply(
          [
            text("Here's your latest reservation:"),
            reservationStatusBlock(latest, role),
            buttons(link(role === "client" ? "Open Reservations" : "Open My Reservations", role === "client" ? "/client/reservation-status" : "/my-reservations", true)),
          ],
          latest.status === "pending" ? ["How do I cancel my reservation?", "How do I upload a new receipt?"] : suggestionsFor(role),
        );
      } catch {
        return reply([text(navTarget("reservations", role).how), buttons(link("Open My Reservations", "/my-reservations", true))], suggestionsFor(role));
      }
    }

    case "cancelReservation":
      return reply(
        [
          text("You can cancel while the request is still **pending**:"),
          steps([
            role === "client" ? "Open **Reservations** in the left menu." : "Tap your profile picture → **My Reservations**.",
            "Find the request and choose **Cancel reservation**.",
            "Confirm. If the owner already received your down payment, message them about it.",
          ]),
          buttons(link("Open My Reservations", role === "client" ? "/client/reservation-status" : "/my-reservations", true)),
        ],
        ["What's my reservation status?", "How do I contact the owner?"],
      );

    case "proofHelp":
      return reply(
        [
          text("If the owner couldn't verify your receipt, you can send a new one:"),
          steps([
            "Open **My Reservations** (profile picture → My Reservations).",
            "On the request, choose **Upload replacement proof**.",
            "Check the amount you sent, add the reference number, pick a clear photo of the receipt and submit.",
          ]),
          buttons(link("Open My Reservations", "/my-reservations", true)),
        ],
        ["What's my reservation status?", "How can I pay?"],
      );

    case "loginHelp":
      return reply(
        [
          text(
            role === "guest"
              ? "Two ways to sign in:\n• **Visitors** (to reserve a room): tap **Continue with Google**.\n• **Tenants & admins**: use the **username and password** - tenants get theirs by email when their reservation is approved."
              : `You're signed in as a **${role === "admin" ? "administrator" : role === "client" ? "tenant" : "visitor"}**. ${role === "client" ? "You sign in with your username and password." : role === "visitor" ? "You sign in with Google." : ""}`,
          ),
          buttons(role === "guest" && link("Sign in", "/login", true), role === "client" && ask("Forgot password?", "I forgot my password")),
        ],
        role === "guest" ? ["How do I reserve a room?", "Show available rooms"] : suggestionsFor(role),
      );

    case "forgotPassword":
      return reply(
        role === "admin"
          ? [text("Another admin can set a new password for you. If you're the only admin, the system owner can reset it on the server with the admin setup script.")]
          : [
              text("No worries - ask the owner to **send you new login details**. You'll get a new temporary password by email and set your own after signing in."),
              ...(contactBlock(ctx) ? [contactBlock(ctx) as AssistantBlock] : []),
            ],
        suggestionsFor(role),
      );

    case "changePassword":
      return handle("navigate", "password", u, ctx, memory, raw);

    case "notifications":
      return handle("navigate", "notifications", u, ctx, memory, raw);
    case "messages":
      return handle("navigate", "messages", u, ctx, memory, raw);
    case "settings":
      return handle("navigate", u.concepts.has("profile") ? "profile" : "settings", u, ctx, memory, raw);

    case "myRoom": {
      if (role !== "client") return handle("rooms", undefined, u, ctx, memory, raw);
      try {
        const d = await getDashboardSummary();
        if (d.assigned_room) {
          return reply(
            [
              text(`You're in **Room ${d.assigned_room.room_number}** (${d.assigned_room.type})${d.monthly_rent != null ? ` at **${formatPeso(d.monthly_rent)} a month**` : ""}.`),
              { kind: "room", room: d.assigned_room },
              buttons(link("Open My Room", "/client/room", true)),
            ],
            ["What's my balance?", "Who are my roommates?"],
          );
        }
      } catch {
        /* below */
      }
      return handle("navigate", "myRoom", u, ctx, memory, raw);
    }

    // ------------------------------------------------------------ admin
    case "adminAttention": {
      if (role !== "admin") return handle("help", undefined, u, ctx, memory, raw);
      try {
        const d = await getAdminDashboard();
        const todo = d.pending_reservations + d.awaiting_proof_review + d.rent_payments_to_verify;
        return reply(
          [
            text(todo ? `You have **${todo} thing${todo === 1 ? "" : "s"}** waiting:` : "✅ Nothing is waiting for you right now. Here's the overview:"),
            {
              kind: "stats",
              items: [
                { label: "Pending reservations", value: String(d.pending_reservations), tone: d.pending_reservations ? "warn" : "good" },
                { label: "Receipts to review", value: String(d.awaiting_proof_review), tone: d.awaiting_proof_review ? "warn" : "good" },
                { label: "Online payments to verify", value: String(d.rent_payments_to_verify), tone: d.rent_payments_to_verify ? "warn" : "good" },
                { label: "Overdue accounts", value: String(d.overdue_accounts), tone: d.overdue_accounts ? "bad" : "good" },
                { label: "Outstanding", value: formatPeso(d.outstanding_balance) },
                { label: "Occupancy", value: `${Math.round(d.occupancy_rate)}%` },
              ],
            },
            buttons(
              (d.pending_reservations > 0 || d.awaiting_proof_review > 0) && link("Review reservations", "/admin/reservations?status=pending", true),
              d.rent_payments_to_verify > 0 && link("Verify online payments", "/admin/payments?tab=verify", true),
              link("Open dashboard", "/admin"),
            ),
          ],
          ["How do I approve a reservation?", "How do I edit a payment?", "Show available rooms"],
        );
      } catch {
        return reply([buttons(link("Open dashboard", "/admin", true))], ["How do I approve a reservation?"]);
      }
    }

    case "adminApprove":
      return reply(
        [
          text("Approving a reservation also creates the tenant's account:"),
          steps([
            "Open **Reservations** and tap the green **Review** button.",
            "Check the receipt (tap **Zoom** to enlarge it).",
            "Enter the **amount you actually received** - it doesn't have to be the minimum.",
            "Tap **Approve payment**. The account is created, the first bill and payment are recorded, and the login details are emailed.",
            "Wrong receipt? Choose **Ask for a new proof**. Not accepting the request? **Decline**.",
          ]),
          buttons(link("Review pending reservations", "/admin/reservations?status=pending", true)),
        ],
        ["What needs my attention?", "How do I edit a payment?"],
      );

    case "adminVerifyOnline":
      return reply(
        [
          text("Tenants who pay online send a receipt for you to check:"),
          steps([
            "Open **Payments → Online payments**.",
            "Open a receipt, compare it with your GCash/bank records.",
            "Tap **Verify** (you can adjust the amount received) or **Reject** with a reason.",
          ]),
          buttons(link("Open Online payments", "/admin/payments?tab=verify", true)),
        ],
        ["What needs my attention?", "How do I record a payment?"],
      );

    case "adminRecord":
      return reply(
        [
          text("To record a payment (cash or anything you received directly):"),
          steps([
            "Open **Payments** and find the tenant.",
            "Tap **Record payment**, enter the amount, date, method and reference.",
            "Or open **Clients → More → Payments & balance** to see all of their bills first.",
            "Use **Mark as fully paid** to settle a bill in one tap.",
          ]),
          buttons(link("Open Payments", "/admin/payments", true)),
        ],
        ["How do I edit a payment?", "How do I reverse a payment?"],
      );

    case "adminEdit":
      return reply(
        [
          text("To correct a payment (for example the down payment was ₱500, not ₱400):"),
          steps([
            "Open **Clients**, then **More → Payments & balance** on the tenant.",
            "Tap **Edit** on the payment.",
            "Change the amount, date, method or reference - the dialog shows the new balance before you save.",
            "Type why you changed it. The old values stay in the payment's history, and the tenant is notified.",
          ]),
          buttons(link("Open Clients", "/admin/clients", true)),
        ],
        ["How do I reverse a payment?", "How do I record a payment?"],
      );

    case "adminReverse":
      return reply(
        [
          text("Reversing cancels a payment but keeps the record (use it for duplicates or payments that didn't go through):"),
          steps([
            "Open **Clients → More → Payments & balance**.",
            "Tap **Reverse** on the payment and type the reason.",
            "The balance and status recalculate; the payment stays listed as reversed.",
          ]),
          buttons(link("Open Clients", "/admin/clients", true)),
        ],
        ["How do I edit a payment?", "What needs my attention?"],
      );

    case "adminBills":
      return reply(
        [
          text("Monthly bills are created automatically on each tenant's billing day. To create them yourself:"),
          steps(["Open **Payments → Rent accounts**.", "Pick the month and tap **Create bills**.", "Tenants who already have that month's bill are skipped; everyone else is notified."]),
          buttons(link("Open Payments", "/admin/payments", true)),
        ],
        ["How do I record a payment?", "How do I set the next payment date?"],
      );

    case "adminNextDate":
      return reply(
        [
          text("The next payment date shows on the tenant's dashboard:"),
          steps(["Open **Clients**.", "Tap **More → Payments & balance** on the tenant.", "Pick the date under **Next payment date** and tap **Save date** (or **Clear**)."]),
          buttons(link("Open Clients", "/admin/clients", true)),
        ],
        ["How do I edit a payment?", "What needs my attention?"],
      );

    case "adminRooms":
      return reply(
        [
          text("Rooms are managed in **Rooms**:"),
          steps([
            "**Add Room** for a new listing - number, type, price, capacity, amenities and photos.",
            "**Occupants** shows who lives there (and **Move out**).",
            "**More → Edit room** changes details or photos; **Archive** hides it from the website; **Delete** removes it permanently.",
          ]),
          buttons(link("Open Rooms", "/admin/rooms", true)),
        ],
        ["Show available rooms", "What needs my attention?"],
      );

    case "adminClients":
      return reply(
        [
          text("Tenant accounts are created automatically when you approve a reservation payment. In **Clients** you can also:"),
          steps([
            "**Add walk-in client** for someone who didn't reserve online.",
            "**More → Edit details**, **Payments & balance**, **Send new login details**, **Set a password**.",
            "**Deactivate** blocks sign-in but keeps records; **Delete** is only for accounts with no history.",
          ]),
          buttons(link("Open Clients", "/admin/clients", true)),
        ],
        ["How do I resend a tenant's login details?", "How do I edit a payment?"],
      );

    case "adminLoginDetails":
      return reply(
        [
          text("If a tenant lost their password or the email didn't arrive:"),
          steps([
            "Open **Clients** and find the tenant (search works).",
            "Tap **More → Send new login details**. A new temporary password is emailed - the old one stops working.",
            "If email isn't set up, the password is shown to you once so you can hand it over.",
          ]),
          buttons(link("Open Clients", "/admin/clients", true), link("Email settings", "/admin/settings/email")),
        ],
        ["How do I set up email?", "What needs my attention?"],
      );

    case "adminPaymentSettings":
      return handle("navigate", "paymentSettings", u, ctx, memory, raw);
    case "adminMapPin":
      return handle("navigate", "locationSettings", u, ctx, memory, raw);
    case "adminEmail":
      return handle("navigate", "emailSettings", u, ctx, memory, raw);
    case "adminReports":
      return handle("navigate", "reports", u, ctx, memory, raw);
    case "adminContactSettings":
      return handle("navigate", "contactSettings", u, ctx, memory, raw);

    case "fallback":
    default:
      return reply(
        [
          text(`I'm not sure I understood "${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}". Did you mean one of these?`),
          buttons(...topicChips(role, raw).map((q) => ask(q))),
        ],
        suggestionsFor(role),
      );
  }
}

// ------------------------------------------------------------- directions

async function pickPlace(query: string, ctx: AssistantContext): Promise<{ lat: number; lng: number; name: string } | null> {
  const dest = { lat: ctx.knowledge.lat, lng: ctx.knowledge.lng };
  const distance = (p: { lat: number; lng: number }) => Math.hypot(p.lat - dest.lat, (p.lng - dest.lng) * Math.cos((dest.lat * Math.PI) / 180));
  // Prefer places near the boarding house (the same name exists in many towns).
  const town = ctx.knowledge.address.split(",").slice(-1)[0]?.trim();
  const attempts = town && !query.toLowerCase().includes(town.toLowerCase()) ? [`${query}, ${town}`, query] : [query];
  for (const attempt of attempts) {
    try {
      const results = await searchPlaces(attempt);
      if (results.length) return [...results].sort((a, b) => distance(a) - distance(b))[0];
    } catch {
      return null;
    }
  }
  return null;
}

async function routeFromPlace(place: string, mode: TravelMode, ctx: AssistantContext): Promise<AssistantReply> {
  const found = await pickPlace(place, ctx);
  if (!found) {
    return reply(
      [
        text(`I couldn't find **"${place}"** on the map. Try a nearby landmark, barangay or town (for example "Cantilan town hall"), or use your current location:`),
        directionButtons(ctx),
      ],
      ["Directions from my location"],
      { awaitingOrigin: true, travelMode: mode },
    );
  }
  const shortName = found.name.split(",").slice(0, 2).join(",");
  return directionsReply({ lat: found.lat, lng: found.lng }, shortName, mode, ctx);
}

/** Route from a point to the boarding house (used after "Use my location" too). */
export async function directionsReply(from: LatLng, fromLabel: string, mode: TravelMode, ctx: AssistantContext): Promise<AssistantReply> {
  const k = ctx.knowledge;
  const to = { lat: k.lat, lng: k.lng };
  try {
    const route = await getRoute(from, to, mode);
    return reply(
      [
        text(`Here's the way from **${fromLabel}** - about **${formatDistance(route.distance)}**, roughly **${formatDuration(route.duration)}** ${MODE_WORD[mode]}.`),
        { kind: "route", mode, from, fromLabel, to, distance: route.distance, duration: route.duration, path: route.path, steps: route.steps },
      ],
      mode === "foot" ? ["Driving directions instead", "How do I contact the owner?"] : ["Walking directions instead", "How do I contact the owner?"],
      { awaitingOrigin: false, travelMode: mode, lastOrigin: { lat: from.lat, lng: from.lng, label: fromLabel } },
    );
  } catch {
    const google = new URL("https://www.google.com/maps/dir/");
    google.searchParams.set("api", "1");
    google.searchParams.set("origin", `${from.lat},${from.lng}`);
    google.searchParams.set("destination", `${to.lat},${to.lng}`);
    return reply(
      [
        text("I couldn't calculate the route just now (the free routing service may be busy). Google Maps can guide you instead:"),
        locationBlock(ctx) as AssistantBlock,
        buttons({ type: "href", label: "Open in Google Maps", href: google.toString(), primary: true }, link("Open the full map", "/location")),
      ],
      ["Where are you located?"],
      { awaitingOrigin: false },
    );
  }
}

// ------------------------------------------------------------------- entry

export async function answer(message: string, ctx: AssistantContext, memory: AssistantMemory): Promise<AssistantReply> {
  const u = understand(message);

  // Waiting for a starting point: treat a plain place name as the origin.
  if (memory.awaitingOrigin && ctx.knowledge.pinned) {
    const c = u.concepts;
    const switchesTopic =
      [...c].some((x) => !["where", "my", "location", "map", "directions", "yes", "no", "what", "how"].includes(x)) && !u.origin;
    if (u.travelMode && !u.origin && c.has("directions") && memory.lastOrigin) {
      return directionsReply(memory.lastOrigin, memory.lastOrigin.label, u.travelMode, ctx);
    }
    if (u.travelMode && !u.origin && c.has("directions")) {
      return reply(
        [text(`Got it - ${MODE_WORD[u.travelMode]}. Where are you coming from? Type a place, or use your location.`), directionButtons(ctx)],
        ["Directions from my location"],
        { awaitingOrigin: true, travelMode: u.travelMode },
      );
    }
    if (!switchesTopic && !c.has("no") && u.text.length >= 3) {
      const place = u.origin ?? message.replace(/^(from|galing sa|gikan sa|sa)\s+/i, "").trim();
      return routeFromPlace(place, u.travelMode ?? memory.travelMode, ctx);
    }
  }

  const { intent, feature } = decide(u, ctx.role, memory);
  const result = await handle(intent, feature, u, ctx, memory, message.trim());
  return {
    ...result,
    memory: {
      lastIntent: intent,
      offer: null,
      ...(intent !== "directions" && !("awaitingOrigin" in result.memory) ? { awaitingOrigin: false } : {}),
      ...result.memory,
    },
  };
}

/** The first message, before the person types anything. */
export function welcome(ctx: AssistantContext): AssistantReply {
  const intro: Record<AssistantRole, string> = {
    guest: "I can show you rooms with photos and prices, explain how to reserve, and give you directions to the boarding house. Sign in with Google when you're ready to reserve.",
    visitor: "I can show rooms with photos, check your reservation, explain the down payment and payment methods, and give you directions here.",
    client: "I can check your balance and next payment date, show your payments, help you pay online, and answer anything about the boarding house.",
    admin: "I can tell you what needs your attention and walk you through any task - approving reservations, recording or correcting payments, rooms, tenants and settings.",
  };
  return reply(
    [text(`Hi${ctx.firstName ? ` ${ctx.firstName}` : ""}! 👋 I'm the **E-Bayad Assistant**. ${intro[ctx.role]}`)],
    suggestionsFor(ctx.role),
  );
}
