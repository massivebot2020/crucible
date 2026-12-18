# Crucible | The Science Exploratorium | IISER Thiruvananthapuram

Clean, self-hosted static rebuild of the **Crucible Science Exploratorium** website (migrated from Wix Studio) with built-in **Equipment & Room Slot Booking**, **Manual Approval**, and **Google Calendar Sync** (`crucible@iisertvm.ac.in`).

## Features
- **Zero frameworks / zero subscriptions:** Plain HTML, CSS, and vanilla JS ready for free **GitHub Pages** hosting.
- **100% Wix-independent:** All 128 images, portraits, logos, and videos are stored locally and web-optimized inside `assets/`.
- **All Crucible pages preserved:**
  - `index.html` — Home (wave hero, foliage-masked tagline, showcase video, exhibit strip, Crucible Horizon, 3-tab Media Hub, 3-section Team accordion)
  - `exhibits.html` & `exhibit.html` — 4 interactive category filters + all 16 exhibits with detail pages & prev/next navigation
  - `gallery.html` — Inauguration carousel + 4 expandable event albums + full-screen lightbox
  - `outreach.html` — Public outreach YouTube interviews + photo grid
  - `visit.html` — Campus carousel, visitor info, bookable halls/equipment cards, contact details
  - `booking.html` — Interactive Equipment & Room slot calendar (live IST availability, double-booking lock, manual approval request form)
  - `blog.html` — Science Blog (*Satyendra Nath Bose*)
  - `accessibility.html` — Physical & digital accessibility statement
- **Free Booking Backend (`backend/Code.gs`):** Google Apps Script + Google Sheets + Google Calendar under `crucible@iisertvm.ac.in` with one-click Approve/Reject emails and automatic Calendar invites.

## Quick Setup
1. **Preview locally:**
   ```bash
   python3 -m http.server 8080
   ```
   Open `http://localhost:8080`.
2. **Activate live Google Calendar booking:** Follow [`backend/SETUP_GUIDE.md`](backend/SETUP_GUIDE.md) (3 minutes) and paste your Web App URL into [`assets/js/config.js`](assets/js/config.js).
3. **Publish on GitHub Pages (IISER/Crucible org):**
   ```bash
   git remote add origin https://github.com/<YOUR-IISER-ORG>/crucible.git
   git push -u origin main
   ```
   Then enable **Settings → Pages → Deploy from branch (`main` / root)**.

## Adding New Rooms or Equipment
Edit [`assets/data/resources.json`](assets/data/resources.json) (frontend display & hours) and `CONFIG.RESOURCES` in [`backend/Code.gs`](backend/Code.gs) (server-side validation & Google Calendar mapping).
