import type { Room } from "../services/roomService";
import { listRooms } from "../services/roomService";

/** Matches backend reservation_down_payment_amount default. */
const DOWN_PAYMENT = 400;

const OWNER = "Jessica Vitanzos";

const CONTACT = {
  email: "jemuelbruzonravelo10@gmail.com",
  phone: "(+63) 9104116360",
  location: "Purok 6A Linintian, Cantilan, Surigao del Sur",
  facebook: "Jessica Vitanzos (Facebook)",
  maps: "https://maps.app.goo.gl/mNLAarBBhTBe4kcP8",
};

export const CHAT_STARTER_SUGGESTIONS = [
  "What rooms are available?",
  "How do I reserve a room?",
  "How much is the down payment?",
  "Where are you located?",
  "How do I contact you?",
];

export interface LocalChatResult {
  reply: string;
  suggestions: string[];
}

function formatPeso(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function matchIntent(message: string): string {
  const text = normalize(message);

  if (/\b(hi|hello|hey|good morning|good afternoon|good evening|kumusta|hola)\b/.test(text)) {
    return "greeting";
  }
  if (/\b(thank|thanks|salamat)\b/.test(text)) return "thanks";
  if (
    /\b(owner|landlady|landlord|propriet\w*|may-?ari|sino.*(owner|may-?ari)|who.*(own|owner|runs?|manage)|jessica)\b/.test(
      text,
    )
  ) {
    return "owner";
  }
  if (/\b(contact|email|phone|call|facebook|fb|message you)\b/.test(text)) return "contact";
  if (/\b(where|location|address|map|cantilan|linintian|directions)\b/.test(text)) {
    return "location";
  }
  if (/\b(down ?payment|reservation fee|how much.*(reserve|reservation)|deposit)\b/.test(text)) {
    return "down_payment";
  }
  if (/\b(how.*(reserve|book)|reserve a room|book a room|reservation process|apply)\b/.test(text)) {
    return "reserve";
  }
  if (/\b(price|pricing|rent|rate|magkano|cost|how much)\b/.test(text)) return "price";
  if (/\b(available|availability|vacant|open slot|rooms? (left|open)|ano.*available)\b/.test(text)) {
    return "availability";
  }
  if (/\b(amenit|wifi|cr|bathroom|desk|include|facility|facilities)\b/.test(text)) {
    return "amenities";
  }
  if (/\b(pay|payment|gcash|bill|balance|rent payment)\b/.test(text)) return "payment";
  if (/\b(login|sign in|account|google|password|client portal)\b/.test(text)) return "login";
  if (/\b(about|what is e-?bayad|who are you|boarding house)\b/.test(text)) return "about";
  if (/\b(room|rooms)\b/.test(text)) return "availability";
  return "fallback";
}

function openRooms(rooms: Room[]): Room[] {
  return rooms.filter(
    (r) =>
      r.occupancy.remaining_slots > 0 &&
      (r.occupancy.display_status === "available" ||
        r.occupancy.display_status === "partially_occupied"),
  );
}

function roomsSummary(rooms: Room[]): string {
  const open = openRooms(rooms);
  if (rooms.length === 0) {
    return "There are no rooms listed yet. Please check back soon or contact us.";
  }
  if (open.length === 0) {
    const lines = ["All listed rooms are currently full or unavailable."];
    for (const r of rooms.slice(0, 6)) {
      lines.push(
        `• Room ${r.room_number} (${r.type}) — ${formatPeso(Number(r.price))}/month — ${r.occupancy.display_status.replaceAll("_", " ")}`,
      );
    }
    lines.push(
      "You can still browse Available Rooms on the website or contact us to ask about openings.",
    );
    return lines.join("\n");
  }

  const lines = [`We currently have ${open.length} room(s) with open slots:`];
  for (const r of open.slice(0, 8)) {
    const amenities = r.amenities?.length ? ` · Amenities: ${r.amenities.slice(0, 5).join(", ")}` : "";
    lines.push(
      `• Room ${r.room_number} — ${r.type} — ${formatPeso(Number(r.price))}/month — ${r.occupancy.remaining_slots} slot(s) left (capacity ${r.capacity})${amenities}`,
    );
  }
  if (open.length > 8) {
    lines.push(`…and ${open.length - 8} more. See Available Rooms for the full list.`);
  }
  lines.push("Open Available Rooms on the website to view photos and reserve.");
  return lines.join("\n");
}

function priceSummary(rooms: Room[]): string {
  if (rooms.length === 0) {
    return "Pricing will appear once rooms are listed. Contact us for current rates.";
  }
  const prices = rooms.map((r) => Number(r.price));
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const rangeText =
    low === high
      ? `Rooms are ${formatPeso(low)} per month.`
      : `Monthly rent ranges from ${formatPeso(low)} to ${formatPeso(high)}.`;
  return (
    `${rangeText} A reservation down payment of ${formatPeso(DOWN_PAYMENT)} is required when you ` +
    "submit a reservation (upload proof of payment). Exact rates are shown on each room card."
  );
}

function replyFor(intent: string, rooms: Room[]): LocalChatResult {
  const down = formatPeso(DOWN_PAYMENT);

  switch (intent) {
    case "greeting":
      return {
        reply:
          "Hi! I'm the E-Bayad Assistant. I can help with rooms, pricing, how to reserve, down payment, location, and contact details. What would you like to know?",
        suggestions: CHAT_STARTER_SUGGESTIONS,
      };
    case "thanks":
      return {
        reply: "You're welcome! If you need anything else about rooms or reservations, just ask.",
        suggestions: CHAT_STARTER_SUGGESTIONS.slice(0, 3),
      };
    case "owner":
      return {
        reply:
          `The owner of this boarding house is ${OWNER}. ` +
          `You can reach her on Facebook (${CONTACT.facebook}) or via the Contact page on this website.`,
        suggestions: [
          "How do I contact you?",
          "Where are you located?",
          "What rooms are available?",
        ],
      };
    case "contact":
      return {
        reply:
          "You can reach us here:\n" +
          `• Owner: ${OWNER}\n` +
          `• Email: ${CONTACT.email}\n` +
          `• Phone: ${CONTACT.phone}\n` +
          `• Facebook: ${CONTACT.facebook}\n` +
          "• Or open the Contact page on this website.",
        suggestions: [
          "Where are you located?",
          "How do I reserve a room?",
          "What rooms are available?",
        ],
      };
    case "location":
      return {
        reply:
          `We're at ${CONTACT.location}.\n` +
          `Map link: ${CONTACT.maps}\n` +
          "You can also find this on the Contact page.",
        suggestions: ["How do I contact you?", "What rooms are available?"],
      };
    case "down_payment":
      return {
        reply:
          `To reserve a room, you'll need a down payment of ${down}. ` +
          "Sign in with Google, choose a room, submit your reservation, and upload proof of payment. " +
          "The admin will verify it, then approve or reject your request.",
        suggestions: [
          "How do I reserve a room?",
          "What rooms are available?",
          "How much is the rent?",
        ],
      };
    case "reserve":
      return {
        reply:
          "Here's how to reserve:\n" +
          "1. Browse Available Rooms and open a listing.\n" +
          "2. Sign in with Google (visitor accounts are created automatically).\n" +
          "3. Submit a reservation with your preferred move-in date.\n" +
          `4. Pay the ${down} down payment and upload your proof.\n` +
          "5. Wait for admin verification and approval.\n" +
          "You can track status under My Reservations after signing in.",
        suggestions: [
          "What rooms are available?",
          "How much is the down payment?",
          "How do I contact you?",
        ],
      };
    case "price":
      return {
        reply: priceSummary(rooms),
        suggestions: [
          "What rooms are available?",
          "How much is the down payment?",
          "How do I reserve a room?",
        ],
      };
    case "availability":
      return {
        reply: roomsSummary(rooms),
        suggestions: [
          "How do I reserve a room?",
          "How much is the rent?",
          "How much is the down payment?",
        ],
      };
    case "amenities": {
      const withAmenities = rooms.filter((r) => r.amenities && r.amenities.length > 0);
      if (withAmenities.length === 0) {
        return {
          reply:
            "Amenity details appear on each room listing when available (for example WiFi, CR, study desk). Open Available Rooms to see what's included.",
          suggestions: ["What rooms are available?", "How do I reserve a room?"],
        };
      }
      const lines = ["Common amenities listed on our rooms:"];
      for (const r of withAmenities.slice(0, 6)) {
        lines.push(`• Room ${r.room_number}: ${(r.amenities ?? []).join(", ")}`);
      }
      lines.push("Check each room page for the full details and photos.");
      return {
        reply: lines.join("\n"),
        suggestions: ["What rooms are available?", "How much is the rent?"],
      };
    }
    case "payment":
      return {
        reply:
          "After your reservation is approved and you become a client, rent is tracked in the " +
          "Client Portal (My Payments / Payment History). Payments are recorded by the admin " +
          `after you settle (cash, GCash, bank, etc.). The reservation down payment is ${down}.`,
        suggestions: [
          "How do I reserve a room?",
          "How do I contact you?",
          "How do I sign in?",
        ],
      };
    case "login":
      return {
        reply:
          "Visitors: use Sign in with Google on the Login page to reserve rooms.\n" +
          "Clients & admins: use username + password (accounts are created by the admin).\n" +
          "If it's your first login as a client, you may be asked to change your password.",
        suggestions: ["How do I reserve a room?", "How do I contact you?"],
      };
    case "about":
      return {
        reply:
          "E-Bayad is an electronic boarding house, rental, and payment system. " +
          "Visitors can browse and reserve rooms online; admins manage rooms, tenants, " +
          "reservations, and payments; approved clients track their room and rent in the portal.",
        suggestions: [
          "What rooms are available?",
          "How do I reserve a room?",
          "Where are you located?",
        ],
      };
    default:
      return {
        reply:
          "I can help with rooms, prices, reservations, down payment, location, and contact info. " +
          "Try one of the suggestions below, or ask in your own words.",
        suggestions: CHAT_STARTER_SUGGESTIONS,
      };
  }
}

/**
 * Local boarding-house assistant — no external AI API and no chat backend.
 * Room answers use the existing public /rooms list when needed.
 */
export async function answerBoardingQuestion(message: string): Promise<LocalChatResult> {
  const intent = matchIntent(message);
  const needsRooms = intent === "availability" || intent === "price" || intent === "amenities";

  let rooms: Room[] = [];
  if (needsRooms) {
    try {
      rooms = await listRooms();
    } catch {
      if (intent === "availability") {
        return {
          reply:
            "I couldn't load the live room list right now. Please open Available Rooms on the website, or try again in a moment.",
          suggestions: ["How do I reserve a room?", "How do I contact you?"],
        };
      }
    }
  }

  return replyFor(intent, rooms);
}
