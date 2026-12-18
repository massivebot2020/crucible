/**
 * Plan Your Visit Page: Campus hero carousel + dynamic bookable services/equipment cards.
 */
(async function () {
  // Campus carousel
  const slides = document.querySelectorAll('.campus-slide');
  const prevBtn = document.getElementById('campus-prev');
  const nextBtn = document.getElementById('campus-next');
  let activeIdx = 0;

  function showSlide(idx) {
    if (!slides.length) return;
    activeIdx = (idx + slides.length) % slides.length;
    slides.forEach((s, i) => s.classList.toggle('active', i === activeIdx));
  }

  if (prevBtn) prevBtn.addEventListener('click', () => showSlide(activeIdx - 1));
  if (nextBtn) nextBtn.addEventListener('click', () => showSlide(activeIdx + 1));

  // Render Bookable Services / Equipment Rooms from resources.json
  const grid = document.getElementById('services-grid');
  if (!grid) return;

  try {
    const res = await fetch('assets/data/resources.json');
    const data = await res.json();
    grid.innerHTML = data.resources.map((r) => `
      <article class="service-card">
        <img class="service-card-img" src="${r.image}" alt="${r.name}" loading="lazy" />
        <div class="service-card-body">
          <span class="resource-badge">${r.category}</span>
          <h3>${r.name}</h3>
          <p class="service-card-tagline">${r.tagline}</p>
          <div class="service-card-meta">
            <span><strong>Duration:</strong> ${r.durationMin} min${r.bufferMin ? ` (${r.bufferMin} min prep buffer)` : ''}</span>
            <span><strong>Hours:</strong> Mon–Fri, 1:00 pm – 5:00 pm IST</span>
            <span><strong>Max Group:</strong> Up to ${r.maxGroupSize} visitors</span>
            <span><strong>Booking:</strong> ${r.feeLabel}</span>
          </div>
          <a class="btn-dark btn-pill" href="booking.html?resource=${encodeURIComponent(r.id)}">Request to Book</a>
        </div>
      </article>
    `).join('');
  } catch (err) {
    console.error('Failed to load resources.json:', err);
  }
})();
