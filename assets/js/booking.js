/**
 * Interactive Equipment & Room Slot Booking Engine
 * Connects to Google Apps Script Web App (backend/Code.gs) for live Google Calendar
 * availability, pending-slot locking, and manual-approval booking requests.
 * Runs cleanly in local Demo Mode when CRUCIBLE_CONFIG.BOOKING_API_URL is blank.
 */
(async function () {
  const cfg = window.CRUCIBLE_CONFIG || {};
  const API_URL = (cfg.BOOKING_API_URL || '').trim();
  const IS_LIVE = Boolean(API_URL);

  // DOM references
  const bannerEl = document.getElementById('config-banner');
  const selectorEl = document.getElementById('resource-selector');
  const monthLabelEl = document.getElementById('cal-month-label');
  const calDaysEl = document.getElementById('cal-days');
  const calPrevBtn = document.getElementById('cal-prev');
  const calNextBtn = document.getElementById('cal-next');
  const slotsDateLabelEl = document.getElementById('slots-date-label');
  const slotsContainerEl = document.getElementById('slots-container');
  const summaryCardEl = document.getElementById('booking-summary-card');
  const formEl = document.getElementById('booking-form');
  const submitBtn = document.getElementById('submit-booking-btn');
  const feedbackEl = document.getElementById('booking-feedback');
  const groupSizeInput = document.getElementById('req-size');

  let siteMeta = null;
  let resources = [];
  let activeResource = null;
  let viewYear = 0;
  let viewMonth = 0; // 0-indexed
  let selectedDateStr = null; // YYYY-MM-DD
  let selectedSlot = null; // { time: "13:00", label: "1:00 pm" }
  const demoLockedSlots = new Map(); // key: `${resourceId}|${date}` -> Map(time -> 'pending')

  // Helper: current IST date parts
  function getTodayIST() {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return {
      year: Number(map.year),
      month: Number(map.month) - 1,
      day: Number(map.day),
      hour: Number(map.hour),
      minute: Number(map.minute),
      dateStr: `${map.year}-${map.month}-${map.day}`
    };
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toDateStr(y, mZero, d) {
    return `${y}-${pad2(mZero + 1)}-${pad2(d)}`;
  }

  function parseTimeMin(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function format12h(totalMin) {
    const h24 = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const ampm = h24 >= 12 ? 'pm' : 'am';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${pad2(m)} ${ampm}`;
  }

  function formatHHMM(totalMin) {
    return `${pad2(Math.floor(totalMin / 60))}:${pad2(totalMin % 60)}`;
  }

  function formatPrettyDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(dt);
  }

  function isDateAllowed(resource, y, mZero, d) {
    const today = getTodayIST();
    const candidateStr = toDateStr(y, mZero, d);
    if (candidateStr < today.dateStr) return false;
    const dow = new Date(Date.UTC(y, mZero, d)).getUTCDay(); // 0=Sun..6=Sat
    return resource.days.includes(dow);
  }

  function findNextAllowedDate(resource) {
    const today = getTodayIST();
    let dt = new Date(Date.UTC(today.year, today.month, today.day));
    for (let i = 0; i < 60; i++) {
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth();
      const d = dt.getUTCDate();
      if (isDateAllowed(resource, y, m, d)) {
        return { y, m, d, dateStr: toDateStr(y, m, d) };
      }
      dt.setUTCDate(dt.getUTCDate() + 1);
    }
    return { y: today.year, m: today.month, d: today.day, dateStr: today.dateStr };
  }

  function buildBaseSlots(resource, dateStr) {
    const startMin = parseTimeMin(resource.startTime);
    const endMin = parseTimeMin(resource.endTime);
    const step = resource.slotStepMin || 30;
    const today = getTodayIST();
    const isToday = dateStr === today.dateStr;
    const nowMin = today.hour * 60 + today.minute;

    const out = [];
    for (let t = startMin; t <= endMin; t += step) {
      const time = formatHHMM(t);
      const label = format12h(t);
      const pastToday = isToday && t <= nowMin + 30;
      out.push({
        time,
        endTime: formatHHMM(t + resource.durationMin),
        label,
        status: pastToday ? 'past' : 'available'
      });
    }
    return out;
  }

  function renderBanner() {
    if (!bannerEl) return;
    bannerEl.style.display = 'flex';
    if (IS_LIVE) {
      bannerEl.className = 'config-banner live';
      bannerEl.innerHTML = `
        <span><strong>Live Google Calendar Sync Active:</strong> Real-time slot availability is synced with <code>${cfg.APPROVER_EMAIL || 'crucible@iisertvm.ac.in'}</code>. Approved bookings automatically send a calendar invite.</span>
      `;
    } else {
      bannerEl.className = 'config-banner';
      bannerEl.innerHTML = `
        <span><strong>Preview Mode:</strong> Calendar &amp; slot picker are ready. To activate live Google Calendar sync and approval emails, deploy <code>backend/Code.gs</code> under <code>crucible@iisertvm.ac.in</code> and paste the Web App URL into <code>assets/js/config.js</code>.</span>
      `;
    }
  }

  function renderResourceSelector() {
    selectorEl.innerHTML = resources.map((r) => `
      <button
        type="button"
        role="tab"
        class="resource-tab ${r.id === activeResource.id ? 'active' : ''}"
        aria-selected="${r.id === activeResource.id}"
        data-resource-id="${r.id}">
        <span>${r.name}</span>
        <span class="cat-tag">${r.category}</span>
      </button>
    `).join('');

    selectorEl.querySelectorAll('[data-resource-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-resource-id');
        selectResource(id, true);
      });
    });
  }

  function renderSummary() {
    const r = activeResource;
    const slotText = selectedSlot
      ? `${formatPrettyDate(selectedDateStr)} at ${selectedSlot.label} (${r.durationMin} min IST)`
      : 'No time slot selected yet';

    if (groupSizeInput) {
      groupSizeInput.max = String(r.maxGroupSize || 40);
      if (Number(groupSizeInput.value) > r.maxGroupSize) {
        groupSizeInput.value = String(r.maxGroupSize);
      }
    }

    summaryCardEl.innerHTML = `
      <span class="resource-badge">${r.category}</span>
      <h3>${r.name}</h3>
      <p class="summary-tagline">${r.description}</p>
      <div class="summary-kv">
        <div><strong>Selected Slot:</strong> ${slotText}</div>
        <div><strong>Duration:</strong> ${r.durationMin} min${r.bufferMin ? ` + ${r.bufferMin} min turnaround buffer` : ''}</div>
        <div><strong>Max Group Size:</strong> Up to ${r.maxGroupSize} visitors</div>
        <div><strong>Approval:</strong> Manual review by ${siteMeta.contactEmail} &rarr; Google Calendar sync</div>
        <div><strong>Location:</strong> ${siteMeta.location}</div>
      </div>
    `;

    submitBtn.disabled = !selectedSlot;
    submitBtn.textContent = selectedSlot
      ? `Request ${selectedSlot.label} Slot`
      : 'Select a Time Slot to Request';
  }

  function renderCalendar() {
    const monthDate = new Date(Date.UTC(viewYear, viewMonth, 1));
    monthLabelEl.textContent = new Intl.DateTimeFormat('en-IN', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(monthDate);

    const firstDow = monthDate.getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    const cells = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push('<span></span>');
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = toDateStr(viewYear, viewMonth, day);
      const allowed = isDateAllowed(activeResource, viewYear, viewMonth, day);
      const isSelected = ds === selectedDateStr;
      const classes = ['cal-day'];
      if (allowed) classes.push('available');
      if (isSelected) classes.push('selected');
      cells.push(`
        <button
          type="button"
          class="${classes.join(' ')}"
          data-date="${ds}"
          ${allowed ? '' : 'disabled'}>
          ${day}
        </button>
      `);
    }
    calDaysEl.innerHTML = cells.join('');

    calDaysEl.querySelectorAll('button[data-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDateStr = btn.getAttribute('data-date');
        selectedSlot = null;
        clearFeedback();
        renderCalendar();
        renderSummary();
        loadSlotsForSelectedDate();
      });
    });
  }

  async function loadSlotsForSelectedDate() {
    slotsDateLabelEl.textContent = `Availability for ${formatPrettyDate(selectedDateStr)}`;
    let slots = buildBaseSlots(activeResource, selectedDateStr);

    if (IS_LIVE) {
      slotsContainerEl.innerHTML = `<div class="slots-loading" style="grid-column:1/-1;">Checking live Google Calendar availability...</div>`;
      try {
        const url = `${API_URL}?action=availability&resourceId=${encodeURIComponent(activeResource.id)}&date=${encodeURIComponent(selectedDateStr)}`;
        const resp = await fetch(url);
        const data = await resp.json();
        if (data && data.ok && Array.isArray(data.slots)) {
          const serverMap = new Map(data.slots.map((s) => [s.time, s.status]));
          slots = slots.map((s) => {
            const st = serverMap.get(s.time);
            if (st && st !== 'available') return { ...s, status: st };
            return s;
          });
        }
      } catch (err) {
        console.error('Availability fetch error:', err);
        slotsContainerEl.innerHTML = `<div class="slots-loading" style="grid-column:1/-1; color:#b42318;">Could not reach live booking backend. Please retry or email ${siteMeta.contactEmail}.</div>`;
        return;
      }
    } else {
      // Apply any local demo bookings from this session
      const key = `${activeResource.id}|${selectedDateStr}`;
      const localMap = demoLockedSlots.get(key);
      if (localMap) {
        slots = slots.map((s) => (localMap.has(s.time) ? { ...s, status: localMap.get(s.time) } : s));
      }
    }

    renderSlots(slots);
  }

  function renderSlots(slots) {
    if (!slots.length) {
      slotsContainerEl.innerHTML = `<div class="slots-loading" style="grid-column:1/-1;">No slots scheduled on this date.</div>`;
      return;
    }

    slotsContainerEl.innerHTML = slots.map((s) => {
      const isSelected = selectedSlot && selectedSlot.time === s.time;
      const disabled = s.status !== 'available';
      const classes = ['slot-pill'];
      if (isSelected) classes.push('selected');
      if (s.status === 'pending') classes.push('pending-slot');

      let tag = '';
      if (s.status === 'booked') tag = `<span class="slot-status-tag">Booked</span>`;
      else if (s.status === 'pending') tag = `<span class="slot-status-tag">Pending Approval</span>`;
      else if (s.status === 'past') tag = `<span class="slot-status-tag">Unavailable</span>`;

      return `
        <button
          type="button"
          class="${classes.join(' ')}"
          data-slot-time="${s.time}"
          data-slot-label="${s.label}"
          ${disabled ? 'disabled' : ''}>
          <span>${s.label}</span>
          ${tag}
        </button>
      `;
    }).join('');

    slotsContainerEl.querySelectorAll('button[data-slot-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSlot = {
          time: btn.getAttribute('data-slot-time'),
          label: btn.getAttribute('data-slot-label')
        };
        clearFeedback();
        slotsContainerEl.querySelectorAll('.slot-pill').forEach((b) => {
          b.classList.toggle('selected', b === btn);
        });
        renderSummary();
      });
    });
  }

  function clearFeedback() {
    feedbackEl.className = 'booking-feedback';
    feedbackEl.innerHTML = '';
  }

  function showFeedback(type, html) {
    feedbackEl.className = `booking-feedback ${type}`;
    feedbackEl.innerHTML = html;
  }

  function selectResource(resourceId, updateUrl) {
    const found = resources.find((r) => r.id === resourceId) || resources[0];
    activeResource = found;
    selectedSlot = null;
    clearFeedback();

    const next = findNextAllowedDate(activeResource);
    viewYear = next.y;
    viewMonth = next.m;
    selectedDateStr = next.dateStr;

    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set('resource', activeResource.id);
      window.history.replaceState({}, '', url);
    }

    renderResourceSelector();
    renderCalendar();
    renderSummary();
    loadSlotsForSelectedDate();
  }

  // Month Navigation
  calPrevBtn.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    renderCalendar();
  });

  calNextBtn.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    renderCalendar();
  });

  // Form Submission
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    if (!selectedSlot || !selectedDateStr) {
      showFeedback('error', 'Please select a date and an available time slot first.');
      return;
    }

    const name = formEl.name.value.trim();
    const email = formEl.email.value.trim();
    const phone = formEl.phone.value.trim();
    const institution = formEl.institution.value.trim();
    const groupSize = Number(formEl.groupSize.value);
    const notes = formEl.notes.value.trim();

    if (!name || !email || !phone || !institution) {
      showFeedback('error', 'Please fill in all required fields (Name, Email, Phone, and School/Institution).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showFeedback('error', 'Please enter a valid email address.');
      return;
    }
    if (!Number.isFinite(groupSize) || groupSize < 1 || groupSize > activeResource.maxGroupSize) {
      showFeedback('error', `Group size must be between 1 and ${activeResource.maxGroupSize} for ${activeResource.name}.`);
      return;
    }

    const payload = {
      action: 'book',
      resourceId: activeResource.id,
      resourceName: activeResource.name,
      category: activeResource.category,
      date: selectedDateStr,
      startTime: selectedSlot.time,
      durationMin: activeResource.durationMin,
      bufferMin: activeResource.bufferMin || 0,
      name,
      email,
      phone,
      institution,
      groupSize,
      notes
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting request...';

    if (!IS_LIVE) {
      // Demo mode simulation
      const refId = `CRB-DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
      const key = `${activeResource.id}|${selectedDateStr}`;
      if (!demoLockedSlots.has(key)) demoLockedSlots.set(key, new Map());
      demoLockedSlots.get(key).set(selectedSlot.time, 'pending');

      const bookedLabel = selectedSlot.label;
      selectedSlot = null;
      formEl.reset();
      groupSizeInput.value = '1';
      renderSummary();
      loadSlotsForSelectedDate();

      showFeedback(
        'success',
        `<strong>Preview Request Recorded (${refId})</strong><br/>` +
        `${activeResource.name} on ${formatPrettyDate(selectedDateStr)} at ${bookedLabel} IST is now marked <em>Pending Approval</em> in this preview.<br/>` +
        `<small>Once you connect <code>backend/Code.gs</code> in <code>assets/js/config.js</code>, this request will email <strong>${siteMeta.contactEmail}</strong> with one-click Approve/Reject buttons and auto-sync to Google Calendar.</small>`
      );
      return;
    }

    try {
      // Send as text/plain so Google Apps Script receives POST without CORS preflight failure
      const resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const result = await resp.json();

      if (!result.ok) {
        showFeedback('error', result.error || 'This slot is no longer available. Please pick another time.');
        selectedSlot = null;
        renderSummary();
        loadSlotsForSelectedDate();
        return;
      }

      const bookedLabel = selectedSlot.label;
      selectedSlot = null;
      formEl.reset();
      groupSizeInput.value = '1';
      renderSummary();
      loadSlotsForSelectedDate();

      showFeedback(
        'success',
        `<strong>Booking Request Received (Ref: ${result.bookingId})</strong><br/>` +
        `Your request for <strong>${activeResource.name}</strong> on <strong>${formatPrettyDate(selectedDateStr)}</strong> at <strong>${bookedLabel} IST</strong> has been sent to <strong>${siteMeta.contactEmail}</strong> for manual approval.<br/>` +
        `Once approved, you will automatically receive a confirmation email and a Google Calendar invitation.`
      );
    } catch (err) {
      console.error('Booking submission error:', err);
      showFeedback('error', `Could not submit request right now. Please try again or email ${siteMeta.contactEmail}.`);
      submitBtn.disabled = false;
      submitBtn.textContent = `Request ${selectedSlot.label} Slot`;
    }
  });

  // Boot
  try {
    const res = await fetch('assets/data/resources.json');
    siteMeta = await res.json();
    resources = siteMeta.resources || [];
    renderBanner();

    const params = new URLSearchParams(window.location.search);
    const initialId = params.get('resource') || (resources[0] && resources[0].id);
    if (resources.length) {
      selectResource(initialId, false);
    }
  } catch (err) {
    console.error('Failed to initialize booking page:', err);
    showFeedback('error', 'Failed to load bookable rooms configuration.');
  }
})();
