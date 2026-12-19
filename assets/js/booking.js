/**
 * Interactive Equipment & Room Slot Booking Engine
 * Supports 2-hour standard slots (11:00 am – 1:00 pm & 3:00 pm – 5:00 pm IST)
 * PLUS Custom Time Requests, with live Google Calendar availability & manual approval.
 */
(async function () {
  const cfg = window.CRUCIBLE_CONFIG || {};
  const API_URL = (cfg.BOOKING_API_URL || '').trim();
  const TURNSTILE_SITE_KEY = (cfg.TURNSTILE_SITE_KEY || '').trim();
  const IS_LIVE = Boolean(API_URL);
  const COOLDOWN_KEY = 'crucible_booking_last_submit_ms';
  const CLIENT_COOLDOWN_MS = 60 * 1000;
  const MAX_ADVANCE_DAYS = 90;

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
  const challengeQuestionEl = document.getElementById('challenge-question');
  const challengeInputEl = document.getElementById('req-challenge-answer');
  const refreshChallengeBtn = document.getElementById('refresh-challenge-btn');
  const turnstileSlotEl = document.getElementById('turnstile-slot');

  let siteMeta = null;
  let resources = [];
  let activeResource = null;
  let viewYear = 0;
  let viewMonth = 0;
  let selectedDateStr = null;
  // selectedSlot: { time: "11:00", endTime: "13:00", label: "11:00 am – 1:00 pm", isCustom: false }
  let selectedSlot = null;
  let customStart = '09:30';
  let customEnd = '11:30';
  const demoLockedSlots = new Map();
  let formLoadedAt = Date.now();
  let challengeState = { mode: 'loading', nonce: '', ts: 0, sig: '', expectedLocal: null, minFillMs: 3000 };
  let turnstileToken = '';
  let turnstileWidgetId = null;

  function setLocalChallenge() {
    const a = 2 + Math.floor(Math.random() * 8);
    const b = 2 + Math.floor(Math.random() * 8);
    challengeState = {
      mode: 'local',
      nonce: '',
      ts: Date.now(),
      sig: '',
      expectedLocal: String(a + b),
      minFillMs: 3000
    };
    if (challengeQuestionEl) challengeQuestionEl.textContent = `What is ${a} + ${b}?`;
    if (challengeInputEl) challengeInputEl.value = '';
    formLoadedAt = Date.now();
  }

  async function loadChallenge() {
    if (challengeQuestionEl) challengeQuestionEl.textContent = 'Loading...';
    if (challengeInputEl) challengeInputEl.value = '';
    if (!IS_LIVE) {
      setLocalChallenge();
      return;
    }
    try {
      const resp = await fetch(`${API_URL}?action=challenge`, { cache: 'no-store' });
      const data = await resp.json();
      if (data && data.ok && data.nonce && data.ts && data.sig && data.question) {
        challengeState = {
          mode: 'server',
          nonce: data.nonce,
          ts: Number(data.ts),
          sig: data.sig,
          expectedLocal: null,
          minFillMs: Number(data.minFillMs || 3000)
        };
        if (challengeQuestionEl) challengeQuestionEl.textContent = data.question;
        formLoadedAt = Date.now();
        return;
      }
    } catch (err) {
      console.warn('Challenge fetch fell back to local check:', err);
    }
    setLocalChallenge();
  }

  function initTurnstileIfConfigured() {
    if (!TURNSTILE_SITE_KEY || !turnstileSlotEl) return;
    turnstileSlotEl.style.display = 'block';
    const renderWidget = () => {
      if (!window.turnstile) return;
      turnstileWidgetId = window.turnstile.render(turnstileSlotEl, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: (token) => { turnstileToken = token || ''; },
        'expired-callback': () => { turnstileToken = ''; },
        'error-callback': () => { turnstileToken = ''; }
      });
    };
    if (window.turnstile) {
      renderWidget();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = renderWidget;
    document.head.appendChild(script);
  }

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
    const [h, m] = String(hhmm).split(':').map(Number);
    return h * 60 + m;
  }

  function format12h(hhmm) {
    const totalMin = parseTimeMin(hhmm);
    const h24 = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const ampm = h24 >= 12 ? 'pm' : 'am';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${pad2(m)} ${ampm}`;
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
    const maxDt = new Date(Date.UTC(today.year, today.month, today.day + MAX_ADVANCE_DAYS));
    const maxStr = toDateStr(maxDt.getUTCFullYear(), maxDt.getUTCMonth(), maxDt.getUTCDate());
    if (candidateStr > maxStr) return false;
    const dow = new Date(Date.UTC(y, mZero, d)).getUTCDay();
    return resource.days.includes(dow);
  }

  function findNextAllowedDate(resource) {
    const today = getTodayIST();
    const nowMin = today.hour * 60 + today.minute;
    const slotDefs = getSlotDefs(resource);
    const lastSlotStart = Math.max(...slotDefs.map((s) => parseTimeMin(s.start)));
    const dt = new Date(Date.UTC(today.year, today.month, today.day));
    // If today's last standard slot is already past (within 30 min), start looking from tomorrow
    if (nowMin + 30 >= lastSlotStart) {
      dt.setUTCDate(dt.getUTCDate() + 1);
    }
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

  function getSlotDefs(resource) {
    if (Array.isArray(resource.slots) && resource.slots.length) {
      return resource.slots;
    }
    return [
      { start: '11:00', end: '13:00', label: '11:00 am – 1:00 pm', period: 'Morning · 2 hr' },
      { start: '15:00', end: '17:00', label: '3:00 pm – 5:00 pm', period: 'Afternoon · 2 hr' }
    ];
  }

  function buildBaseSlots(resource, dateStr) {
    const today = getTodayIST();
    const isToday = dateStr === today.dateStr;
    const nowMin = today.hour * 60 + today.minute;

    return getSlotDefs(resource).map((s) => {
      const startMin = parseTimeMin(s.start);
      const pastToday = isToday && startMin <= nowMin + 30;
      return {
        time: s.start,
        endTime: s.end,
        label: s.label || `${format12h(s.start)} – ${format12h(s.end)}`,
        period: s.period || '2 hr',
        status: pastToday ? 'past' : 'available'
      };
    });
  }

  function renderBanner() {
    if (!bannerEl) return;
    bannerEl.style.display = 'flex';
    if (IS_LIVE) {
      bannerEl.className = 'config-banner live';
      bannerEl.innerHTML = `
        <span><strong>Live Google Calendar Sync Active:</strong> Real-time slot availability is synced with Crucible's booking calendar. Approved bookings automatically send a Google Calendar invite.</span>
      `;
    } else {
      bannerEl.className = 'config-banner';
      bannerEl.innerHTML = `
        <span><strong>Preview Mode:</strong> Calendar &amp; slot picker are ready. To activate live Google Calendar sync and approval emails, deploy <code>backend/Code.gs</code> under <code>crucible.booking@gmail.com</code> and paste the Web App URL into <code>assets/js/config.js</code>.</span>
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
        selectResource(btn.getAttribute('data-resource-id'), true);
      });
    });
  }

  function getEffectiveDurationMin() {
    if (!selectedSlot) return activeResource.durationMin || 120;
    const diff = parseTimeMin(selectedSlot.endTime) - parseTimeMin(selectedSlot.time);
    return diff > 0 ? diff : 120;
  }

  function renderSummary() {
    const r = activeResource;
    let slotText = 'No time slot selected yet';
    let isValidCustom = true;

    if (selectedSlot) {
      if (selectedSlot.isCustom) {
        const dur = parseTimeMin(selectedSlot.endTime) - parseTimeMin(selectedSlot.time);
        if (dur >= 30 && dur <= 480) {
          slotText = `${formatPrettyDate(selectedDateStr)}, ${format12h(selectedSlot.time)} – ${format12h(selectedSlot.endTime)} IST (Custom Request · ${dur} min)`;
        } else {
          isValidCustom = false;
          slotText = 'End time must be at least 30 min after start time';
        }
      } else {
        slotText = `${formatPrettyDate(selectedDateStr)}, ${selectedSlot.label} IST`;
      }
    }

    if (groupSizeInput) {
      groupSizeInput.max = String(r.maxGroupSize || 40);
      if (Number(groupSizeInput.value) > r.maxGroupSize) {
        groupSizeInput.value = String(r.maxGroupSize);
      }
    }

    const selectedTextEl = document.getElementById('selected-slot-text');
    const selectedBannerEl = document.getElementById('selected-slot-banner');
    if (selectedTextEl) selectedTextEl.textContent = slotText;
    if (selectedBannerEl) {
      selectedBannerEl.classList.toggle('ready', Boolean(selectedSlot && isValidCustom));
    }

    summaryCardEl.innerHTML = `
      <div class="summary-strip-main">
        <span class="resource-badge" style="margin-bottom:0;">${r.category}</span>
        <strong>${r.name}</strong>
        <span class="summary-strip-desc">${r.description}</span>
      </div>
      <div class="summary-strip-chips">
        <span>Max ${r.maxGroupSize} visitors</span>
        <span>${getEffectiveDurationMin()} min${r.bufferMin ? ` + ${r.bufferMin}m prep` : ''}</span>
        <span>Manual Approval &rarr; Google Calendar</span>
      </div>
    `;

    submitBtn.disabled = !selectedSlot || !isValidCustom;
    if (!selectedSlot) {
      submitBtn.textContent = 'Select a Time Slot to Request';
    } else if (!isValidCustom) {
      submitBtn.textContent = 'Fix Custom Time Range';
    } else if (selectedSlot.isCustom) {
      submitBtn.textContent = `Request Custom Time (${format12h(selectedSlot.time)} – ${format12h(selectedSlot.endTime)})`;
    } else {
      submitBtn.textContent = `Request ${selectedSlot.label} Slot`;
    }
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
    for (let i = 0; i < firstDow; i++) cells.push('<span></span>');
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = toDateStr(viewYear, viewMonth, day);
      const allowed = isDateAllowed(activeResource, viewYear, viewMonth, day);
      const isSelected = ds === selectedDateStr;
      const classes = ['cal-day'];
      if (allowed) classes.push('available');
      if (isSelected) classes.push('selected');
      cells.push(`
        <button type="button" class="${classes.join(' ')}" data-date="${ds}" ${allowed ? '' : 'disabled'}>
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
        slotsContainerEl.innerHTML = `<div class="slots-loading" style="grid-column:1/-1; color:#fecaca;">Could not reach live booking backend. Please retry or email ${siteMeta.contactEmail}.</div>`;
        return;
      }
    } else {
      const key = `${activeResource.id}|${selectedDateStr}`;
      const localMap = demoLockedSlots.get(key);
      if (localMap) {
        slots = slots.map((s) => (localMap.has(s.time) ? { ...s, status: localMap.get(s.time) } : s));
      }
    }

    renderSlots(slots);
  }

  function renderSlots(slots) {
    const cardsHtml = slots.map((s) => {
      const isSelected = selectedSlot && !selectedSlot.isCustom && selectedSlot.time === s.time;
      const disabled = s.status !== 'available';
      const classes = ['slot-pill', 'slot-pill-wide'];
      if (isSelected) classes.push('selected');
      if (s.status === 'pending') classes.push('pending-slot');

      let tag = `<span class="slot-status-tag">${s.period}</span>`;
      if (s.status === 'booked') tag = `<span class="slot-status-tag">Booked</span>`;
      else if (s.status === 'pending') tag = `<span class="slot-status-tag">Pending Approval</span>`;
      else if (s.status === 'past') tag = `<span class="slot-status-tag">Unavailable</span>`;

      return `
        <button
          type="button"
          class="${classes.join(' ')}"
          data-slot-time="${s.time}"
          data-slot-end="${s.endTime}"
          data-slot-label="${s.label}"
          ${disabled ? 'disabled' : ''}>
          <span>${s.label}</span>
          ${tag}
        </button>
      `;
    }).join('');

    const isCustomSelected = Boolean(selectedSlot && selectedSlot.isCustom);
    const customHtml = (activeResource.allowCustomTime !== false) ? `
      <button
        type="button"
        class="slot-pill slot-pill-wide custom-slot-btn ${isCustomSelected ? 'selected' : ''}"
        data-custom-trigger>
        <span>Custom Time Request</span>
        <span class="slot-status-tag">Pick your preferred IST window</span>
      </button>
      <div id="custom-time-box" class="custom-time-box" style="display:${isCustomSelected ? 'block' : 'none'}; grid-column:1/-1;">
        <div class="form-row-2">
          <div class="form-field">
            <label for="custom-start-time">Preferred Start (IST)</label>
            <input id="custom-start-time" type="time" value="${customStart}" min="08:00" max="18:00" />
          </div>
          <div class="form-field">
            <label for="custom-end-time">Preferred End (IST)</label>
            <input id="custom-end-time" type="time" value="${customEnd}" min="08:30" max="19:00" />
          </div>
        </div>
        <p style="margin:8px 0 0; font-size:12px; color:var(--muted);">
          Custom timings are checked against Google Calendar and manually reviewed by the Crucible coordinator.
        </p>
      </div>
    ` : '';

    slotsContainerEl.innerHTML = cardsHtml + customHtml;

    slotsContainerEl.querySelectorAll('button[data-slot-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSlot = {
          time: btn.getAttribute('data-slot-time'),
          endTime: btn.getAttribute('data-slot-end'),
          label: btn.getAttribute('data-slot-label'),
          isCustom: false
        };
        clearFeedback();
        renderSlots(slots);
        renderSummary();
      });
    });

    const customBtn = slotsContainerEl.querySelector('[data-custom-trigger]');
    if (customBtn) {
      customBtn.addEventListener('click', () => {
        selectedSlot = {
          time: customStart,
          endTime: customEnd,
          label: `${format12h(customStart)} – ${format12h(customEnd)}`,
          isCustom: true
        };
        clearFeedback();
        renderSlots(slots);
        renderSummary();
      });
    }

    const startInput = document.getElementById('custom-start-time');
    const endInput = document.getElementById('custom-end-time');
    if (startInput && endInput) {
      const syncCustom = () => {
        customStart = startInput.value || '09:30';
        customEnd = endInput.value || '11:30';
        if (selectedSlot && selectedSlot.isCustom) {
          selectedSlot.time = customStart;
          selectedSlot.endTime = customEnd;
          selectedSlot.label = `${format12h(customStart)} – ${format12h(customEnd)}`;
          renderSummary();
        }
      };
      startInput.addEventListener('change', syncCustom);
      endInput.addEventListener('change', syncCustom);
    }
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

  calPrevBtn.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderCalendar();
  });

  calNextBtn.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendar();
  });

  if (refreshChallengeBtn) {
    refreshChallengeBtn.addEventListener('click', () => {
      clearFeedback();
      loadChallenge();
    });
  }

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    // 1) Honeypot check
    const honeypotVal = formEl.website ? formEl.website.value.trim() : '';
    if (honeypotVal) {
      showFeedback('error', 'Unable to process this request.');
      return;
    }

    // 2) Client-side burst cooldown (prevents rapid double-submits)
    try {
      const lastSubmit = Number(window.localStorage.getItem(COOLDOWN_KEY) || 0);
      const waitMs = CLIENT_COOLDOWN_MS - (Date.now() - lastSubmit);
      if (lastSubmit > 0 && waitMs > 0) {
        const waitSec = Math.ceil(waitMs / 1000);
        showFeedback('error', `Please wait ${waitSec} seconds before submitting another booking request.`);
        return;
      }
    } catch (_) {}

    if (!selectedSlot || !selectedDateStr) {
      showFeedback('error', 'Please select a date and time slot first.');
      return;
    }

    const durMin = getEffectiveDurationMin();
    if (selectedSlot.isCustom && (durMin < 30 || durMin > 480)) {
      showFeedback('error', 'Custom slot duration must be between 30 minutes and 8 hours.');
      return;
    }

    // 3) Minimum human fill time check
    const minFillMs = challengeState.minFillMs || 3000;
    if (Date.now() - formLoadedAt < minFillMs) {
      showFeedback('error', 'Please take a moment to review your details before submitting.');
      return;
    }

    const name = formEl.name.value.trim();
    const email = formEl.email.value.trim();
    const phone = formEl.phone.value.trim();
    const institution = formEl.institution.value.trim();
    const groupSize = Number(formEl.groupSize.value);
    const notes = formEl.notes.value.trim();
    const challengeAnswer = challengeInputEl ? challengeInputEl.value.trim() : '';

    if (!name || !email || !phone || !institution) {
      showFeedback('error', 'Please fill in all required fields (Name, Email, Phone, and School/Institution).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showFeedback('error', 'Please enter a valid email address.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      showFeedback('error', 'Please enter a valid phone number (7–15 digits).');
      return;
    }
    if (/(https?:\/\/|www\.)/i.test(name) || /(https?:\/\/|www\.)/i.test(institution)) {
      showFeedback('error', 'Links are not allowed in Name or Institution fields.');
      return;
    }
    if (!Number.isFinite(groupSize) || groupSize < 1 || groupSize > activeResource.maxGroupSize) {
      showFeedback('error', `Group size must be between 1 and ${activeResource.maxGroupSize} for ${activeResource.name}.`);
      return;
    }

    // 4) Quick Verification check
    if (!challengeAnswer) {
      showFeedback('error', 'Please enter the answer to the Quick Verification question.');
      if (challengeInputEl) challengeInputEl.focus();
      return;
    }
    if (challengeState.mode === 'local' && challengeAnswer !== challengeState.expectedLocal) {
      showFeedback('error', 'Incorrect verification answer. Please check the math and try again.');
      if (challengeInputEl) challengeInputEl.focus();
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      showFeedback('error', 'Please complete the anti-bot verification widget before submitting.');
      return;
    }

    const payload = {
      action: 'book',
      resourceId: activeResource.id,
      resourceName: activeResource.name,
      category: activeResource.category,
      date: selectedDateStr,
      startTime: selectedSlot.time,
      endTime: selectedSlot.endTime,
      durationMin: durMin,
      bufferMin: activeResource.bufferMin || 0,
      isCustomTime: Boolean(selectedSlot.isCustom),
      name,
      email,
      phone,
      institution,
      groupSize,
      notes,
      website: honeypotVal,
      challengeNonce: challengeState.nonce,
      challengeTs: challengeState.ts,
      challengeAnswer,
      challengeSig: challengeState.sig,
      turnstileToken
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting request...';

    if (!IS_LIVE) {
      const refId = `CRB-DEMO-${Math.floor(1000 + Math.random() * 9000)}`;
      const key = `${activeResource.id}|${selectedDateStr}`;
      if (!demoLockedSlots.has(key)) demoLockedSlots.set(key, new Map());
      if (!selectedSlot.isCustom) demoLockedSlots.get(key).set(selectedSlot.time, 'pending');

      try { window.localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch (_) {}

      const bookedLabel = selectedSlot.label;
      selectedSlot = null;
      formEl.reset();
      groupSizeInput.value = '1';
      renderSummary();
      loadSlotsForSelectedDate();
      loadChallenge();

      showFeedback(
        'success',
        `<strong>Preview Request Recorded (${refId})</strong><br/>` +
        `${activeResource.name} on ${formatPrettyDate(selectedDateStr)}, ${bookedLabel} IST.`
      );
      return;
    }

    try {
      const resp = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const result = await resp.json();

      if (!result.ok) {
        const errMsg = result.error || 'This slot is no longer available. Please pick another time.';
        showFeedback('error', errMsg);
        if (/expired|processed|verification/i.test(errMsg)) {
          loadChallenge();
        }
        if (/reserved|overlap|available|slot/i.test(errMsg)) {
          selectedSlot = null;
          loadSlotsForSelectedDate();
        }
        if (window.turnstile && turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
          turnstileToken = '';
        }
        renderSummary();
        return;
      }

      try { window.localStorage.setItem(COOLDOWN_KEY, String(Date.now())); } catch (_) {}

      const bookedLabel = selectedSlot.label;
      selectedSlot = null;
      formEl.reset();
      groupSizeInput.value = '1';
      renderSummary();
      loadSlotsForSelectedDate();
      loadChallenge();
      if (window.turnstile && turnstileWidgetId !== null) {
        window.turnstile.reset(turnstileWidgetId);
        turnstileToken = '';
      }

      showFeedback(
        'success',
        `<strong>Booking Request Received (Ref: ${result.bookingId})</strong><br/>` +
        `Your request for <strong>${activeResource.name}</strong> on <strong>${formatPrettyDate(selectedDateStr)}</strong> (${bookedLabel} IST) has been sent to the Crucible coordinator for manual approval.<br/>` +
        `Once approved, you will automatically receive a confirmation email and a Google Calendar invitation.<br/>` +
        `<em>Don't see our email? Please check your Spam/Junk folder and mark it as "Not spam".</em>`
      );
    } catch (err) {
      console.error('Booking submission error:', err);
      showFeedback('error', `Could not submit request right now. Please try again or email ${siteMeta.contactEmail}.`);
      submitBtn.disabled = false;
      renderSummary();
    }
  });

  try {
    const res = await fetch('assets/data/resources.json?v=4', { cache: 'no-store' });
    siteMeta = await res.json();
    resources = siteMeta.resources || [];
    renderBanner();
    loadChallenge();
    initTurnstileIfConfigured();

    const params = new URLSearchParams(window.location.search);
    const initialId = params.get('resource') || (resources[0] && resources[0].id);
    if (resources.length) selectResource(initialId, false);
  } catch (err) {
    console.error('Failed to initialize booking page:', err);
    showFeedback('error', 'Failed to load bookable rooms configuration.');
  }
})();
