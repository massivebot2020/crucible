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
  BOOKING_API_URL: "https://script.google.com/macros/s/AKfycbzkHzhYDSdt25Ziw5SRaWPsCqUAkX2GJzo3LB-_oQCpK8Yp9FumLrTUASS_jGh2Ay3uXg/exec",
  APPROVER_EMAIL: "crucible.booking@gmail.com",
  CONTACT_EMAIL: "crucible@iisertvm.ac.in",
  INSTITUTE_NAME: "Crucible | The Science Exploratorium | IISER TVM",
  // Optional: paste a Cloudflare Turnstile Site Key here (and set TURNSTILE_SECRET_KEY in Apps Script Properties).
  // Leave empty ("") to use the built-in zero-config HMAC verification + honeypot + rate limiter.
  TURNSTILE_SITE_KEY: ""
};
