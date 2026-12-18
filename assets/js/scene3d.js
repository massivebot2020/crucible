/**
 * Crucible Interactive 3D Physics Sculpture Engine (Zero-dependency, 60fps Canvas 3D)
 * Supports 3 live scientific modes inspired by Crucible's real exhibits:
 *  1. "lattice"   — 3D Metal-Organic Framework / Quantum Icosahedral Crystal Lattice
 *  2. "gyroscope" — 3D Precessing Gimballed Gyroscope Rings & Angular Momentum Axis
 *  3. "chladni"   — 3D Standing-Wave Chladni Nodal Surface Mesh
 *
 * Interactive: drag to orbit in 3D, move cursor for subtle parallax, click mode pills to morph.
 */
(function () {
  const canvas = document.getElementById('crucible-3d-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let width = 0;
  let height = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let mode = 'lattice'; // 'lattice' | 'gyroscope' | 'chladni'

  // Camera & rotation state
  let rotX = 0.34;
  let rotY = 0.4;
  let targetRotX = 0.34;
  let targetRotY = 0.4;
  let pointerX = 0;
  let pointerY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let time = 0;

  // Ambient floating light quanta (starfield / optical photons)
  const photons = Array.from({ length: 90 }, () => ({
    x: (Math.random() - 0.5) * 900,
    y: (Math.random() - 0.5) * 600,
    z: (Math.random() - 0.5) * 600,
    r: 0.7 + Math.random() * 1.6,
    hue: Math.random() > 0.65 ? 'gold' : Math.random() > 0.45 ? 'cyan' : 'violet',
    phase: Math.random() * Math.PI * 2
  }));

  // -------------------------------------------------------------------------
  // Mode 1: 3D Quantum Lattice / MOF Crystal (nested icosahedron + octahedron)
  // -------------------------------------------------------------------------
  function buildLatticeGeometry() {
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawOuter = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
    ];
    const outer = rawOuter.map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return { x: (x / len) * 185, y: (y / len) * 185, z: (z / len) * 185, kind: 'outer' };
    });

    const inner = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]
    ].map(([x, y, z]) => ({ x: x * 92, y: y * 92, z: z * 92, kind: 'inner' }));

    const core = [{ x: 0, y: 0, z: 0, kind: 'core' }];

    // Mid-shell orbital nodes (dodecahedron-like)
    const mid = [];
    for (let i = 0; i < 16; i++) {
      const theta = (i / 16) * Math.PI * 2;
      const elev = Math.sin(i * 1.7) * 0.65;
      const rad = 140;
      mid.push({
        x: Math.cos(theta) * Math.cos(elev) * rad,
        y: Math.sin(elev) * rad,
        z: Math.sin(theta) * Math.cos(elev) * rad,
        kind: 'mid'
      });
    }

    const nodes = [...outer, ...inner, ...mid, ...core];
    const edges = [];

    // Connect outer icosahedron edges
    for (let i = 0; i < outer.length; i++) {
      for (let j = i + 1; j < outer.length; j++) {
        const d = Math.hypot(outer[i].x - outer[j].x, outer[i].y - outer[j].y, outer[i].z - outer[j].z);
        if (d < 210) edges.push([i, j, 'outer']);
      }
    }
    // Connect inner octahedron
    const innerOffset = outer.length;
    for (let i = 0; i < inner.length; i++) {
      for (let j = i + 1; j < inner.length; j++) {
        const a = inner[i], b = inner[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (d < 145) edges.push([innerOffset + i, innerOffset + j, 'inner']);
      }
      // Link inner to nearest outer nodes
      outer.forEach((o, oi) => {
        const d = Math.hypot(inner[i].x - o.x, inner[i].y - o.y, inner[i].z - o.z);
        if (d < 142) edges.push([innerOffset + i, oi, 'bridge']);
      });
    }
    // Core spokes
    const coreIdx = nodes.length - 1;
    for (let i = 0; i < inner.length; i++) {
      edges.push([coreIdx, innerOffset + i, 'core']);
    }

    return { nodes, edges };
  }

  const lattice = buildLatticeGeometry();

  // -------------------------------------------------------------------------
  // 3D Math Helpers
  // -------------------------------------------------------------------------
  function rotate3D(x, y, z, ax, ay, az) {
    // Rotate X
    let cy = Math.cos(ax), sy = Math.sin(ax);
    let y1 = y * cy - z * sy;
    let z1 = y * sy + z * cy;
    // Rotate Y
    let cx = Math.cos(ay), sx = Math.sin(ay);
    let x2 = x * cx + z1 * sx;
    let z2 = -x * sx + z1 * cx;
    if (az) {
      let cz = Math.cos(az), sz = Math.sin(az);
      let x3 = x2 * cz - y1 * sz;
      let y3 = x2 * sz + y1 * cz;
      return { x: x3, y: y3, z: z2 };
    }
    return { x: x2, y: y1, z: z2 };
  }

  function project(p, fov, centerX, centerY, scale) {
    const zDepth = fov + p.z;
    const factor = (fov / Math.max(80, zDepth)) * scale;
    return {
      x: centerX + p.x * factor,
      y: centerY + p.y * factor,
      z: p.z,
      scale: factor
    };
  }

  // -------------------------------------------------------------------------
  // Renderers per Mode
  // -------------------------------------------------------------------------
  function renderPhotons(fov, cx, cy, scale) {
    photons.forEach((pt) => {
      const r = rotate3D(
        pt.x + Math.sin(time * 0.4 + pt.phase) * 14,
        pt.y + Math.cos(time * 0.35 + pt.phase) * 14,
        pt.z,
        rotX * 0.35,
        rotY * 0.35,
        0
      );
      const pr = project(r, fov, cx, cy, scale);
      const alpha = Math.max(0.08, Math.min(0.65, (pr.z + 320) / 600));
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, Math.max(0.6, pt.r * pr.scale), 0, Math.PI * 2);
      if (pt.hue === 'gold') ctx.fillStyle = `rgba(242, 184, 102, ${alpha})`;
      else if (pt.hue === 'cyan') ctx.fillStyle = `rgba(56, 217, 255, ${alpha})`;
      else ctx.fillStyle = `rgba(155, 136, 255, ${alpha})`;
      ctx.fill();
    });
  }

  function renderLattice(fov, cx, cy, scale) {
    const breath = 1 + Math.sin(time * 1.1) * 0.035;
    const projected = lattice.nodes.map((n, idx) => {
      let x = n.x * breath;
      let y = n.y * breath;
      let z = n.z * breath;
      if (n.kind === 'mid') {
        const orb = rotate3D(x, y, z, time * 0.25, -time * 0.35, 0);
        x = orb.x; y = orb.y; z = orb.z;
      }
      const r = rotate3D(x, y, z, rotX, rotY, Math.sin(time * 0.2) * 0.08);
      return { ...project(r, fov, cx, cy, scale), kind: n.kind, idx };
    });

    // Draw edges back-to-front
    const sortedEdges = lattice.edges
      .map(([a, b, kind]) => ({
        a: projected[a],
        b: projected[b],
        kind,
        z: (projected[a].z + projected[b].z) * 0.5
      }))
      .sort((u, v) => u.z - v.z);

    sortedEdges.forEach(({ a, b, kind, z }) => {
      const depthAlpha = Math.max(0.08, Math.min(0.85, (z + 220) / 380));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (kind === 'outer') {
        ctx.strokeStyle = `rgba(139, 116, 255, ${depthAlpha * 0.65})`;
        ctx.lineWidth = 1.25;
      } else if (kind === 'inner') {
        ctx.strokeStyle = `rgba(56, 217, 255, ${depthAlpha * 0.78})`;
        ctx.lineWidth = 1.35;
      } else if (kind === 'core') {
        ctx.strokeStyle = `rgba(242, 184, 102, ${depthAlpha * 0.8})`;
        ctx.lineWidth = 1.1;
      } else {
        ctx.strokeStyle = `rgba(195, 198, 255, ${depthAlpha * 0.26})`;
        ctx.lineWidth = 0.85;
      }
      ctx.stroke();
    });

    // Draw nodes sorted back-to-front with soft radial glow
    const sortedNodes = [...projected].sort((a, b) => a.z - b.z);
    sortedNodes.forEach((n) => {
      const depthAlpha = Math.max(0.25, Math.min(1, (n.z + 220) / 360));
      const baseR = n.kind === 'core' ? 11 : n.kind === 'inner' ? 5.8 : n.kind === 'outer' ? 4.8 : 3.2;
      const rad = Math.max(1.8, baseR * n.scale);

      const glowR = rad * 3.4;
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glowR);
      if (n.kind === 'core') {
        grad.addColorStop(0, `rgba(255, 224, 160, ${depthAlpha})`);
        grad.addColorStop(0.45, `rgba(242, 184, 102, ${depthAlpha * 0.45})`);
        grad.addColorStop(1, 'rgba(242, 184, 102, 0)');
      } else if (n.kind === 'inner') {
        grad.addColorStop(0, `rgba(140, 238, 255, ${depthAlpha})`);
        grad.addColorStop(0.45, `rgba(56, 217, 255, ${depthAlpha * 0.4})`);
        grad.addColorStop(1, 'rgba(56, 217, 255, 0)');
      } else {
        grad.addColorStop(0, `rgba(235, 232, 255, ${depthAlpha})`);
        grad.addColorStop(0.45, `rgba(139, 116, 255, ${depthAlpha * 0.38})`);
        grad.addColorStop(1, 'rgba(139, 116, 255, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = n.kind === 'core' ? '#ffe8b8' : n.kind === 'inner' ? '#c5f6ff' : '#ffffff';
      ctx.beginPath();
      ctx.arc(n.x, n.y, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function renderGyroscope(fov, cx, cy, scale) {
    const rings = [
      { radius: 195, tiltX: time * 0.45, tiltY: time * 0.25, color: 'rgba(242, 184, 102, ', width: 2.2, segs: 96 },
      { radius: 155, tiltX: -time * 0.72 + 1.1, tiltY: time * 0.55, color: 'rgba(139, 116, 255, ', width: 1.9, segs: 84 },
      { radius: 112, tiltX: time * 1.15, tiltY: -time * 0.9 + 0.6, color: 'rgba(56, 217, 255, ', width: 1.7, segs: 72 },
      { radius: 66, tiltX: time * 1.8, tiltY: time * 1.4, color: 'rgba(255, 232, 184, ', width: 1.4, segs: 56 }
    ];

    rings.forEach((ring) => {
      const pts = [];
      for (let i = 0; i <= ring.segs; i++) {
        const a = (i / ring.segs) * Math.PI * 2;
        const p0 = { x: Math.cos(a) * ring.radius, y: Math.sin(a) * ring.radius, z: 0 };
        const p1 = rotate3D(p0.x, p0.y, p0.z, ring.tiltX, ring.tiltY, 0);
        const p2 = rotate3D(p1.x, p1.y, p1.z, rotX, rotY, 0);
        pts.push(project(p2, fov, cx, cy, scale));
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const alpha = Math.max(0.12, Math.min(0.95, ((a.z + b.z) * 0.5 + 220) / 380));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = ring.color + alpha + ')';
        ctx.lineWidth = ring.width * Math.max(0.65, a.scale);
        ctx.stroke();
      }
      // Orbiting marker bead on each gimbal ring
      const idx = Math.floor(((time * 18) % ring.segs + ring.segs) % ring.segs);
      const bead = pts[idx];
      ctx.beginPath();
      ctx.arc(bead.x, bead.y, 4.2 * bead.scale, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    });

    // Precessing spin axis rod
    const top = rotate3D(0, -225, 0, rotX + Math.sin(time * 0.9) * 0.14, rotY + Math.cos(time * 0.9) * 0.14, 0);
    const bot = rotate3D(0, 225, 0, rotX + Math.sin(time * 0.9) * 0.14, rotY + Math.cos(time * 0.9) * 0.14, 0);
    const ptTop = project(top, fov, cx, cy, scale);
    const ptBot = project(bot, fov, cx, cy, scale);
    ctx.beginPath();
    ctx.moveTo(ptTop.x, ptTop.y);
    ctx.lineTo(ptBot.x, ptBot.y);
    ctx.strokeStyle = 'rgba(242, 184, 102, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Glowing brass rotor core
    const center = project({ x: 0, y: 0, z: 0 }, fov, cx, cy, scale);
    const grad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, 34 * center.scale);
    grad.addColorStop(0, 'rgba(255, 240, 200, 1)');
    grad.addColorStop(0.4, 'rgba(242, 184, 102, 0.55)');
    grad.addColorStop(1, 'rgba(242, 184, 102, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(center.x, center.y, 34 * center.scale, 0, Math.PI * 2);
    ctx.fill();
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
        // Chladni standing-wave mode equation: cos(n*pi*u)*cos(m*pi*v) - cos(m*pi*u)*cos(n*pi*v)
        const amp = (Math.cos(n * Math.PI * u) * Math.cos(m * Math.PI * v) -
                     Math.cos(m * Math.PI * u) * Math.cos(n * Math.PI * v)) * Math.cos(phase);
        const y = amp * 54;
        const r = rotate3D(u * (span * 0.5), y, v * (span * 0.5), rotX + 0.32, rotY, 0);
        row.push({ ...project(r, fov, cx, cy, scale), amp });
      }
      grid.push(row);
    }

    // Draw mesh lines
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
          ctx.strokeStyle = nodal > 0.55
            ? `rgba(242, 184, 102, ${a * 0.9})`
            : `rgba(139, 116, 255, ${a * 0.45})`;
          ctx.stroke();
        }
        if (i + 1 < N) {
          const q = grid[i + 1][j];
          const a = Math.max(0.1, Math.min(0.68, (p.z + 250) / 480));
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = nodal > 0.55
            ? `rgba(56, 217, 255, ${a * 0.85})`
            : `rgba(139, 116, 255, ${a * 0.42})`;
          ctx.stroke();
        }
        // Highlight sand grains settling along nodal lines (|amp| ~ 0)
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
        targetRotY += 0.0042;
      }
    }

    rotX += (targetRotX + pointerY * 0.25 - rotX) * 0.06;
    rotY += (targetRotY + pointerX * 0.35 - rotY) * 0.06;

    const fov = 620;
    const cx = width > 900 ? width * 0.72 : width * 0.5;
    const cy = width > 900 ? height * 0.5 : height * 0.64;
    const scale = Math.min(width, height) / (width > 900 ? 540 : 500);

    // Subtle ambient nebula halo behind sculpture
    const halo = ctx.createRadialGradient(cx, cy, 10, cx, cy, 290 * scale);
    halo.addColorStop(0, 'rgba(123, 98, 223, 0.22)');
    halo.addColorStop(0.5, 'rgba(56, 217, 255, 0.07)');
    halo.addColorStop(1, 'rgba(6, 7, 12, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    renderPhotons(fov, cx, cy, scale);

    if (mode === 'lattice') renderLattice(fov, cx, cy, scale);
    else if (mode === 'gyroscope') renderGyroscope(fov, cx, cy, scale);
    else renderChladni(fov, cx, cy, scale);

    requestAnimationFrame(frame);
  }

  // Pointer & Drag Interactions
  const heroSection = canvas.closest('.hero-3d') || canvas.parentElement;
  heroSection.addEventListener('pointermove', (e) => {
    const rect = heroSection.getBoundingClientRect();
    pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    if (isDragging) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      targetRotY += dx * 0.008;
      targetRotX = Math.max(-1.2, Math.min(1.2, targetRotX + dy * 0.008));
      dragStartX = e.clientX;
      dragStartY = e.clientY;
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    canvas.style.cursor = 'grabbing';
  });

  window.addEventListener('pointerup', () => {
    isDragging = false;
    canvas.style.cursor = 'grab';
  });

  // Mode Toggle Controls
  document.querySelectorAll('[data-scene-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.getAttribute('data-scene-mode');
      document.querySelectorAll('[data-scene-mode]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
    });
  });

  window.addEventListener('resize', resize);
  resize();
  frame();
})();
