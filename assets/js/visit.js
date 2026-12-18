/**
 * Plan Your Visit Page — 3D Edition: Campus carousel + 3D tilt service/equipment cards.
 */
(async function () {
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

  const grid = document.getElementById('services-grid');
  if (!grid) return;

  try {
    const res = await fetch('assets/data/resources.json');
    const data = await res.json();
    grid.innerHTML = data.resources.map((r) => `
      <article class="glass-card service-card" data-tilt data-tilt-max="6">
        <img class="service-card-img" src="${r.image}" alt="${r.name}" loading="lazy" />
        <div class="service-card-body">
          <span class="resource-badge">${r.category}</span>
          <h3>${r.name}</h3>
          <p class="service-card-tagline">${r.tagline}</p>
          <div class="service-card-meta">
            <span><strong>Duration:</strong> ${r.durationMin} min${r.bufferMin ? ` (+${r.bufferMin} min prep buffer)` : ''}</span>
            <span><strong>Hours:</strong> Mon–Fri, 1:00 pm – 5:00 pm IST</span>
            <span><strong>Capacity:</strong> Up to ${r.maxGroupSize} visitors</span>
            <span><strong>Booking:</strong> ${r.feeLabel}</span>
          </div>
          <a class="btn-primary" href="booking.html?resource=${encodeURIComponent(r.id)}">Request to Book &rarr;</a>
        </div>
      </article>
    `).join('');
  } catch (err) {
    console.error('Failed to load resources.json:', err);
  }
})();
