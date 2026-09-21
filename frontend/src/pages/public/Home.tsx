import { Link } from "react-router-dom";
import {
  ArrowRight,
  BedDouble,
  Bot,
  Info,
  KeyRound,
  Mail,
  Wallet,
} from "lucide-react";
import { Button } from "../../components/Button";
import { FadeIn } from "../../components/FadeIn";
import { BrandLogo } from "../../components/BrandLogo";

const features = [
  {
    to: "/rooms",
    icon: BedDouble,
    title: "Browse & Reserve",
    description: "View available rooms with clear pricing and amenities, then reserve online.",
  },
  {
    to: "/login",
    icon: KeyRound,
    title: "Google Sign-In",
    description: "No passwords to remember — sign in securely with your Google account.",
  },
  {
    to: "/login",
    icon: Wallet,
    title: "Track Payments",
    description: "Once approved, keep track of your rent and payment history from your dashboard.",
  },
] as const;

const explore = [
  {
    to: "/rooms",
    icon: BedDouble,
    title: "Available Rooms",
    description: "See open rooms, pricing, and amenities at a glance.",
  },
  {
    to: "/about",
    icon: Info,
    title: "About",
    description: "Learn how E-Bayad helps tenants and boarding houses.",
  },
  {
    to: "/contact",
    icon: Mail,
    title: "Contact",
    description: "Questions about a room or reservation? Reach out anytime.",
  },
  {
    to: "/ai-assistant",
    icon: Bot,
    title: "AI Assistant",
    description: "Ask about availability, pricing, and how to reserve.",
  },
] as const;

const HERO_IMAGE =
  "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1800&q=80";

export function Home() {
  return (
    <div className="flex flex-col">
      <section className="relative isolate min-h-[min(88vh,52rem)] overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={HERO_IMAGE}
            alt="Bright, comfortable living room with natural light"
            className="animate-ken-burns h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-ink/90 via-ink/65 to-ink/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink/50 via-transparent to-ink/30" />
        </div>

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-sand to-transparent"
          aria-hidden
        />

        <div className="relative mx-auto flex min-h-[min(88vh,52rem)] max-w-6xl flex-col justify-center px-5 py-24 sm:px-6 sm:py-28">
          <div className="animate-fade-up">
            <BrandLogo decorative onDark size="lg" className="hover:translate-y-0" />
          </div>
          <h1 className="animate-fade-up delay-100 mt-5 max-w-xl font-display text-2xl font-semibold leading-snug text-brand-100 drop-shadow-sm sm:text-3xl md:text-4xl">
            Comfortable Rooms, Simple Payments
          </h1>
          <p className="animate-fade-up delay-200 mt-4 max-w-md text-base leading-relaxed text-white/90 sm:text-lg">
            Browse available rooms, reserve online, and manage your rent — all in one place.
          </p>
          <div className="animate-fade-up delay-300 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/rooms" className="w-full sm:w-auto">
              <Button className="w-full px-6 py-3 text-base shadow-lg shadow-black/25 sm:w-auto">
                Browse Rooms
                <ArrowRight size={18} strokeWidth={2.25} />
              </Button>
            </Link>
            <Link to="/about" className="w-full sm:w-auto">
              <span className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/50 bg-white/10 px-6 py-3 text-base font-medium text-white backdrop-blur-sm transition-all duration-200 hover:bg-white/20 active:scale-[0.98] sm:w-auto">
                Learn More
              </span>
            </Link>
          </div>
        </div>
      </section>

      <section className="relative bg-gradient-to-b from-sand via-mist/40 to-sand px-5 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <FadeIn className="mb-10 max-w-lg">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Everything you need
            </h2>
            <p className="mt-2 text-slate-600">
              From finding a room to paying rent — designed to stay simple.
            </p>
          </FadeIn>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
            {features.map(({ to, icon: Icon, title, description }, index) => (
              <FadeIn key={title} delay={index * 100}>
                <Link
                  to={to}
                  className="group flex h-full flex-col rounded-2xl border border-brand-100/80 bg-white/80 p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:bg-white hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <span className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors duration-300 group-hover:bg-brand-100 group-hover:text-brand-800">
                    <Icon size={24} strokeWidth={1.75} aria-hidden />
                  </span>
                  <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{description}</p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 transition-transform duration-300 group-hover:translate-x-1">
                    Get started
                    <ArrowRight size={16} strokeWidth={2.25} />
                  </span>
                </Link>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-brand-100/60 bg-white px-5 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <FadeIn className="mb-10 max-w-lg">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Explore E-Bayad
            </h2>
            <p className="mt-2 text-slate-600">
              Jump to Available Rooms, About, Contact, or the AI Assistant.
            </p>
          </FadeIn>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {explore.map(({ to, icon: Icon, title, description }, index) => (
              <FadeIn key={title} delay={index * 80}>
                <Link
                  to={to}
                  className="group flex h-full flex-col rounded-2xl border border-brand-100 bg-sand/50 p-5 transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:bg-white hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                    <Icon size={22} strokeWidth={1.75} aria-hidden />
                  </span>
                  <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{description}</p>
                  <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 transition-transform duration-300 group-hover:translate-x-1">
                    Open
                    <ArrowRight size={15} strokeWidth={2.25} />
                  </span>
                </Link>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
