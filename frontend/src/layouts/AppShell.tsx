import {
  Bot,
  CalendarCheck,
  CreditCard,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MapPinned,
  Palette,
  PhoneCall,
  Search,
  Settings as SettingsIcon,
  Type,
  UserPlus,
  UserRound,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AccountMenu } from "../components/AccountMenu";
import { Avatar } from "../components/Avatar";
import { CommandPalette, type CommandItem } from "../components/CommandPalette";
import { CallLayer } from "../components/chat/CallLayer";
import { NotificationToasts } from "../components/notifications/NotificationToasts";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FloatingChatbot } from "../components/FloatingChatbot";
import { PageFade } from "../components/PageFade";
import { Sidebar, type SidebarSection } from "../components/Sidebar";
import { Topbar, type Crumb } from "../components/Topbar";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";
import { NotificationProvider } from "../context/NotificationContext";

interface AppShellProps {
  title: string;
  rootLabel: string;
  rootPath: string;
  sections: SidebarSection[];
  badges?: Record<string, number>;
  topbarExtras?: ReactNode;
  /** Extra breadcrumb labels for nested paths (e.g. settings sections). */
  extraCrumbs?: Record<string, string>;
}

function useCrumbs(
  pathname: string,
  rootLabel: string,
  rootPath: string,
  sections: SidebarSection[],
  extra: Record<string, string>,
): Crumb[] {
  return useMemo(() => {
    const crumbs: Crumb[] = [{ label: rootLabel, to: rootPath }];
    const links = sections.flatMap((s) => s.links).filter((l) => l.to !== rootPath);
    const match = links
      .filter((l) => pathname === l.to || pathname.startsWith(`${l.to}/`))
      .sort((a, b) => b.to.length - a.to.length)[0];
    if (match) {
      crumbs.push({ label: match.label, to: match.to });
      const rest = Object.entries(extra).find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
      if (rest && rest[0] !== match.to) crumbs.push({ label: rest[1] });
    } else if (pathname === rootPath) {
      crumbs.push({ label: "Dashboard" });
    }
    return crumbs;
  }, [pathname, rootLabel, rootPath, sections, extra]);
}

/**
 * Shared frame for the Admin and Client portals: grouped sidebar (drawer on
 * phones), breadcrumb topbar, account menu, logout confirmation and the
 * call layer (so calls ring on any page).
 */
export function AppShell({
  title,
  rootLabel,
  rootPath,
  sections,
  badges,
  topbarExtras,
  extraCrumbs = {},
}: AppShellProps) {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { unreadTotal } = useChat();
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Ctrl/⌘ K opens "Search or jump to…" from anywhere in the portal.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const commands = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = sections.flatMap((section) =>
      section.links.map((link) => ({
        id: `page:${link.to}`,
        label: link.label,
        group: "Pages",
        icon: link.icon,
        to: link.to,
        keywords: section.label ?? "",
      })),
    );
    const isAdmin = rootPath === "/admin";
    const settings: CommandItem[] = [
      { id: "s:profile", label: "My profile", group: "Settings", icon: UserRound, to: `${rootPath}/settings/profile`, keywords: "photo name phone account" },
      { id: "s:password", label: "Change password", group: "Settings", icon: KeyRound, to: `${rootPath}/settings/password`, keywords: "security login" },
      { id: "s:display", label: "Text size", group: "Settings", icon: Type, to: `${rootPath}/settings/display`, keywords: "display font bigger readable" },
      ...(isAdmin
        ? [
            { id: "s:branding", label: "Logo & branding", group: "Settings", icon: Palette, to: "/admin/settings/branding", keywords: "logo brand image" },
            { id: "s:contact", label: "Contact info", group: "Settings", icon: PhoneCall, to: "/admin/settings/contact", keywords: "phone email facebook address owner hours" },
            { id: "s:location", label: "Location & map pin", group: "Settings", icon: MapPinned, to: "/admin/settings/location", keywords: "map pin directions landmarks" },
            { id: "s:payments", label: "Payment methods & QR", group: "Settings", icon: CreditCard, to: "/admin/settings/payments", keywords: "gcash maya bank qr down payment fee" },
            { id: "s:messaging", label: "Messaging rules", group: "Settings", icon: SettingsIcon, to: "/admin/settings/messaging", keywords: "chat calls group" },
            { id: "s:email", label: "Email (login details)", group: "Settings", icon: Mail, to: "/admin/settings/email", keywords: "smtp gmail email test" },
          ]
        : []),
    ];
    const actions: CommandItem[] = isAdmin
      ? [
          { id: "a:review", label: "Review pending reservations", group: "Quick actions", icon: CalendarCheck, to: "/admin/reservations?status=pending", keywords: "approve proof receipt" },
          { id: "a:verify", label: "Verify online payments", group: "Quick actions", icon: Wallet, to: "/admin/payments?tab=verify", keywords: "gcash receipts rent" },
          { id: "a:record", label: "Record a payment", group: "Quick actions", icon: Wallet, to: "/admin/payments", keywords: "cash rent bill" },
          { id: "a:client", label: "Add a walk-in client", group: "Quick actions", icon: UserPlus, to: "/admin/clients", keywords: "tenant new account" },
        ]
      : [
          { id: "a:pay", label: "Pay rent online", group: "Quick actions", icon: Wallet, to: "/client/payments", keywords: "gcash balance bill" },
          { id: "a:history", label: "Payment history", group: "Quick actions", icon: CreditCard, to: "/client/payments?tab=history", keywords: "receipts paid" },
        ];
    return [
      ...actions,
      ...pages,
      ...settings,
      { id: "x:assistant", label: "Ask the assistant", group: "Help", icon: Bot, to: "/ai-assistant", keywords: "chatbot help question ai" },
      { id: "x:site", label: "Public website", group: "Help", icon: Globe, to: "/", keywords: "home rooms location" },
    ];
  }, [sections, rootPath]);

  const crumbs = useCrumbs(pathname, rootLabel, rootPath, sections, extraCrumbs);
  const isMessages = pathname.includes("/messages");
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  const allBadges = useMemo(() => ({ messages: unreadTotal, ...badges }), [badges, unreadTotal]);

  async function handleConfirmLogout() {
    setIsLoggingOut(true);
    await logout();
    setIsLoggingOut(false);
    setConfirmingLogout(false);
    navigate("/login");
  }

  return (
    // The messenger fills exactly one screen (it scrolls inside its panes);
    // every other page grows with its content.
    <NotificationProvider>
    <div className={`flex bg-sand ${isMessages ? "h-[100dvh] overflow-hidden" : "min-h-screen"}`}>
      <Sidebar
        title={title}
        sections={sections}
        badges={allBadges}
        logoTo="/"
        mobileOpen={mobileOpen}
        onMobileClose={closeMobile}
        onSearch={() => setPaletteOpen(true)}
        footer={(collapsed) =>
          collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Link to={`${rootPath}/settings/profile`} title={user?.name} className="rounded-full ring-2 ring-transparent transition hover:ring-brand-200">
                <Avatar name={user?.name ?? "?"} avatarUrl={user?.avatar_url} size="sm" />
              </Link>
              <Link to="/" title="Public site" aria-label="Public site" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-brand-50 hover:text-brand-700">
                <Globe className="h-[1.1rem] w-[1.1rem]" />
              </Link>
              <button type="button" onClick={() => setConfirmingLogout(true)} title="Log out" aria-label="Log out" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700">
                <LogOut className="h-[1.1rem] w-[1.1rem]" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-200/70">
              <Link to={`${rootPath}/settings/profile`} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-white">
                <Avatar name={user?.name ?? "?"} avatarUrl={user?.avatar_url} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">{user?.name}</span>
                  <span className="block truncate text-xs text-slate-500">{rootPath === "/admin" ? "Administrator" : "Tenant"}</span>
                </span>
              </Link>
              <Link to="/" title="Public site" aria-label="Public site" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white hover:text-brand-700">
                <Globe className="h-[1.1rem] w-[1.1rem]" />
              </Link>
              <button type="button" onClick={() => setConfirmingLogout(true)} title="Log out" aria-label="Log out" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700">
                <LogOut className="h-[1.1rem] w-[1.1rem]" />
              </button>
            </div>
          )
        }
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Topbar
          crumbs={crumbs}
          onMenuClick={() => setMobileOpen(true)}
          right={
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="Search pages and actions"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 lg:hidden"
              >
                <Search className="h-5 w-5" />
              </button>
              {topbarExtras}
              <AccountMenu onLogoutClick={() => setConfirmingLogout(true)} />
            </div>
          }
        />
        {isMessages ? (
          // The messenger manages its own scrolling and fills the screen.
          <main className="min-h-0 flex-1">
            <Outlet />
          </main>
        ) : (
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-7xl">
              <PageFade>
                <Outlet />
              </PageFade>
            </div>
          </main>
        )}
      </div>

      <CallLayer />
      <NotificationToasts />
      <FloatingChatbot hiddenOn={["/messages"]} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={commands} />

      <ConfirmDialog
        open={confirmingLogout}
        title="Log out"
        message="Are you sure you want to log out?"
        confirmLabel="Log out"
        isConfirming={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmingLogout(false)}
      />
    </div>
    </NotificationProvider>
  );
}
