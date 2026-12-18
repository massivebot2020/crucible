/**
 * Gallery Page: Inauguration carousel + 4 expandable event albums.
 */
(async function () {
  try {
    const res = await fetch('assets/data/gallery.json');
    const gallery = await res.json();

    const inaugTrack = document.getElementById('inaug-track');
    if (inaugTrack && Array.isArray(gallery.inauguration)) {
      inaugTrack.innerHTML = gallery.inauguration.map((src, i) => `
        <div class="inaug-slide" data-lightbox>
          <img src="${src}" alt="Crucible inauguration photo ${i + 1}" loading="lazy" />
        </div>
      `).join('');
    }

    const albumsRoot = document.getElementById('gallery-albums');
    if (albumsRoot && Array.isArray(gallery.albums)) {
      albumsRoot.innerHTML = gallery.albums.map((album) => `
        <div class="album-accordion open" data-accordion-item>
          <button class="album-trigger" type="button" data-accordion-trigger aria-expanded="true">
            <span>${album.title}</span>
            <span class="album-toggle-symbol" aria-hidden="true">−</span>
          </button>
          <div class="album-body">
            <div class="album-grid">
              ${album.photos.map((src, idx) => `
                <div class="album-photo" data-lightbox>
                  <img src="${src}" alt="${album.title} photo ${idx + 1}" loading="lazy" />
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `).join('');

      albumsRoot.addEventListener('click', (e) => {
        const trigger = e.target.closest('.album-trigger');
        if (!trigger) return;
        const item = trigger.closest('.album-accordion');
        const sym = trigger.querySelector('.album-toggle-symbol');
        if (item && sym) {
          // common.js toggles .open right after/before; sync symbol next tick
          setTimeout(() => {
            sym.textContent = item.classList.contains('open') ? '−' : '+';
          }, 0);
        }
      });
    }
  } catch (err) {
    console.error('Failed to load gallery data:', err);
  }
})();
