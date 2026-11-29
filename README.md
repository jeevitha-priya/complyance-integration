# Complyance Integration — HubSpot ⇄ Zoho Books

A web application that connects a Sales CRM (**HubSpot**) with accounting software (**Zoho Books**).

* **Sales** closes a deal in HubSpot → the app creates the **customer**, **sales order** and **milestone invoices** in Zoho Books.
* **Finance** records a payment in Zoho Books → the app writes the **payment status back to HubSpot**.
* **Admin** watches everything on the dashboard (deals, customers, invoices, collections, API logs, failures).

**Stack:** React (Vite) · Node.js · Express · MongoDB (Mongoose) · HubSpot CRM API · Zoho Books API

---

## How it works

```
HubSpot deal → Closed Won
      │  webhook (instant)  +  poller every 10 min (safety net)
      ▼
 syncService.syncDeal(dealId)            ← one lock per deal, retried with back-off
   1. fetch deal + contacts + company + line items from HubSpot
   2. customer      match in Zoho by email / name → link, create, or send to human review
   3. products      HubSpot product → Zoho item (ProductMapping), or one line for the deal amount
   4. sales order   created once (reference HS-<dealId>)
   5. invoices      one per milestone (reference HS-<dealId>-M<n>), split in whole cents
   6. write-back    zoho_* properties on the HubSpot deal
      ▼
Finance records payment in Zoho Books
      │  reconciliation job every 15 min (or "Pull payments" button)
      ▼
 paymentService reads each open invoice (balance, status, payments)
 → reconciliationService recomputes totals → updates HubSpot deal + adds a timeline note
```

### Design decisions worth knowing

| Concern | What the app does |
|---|---|
| **No duplicates** | Every step is idempotent: MongoDB unique keys (`deal+milestone`), a DB lock per deal, and a Zoho search by `reference_number` before every create. Retrying a half-finished sync is always safe. |
| **Money** | Calculated in integer cents. The last milestone absorbs rounding, so invoices always add up to the deal amount exactly. |
| **Customer matching** | Exactly one clean match → linked automatically. Several matches, or an email match whose name differs → **parked for human review** on the Customers page (the deal shows `needs review` and resumes after you decide). Nothing → created in Zoho. |
| **Failures** | Retryable errors (network, 429, 5xx, token expiry) retry automatically with exponential back-off (2, 4, 8… min, max `MAX_SYNC_ATTEMPTS`). Non-retryable errors (validation, Zoho rejection) stop at once and wait for a human on **Failed Sync**. |
| **Observability** | Every HubSpot/Zoho call is logged to MongoDB with timing, linked deal, and payload (tokens redacted), kept 30 days. |
| **Safe polling** | The poller only pulls deals closed on/after `HUBSPOT_SYNC_FROM`, so connecting a portal with years of history will not flood Zoho. Polling is **off until you set it**. |
| **Reconciliation** | The deal's invoiced total is compared with the deal amount; drift is flagged on the deal. HubSpot is only updated when values actually changed. |

---

## Setup

### 1. Prerequisites
Node.js 18.11+, MongoDB (local or Atlas), a HubSpot account, a Zoho Books account.

### 2. HubSpot
1. **Settings → Integrations → Private Apps → Create** with scopes:
   `crm.objects.deals.read`, `crm.objects.deals.write`, `crm.objects.contacts.read`, `crm.objects.companies.read`, `crm.objects.line_items.read`, `crm.schemas.deals.read`, `crm.schemas.deals.write`
2. Copy the access token into `HUBSPOT_ACCESS_TOKEN`.
3. Note your Closed-Won stage's internal id (default pipeline: `closedwon`) → `HUBSPOT_WON_STAGE`.
4. After first start, press **Settings → Create HubSpot deal properties**. This creates `zoho_sync_status`, `zoho_sales_order_number`, `zoho_total_invoiced`, `zoho_total_collected`, `zoho_outstanding_amount`, `zoho_payment_status` and the optional `milestone_plan`.

> Payment timeline notes are best-effort; if your token cannot create notes, payments still sync.

### 3. Zoho Books
1. Open <https://api-console.zoho.com> (use your region's domain) → **Add Client → Self Client**. Copy the Client ID and Secret.
2. Generate a grant code with scope `ZohoBooks.fullaccess.all` (10-minute validity), then exchange it **once**:
   ```bash
   curl -X POST "https://accounts.zoho.com/oauth/v2/token" \
     -d "grant_type=authorization_code" -d "client_id=<ID>" -d "client_secret=<SECRET>" -d "code=<GRANT_CODE>"
   ```
   Put the returned `refresh_token` in `ZOHO_REFRESH_TOKEN` (the app mints access tokens itself).
3. Organization id: Zoho Books → **Settings → Organization Profile** → `ZOHO_ORG_ID`.
4. Set the correct data centre:

   | Region | `ZOHO_ACCOUNTS_URL` | `ZOHO_API_URL` |
   |---|---|---|
   | US | `https://accounts.zoho.com` | `https://www.zohoapis.com/books/v3` |
   | India | `https://accounts.zoho.in` | `https://www.zohoapis.in/books/v3` |
   | EU | `https://accounts.zoho.eu` | `https://www.zohoapis.eu/books/v3` |
   | Australia | `https://accounts.zoho.com.au` | `https://www.zohoapis.com.au/books/v3` |

### 4. Run it
```bash
# backend
cd backend
cp .env.example .env        # then fill in the values above (a starter .env is already included)
npm install
npm run dev                 # http://localhost:5000  (creates the admin user on first start)

# frontend (new terminal)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```
Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `backend/.env`, then open **Settings** and confirm both connections show *Connected*.

### 5. Trigger the sync from HubSpot
Pick one (or both — they are safe together):

* **Workflow webhook (simplest):** Workflow on *Deal stage = Closed won* → action **Send a webhook** → `POST https://<your-public-url>/api/webhooks/hubspot`, header `x-webhook-secret: <WEBHOOK_SHARED_SECRET>`, body `{ "dealId": "<deal record id>" }`. For local testing expose the API with ngrok.
* **App webhook subscription:** subscribe to `deal.propertyChange` on `dealstage`; set `HUBSPOT_CLIENT_SECRET` and `WEBHOOK_PUBLIC_URL` so signatures are verified.
* **Polling:** set `HUBSPOT_SYNC_FROM=2026-11-01` (a date) and the app pulls new closed-won deals every 10 minutes.
* **Manual:** Deals page → *Sync by ID* (great for a first test).

### Milestone invoices
Default plan in `.env`: `DEFAULT_MILESTONES=Advance:30:0,Delivery:40:30,Final:30:60` (`name:percent:due-days`, must total 100%). Override per deal with a HubSpot deal property `milestone_plan` using the same format.

---

## Screens

| Screen | Shows |
|---|---|
| Dashboard | Total / synced / pending / failed deals, total invoiced, collected, outstanding |
| Deals | Deal ID, customer, amount, stage, sync status (+ error), sales order, sync button |
| Customers | HubSpot vs Zoho customer, match status, **human review** (link a candidate or create new) |
| Invoices | Number, milestone, amount, balance, due date, payment status |
| Collections | Aging: Current · 1–30 · 31–60 · 61–90 · 90+, outstanding list, recent payments |
| Integration Logs | Every API call: time, service, deal, status, duration, request/response |
| Failed Sync | Failed jobs, failing step, reason, attempts, retry / retry all |
| Settings | Connection status, configuration, setup actions |

## API (all under `/api`, JWT required except login & webhook)

| Method & path | Purpose |
|---|---|
| `POST /auth/login`, `GET /auth/me` | Authentication |
| `GET /sync/dashboard` | Dashboard numbers |
| `GET /deals`, `GET /deals/:id` | List / detail (with invoices, payments, jobs) |
| `POST /deals/:id/sync`, `POST /deals/sync {dealId}` | Sync a deal now |
| `GET /customers`, `POST /customers/:id/resolve` | List / human decision `{action:"link", zohoContactId}` or `{action:"create"}` |
| `GET /invoices` | List invoices |
| `GET /payments`, `GET /payments/collections`, `POST /payments/poll` | Payments, aging, pull from Zoho |
| `GET /sync/logs`, `GET /sync/failed` | Integration logs, failed jobs |
| `POST /sync/jobs/:id/retry`, `POST /sync/jobs/retry-all`, `POST /sync/run` | Retry / pull |
| `GET /sync/connections`, `POST /sync/hubspot/properties` | Settings |
| `POST /webhooks/hubspot` | HubSpot → app |

Import these into Postman with `Authorization: Bearer <token from /auth/login>`.

## Known limits (good next steps)
* Credentials are configured in `.env` (the Settings screen shows status; it does not run an OAuth "Connect" flow).
* Single base currency assumed for dashboard totals; per-deal currency is stored and displayed.
* Tax is whatever Zoho applies by default to the customer/item; the app sends the deal amount as the line rate.
* Payments are read by polling invoices (default 15 min). Zoho webhooks could make this instant.
* No automated tests yet; the money-splitting utility is the first candidate.
