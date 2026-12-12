import type { Category, IntervalUnit } from "./types";

/**
 * Built-in provider catalog. It deliberately ships WITHOUT prices: prices change often and
 * differ by region, and SUBZERO never shows a price it cannot source. A plan price may only be
 * added with a public source URL and the date it was checked (see docs/PROVIDERS.md).
 */
export interface CatalogPrice {
  amountCents: number;
  currency: string;
  region: string;
  source: string;
  checkedOn: string;
}

export interface CatalogPlan {
  name: string;
  intervalUnit: IntervalUnit;
  intervalCount: number;
  prices: CatalogPrice[];
}

export interface Provider {
  id: string;
  name: string;
  category: Category;
  color: string;
  website: string;
  cancelUrl?: string;
  /** Simple Icons slug for the logo, if the icon set has one. */
  icon?: string;
  aliases?: string[];
  plans: CatalogPlan[];
  /** Comparable services in the same space (not a claim that they are cheaper). */
  alternatives: string[];
}

const monthly = (name: string, prices: CatalogPrice[] = []): CatalogPlan => ({ name, intervalUnit: "month", intervalCount: 1, prices });
const yearly = (name: string, prices: CatalogPrice[] = []): CatalogPlan => ({ name, intervalUnit: "year", intervalCount: 1, prices });

export const PROVIDERS: Provider[] = [
  { id: "netflix", name: "Netflix", category: "entertainment", color: "#E50914", website: "https://www.netflix.com", cancelUrl: "https://www.netflix.com/cancelplan", icon: "netflix", plans: [monthly("Standard mit Werbung"), monthly("Standard"), monthly("Premium")], alternatives: ["disney-plus", "amazon-prime", "wow", "rtl-plus"] },
  { id: "spotify", name: "Spotify", category: "music", color: "#1DB954", website: "https://www.spotify.com", cancelUrl: "https://www.spotify.com/account/subscription/", icon: "spotify", plans: [monthly("Individual"), monthly("Duo"), monthly("Family"), monthly("Student")], alternatives: ["apple-music", "youtube-music", "deezer", "tidal", "amazon-music"] },
  { id: "disney-plus", name: "Disney+", category: "entertainment", color: "#113CCF", website: "https://www.disneyplus.com", cancelUrl: "https://www.disneyplus.com/account", aliases: ["disney plus", "disney"], plans: [monthly("Standard mit Werbung"), monthly("Standard"), monthly("Premium"), yearly("Premium (jährlich)")], alternatives: ["netflix", "amazon-prime", "wow"] },
  { id: "amazon-prime", name: "Amazon Prime", category: "entertainment", color: "#00A8E1", website: "https://www.amazon.de/prime", cancelUrl: "https://www.amazon.de/mc", aliases: ["prime video", "amazon"], plans: [monthly("Prime monatlich"), yearly("Prime jährlich")], alternatives: ["netflix", "disney-plus"] },
  { id: "youtube-premium", name: "YouTube Premium", category: "entertainment", color: "#FF0000", website: "https://www.youtube.com/premium", cancelUrl: "https://www.youtube.com/paid_memberships", icon: "youtube", aliases: ["youtube"], plans: [monthly("Individual"), monthly("Family"), monthly("Student")], alternatives: ["youtube-music", "spotify"] },
  { id: "youtube-music", name: "YouTube Music", category: "music", color: "#FF0000", website: "https://music.youtube.com", cancelUrl: "https://www.youtube.com/paid_memberships", icon: "youtubemusic", plans: [monthly("Individual")], alternatives: ["spotify", "apple-music", "deezer"] },
  { id: "apple-music", name: "Apple Music", category: "music", color: "#FA243C", website: "https://www.apple.com/apple-music/", cancelUrl: "https://support.apple.com/118428", icon: "applemusic", plans: [monthly("Individual"), monthly("Family"), monthly("Student")], alternatives: ["spotify", "youtube-music", "deezer", "tidal"] },
  { id: "adobe-cc", name: "Adobe Creative Cloud", category: "software", color: "#DA1F26", website: "https://www.adobe.com/creativecloud.html", cancelUrl: "https://account.adobe.com/plans", aliases: ["adobe", "photoshop", "creative cloud"], plans: [monthly("Alle Apps"), monthly("Einzelprodukt"), monthly("Fotografie")], alternatives: ["affinity", "canva"] },
  { id: "microsoft-365", name: "Microsoft 365", category: "productivity", color: "#D83B01", website: "https://www.microsoft.com/microsoft-365", cancelUrl: "https://account.microsoft.com/services", aliases: ["office", "office 365"], plans: [monthly("Single"), monthly("Family"), yearly("Single (jährlich)"), yearly("Family (jährlich)")], alternatives: ["google-one"] },
  { id: "google-one", name: "Google One", category: "cloud", color: "#4285F4", website: "https://one.google.com", cancelUrl: "https://one.google.com/settings", icon: "google", aliases: ["google drive"], plans: [monthly("100 GB"), monthly("2 TB"), yearly("100 GB (jährlich)"), yearly("2 TB (jährlich)")], alternatives: ["icloud", "dropbox", "onedrive"] },
  { id: "icloud", name: "iCloud+", category: "cloud", color: "#3693F3", website: "https://www.icloud.com", cancelUrl: "https://support.apple.com/108047", icon: "icloud", aliases: ["icloud plus", "apple icloud"], plans: [monthly("50 GB"), monthly("200 GB"), monthly("2 TB")], alternatives: ["google-one", "dropbox", "onedrive"] },
  { id: "chatgpt", name: "ChatGPT", category: "ai", color: "#10A37F", website: "https://chatgpt.com", aliases: ["openai", "chatgpt plus"], plans: [monthly("Plus"), monthly("Pro")], alternatives: ["claude", "gemini"] },
  { id: "claude", name: "Claude", category: "ai", color: "#D97757", website: "https://claude.ai", cancelUrl: "https://claude.ai/settings/billing", icon: "claude", aliases: ["anthropic", "claude pro"], plans: [monthly("Pro"), yearly("Pro (jährlich)"), monthly("Max")], alternatives: ["chatgpt", "gemini"] },
  { id: "gemini", name: "Google Gemini", category: "ai", color: "#8E75B2", website: "https://gemini.google.com", cancelUrl: "https://one.google.com/settings", icon: "googlegemini", aliases: ["gemini advanced", "google ai pro"], plans: [monthly("AI Pro")], alternatives: ["chatgpt", "claude"] },
  { id: "dropbox", name: "Dropbox", category: "cloud", color: "#0061FF", website: "https://www.dropbox.com", cancelUrl: "https://www.dropbox.com/account/plan", icon: "dropbox", plans: [monthly("Plus"), yearly("Plus (jährlich)"), monthly("Essentials")], alternatives: ["google-one", "icloud", "onedrive"] },
  { id: "onedrive", name: "OneDrive Standalone", category: "cloud", color: "#0078D4", website: "https://www.microsoft.com/microsoft-365/onedrive", cancelUrl: "https://account.microsoft.com/services", plans: [monthly("100 GB")], alternatives: ["google-one", "icloud", "dropbox"] },
  { id: "playstation-plus", name: "PlayStation Plus", category: "gaming", color: "#0070D1", website: "https://www.playstation.com/ps-plus/", icon: "playstation", aliases: ["ps plus", "psn"], plans: [monthly("Essential"), monthly("Extra"), monthly("Premium"), yearly("Essential (jährlich)")], alternatives: ["xbox-game-pass"] },
  { id: "xbox-game-pass", name: "Xbox Game Pass", category: "gaming", color: "#107C10", website: "https://www.xbox.com/xbox-game-pass", cancelUrl: "https://account.microsoft.com/services", aliases: ["game pass"], plans: [monthly("Core"), monthly("Standard"), monthly("Ultimate"), monthly("PC Game Pass")], alternatives: ["playstation-plus"] },
  { id: "nintendo-switch-online", name: "Nintendo Switch Online", category: "gaming", color: "#E60012", website: "https://www.nintendo.com/switch/online/", plans: [yearly("Einzelmitgliedschaft"), yearly("Familienmitgliedschaft")], alternatives: [] },
  { id: "crunchyroll", name: "Crunchyroll", category: "entertainment", color: "#F47521", website: "https://www.crunchyroll.com", icon: "crunchyroll", plans: [monthly("Fan"), monthly("Mega Fan")], alternatives: ["netflix"] },
  { id: "canva", name: "Canva", category: "productivity", color: "#00C4CC", website: "https://www.canva.com", plans: [monthly("Pro"), yearly("Pro (jährlich)")], alternatives: ["adobe-cc"] },
  { id: "deezer", name: "Deezer", category: "music", color: "#A238FF", website: "https://www.deezer.com", icon: "deezer", plans: [monthly("Premium"), monthly("Family")], alternatives: ["spotify", "apple-music", "tidal"] },
  { id: "tidal", name: "TIDAL", category: "music", color: "#000000", website: "https://tidal.com", icon: "tidal", plans: [monthly("Individual"), monthly("Family")], alternatives: ["spotify", "apple-music", "deezer"] },
  { id: "amazon-music", name: "Amazon Music Unlimited", category: "music", color: "#25D1DA", website: "https://www.amazon.de/music/unlimited", cancelUrl: "https://www.amazon.de/music/settings", aliases: ["amazon music"], plans: [monthly("Individual"), monthly("Family")], alternatives: ["spotify", "apple-music", "deezer"] },
  { id: "wow", name: "WOW", category: "entertainment", color: "#5F2EEA", website: "https://www.wowtv.de", aliases: ["sky wow"], plans: [monthly("Serien"), monthly("Filme & Serien"), monthly("Live-Sport")], alternatives: ["netflix", "disney-plus"] },
  { id: "rtl-plus", name: "RTL+", category: "entertainment", color: "#F21C0A", website: "https://plus.rtl.de", plans: [monthly("Basic"), monthly("Premium"), monthly("Max")], alternatives: ["netflix", "joyn"] },
  { id: "joyn", name: "Joyn PLUS+", category: "entertainment", color: "#1D1D1B", website: "https://www.joyn.de", plans: [monthly("PLUS+")], alternatives: ["rtl-plus"] },
  { id: "dazn", name: "DAZN", category: "entertainment", color: "#F8FC00", website: "https://www.dazn.com", icon: "dazn", plans: [monthly("Standard"), yearly("Standard (jährlich)")], alternatives: ["wow"] },
  { id: "audible", name: "Audible", category: "entertainment", color: "#F8991C", website: "https://www.audible.de", icon: "audible", plans: [monthly("Abo")], alternatives: ["spotify"] },
  { id: "github-copilot", name: "GitHub Copilot", category: "ai", color: "#181717", website: "https://github.com/features/copilot", icon: "githubcopilot", plans: [monthly("Pro"), yearly("Pro (jährlich)")], alternatives: [] },
  { id: "notion", name: "Notion", category: "productivity", color: "#000000", website: "https://www.notion.so", icon: "notion", plans: [monthly("Plus"), yearly("Plus (jährlich)")], alternatives: [] },
  { id: "nordvpn", name: "NordVPN", category: "software", color: "#4687FF", website: "https://nordvpn.com", icon: "nordvpn", plans: [monthly("Basic"), yearly("Basic (jährlich)")], alternatives: [] },
  { id: "1password", name: "1Password", category: "software", color: "#0094F5", website: "https://1password.com", icon: "1password", plans: [monthly("Individual"), monthly("Families")], alternatives: ["bitwarden"] },
  { id: "bitwarden", name: "Bitwarden", category: "software", color: "#175DDC", website: "https://bitwarden.com", icon: "bitwarden", plans: [yearly("Premium"), yearly("Families")], alternatives: ["1password"] },
  { id: "affinity", name: "Affinity", category: "software", color: "#222324", website: "https://www.affinity.studio", plans: [], alternatives: ["adobe-cc"] },
];

export function getProvider(id: string | null | undefined): Provider | undefined {
  return id ? PROVIDERS.find((p) => p.id === id) : undefined;
}

/** Ranked fuzzy search over names and aliases. */
export function searchProviders(query: string, limit = 8): Provider[] {
  const q = normalize(query);
  if (!q) return PROVIDERS.slice(0, limit);
  const scored = PROVIDERS.map((p) => {
    const names = [p.name, ...(p.aliases ?? [])].map(normalize);
    let score = 0;
    for (const n of names) {
      if (n === q) score = Math.max(score, 100);
      else if (n.startsWith(q)) score = Math.max(score, 80);
      else if (n.split(" ").some((w) => w.startsWith(q))) score = Math.max(score, 60);
      else if (n.includes(q)) score = Math.max(score, 40);
      else if (isSubsequence(q, n)) score = Math.max(score, 10);
    }
    return { p, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((s) => s.p);
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/\+/g, " plus").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

function isSubsequence(q: string, s: string): boolean {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
}

/** Latest sourced price for a plan in a region, if the catalog has one. */
export function catalogPrice(plan: CatalogPlan, region: string, currency: string): CatalogPrice | undefined {
  return plan.prices
    .filter((p) => p.region === region && p.currency === currency)
    .sort((a, b) => (a.checkedOn < b.checkedOn ? 1 : -1))[0];
}
