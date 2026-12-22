/**
 * Understanding layer for the E-Bayad Assistant: turns what people type
 * (English, Tagalog, Bisaya, Taglish, with typos) into "concepts" the
 * engine reasons about. Everything runs in the browser - no external AI.
 */
import type { TravelMode } from "../../services/geoService";

export type Concept =
  | "greet" | "thanks" | "bye" | "help" | "yes" | "no"
  | "where" | "find" | "how" | "howMuch" | "what" | "when" | "my"
  | "room" | "available" | "reserve" | "downpayment" | "pay" | "rent" | "balance" | "history" | "nextDate"
  | "status" | "cancel" | "proof" | "amenities" | "photos"
  | "contact" | "owner" | "hours" | "directions" | "map" | "location"
  | "login" | "password" | "forgot" | "change" | "notif" | "messages" | "profile" | "settings" | "myRoom"
  | "about" | "rules" | "methods" | "qr" | "online"
  | "approve" | "record" | "edit" | "reverse" | "add" | "remove" | "client" | "report" | "bills"
  | "emailSetup" | "attention" | "set" | "dashboard" | "branding";

/**
 * Words and phrases per concept. Multi-word entries match as phrases;
 * single words of 5+ letters also match with a small typo ("reservtion").
 */
const LEXICON: Record<Concept, string[]> = {
  greet: ["hi", "hello", "helo", "hey", "hii", "good morning", "good afternoon", "good evening", "magandang umaga", "magandang hapon", "magandang gabi", "maayong buntag", "maayong hapon", "maayong gabii", "maayong adlaw", "kumusta", "kamusta", "musta", "yo", "greetings"],
  thanks: ["thank", "thanks", "thank you", "thankyou", "ty", "tnx", "thx", "salamat", "daghang salamat", "maraming salamat", "salamat kaayo"],
  bye: ["bye", "goodbye", "good bye", "paalam", "babay", "see you", "ingat", "amping"],
  help: ["help", "tulong", "tabang", "what can you do", "ano kaya mo", "ano pwede", "unsa imong mahimo", "unsa pwede", "features", "options", "menu", "commands", "assist", "guide me", "guide"],
  yes: ["yes", "yeah", "yep", "yup", "oo", "opo", "oum", "sige", "ok", "okay", "okey", "sure", "go ahead", "please do", "tama", "mao", "sige lang"],
  no: ["no", "nope", "hindi", "dili", "ayaw", "wag", "huwag", "not now", "later"],
  where: ["where", "saan", "nasaan", "asa", "diin", "hain", "whereabouts"],
  find: ["find", "see", "view", "open", "go to", "goto", "access", "check", "look for", "locate", "makita", "makikita", "tingnan", "tignan", "hanapin", "hanap", "pangita", "pangitaa", "ablihan", "buksan", "page", "tab", "section", "navigate to", "show me where"],
  how: ["how", "paano", "pano", "papaano", "unsaon", "unsay paagi", "unsa paagi", "giunsa", "paagi", "steps", "step", "process", "proseso", "procedure", "tutorial", "way to", "ways to", "instructions"],
  howMuch: ["how much", "magkano", "pila", "presyo", "price", "prices", "pricing", "cost", "costs", "rate", "rates", "fee", "fees", "amount", "halaga", "tag pila", "cheapest", "cheap", "affordable", "mura", "barato", "expensive", "mahal"],
  what: ["what", "ano", "unsa", "which", "alin", "asa niini"],
  when: ["when", "kailan", "kanus a", "kanusa", "what date", "what day", "anong araw", "petsa"],
  my: ["my", "mine", "ko", "akin", "aking", "akong", "nako"],
  room: ["room", "rooms", "rm", "kwarto", "kuwarto", "kwartos", "silid", "bedspace", "bed space", "unit", "units", "boarding", "boarding house", "space", "bed", "beds", "accommodation", "lodging", "place to stay"],
  available: ["available", "availability", "vacant", "vacancy", "vacancies", "bakante", "open slot", "open slots", "slots", "slot", "libre", "naa pay", "aduna pay", "may bakante", "pwede pa", "left", "remaining", "still open"],
  reserve: ["reserve", "reservation", "reservations", "reserved", "reserving", "book", "booking", "booked", "reserba", "magpareserve", "pareserve", "ireserve", "mag reserve", "apply", "application", "rent a room", "magrent", "mag rent", "mangupahan"],
  downpayment: ["down payment", "downpayment", "down", "dp", "deposit", "reservation fee", "paunang bayad", "advance payment", "advance", "minimum payment", "minimum"],
  pay: ["pay", "paying", "paid", "payment", "payments", "bayad", "magbayad", "pagbayad", "bayaran", "babayaran", "send money", "settle", "remit"],
  rent: ["rent", "rental", "monthly", "per month", "a month", "renta", "upa", "monthly rent"],
  balance: ["balance", "balances", "utang", "bayarin", "remaining balance", "natitira", "nahabilin", "kulang", "owe", "outstanding", "unpaid", "how much do i owe", "magkano utang", "pila akong utang"],
  history: ["history", "receipt", "receipts", "resibo", "transactions", "transaction", "records", "record of", "past payments", "previous payments", "nabayaran", "payment history"],
  nextDate: ["next payment", "next payment date", "due date", "due", "deadline", "schedule", "next due", "when to pay", "kailan magbabayad", "kanus a mobayad", "next bill"],
  status: ["status", "update", "updates", "approved", "pending", "rejected", "accepted", "declined", "ano na", "unsa na", "result", "na approve", "naapprove", "progress"],
  cancel: ["cancel", "kanselahin", "icancel", "i cancel", "ayaw na", "withdraw", "back out", "stop reservation"],
  proof: ["proof", "screenshot", "receipt image", "upload", "reupload", "re upload", "resubmit", "replacement", "gireject", "tinanggihan", "new proof"],
  amenities: ["amenities", "amenity", "wifi", "wi fi", "internet", "cr", "comfort room", "banyo", "bathroom", "toilet", "aircon", "air con", "air conditioned", "electric fan", "kama", "desk", "study table", "kitchen", "kusina", "laundry", "labahan", "water", "tubig", "electricity", "kuryente", "parking", "included", "inclusions", "inclusion", "facilities", "facility", "features of the room"],
  photos: ["photo", "photos", "picture", "pictures", "pics", "pic", "image", "images", "litrato", "hulagway", "itsura", "looks like", "show me", "ipakita", "pakita", "see the room", "view the room"],
  contact: ["contact", "contacts", "call", "tawag", "tawagan", "text", "sms", "number", "numero", "phone", "cellphone", "cp", "mobile", "email", "e mail", "gmail", "facebook", "fb", "messenger", "reach", "kontak", "message you", "get in touch"],
  owner: ["owner", "may ari", "tag iya", "landlady", "landlord", "manager", "caretaker", "who runs", "who owns", "in charge"],
  hours: ["office hours", "open hours", "business hours", "operating hours", "opening hours", "open today", "bukas ba", "closed", "sarado", "what time"],
  directions: ["direction", "directions", "direksyon", "route", "ruta", "how to get", "how do i get", "how to go", "how can i go", "get there", "go there", "get to", "go to you", "daan", "dalan", "papunta", "pumunta", "pag adto", "moadto", "muadto", "adtoan", "navigate", "navigation", "commute", "sakay", "jeep", "tricycle", "habal habal", "travel time", "how far", "gaano kalayo", "pila ka layo", "distance"],
  map: ["map", "maps", "mapa", "google maps", "satellite", "pin", "landmark", "landmarks", "street view"],
  location: ["location", "located", "lugar", "lokasyon", "address", "adres", "purok", "barangay", "brgy", "situated"],
  login: ["login", "log in", "logging in", "sign in", "signin", "signing in", "account", "accounts", "username", "user name", "google", "register", "sign up", "signup", "create account", "makapasok", "makasulod"],
  password: ["password", "passwords", "pass", "passcode", "temporary password", "temp password", "pw"],
  forgot: ["forgot", "forget", "forgotten", "nakalimutan", "nalimtan", "nakalimot", "lost", "cant login", "cannot login", "can t login", "locked out", "reset"],
  change: ["change", "update", "edit", "palitan", "usbon", "ilisan", "new password", "modify", "correct", "fix"],
  notif: ["notification", "notifications", "notif", "notifs", "abiso", "alert", "alerts", "bell"],
  messages: ["message", "messages", "chat", "chats", "chatting", "mensahe", "group chat", "gc", "inbox", "video call", "voice call", "call the admin", "kausap", "makipag usap", "community"],
  profile: ["profile", "profile picture", "avatar", "my name", "pangalan", "my details", "personal info", "personal details"],
  settings: ["settings", "setting", "display", "text size", "font size", "bigger text", "text bigger", "larger text", "text larger", "smaller text", "text smaller", "bigger font", "font", "hard to read", "preferences", "configure", "configuration", "settings page"],
  myRoom: ["my room", "kwarto ko", "akong kwarto", "room ko", "roommate", "roommates", "kasama sa kwarto", "housemates"],
  about: ["about", "what is e bayad", "what is ebayad", "e bayad", "ebayad", "who are you", "sino ka", "kinsa ka", "what is this", "this system", "this website", "this app"],
  rules: ["rules", "rule", "policy", "policies", "curfew", "bawal", "allowed", "pets", "pet", "visitor policy", "guests", "bisita", "noise", "smoking", "house rules", "regulations"],
  methods: ["method", "methods", "gcash", "g cash", "maya", "paymaya", "bank", "bank transfer", "transfer", "cash", "over the counter", "mode of payment", "modes of payment", "where to pay", "account number", "send to"],
  qr: ["qr", "qr code", "qrcode", "scan"],
  online: ["online", "pay online", "through the app", "sa app", "sa website"],
  approve: ["approve", "approving", "accept", "verify", "verifying", "confirm", "review", "reviewing", "aprubahan", "i approve"],
  record: ["record", "recording", "log payment", "enter payment", "add payment", "encode", "input payment", "i record"],
  edit: ["edit", "editing", "correct", "correction", "wrong amount", "mali", "sayop", "adjust"],
  reverse: ["reverse", "reversal", "undo", "void", "refund", "cancel payment", "remove payment"],
  add: ["add", "adding", "create", "creating", "new", "register", "gawa", "gumawa", "himo", "maghimo", "post", "list a"],
  remove: ["delete", "deleting", "remove", "archive", "deactivate", "tanggalin", "papasa", "kuhaa"],
  client: ["client", "clients", "tenant", "tenants", "boarder", "boarders", "occupant", "occupants", "nangungupahan", "residents", "walk in"],
  report: ["report", "reports", "analytics", "income", "earnings", "collection", "collections", "statistics", "stats", "kita", "summary report"],
  bills: ["bill", "bills", "billing", "generate bills", "create bills", "monthly bills", "monthly bill", "invoice", "invoices", "statement"],
  emailSetup: ["smtp", "app password", "login email", "email setup", "email settings", "set up email", "setup email", "send email", "emails not sending"],
  attention: ["pending", "attention", "to do", "todo", "what needs", "anything new", "whats new", "what s new", "ano bago", "unsa bag o", "need my action", "needs review", "to review", "waiting"],
  set: ["set", "setup", "set up", "schedule", "assign", "configure"],
  dashboard: ["dashboard", "home page", "overview", "main page"],
  branding: ["logo", "branding", "brand"],
};

/** Lowercase, no accents/punctuation, single spaces: "Saan ang Kwarto #2?" -> "saan ang kwarto 2". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9₱]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Damerau-Levenshtein distance with an early exit above `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => {
    const row = new Array<number>(cols).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j < cols; j++) d[0][j] = j;
  for (let i = 1; i < rows; i++) {
    let best = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}

interface Entry {
  concept: Concept;
  phrase: string;
  words: number;
}

const ENTRIES: Entry[] = (Object.keys(LEXICON) as Concept[]).flatMap((concept) =>
  LEXICON[concept].map((raw) => {
    const phrase = normalize(raw);
    return { concept, phrase, words: phrase.split(" ").length };
  }),
);

/** Single words long enough to forgive one typo (two for long words). */
const FUZZY_WORDS = ENTRIES.filter((e) => e.words === 1 && e.phrase.length >= 5);

export interface Understanding {
  text: string;
  tokens: string[];
  concepts: Set<Concept>;
  roomNumber: string | null;
  travelMode: TravelMode | null;
  /** "from the public market" -> "the public market" (original casing). */
  origin: string | null;
  /** Typed an amount like "500" or "₱800". */
  amount: number | null;
  /** True for messages that are mostly a question about where/how to do something. */
  isQuestion: boolean;
}

const ORIGIN_PATTERNS = [
  /\b(?:from|starting (?:at|from)|i am (?:at|in)|i'?m (?:at|in)|coming from|galing (?:sa|ng)?|mula (?:sa)?|gikan (?:sa)?|nasa)\s+(.{3,80}?)(?:\s+(?:ako|ko|to you|to the boarding house|papunta|padulong).*)?[?.!]*$/i,
];

const MODE_WORDS: [RegExp, TravelMode][] = [
  [/\b(walk|walking|on foot|lakad|maglakad|naglakad|baktas|mobaktas|foot)\b/, "foot"],
  [/\b(bike|bicycle|bisikleta|cycling|biking)\b/, "bike"],
  [/\b(car|drive|driving|kotse|sakyanan|motor|motorcycle|motorsiklo|habal|tricycle|jeep|commute|vehicle|bus|van)\b/, "car"],
];

export function understand(raw: string): Understanding {
  const text = normalize(raw);
  const padded = ` ${text} `;
  const tokens = text ? text.split(" ") : [];
  const concepts = new Set<Concept>();

  for (const entry of ENTRIES) {
    if (padded.includes(` ${entry.phrase} `)) concepts.add(entry.concept);
  }
  // Typos: compare each longer token against single-word vocabulary.
  for (const token of tokens) {
    if (token.length < 5 || /\d/.test(token)) continue;
    const max = token.length >= 8 ? 2 : 1;
    for (const entry of FUZZY_WORDS) {
      if (concepts.has(entry.concept)) continue;
      if (Math.abs(entry.phrase.length - token.length) > max) continue;
      if (entry.phrase[0] !== token[0]) continue; // typos rarely change the first letter
      if (editDistance(token, entry.phrase, max) <= max) concepts.add(entry.concept);
    }
  }

  const roomMatch =
    text.match(/\b(?:room|rm|kwarto|kuwarto|unit|silid)\s*(?:no|number|num)?\s*([a-z]?\d{1,4}[a-z]?)\b/) ??
    raw.match(/#\s*([a-z]?\d{1,4}[a-z]?)\b/i);
  const roomNumber = roomMatch ? roomMatch[1].toUpperCase() : null;

  let travelMode: TravelMode | null = null;
  for (const [pattern, mode] of MODE_WORDS) {
    if (pattern.test(text)) {
      travelMode = mode;
      break;
    }
  }

  let origin: string | null = null;
  for (const pattern of ORIGIN_PATTERNS) {
    const m = raw.trim().match(pattern);
    if (m) {
      const candidate = m[1].trim().replace(/^(the|ang|sa)\s+/i, "");
      if (!/^(my location|here|dito|diri|my place|my house|my current location)$/i.test(candidate)) {
        origin = candidate;
      }
      break;
    }
  }

  const amountMatch = raw.match(/(?:₱|php|p)\s?(\d[\d,]*(?:\.\d{1,2})?)/i) ?? text.match(/\b(\d{3,6})\b/);
  const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, "")) : null;

  const isQuestion =
    /\?\s*$/.test(raw) || concepts.has("where") || concepts.has("how") || concepts.has("what") || concepts.has("howMuch");

  return { text, tokens, concepts, roomNumber, travelMode, origin, amount, isQuestion };
}

/** Rough similarity between a message and a topic description (for "Did you mean…"). */
export function overlapScore(message: string, topic: string): number {
  const a = new Set(normalize(message).split(" ").filter((w) => w.length > 2));
  const b = new Set(normalize(topic).split(" ").filter((w) => w.length > 2));
  let score = 0;
  for (const word of a) {
    if (b.has(word)) score += 2;
    else if ([...b].some((t) => t.length >= 5 && word.length >= 5 && editDistance(word, t, 1) <= 1)) score += 1;
  }
  return score;
}
