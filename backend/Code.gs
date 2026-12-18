/**
 * ============================================================================
 * Crucible | The Science Exploratorium | IISER Thiruvananthapuram
 * Equipment & Room Slot Booking Backend (Google Apps Script)
 * ============================================================================
 *
 * Features:
 * - Real-time availability API combining Google Calendar events + Sheet holds
 * - Atomic booking creation using LockService (prevents double-bookings)
 * - Manual approval emails to crucible@iisertvm.ac.in with cryptographically
 *   signed one-click [Approve] and [Reject] buttons
 * - Automatic Google Calendar event creation + visitor invite on approval
 * - Built-in Coordinator Admin Dashboard (?action=admin&key=YOUR_ADMIN_KEY)
 *
 * Setup: Follow backend/SETUP_GUIDE.md (takes ~3 minutes, 100% free).
 */

// ---------------------------------------------------------------------------
// 1. CONFIGURATION (Edit if adding rooms or per-room Google Calendars)
// ---------------------------------------------------------------------------
const CONFIG = {
  TIMEZONE: 'Asia/Kolkata',
  APPROVER_EMAIL: 'crucible.booking@gmail.com',
  PUBLIC_CONTACT_EMAIL: 'crucible@iisertvm.ac.in',
  SENDER_NAME: 'Crucible Science Exploratorium — IISER TVM',
  LOCATION: 'Crucible Science Exploratorium, IISER Thiruvananthapuram, Vithura Campus',
  SHEET_NAME: 'Bookings',
  LOCK_PENDING_SLOTS: true, // Prevents two people requesting the exact same unapproved slot

  // Map each resourceId to its operating schedule and Google Calendar ID.
  // Use "primary" to sync to crucible@iisertvm.ac.in's main calendar,
  // or paste a dedicated sub-calendar ID (e.g. "abc123@group.calendar.google.com").
  RESOURCES: {
    'crucible-exhibit-booking': {
      name: 'Crucible Exhibit Booking',
      durationMin: 120,
      bufferMin: 0,
      days: [1, 2, 3, 4, 5], // Mon-Fri
      slots: [
        { start: '11:00', end: '13:00' },
        { start: '15:00', end: '17:00' }
      ],
      allowCustomTime: true,
      maxGroupSize: 40,
      calendarId: 'primary'
    },
    'tinkering-laboratory-session': {
      name: 'Tinkering Laboratory Session',
      durationMin: 120,
      bufferMin: 25,
      days: [1, 2, 3, 4, 5],
      slots: [
        { start: '11:00', end: '13:00' },
        { start: '15:00', end: '17:00' }
      ],
      allowCustomTime: true,
      maxGroupSize: 20,
      calendarId: 'primary'
    },
    'optics-room': {
      name: 'Optics Room (Beam Benders)',
      durationMin: 120,
      bufferMin: 15,
      days: [1, 2, 3, 4, 5],
      slots: [
        { start: '11:00', end: '13:00' },
        { start: '15:00', end: '17:00' }
      ],
      allowCustomTime: true,
      maxGroupSize: 15,
      calendarId: 'primary'
    }
  }
};

const SHEET_HEADERS = [
  'Booking ID',
  'Created At (IST)',
  'Status',
  'Resource ID',
  'Resource Name',
  'Date',
  'Start Time',
  'End Time',
  'Duration (min)',
  'Buffer (min)',
  'Requester Name',
  'Requester Email',
  'Phone',
  'Institution',
  'Group Size',
  'Notes',
  'Calendar Event ID',
  'Decision At (IST)',
  'Decision Note'
];

// ---------------------------------------------------------------------------
// 2. ONE-TIME INITIALIZER (Run once from Apps Script Editor)
// ---------------------------------------------------------------------------
function setupCrucibleBooking() {
  const sheet = getOrCreateSheet_();
  const props = PropertiesService.getScriptProperties();

  if (!props.getProperty('APPROVAL_SECRET')) {
    props.setProperty('APPROVAL_SECRET', Utilities.getUuid() + '-' + Utilities.getUuid());
  }
  if (!props.getProperty('ADMIN_KEY')) {
    props.setProperty('ADMIN_KEY', Utilities.getUuid().slice(0, 18));
  }

  // Trigger Calendar & Mail permissions cleanly during setup
  CalendarApp.getDefaultCalendar();

  const adminKey = props.getProperty('ADMIN_KEY');
  Logger.log('Setup complete!');
  Logger.log('Spreadsheet: ' + sheet.getParent().getUrl());
  Logger.log('Admin Dashboard Key (keep private): ' + adminKey);
  Logger.log('After deploying as Web App, your Admin URL is: <WEB_APP_URL>?action=admin&key=' + adminKey);
}

// ---------------------------------------------------------------------------
// 3. HTTP GET ROUTER (Availability API, One-Click Approve/Reject, Admin View)
// ---------------------------------------------------------------------------
function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = (p.action || 'health').toLowerCase();

  try {
    if (action === 'availability') {
      return jsonResponse_(handleAvailability_(p.resourceId, p.date));
    }
    if (action === 'approve') {
      return htmlResponse_(handleApproveHtml_(p.id, p.token));
    }
    if (action === 'reject') {
      return htmlResponse_(handleRejectFormHtml_(p.id, p.token, p.reason, p.confirm === '1'));
    }
    if (action === 'cancel') {
      return htmlResponse_(handleCancelHtml_(p.id, p.key));
    }
    if (action === 'admin') {
      return htmlResponse_(handleAdminDashboard_(p.key));
    }
    return jsonResponse_({
      ok: true,
      service: 'Crucible Booking API',
      timezone: CONFIG.TIMEZONE,
      resources: Object.keys(CONFIG.RESOURCES)
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

// ---------------------------------------------------------------------------
// 4. HTTP POST ROUTER (Create Pending Booking Request)
// ---------------------------------------------------------------------------
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);

    if (data.action && data.action !== 'book') {
      return jsonResponse_({ ok: false, error: 'Unsupported POST action.' });
    }

    const result = createBookingRequest_(data);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// 5. AVAILABILITY ENGINE (Google Calendar + Pending/Approved Sheet Rows)
// ---------------------------------------------------------------------------
function handleAvailability_(resourceId, dateStr) {
  const res = CONFIG.RESOURCES[resourceId];
  if (!res) return { ok: false, error: 'Unknown resourceId: ' + resourceId };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) {
    return { ok: false, error: 'Invalid date (expected YYYY-MM-DD).' };
  }

  const slots = computeDaySlots_(resourceId, res, dateStr);
  return { ok: true, resourceId, date: dateStr, slots };
}

function computeDaySlots_(resourceId, res, dateStr) {
  const dayStart = parseIST_(dateStr, '00:00');
  const dayEnd = parseIST_(dateStr, '23:59');

  // 1) Read Google Calendar busy intervals for this resource
  const cal = getCalendar_(res.calendarId);
  const events = cal.getEvents(dayStart, dayEnd);
  const otherResourceTags = Object.keys(CONFIG.RESOURCES)
    .filter((id) => id !== resourceId)
    .map((id) => '[' + CONFIG.RESOURCES[id].name + ']');

  const calendarBusy = [];
  events.forEach((ev) => {
    const title = ev.getTitle() || '';
    // If sharing "primary" calendar across rooms, ignore events explicitly tagged for ANOTHER room
    const isOtherRoom = res.calendarId === 'primary' &&
      otherResourceTags.some((tag) => title.indexOf(tag) === 0);
    if (isOtherRoom) return;

    calendarBusy.push({
      start: ev.getStartTime().getTime(),
      end: ev.getEndTime().getTime()
    });
  });

  // 2) Read Sheet holds (APPROVED and PENDING rows for this resource + date)
  const sheetRows = getRowsForDateAndResource_(dateStr, resourceId);
  const sheetBusy = [];
  sheetRows.forEach((row) => {
    const st = String(row.status || '').toUpperCase();
    if (st === 'APPROVED' || (CONFIG.LOCK_PENDING_SLOTS && st === 'PENDING')) {
      const sMs = parseIST_(row.date, row.startTime).getTime();
      const eMs = sMs + (Number(row.durationMin) + Number(row.bufferMin || 0)) * 60000;
      sheetBusy.push({
        start: sMs,
        end: eMs,
        status: st === 'APPROVED' ? 'booked' : 'pending'
      });
    }
  });

  // 3) Evaluate each configured slot window (11:00–13:00, 15:00–17:00)
  const nowMs = Date.now();
  const result = [];

  (res.slots || []).forEach((s) => {
    const slotStart = parseIST_(dateStr, s.start).getTime();
    const slotEnd = parseIST_(dateStr, s.end).getTime() + (res.bufferMin || 0) * 60000;

    let status = 'available';
    if (slotStart <= nowMs + 30 * 60000) {
      status = 'past';
    } else if (calendarBusy.some((b) => overlaps_(slotStart, slotEnd, b.start, b.end))) {
      status = 'booked';
    } else {
      const hit = sheetBusy.find((b) => overlaps_(slotStart, slotEnd, b.start, b.end));
      if (hit) status = hit.status;
    }

    result.push({ time: s.start, endTime: s.end, status });
  });
  return result;
}

function checkWindowAvailable_(resourceId, res, dateStr, startTime, endTime) {
  const dayStart = parseIST_(dateStr, '00:00');
  const dayEnd = parseIST_(dateStr, '23:59');
  const reqStart = parseIST_(dateStr, startTime).getTime();
  const reqEnd = parseIST_(dateStr, endTime).getTime() + (res.bufferMin || 0) * 60000;

  if (reqStart <= Date.now() + 30 * 60000) {
    return { ok: false, error: 'Selected start time is in the past or too soon.' };
  }

  const cal = getCalendar_(res.calendarId);
  const events = cal.getEvents(dayStart, dayEnd);
  const otherResourceTags = Object.keys(CONFIG.RESOURCES)
    .filter((id) => id !== resourceId)
    .map((id) => '[' + CONFIG.RESOURCES[id].name + ']');

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const title = ev.getTitle() || '';
    const isOtherRoom = res.calendarId === 'primary' &&
      otherResourceTags.some((tag) => title.indexOf(tag) === 0);
    if (isOtherRoom) continue;
    if (overlaps_(reqStart, reqEnd, ev.getStartTime().getTime(), ev.getEndTime().getTime())) {
      return { ok: false, error: 'That custom time overlaps an existing booking on Google Calendar. Please choose another window.' };
    }
  }

  const sheetRows = getRowsForDateAndResource_(dateStr, resourceId);
  for (let i = 0; i < sheetRows.length; i++) {
    const row = sheetRows[i];
    const st = String(row.status || '').toUpperCase();
    if (st === 'APPROVED' || (CONFIG.LOCK_PENDING_SLOTS && st === 'PENDING')) {
      const sMs = parseIST_(row.date, row.startTime).getTime();
      const eMs = sMs + (Number(row.durationMin) + Number(row.bufferMin || 0)) * 60000;
      if (overlaps_(reqStart, reqEnd, sMs, eMs)) {
        return { ok: false, error: 'That time overlaps an existing booking or pending request. Please pick another time.' };
      }
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 6. CREATE PENDING BOOKING REQUEST
// ---------------------------------------------------------------------------
function createBookingRequest_(data) {
  const resourceId = String(data.resourceId || '').trim();
  const res = CONFIG.RESOURCES[resourceId];
  if (!res) return { ok: false, error: 'Invalid room/equipment selected.' };

  const dateStr = String(data.date || '').trim();
  const startTime = String(data.startTime || '').trim();
  const isCustomTime = Boolean(data.isCustomTime);
  const name = String(data.name || '').trim();
  const email = String(data.email || '').trim();
  const phone = String(data.phone || '').trim();
  const institution = String(data.institution || '').trim();
  const groupSize = Number(data.groupSize || 1);
  const rawNotes = String(data.notes || '').trim();
  const notes = isCustomTime ? ('[CUSTOM TIME REQUEST] ' + rawNotes).trim() : rawNotes;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(startTime)) {
    return { ok: false, error: 'Invalid date or time format.' };
  }
  if (!name || !email || !phone || !institution) {
    return { ok: false, error: 'Name, email, phone, and institution are required.' };
  }
  if (groupSize < 1 || groupSize > res.maxGroupSize) {
    return { ok: false, error: 'Group size must be between 1 and ' + res.maxGroupSize + '.' };
  }

  let endTime = '';
  let durationMin = res.durationMin || 120;

  if (isCustomTime) {
    if (!res.allowCustomTime) {
      return { ok: false, error: 'Custom time requests are not enabled for this resource.' };
    }
    endTime = String(data.endTime || '').trim();
    if (!/^\d{2}:\d{2}$/.test(endTime)) {
      return { ok: false, error: 'Please specify a valid custom end time.' };
    }
    durationMin = timeToMin_(endTime) - timeToMin_(startTime);
    if (durationMin < 30 || durationMin > 480) {
      return { ok: false, error: 'Custom slot duration must be between 30 minutes and 8 hours.' };
    }
    const check = checkWindowAvailable_(resourceId, res, dateStr, startTime, endTime);
    if (!check.ok) return check;
  } else {
    const slotCfg = (res.slots || []).find((s) => s.start === startTime);
    if (!slotCfg) {
      return { ok: false, error: 'Invalid slot selected. Choose 11:00 am – 1:00 pm, 3:00 pm – 5:00 pm, or Custom Time.' };
    }
    endTime = slotCfg.end;
    durationMin = timeToMin_(endTime) - timeToMin_(startTime);

    const daySlots = computeDaySlots_(resourceId, res, dateStr);
    const match = daySlots.find((s) => s.time === startTime);
    if (!match || match.status !== 'available') {
      return {
        ok: false,
        error: 'Sorry, that time slot was just reserved or is pending approval. Please pick another slot.'
      };
    }
  }

  const bookingId = 'CRB-' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyMMdd') + '-' +
    Math.random().toString(36).substring(2, 6).toUpperCase();
  const createdAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

  const sheet = getOrCreateSheet_();
  sheet.appendRow([
    bookingId,
    createdAt,
    'PENDING',
    resourceId,
    res.name,
    dateStr,
    startTime,
    endTime,
    durationMin,
    res.bufferMin || 0,
    name,
    email,
    phone,
    institution,
    groupSize,
    notes,
    '',
    '',
    ''
  ]);

  // Send emails (requester acknowledgment + approver 1-click decision email)
  sendRequesterPendingEmail_(bookingId, res.name, dateStr, startTime, endTime, name, email);
  sendApproverDecisionEmail_({
    bookingId,
    resourceName: res.name,
    dateStr,
    startTime,
    endTime,
    name,
    email,
    phone,
    institution,
    groupSize,
    notes
  });

  return { ok: true, bookingId, status: 'PENDING' };
}

// ---------------------------------------------------------------------------
// 7. MANUAL APPROVAL -> AUTOMATIC GOOGLE CALENDAR SYNC
// ---------------------------------------------------------------------------
function handleApproveHtml_(bookingId, token) {
  if (!verifyToken_(bookingId, token)) {
    return renderPage_('Invalid Link', 'This approval link is invalid or expired.', '#b42318');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const found = findBookingRow_(bookingId);
    if (!found) {
      return renderPage_('Not Found', 'Booking ' + esc_(bookingId) + ' was not found.', '#b42318');
    }

    const b = found.booking;
    if (b.status === 'APPROVED') {
      return renderPage_(
        'Already Approved',
        'Booking <strong>' + esc_(bookingId) + '</strong> (' + esc_(b.resourceName) + ' on ' + esc_(b.date) + ' at ' + esc_(b.startTime) + ' IST) was already approved and synced to Google Calendar.',
        '#1b7f4b'
      );
    }

    const res = CONFIG.RESOURCES[b.resourceId] || { calendarId: 'primary', durationMin: b.durationMin };
    const startDt = parseIST_(b.date, b.startTime);
    const endDt = parseIST_(b.date, b.endTime);

    const cal = getCalendar_(res.calendarId);
    const eventTitle = '[' + b.resourceName + '] ' + b.institution + ' (' + b.groupSize + ' visitors)';
    const eventDesc =
      'Booking Ref: ' + b.bookingId + '\n' +
      'Resource: ' + b.resourceName + '\n' +
      'Requester: ' + b.name + '\n' +
      'Email: ' + b.email + '\n' +
      'Phone: ' + b.phone + '\n' +
      'Institution: ' + b.institution + '\n' +
      'Group Size: ' + b.groupSize + '\n' +
      'Notes: ' + (b.notes || 'None');

    const event = cal.createEvent(eventTitle, startDt, endDt, {
      location: CONFIG.LOCATION,
      description: eventDesc,
      guests: b.email,
      sendInvites: true
    });

    const decisionAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    found.sheet.getRange(found.rowNum, 3).setValue('APPROVED');
    found.sheet.getRange(found.rowNum, 17).setValue(event.getId());
    found.sheet.getRange(found.rowNum, 18).setValue(decisionAt);
    found.sheet.getRange(found.rowNum, 19).setValue('Approved & synced to Google Calendar');

    sendRequesterApprovedEmail_(b);

    return renderPage_(
      'Booking Approved & Synced to Google Calendar',
      '<p><strong>Ref:</strong> ' + esc_(bookingId) + '</p>' +
      '<p><strong>Resource:</strong> ' + esc_(b.resourceName) + '</p>' +
      '<p><strong>When:</strong> ' + esc_(b.date) + ', ' + esc_(b.startTime) + ' – ' + esc_(b.endTime) + ' IST</p>' +
      '<p><strong>Visitor:</strong> ' + esc_(b.name) + ' (' + esc_(b.institution) + ', ' + esc_(b.groupSize) + ' visitors)</p>' +
      '<p style="margin-top:16px; color:#1b7f4b;">&#10003; Added to Google Calendar and confirmation email + invite sent to ' + esc_(b.email) + '.</p>',
      '#1b7f4b'
    );
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function handleRejectFormHtml_(bookingId, token, reason, isConfirmed) {
  if (!verifyToken_(bookingId, token)) {
    return renderPage_('Invalid Link', 'This rejection link is invalid or expired.', '#b42318');
  }

  const found = findBookingRow_(bookingId);
  if (!found) {
    return renderPage_('Not Found', 'Booking ' + esc_(bookingId) + ' was not found.', '#b42318');
  }
  const b = found.booking;

  if (!isConfirmed) {
    const baseUrl = ScriptApp.getService().getUrl();
    return renderPage_(
      'Reject Booking Request ' + esc_(bookingId),
      '<p><strong>Resource:</strong> ' + esc_(b.resourceName) + '<br/>' +
      '<strong>When:</strong> ' + esc_(b.date) + ' at ' + esc_(b.startTime) + ' IST<br/>' +
      '<strong>Requester:</strong> ' + esc_(b.name) + ' (' + esc_(b.institution) + ')</p>' +
      '<form method="GET" action="' + esc_(baseUrl) + '" style="margin-top:16px;">' +
      '<input type="hidden" name="action" value="reject"/>' +
      '<input type="hidden" name="id" value="' + esc_(bookingId) + '"/>' +
      '<input type="hidden" name="token" value="' + esc_(token) + '"/>' +
      '<input type="hidden" name="confirm" value="1"/>' +
      '<label style="display:block; margin-bottom:6px; font-weight:600;">Optional reason for visitor:</label>' +
      '<input type="text" name="reason" placeholder="e.g. Lab scheduled for maintenance; please pick another day" style="width:100%; padding:10px; border:1px solid #ccc; border-radius:6px; margin-bottom:14px;"/>' +
      '<button type="submit" style="background:#b42318; color:#fff; border:none; padding:10px 20px; border-radius:999px; cursor:pointer; font-size:15px;">Confirm Rejection &amp; Free Slot</button>' +
      '</form>',
      '#9a5b00'
    );
  }

  const decisionAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  // If previously approved, delete the Google Calendar event too
  if (b.calendarEventId) {
    try {
      const res = CONFIG.RESOURCES[b.resourceId] || { calendarId: 'primary' };
      const ev = getCalendar_(res.calendarId).getEventById(b.calendarEventId);
      if (ev) ev.deleteEvent();
    } catch (_) {}
  }

  found.sheet.getRange(found.rowNum, 3).setValue('REJECTED');
  found.sheet.getRange(found.rowNum, 18).setValue(decisionAt);
  found.sheet.getRange(found.rowNum, 19).setValue(reason || 'Rejected by coordinator');

  sendRequesterRejectedEmail_(b, reason);

  return renderPage_(
    'Booking Rejected & Slot Freed',
    '<p>Booking <strong>' + esc_(bookingId) + '</strong> has been marked <strong>REJECTED</strong>. The slot is immediately available again, and ' + esc_(b.email) + ' has been notified.</p>',
    '#b42318'
  );
}

function handleCancelHtml_(bookingId, adminKey) {
  const expected = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!expected || adminKey !== expected) {
    return renderPage_('Unauthorized', 'Invalid admin key.', '#b42318');
  }
  const found = findBookingRow_(bookingId);
  if (!found) return renderPage_('Not Found', 'Booking not found.', '#b42318');

  const b = found.booking;
  if (b.calendarEventId) {
    try {
      const res = CONFIG.RESOURCES[b.resourceId] || { calendarId: 'primary' };
      const ev = getCalendar_(res.calendarId).getEventById(b.calendarEventId);
      if (ev) ev.deleteEvent();
    } catch (_) {}
  }
  const decisionAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  found.sheet.getRange(found.rowNum, 3).setValue('CANCELLED');
  found.sheet.getRange(found.rowNum, 18).setValue(decisionAt);
  found.sheet.getRange(found.rowNum, 19).setValue('Cancelled from Admin Dashboard');

  const baseUrl = ScriptApp.getService().getUrl();
  return renderPage_(
    'Booking Cancelled',
    '<p>Booking <strong>' + esc_(bookingId) + '</strong> was cancelled and removed from Google Calendar.</p>' +
    '<p><a href="' + esc_(baseUrl + '?action=admin&key=' + encodeURIComponent(adminKey)) + '">&larr; Back to Admin Dashboard</a></p>',
    '#2f2b36'
  );
}

// ---------------------------------------------------------------------------
// 8. COORDINATOR ADMIN DASHBOARD (?action=admin&key=ADMIN_KEY)
// ---------------------------------------------------------------------------
function handleAdminDashboard_(adminKey) {
  const expected = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!expected || adminKey !== expected) {
    return renderPage_('Unauthorized', 'Please open the Admin Dashboard with your private ADMIN_KEY.', '#b42318');
  }

  const sheet = getOrCreateSheet_();
  const values = sheet.getDataRange().getValues();
  const baseUrl = ScriptApp.getService().getUrl();
  const rowsHtml = [];

  for (let i = values.length - 1; i >= 1; i--) {
    const r = values[i];
    const id = r[0];
    const status = r[2];
    const token = signToken_(id);
    const approveUrl = baseUrl + '?action=approve&id=' + encodeURIComponent(id) + '&token=' + encodeURIComponent(token);
    const rejectUrl = baseUrl + '?action=reject&id=' + encodeURIComponent(id) + '&token=' + encodeURIComponent(token);
    const cancelUrl = baseUrl + '?action=cancel&id=' + encodeURIComponent(id) + '&key=' + encodeURIComponent(adminKey);

    let actions = '';
    if (status === 'PENDING') {
      actions = '<a style="color:#1b7f4b; font-weight:600; margin-right:10px;" href="' + approveUrl + '">Approve</a>' +
                '<a style="color:#b42318; font-weight:600;" href="' + rejectUrl + '">Reject</a>';
    } else if (status === 'APPROVED') {
      actions = '<a style="color:#b42318;" href="' + cancelUrl + '">Cancel &amp; Remove Event</a>';
    }

    rowsHtml.push(
      '<tr>' +
      '<td><strong>' + esc_(id) + '</strong></td>' +
      '<td><span style="font-weight:700;">' + esc_(status) + '</span></td>' +
      '<td>' + esc_(r[4]) + '</td>' +
      '<td>' + esc_(r[5]) + '<br/>' + esc_(r[6]) + '–' + esc_(r[7]) + '</td>' +
      '<td>' + esc_(r[10]) + '<br/><small>' + esc_(r[13]) + ' (' + esc_(r[14]) + ')</small><br/><small>' + esc_(r[11]) + ' / ' + esc_(r[12]) + '</small></td>' +
      '<td>' + esc_(r[15] || '—') + '</td>' +
      '<td>' + actions + '</td>' +
      '</tr>'
    );
  }

  const table =
    '<div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:13.5px;">' +
    '<thead><tr style="background:#f3f2f8; text-align:left;">' +
    '<th style="padding:10px;">Ref</th><th style="padding:10px;">Status</th><th style="padding:10px;">Room / Equipment</th>' +
    '<th style="padding:10px;">Slot (IST)</th><th style="padding:10px;">Visitor</th><th style="padding:10px;">Notes</th><th style="padding:10px;">Actions</th>' +
    '</tr></thead><tbody>' +
    (rowsHtml.length ? rowsHtml.join('') : '<tr><td colspan="7" style="padding:20px; text-align:center;">No bookings yet.</td></tr>') +
    '</tbody></table></div>';

  return renderPage_('Crucible Coordinator Dashboard', table, '#372875', true);
}

// ---------------------------------------------------------------------------
// 9. EMAIL NOTIFICATIONS
// ---------------------------------------------------------------------------
function sendRequesterPendingEmail_(bookingId, resourceName, dateStr, startTime, endTime, name, email) {
  const subject = '[Crucible IISER TVM] Booking Request Received (' + bookingId + ')';
  const body =
    'Dear ' + name + ',\n\n' +
    'We have received your slot booking request for Crucible — The Science Exploratorium at IISER Thiruvananthapuram.\n\n' +
    'Reference ID: ' + bookingId + '\n' +
    'Room / Equipment: ' + resourceName + '\n' +
    'Requested Slot: ' + dateStr + ', ' + startTime + ' – ' + endTime + ' IST\n' +
    'Status: PENDING MANUAL APPROVAL\n\n' +
    'Our coordinator will review your request shortly. Once approved, you will receive a confirmation email along with a Google Calendar invite.\n\n' +
    'For urgent queries, write to ' + CONFIG.PUBLIC_CONTACT_EMAIL + '.\n\n' +
    'Warm regards,\n' + CONFIG.SENDER_NAME;

  MailApp.sendEmail({ to: email, subject: subject, body: body, name: CONFIG.SENDER_NAME, replyTo: CONFIG.PUBLIC_CONTACT_EMAIL });
}

function sendApproverDecisionEmail_(b) {
  const baseUrl = ScriptApp.getService().getUrl();
  const token = signToken_(b.bookingId);
  const approveUrl = baseUrl + '?action=approve&id=' + encodeURIComponent(b.bookingId) + '&token=' + encodeURIComponent(token);
  const rejectUrl = baseUrl + '?action=reject&id=' + encodeURIComponent(b.bookingId) + '&token=' + encodeURIComponent(token);

  const subject = '[Action Required] Crucible Slot Request: ' + b.resourceName + ' (' + b.dateStr + ' ' + b.startTime + ')';
  const htmlBody =
    '<div style="font-family:Arial,sans-serif; max-width:600px; color:#2f2b36;">' +
    '<h2 style="margin-bottom:8px;">New Equipment / Room Slot Request</h2>' +
    '<p style="color:#76747b; margin-top:0;">Ref: <strong>' + esc_(b.bookingId) + '</strong></p>' +
    '<table style="width:100%; border-collapse:collapse; margin:16px 0; font-size:14px;">' +
    '<tr><td style="padding:6px 0;"><strong>Resource:</strong></td><td>' + esc_(b.resourceName) + '</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Date &amp; Time:</strong></td><td>' + esc_(b.dateStr) + ', ' + esc_(b.startTime) + ' – ' + esc_(b.endTime) + ' IST</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Requester:</strong></td><td>' + esc_(b.name) + ' (' + esc_(b.email) + ')</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Phone:</strong></td><td>' + esc_(b.phone) + '</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Institution:</strong></td><td>' + esc_(b.institution) + '</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Group Size:</strong></td><td>' + esc_(b.groupSize) + '</td></tr>' +
    '<tr><td style="padding:6px 0;"><strong>Notes:</strong></td><td>' + esc_(b.notes || 'None') + '</td></tr>' +
    '</table>' +
    '<div style="margin:24px 0;">' +
    '<a href="' + approveUrl + '" style="display:inline-block; background:#1b7f4b; color:#ffffff; text-decoration:none; padding:12px 22px; border-radius:999px; font-weight:bold; margin-right:12px;">&#10003; Approve &amp; Sync Calendar</a>' +
    '<a href="' + rejectUrl + '" style="display:inline-block; background:#b42318; color:#ffffff; text-decoration:none; padding:12px 22px; border-radius:999px; font-weight:bold;">&#10007; Reject Request</a>' +
    '</div>' +
    '<p style="font-size:12px; color:#76747b;">Approving automatically adds this slot to Google Calendar and sends a calendar invitation to the requester.</p>' +
    '</div>';

  MailApp.sendEmail({
    to: CONFIG.APPROVER_EMAIL,
    subject: subject,
    htmlBody: htmlBody,
    name: CONFIG.SENDER_NAME,
    replyTo: b.email
  });
}

function sendRequesterApprovedEmail_(b) {
  const subject = '[Approved] Crucible Slot Confirmed — ' + b.resourceName + ' (' + b.date + ')';
  const body =
    'Dear ' + b.name + ',\n\n' +
    'Your booking request at Crucible — The Science Exploratorium, IISER TVM has been APPROVED!\n\n' +
    'Reference ID: ' + b.bookingId + '\n' +
    'Room / Equipment: ' + b.resourceName + '\n' +
    'Confirmed Slot: ' + b.date + ', ' + b.startTime + ' – ' + b.endTime + ' IST\n' +
    'Location: ' + CONFIG.LOCATION + '\n\n' +
    'A Google Calendar invitation has also been sent to your email.\n' +
    'Please arrive 10 minutes before your scheduled slot and follow all lab safety instructions.\n\n' +
    'Warm regards,\n' + CONFIG.SENDER_NAME;

  MailApp.sendEmail({ to: b.email, subject: subject, body: body, name: CONFIG.SENDER_NAME, replyTo: CONFIG.PUBLIC_CONTACT_EMAIL });
}

function sendRequesterRejectedEmail_(b, reason) {
  const subject = '[Update] Crucible Slot Request (' + b.bookingId + ')';
  const body =
    'Dear ' + b.name + ',\n\n' +
    'Thank you for your interest in visiting Crucible at IISER Thiruvananthapuram.\n' +
    'Unfortunately, we are unable to confirm your requested slot for ' + b.resourceName + ' on ' + b.date + ' at ' + b.startTime + ' IST.\n' +
    (reason ? '\nNote from coordinator: ' + reason + '\n' : '') +
    '\nPlease feel free to request an alternate date/time on our website or write to ' + CONFIG.PUBLIC_CONTACT_EMAIL + '.\n\n' +
    'Warm regards,\n' + CONFIG.SENDER_NAME;

  MailApp.sendEmail({ to: b.email, subject: subject, body: body, name: CONFIG.SENDER_NAME, replyTo: CONFIG.PUBLIC_CONTACT_EMAIL });
}

// ---------------------------------------------------------------------------
// 10. HELPERS (Sheet, Calendar, Time, HMAC Token, Response Builders)
// ---------------------------------------------------------------------------
function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    sheet.appendRow(SHEET_HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function getCalendar_(calendarId) {
  if (!calendarId || calendarId === 'primary') {
    return CalendarApp.getDefaultCalendar();
  }
  return CalendarApp.getCalendarById(calendarId) || CalendarApp.getDefaultCalendar();
}

function getRowsForDateAndResource_(dateStr, resourceId) {
  const sheet = getOrCreateSheet_();
  const values = sheet.getDataRange().getValues();
  const matches = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    const rowDate = formatCellDate_(r[5]);
    if (rowDate === dateStr && String(r[3]) === resourceId) {
      matches.push({
        bookingId: r[0],
        status: r[2],
        resourceId: r[3],
        date: rowDate,
        startTime: formatCellTime_(r[6]),
        endTime: formatCellTime_(r[7]),
        durationMin: r[8],
        bufferMin: r[9]
      });
    }
  }
  return matches;
}

function findBookingRow_(bookingId) {
  const sheet = getOrCreateSheet_();
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(bookingId)) {
      const r = values[i];
      return {
        sheet,
        rowNum: i + 1,
        booking: {
          bookingId: r[0],
          createdAt: r[1],
          status: r[2],
          resourceId: r[3],
          resourceName: r[4],
          date: formatCellDate_(r[5]),
          startTime: formatCellTime_(r[6]),
          endTime: formatCellTime_(r[7]),
          durationMin: r[8],
          bufferMin: r[9],
          name: r[10],
          email: r[11],
          phone: r[12],
          institution: r[13],
          groupSize: r[14],
          notes: r[15],
          calendarEventId: r[16]
        }
      };
    }
  }
  return null;
}

function formatCellDate_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  return String(val || '').trim();
}

function formatCellTime_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, CONFIG.TIMEZONE, 'HH:mm');
  }
  return String(val || '').trim();
}

function parseIST_(dateStr, hhmm) {
  return new Date(dateStr + 'T' + hhmm + ':00+05:30');
}

function timeToMin_(hhmm) {
  const parts = String(hhmm).split(':').map(Number);
  return parts[0] * 60 + parts[1];
}

function minToTime_(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function overlaps_(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

function signToken_(bookingId) {
  const secret = PropertiesService.getScriptProperties().getProperty('APPROVAL_SECRET') || 'change-me';
  const sig = Utilities.computeHmacSha256Signature(String(bookingId), secret);
  return Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
}

function verifyToken_(bookingId, token) {
  if (!bookingId || !token) return false;
  return signToken_(bookingId) === String(token);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function htmlResponse_(html) {
  return HtmlService.createHtmlOutput(html)
    .setTitle('Crucible Booking Coordinator')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function renderPage_(title, bodyHtml, accentColor, wide) {
  const maxW = wide ? '1100px' : '580px';
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;background:#f7f7f9;color:#2f2b36;padding:32px 16px;margin:0;}' +
    '.card{max-width:' + maxW + ';margin:0 auto;background:#fff;border-radius:12px;border-top:5px solid ' + accentColor + ';padding:28px;box-shadow:0 8px 24px rgba(0,0,0,0.08);}' +
    'h1{margin-top:0;font-size:24px;}td,th{border-bottom:1px solid #e6e6ee;padding:10px;vertical-align:top;}</style></head>' +
    '<body><div class="card"><h1>' + title + '</h1>' + bodyHtml + '</div></body></html>'
  );
}

function esc_(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
