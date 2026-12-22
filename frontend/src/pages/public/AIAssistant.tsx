import { BedDouble, Images, MapPinned, Navigation, ShieldCheck, Wallet } from "lucide-react";
import { AssistantChat } from "../../components/assistant/AssistantChat";
import { FadeIn } from "../../components/FadeIn";

const CAPABILITIES = [
  { icon: BedDouble, title: "Rooms & prices", text: "Live availability, prices and amenities." },
  { icon: Images, title: "Photos", text: "Room photos and payment QR codes right in the chat." },
  { icon: MapPinned, title: "Map", text: "Where the boarding house is, with landmarks." },
  { icon: Navigation, title: "Directions", text: "A route from where you are, step by step." },
  { icon: Wallet, title: "Your account", text: "Reservation status, balance and next payment." },
  { icon: ShieldCheck, title: "Private", text: "Answers come from this system - nothing is sent to outside AI." },
] as const;

export function AIAssistant() {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1fr_1.35fr] lg:items-start">
      <FadeIn className="lg:sticky lg:top-24">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-brand-700">E-Bayad Assistant</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">Ask anything about your stay</h1>
        <p className="mt-3 text-lg leading-relaxed text-slate-600">
          Rooms, reservations, payments, directions - in English, Tagalog or Bisaya. Answers come with photos, maps and buttons
          that open the right page.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {CAPABILITIES.map(({ icon: Icon, title, text }, index) => (
            <FadeIn key={title} delay={80 + index * 60}>
              <div className="flex h-full gap-3 rounded-2xl border border-brand-100 bg-white p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
                <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span>
                  <span className="block font-semibold text-ink">{title}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-slate-600">{text}</span>
                </span>
              </div>
            </FadeIn>
          ))}
        </div>
      </FadeIn>

      <FadeIn delay={120}>
        <AssistantChat variant="page" />
      </FadeIn>
    </div>
  );
}
