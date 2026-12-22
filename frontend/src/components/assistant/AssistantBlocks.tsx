import {
  AlertTriangle,
  Banknote,
  Bike,
  Car,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  Footprints,
  Globe,
  Info,
  Mail,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  QrCode,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDistance, formatDuration, googleDirectionsUrl } from "../../services/geoService";
import { phoneHref } from "../../services/siteSettingsService";
import type { AssistantAction, AssistantBlock, StatItem } from "../../utils/assistant/types";
import { resolveImageUrl } from "../../utils/imageUrl";
import { formatPeso } from "../../utils/money";
import { RoomPhoto } from "../rooms/RoomPhoto";

const ChatMap = lazy(() => import("./ChatMap"));

// ------------------------------------------------------------------ text

/** **bold**, line breaks and "• " bullets - the only formatting replies use. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const lines = text.split("\n");
  return (
    <div className={`space-y-1 ${className}`}>
      {lines.map((line, i) => {
        const bullet = /^\s*[•-]\s+/.test(line);
        const content = line.replace(/^\s*[•-]\s+/, "");
        const parts = content.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={j} className="font-semibold text-ink">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={j}>{part}</span>
          ),
        );
        return bullet ? (
          <p key={i} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand-500" aria-hidden />
            <span>{parts}</span>
          </p>
        ) : (
          <p key={i}>{parts}</p>
        );
      })}
    </div>
  );
}

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1400);
        });
      }}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50"
    >
      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? "Copied" : label}
    </button>
  );
}

function MapFrame({ children, height = "h-44" }: { children: ReactNode; height?: string }) {
  return (
    <div className={`relative ${height} overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200`}>
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            <MapPin className="mr-1 h-4 w-4 animate-bounce" /> Loading map…
          </div>
        }
      >
        {children}
      </Suspense>
    </div>
  );
}

// --------------------------------------------------------------- actions

export function ActionButtons({
  actions,
  onAction,
  onNavigate,
}: {
  actions: AssistantAction[];
  onAction: (action: AssistantAction) => void;
  onNavigate?: () => void;
}) {
  if (!actions.length) return null;
  const base =
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[0.85rem] font-semibold transition-all duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";
  const primary = `${base} bg-brand-600 text-white shadow-sm hover:bg-brand-700`;
  const secondary = `${base} border border-brand-200 bg-white text-brand-800 hover:bg-brand-50`;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action, i) => {
        const cls = action.primary ? primary : secondary;
        if (action.type === "link") {
          return (
            <Link key={i} to={action.to} onClick={onNavigate} className={cls}>
              {action.label}
            </Link>
          );
        }
        if (action.type === "href") {
          const external = /^https?:/.test(action.href);
          return (
            <a key={i} href={action.href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className={cls}>
              {action.label}
              {external && <ExternalLink className="h-3.5 w-3.5" aria-hidden />}
            </a>
          );
        }
        return (
          <button key={i} type="button" onClick={() => onAction(action)} className={cls}>
            {action.type === "directions" && <Navigation className="h-3.5 w-3.5" aria-hidden />}
            {action.label}
          </button>
        );
      })}
    </div>
  );
}

// ----------------------------------------------------------------- stats

const TONE: Record<NonNullable<StatItem["tone"]>, string> = {
  default: "text-ink",
  good: "text-emerald-700",
  warn: "text-amber-700",
  bad: "text-rose-700",
  brand: "text-brand-700",
};

// ------------------------------------------------------------------ main

export function AssistantBlockView({
  block,
  onAction,
  onNavigate,
}: {
  block: AssistantBlock;
  onAction: (action: AssistantAction) => void;
  onNavigate?: () => void;
}) {
  switch (block.kind) {
    case "text":
      return <RichText text={block.text} />;

    case "steps":
      return (
        <div>
          {block.title && <p className="mb-2 font-semibold text-ink">{block.title}</p>}
          <ol className="space-y-2">
            {block.steps.map((step, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-[0.7rem] font-bold text-white">
                  {i + 1}
                </span>
                <RichText text={step} className="min-w-0 flex-1" />
              </li>
            ))}
          </ol>
        </div>
      );

    case "rooms":
      return (
        <div className="-mx-1 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-1 pb-1.5 scroll-thin">
          {block.rooms.map((room) => {
            const slots = room.occupancy.remaining_slots;
            return (
              <Link
                key={room.id}
                to={`/rooms/${room.id}`}
                onClick={onNavigate}
                className="group w-44 flex-shrink-0 snap-start overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md"
              >
                <div className="relative overflow-hidden">
                  <RoomPhoto room={room} className="aspect-[4/3] w-full transition-transform duration-300 group-hover:scale-105" />
                  <span
                    className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[0.7rem] font-bold shadow-sm ${
                      slots > 0 ? "bg-emerald-500 text-white" : "bg-slate-800/80 text-white"
                    }`}
                  >
                    {slots > 0 ? `${slots} slot${slots === 1 ? "" : "s"} left` : "Full"}
                  </span>
                </div>
                <div className="p-2.5">
                  <p className="truncate text-sm font-semibold text-ink">Room {room.room_number}</p>
                  <p className="truncate text-xs text-slate-500">{room.type}</p>
                  <p className="mt-1 text-sm font-bold text-brand-700">
                    {formatPeso(room.price)}
                    <span className="text-xs font-medium text-slate-500"> /month</span>
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      );

    case "room":
      return <RoomCard room={block.room} onNavigate={onNavigate} />;

    case "location":
      return (
        <div className="space-y-2">
          <MapFrame>
            <ChatMap lat={block.lat} lng={block.lng} zoom={block.zoom} label={block.label} />
          </MapFrame>
          <div className="flex items-start gap-2 rounded-xl bg-brand-50/70 px-3 py-2 text-sm text-slate-700">
            <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-600" aria-hidden />
            <span className="min-w-0 flex-1">
              {block.address || block.label}
              {block.landmarks && <span className="block text-xs text-slate-500">Near: {block.landmarks}</span>}
            </span>
            {block.address && <CopyButton value={block.address} />}
          </div>
        </div>
      );

    case "route":
      return <RouteCard block={block} onNavigate={onNavigate} />;

    case "contact":
      return (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {block.owner && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
              <UserRound className="h-4 w-4 text-slate-400" aria-hidden />
              <span className="text-slate-500">Owner</span>
              <span className="ml-auto font-semibold text-ink">{block.owner}</span>
            </div>
          )}
          {block.phone && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
              <Phone className="h-4 w-4 text-slate-400" aria-hidden />
              <span className="font-semibold text-ink">{block.phone}</span>
              <span className="ml-auto flex gap-1.5">
                <a href={phoneHref(block.phone)} className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700">
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
                <a href={phoneHref(block.phone).replace("tel:", "sms:")} className="inline-flex items-center gap-1 rounded-lg border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-50">
                  <MessageSquare className="h-3.5 w-3.5" /> Text
                </a>
              </span>
            </div>
          )}
          {block.email && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-sm">
              <Mail className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 truncate font-semibold text-ink">{block.email}</span>
              <a href={`mailto:${block.email}`} className="ml-auto inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-50">
                Email
              </a>
            </div>
          )}
          {(block.facebookUrl || block.facebookLabel) && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-sm">
              <Globe className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 truncate font-semibold text-ink">{block.facebookLabel || "Facebook"}</span>
              {block.facebookUrl && (
                <a href={block.facebookUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-brand-200 px-2.5 py-1 text-xs font-semibold text-brand-800 hover:bg-brand-50">
                  Open <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
          {block.hours && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 text-sm">
              <Clock3 className="h-4 w-4 text-slate-400" aria-hidden />
              <span className="text-slate-600">{block.hours}</span>
            </div>
          )}
        </div>
      );

    case "payment":
      return <PaymentCard block={block} />;

    case "stats":
      return (
        <div>
          {block.title && <p className="mb-2 font-semibold text-ink">{block.title}</p>}
          <dl className="grid grid-cols-2 gap-2">
            {block.items.map((item) => (
              <div key={item.label} className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200/70">
                <dt className="text-[0.72rem] font-medium text-slate-500">{item.label}</dt>
                <dd className={`mt-0.5 text-[0.95rem] font-bold ${TONE[item.tone ?? "default"]}`}>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      );

    case "status": {
      const tone = {
        good: { box: "bg-emerald-50 ring-emerald-200", text: "text-emerald-800", icon: CheckCircle2 },
        warn: { box: "bg-amber-50 ring-amber-200", text: "text-amber-900", icon: Clock3 },
        bad: { box: "bg-rose-50 ring-rose-200", text: "text-rose-800", icon: XCircle },
        info: { box: "bg-sky-50 ring-sky-200", text: "text-sky-900", icon: Info },
      }[block.tone];
      const Icon = tone.icon;
      return (
        <div className={`rounded-xl px-3 py-2.5 ring-1 ${tone.box}`}>
          <div className="flex items-center gap-2">
            <Icon className={`h-4 w-4 ${tone.text}`} aria-hidden />
            <p className={`text-sm font-bold ${tone.text}`}>{block.status}</p>
          </div>
          <p className="mt-0.5 text-sm font-semibold text-ink">{block.title}</p>
          {block.lines.length > 0 && (
            <div className="mt-1.5 space-y-1 text-[0.85rem] text-slate-600">
              {block.lines.map((line, i) => (
                <RichText key={i} text={line} />
              ))}
            </div>
          )}
        </div>
      );
    }

    case "image":
      return (
        <figure>
          <a href={block.src} target="_blank" rel="noreferrer">
            <img src={block.src} alt={block.alt} className="max-h-64 w-full rounded-xl object-cover ring-1 ring-slate-200" loading="lazy" />
          </a>
          {block.caption && <figcaption className="mt-1 text-xs text-slate-500">{block.caption}</figcaption>}
        </figure>
      );

    case "actions":
      return <ActionButtons actions={block.actions} onAction={onAction} onNavigate={onNavigate} />;
  }
}

// ------------------------------------------------------------------ cards

function RoomCard({ room, onNavigate }: { room: Extract<AssistantBlock, { kind: "room" }>["room"]; onNavigate?: () => void }) {
  const images = room.images.length ? [...room.images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary)) : [];
  const [active, setActive] = useState(0);
  const current = images[active] ? resolveImageUrl(images[active].file_path) : null;
  const slots = room.occupancy.remaining_slots;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {current ? (
        <Link to={`/rooms/${room.id}`} onClick={onNavigate} className="block">
          <img src={current} alt={`Room ${room.room_number}`} className="aspect-[16/10] w-full object-cover transition-opacity duration-200" />
        </Link>
      ) : (
        <RoomPhoto room={room} className="aspect-[16/10] w-full" />
      )}
      {images.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto px-2 pt-2 scroll-thin">
          {images.slice(0, 6).map((img, i) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`Photo ${i + 1}`}
              className={`h-11 w-14 flex-shrink-0 overflow-hidden rounded-lg ring-2 transition ${i === active ? "ring-brand-500" : "ring-transparent opacity-70 hover:opacity-100"}`}
            >
              <img src={resolveImageUrl(img.file_path) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold text-brand-700">{formatPeso(room.price)}/month</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            <Users className="h-3 w-3" /> {room.capacity} beds
          </span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${slots > 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
            {slots > 0 ? `${slots} open` : "Full"}
          </span>
        </div>
        {room.description && <p className="line-clamp-3 text-[0.85rem] text-slate-600">{room.description}</p>}
        {room.amenities && room.amenities.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {room.amenities.slice(0, 8).map((a) => (
              <span key={a} className="rounded-full bg-brand-50 px-2 py-0.5 text-[0.72rem] font-medium text-brand-800">
                {a}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const MODE_ICON = { car: Car, bike: Bike, foot: Footprints } as const;
const MODE_LABEL = { car: "Drive", bike: "Bike", foot: "Walk" } as const;

function RouteCard({ block, onNavigate }: { block: Extract<AssistantBlock, { kind: "route" }>; onNavigate?: () => void }) {
  const [showAll, setShowAll] = useState(false);
  const Icon = MODE_ICON[block.mode];
  const shown = showAll ? block.steps : block.steps.slice(0, 4);
  return (
    <div className="space-y-2.5">
      <MapFrame height="h-48">
        <ChatMap lat={block.to.lat} lng={block.to.lng} zoom={15} label="Boarding house" from={block.from} route={block.path} />
      </MapFrame>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-2.5 py-1 font-semibold text-white">
          <Icon className="h-3.5 w-3.5" /> {MODE_LABEL[block.mode]}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-ink">{formatDuration(block.duration)}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-ink">{formatDistance(block.distance)}</span>
      </div>
      {block.steps.length > 0 && (
        <ol className="space-y-1.5 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
          {shown.map((step, i) => (
            <li key={i} className="flex gap-2 text-[0.85rem] text-slate-700">
              <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-white text-[0.65rem] font-bold text-brand-700 ring-1 ring-brand-200">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                {step.instruction}
                {step.distance > 0 && <span className="text-slate-400"> · {formatDistance(step.distance)}</span>}
              </span>
            </li>
          ))}
          {block.steps.length > 4 && (
            <li>
              <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs font-semibold text-brand-700 hover:underline">
                {showAll ? "Show fewer steps" : `Show all ${block.steps.length} steps`}
              </button>
            </li>
          )}
        </ol>
      )}
      <ActionButtons
        onAction={() => undefined}
        onNavigate={onNavigate}
        actions={[
          { type: "link", label: "Open full directions", to: `/location?from=${block.from.lat.toFixed(6)},${block.from.lng.toFixed(6)}&mode=${block.mode}`, primary: true },
          { type: "href", label: "Google Maps", href: googleDirectionsUrl(block.to, block.mode, block.from) },
        ]}
      />
    </div>
  );
}

function PaymentCard({ block }: { block: Extract<AssistantBlock, { kind: "payment" }> }) {
  const [qrOpen, setQrOpen] = useState(false);
  return (
    <div className="space-y-2">
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {block.channels.map((channel) => {
          const qr = resolveImageUrl(channel.qrUrl);
          return (
            <div key={channel.name} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <Banknote className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{channel.name}</p>
                  {channel.accountName && <p className="truncate text-xs text-slate-500">{channel.accountName}</p>}
                </div>
                <span className="font-mono text-sm font-semibold text-ink">{channel.number}</span>
                <CopyButton value={channel.number.replace(/\s+/g, "")} />
              </div>
              {qr && (
                <div className="mt-2">
                  <button
                    type="button"
                    onClick={() => setQrOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
                  >
                    <QrCode className="h-3.5 w-3.5" /> {qrOpen ? "Hide QR code" : "Show QR code"}
                  </button>
                  {qrOpen && (
                    <a href={qr} target="_blank" rel="noreferrer" className="mt-2 block">
                      <img src={qr} alt={`${channel.name} QR code`} className="mx-auto max-h-56 rounded-xl bg-white p-2 ring-1 ring-slate-200 animate-[fade-in_200ms_ease-out]" />
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {block.cash && (
          <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-slate-700">
            <Banknote className="h-4 w-4 text-slate-400" aria-hidden /> Cash is accepted - pay the owner directly.
          </div>
        )}
      </div>
      {block.instructions && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[0.82rem] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden /> {block.instructions}
        </p>
      )}
    </div>
  );
}
