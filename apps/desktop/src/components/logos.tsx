import { getProvider, type Subscription } from "@subzero/core";
import icons from "../lib/brand-icons.json";
import { cn } from "./ui";

const BRAND = icons as Record<string, { title: string; path: string; hex: string }>;

/** The SUBZERO mark: an ice-crystal hexagon around an "S". */
export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id="sz-g" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A5F3FC" />
          <stop offset="0.55" stopColor="#22D3EE" />
          <stop offset="1" stopColor="#0891B2" />
        </linearGradient>
      </defs>
      <path d="M32 7 54 19.5v25L32 57 10 44.5v-25L32 7Z" stroke="url(#sz-g)" strokeWidth="3.2" strokeLinejoin="round" />
      <path
        d="M41 24.5c-2-2.3-5.2-3.5-8.9-3.5-5.4 0-9.1 2.7-9.1 6.6 0 8.6 18 4.4 18 12.4 0 3.8-3.9 6.5-9.4 6.5-4 0-7.5-1.4-9.6-4"
        stroke="url(#sz-g)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <BrandMark size={26} />
      <span className="text-[15px] font-semibold tracking-[0.18em]">SUBZERO</span>
    </div>
  );
}

/** Logo for a subscription: custom image > Simple Icons brand logo > coloured monogram. */
export function ProviderLogo({
  sub,
  providerId,
  name,
  size = 40,
  className,
}: {
  sub?: Pick<Subscription, "providerId" | "name" | "logo" | "color">;
  providerId?: string;
  name?: string;
  size?: number;
  className?: string;
}) {
  const provider = getProvider(sub?.providerId ?? providerId);
  const label = sub?.name ?? name ?? provider?.name ?? "?";
  const color = sub?.color ?? provider?.color ?? "#3f3f46";
  const icon = provider?.icon ? BRAND[provider.icon] : undefined;
  const style = { width: size, height: size, borderRadius: size * 0.28 };

  if (sub?.logo) {
    return <img src={sub.logo} alt="" style={style} className={cn("shrink-0 border border-border object-cover", className)} />;
  }
  if (icon) {
    // Dark logos (e.g. black brand colours) get a light tile so they stay visible.
    const dark = isDark(icon.hex);
    return (
      <div style={{ ...style, background: dark ? "#f4f4f5" : `${icon.hex}1f`, borderColor: `${icon.hex}40` }} className={cn("flex shrink-0 items-center justify-center border", className)} aria-hidden>
        <svg viewBox="0 0 24 24" width={size * 0.52} height={size * 0.52} fill={dark ? "#09090b" : icon.hex}>
          <path d={icon.path} />
        </svg>
      </div>
    );
  }
  const initials = label
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div
      style={{ ...style, background: `linear-gradient(135deg, ${color}, ${shade(color)})`, fontSize: size * 0.36 }}
      className={cn("flex shrink-0 items-center justify-center font-semibold text-white shadow-inner", className)}
      aria-hidden
    >
      {initials || "?"}
    </div>
  );
}

function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 35;
}

function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.55)).toString(16).padStart(2, "0");
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}
