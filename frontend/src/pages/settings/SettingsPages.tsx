import { CreditCard, KeyRound, Mail, MapPinned, MessageCircle, Palette, PhoneCall, Type, UserRound } from "lucide-react";
import { SettingsShell, type SettingsNavGroup } from "../../components/settings/SettingsShell";

const ACCOUNT_ITEMS = {
  profile: { to: "profile", label: "My profile", hint: "Photo, name and details", icon: UserRound, tone: "bg-brand-50 text-brand-700" },
  password: { to: "password", label: "Password", hint: "Sign-in security", icon: KeyRound, tone: "bg-amber-50 text-amber-600" },
  display: { to: "display", label: "Display", hint: "Text size", icon: Type, tone: "bg-sky-50 text-sky-600" },
};

const ADMIN_GROUPS: SettingsNavGroup[] = [
  { label: "Account", items: [ACCOUNT_ITEMS.profile, ACCOUNT_ITEMS.password, ACCOUNT_ITEMS.display] },
  {
    label: "Boarding house",
    items: [
      { to: "branding", label: "Branding", hint: "Logo", icon: Palette, tone: "bg-rose-50 text-rose-500" },
      { to: "contact", label: "Contact info", hint: "Phone, email, address", icon: PhoneCall, tone: "bg-emerald-50 text-emerald-600" },
      { to: "location", label: "Location & map", hint: "Map pin and directions", icon: MapPinned, tone: "bg-teal-50 text-teal-600" },
      { to: "payments", label: "Payment methods", hint: "GCash, Maya, bank, fees", icon: CreditCard, tone: "bg-violet-50 text-violet-600" },
      { to: "messaging", label: "Messaging", hint: "Chat rules and calls", icon: MessageCircle, tone: "bg-sky-50 text-sky-600" },
      { to: "email", label: "Email", hint: "Login details for new tenants", icon: Mail, tone: "bg-indigo-50 text-indigo-600" },
    ],
  },
];

const CLIENT_GROUPS: SettingsNavGroup[] = [
  { label: "Account", items: [ACCOUNT_ITEMS.profile, ACCOUNT_ITEMS.password, ACCOUNT_ITEMS.display] },
];

export function AdminSettings() {
  return (
    <SettingsShell
      basePath="/admin/settings"
      description="Your account and how E-Bayad works for your boarding house."
      groups={ADMIN_GROUPS}
    />
  );
}

export function ClientSettings() {
  return (
    <SettingsShell basePath="/client/settings" description="Your account and display preferences." groups={CLIENT_GROUPS} />
  );
}
