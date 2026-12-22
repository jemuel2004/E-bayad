/** Breadcrumb labels for the nested settings pages. */
export const SETTINGS_SECTION_LABELS: Record<"admin" | "client", Record<string, string>> = {
  admin: {
    "/admin/settings/profile": "My profile",
    "/admin/settings/password": "Password",
    "/admin/settings/display": "Display",
    "/admin/settings/branding": "Branding",
    "/admin/settings/contact": "Contact info",
    "/admin/settings/location": "Location & map",
    "/admin/settings/payments": "Payment methods",
    "/admin/settings/messaging": "Messaging",
    "/admin/settings/email": "Email",
  },
  client: {
    "/client/settings/profile": "My profile",
    "/client/settings/password": "Password",
    "/client/settings/display": "Display",
  },
};
