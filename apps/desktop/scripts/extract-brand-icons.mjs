// Copies only the logos the provider catalog uses out of Simple Icons (CC0) into a small JSON file,
// so the app ships a few KB instead of the whole icon set. Re-run after editing the catalog.
import { readFileSync, writeFileSync } from "node:fs";
import * as si from "simple-icons";

const catalog = readFileSync(new URL("../../../packages/core/src/catalog.ts", import.meta.url), "utf8");
const slugs = [...catalog.matchAll(/icon: "([a-z0-9]+)"/g)].map((m) => m[1]);
const bySlug = Object.fromEntries(Object.values(si).filter((i) => i && i.slug).map((i) => [i.slug, i]));
const out = {};
for (const slug of slugs) {
  const icon = bySlug[slug];
  if (!icon) throw new Error(`Simple Icons has no "${slug}"`);
  out[slug] = { title: icon.title, path: icon.path, hex: `#${icon.hex}` };
}
writeFileSync(new URL("../src/lib/brand-icons.json", import.meta.url), JSON.stringify(out));
console.log(`Wrote ${Object.keys(out).length} icons`);
