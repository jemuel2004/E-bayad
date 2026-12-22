import { Link } from "react-router-dom";
import { useBranding } from "../context/BrandingContext";

type BrandLogoProps = {
  to?: string;
  showWordmark?: boolean;
  /** Small line under the name, e.g. the business name or "Admin Panel". */
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  onDark?: boolean;
  className?: string;
  onClick?: () => void;
  decorative?: boolean;
};

// Mark and wordmark are sized together so the lockup always looks balanced.
const sizeMap = {
  sm: { mark: "h-10 w-10", ring: "ring-2", word: "text-[1.3rem]", sub: "text-[0.62rem]", gap: "gap-2.5" },
  md: { mark: "h-12 w-12", ring: "ring-[3px]", word: "text-[1.55rem]", sub: "text-[0.66rem]", gap: "gap-3" },
  lg: { mark: "h-14 w-14 sm:h-16 sm:w-16", ring: "ring-4", word: "text-3xl sm:text-4xl", sub: "text-xs sm:text-sm", gap: "gap-3.5" },
} as const;

export function BrandLogo({
  to = "/",
  showWordmark = true,
  subtitle,
  size = "md",
  onDark = false,
  className = "",
  onClick,
  decorative = false,
}: BrandLogoProps) {
  const { logoSrc } = useBranding();
  const s = sizeMap[size];

  const inner = (
    <>
      <span
        className={`brand-logo-mark relative inline-flex ${s.mark} flex-shrink-0 overflow-hidden rounded-full bg-white ${s.ring} ${
          onDark ? "shadow-lg shadow-black/30 ring-white/40" : "shadow-md shadow-brand-900/15 ring-white"
        } outline outline-1 ${onDark ? "outline-white/10" : "outline-brand-700/15"}`}
      >
        <img
          src={logoSrc}
          alt=""
          aria-hidden
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-110 group-hover:rotate-[-4deg] group-active:scale-95"
          draggable={false}
        />
        <span
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/45 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
          aria-hidden
        />
      </span>
      {showWordmark && (
        <span className="min-w-0 text-left leading-none">
          <span
            className={`block font-display font-extrabold tracking-[-0.02em] transition-colors duration-200 ${s.word} ${
              onDark ? "text-white drop-shadow-md" : "text-brand-800 group-hover:text-brand-700"
            }`}
          >
            E<span className={onDark ? "text-brand-200" : "text-brand-500"}>-</span>Bayad
          </span>
          {subtitle && (
            <span
              className={`mt-1 block truncate font-semibold uppercase tracking-[0.16em] ${s.sub} ${
                onDark ? "text-white/70" : "text-slate-500"
              }`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </>
  );

  const classes = `group inline-flex items-center ${s.gap} rounded-2xl outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${className}`;

  if (decorative) {
    return (
      <span className={classes} aria-label="E-Bayad">
        {inner}
      </span>
    );
  }

  return (
    <Link to={to} onClick={onClick} className={classes} aria-label="E-Bayad home">
      {inner}
    </Link>
  );
}
