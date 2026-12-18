/**
 * Home Page: populates Exhibit Strip carousel, Crucible Horizon carousel,
 * and 3-section Team accordion from JSON data.
 */
(async function () {
  try {
    const [galleryRes, teamRes] = await Promise.all([
      fetch('assets/data/gallery.json'),
      fetch('assets/data/team.json')
    ]);
    const gallery = await galleryRes.json();
    const team = await teamRes.json();

    // 1. Exhibit Strip Carousel
    const stripTrack = document.getElementById('home-strip-track');
    if (stripTrack && Array.isArray(gallery.homeStrip)) {
      stripTrack.innerHTML = gallery.homeStrip.map((src, i) => `
        <div class="strip-item" data-lightbox>
          <img src="${src}" alt="Crucible exhibit showcase ${i + 1}" loading="lazy" />
        </div>
      `).join('');
    }

    // 2. Crucible Horizon Inauguration Carousel
    const horizonTrack = document.getElementById('horizon-track');
    if (horizonTrack && Array.isArray(gallery.inauguration)) {
      horizonTrack.innerHTML = gallery.inauguration.slice(0, 15).map((src, i) => `
        <div class="horizon-slide" data-lightbox>
          <img src="${src}" alt="Crucible event moment ${i + 1}" loading="lazy" />
        </div>
      `).join('');
    }

    // 3. Team Accordion grids
    const renderTeam = (elId, list) => {
      const el = document.getElementById(elId);
      if (!el || !Array.isArray(list)) return;
      el.innerHTML = list.map((member) => `
        <div class="team-card">
          <img src="${member.photo}" alt="${member.name}" loading="lazy" />
          <p class="team-card-name">${member.name}</p>
        </div>
      `).join('');
    };

    renderTeam('team-core-grid', team.coreTeam);
    renderTeam('team-volunteers-grid', team.studentVolunteers);
    renderTeam('team-sac-grid', team.sacCoreMembers);
  } catch (err) {
    console.error('Failed to load home page data:', err);
  }
})();
