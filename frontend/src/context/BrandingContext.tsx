import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { API_ORIGIN, apiClient } from "../services/apiClient";

const DEFAULT_LOGO = "/ebayad-logo.svg";

interface BrandingContextValue {
  /** Resolved URL ready for <img src> */
  logoSrc: string;
  /** Custom upload path, or null when using the default mark */
  customLogoUrl: string | null;
  isLoading: boolean;
  refreshBranding: () => Promise<void>;
  setCustomLogoUrl: (url: string | null) => void;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

function resolveLogoSrc(customUrl: string | null): string {
  if (!customUrl) return DEFAULT_LOGO;
  if (customUrl.startsWith("http")) return customUrl;
  return `${API_ORIGIN}${customUrl}`;
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [customLogoUrl, setCustomLogoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshBranding = useCallback(async () => {
    try {
      const { data } = await apiClient.get<{ logo_url: string | null }>("/branding");
      setCustomLogoUrl(data.logo_url);
    } catch {
      setCustomLogoUrl(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBranding();
  }, [refreshBranding]);

  const value = useMemo(
    () => ({
      logoSrc: resolveLogoSrc(customLogoUrl),
      customLogoUrl,
      isLoading,
      refreshBranding,
      setCustomLogoUrl,
    }),
    [customLogoUrl, isLoading, refreshBranding],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) {
    throw new Error("useBranding must be used within BrandingProvider");
  }
  return ctx;
}
