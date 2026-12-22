import { Bot, Compass, Home } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

/** Shown for any address that doesn't exist (instead of a blank page). */
export function NotFound({ home = "/" }: { home?: string }) {
  const { pathname } = useLocation();
  const portal = home !== "/";
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center chat-in">
      <span className="inline-flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        <Compass className="h-8 w-8" aria-hidden />
      </span>
      <p className="mt-5 font-display text-6xl font-extrabold tracking-tight text-brand-600/25">404</p>
      <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">We couldn't find that page</h1>
      <p className="mt-2 text-[0.95rem] text-slate-500">
        <span className="break-all font-mono text-slate-600">{pathname}</span> doesn't exist. The link may be old or mistyped.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Link
          to={home}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <Home className="h-4 w-4" aria-hidden /> {portal ? "Back to the dashboard" : "Go to the home page"}
        </Link>
        {!portal && (
          <Link
            to="/rooms"
            className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50/60"
          >
            Browse rooms
          </Link>
        )}
        <Link
          to="/ai-assistant"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-brand-300 hover:bg-brand-50/60"
        >
          <Bot className="h-4 w-4" aria-hidden /> Ask the assistant
        </Link>
      </div>
    </div>
  );
}
