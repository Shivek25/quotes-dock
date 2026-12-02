# QuotesDock

Preview-First 60-Second Quote & Job-Proof Page platform built for **US and UK Mobile Car Detailers and Valeters** on a $0/month fixed Cloudflare stack (Astro 5 SSR + Cloudflare Pages/Workers + Cloudflare D1 + zero-card D1 media fallback with drop-in Cloudflare R2 support).

- **Live Production App**: `https://quotes-dock.pages.dev`
- **Living Architecture & Session Handoff**: See [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) for the complete milestone log, production environment details, architecture map, and Cloudflare safety guardrails.

---

## Core Features (Live in Production)

1. **Public Marketing & Interactive Simulator (`/`)**:
   - Obsidian Hydro Studio dark UI with full-viewport backdrop lighting, scroll-progress laser, playable Hero 60-Second Quote Micro-Simulator, dual US (`$`) and UK (`£`) founding vs. standard pricing, OpenGraph link cards, and `#request-preview` inbound intake form.
2. **Dynamic Mobile Quote & Proof Pages (`/p/[slug]`)**:
   - Mobile-first 1-page storefront tailored per detailing business (US `$` / Zip Code and UK `£` / Postcode), adaptive job-proof photo grid (1 to 6 real photos), and truthful review display (`0` hides unverified review badges).
   - Interactive **60-Second Driveway Quote Calculator** (Vehicle Size, Detailing Package, Condition, Add-ons) with server-validated pricing math and rolling price counters.
   - **3-Mode Confirmation Modal**: clean white-labeled customer confirmation in `live` mode, shop-owner software demo modal on public sandboxes, and personalized activation + `#claim-preview` flow on custom outreach previews.
   - **Pre-Seeded Demos**:
     - `/p/apex-gloss-austin` (Austin, TX - US `$` / Zip Code)
     - `/p/velvet-foam-charlotte` (Charlotte, NC - US `$` / Zip Code)
     - `/p/cotswold-valet-uk` (Cheltenham, UK - UK `£` / Postcode)
3. **Private Magic-Link Client Lead Inbox (`/owner/[token]`)**:
   - Zero-password, strictly tenant-isolated mobile inbox (`noindex, nofollow`, rotatable token) built for each paying detailer.
   - Includes 1-tap `Copy Bio Link`, `Text Customer` (pre-filled SMS), `Call`, live animated KPI counters (`New Leads`, `Booked Jobs`, `Total Quotes`), smooth archive transitions, and instant self-service controls for slot availability, base full-detail pricing, and public phone number.
4. **Founder Outreach Studio (`/studio`)**:
   - HMAC-SHA256 cookie auth (`ADMIN_STUDIO_KEY`), inbound claims inbox, scouted candidate staging queue, 60-second prospect creator, full client/pricing/rating/up-to-6-photo editor (`/api/media/upload` + Clear slot), Owner Inbox copy/rotate controls, and human-in-the-loop 2-step permission opener + full-pitch outreach queue.
5. **Instant Zero-Domain Alerts & Lead Scout CLI**:
   - SSRF-safe instant webhook & Google Apps Script HTML email relay (`FOUNDER_WEBHOOK_URL` + `WEBHOOK_SECRET`), optional Resend email support (`RESEND_API_KEY` + verified `RESEND_FROM_EMAIL`), and local CLI discovery via `npm run scout`.

---

## Local Setup & Daily Workflow

```powershell
# 1. Install dependencies
npm install

# 2. Apply local Cloudflare D1 SQLite migrations
npm run db:migrate:local

# 3. Start local dev server (Astro + local Cloudflare D1 proxy)
npm run dev

# 4. Verify TypeScript/Astro diagnostics and production SSR build
npm run check
npm run build

# 5. Run the automated E2E & security regression suite (24 open-mode cases; 32 total with --studio-key)
npm run test:e2e -- --url=http://localhost:4321

# 6. Scout mobile detailers in a target US or UK city
npm run scout -- --city "Austin, TX" --country US
```

Open `http://localhost:4321/` for the landing page and sandbox demos, or `http://localhost:4321/studio` for the Founder Outreach Studio.

---

## Deploying to Cloudflare Pages (`quotes-dock`)

> **Safety Note**: Always target `--project-name=quotes-dock` and D1 database `quotes-dock-db`. Never modify or redeploy any unrelated project on the same Cloudflare account.

```powershell
# 1. Apply any new D1 migrations remotely
npx wrangler d1 migrations apply quotes-dock-db --remote

# 2. Build and deploy strictly to the quotes-dock Pages project
npm run build
npx wrangler pages deploy dist --project-name=quotes-dock --branch=main
```

Production secrets (`ADMIN_STUDIO_KEY`, `IP_HASH_SALT`, `FOUNDER_WEBHOOK_URL`, `WEBHOOK_SECRET`) are managed via `npx wrangler pages secret put <NAME> --project-name=quotes-dock`.

### Automatic Deploy on Push to `main` (GitHub Actions)

`.github/workflows/deploy.yml` automatically runs `npm run check`, `npm run build`, and deploys `dist/` to Cloudflare Pages (`--project-name=quotes-dock --branch=main`) on every push to `main` (or manual workflow dispatch) once `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set in GitHub repository secrets.
