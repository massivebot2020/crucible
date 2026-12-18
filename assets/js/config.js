/**
 * Crucible Slot Booking Configuration
 *
 * After deploying backend/Code.gs as a Google Apps Script Web App under
 * crucible@iisertvm.ac.in (see backend/SETUP_GUIDE.md), paste your Web App
 * URL below (ending in /exec) to enable live Google Calendar availability
 * checking and manual-approval booking requests.
 *
 * Leave empty ("") to run in local preview/demo mode.
 */
window.CRUCIBLE_CONFIG = {
  BOOKING_API_URL: "",
  APPROVER_EMAIL: "crucible@iisertvm.ac.in",
  INSTITUTE_NAME: "Crucible | The Science Exploratorium | IISER TVM"
};
