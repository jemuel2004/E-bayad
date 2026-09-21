import { Link } from "react-router-dom";
import { ArrowRight, Building2, CreditCard, ShieldCheck, Users } from "lucide-react";
import { Button } from "../../components/Button";
import { FadeIn } from "../../components/FadeIn";

const highlights = [
  {
    icon: Building2,
    title: "Find a room",
    text: "Browse listings with clear pricing and amenities before you reserve.",
  },
  {
    icon: ShieldCheck,
    title: "Reserve online",
    text: "Sign in with Google and submit a reservation in a few steps.",
  },
  {
    icon: CreditCard,
    title: "Pay with ease",
    text: "Track rent and payment history from your dashboard once approved.",
  },
  {
    icon: Users,
    title: "Built for both sides",
    text: "Tenants get clarity; admins manage rooms, tenants, and payments in one place.",
  },
] as const;

export function About() {
  return (
    <div className="mx-auto max-w-3xl">
      <FadeIn className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">About</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          About E-Bayad
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-slate-600">
          E-Bayad is an electronic boarding house, rental, and payment system that makes it easy
          for tenants to find a room, reserve it online, and manage their rent — and for
          administrators to manage rooms, tenants, and payments in one place.
        </p>
      </FadeIn>

      <div className="grid gap-4 sm:grid-cols-2">
        {highlights.map(({ icon: Icon, title, text }, index) => (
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

      <FadeIn delay={200} className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link to="/rooms">
          <Button className="w-full sm:w-auto">
            Browse Available Rooms
            <ArrowRight size={16} strokeWidth={2.25} />
          </Button>
        </Link>
        <Link to="/contact">
          <Button variant="secondary" className="w-full sm:w-auto">
            Contact Us
          </Button>
        </Link>
      </FadeIn>
    </div>
  );
}
