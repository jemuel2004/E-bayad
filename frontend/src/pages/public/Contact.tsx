import { Link } from "react-router-dom";
import { Mail, MapPin, Phone, type LucideProps } from "lucide-react";
import { Button } from "../../components/Button";
import { FadeIn } from "../../components/FadeIn";

/** Official-style Facebook "f" mark — Lucide has no brand icons. */
function FacebookIcon({ size = 22, className, ...props }: LucideProps) {
  const s = typeof size === "number" ? size : 22;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden
      {...props}
    >
      <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14C17.16 2.09 16.06 2 14.92 2 12.2 2 10.5 3.7 10.5 6.61V9.5H8v4h2.5V22h3.5v-8.5z" />
    </svg>
  );
}

const contacts = [
  {
    icon: Mail,
    label: "Email",
    value: "jemuelbruzonravelo10@gmail.com",
    href: "https://mail.google.com/mail/u/0/#inbox?compose=new",
  },
  {
    icon: Phone,
    label: "Phone",
    value: "(+63) 9104116360",
    href: "tel:+639104116360",
  },
  {
    icon: MapPin,
    label: "Location",
    value: "Purok 6A Linintian, Cantilan, Surigao del Sur",
    href:"https://maps.app.goo.gl/mNLAarBBhTBe4kcP8",
  },
  {
    icon: FacebookIcon,
    label: "Facebook",
    value: "Jessica Vitanzos",
    href: "https://www.facebook.com/profile.php?id=61586143394533",
  },
] as const;

export function Contact() {
  return (
    <div className="mx-auto max-w-3xl">
      <FadeIn className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Contact</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Contact Us
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-slate-600">
          Have questions about a room or the reservation process? Reach out and we&apos;ll get
          back to you.
        </p>
      </FadeIn>

      <div className="grid gap-4 sm:grid-cols-2">
        {contacts.map(({ icon: Icon, label, value, ...rest }, index) => {
          const href = "href" in rest ? rest.href : undefined;
          const inner = (
            <>
              <span className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                <Icon size={22} strokeWidth={1.75} aria-hidden />
              </span>
              <p className="text-sm font-medium text-slate-500">{label}</p>
              <p className="mt-1 font-display text-base font-semibold text-ink">{value}</p>
            </>
          );

          const className =
            "group flex h-full flex-col rounded-2xl border border-brand-100 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md";

          return (
            <FadeIn key={label} delay={index * 90}>
              {href ? (
                <a
                  href={href}
                  className={className}
                  {...(href.startsWith("http")
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  {inner}
                </a>
              ) : (
                <div className={className}>{inner}</div>
              )}
            </FadeIn>
          );
        })}
      </div>

      <FadeIn delay={200} className="mt-10">
        <div className="rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50/80 to-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-ink">Prefer a quick answer?</h2>
          <p className="mt-2 text-sm text-slate-600">
            Try the AI Assistant for common questions about rooms, pricing, and reservations.
          </p>
          <Link to="/ai-assistant" className="mt-4 inline-block">
            <Button>Open AI Assistant</Button>
          </Link>
        </div>
      </FadeIn>
    </div>
  );
}
