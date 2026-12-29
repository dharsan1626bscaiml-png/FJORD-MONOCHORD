(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Configuration
  // ---------------------------------------------------------------------------
  const CONFIG = {
    waterLevelRatio: 0.74,
    starCount: 110,
    snowCount: 95,
    mistCount: 6,
    auroraBands: 3,
    maxDeltaTime: 0.05,
  };

  // ---------------------------------------------------------------------------
  // Canvas & State
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const state = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    time: 0,
    lastTimestamp: 0,
    stars: [],
    snowflakes: [],
    mistBanks: [],
    mountainLayers: [],
  };

  // ---------------------------------------------------------------------------
  // Procedural Scene Generators
  // ---------------------------------------------------------------------------
  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function buildStars() {
    state.stars = Array.from({ length: CONFIG.starCount }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height * CONFIG.waterLevelRatio * 0.78,
      radius: randomRange(0.6, 1.9),
      baseAlpha: randomRange(0.25, 0.9),
      twinkleSpeed: randomRange(0.8, 2.6),
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function buildSnowflakes() {
    state.snowflakes = Array.from({ length: CONFIG.snowCount }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height,
      radius: randomRange(0.8, 2.4),
      speedY: randomRange(18, 46),
      speedX: randomRange(-12, 12),
      driftPhase: Math.random() * Math.PI * 2,
      alpha: randomRange(0.18, 0.65),
    }));
  }

  function buildMistBanks() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    state.mistBanks = Array.from({ length: CONFIG.mistCount }, (_, i) => ({
      x: Math.random() * state.width,
      y: waterY - randomRange(10, state.height * 0.22),
      radiusX: randomRange(state.width * 0.16, state.width * 0.34),
      radiusY: randomRange(26, 64),
      speed: randomRange(6, 16) * (i % 2 === 0 ? 1 : -1),
      alpha: randomRange(0.05, 0.12),
    }));
  }

  function createFjordRidge(options) {
    const {
      segments,
      baseY,
      maxHeight,
      centerGapWidth,
      ridgeRoughness,
      colorTop,
      colorBottom,
      snowRimAlpha,
    } = options;

    const points = [];
    const centerX = state.width * 0.5;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = t * state.width;
      const distFromCenter = Math.abs(x - centerX) / (state.width * 0.5);

      // Shape a V-like fjord valley opening in the center
      const valleyFactor = Math.max(
        0,
        (distFromCenter - centerGapWidth) / (1 - centerGapWidth)
      );
      const slope = Math.pow(valleyFactor, 1.35);
      const jag =
        Math.sin(i * 1.9 + ridgeRoughness * 10) * 0.16 +
        Math.cos(i * 3.7 + ridgeRoughness * 5) * 0.1;

      const y = baseY - Math.max(0, slope + jag * slope) * maxHeight;
      points.push({ x, y });
    }

    return { points, baseY, colorTop, colorBottom, snowRimAlpha };
  }

  function buildMountains() {
    const waterY = state.height * CONFIG.waterLevelRatio;

    state.mountainLayers = [
      // Distant misty ridge
      createFjordRidge({
        segments: 28,
        baseY: waterY,
        maxHeight: state.height * 0.42,
        centerGapWidth: 0.04,
        ridgeRoughness: 1.2,
        colorTop: "#1a2f4a",
        colorBottom: "#0e1d30",
        snowRimAlpha: 0.16,
      }),
      // Mid-ground fjord walls
      createFjordRidge({
        segments: 24,
        baseY: waterY + 6,
        maxHeight: state.height * 0.56,
        centerGapWidth: 0.16,
        ridgeRoughness: 2.7,
        colorTop: "#13263d",
        colorBottom: "#0a1524",
        snowRimAlpha: 0.24,
      }),
      // Foreground dark icy cliffs
      createFjordRidge({
        segments: 20,
        baseY: waterY + 14,
        maxHeight: state.height * 0.68,
        centerGapWidth: 0.34,
        ridgeRoughness: 4.1,
        colorTop: "#0c1a2c",
        colorBottom: "#050b14",
        snowRimAlpha: 0.32,
      }),
    ];
  }

  function resize() {
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    buildStars();
    buildSnowflakes();
    buildMistBanks();
    buildMountains();
  }

  // ---------------------------------------------------------------------------
  // Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    state.time += dt;

    // Drift mist banks across the fjord
    for (const bank of state.mistBanks) {
      bank.x += bank.speed * dt;
      if (bank.x - bank.radiusX > state.width) {
        bank.x = -bank.radiusX;
      } else if (bank.x + bank.radiusX < 0) {
        bank.x = state.width + bank.radiusX;
      }
    }

    // Gently fall snow
    for (const flake of state.snowflakes) {
      flake.y += flake.speedY * dt;
      flake.x +=
        (flake.speedX + Math.sin(state.time * 0.9 + flake.driftPhase) * 14) *
        dt;

      if (flake.y > state.height) {
        flake.y = -6;
        flake.x = Math.random() * state.width;
      }
      if (flake.x < -8) flake.x = state.width + 8;
      if (flake.x > state.width + 8) flake.x = -8;
    }
  }

  // ---------------------------------------------------------------------------
  // Render Layers
  // ---------------------------------------------------------------------------
  function drawSky() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const skyGradient = ctx.createLinearGradient(0, 0, 0, waterY);
    skyGradient.addColorStop(0, "#030712");
    skyGradient.addColorStop(0.45, "#071426");
    skyGradient.addColorStop(0.82, "#0d253d");
    skyGradient.addColorStop(1, "#163954");

    ctx.fillStyle = skyGradient;
    ctx.fillRect(0, 0, state.width, waterY + 2);
  }

  function drawStars() {
    for (const star of state.stars) {
      const twinkle =
        0.5 + 0.5 * Math.sin(state.time * star.twinkleSpeed + star.phase);
      const alpha = star.baseAlpha * (0.55 + 0.45 * twinkle);

      ctx.fillStyle = `rgba(220, 240, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMoon() {
    const moonX = state.width * 0.5;
    const moonY = state.height * 0.27;
    const moonRadius = Math.max(20, Math.min(state.width, state.height) * 0.042);

    // Outer icy halo
    const halo = ctx.createRadialGradient(
      moonX,
      moonY,
      moonRadius * 0.4,
      moonX,
      moonY,
      moonRadius * 4.8
    );
    halo.addColorStop(0, "rgba(185, 226, 255, 0.34)");
    halo.addColorStop(0.35, "rgba(110, 178, 222, 0.12)");
    halo.addColorStop(1, "rgba(20, 60, 100, 0)");

    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius * 4.8, 0, Math.PI * 2);
    ctx.fill();

    // Moon disc
    const disc = ctx.createRadialGradient(
      moonX - moonRadius * 0.25,
      moonY - moonRadius * 0.25,
      moonRadius * 0.1,
      moonX,
      moonY,
      moonRadius
    );
    disc.addColorStop(0, "#f2f9ff");
    disc.addColorStop(0.8, "#cde6f9");
    disc.addColorStop(1, "#9ac6e4");

    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawAurora() {
    ctx.save();
    for (let b = 0; b < CONFIG.auroraBands; b++) {
      const baseHeight = state.height * (0.14 + b * 0.07);
      const amplitude = 24 + b * 10;
      const speed = 0.22 + b * 0.08;
      const step = 32;

      ctx.beginPath();
      for (let x = -step; x <= state.width + step; x += step) {
        const wave =
          Math.sin(x * 0.0045 + state.time * speed + b * 1.9) * amplitude +
          Math.cos(x * 0.0022 - state.time * speed * 0.7) * (amplitude * 0.55);
        const y = baseHeight + wave;
        if (x === -step) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }

      const grad = ctx.createLinearGradient(0, baseHeight - 40, 0, baseHeight + 120);
      grad.addColorStop(0, "rgba(72, 220, 210, 0)");
      grad.addColorStop(0.35, `rgba(92, 225, 220, ${(0.07 - b * 0.015).toFixed(3)})`);
      grad.addColorStop(0.7, `rgba(74, 156, 228, ${(0.045 - b * 0.01).toFixed(3)})`);
      grad.addColorStop(1, "rgba(20, 60, 110, 0)");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 70 + b * 18;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMountains() {
    for (const layer of state.mountainLayers) {
      const { points, baseY, colorTop, colorBottom, snowRimAlpha } = layer;
      if (points.length === 0) continue;

      const grad = ctx.createLinearGradient(0, baseY - state.height * 0.6, 0, baseY);
      grad.addColorStop(0, colorTop);
      grad.addColorStop(1, colorBottom);

      ctx.beginPath();
      ctx.moveTo(0, baseY + 20);
      for (const pt of points) {
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineTo(state.width, baseY + 20);
      ctx.closePath();

      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle icy ridge highlight
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = `rgba(182, 220, 245, ${snowRimAlpha})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function drawMist() {
    for (const bank of state.mistBanks) {
      const grad = ctx.createRadialGradient(
        bank.x,
        bank.y,
        bank.radiusY * 0.2,
        bank.x,
        bank.y,
        bank.radiusX
      );
      grad.addColorStop(0, `rgba(170, 210, 236, ${bank.alpha})`);
      grad.addColorStop(1, "rgba(170, 210, 236, 0)");

      ctx.save();
      ctx.translate(bank.x, bank.y);
      ctx.scale(1, bank.radiusY / bank.radiusX);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, bank.radiusX, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawWater() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterHeight = state.height - waterY;

    const waterGrad = ctx.createLinearGradient(0, waterY, 0, state.height);
    waterGrad.addColorStop(0, "#10283f");
    waterGrad.addColorStop(0.28, "#081726");
    waterGrad.addColorStop(1, "#030912");

    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterY, state.width, waterHeight);

    // Horizon line glow
    const horizonGlow = ctx.createLinearGradient(0, waterY - 2, 0, waterY + 14);
    horizonGlow.addColorStop(0, "rgba(130, 198, 236, 0.26)");
    horizonGlow.addColorStop(1, "rgba(130, 198, 236, 0)");
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, waterY - 2, state.width, 16);

    // Shimmering moon reflection on the dark fjord water
    const moonX = state.width * 0.5;
    const rippleCount = 26;
    for (let i = 0; i < rippleCount; i++) {
      const progress = i / rippleCount;
      const y = waterY + 6 + progress * (waterHeight - 10);
      const sway = Math.sin(state.time * 1.6 + i * 0.9) * (6 + progress * 18);
      const halfWidth =
        (16 + progress * 90) *
        (0.75 + 0.25 * Math.sin(state.time * 2.1 + i * 1.3));
      const alpha = (1 - progress * 0.8) * 0.24;

      ctx.strokeStyle = `rgba(190, 230, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2 + progress * 1.5;
      ctx.beginPath();
      ctx.moveTo(moonX + sway - halfWidth, y);
      ctx.lineTo(moonX + sway + halfWidth, y);
      ctx.stroke();
    }
  }

  function drawSnow() {
    for (const flake of state.snowflakes) {
      ctx.fillStyle = `rgba(224, 242, 255, ${flake.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render() {
    drawSky();
    drawStars();
    drawAurora();
    drawMoon();
    drawMountains();
    drawMist();
    drawWater();
    drawSnow();
  }

  // ---------------------------------------------------------------------------
  // Main Loop
  // ---------------------------------------------------------------------------
  function loop(timestamp) {
    if (!state.lastTimestamp) state.lastTimestamp = timestamp;
    const dt = Math.min(
      (timestamp - state.lastTimestamp) / 1000,
      CONFIG.maxDeltaTime
    );
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
})();
