/**
 * Exhibits List (exhibits.html) & Exhibit Detail (exhibit.html?slug=...)
 */
(async function () {
  try {
    const res = await fetch('assets/data/exhibits.json');
    const exhibits = await res.json();

    // LIST PAGE
    const gridEl = document.getElementById('exhibits-grid');
    if (gridEl) {
      const catButtons = document.querySelectorAll('[data-category-filter]');
      const resetBtn = document.getElementById('filter-reset-btn');
      const headingEl = document.getElementById('exhibits-list-heading');
      let activeCategory = null;

      function renderGrid() {
        const items = activeCategory
          ? exhibits.filter((e) => e.category === activeCategory)
          : exhibits;

        if (headingEl) {
          headingEl.textContent = activeCategory
            ? `Exhibit List — ${activeCategory}`
            : 'Exhibit List';
        }
        if (resetBtn) {
          resetBtn.classList.toggle('visible', Boolean(activeCategory));
        }

        if (!items.length) {
          gridEl.innerHTML = `
            <div style="grid-column:1/-1; text-align:center; padding:40px 16px; color:#76747b;">
              Exhibits for <strong>${activeCategory}</strong> are coming soon.
              <br/><br/>
              <button type="button" class="btn-outline" id="show-all-empty">Show All Exhibits</button>
            </div>
          `;
          const btn = document.getElementById('show-all-empty');
          if (btn) btn.addEventListener('click', clearFilter);
          return;
        }

        gridEl.innerHTML = items.map((ex) => `
          <article class="exhibit-card">
            <img class="exhibit-thumb" src="${ex.image}" alt="${ex.title}" loading="lazy" />
            <h2>${ex.title}</h2>
            <p>${ex.shortDescription || '&nbsp;'}</p>
            <a class="btn-dark" href="exhibit.html?slug=${encodeURIComponent(ex.slug)}">Start Now</a>
          </article>
        `).join('');
      }

      function clearFilter() {
        activeCategory = null;
        catButtons.forEach((b) => b.classList.remove('active'));
        renderGrid();
      }

      catButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const cat = btn.getAttribute('data-category-filter');
          if (activeCategory === cat) {
            clearFilter();
          } else {
            activeCategory = cat;
            catButtons.forEach((b) => b.classList.toggle('active', b === btn));
            renderGrid();
          }
        });
      });

      if (resetBtn) resetBtn.addEventListener('click', clearFilter);
      renderGrid();
    }

    // DETAIL PAGE
    const detailRoot = document.getElementById('exhibit-detail-root');
    if (detailRoot) {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('slug') || exhibits[0].slug;
      let idx = exhibits.findIndex((e) => e.slug === slug);
      if (idx === -1) idx = 0;

      const ex = exhibits[idx];
      const prevEx = exhibits[(idx - 1 + exhibits.length) % exhibits.length];
      const nextEx = exhibits[(idx + 1) % exhibits.length];

      document.title = `${ex.title} | Crucible — IISER TVM`;
      const titleEl = document.getElementById('exhibit-title');
      const subEl = document.getElementById('exhibit-subtitle');
      const imgEl = document.getElementById('exhibit-image');
      const proseEl = document.getElementById('exhibit-prose');
      const bookSlotEl = document.getElementById('exhibit-book-slot');
      const prevLink = document.getElementById('exhibit-prev');
      const nextLink = document.getElementById('exhibit-next');

      if (titleEl) titleEl.textContent = ex.title;
      if (subEl) subEl.textContent = ex.shortDescription || '';
      if (imgEl) {
        imgEl.src = ex.image;
        imgEl.alt = ex.title;
      }
      if (proseEl) {
        proseEl.innerHTML = ex.paragraphs.map((p) => `<p>${p}</p>`).join('');
      }
      if (bookSlotEl && ex.bookableResourceId) {
        bookSlotEl.innerHTML = `
          <div class="exhibit-book-callout">
            <div>
              <strong>Want to try this setup hands-on?</strong>
              <div style="font-size:14px; color:#55525d;">Reserve an equipment room slot with manual approval &amp; Google Calendar confirmation.</div>
            </div>
            <a class="btn-dark btn-pill" href="booking.html?resource=${encodeURIComponent(ex.bookableResourceId)}">Request Room Slot</a>
          </div>
        `;
      }
      if (prevLink) {
        prevLink.href = `exhibit.html?slug=${encodeURIComponent(prevEx.slug)}`;
        prevLink.textContent = `← Previous Item (${prevEx.title})`;
      }
      if (nextLink) {
        nextLink.href = `exhibit.html?slug=${encodeURIComponent(nextEx.slug)}`;
        nextLink.textContent = `Next Item (${nextEx.title}) →`;
      }
    }
  } catch (err) {
    console.error('Failed to load exhibits data:', err);
  }
})();
