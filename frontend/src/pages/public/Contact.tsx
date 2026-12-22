import { Clock, Mail, MapPin, Navigation, Phone, type LucideProps } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { FadeIn } from "../../components/FadeIn";
import { LeafletMap } from "../../components/map/LeafletMap";
import { useBusinessName, useSiteSettings } from "../../context/SiteSettingsContext";
import { phoneHref } from "../../services/siteSettingsService";

/** Facebook "f" mark - Lucide has no brand icons. */
function FacebookIcon({ size = 22, className, ...props }: LucideProps) {
  const s = typeof size === "number" ? size : 22;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={s} height={s} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden {...props}>
      <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14C17.16 2.09 16.06 2 14.92 2 12.2 2 10.5 3.7 10.5 6.61V9.5H8v4h2.5V22h3.5v-8.5z" />
    </svg>
  );
}

export function Contact() {
  const { settings, isLoading } = useSiteSettings();
  const businessName = useBusinessName();
  const contact = settings?.contact;
  const location = settings?.location;

  // Only show what the Admin has actually filled in (Settings > Contact info).
  const cards = [
    contact?.phone && {
      icon: Phone,
      label: "Call or text",
      value: contact.phone,
      href: phoneHref(contact.phone),
    },
    contact?.email && {
      icon: Mail,
      label: "Email",
      value: contact.email,
      href: `mailto:${contact.email}`,
    },
    contact?.facebook_url && {
      icon: FacebookIcon,
      label: "Facebook",
      value: contact.facebook_label || "Message us on Facebook",
      href: contact.facebook_url,
    },
    contact?.address && {
      icon: MapPin,
      label: "Address",
      value: contact.address,
      href: "/location",
    },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href: string }[];

  return (
    <div className="mx-auto max-w-5xl">
      <FadeIn className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Contact</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">Get in touch</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-slate-600">
          Questions about a room, prices, or reserving? Reach {businessName}
          {contact?.owner_name ? ` (${contact.owner_name})` : ""} any of these ways.
        </p>
      </FadeIn>

      {!isLoading && cards.length === 0 && (
        <p className="rounded-2xl bg-white px-5 py-4 text-slate-600 ring-1 ring-brand-100">
          Contact details will appear here soon.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map(({ icon: Icon, label, value, href }, index) => {
          const external = href.startsWith("http");
          const inner = (
            <>
              <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                <Icon size={22} strokeWidth={1.75} aria-hidden />
              </span>
              <p className="text-sm font-medium text-slate-500">{label}</p>
              <p className="mt-1 break-words font-display text-lg font-semibold text-ink">{value}</p>
            </>
          );
          const className =
            "group flex h-full flex-col rounded-3xl border border-brand-100 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md";
          return (
            <FadeIn key={label} delay={index * 80}>
              {href.startsWith("/") ? (
                <Link to={href} className={className}>
                  {inner}
                </Link>
              ) : (
                <a href={href} className={className} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                  {inner}
                </a>
              )}
            </FadeIn>
          );
        })}
      </div>

      {contact?.office_hours && (
        <FadeIn delay={200} className="mt-4">
          <p className="flex items-center gap-3 rounded-2xl bg-white px-5 py-4 text-[0.95rem] text-slate-700 ring-1 ring-brand-100">
            <Clock className="h-5 w-5 text-brand-700" /> <span className="font-semibold">Office hours:</span> {contact.office_hours}
          </p>
        </FadeIn>
      )}

      {location?.is_pinned && (
        <FadeIn delay={240} className="mt-8">
          <div className="overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-sm">
            <div className="relative h-64 sm:h-80">
              <LeafletMap
                center={[location.latitude, location.longitude]}
                zoom={Math.min(location.zoom, 17)}
                basemap={location.default_basemap}
                marker={{ lat: location.latitude, lng: location.longitude, label: businessName }}
                className="h-full w-full"
                ariaLabel={`Map showing ${businessName}`}
              />
            </div>
            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-display text-lg font-semibold text-ink">Find us on the map</p>
                <p className="text-[0.95rem] text-slate-500">Satellite view, street view and step-by-step directions.</p>
              </div>
              <Link to="/location">
                <Button>
                  <Navigation size={16} /> Get directions
                </Button>
              </Link>
            </div>
          </div>
        </FadeIn>
      )}

      <FadeIn delay={280} className="mt-8">
        <div className="rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-50/80 to-white p-6 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-ink">Prefer a quick answer?</h2>
          <p className="mt-2 text-[0.95rem] text-slate-600">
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
