# Crucible Slot Booking — Google Apps Script Setup Guide (3 Minutes)

This sets up **100% free** real-time Equipment & Room slot booking with **manual approval** and **automatic Google Calendar sync** under `crucible.booking@gmail.com` (keeping `crucible@iisertvm.ac.in` undisturbed for public Contact Us inquiries).

---

## Step 1: Create the Booking Log Sheet
1. Sign into Google as **`crucible.booking@gmail.com`**.
2. Open [Google Sheets](https://sheets.new) and create a new spreadsheet named **`Crucible Slot Bookings`**.

## Step 2: Paste `Code.gs` & Authorize
1. In the spreadsheet, click **Extensions → Apps Script**.
2. Delete the default `myFunction()` code and paste the entire contents of [`backend/Code.gs`](Code.gs).
3. Save (**Cmd+S**) and name the project **`Crucible Booking API`**.
4. In the function dropdown at the top, select **`setupCrucibleBooking`** and click **Run**.
5. Approve the permission prompt (Sheets, Google Calendar, and Mail for `crucible.booking@gmail.com`).
6. Open **Execution Log** and save the printed **`ADMIN_KEY`** (used for your private Coordinator Dashboard URL).

## Step 3: Deploy as Web App
1. Click **Deploy → New deployment**.
2. Click the gear icon → select **Web app**.
3. Configure:
   - **Description:** `Crucible Booking v1`
   - **Execute as:** `Me (crucible.booking@gmail.com)`
   - **Who has access:** `Anyone` *(required so public website visitors can check open slots and submit requests)*
4. Click **Deploy** and copy the **Web app URL** (ends with `/exec`).

## Step 4: Connect the Website
1. Open [`assets/js/config.js`](../assets/js/config.js) in this repo.
2. Paste your Web App URL into `BOOKING_API_URL`:
   ```js
   window.CRUCIBLE_CONFIG = {
     BOOKING_API_URL: "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec",
     APPROVER_EMAIL: "crucible.booking@gmail.com",
     CONTACT_EMAIL: "crucible@iisertvm.ac.in",
     INSTITUTE_NAME: "Crucible | The Science Exploratorium | IISER TVM"
   };
   ```
3. Commit and push to GitHub Pages!

---

## How Daily Operations Work
- **Blocking holidays / maintenance:** Simply add an event (or all-day event) on `crucible.booking@gmail.com`'s Google Calendar — the website blocks those slots automatically.
- **Approving requests:** Every booking request sends an email to `crucible.booking@gmail.com` with one-click **Approve & Sync Calendar** and **Reject Request** buttons.
- **Coordinator Dashboard:** Bookmark `<YOUR_WEB_APP_URL>?action=admin&key=<YOUR_ADMIN_KEY>` to view all `PENDING` / `APPROVED` / `REJECTED` requests or cancel an approved booking (which also removes it from Google Calendar).
- **Adding new Equipment / Rooms:** Add an entry in both `assets/data/resources.json` (frontend) and `CONFIG.RESOURCES` in `backend/Code.gs` (backend), then **Deploy → Manage deployments → Edit → New version**.

---

## Built-in Bot & Spam Protection
`backend/Code.gs` and `booking.html` include layered protection with zero paid services or third-party keys required:
- **Server-signed Quick Verification (`?action=challenge`):** Every submission requires a single-use, HMAC-SHA256-signed challenge token (`APPROVAL_SECRET`) with a 3-second minimum fill time and 30-minute expiry. Blocks direct-`POST` scripts and replay attacks.
- **Honeypot trap (`website`):** Hidden off-screen input that silently rejects form-filling bots before acquiring the script lock.
- **Multi-layer server-side rate limits (`CONFIG.SECURITY`):**
  - 2-minute cooldown per email, max 3 requests/day per email, max 3 requests/day per phone
  - Max 2 simultaneous `PENDING` bookings per email (stops slot-hoarding)
  - Global burst cap (12/hour) and daily cap (30/day) to protect Gmail's daily sending quota
- **Input & Spreadsheet hardening:** 8 KB payload cap, Mon–Fri + 90-day advance date bounds, disposable email domain blocking, spam-link filtering, and Google Sheets formula-injection sanitization (`=`, `+`, `-`, `@`).

### Optional: Add Cloudflare Turnstile
If you ever want an invisible Cloudflare Turnstile widget on top of the built-in checks:
1. Create a free Turnstile widget at Cloudflare and paste the **Site Key** into `TURNSTILE_SITE_KEY` in `assets/js/config.js`.
2. In Apps Script **Project Settings → Script Properties**, add `TURNSTILE_SECRET_KEY` with your Turnstile Secret Key.
