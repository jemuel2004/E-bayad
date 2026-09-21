import { Link } from "react-router-dom";
import { useBranding } from "../context/BrandingContext";

type BrandLogoProps = {
  to?: string;
  showWordmark?: boolean;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  onDark?: boolean;
  className?: string;
  onClick?: () => void;
  decorative?: boolean;
};

const sizeMap = {
  sm: { mark: "h-8 w-8", word: "text-lg", sub: "text-[10px]" },
  md: { mark: "h-9 w-9", word: "text-xl", sub: "text-xs" },
  lg: { mark: "h-12 w-12 sm:h-14 sm:w-14", word: "text-2xl sm:text-3xl", sub: "text-sm" },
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
        className={`brand-logo-mark relative inline-flex ${s.mark} flex-shrink-0 overflow-hidden rounded-full shadow-sm ring-1 ${
          onDark ? "ring-white/20 shadow-black/30" : "ring-brand-700/15"
        }`}
      >
        <img
          src={logoSrc}
          alt=""
          aria-hidden
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-110 group-hover:rotate-[-3deg] group-active:scale-95"
          draggable={false}
        />
        <span
          className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-white/0 via-white/25 to-white/0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          aria-hidden
        />
      </span>
      {showWordmark && (
        <span className="min-w-0 text-left">
          <span
            className={`block font-display font-bold tracking-tight transition-colors duration-200 ${s.word} ${
              onDark
                ? "text-white drop-shadow-md group-hover:text-brand-100"
                : "text-brand-800 group-hover:text-brand-600"
            }`}
          >
            E-Bayad
          </span>
          {subtitle && (
            <span
              className={`block truncate ${s.sub} ${onDark ? "text-white/70" : "text-slate-500"}`}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </>
  );

  const classes = `group inline-flex items-center gap-2.5 rounded-xl outline-none transition-transform duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${className}`;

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
