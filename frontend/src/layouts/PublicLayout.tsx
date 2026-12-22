import { Mail, MapPin, Phone } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BrandLogo } from "../components/BrandLogo";
import { FloatingChatbot } from "../components/FloatingChatbot";
import { Navbar } from "../components/Navbar";
import { PageFade } from "../components/PageFade";
import { useAuth } from "../context/AuthContext";
import { NotificationProvider } from "../context/NotificationContext";
import { useBusinessName, useSiteSettings } from "../context/SiteSettingsContext";
import { phoneHref } from "../services/siteSettingsService";

const EXPLORE = [
  { to: "/rooms", label: "Rooms" },
  { to: "/location", label: "Location & directions" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

export function PublicLayout() {
  const { pathname } = useLocation();
  const isHome = pathname === "/";
  const { settings } = useSiteSettings();
  const businessName = useBusinessName();
  const contact = settings?.contact;
  const { user } = useAuth();

  return (
    <NotificationProvider enabled={Boolean(user)}>
    <div className="flex min-h-screen flex-col bg-sand">
      <Navbar />
      <main
        className={
          isHome
            ? "w-full flex-1"
            : "mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-6 sm:py-10"
        }
      >
        <PageFade>
          <Outlet />
        </PageFade>
      </main>
      <footer className="border-t border-brand-100/80 bg-gradient-to-b from-white to-mist/60">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1.2fr]">
          <div>
            <BrandLogo to="/" size="md" subtitle={businessName} />
            <p className="mt-3 max-w-xs text-[0.95rem] text-slate-600">
              Rooms, reservations and rent payments for {businessName}, all online.
            </p>
          </div>
          <nav aria-label="Footer">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Explore</p>
            <ul className="mt-3 space-y-2">
              {EXPLORE.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="text-[0.95rem] text-slate-600 hover:text-brand-700">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {(contact?.phone || contact?.email || contact?.address) && (
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Contact</p>
              <ul className="mt-3 space-y-2 text-[0.95rem] text-slate-600">
                {contact?.phone && (
                  <li>
                    <a href={phoneHref(contact.phone)} className="inline-flex items-center gap-2 hover:text-brand-700">
                      <Phone className="h-4 w-4 text-brand-600" /> {contact.phone}
                    </a>
                  </li>
                )}
                {contact?.email && (
                  <li>
                    <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 break-all hover:text-brand-700">
                      <Mail className="h-4 w-4 flex-shrink-0 text-brand-600" /> {contact.email}
                    </a>
                  </li>
                )}
                {contact?.address && (
                  <li>
                    <Link to="/location" className="inline-flex items-start gap-2 hover:text-brand-700">
                      <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-600" /> {contact.address}
                    </Link>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
        <div className="border-t border-brand-100/80 py-4 text-center text-sm text-slate-500">
          © {new Date().getFullYear()} {businessName}. All rights reserved.
        </div>
      </footer>
      <FloatingChatbot />
    </div>
    </NotificationProvider>
  );
}
