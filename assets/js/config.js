/**
 * Crucible Slot Booking Configuration
 *
 * After deploying backend/Code.gs as a Google Apps Script Web App under
 * crucible.booking@gmail.com (see backend/SETUP_GUIDE.md), paste your Web App
 * URL below (ending in /exec) to enable live Google Calendar availability
 * checking and manual-approval booking requests.
 *
 * Leave empty ("") to run in local preview/demo mode.
 */
window.CRUCIBLE_CONFIG = {
  BOOKING_API_URL: "https://script.google.com/macros/s/AKfycbxsb0guR-Jbw7wuiokd8f-QyD8RYSJJCsaEtEpegpEpniAL9cjpfK0RTY9HgUvFlvO4RA/exec",
  APPROVER_EMAIL: "crucible.booking@gmail.com",
  CONTACT_EMAIL: "crucible@iisertvm.ac.in",
  INSTITUTE_NAME: "Crucible | The Science Exploratorium | IISER TVM",
  // Optional: paste a Cloudflare Turnstile Site Key here (and set TURNSTILE_SECRET_KEY in Apps Script Properties).
  // Leave empty ("") to use the built-in zero-config HMAC verification + honeypot + rate limiter.
  TURNSTILE_SITE_KEY: ""
};
