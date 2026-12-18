/**
 * Tactile 3D Perspective Tilt + Specular Glass Glare + Scroll Reveal
 * Automatically enhances any element with [data-tilt] (including dynamically rendered cards).
 */
(function () {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(hover: none)').matches;

  if (!prefersReduced && !isTouch) {
    let activeCard = null;

    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest('[data-tilt]');
      if (activeCard && activeCard !== card) {
        activeCard.style.transform = '';
        activeCard.style.removeProperty('--mx');
        activeCard.style.removeProperty('--my');
        activeCard = null;
      }
      if (!card) return;
      activeCard = card;

      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const maxTilt = Number(card.getAttribute('data-tilt-max')) || 7;

      const rotY = (x - 0.5) * (maxTilt * 2);
      const rotX = (0.5 - y) * (maxTilt * 2);

      card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      card.style.transform = `perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateZ(6px)`;
    });

    document.addEventListener('pointerleave', () => {
      if (activeCard) {
        activeCard.style.transform = '';
        activeCard = null;
      }
    }, true);
  }

  // Smooth IntersectionObserver scroll reveals
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
  );

  window.observeReveals = function (scope) {
    (scope || document).querySelectorAll('.reveal').forEach((el) => {
      if (prefersReduced) {
        el.classList.add('in-view');
      } else {
        revealObserver.observe(el);
      }
    });
  };

  window.observeReveals(document);
})();
