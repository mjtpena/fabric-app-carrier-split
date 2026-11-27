# Carrier Split

A daily parcel allocation desk: for each ship day, Carrier Split routes parcels across contracted carriers at the lowest total cost that meets every delivery promise, respects hard caps and a 60% concentration limit, and prices what an extra 1,000 parcels of capacity would be worth.

![Screenshot](apps/carrier-split/docs/screenshot.png)


## This repository

```text
apps/carrier-split/   the app: React + Vite frontend, Rayfin data model (rayfin/), tests, demo walkthrough
shared/         shared package (@x10/shared): data store, sign-in runtime, UI kit, charts
tools/          deploy, seed, SQL and secrets-check scripts
```

Quick start (no Fabric tenant needed, runs in demo mode with sample data):

```bash
npm install
npm run dev
```

## The problem & rules

During peak shipping weeks, parcel volume exceeds the contracted capacity of the cheapest carrier. Routing everything to carrier A until it caps triggers overflow surcharges and dumps a last-minute surge onto carrier B that it cannot deliver on time.

Carrier Split enforces five domain rules (`src/domain/config.ts`, `src/domain/solver.ts`):
1. **Parcel cost:** `(baseRate + peakSurcharge) × (1 + fuelPct)`, plus `overflowSurcharge` for every parcel past the carrier's `softCap` that day.
2. **Transit feasibility:** `shipDay + transitDays` business days (skipping Sundays and configured carrier holidays) must be on or before `promiseBy`.
3. **Min-cost flow allocation:** shipments are grouped by `(zone, service, weight band, promiseBy)` and solved with successive shortest augmenting paths against each carrier's `softCap` and `hardCap`.
4. **Concentration limit:** no carrier takes more than `MAX_SHARE` (60%) of the day's parcels unless other carriers' feasible capacity is exhausted.
5. **Exception pricing:** any shipment with no feasible carrier is priced with both its cheapest late option and the express upgrade that meets the promise, showing the exact cost delta.

## What it looks like

**The Frozen Rivers** is an aerial paper-cut winter landscape in SVG: one river starts at the warehouse headwaters and splits into a cold-hued river per carrier, each as wide as the parcels it carries. Bank ice thickens with cap utilisation, freezing solid at 100% with overflow spilling into a copper surcharge channel, while at-risk parcels drift as warm amber lanterns.

- **Lenses (keys 1–5):** Cost / parcel, Utilisation, Late risk, Share, Zone.
- **View as (key V):** Logistics planner or Shipping lead.
- **Tools:** **Weir** (run & compare allocations, +1,000 cap marginal value), **Rate table**, **Tender board** (manifest CSV & tender status), **Ice report** (utilisation by day), **Upgrade desk** (exception approvals), **About**.
- **Fallbacks:** Full accessible List view (`ViewToggle`), `?nowebgl` and `prefers-reduced-motion` support, and designed light & dark themes.

## Prerequisites

- Microsoft Fabric workspace on a capacity with the Fabric Apps workload enabled and Edit permission.
- Node.js 20+ for local development and deployment.

## Run locally

```bash
# At repo root
npm install

# Demo mode (in-memory store, deterministic seed, persona switcher)
cd apps/carrier-split
npm run dev

# Connected to Fabric via Rayfin local dev
npm run dev:fabric
```

## Deploy

```bash
cd apps/carrier-split
npx rayfin up --workspace-id <your-workspace-id>
```

## Seed

```bash
cd apps/carrier-split
npm run seed:fabric -- --admin-email you@org.com
```

The first persona (`Alex Rivera`, Logistics planner) is seeded as admin. In Fabric mode, pass `--admin-email` to grant admin rights to your account.

## How it works

| Entity | Purpose | Row security |
| --- | --- | --- |
| `Carrier` | Active parcel carriers | Authenticated read; admin write in domain |
| `RateCard` | Zone 1–8 ground/express rates & transit days | Authenticated read; admin write in domain |
| `Commitment` | Daily `softCap`, `hardCap`, `overflowSurcharge` | Authenticated read; admin write in domain |
| `Shipment` | Daily parcels, promises, assigned carrier & cost | Authenticated read/create; exception decisions domain-checked |
| `AllocationRun` | Saved & published daily solver runs | Authenticated read; `claims.sub.eq(item.createdBy)` on create/update/delete; admin in domain |

## Known limits

- Rayfin's policy DSL expresses owner-scoped policies (`claims.sub.eq(item.createdBy)`), while admin-only checks for `Carrier`, `RateCard`, `Commitment`, and exception approvals are enforced in `src/domain/operations.ts`.
- Carrier holiday calendars and peak surcharge windows are configured in `src/domain/config.ts`.

## Later

- Direct EDI/API tender dispatch and live carrier pickup scan ingestion.
- Multi-warehouse origin selection with zone-skipping consolidation.

## Gallery

**Title:** 12 Days of Fabric Apps: Day 3.4 – Carrier Split

**Blurb:** Peak parcel volume freezes the cheapest carrier solid before noon, triggering overflow surcharges and missed delivery promises. Carrier Split models each ship day as a min-cost flow network rendered as four frozen winter rivers splitting from the warehouse headwaters. Drag a carrier's capacity handle to thaw the ice live, compare total spend, value an extra thousand parcels of cap, and approve express upgrades on the Upgrade desk. Built with Microsoft Fabric Apps for AI at Work.

**Tags:** `Partner | 12 Days of Fabric Apps`

## License

MIT. See [LICENSE](LICENSE).
