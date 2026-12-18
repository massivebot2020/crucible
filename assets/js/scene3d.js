/**
 * Crucible Interactive 3D Physics Sculpture Engine (Zero-dependency, 60fps Canvas 3D)
 *
 * Modes:
 *  1. "threebody" — Live RK4-integrated 3D Gravitational Three-Body Chaos
 *                   (non-coplanar unequal-mass bodies, luminous orbital ribbons,
 *                    mutual gravitational tension triangle, center-of-mass frame)
 *  2. "figure8"   — Exact Chenciner–Montgomery Periodic Three-Body Figure-8 Choreography
 *                   tilted in 3D (click "Perturb" to trigger chaotic divergence!)
 *  3. "chladni"   — Live 3D Oscillating Chladni Standing-Wave Nodal Surface
 *
 * Interactive: Drag to orbit in 3D · Move cursor for subtle parallax · Click Perturb for butterfly effect.
 */
(function () {
  const canvas = document.getElementById('crucible-3d-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let mode = 'threebody'; // 'threebody' | 'figure8' | 'chladni'

  // Camera & orbit state
  let rotX = 0.42;
  let rotY = 0.35;
  let targetRotX = 0.42;
  let targetRotY = 0.35;
  let pointerX = 0;
  let pointerY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let time = 0;

  // Ambient deep-space starfield
  const stars = Array.from({ length: 110 }, () => ({
    x: (Math.random() - 0.5) * 1000,
    y: (Math.random() - 0.5) * 680,
    z: (Math.random() - 0.5) * 680,
    r: 0.6 + Math.random() * 1.5,
    hue: Math.random() > 0.68 ? 'gold' : Math.random() > 0.45 ? 'cyan' : 'violet',
    phase: Math.random() * Math.PI * 2
  }));

  // -------------------------------------------------------------------------
  // 3D Gravitational Three-Body Simulation (RK4 Integrator)
  // -------------------------------------------------------------------------
  const BODY_STYLES = [
    {
      name: 'Body α',
      core: '#fff2cc',
      mid: 'rgba(242, 184, 102, ',
      trail: 'rgba(242, 184, 102, '
    },
    {
      name: 'Body β',
      core: '#d8fbff',
      mid: 'rgba(56, 217, 255, ',
      trail: 'rgba(56, 217, 255, '
    },
    {
      name: 'Body γ',
      core: '#ebe6ff',
      mid: 'rgba(155, 130, 255, ',
      trail: 'rgba(155, 130, 255, '
    }
  ];

  const SCALE_3B = 152; // simulation units -> 3D world pixels
  const MAX_TRAIL = 210;
  let bodies = [];
  let softening = 0.08;
  let useContainment = true;

  function zeroCenterOfMass(list) {
    let totalM = 0;
    let cx = 0, cy = 0, cz = 0;
    let vx = 0, vy = 0, vz = 0;
    list.forEach((b) => {
      totalM += b.m;
      cx += b.m * b.x; cy += b.m * b.y; cz += b.m * b.z;
      vx += b.m * b.vx; vy += b.m * b.vy; vz += b.m * b.vz;
    });
    list.forEach((b) => {
      b.x -= cx / totalM; b.y -= cy / totalM; b.z -= cz / totalM;
      b.vx -= vx / totalM; b.vy -= vy / totalM; b.vz -= vz / totalM;
    });
  }

  function initThreeBodyChaos() {
    softening = 0.14;
    useContainment = true;
    bodies = [
      { m: 1.15, x: -0.95, y: 0.28, z: 0.36, vx: 0.34, vy: 0.56, vz: -0.22, trail: [] },
      { m: 1.00, x: 0.88, y: -0.32, z: -0.24, vx: 0.28, vy: -0.46, vz: 0.42, trail: [] },
      { m: 0.92, x: 0.06, y: 0.08, z: -0.18, vx: -0.72, vy: -0.18, vz: -0.18, trail: [] }
    ];
    zeroCenterOfMass(bodies);
    // Pre-warm trails so opening frame already looks sculptural
    for (let i = 0; i < 120; i++) {
      stepRK4(0.014);
      recordTrails();
    }
  }

  function initFigure8() {
    // Exact Chenciner–Montgomery / Moore periodic Figure-8 solution (G=1, m=1)
    softening = 0.025;
    useContainment = false;
    const raw = [
      { m: 1.0, x: -0.97000436, y: 0.24308753, z: 0, vx: 0.466203685, vy: 0.43236573, vz: 0 },
      { m: 1.0, x: 0.97000436, y: -0.24308753, z: 0, vx: 0.466203685, vy: 0.43236573, vz: 0 },
      { m: 1.0, x: 0, y: 0, z: 0, vx: -0.93240737, vy: -0.86473146, vz: 0 }
    ];
    // Tilt the figure-8 plane aesthetically in 3D space
    const tiltA = 0.46;
    const tiltB = -0.32;
    bodies = raw.map((b) => {
      const p = rotate3D(b.x, b.y, b.z, tiltA, tiltB, 0);
      const v = rotate3D(b.vx, b.vy, b.vz, tiltA, tiltB, 0);
      return { m: b.m, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, trail: [] };
    });
    for (let i = 0; i < 155; i++) {
      stepRK4(0.011);
      recordTrails();
    }
  }

  function perturbOrbits() {
    if (!bodies.length) return;
    useContainment = true;
    softening = Math.max(softening, 0.12);
    bodies.forEach((b) => {
      b.vx += (Math.random() - 0.5) * 0.28;
      b.vy += (Math.random() - 0.5) * 0.28;
      b.vz += (Math.random() - 0.5) * 0.28;
    });
    zeroCenterOfMass(bodies);
  }

  function computeAccels(state) {
    const n = state.length;
    const acc = Array.from({ length: n }, () => ({ ax: 0, ay: 0, az: 0 }));
    const eps2 = softening * softening;

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = state[j].x - state[i].x;
        const dy = state[j].y - state[i].y;
        const dz = state[j].z - state[i].z;
        const r2 = dx * dx + dy * dy + dz * dz + eps2;
        const invR3 = 1 / (r2 * Math.sqrt(r2));

        const fx = dx * invR3;
        const fy = dy * invR3;
        const fz = dz * invR3;

        acc[i].ax += fx * state[j].m;
        acc[i].ay += fy * state[j].m;
        acc[i].az += fz * state[j].m;

        acc[j].ax -= fx * state[i].m;
        acc[j].ay -= fy * state[i].m;
        acc[j].az -= fz * state[i].m;
      }

      // Gentle far-field restoring well only beyond r > 1.75 so chaotic slingshots stay framed in 3D
      if (useContainment) {
        const r = Math.hypot(state[i].x, state[i].y, state[i].z);
        if (r > 1.65) {
          const pull = (r - 1.65) * 0.55;
          acc[i].ax -= (state[i].x / r) * pull;
          acc[i].ay -= (state[i].y / r) * pull;
          acc[i].az -= (state[i].z / r) * pull;
        }
      }
    }
    return acc;
  }

  function stepRK4(dt) {
    const s0 = bodies.map((b) => ({ m: b.m, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz }));
    const a1 = computeAccels(s0);

    const s1 = s0.map((b, i) => ({
      m: b.m,
      x: b.x + b.vx * (dt * 0.5),
      y: b.y + b.vy * (dt * 0.5),
      z: b.z + b.vz * (dt * 0.5),
      vx: b.vx + a1[i].ax * (dt * 0.5),
      vy: b.vy + a1[i].ay * (dt * 0.5),
      vz: b.vz + a1[i].az * (dt * 0.5)
    }));
    const a2 = computeAccels(s1);

    const s2 = s0.map((b, i) => ({
      m: b.m,
      x: b.x + s1[i].vx * (dt * 0.5),
      y: b.y + s1[i].vy * (dt * 0.5),
      z: b.z + s1[i].vz * (dt * 0.5),
      vx: b.vx + a2[i].ax * (dt * 0.5),
      vy: b.vy + a2[i].ay * (dt * 0.5),
      vz: b.vz + a2[i].az * (dt * 0.5)
    }));
    const a3 = computeAccels(s2);

    const s3 = s0.map((b, i) => ({
      m: b.m,
      x: b.x + s2[i].vx * dt,
      y: b.y + s2[i].vy * dt,
      z: b.z + s2[i].vz * dt,
      vx: b.vx + a3[i].ax * dt,
      vy: b.vy + a3[i].ay * dt,
      vz: b.vz + a3[i].az * dt
    }));
    const a4 = computeAccels(s3);

    for (let i = 0; i < bodies.length; i++) {
      bodies[i].x += (dt / 6) * (s0[i].vx + 2 * s1[i].vx + 2 * s2[i].vx + s3[i].vx);
      bodies[i].y += (dt / 6) * (s0[i].vy + 2 * s1[i].vy + 2 * s2[i].vy + s3[i].vy);
      bodies[i].z += (dt / 6) * (s0[i].vz + 2 * s1[i].vz + 2 * s2[i].vz + s3[i].vz);
      bodies[i].vx += (dt / 6) * (a1[i].ax + 2 * a2[i].ax + 2 * a3[i].ax + a4[i].ax);
      bodies[i].vy += (dt / 6) * (a1[i].ay + 2 * a2[i].ay + 2 * a3[i].ay + a4[i].ay);
      bodies[i].vz += (dt / 6) * (a1[i].az + 2 * a2[i].az + 2 * a3[i].az + a4[i].az);
    }
  }

  function recordTrails() {
    bodies.forEach((b) => {
      b.trail.push({ x: b.x * SCALE_3B, y: b.y * SCALE_3B, z: b.z * SCALE_3B });
      if (b.trail.length > MAX_TRAIL) b.trail.shift();
    });
  }

  // -------------------------------------------------------------------------
  // 3D Math Helpers
  // -------------------------------------------------------------------------
  function rotate3D(x, y, z, ax, ay, az) {
    const cy = Math.cos(ax), sy = Math.sin(ax);
    const y1 = y * cy - z * sy;
    const z1 = y * sy + z * cy;
    const cx = Math.cos(ay), sx = Math.sin(ay);
    const x2 = x * cx + z1 * sx;
    const z2 = -x * sx + z1 * cx;
    if (az) {
      const cz = Math.cos(az), sz = Math.sin(az);
      return { x: x2 * cz - y1 * sz, y: x2 * sz + y1 * cz, z: z2 };
    }
    return { x: x2, y: y1, z: z2 };
  }

  function project(p, fov, centerX, centerY, scale) {
    const zDepth = fov + p.z;
    const factor = (fov / Math.max(90, zDepth)) * scale;
    return { x: centerX + p.x * factor, y: centerY + p.y * factor, z: p.z, scale: factor };
  }

  // -------------------------------------------------------------------------
  // Renderers
  // -------------------------------------------------------------------------
  function renderStars(fov, cx, cy, scale) {
    stars.forEach((pt) => {
      const r = rotate3D(
        pt.x + Math.sin(time * 0.35 + pt.phase) * 10,
        pt.y + Math.cos(time * 0.3 + pt.phase) * 10,
        pt.z,
        rotX * 0.28,
        rotY * 0.28,
        0
      );
      const pr = project(r, fov, cx, cy, scale);
      const alpha = Math.max(0.08, Math.min(0.62, (pr.z + 340) / 620));
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, Math.max(0.6, pt.r * pr.scale), 0, Math.PI * 2);
      if (pt.hue === 'gold') ctx.fillStyle = `rgba(242, 184, 102, ${alpha})`;
      else if (pt.hue === 'cyan') ctx.fillStyle = `rgba(56, 217, 255, ${alpha})`;
      else ctx.fillStyle = `rgba(155, 136, 255, ${alpha})`;
      ctx.fill();
    });
  }

  function renderOrbitalReferenceCage(fov, cx, cy, scale) {
    // Faint spherical observatory meridian rings to anchor 3D depth perception
    const rings = [
      { rx: 0, ry: 0, r: 215 },
      { rx: Math.PI / 2, ry: 0, r: 215 },
      { rx: Math.PI / 2, ry: Math.PI / 2, r: 215 }
    ];
    rings.forEach((ring) => {
      ctx.beginPath();
      const segs = 64;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const p0 = rotate3D(Math.cos(a) * ring.r, Math.sin(a) * ring.r, 0, ring.rx, ring.ry, 0);
        const p1 = rotate3D(p0.x, p0.y, p0.z, rotX, rotY, 0);
        const pr = project(p1, fov, cx, cy, scale);
        if (i === 0) ctx.moveTo(pr.x, pr.y);
        else ctx.lineTo(pr.x, pr.y);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // Subtle barycenter (center-of-mass) reticle at (0,0,0)
    const origin = project({ x: 0, y: 0, z: 0 }, fov, cx, cy, scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(origin.x - 7, origin.y);
    ctx.lineTo(origin.x + 7, origin.y);
    ctx.moveTo(origin.x, origin.y - 7);
    ctx.lineTo(origin.x, origin.y + 7);
    ctx.stroke();
  }

  function renderThreeBody(fov, cx, cy, scale) {
    if (!prefersReduced) {
      const subSteps = mode === 'figure8' ? 2 : 2;
      const dt = mode === 'figure8' ? 0.0085 : 0.010;
      for (let s = 0; s < subSteps; s++) stepRK4(dt);
      recordTrails();
    }

    renderOrbitalReferenceCage(fov, cx, cy, scale);

    // Project current body positions
    const projectedBodies = bodies.map((b, i) => {
      const p = rotate3D(b.x * SCALE_3B, b.y * SCALE_3B, b.z * SCALE_3B, rotX, rotY, 0);
      return { ...project(p, fov, cx, cy, scale), mass: b.m, style: BODY_STYLES[i], idx: i };
    });

    // Mutual gravitational tension triangle connecting the 3 bodies
    ctx.save();
    ctx.setLineDash([4, 6]);
    for (let i = 0; i < projectedBodies.length; i++) {
      for (let j = i + 1; j < projectedBodies.length; j++) {
        const a = projectedBodies[i];
        const b = projectedBodies[j];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = 'rgba(210, 218, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.restore();

    // Draw luminous 3D orbital ribbons (fading head-to-tail with perspective depth)
    bodies.forEach((b, idx) => {
      const st = BODY_STYLES[idx];
      const tr = b.trail;
      if (tr.length < 2) return;
      let prev = null;
      for (let i = 0; i < tr.length; i++) {
        const r = rotate3D(tr[i].x, tr[i].y, tr[i].z, rotX, rotY, 0);
        const pr = project(r, fov, cx, cy, scale);
        if (prev) {
          const frac = i / tr.length; // 0 at tail -> 1 at head
          const depthFade = Math.max(0.25, Math.min(1, (pr.z + 240) / 420));
          const alpha = frac * frac * 0.85 * depthFade;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pr.x, pr.y);
          ctx.strokeStyle = `${st.trail}${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.7, (0.8 + frac * 2.4) * pr.scale);
          ctx.stroke();
        }
        prev = pr;
      }
    });

    // Draw the 3 gravitational bodies sorted back-to-front
    [...projectedBodies].sort((a, b) => a.z - b.z).forEach((b) => {
      const baseR = (7.2 + b.mass * 3.0) * b.scale;
      const haloR = baseR * 4.2;

      const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, haloR);
      grad.addColorStop(0, b.style.core);
      grad.addColorStop(0.28, `${b.style.mid}0.78)`);
      grad.addColorStop(0.6, `${b.style.mid}0.20)`);
      grad.addColorStop(1, `${b.style.mid}0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = b.style.core;
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(3.5, baseR * 0.72), 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function renderChladni(fov, cx, cy, scale) {
    const N = 22;
    const span = 320;
    const m = 3;
    const n = 2;
    const phase = time * 1.45;
    const grid = [];

    for (let i = 0; i < N; i++) {
      const row = [];
      const u = (i / (N - 1)) * 2 - 1;
      for (let j = 0; j < N; j++) {
        const v = (j / (N - 1)) * 2 - 1;
        const amp = (Math.cos(n * Math.PI * u) * Math.cos(m * Math.PI * v) -
                     Math.cos(m * Math.PI * u) * Math.cos(n * Math.PI * v)) * Math.cos(phase);
        const r = rotate3D(u * (span * 0.5), amp * 54, v * (span * 0.5), rotX + 0.32, rotY, 0);
        row.push({ ...project(r, fov, cx, cy, scale), amp });
      }
      grid.push(row);
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const p = grid[i][j];
        const nodal = Math.max(0, 1 - Math.abs(p.amp) * 1.4);
        if (j + 1 < N) {
          const q = grid[i][j + 1];
          const a = Math.max(0.1, Math.min(0.68, (p.z + 250) / 480));
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = nodal > 0.55 ? `rgba(242, 184, 102, ${a * 0.9})` : `rgba(139, 116, 255, ${a * 0.45})`;
          ctx.stroke();
        }
        if (i + 1 < N) {
          const q = grid[i + 1][j];
          const a = Math.max(0.1, Math.min(0.68, (p.z + 250) / 480));
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = nodal > 0.55 ? `rgba(56, 217, 255, ${a * 0.85})` : `rgba(139, 116, 255, ${a * 0.42})`;
          ctx.stroke();
        }
        if (Math.abs(p.amp) < 0.18) {
          ctx.fillStyle = 'rgba(255, 224, 155, 0.92)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.6, 2.5 * p.scale), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Resize & Main Loop
  // -------------------------------------------------------------------------
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);

    if (!prefersReduced) {
      time += 0.012;
      if (!isDragging) {
        targetRotY += 0.0024;
      }
    }

    rotX += (targetRotX + pointerY * 0.24 - rotX) * 0.06;
    rotY += (targetRotY + pointerX * 0.32 - rotY) * 0.06;

    const fov = 640;
    const isMobile = width <= 640;
    const cx = width > 900 ? width * 0.72 : width * 0.5;
    const cy = width > 900 ? height * 0.5 : (isMobile ? height * 0.42 : height * 0.58);
    const scale = isMobile
      ? Math.min(width, height) / 470
      : Math.min(width, height) / (width > 900 ? 540 : 510);

    // Subtle cosmic nebula halo
    const halo = ctx.createRadialGradient(cx, cy, 10, cx, cy, 300 * scale);
    halo.addColorStop(0, 'rgba(123, 98, 223, 0.20)');
    halo.addColorStop(0.5, 'rgba(56, 217, 255, 0.06)');
    halo.addColorStop(1, 'rgba(6, 7, 12, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    renderStars(fov, cx, cy, scale);

    if (mode === 'chladni') renderChladni(fov, cx, cy, scale);
    else renderThreeBody(fov, cx, cy, scale);

    requestAnimationFrame(frame);
  }

  // Pointer, Drag & Double-Click Perturb Interactions (scroll-safe on touch screens)
  const heroSection = canvas.closest('.hero-3d') || canvas.parentElement;
  heroSection.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const rect = heroSection.getBoundingClientRect();
    pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      targetRotY += dx * 0.008;
      targetRotX = Math.max(-1.25, Math.min(1.25, targetRotX + dy * 0.008));
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });

  canvas.addEventListener('dblclick', () => {
    if (mode !== 'chladni') perturbOrbits();
  });

  window.addEventListener('pointerup', () => {
    isDragging = false;
    canvas.style.cursor = 'grab';
  });

  // Mode Toggle & Perturb Controls
  const perturbBtn = document.querySelector('[data-scene-perturb]');

  function setMode(nextMode) {
    mode = nextMode;
    if (mode === 'threebody') initThreeBodyChaos();
    else if (mode === 'figure8') initFigure8();

    document.querySelectorAll('[data-scene-mode]').forEach((b) => {
      const active = b.getAttribute('data-scene-mode') === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (perturbBtn) {
      perturbBtn.style.display = mode === 'chladni' ? 'none' : 'inline-flex';
    }
  }

  document.querySelectorAll('[data-scene-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.getAttribute('data-scene-mode')));
  });

  if (perturbBtn) {
    perturbBtn.addEventListener('click', () => {
      if (mode !== 'chladni') perturbOrbits();
    });
  }

  window.addEventListener('resize', resize);
  resize();
  initThreeBodyChaos();
  frame();
})();
