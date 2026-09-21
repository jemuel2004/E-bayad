import { MessageCircle, Sparkles } from "lucide-react";
import { ChatPanel } from "../../components/ChatPanel";
import { FadeIn } from "../../components/FadeIn";

const tips = [
  {
    icon: MessageCircle,
    title: "Ask anything room-related",
    text: "Availability, pricing, amenities, or how reservations work.",
  },
  {
    icon: Sparkles,
    title: "Get guided answers",
    text: "Clear next steps so you know whether to browse rooms or contact us.",
  },
] as const;

export function AIAssistant() {
  return (
    <div className="mx-auto max-w-3xl">
      <FadeIn className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">
          AI Assistant
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          AI Assistant
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-slate-600">
          Ask about room availability, pricing, amenities, or how to reserve a room.
        </p>
      </FadeIn>

      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        {tips.map(({ icon: Icon, title, text }, index) => (
          <FadeIn key={title} delay={index * 90}>
            <div className="h-full rounded-2xl border border-brand-100 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
              <span className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Icon size={22} strokeWidth={1.75} aria-hidden />
              </span>
              <h2 className="font-display text-base font-semibold text-ink">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
            </div>
          </FadeIn>
        ))}
      </div>

      <FadeIn delay={160}>
        <ChatPanel />
      </FadeIn>
    </div>
  );
}
