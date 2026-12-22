import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getPublicSiteSettings, type PublicSiteSettings } from "../services/siteSettingsService";

interface SiteSettingsContextValue {
  /** null until loaded (or if the API is unreachable). */
  settings: PublicSiteSettings | null;
  isLoading: boolean;
  refresh: () => Promise<void>;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue | undefined>(undefined);

/**
 * The boarding house's public details (contact info, map pin, pay-to
 * details), editable by the Admin in Settings. Loaded once and shared, so
 * the Contact page, footer, location page, chatbot and payment forms all
 * show the same, current values - nothing is hardcoded in the frontend.
 */
export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<PublicSiteSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setSettings(await getPublicSiteSettings());
    } catch {
      // Keep whatever we had; pages show neutral fallbacks.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ settings, isLoading, refresh }), [settings, isLoading, refresh]);
  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>;
}

export function useSiteSettings(): SiteSettingsContextValue {
  const ctx = useContext(SiteSettingsContext);
  if (!ctx) throw new Error("useSiteSettings must be used within SiteSettingsProvider");
  return ctx;
}

export function useBusinessName(): string {
  const { settings } = useSiteSettings();
  return settings?.contact.business_name || "E-Bayad Boarding House";
}
