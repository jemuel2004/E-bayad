import { Bot, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AssistantChat } from "./assistant/AssistantChat";

const STORAGE_KEY = "ebayad-chatbot-pos";
const HINT_KEY = "ebayad-chatbot-hint-seen";
const BUTTON_SIZE = 60;
const MARGIN = 12;
const PANEL_WIDTH = 400;
const PANEL_GAP = 14;
const EXIT_MS = 180;

type Position = { x: number; y: number };

function defaultPosition(): Position {
  if (typeof window === "undefined") return { x: 24, y: 24 };
  return {
    x: Math.max(MARGIN, window.innerWidth - BUTTON_SIZE - 24),
    y: Math.max(MARGIN, window.innerHeight - BUTTON_SIZE - 24),
  };
}

function clampPosition(pos: Position): Position {
  const maxX = Math.max(MARGIN, window.innerWidth - BUTTON_SIZE - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - BUTTON_SIZE - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, pos.x), maxX),
    y: Math.min(Math.max(MARGIN, pos.y), maxY),
  };
}

function loadPosition(): Position {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPosition();
    const parsed = JSON.parse(raw) as Position;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") return defaultPosition();
    return clampPosition(parsed);
  } catch {
    return defaultPosition();
  }
}

function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  useEffect(() => {
    const onResize = () => setPhone(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return phone;
}

/**
 * The assistant's floating button (drag it anywhere) and chat panel. On
 * phones the chat opens as a full-height sheet; elsewhere it pops out next
 * to the button. Hidden on pages where it would get in the way.
 */
export function FloatingChatbot({ hiddenOn = [] }: { hiddenOn?: string[] }) {
  const { pathname } = useLocation();
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [hint, setHint] = useState(false);
  const [pos, setPos] = useState<Position>(() => (typeof window === "undefined" ? { x: 24, y: 24 } : loadPosition()));
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);

  const hidden =
    pathname === "/ai-assistant" ||
    pathname === "/login" ||
    pathname === "/change-password" ||
    hiddenOn.some((part) => pathname.includes(part));

  const close = useCallback(() => {
    setClosing(true);
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, EXIT_MS);
  }, []);

  useEffect(() => {
    if (hidden) {
      setOpen(false);
      setClosing(false);
    }
  }, [hidden]);

  // A one-time "need help?" bubble per browser session.
  useEffect(() => {
    if (hidden) return;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(HINT_KEY) === "1";
    } catch {
      seen = true;
    }
    if (seen) return;
    const show = window.setTimeout(() => setHint(true), 3500);
    const hide = window.setTimeout(() => setHint(false), 12_000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [hidden]);

  const dismissHint = useCallback(() => {
    setHint(false);
    try {
      window.sessionStorage.setItem(HINT_KEY, "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.body.hasAttribute("data-modal-open")) close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  // Phones: the sheet covers the page, so don't let the page scroll behind it.
  useEffect(() => {
    if (!open || !phone) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open, phone]);

  useEffect(() => {
    const onResize = () => setPos((current) => clampPosition(current));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const persist = useCallback((next: Position) => {
    const clamped = clampPosition(next);
    setPos(clamped);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: pos.x, originY: pos.y, moved: false };
    setDragging(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) persist({ x: drag.originX + dx, y: drag.originY + dy });
  }

  function endDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
    const wasDrag = drag.moved;
    dragRef.current = null;
    setDragging(false);
    if (!wasDrag) {
      dismissHint();
      if (open) close();
      else setOpen(true);
    }
  }

  if (hidden) return null;

  const viewportW = typeof window !== "undefined" ? window.innerWidth : 400;
  const viewportH = typeof window !== "undefined" ? window.innerHeight : 800;
  const openUp = pos.y > viewportH / 2;
  const width = Math.min(viewportW - MARGIN * 2, PANEL_WIDTH);
  // Align the panel's right edge with the button, kept inside the screen.
  let left = BUTTON_SIZE - width;
  if (pos.x + left < MARGIN) left = MARGIN - pos.x;
  if (pos.x + left + width > viewportW - MARGIN) left = viewportW - MARGIN - width - pos.x;
  const onLeftHalf = pos.x < viewportW / 2;
  const origin = `${openUp ? "bottom" : "top"} ${onLeftHalf ? "left" : "right"}`;
  const navigateAway = () => {
    if (phone) close();
  };

  return (
    <>
      {open && phone && (
        <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-ink/40 backdrop-blur-[2px]" onClick={close}>
          <div
            className={`px-2 pb-2 ${closing ? "assistant-sheet-out" : "assistant-sheet-in"}`}
            onClick={(event) => event.stopPropagation()}
          >
            <AssistantChat variant="floating" onClose={close} onNavigate={navigateAway} className="h-[calc(100dvh-1.5rem)]!" />
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed z-[90]" style={{ left: pos.x, top: pos.y, width: BUTTON_SIZE, height: BUTTON_SIZE }}>
        {open && !phone && (
          <div
            className={`pointer-events-auto absolute ${closing ? "assistant-pop-out" : "assistant-pop-in"}`}
            style={{
              width,
              left,
              transformOrigin: origin,
              ...(openUp ? { bottom: BUTTON_SIZE + PANEL_GAP } : { top: BUTTON_SIZE + PANEL_GAP }),
            }}
          >
            <AssistantChat variant="floating" onClose={close} onNavigate={navigateAway} />
          </div>
        )}

        {hint && !open && (
          <div
            className={`pointer-events-auto absolute bottom-full mb-3 w-60 rounded-2xl rounded-br-md border border-brand-100 bg-white px-3.5 py-3 text-sm text-slate-700 shadow-xl chat-in ${onLeftHalf ? "left-0" : "right-0"}`}
          >
            <button type="button" onClick={dismissHint} aria-label="Dismiss" className="absolute right-1.5 top-1.5 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-3.5 w-3.5" />
            </button>
            <p className="pr-4 font-semibold text-ink">Hi! Need help? 👋</p>
            <p className="mt-0.5 text-xs text-slate-500">Ask me about rooms, payments or directions - I'll show you photos, maps and the right page.</p>
          </div>
        )}

        {!(open && phone) && (
          <button
            type="button"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            aria-expanded={open}
            aria-label={open ? "Close the assistant" : "Open the E-Bayad Assistant (drag to move)"}
            title={open ? "Close" : "E-Bayad Assistant - drag to move"}
            className={`pointer-events-auto absolute inset-0 inline-flex touch-none items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-xl shadow-brand-900/30 ring-4 ring-white/70 transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              dragging ? "scale-110 cursor-grabbing" : "cursor-grab"
            }`}
          >
            {!dragging && !open && <span className="absolute inset-0 animate-ping rounded-full bg-brand-400/35 [animation-duration:2.8s]" aria-hidden />}
            <span className={`transition-transform duration-300 ${open ? "rotate-90" : "rotate-0"}`}>
              {open ? <X size={24} strokeWidth={2.25} /> : <Bot size={27} strokeWidth={1.9} />}
            </span>
          </button>
        )}
      </div>
    </>
  );
}
