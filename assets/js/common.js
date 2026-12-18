/**
 * Shared UI helpers: mobile nav, carousels, lightbox, accordions, tabs.
 */
(function () {
  // Mobile nav toggle
  const navToggle = document.querySelector('[data-nav-toggle]');
  const mainNav = document.querySelector('[data-main-nav]');
  if (navToggle && mainNav) {
    navToggle.addEventListener('click', () => {
      const open = mainNav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  // Lightbox (singleton)
  let lightboxEl = null;
  let lightboxImg = null;

  function ensureLightbox() {
    if (lightboxEl) return;
    lightboxEl = document.createElement('div');
    lightboxEl.className = 'lightbox';
    lightboxEl.setAttribute('role', 'dialog');
    lightboxEl.setAttribute('aria-modal', 'true');
    lightboxEl.innerHTML = `
      <button class="lightbox-close" type="button" aria-label="Close image preview">&times;</button>
      <img alt="Expanded photo preview" />
    `;
    document.body.appendChild(lightboxEl);
    lightboxImg = lightboxEl.querySelector('img');
    const closeBtn = lightboxEl.querySelector('.lightbox-close');
    const close = () => lightboxEl.classList.remove('open');
    closeBtn.addEventListener('click', close);
    lightboxEl.addEventListener('click', (e) => {
      if (e.target === lightboxEl) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && lightboxEl.classList.contains('open')) close();
    });
  }

  window.openLightbox = function (src, alt) {
    ensureLightbox();
    lightboxImg.src = src;
    lightboxImg.alt = alt || 'Photo preview';
    lightboxEl.classList.add('open');
  };

  // Delegate lightbox clicks on any [data-lightbox] element
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-lightbox]');
    if (!trigger) return;
    const img = trigger.tagName === 'IMG' ? trigger : trigger.querySelector('img');
    if (img && img.src) {
      window.openLightbox(img.getAttribute('src'), img.alt);
    }
  });

  // Wire horizontal carousels
  window.initCarousel = function (shell) {
    if (!shell) return;
    const track = shell.querySelector('.carousel-track');
    const prev = shell.querySelector('.carousel-btn.prev');
    const next = shell.querySelector('.carousel-btn.next');
    if (!track) return;
    const step = () => Math.max(260, Math.round(track.clientWidth * 0.72));
    if (prev) prev.addEventListener('click', () => track.scrollBy({ left: -step(), behavior: 'smooth' }));
    if (next) next.addEventListener('click', () => track.scrollBy({ left: step(), behavior: 'smooth' }));
  };

  document.querySelectorAll('.carousel-shell').forEach(window.initCarousel);

  // Tabs
  document.querySelectorAll('[data-tabs]').forEach((group) => {
    const buttons = group.querySelectorAll('[data-tab-target]');
    const panels = group.querySelectorAll('[data-tab-panel]');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab-target');
        buttons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        panels.forEach((p) => {
          p.classList.toggle('active', p.getAttribute('data-tab-panel') === target);
        });
      });
    });
  });

  // Accordions (supports single-open when data-accordion="single")
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-accordion-trigger]');
    if (!trigger) return;
    const item = trigger.closest('[data-accordion-item]');
    const group = trigger.closest('[data-accordion]');
    if (!item) return;
    const isOpen = item.classList.contains('open');
    if (group && group.getAttribute('data-accordion') === 'single') {
      group.querySelectorAll('[data-accordion-item]').forEach((el) => {
        el.classList.remove('open');
        const t = el.querySelector('[data-accordion-trigger]');
        if (t) t.setAttribute('aria-expanded', 'false');
      });
    }
    item.classList.toggle('open', !isOpen);
    trigger.setAttribute('aria-expanded', String(!isOpen));
  });
})();
