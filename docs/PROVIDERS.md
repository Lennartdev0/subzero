# Provider catalog and price data

The catalog lives in [`packages/core/src/catalog.ts`](../packages/core/src/catalog.ts). Each provider has a
name, category, brand colour, website, optional cancellation link, plan names and comparable services.

## Why there are no prices (yet)

SUBZERO never shows a price it cannot source. Subscription prices change often and differ by region,
and there is no free, open, reliable price API. So the catalog ships **without prices**:

- When you add a subscription you enter the price from your invoice or account. It is stored with
  a source (default `manual`) and the date, and every later change is kept in the price history.
- "Cheaper alternatives" in Smart Savings only appear for plans that have a sourced catalog price.
  Until someone contributes prices, the section says so instead of guessing.

## Adding a verified price

Add an entry to the plan's `prices` array:

```ts
monthly("Premium Individual", [
  { amountCents: 1099, currency: "EUR", region: "DE", source: "https://www.spotify.com/de/premium/", checkedOn: "2026-12-01" },
]),
```

Requirements: the provider's own public price page as `source`, the date you checked it, one entry
per region/currency. Open a PR (or the "Provider or price data" issue form).

## Logos

Brand logos come from [Simple Icons](https://simpleicons.org) (CC0-1.0). Only the icons the catalog
uses are copied into `apps/desktop/src/lib/brand-icons.json` by `npm run icons:brands -w @subzero/desktop`.
Brand names and logos are trademarks of their owners and are shown only to identify the service.
Providers without a Simple Icons logo get a generated monogram. Users can set their own image per subscription.
