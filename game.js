(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Theme & Configuration (Blue, Cyan, White)
  // ---------------------------------------------------------------------------
  const THEME = {
    skyTop: "#031024",
    skyMid: "#06203d",
    skyLow: "#0b385e",
    skyHorizon: "#165c87",
    star: "#e6f7ff",
    moonCore: "#f5fcff",
    moonMid: "#cceeff",
    moonEdge: "#7ed3f7",
    auroraCyan: "rgba(72, 232, 255, ",
    auroraBlue: "rgba(64, 156, 255, ",
    mountainFarTop: "#1f4e79",
    mountainFarBot: "#0e2a47",
    mountainMidTop: "#184168",
    mountainMidBot: "#0a2038",
    mountainNearTop: "#113354",
    mountainNearBot: "#061527",
    snowCap: "#eaf7ff",
    snowShade: "#a9d9f5",
    glacierTop: "#dff6ff",
    glacierFace: "#6ad3f0",
    glacierDeep: "#1d6f9e",
    glacierCrevasse: "#0f3d61",
    waterTop: "#0e4d73",
    waterMid: "#08304d",
    waterDeep: "#031426",
    channelGlow: "rgba(104, 226, 255, ",
    bankSnowTop: "#e6f6ff",
    bankSnowSide: "#7ec4e8",
    bankCliff: "#15476e",
    iceTop: "#f0fbff",
    iceRim: "#8ce4ff",
    iceSide: "#369ec7",
    iceDeep: "#125278",
  };

  const CONFIG = {
    waterLevelRatio: 0.62,
    starCount: 115,
    snowCount: 110,
    mistCount: 7,
    auroraBands: 3,
    platformCount: 8,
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
    glaciers: [],
    icePlatforms: [],
    icebergs: [],
    calvingBergs: [],
    sparks: [],
    screenShake: 0,
    channelEdges: { left: [], right: [] },
    currentLevel: 1,
    unlockedLevel: 1,
    levelComplete: false,
    victoryBurstTimer: 0,
    keys: new Set(),
    player: {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.84,
      vx: 0,
      vy: 0,
      radius: 22,
      tilt: 0,
      pulseWave: 0,
      pluckTimer: 0,
      hitFlash: 0,
      batteryA: 100,
      batteryB: 100,
      dashTimer: 0,
      dashCooldown: 0,
      dashCooldownMax: 0.85,
      dashWarnTimer: 0,
      afterimages: [],
    },
    pulses: [],
    wake: [],
    monochord: {
      bridgeRatio: 0.35, // 0.15 .. 0.85
      displayBridgeRatio: 0.35,
      targetRatio: 0.5,
      targetLabel: "1:2",
      targetName: "Octave",
      isMatched: false,
      matchTolerance: 0.015,
      isDragging: false,
      pluckLeft: 0,
      pluckRight: 0,
      phase: 0,
      bounds: { x: 0, y: 0, w: 0, h: 0 },
      struggleTimer: 0,
      hasMoved: false,
      hasPluckedMatched: false,
      sequenceIndex: 0,
      targetSequence: [{ ratio: 0.5, label: "1:2", name: "Octave" }],
    },
  };

  // ---------------------------------------------------------------------------
  // Web Audio Synth (Monochord Chimes & Feedback)
  // ---------------------------------------------------------------------------
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playRatioSound(isCorrect, ratio) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const baseFreq = 220 / Math.max(0.2, ratio);

    if (isCorrect) {
      // Harmonic dual-oscillator chime for correct ratio
      [1, 1.5].forEach((mult, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(baseFreq * mult, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.16 : 0.06, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.9);
      });
    } else {
      // Soft muted thud for off-target pluck
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(Math.max(110, baseFreq * 0.6), now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.2);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  const BRIDGE_MIN = 0.15;
  const BRIDGE_MAX = 0.85;

  function clampBridgeRatio(value) {
    return Math.min(BRIDGE_MAX, Math.max(BRIDGE_MIN, value));
  }

  // ---------------------------------------------------------------------------
  // Procedural Scene Generators
  // ---------------------------------------------------------------------------
  function buildStars() {
    state.stars = Array.from({ length: CONFIG.starCount }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height * CONFIG.waterLevelRatio * 0.82,
      radius: randomRange(0.6, 1.9),
      baseAlpha: randomRange(0.28, 0.92),
      twinkleSpeed: randomRange(0.8, 2.5),
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function buildSnowflakes() {
    state.snowflakes = Array.from({ length: CONFIG.snowCount }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height,
      radius: randomRange(0.9, 2.5),
      speedY: randomRange(20, 50),
      speedX: randomRange(-12, 10),
      driftPhase: Math.random() * Math.PI * 2,
      alpha: randomRange(0.22, 0.72),
    }));
  }

  function buildMistBanks() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    state.mistBanks = Array.from({ length: CONFIG.mistCount }, (_, i) => ({
      x: Math.random() * state.width,
      y: waterY - randomRange(4, state.height * 0.18),
      radiusX: randomRange(state.width * 0.16, state.width * 0.34),
      radiusY: randomRange(20, 52),
      speed: randomRange(5, 14) * (i % 2 === 0 ? 1 : -1),
      alpha: randomRange(0.05, 0.11),
    }));
  }

  function createMountainLayer(options) {
    const {
      segments,
      baseY,
      maxHeight,
      centerGapWidth,
      roughness,
      colorTop,
      colorBot,
      snowAlpha,
      snowLineRatio,
    } = options;

    const points = [];
    const centerX = state.width * 0.5;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = t * state.width;
      const dist = Math.abs(x - centerX) / (state.width * 0.5);
      const valley = Math.max(0, (dist - centerGapWidth) / (1 - centerGapWidth));
      const slope = Math.pow(valley, 1.25);
      const jag =
        Math.sin(i * 1.85 + roughness * 9) * 0.18 +
        Math.cos(i * 3.4 + roughness * 4.5) * 0.11;
      const height = Math.max(0, slope + jag * slope) * maxHeight;
      points.push({ x, y: baseY - height, height });
    }

    return { points, baseY, colorTop, colorBot, snowAlpha, snowLineRatio };
  }

  function buildMountains() {
    const waterY = state.height * CONFIG.waterLevelRatio;

    state.mountainLayers = [
      createMountainLayer({
        segments: 26,
        baseY: waterY,
        maxHeight: state.height * 0.42,
        centerGapWidth: 0.04,
        roughness: 1.1,
        colorTop: THEME.mountainFarTop,
        colorBot: THEME.mountainFarBot,
        snowAlpha: 0.55,
        snowLineRatio: 0.46,
      }),
      createMountainLayer({
        segments: 22,
        baseY: waterY + 4,
        maxHeight: state.height * 0.54,
        centerGapWidth: 0.15,
        roughness: 2.6,
        colorTop: THEME.mountainMidTop,
        colorBot: THEME.mountainMidBot,
        snowAlpha: 0.72,
        snowLineRatio: 0.42,
      }),
      createMountainLayer({
        segments: 18,
        baseY: waterY + 10,
        maxHeight: state.height * 0.62,
        centerGapWidth: 0.3,
        roughness: 4.0,
        colorTop: THEME.mountainNearTop,
        colorBot: THEME.mountainNearBot,
        snowAlpha: 0.85,
        snowLineRatio: 0.38,
      }),
    ];
  }

  function buildGlaciers() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const w = state.width;

    // Towering glacial faces flanking the narrow fjord entrance
    state.glaciers = [
      {
        side: "left",
        x0: -20,
        x1: w * 0.31,
        topY: waterY - state.height * 0.24,
        baseY: waterY + 12,
        facets: [0.0, 0.28, 0.54, 0.78, 1.0],
        peaks: [0.95, 0.78, 1.05, 0.68, 0.32],
      },
      {
        side: "right",
        x0: w * 0.69,
        x1: w + 20,
        topY: waterY - state.height * 0.22,
        baseY: waterY + 12,
        facets: [0.0, 0.24, 0.5, 0.76, 1.0],
        peaks: [0.3, 0.72, 1.08, 0.82, 0.96],
      },
      // Distant inner glacier tongue
      {
        side: "center-left",
        x0: w * 0.29,
        x1: w * 0.44,
        topY: waterY - state.height * 0.11,
        baseY: waterY + 3,
        facets: [0.0, 0.35, 0.68, 1.0],
        peaks: [0.85, 1.0, 0.68, 0.28],
      },
      {
        side: "center-right",
        x0: w * 0.56,
        x1: w * 0.71,
        topY: waterY - state.height * 0.1,
        baseY: waterY + 3,
        facets: [0.0, 0.32, 0.65, 1.0],
        peaks: [0.25, 0.74, 0.98, 0.8],
      },
    ];
  }

  function buildChannelBanks() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const h = state.height;
    const w = state.width;
    const steps = 14;

    const left = [];
    const right = [];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = lerp(waterY, h + 10, t);

      // Level 1 uses a wider, calmer tutorial channel
      const isTutorial = state.currentLevel === 1;
      const halfChannelWidth = isTutorial
        ? lerp(w * 0.14, w * 0.43, Math.pow(t, 1.15))
        : lerp(w * 0.055, w * 0.33, Math.pow(t, 1.25));
      const curve = isTutorial
        ? Math.sin(t * Math.PI) * (w * 0.015)
        : Math.sin(t * Math.PI * 1.45) * (w * 0.045);
      const centerX = w * 0.5 + curve;

      left.push({
        x: centerX - halfChannelWidth + Math.sin(i * 1.9) * (6 + t * 14),
        y,
      });
      right.push({
        x: centerX + halfChannelWidth + Math.cos(i * 1.7) * (6 + t * 14),
        y,
      });
    }

    state.channelEdges = { left, right };
  }

  function getChannelBoundsAtY(y) {
    const { left, right } = state.channelEdges;
    for (let i = 0; i < left.length - 1; i++) {
      if (y >= left[i].y && y <= left[i + 1].y) {
        const t = (y - left[i].y) / (left[i + 1].y - left[i].y || 1);
        return {
          leftX: lerp(left[i].x, left[i + 1].x, t),
          rightX: lerp(right[i].x, right[i + 1].x, t),
        };
      }
    }
    return { leftX: state.width * 0.25, rightX: state.width * 0.75 };
  }

  function buildIcePlatforms() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterH = state.height - waterY;

    state.icePlatforms = Array.from({ length: CONFIG.platformCount }, (_, i) => {
      const depth = (i + 0.55) / CONFIG.platformCount; // 0 = far, 1 = near
      const y = waterY + depth * (waterH - 36) + 14;
      const bounds = getChannelBoundsAtY(y);
      const channelW = Math.max(40, bounds.rightX - bounds.leftX);

      const width = lerp(34, 150, depth) * randomRange(0.78, 1.18);
      const thickness = lerp(6, 20, depth);
      const topHeight = lerp(7, 22, depth);
      const x =
        bounds.leftX +
        channelW * lerp(0.18, 0.82, (i * 0.618 + 0.2) % 1);

      return {
        x,
        baseY: y,
        width: Math.min(width, channelW * 0.58),
        topHeight,
        thickness,
        depth,
        bobPhase: Math.random() * Math.PI * 2,
        bobSpeed: randomRange(1.0, 1.9),
        driftDir: i % 2 === 0 ? 1 : -1,
        driftSpeed: lerp(3, 12, depth),
      };
    });
  }

  function buildIcebergs() {
    if (state.currentLevel === 1) {
      state.icebergs = [];
      return;
    }
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterH = state.height - waterY;
    const count = state.currentLevel === 2 ? 6 : 4;

    state.icebergs = Array.from({ length: count }, (_, i) => {
      const depth = (i + 0.45) / (count + 0.4);
      const y = waterY + 26 + depth * (waterH - 130);
      const bounds = getChannelBoundsAtY(y);
      const channelW = Math.max(60, bounds.rightX - bounds.leftX);
      const radius = lerp(13, 24, depth);
      const lane = i % 2 === 0 ? "left" : "right";
      const x =
        state.currentLevel === 2
          ? lane === "left"
            ? lerp(bounds.leftX + radius + 12, state.width * 0.5 - 38, 0.5)
            : lerp(state.width * 0.5 + 38, bounds.rightX - radius - 12, 0.5)
          : bounds.leftX + channelW * (i % 2 === 0 ? 0.28 : 0.72);

      return {
        x,
        baseY: y,
        radius,
        height: radius * 1.45,
        depth,
        lane,
        bobPhase: Math.random() * Math.PI * 2,
        bobSpeed: randomRange(1.2, 2.0),
        driftDir: i % 2 === 0 ? 1 : -1,
        driftSpeed: state.currentLevel === 2 ? lerp(18, 34, depth) : lerp(6, 16, depth),
        hitFlash: 0,
      };
    });
  }

  function buildCalvingBergs() {
    if (state.currentLevel === 1) {
      state.calvingBergs = [];
      return;
    }
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterH = state.height - waterY;
    const period = state.currentLevel === 2 ? 8.0 : 10.0;
    // Two predictable alternating lanes that periodically calve and block the channel
    state.calvingBergs = [
      {
        y: waterY + waterH * 0.34,
        side: "left",
        period,
        offset: 0,
        warnDur: 1.8,
        activeDur: 3.4,
        width: 96,
        height: 44,
        x: 0,
        state: "idle",
        warnAlpha: 0,
        active: false,
      },
      {
        y: waterY + waterH * 0.56,
        side: "right",
        period,
        offset: period * 0.5,
        warnDur: 1.8,
        activeDur: 3.4,
        width: 112,
        height: 50,
        x: 0,
        state: "idle",
        warnAlpha: 0,
        active: false,
      },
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
    buildGlaciers();
    buildChannelBanks();
    buildIcePlatforms();
    buildIcebergs();
    buildCalvingBergs();
    resetPlayerPosition();
  }

  function resetPlayerPosition() {
    const startY = state.height * 0.84;
    const bounds = getChannelBoundsAtY(startY);
    state.player.x = (bounds.leftX + bounds.rightX) * 0.5;
    state.player.y = startY;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.tilt = 0;
    state.player.pluckTimer = 0;
    state.player.hitFlash = 0;
    state.player.batteryA = 100;
    state.player.batteryB = 100;
    state.player.dashTimer = 0;
    state.player.dashCooldown = 0;
    state.player.dashWarnTimer = 0;
    state.player.afterimages = [];
    state.pulses = [];
    state.wake = [];
    state.sparks = [];
    state.screenShake = 0;
  }

  function updatePlayer(dt) {
    const p = state.player;
    let inputX = 0;
    let inputY = 0;
    if (currentScreen === "game") {
      if (state.keys.has("ArrowLeft") || state.keys.has("KeyA")) inputX -= 1;
      if (state.keys.has("ArrowRight") || state.keys.has("KeyD")) inputX += 1;
      if (state.keys.has("ArrowUp") || state.keys.has("KeyW")) inputY -= 1;
      if (state.keys.has("ArrowDown") || state.keys.has("KeyS")) inputY += 1;
    }

    // Normalize diagonal input
    if (inputX !== 0 && inputY !== 0) {
      const inv = 1 / Math.SQRT2;
      inputX *= inv;
      inputY *= inv;
    }

    const accel = 560;
    const isMoving = inputX !== 0 || inputY !== 0;
    const dashRequested =
      currentScreen === "game" &&
      (state.keys.has("KeyF") ||
        (isMoving && (state.keys.has("ShiftLeft") || state.keys.has("ShiftRight"))));
    const isLvl2Plus = state.currentLevel >= 2;
    const dashCostA = isLvl2Plus ? 28 : 18;
    const dashCostB = isLvl2Plus ? 24 : 14;
    const minDashEnergy = isLvl2Plus ? 24 : 12;
    p.dashCooldownMax = isLvl2Plus ? 1.15 : 0.85;
    const canDash = p.batteryA >= minDashEnergy && p.batteryB >= minDashEnergy;

    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.dashWarnTimer = Math.max(0, p.dashWarnTimer - dt);

    if (dashRequested && isMoving && p.dashCooldown <= 0) {
      if (canDash) {
        p.batteryA = Math.max(0, p.batteryA - dashCostA);
        p.batteryB = Math.max(0, p.batteryB - dashCostB);
        p.dashTimer = 0.24;
        p.dashCooldown = p.dashCooldownMax;
        p.vx += inputX * 420;
        p.vy += inputY * 420;
        p.pluckTimer = 0.35;
      } else {
        p.dashWarnTimer = 0.65;
      }
    }

    const isDashing = p.dashTimer > 0;
    const maxSpeed = isDashing ? 560 : 280;
    const activeAccel = isDashing ? 920 : accel;
    const damping = Math.exp(-4.5 * dt);

    // Emit glowing afterimages while dashing
    if (isDashing && Math.random() < dt * 40) {
      p.afterimages.push({
        x: p.x,
        y: p.y,
        tilt: p.tilt,
        alpha: 0.45,
      });
    }
    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].alpha -= 2.2 * dt;
      if (p.afterimages[i].alpha <= 0) p.afterimages.splice(i, 1);
    }

    p.vx += inputX * activeAccel * dt;
    p.vy += inputY * activeAccel * dt;

    // Apply smooth water damping when no input on that axis
    if (inputX === 0) p.vx *= damping;
    if (inputY === 0) p.vy *= damping;

    // Clamp max speed
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > maxSpeed) {
      const scale = maxSpeed / speed;
      p.vx *= scale;
      p.vy *= scale;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Smooth banking tilt based on horizontal velocity
    const targetTilt = (p.vx / maxSpeed) * 0.18;
    p.tilt += (targetTilt - p.tilt) * Math.min(1, dt * 8);

    // Decay feedback timers
    p.pluckTimer = Math.max(0, p.pluckTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 3.5);

    // Vertical fjord channel bounds
    const waterY = state.height * CONFIG.waterLevelRatio;
    const minY = waterY + 26;
    const maxY = state.height - 28;
    if (p.y < minY) {
      p.y = minY;
      p.vy = Math.abs(p.vy) * 0.35;
    } else if (p.y > maxY) {
      p.y = maxY;
      p.vy = -Math.abs(p.vy) * 0.35;
    }

    // Collision with narrow water channel banks
    const bounds = getChannelBoundsAtY(p.y);
    const leftWall = bounds.leftX + p.radius + 8;
    const rightWall = bounds.rightX - p.radius - 8;
    if (leftWall < rightWall) {
      if (p.x < leftWall) {
        p.x = leftWall;
        p.vx = Math.abs(p.vx) * 0.4;
        p.hitFlash = Math.max(p.hitFlash, 0.55);
      } else if (p.x > rightWall) {
        p.x = rightWall;
        p.vx = -Math.abs(p.vx) * 0.4;
        p.hitFlash = Math.max(p.hitFlash, 0.55);
      }
    } else {
      p.x = (bounds.leftX + bounds.rightX) * 0.5;
    }

    // Collision with floating ice platforms
    for (const floe of state.icePlatforms) {
      const rx = floe.width * 0.5 + p.radius * 0.85;
      const ry = floe.topHeight * 0.55 + p.radius * 0.55;
      const dx = p.x - floe.x;
      const dy = p.y - floe.baseY;
      const nx = dx / rx;
      const ny = dy / ry;
      const distSq = nx * nx + ny * ny;

      if (distSq < 1 && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const pushX = (nx / dist) * (1 - dist) * rx;
        const pushY = (ny / dist) * (1 - dist) * ry;
        p.x += pushX;
        p.y += pushY;

        // Soft bounce away from the ice floe
        const normalX = nx / dist;
        const normalY = ny / dist;
        const dot = p.vx * normalX + p.vy * normalY;
        if (dot < 0) {
          p.vx -= 1.45 * dot * normalX;
          p.vy -= 1.45 * dot * normalY;
        }
        p.hitFlash = 0.85;

        // Nudge the drifting floe gently
        floe.driftDir = dx > 0 ? -1 : 1;
      }
    }

    // Level 2 central split-lane divider island collision
    if (state.currentLevel === 2) {
      const waterY = state.height * CONFIG.waterLevelRatio;
      const waterH = state.height - waterY;
      const islandX = state.width * 0.5;
      const islandY = waterY + waterH * 0.44;
      const rx = 28 + p.radius * 0.9;
      const ry = waterH * 0.2 + p.radius * 0.6;
      const dx = p.x - islandX;
      const dy = p.y - islandY;
      const nx = dx / rx;
      const ny = dy / ry;
      const distSq = nx * nx + ny * ny;
      if (distSq < 1 && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        p.x += (nx / dist) * (1 - dist) * rx;
        p.y += (ny / dist) * (1 - dist) * ry;
        p.vx += (nx / dist) * 90;
        p.hitFlash = Math.max(p.hitFlash, 0.5);
      }
    }

    // Collision with dangerous jagged icebergs
    for (const berg of state.icebergs) {
      berg.hitFlash = Math.max(0, berg.hitFlash - dt * 3.5);
      const bounds = getChannelBoundsAtY(berg.baseY);
      let minX = bounds.leftX + berg.radius + 10;
      let maxX = bounds.rightX - berg.radius - 10;
      if (state.currentLevel === 2 && berg.lane) {
        const dividerLeft = state.width * 0.5 - 32 - berg.radius;
        const dividerRight = state.width * 0.5 + 32 + berg.radius;
        if (berg.lane === "left" && dividerLeft > minX) {
          maxX = dividerLeft;
        } else if (berg.lane === "right" && dividerRight < maxX) {
          minX = dividerRight;
        }
      }
      berg.x += berg.driftDir * berg.driftSpeed * dt;
      if (minX < maxX) {
        if (berg.x <= minX) {
          berg.x = minX;
          berg.driftDir = 1;
        } else if (berg.x >= maxX) {
          berg.x = maxX;
          berg.driftDir = -1;
        }
      }

      const dx = p.x - berg.x;
      const dy = p.y - berg.baseY;
      const minDist = p.radius + berg.radius * 0.9;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        p.x = berg.x + nx * minDist;
        p.y = berg.baseY + ny * minDist;
        p.vx = nx * 240;
        p.vy = ny * 240;
        p.hitFlash = 1.0;
        berg.hitFlash = 1.0;
        state.screenShake = 0.28;
        p.batteryA = Math.max(0, p.batteryA - 8);
        p.batteryB = Math.max(0, p.batteryB - 8);

        // Emit icy shatter particles at impact point
        const impactX = berg.x + nx * berg.radius;
        const impactY = berg.baseY + ny * berg.radius;
        for (let s = 0; s < 10; s++) {
          const angle = Math.random() * Math.PI * 2;
          const spd = randomRange(60, 190);
          state.sparks.push({
            x: impactX,
            y: impactY,
            vx: Math.cos(angle) * spd,
            vy: Math.sin(angle) * spd - 30,
            size: randomRange(2, 4.5),
            alpha: 1,
          });
        }
      }
    }

    // Update impact sparks & screen shake decay
    state.screenShake = Math.max(0, state.screenShake - dt);
    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const sp = state.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 180 * dt;
      sp.alpha -= 2.0 * dt;
      if (sp.alpha <= 0) state.sparks.splice(i, 1);
    }

    // Update predictable calving iceberg cycles & collisions
    for (const cb of state.calvingBergs) {
      const bounds = getChannelBoundsAtY(cb.y);
      const startX = cb.side === "left" ? bounds.leftX - cb.width * 0.7 : bounds.rightX + cb.width * 0.7;
      const targetX = cb.side === "left" ? bounds.leftX + cb.width * 0.52 : bounds.rightX - cb.width * 0.52;
      const cycleTime = (state.time + cb.offset) % cb.period;

      if (cycleTime < cb.warnDur) {
        cb.state = "warning";
        cb.warnAlpha = 0.5 + 0.5 * Math.sin(state.time * 12);
        cb.active = false;
        cb.x = startX;
      } else if (cycleTime < cb.warnDur + cb.activeDur) {
        cb.state = "blocking";
        const pTime = (cycleTime - cb.warnDur) / cb.activeDur;
        // Smooth ease-out slide in, brief hold, ease-in slide back
        let ease = 0;
        if (pTime < 0.25) ease = Math.sin((pTime / 0.25) * (Math.PI / 2));
        else if (pTime < 0.75) ease = 1;
        else ease = Math.cos(((pTime - 0.75) / 0.25) * (Math.PI / 2));
        cb.x = lerp(startX, targetX, ease);
        cb.warnAlpha = 0;
        cb.active = true;
      } else {
        cb.state = "idle";
        cb.warnAlpha = 0;
        cb.active = false;
        cb.x = startX;
      }

      if (cb.active) {
        const hw = cb.width * 0.48;
        const hh = 18;
        const nearestX = Math.max(cb.x - hw, Math.min(p.x, cb.x + hw));
        const nearestY = Math.max(cb.y - hh, Math.min(p.y, cb.y + hh));
        const dx = p.x - nearestX;
        const dy = p.y - nearestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < p.radius * p.radius && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          p.x = nearestX + nx * p.radius;
          p.y = nearestY + ny * p.radius;
          p.vx = nx * 260;
          p.vy = ny * 260;
          p.hitFlash = 1.0;
          state.screenShake = 0.32;
          p.batteryA = Math.max(0, p.batteryA - 10);
          p.batteryB = Math.max(0, p.batteryB - 10);
        }
      }
    }

    // Emit wake ripples while moving
    if (speed > 24 && Math.random() < dt * 18) {
      state.wake.push({
        x: p.x - p.vx * 0.04,
        y: p.y + 8,
        r: 8,
        alpha: 0.42,
      });
    }
    for (let i = state.wake.length - 1; i >= 0; i--) {
      const w = state.wake[i];
      w.r += 42 * dt;
      w.alpha -= 0.72 * dt;
      if (w.alpha <= 0) state.wake.splice(i, 1);
    }

    // Expanding monochord pulse rings
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const ring = state.pulses[i];
      ring.r += 240 * dt;
      ring.alpha -= 0.9 * dt;
      if (ring.alpha <= 0) state.pulses.splice(i, 1);
    }

    // Monochord string bridge adjustment & vibration decay
    const m = state.monochord;
    if (currentScreen === "game") {
      const fine = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");
      const moveSpeed = (fine ? 0.08 : 0.42) * dt;
      if (state.keys.has("KeyQ") || state.keys.has("BracketLeft")) {
        m.bridgeRatio = clampBridgeRatio(m.bridgeRatio - moveSpeed);
      }
      if (state.keys.has("KeyE") || state.keys.has("BracketRight")) {
        m.bridgeRatio = clampBridgeRatio(m.bridgeRatio + moveSpeed);
      }
    }
    m.bridgeRatio = clampBridgeRatio(m.bridgeRatio);
    m.displayBridgeRatio += (m.bridgeRatio - m.displayBridgeRatio) * Math.min(1, dt * 18);
    m.phase += dt * 48;
    m.pluckLeft = Math.max(0, m.pluckLeft - dt * 1.15);
    m.pluckRight = Math.max(0, m.pluckRight - dt * 1.35);

    // Gentle independent recharge for both batteries (slower in Level 2+ for tighter management)
    const isLvl2PlusRecharge = state.currentLevel >= 2;
    const rechargeRateA = state.monochord.isMatched
      ? 10
      : isLvl2PlusRecharge
        ? 3.8
        : 5.5;
    const rechargeRateB = state.monochord.isMatched
      ? 8.5
      : isLvl2PlusRecharge
        ? 3.0
        : 4.2;
    if (state.player.dashTimer <= 0) {
      state.player.batteryA = Math.min(100, state.player.batteryA + rechargeRateA * dt);
      state.player.batteryB = Math.min(100, state.player.batteryB + rechargeRateB * dt);
    }

    // Lose state when both dual batteries are completely depleted
    if (
      currentScreen === "game" &&
      !state.levelComplete &&
      state.player.batteryA <= 0 &&
      state.player.batteryB <= 0
    ) {
      state.levelFailed = true;
      showScreen("gameover");
    }
    updateBatteryHud();

    // Exact string division check against independent target ratios
    const wasMatched = m.isMatched;
    if (state.currentLevel === 2) {
      let matchedAny = false;
      for (const tItem of m.targetSequence) {
        if (!tItem.solved && Math.abs(m.bridgeRatio - tItem.ratio) <= m.matchTolerance) {
          tItem.solved = true;
          matchedAny = true;
          pluckMonochord();
          for (let s = 0; s < 16; s++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = randomRange(70, 210);
            state.sparks.push({
              x: state.player.x,
              y: state.player.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 40,
              size: randomRange(2.2, 4.8),
              alpha: 1,
            });
          }
        }
      }
      const nextUnsolved = m.targetSequence.find((t) => !t.solved);
      if (nextUnsolved) {
        m.targetRatio = nextUnsolved.ratio;
        m.targetLabel = nextUnsolved.label;
        m.targetName = nextUnsolved.name;
      }
      m.isMatched = !nextUnsolved;
      if (matchedAny && !nextUnsolved && currentScreen === "game" && !state.levelComplete) {
        triggerLevelComplete();
      }
      if (m.isMatched) m.struggleTimer = 0;
      else if (currentScreen === "game") m.struggleTimer += dt;
    } else {
      m.isMatched = Math.abs(m.bridgeRatio - m.targetRatio) <= m.matchTolerance;
      if (m.isMatched) {
        m.struggleTimer = 0;
        if (!wasMatched && currentScreen === "game" && !state.levelComplete) {
          pluckMonochord();
          if (m.sequenceIndex < m.targetSequence.length - 1) {
            m.sequenceIndex += 1;
            const next = m.targetSequence[m.sequenceIndex];
            m.targetRatio = next.ratio;
            m.targetLabel = next.label;
            m.targetName = next.name;
            m.isMatched = false;
            m.struggleTimer = 0;
            for (let s = 0; s < 14; s++) {
              const ang = Math.random() * Math.PI * 2;
              const spd = randomRange(70, 210);
              state.sparks.push({
                x: state.player.x,
                y: state.player.y,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 40,
                size: randomRange(2.2, 4.8),
                alpha: 1,
              });
            }
          } else {
            triggerLevelComplete();
          }
        }
      } else if (currentScreen === "game") {
        m.struggleTimer += dt;
      }
    }

    if (state.victoryBurstTimer > 0) {
      state.victoryBurstTimer = Math.max(0, state.victoryBurstTimer - dt);
      if (Math.random() < dt * 28) {
        state.sparks.push({
          x: randomRange(state.width * 0.25, state.width * 0.75),
          y: randomRange(state.height * 0.2, state.height * 0.65),
          vx: randomRange(-40, 40),
          vy: randomRange(-90, -20),
          size: randomRange(2.5, 5),
          alpha: 1,
        });
      }
    }

    // Track tutorial step completion (movement)
    if (currentScreen === "game" && Math.hypot(state.player.vx, state.player.vy) > 40) {
      m.hasMoved = true;
    }
    updateRatioHud();
  }

  function gcd(a, b) {
    return b === 0 ? a : gcd(b, a % b);
  }

  function formatExactRatio(decimal) {
    const denom = 100;
    const num = Math.round(decimal * denom);
    const divisor = gcd(num, denom);
    const simplifiedN = num / divisor;
    const simplifiedD = denom / divisor;
    if (simplifiedD <= 12) return `${simplifiedN}:${simplifiedD}`;
    return `${decimal.toFixed(3)}:1`;
  }

  const LEVEL_TARGETS = {
    1: [
      { ratio: 0.5, label: "1:2", name: "Octave", solved: false },
      { ratio: 2 / 3, label: "2:3", name: "Fifth", solved: false },
      { ratio: 0.75, label: "3:4", name: "Fourth", solved: false },
    ],
    2: [
      { ratio: 2 / 3, label: "2:3", name: "Fifth", solved: false },
      { ratio: 0.75, label: "3:4", name: "Fourth", solved: false },
    ],
    3: [{ ratio: 0.75, label: "3:4", name: "Fourth", solved: false }],
    4: [{ ratio: 0.8, label: "4:5", name: "Major Third", solved: false }],
  };

  function triggerLevelComplete() {
    state.levelComplete = true;
    state.victoryBurstTimer = 2.6;
    const nextLvl = state.currentLevel + 1;
    if (nextLvl > state.unlockedLevel) {
      state.unlockedLevel = nextLvl;
      const card = document.querySelector(`.level-card[data-level='${nextLvl}']`);
      if (card) {
        card.disabled = false;
        card.classList.remove("is-locked");
        const numEl = card.querySelector(".level-num");
        const metaEl = card.querySelector(".level-meta");
        if (numEl) numEl.textContent = String(nextLvl).padStart(2, "0");
        if (metaEl && nextLvl === 2) metaEl.textContent = "Drifting Floes";
      }
    }

    if (victoryTitle && victorySubtitle && btnNextLevel) {
      const padded = String(state.currentLevel).padStart(2, "0");
      victoryTitle.textContent = `LEVEL ${padded} COMPLETE`;
      if (nextLvl <= 4) {
        victorySubtitle.textContent = `All target string ratios matched! Level ${String(nextLvl).padStart(2, "0")} is now unlocked.`;
        btnNextLevel.hidden = false;
      } else {
        victorySubtitle.textContent = "You have mastered every harmonic ratio in the Fjord Monochord!";
        btnNextLevel.hidden = true;
      }
    }

    for (let s = 0; s < 32; s++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = randomRange(90, 280);
      state.sparks.push({
        x: state.player.x,
        y: state.player.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: randomRange(2.5, 5.2),
        alpha: 1,
      });
    }
    showScreen("victory");
  }

  function updateRatioHud() {
    if (!hudCurrentRatio || !hudTargetRatio || !hudRatioPanel || !hudMatchStatus) {
      return;
    }
    const m = state.monochord;
    const currLabel = m.isMatched ? m.targetLabel : formatExactRatio(m.bridgeRatio);
    hudCurrentRatio.textContent = `${currLabel} (${m.bridgeRatio.toFixed(3)})`;
    hudTargetRatio.textContent = `${m.targetLabel} (${m.targetRatio.toFixed(3)})`;
    hudRatioPanel.classList.toggle("is-matched", m.isMatched);
    hudMatchStatus.textContent = m.isMatched ? "MATCHED" : "ADJUST";
  }

  function getMonochordIntervalLabel(ratio) {
    const known = [
      { r: 0.25, label: "1:4 Double Octave" },
      { r: 1 / 3, label: "1:3 Twelfth" },
      { r: 0.5, label: "1:2 Octave" },
      { r: 2 / 3, label: "2:3 Fifth" },
      { r: 0.75, label: "3:4 Fourth" },
      { r: 0.8, label: "4:5 Major Third" },
    ];
    for (const k of known) {
      if (Math.abs(ratio - k.r) < 0.025) return k.label;
    }
    return `Ratio ${(1 / ratio).toFixed(2)}×`;
  }

  function updateBatteryHud() {
    if (!hudBatteryFillA || !hudBatteryTextA || !hudBatteryFillB || !hudBatteryTextB) {
      return;
    }
    const pctA = Math.round(state.player.batteryA);
    const pctB = Math.round(state.player.batteryB);
    hudBatteryFillA.style.width = `${pctA}%`;
    hudBatteryFillA.classList.toggle("is-low", pctA < 25);
    hudBatteryTextA.textContent = `${pctA}%`;

    hudBatteryFillB.style.width = `${pctB}%`;
    hudBatteryFillB.classList.toggle("is-low", pctB < 25);
    hudBatteryTextB.textContent = `${pctB}%`;

    if (hudBatteryWarn) {
      const lowThreshold = state.currentLevel >= 2 ? 35 : 25;
      const minDash = state.currentLevel >= 2 ? 24 : 12;
      const showWarn =
        pctA < lowThreshold || pctB < lowThreshold || state.player.dashWarnTimer > 0;
      hudBatteryWarn.hidden = !showWarn;
      hudBatteryWarn.textContent =
        state.player.dashWarnTimer > 0 || pctA < minDash || pctB < minDash
          ? "NO DASH ENERGY"
          : "LOW ENERGY";
    }
  }

  function pluckMonochord() {
    const m = state.monochord;
    if (state.player.batteryA >= 4) {
      state.player.batteryA = Math.max(0, state.player.batteryA - 4);
    }
    if (state.player.batteryB >= 4) {
      state.player.batteryB = Math.max(0, state.player.batteryB - 4);
    }
    const isNearTarget = Math.abs(m.bridgeRatio - m.targetRatio) <= m.matchTolerance;
    playRatioSound(m.isMatched || isNearTarget, m.bridgeRatio);
    m.pluckLeft = 1.0;
    m.pluckRight = 0.72;
    if (m.isMatched) m.hasPluckedMatched = true;
    state.player.pluckTimer = 0.65;
    state.pulses.push({
      x: state.player.x,
      y: state.player.y + 4,
      r: 18 + (1 - m.bridgeRatio) * 16,
      alpha: 0.78,
    });
  }

  function updateMonochordBounds() {
    const panelW = Math.min(680, state.width - 48);
    const panelH = 88;
    const x = (state.width - panelW) * 0.5;
    const y = state.height - panelH - 18;
    state.monochord.bounds = { x, y, w: panelW, h: panelH };
  }

  function drawMonochordPanel() {
    if (currentScreen !== "game") return;
    updateMonochordBounds();

    const m = state.monochord;
    const { x, y, w, h } = m.bounds;
    const padX = 34;
    const strX0 = x + padX;
    const strX1 = x + w - padX;
    const strLen = strX1 - strX0;
    const strY = y + h * 0.52;
    const bridgeX = strX0 + strLen * m.displayBridgeRatio;

    ctx.save();

    // Glassy dark-blue instrument housing
    ctx.fillStyle = "rgba(5, 24, 46, 0.72)";
    ctx.strokeStyle = "rgba(130, 224, 255, 0.36)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Header readout: ratio & harmonic label
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(100, 228, 255, 0.9)";
    ctx.textAlign = "left";
    ctx.fillText("MONOCHORD  ·  DRAG / SCROLL / Q·E / SHIFT FINE", x + 18, y + 20);

    ctx.textAlign = "right";
    ctx.fillStyle = "#eefaff";
    const interval = getMonochordIntervalLabel(m.bridgeRatio);
    ctx.fillText(
      `L=${m.bridgeRatio.toFixed(2)}  |  ${interval}`,
      x + w - 18,
      y + 20
    );

    // Measurement ticks along the string
    const ticks = [
      { r: 0, label: "0" },
      { r: 0.25, label: "1/4" },
      { r: 1 / 3, label: "1/3" },
      { r: 0.5, label: "1/2" },
      { r: 2 / 3, label: "2/3" },
      { r: 0.75, label: "3/4" },
      { r: 0.8, label: "4/5" },
      { r: 1, label: "1" },
    ];
    ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const tk of ticks) {
      const tx = strX0 + strLen * tk.r;
      ctx.strokeStyle = "rgba(160, 228, 255, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, strY + 11);
      ctx.lineTo(tx, strY + 19);
      ctx.stroke();
      ctx.fillStyle = "rgba(210, 238, 252, 0.72)";
      ctx.fillText(tk.label, tx, strY + 31);
    }

    // Subtle minor ruler ticks
    for (let i = 1; i < 20; i++) {
      const tx = strX0 + strLen * (i / 20);
      ctx.strokeStyle = "rgba(140, 218, 250, 0.16)";
      ctx.beginPath();
      ctx.moveTo(tx, strY + 12);
      ctx.lineTo(tx, strY + 16);
      ctx.stroke();
    }

    // Helper to draw a vibrating standing-wave string segment
    const drawSegment = (xStart, xEnd, amp, freqMult, color, width) => {
      const segLen = xEnd - xStart;
      const steps = 36;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sx = xStart + segLen * t;
        const env = Math.sin(t * Math.PI);
        const dy = Math.sin(m.phase * freqMult) * amp * env;
        if (i === 0) ctx.moveTo(sx, strY + dy);
        else ctx.lineTo(sx, strY + dy);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.shadowColor = "#42e3ff";
      ctx.shadowBlur = amp > 0.5 ? 12 : 4;
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    // Active left segment (pitch scales inversely with length)
    drawSegment(
      strX0,
      bridgeX,
      m.pluckLeft * 12,
      1 / Math.max(0.2, m.bridgeRatio),
      "#94f3ff",
      2.4
    );

    // Secondary right segment
    drawSegment(
      bridgeX,
      strX1,
      m.pluckRight * 7,
      1 / Math.max(0.2, 1 - m.bridgeRatio),
      "rgba(130, 210, 245, 0.72)",
      1.6
    );

    // Target ratio marker(s) on the string scale
    if (state.currentLevel === 2) {
      // Show both independent target markers for Level 2
      for (const tItem of m.targetSequence) {
        const tx = strX0 + strLen * tItem.ratio;
        ctx.strokeStyle = tItem.solved ? "#84f2ff" : "rgba(255, 209, 102, 0.85)";
        ctx.lineWidth = tItem.solved ? 2.4 : 2;
        ctx.setLineDash(tItem.solved ? [] : [4, 3]);
        ctx.beginPath();
        ctx.moveTo(tx, strY - 18);
        ctx.lineTo(tx, strY + 14);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      const targetX = strX0 + strLen * m.targetRatio;
      ctx.strokeStyle = m.isMatched ? "#94f7ff" : "rgba(92, 225, 255, 0.75)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(targetX, strY - 18);
      ctx.lineTo(targetX, strY + 14);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Fixed end bridges
    ctx.fillStyle = "#e2f7ff";
    ctx.fillRect(strX0 - 4, strY - 12, 6, 24);
    ctx.fillRect(strX1 - 2, strY - 12, 6, 24);

    // Movable triangular/diamond bridge (glows brightly with cyan halo when ratio matches)
    if (m.isMatched) {
      ctx.save();
      ctx.strokeStyle = "rgba(126, 242, 255, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bridgeX, strY, 18 + Math.sin(state.time * 8) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = m.isMatched ? "#e8fcff" : "#5ce1ff";
    ctx.strokeStyle = m.isMatched ? "#7ef2ff" : "#f2fcff";
    ctx.lineWidth = m.isMatched ? 2.4 : 1.4;
    if (m.isMatched) {
      ctx.shadowColor = "#5ce1ff";
      ctx.shadowBlur = 24;
    }
    ctx.beginPath();
    ctx.moveTo(bridgeX, strY - 14);
    ctx.lineTo(bridgeX + 9, strY + 10);
    ctx.lineTo(bridgeX - 9, strY + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    state.time += dt;

    // Mist drift
    for (const bank of state.mistBanks) {
      bank.x += bank.speed * dt;
      if (bank.x - bank.radiusX > state.width) bank.x = -bank.radiusX;
      else if (bank.x + bank.radiusX < 0) bank.x = state.width + bank.radiusX;
    }

    // Floating ice platform gentle drift within channel bounds
    for (const p of state.icePlatforms) {
      const bounds = getChannelBoundsAtY(p.baseY);
      const minX = bounds.leftX + p.width * 0.55;
      const maxX = bounds.rightX - p.width * 0.55;

      p.x += p.driftDir * p.driftSpeed * dt;
      if (minX < maxX) {
        if (p.x <= minX) {
          p.x = minX;
          p.driftDir = 1;
        } else if (p.x >= maxX) {
          p.x = maxX;
          p.driftDir = -1;
        }
      } else {
        p.x = (bounds.leftX + bounds.rightX) * 0.5;
      }
    }

    // Falling snow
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

    updatePlayer(dt);
  }

  // ---------------------------------------------------------------------------
  // Render Layers
  // ---------------------------------------------------------------------------
  function drawSky() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, waterY);
    skyGrad.addColorStop(0, THEME.skyTop);
    skyGrad.addColorStop(0.45, THEME.skyMid);
    skyGrad.addColorStop(0.8, THEME.skyLow);
    skyGrad.addColorStop(1, THEME.skyHorizon);

    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, state.width, waterY + 2);
  }

  function drawStars() {
    for (const star of state.stars) {
      const twinkle =
        0.5 + 0.5 * Math.sin(state.time * star.twinkleSpeed + star.phase);
      const alpha = star.baseAlpha * (0.55 + 0.45 * twinkle);
      ctx.fillStyle = `rgba(230, 247, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawAurora() {
    ctx.save();
    for (let b = 0; b < CONFIG.auroraBands; b++) {
      const baseH = state.height * (0.11 + b * 0.068);
      const amp = 22 + b * 9;
      const speed = 0.24 + b * 0.07;
      const step = 32;

      ctx.beginPath();
      for (let x = -step; x <= state.width + step; x += step) {
        const wave =
          Math.sin(x * 0.0048 + state.time * speed + b * 1.8) * amp +
          Math.cos(x * 0.0024 - state.time * speed * 0.65) * (amp * 0.5);
        const y = baseH + wave;
        if (x === -step) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      const grad = ctx.createLinearGradient(0, baseH - 42, 0, baseH + 115);
      grad.addColorStop(0, `${THEME.auroraCyan}0)`);
      grad.addColorStop(0.35, `${THEME.auroraCyan}${(0.09 - b * 0.02).toFixed(3)})`);
      grad.addColorStop(0.7, `${THEME.auroraBlue}${(0.06 - b * 0.014).toFixed(3)})`);
      grad.addColorStop(1, `${THEME.auroraBlue}0)`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = 68 + b * 16;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMoon() {
    const moonX = state.width * 0.5;
    const moonY = state.height * 0.23;
    const r = Math.max(18, Math.min(state.width, state.height) * 0.04);

    const halo = ctx.createRadialGradient(moonX, moonY, r * 0.35, moonX, moonY, r * 5);
    halo.addColorStop(0, "rgba(190, 238, 255, 0.42)");
    halo.addColorStop(0.38, "rgba(86, 200, 245, 0.14)");
    halo.addColorStop(1, "rgba(10, 60, 110, 0)");

    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, r * 5, 0, Math.PI * 2);
    ctx.fill();

    const disc = ctx.createRadialGradient(
      moonX - r * 0.25,
      moonY - r * 0.25,
      r * 0.1,
      moonX,
      moonY,
      r
    );
    disc.addColorStop(0, THEME.moonCore);
    disc.addColorStop(0.78, THEME.moonMid);
    disc.addColorStop(1, THEME.moonEdge);

    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(moonX, moonY, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMountains() {
    for (const layer of state.mountainLayers) {
      const { points, baseY, colorTop, colorBot, snowAlpha, snowLineRatio } = layer;
      if (points.length === 0) continue;

      // Base mountain body
      const grad = ctx.createLinearGradient(0, baseY - state.height * 0.55, 0, baseY);
      grad.addColorStop(0, colorTop);
      grad.addColorStop(1, colorBot);

      ctx.beginPath();
      ctx.moveTo(0, baseY + 20);
      for (const pt of points) ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(state.width, baseY + 20);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Snow-capped slopes & crisp ridge facets
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const peak = a.y < b.y ? a : b;
        const slope = a.y < b.y ? b : a;
        if (peak.height < 28) continue;

        const capDrop = peak.height * (1 - snowLineRatio) * 0.55;
        const midY = Math.min(baseY, peak.y + capDrop);

        ctx.beginPath();
        ctx.moveTo(peak.x, peak.y);
        ctx.lineTo(slope.x, Math.min(slope.y, midY + 10));
        ctx.lineTo(lerp(peak.x, slope.x, 0.45), midY);
        ctx.closePath();

        ctx.fillStyle =
          a.y < b.y
            ? `rgba(232, 247, 255, ${(snowAlpha * 0.48).toFixed(3)})`
            : `rgba(142, 212, 245, ${(snowAlpha * 0.34).toFixed(3)})`;
        ctx.fill();
      }

      // Icy white-cyan rim highlight
      ctx.beginPath();
      points.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = `rgba(186, 236, 255, ${(snowAlpha * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  function drawGlaciers() {
    for (const g of state.glaciers) {
      const span = g.x1 - g.x0;
      const height = g.baseY - g.topY;

      for (let i = 0; i < g.facets.length - 1; i++) {
        const xA = g.x0 + span * g.facets[i];
        const xB = g.x0 + span * g.facets[i + 1];
        const yA = g.baseY - height * g.peaks[i];
        const yB = g.baseY - height * g.peaks[i + 1];

        // Vertical crystalline glacier face
        const faceGrad = ctx.createLinearGradient(0, Math.min(yA, yB), 0, g.baseY);
        if (i % 2 === 0) {
          faceGrad.addColorStop(0, THEME.glacierTop);
          faceGrad.addColorStop(0.28, THEME.glacierFace);
          faceGrad.addColorStop(1, THEME.glacierDeep);
        } else {
          faceGrad.addColorStop(0, "#bcecff");
          faceGrad.addColorStop(0.32, "#3da9d4");
          faceGrad.addColorStop(1, THEME.glacierCrevasse);
        }

        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.lineTo(xB, g.baseY);
        ctx.lineTo(xA, g.baseY);
        ctx.closePath();
        ctx.fillStyle = faceGrad;
        ctx.fill();

        // Snow top lip on each facet
        ctx.beginPath();
        ctx.moveTo(xA, yA);
        ctx.lineTo(xB, yB);
        ctx.lineTo(xB, yB + 6);
        ctx.lineTo(xA, yA + 6);
        ctx.closePath();
        ctx.fillStyle = "rgba(242, 252, 255, 0.82)";
        ctx.fill();

        // Faint cyan crevasse line
        ctx.beginPath();
        ctx.moveTo(xB, yB);
        ctx.lineTo(xB, g.baseY);
        ctx.strokeStyle = "rgba(180, 240, 255, 0.28)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Base water-line cyan glow
      const glow = ctx.createLinearGradient(0, g.baseY - 4, 0, g.baseY + 8);
      glow.addColorStop(0, `${THEME.channelGlow}0.35)`);
      glow.addColorStop(1, `${THEME.channelGlow}0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(g.x0, g.baseY - 4, span, 12);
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
      grad.addColorStop(0, `rgba(186, 234, 255, ${bank.alpha})`);
      grad.addColorStop(1, "rgba(186, 234, 255, 0)");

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

  function drawWaterAndChannel() {
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterH = state.height - waterY;

    // Deep icy fjord water
    const waterGrad = ctx.createLinearGradient(0, waterY, 0, state.height);
    waterGrad.addColorStop(0, THEME.waterTop);
    waterGrad.addColorStop(0.35, THEME.waterMid);
    waterGrad.addColorStop(1, THEME.waterDeep);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterY, state.width, waterH);

    // Subtle cyan shimmer ripples down the narrow channel
    const rippleCount = 30;
    for (let i = 0; i < rippleCount; i++) {
      const t = i / rippleCount;
      const y = waterY + 6 + t * (waterH - 12);
      const bounds = getChannelBoundsAtY(y);
      const centerX = (bounds.leftX + bounds.rightX) * 0.5;
      const maxSpan = (bounds.rightX - bounds.leftX) * 0.36;
      const sway = Math.sin(state.time * 1.5 + i * 0.9) * (4 + t * 14);
      const halfW = maxSpan * (0.45 + 0.35 * Math.sin(state.time * 1.9 + i * 1.4));
      const alpha = (1 - t * 0.65) * 0.28;

      ctx.strokeStyle = `${THEME.channelGlow}${alpha.toFixed(3)})`;
      ctx.lineWidth = 1 + t * 1.6;
      ctx.beginPath();
      ctx.moveTo(centerX + sway - halfW, y);
      ctx.lineTo(centerX + sway + halfW, y);
      ctx.stroke();
    }
  }

  function drawChannelBanks() {
    const { left, right } = state.channelEdges;

    const drawSide = (pts, isLeft) => {
      const outerX = isLeft ? -10 : state.width + 10;

      // Snowy top shelf
      ctx.beginPath();
      ctx.moveTo(outerX, pts[0].y);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      ctx.lineTo(outerX, pts[pts.length - 1].y);
      ctx.closePath();

      const snowGrad = ctx.createLinearGradient(0, pts[0].y, 0, pts[pts.length - 1].y);
      snowGrad.addColorStop(0, "#cdeeff");
      snowGrad.addColorStop(0.5, THEME.bankSnowTop);
      snowGrad.addColorStop(1, "#bfe6ff");
      ctx.fillStyle = snowGrad;
      ctx.fill();

      // Icy cliff drop into the water channel
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts) ctx.lineTo(p.x, p.y);
      for (let i = pts.length - 1; i >= 0; i--) {
        const drop = 4 + (i / pts.length) * 20;
        ctx.lineTo(pts[i].x, pts[i].y + drop);
      }
      ctx.closePath();

      const edgeGrad = ctx.createLinearGradient(0, pts[0].y, 0, pts[pts.length - 1].y);
      edgeGrad.addColorStop(0, THEME.bankSnowSide);
      edgeGrad.addColorStop(1, THEME.bankCliff);
      ctx.fillStyle = edgeGrad;
      ctx.fill();

      // Crisp cyan waterline highlight along the channel edge
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y + 1);
        else ctx.lineTo(p.x, p.y + 1);
      });
      ctx.strokeStyle = "rgba(140, 234, 255, 0.72)";
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    drawSide(left, true);
    drawSide(right, false);
  }

  function drawIcePlatforms() {
    for (const p of state.icePlatforms) {
      const bob = Math.sin(state.time * p.bobSpeed + p.bobPhase) * (1.8 + p.depth * 2.4);
      const y = p.baseY + bob;
      const hw = p.width * 0.5;
      const hh = p.topHeight * 0.5;

      // Subtle ripple ring around floating ice
      ctx.strokeStyle = `rgba(140, 232, 255, ${(0.22 + 0.08 * Math.sin(state.time * 2 + p.bobPhase)).toFixed(3)})`;
      ctx.lineWidth = 1 + p.depth * 0.8;
      ctx.beginPath();
      ctx.ellipse(
        p.x,
        y + p.thickness * 0.85,
        hw + 6 + Math.sin(state.time * 1.8 + p.bobPhase) * 2,
        hh + 4,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      // Submerged icy underside
      const sideGrad = ctx.createLinearGradient(0, y, 0, y + p.thickness + hh);
      sideGrad.addColorStop(0, THEME.iceSide);
      sideGrad.addColorStop(1, THEME.iceDeep);

      ctx.beginPath();
      ctx.moveTo(p.x - hw, y);
      ctx.lineTo(p.x - hw * 0.72, y + hh + p.thickness);
      ctx.lineTo(p.x + hw * 0.72, y + hh + p.thickness);
      ctx.lineTo(p.x + hw, y);
      ctx.closePath();
      ctx.fillStyle = sideGrad;
      ctx.fill();

      // Flat snowy top surface of the ice platform
      const topGrad = ctx.createLinearGradient(p.x - hw, y - hh, p.x + hw, y + hh);
      topGrad.addColorStop(0, THEME.iceTop);
      topGrad.addColorStop(0.6, "#d7f4ff");
      topGrad.addColorStop(1, "#a7e2fb");

      ctx.beginPath();
      ctx.moveTo(p.x - hw, y);
      ctx.lineTo(p.x - hw * 0.65, y - hh);
      ctx.lineTo(p.x + hw * 0.58, y - hh * 0.92);
      ctx.lineTo(p.x + hw, y);
      ctx.lineTo(p.x + hw * 0.68, y + hh * 0.85);
      ctx.lineTo(p.x - hw * 0.62, y + hh * 0.92);
      ctx.closePath();
      ctx.fillStyle = topGrad;
      ctx.fill();

      // Bright cyan-white rim
      ctx.strokeStyle = THEME.iceRim;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  function drawSnow() {
    for (const flake of state.snowflakes) {
      ctx.fillStyle = `rgba(232, 248, 255, ${flake.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayerVehicle() {
    const p = state.player;
    const bob = Math.sin(state.time * 2.8) * 2.2;
    const x = p.x;
    const y = p.y + bob;

    // Wake ripples
    for (const w of state.wake) {
      ctx.strokeStyle = `rgba(140, 232, 255, ${w.alpha.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, w.r * 1.4, w.r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Dash afterimage trail
    for (const ghost of p.afterimages) {
      ctx.save();
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(ghost.tilt);
      ctx.globalAlpha = ghost.alpha;
      ctx.fillStyle = "#7ef2ff";
      ctx.beginPath();
      ctx.moveTo(-25, 2);
      ctx.lineTo(-13, -7);
      ctx.lineTo(13, -7);
      ctx.lineTo(25, 2);
      ctx.lineTo(15, 8);
      ctx.lineTo(-15, 8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Low energy warning pulse ring around vehicle
    if (p.batteryA < 35 || p.batteryB < 35) {
      const pulse = 0.35 + 0.35 * Math.sin(state.time * 10);
      ctx.strokeStyle = `rgba(255, 209, 102, ${pulse.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 42, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cooldown ring indicator around the vehicle when recharging dash
    if (p.dashCooldown > 0) {
      const readyFrac = 1 - p.dashCooldown / p.dashCooldownMax;
      ctx.strokeStyle = "rgba(92, 225, 255, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 36, 15, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#94f7ff";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(
        x,
        y + 6,
        36,
        15,
        0,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * readyFrac
      );
      ctx.stroke();
    }

    // Expanding monochord soundwave pulses
    for (const ring of state.pulses) {
      ctx.strokeStyle = `rgba(104, 236, 255, ${ring.alpha.toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, ring.r, ring.r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.tilt);

    // Waterline glow under the glacier-floe hull
    const glow = ctx.createRadialGradient(0, 8, 4, 0, 8, 34);
    glow.addColorStop(
      0,
      p.hitFlash > 0.05
        ? `rgba(220, 250, 255, ${(0.55 + p.hitFlash * 0.3).toFixed(3)})`
        : "rgba(72, 224, 255, 0.42)"
    );
    glow.addColorStop(1, "rgba(72, 224, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, 8, 34, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Submerged blue-cyan hull underside
    const hullSide = ctx.createLinearGradient(0, 0, 0, 14);
    hullSide.addColorStop(0, "#3db2db");
    hullSide.addColorStop(1, "#0f4f78");
    ctx.fillStyle = hullSide;
    ctx.beginPath();
    ctx.moveTo(-26, 2);
    ctx.lineTo(-18, 13);
    ctx.lineTo(18, 13);
    ctx.lineTo(26, 2);
    ctx.closePath();
    ctx.fill();

    // Glacier-floe deck
    const deck = ctx.createLinearGradient(-24, -8, 24, 8);
    deck.addColorStop(0, "#f2fcff");
    deck.addColorStop(0.55, "#ccefff");
    deck.addColorStop(1, "#85dcfa");
    ctx.fillStyle = deck;
    ctx.beginPath();
    ctx.moveTo(-27, 2);
    ctx.lineTo(-14, -7);
    ctx.lineTo(14, -7);
    ctx.lineTo(27, 2);
    ctx.lineTo(16, 8);
    ctx.lineTo(-16, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = p.hitFlash > 0.1 ? "#ffffff" : "#7ce4ff";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Monochord bridge spires
    ctx.fillStyle = "#dff6ff";
    ctx.fillRect(-15, -16, 3.5, 11);
    ctx.fillRect(11.5, -16, 3.5, 11);

    // Vibrating glowing cyan monochord string
    const vib = p.pluckTimer > 0 ? Math.sin(state.time * 58) * (p.pluckTimer * 7) : Math.sin(state.time * 4) * 0.4;
    ctx.strokeStyle = "#8bf2ff";
    ctx.lineWidth = p.pluckTimer > 0 ? 2.4 : 1.7;
    ctx.shadowColor = "#42e3ff";
    ctx.shadowBlur = p.pluckTimer > 0 ? 14 : 7;
    ctx.beginPath();
    ctx.moveTo(-13, -14);
    ctx.quadraticCurveTo(0, -14 + vib, 13, -14);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Resonator crystal core
    ctx.fillStyle = "#e8fcff";
    ctx.beginPath();
    ctx.arc(0, -1, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawIcebergs() {
    for (const b of state.icebergs) {
      const bob = Math.sin(state.time * b.bobSpeed + b.bobPhase) * (1.8 + b.depth * 2);
      const x = b.x;
      const y = b.baseY + bob;
      const r = b.radius;
      const h = b.height;

      // Danger waterline ring
      ctx.strokeStyle =
        b.hitFlash > 0.1
          ? `rgba(255, 255, 255, ${(0.5 + b.hitFlash * 0.5).toFixed(3)})`
          : "rgba(100, 224, 255, 0.36)";
      ctx.lineWidth = b.hitFlash > 0.1 ? 2.6 : 1.3;
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.25, r * 1.25, r * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Jagged iceberg body
      const grad = ctx.createLinearGradient(x - r, y - h, x + r, y + r * 0.3);
      if (b.hitFlash > 0.1) {
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(1, "#a6f0ff");
      } else {
        grad.addColorStop(0, "#eefaff");
        grad.addColorStop(0.42, "#7ad8f5");
        grad.addColorStop(1, "#124c75");
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x - r * 1.05, y + r * 0.22);
      ctx.lineTo(x - r * 0.55, y - h * 0.68);
      ctx.lineTo(x - r * 0.1, y - h);
      ctx.lineTo(x + r * 0.38, y - h * 0.55);
      ctx.lineTo(x + r * 0.68, y - h * 0.8);
      ctx.lineTo(x + r * 1.05, y + r * 0.22);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = b.hitFlash > 0.1 ? "#ffffff" : "rgba(198, 244, 255, 0.85)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Impact shatter particles
    for (const sp of state.sparks) {
      ctx.fillStyle = `rgba(220, 248, 255, ${sp.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCalvingBergs() {
    for (const cb of state.calvingBergs) {
      const bounds = getChannelBoundsAtY(cb.y);

      if (cb.state === "warning") {
        const laneX = cb.side === "left" ? bounds.leftX : bounds.rightX - cb.width;
        ctx.save();
        // Pulsing warning zone across the path about to be blocked
        ctx.fillStyle = `rgba(255, 209, 102, ${(0.12 + cb.warnAlpha * 0.14).toFixed(3)})`;
        ctx.fillRect(laneX, cb.y - 18, cb.width, 36);
        ctx.strokeStyle = `rgba(255, 209, 102, ${(0.5 + cb.warnAlpha * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(laneX, cb.y - 18, cb.width, 36);
        ctx.setLineDash([]);

        // Warning label
        ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = `rgba(255, 224, 130, ${(0.7 + cb.warnAlpha * 0.3).toFixed(3)})`;
        ctx.textAlign = "center";
        ctx.fillText("⚠ CALVING", laneX + cb.width * 0.5, cb.y + 4);
        ctx.restore();
      }

      if (cb.active) {
        const hw = cb.width * 0.5;
        const x = cb.x;
        const y = cb.y;
        const h = cb.height;

        // Heavy glacier slab blocking the channel
        const grad = ctx.createLinearGradient(x - hw, y - h, x + hw, y + 18);
        grad.addColorStop(0, "#f0fbff");
        grad.addColorStop(0.4, "#6ad2f0");
        grad.addColorStop(1, "#0f4b75");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x - hw, y + 14);
        ctx.lineTo(x - hw * 0.82, y - h * 0.72);
        ctx.lineTo(x - hw * 0.25, y - h);
        ctx.lineTo(x + hw * 0.32, y - h * 0.82);
        ctx.lineTo(x + hw * 0.88, y - h * 0.55);
        ctx.lineTo(x + hw, y + 14);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#b8f0ff";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Waterline splash foam
        ctx.strokeStyle = "rgba(220, 248, 255, 0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - hw - 4, y + 15);
        ctx.lineTo(x + hw + 4, y + 15);
        ctx.stroke();
      }
    }
  }

  function drawSplitLaneIsland() {
    if (state.currentLevel !== 2) return;
    const waterY = state.height * CONFIG.waterLevelRatio;
    const waterH = state.height - waterY;
    const cx = state.width * 0.5;
    const cy = waterY + waterH * 0.44;
    const rx = 28;
    const ry = waterH * 0.2;

    ctx.save();
    // Icy waterline ring
    ctx.strokeStyle = "rgba(128, 228, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, rx + 8, ry + 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Central frozen ridge splitting the channel into left and right narrow lanes
    const grad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    grad.addColorStop(0, "#eaf9ff");
    grad.addColorStop(0.45, "#74d4f2");
    grad.addColorStop(1, "#104c75");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b8f0ff";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 18;
      ctx.translate(
        (Math.random() - 0.5) * mag,
        (Math.random() - 0.5) * mag
      );
    }
    drawSky();
    drawStars();
    drawAurora();
    drawMoon();
    drawMountains();
    drawGlaciers();
    drawMist();
    drawWaterAndChannel();
    drawChannelBanks();
    drawSplitLaneIsland();
    drawIcePlatforms();
    drawIcebergs();
    drawCalvingBergs();
    drawPlayerVehicle();
    drawSnow();
    ctx.restore();
    drawMonochordPanel();

    // Step-by-step tutorial & adaptive struggle hint banner
    if (currentScreen === "game") {
      const m = state.monochord;
      let text = "";
      let isHighlight = false;

      if (state.currentLevel === 1) {
        if (!m.hasMoved) {
          text = "STEP 1 / 3 · MOVE: Use WASD or Arrow keys to steer your glacier-floe vehicle";
        } else if (!m.isMatched) {
          const diff = m.targetRatio - m.bridgeRatio;
          if (m.struggleTimer > 5) {
            const dir = diff > 0 ? "RIGHT (E) →" : "← LEFT (Q)";
            text = `HINT: Slide bridge ${dir} by ${Math.abs(diff).toFixed(3)} · Hold Shift for fine control`;
          } else {
            text = `STEP 2 / 3 · ALIGN: Move bridge (Drag or Q/E) to reach ${m.targetLabel} (${m.targetRatio.toFixed(3)})`;
          }
        } else if (!m.hasPluckedMatched) {
          text = `STEP 3 / 3 · MATCHED ${m.targetLabel}! Press SPACE to pluck the monochord`;
          isHighlight = true;
        } else {
          text = `✓ TUTORIAL COMPLETE · Exact ratio ${m.targetLabel} mastered! Try Level 2 in MENU`;
          isHighlight = true;
        }
      } else if (state.currentLevel === 2) {
        const statusParts = m.targetSequence.map(
          (t, i) => `T${i + 1} ${t.label} ${t.solved ? "✓" : "○"}`
        );
        const solvedCount = m.targetSequence.filter((t) => t.solved).length;
        text = `LEVEL 2 TARGETS (${solvedCount}/${m.targetSequence.length})  ·  ${statusParts.join("   |   ")}`;
        isHighlight = solvedCount === m.targetSequence.length;
      } else if (!m.isMatched && m.struggleTimer > 6) {
        const diff = m.targetRatio - m.bridgeRatio;
        const dir = diff > 0 ? "RIGHT (E) →" : "← LEFT (Q)";
        text = `HINT: Target ${m.targetLabel} (${m.targetRatio.toFixed(3)}) · Move bridge ${dir} · Shift + Q/E for precision`;
      }

      if (text) {
        const boxW = Math.min(620, state.width - 48);
        const boxX = (state.width - boxW) * 0.5;
        const boxY = 74;

        ctx.save();
        ctx.fillStyle = isHighlight
          ? "rgba(14, 78, 112, 0.8)"
          : "rgba(5, 24, 46, 0.72)";
        ctx.strokeStyle = isHighlight ? "#7ef2ff" : "rgba(142, 230, 255, 0.38)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, 30, 999);
        ctx.fill();
        ctx.stroke();

        ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = isHighlight ? "#e8fcff" : "#b8ecff";
        ctx.textAlign = "center";
        ctx.fillText(text, state.width * 0.5, boxY + 19);
        ctx.restore();
      }
    }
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

    if (currentScreen !== "pause") {
      update(dt);
    }
    render();

    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Screen Navigation & Menu Controls
  // ---------------------------------------------------------------------------
  const screens = {
    menu: document.getElementById("menuScreen"),
    levels: document.getElementById("levelsScreen"),
    instructions: document.getElementById("instructionsScreen"),
    victory: document.getElementById("victoryScreen"),
    pause: document.getElementById("pauseScreen"),
    gameover: document.getElementById("gameOverScreen"),
  };
  const victoryTitle = document.getElementById("victoryTitle");
  const victorySubtitle = document.getElementById("victorySubtitle");
  const btnNextLevel = document.getElementById("btnNextLevel");
  const gameHud = document.getElementById("gameHud");
  const hudLevelName = document.getElementById("hudLevelName");
  const hudRatioPanel = document.getElementById("hudRatioPanel");
  const hudCurrentRatio = document.getElementById("hudCurrentRatio");
  const hudTargetRatio = document.getElementById("hudTargetRatio");
  const hudMatchStatus = document.getElementById("hudMatchStatus");
  const hudBatteryFillA = document.getElementById("hudBatteryFillA");
  const hudBatteryTextA = document.getElementById("hudBatteryTextA");
  const hudBatteryFillB = document.getElementById("hudBatteryFillB");
  const hudBatteryTextB = document.getElementById("hudBatteryTextB");
  const hudBatteryWarn = document.getElementById("hudBatteryWarn");
  const hudControlsHint = document.getElementById("hudControlsHint");

  let currentScreen = "menu";

  function showScreen(name) {
    currentScreen = name;
    for (const [key, el] of Object.entries(screens)) {
      const active = key === name;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-hidden", String(!active));
    }

    const inGame = name === "game";
    gameHud.classList.toggle("is-active", inGame);
    gameHud.setAttribute("aria-hidden", String(!inGame));
    if (hudControlsHint) {
      hudControlsHint.classList.toggle("is-active", inGame);
      hudControlsHint.setAttribute("aria-hidden", String(!inGame));
    }
  }

  function startLevel(levelNumber, levelName) {
    state.currentLevel = levelNumber;
    state.levelComplete = false;
    state.levelFailed = false;
    state.victoryBurstTimer = 0;
    state.keys.clear();
    const label = `${String(levelNumber).padStart(2, "0")} · ${levelName}`;
    hudLevelName.textContent = label;
    const rawSeq = LEVEL_TARGETS[levelNumber] || LEVEL_TARGETS[1];
    const seq = rawSeq.map((item) => ({ ...item, solved: false }));
    state.monochord.targetSequence = seq;
    state.monochord.sequenceIndex = 0;
    const target = seq[0];
    state.monochord.targetRatio = target.ratio;
    state.monochord.targetLabel = target.label;
    state.monochord.targetName = target.name;
    state.monochord.bridgeRatio = target.ratio === 0.5 ? 0.3 : 0.45;
    state.monochord.displayBridgeRatio = state.monochord.bridgeRatio;
    state.monochord.isMatched = false;
    state.monochord.struggleTimer = 0;
    state.monochord.hasMoved = false;
    state.monochord.hasPluckedMatched = false;
    buildChannelBanks();
    buildIcePlatforms();
    buildIcebergs();
    buildCalvingBergs();
    updateRatioHud();
    resetPlayerPosition();
    showScreen("game");
  }

  document.getElementById("btnPlay").addEventListener("click", () => {
    startLevel(1, "Glacial Whisper");
  });

  document.getElementById("btnLevels").addEventListener("click", () => {
    showScreen("levels");
  });

  document.getElementById("btnInstructions").addEventListener("click", () => {
    showScreen("instructions");
  });

  function restartCurrentLevel() {
    const names = {
      1: "Glacial Whisper",
      2: "Cyan Passage",
      3: "Frost Spire",
      4: "Midnight Chasm",
    };
    startLevel(state.currentLevel, names[state.currentLevel] || "Glacial Whisper");
  }

  document.getElementById("btnMenuFromGame").addEventListener("click", () => {
    showScreen("menu");
  });

  const btnPause = document.getElementById("btnPause");
  if (btnPause) {
    btnPause.addEventListener("click", () => showScreen("pause"));
  }
  const btnResume = document.getElementById("btnResume");
  if (btnResume) {
    btnResume.addEventListener("click", () => showScreen("game"));
  }
  const btnPauseRestart = document.getElementById("btnPauseRestart");
  if (btnPauseRestart) {
    btnPauseRestart.addEventListener("click", restartCurrentLevel);
  }
  const btnPauseMenu = document.getElementById("btnPauseMenu");
  if (btnPauseMenu) {
    btnPauseMenu.addEventListener("click", () => showScreen("menu"));
  }
  const btnRetry = document.getElementById("btnRetry");
  if (btnRetry) {
    btnRetry.addEventListener("click", restartCurrentLevel);
  }
  const btnGameOverMenu = document.getElementById("btnGameOverMenu");
  if (btnGameOverMenu) {
    btnGameOverMenu.addEventListener("click", () => showScreen("menu"));
  }
  const btnVictoryRestart = document.getElementById("btnVictoryRestart");
  if (btnVictoryRestart) {
    btnVictoryRestart.addEventListener("click", restartCurrentLevel);
  }

  if (btnNextLevel) {
    btnNextLevel.addEventListener("click", () => {
      const next = state.currentLevel + 1;
      const names = { 2: "Cyan Passage", 3: "Frost Spire", 4: "Midnight Chasm" };
      if (next <= 4) {
        startLevel(next, names[next]);
      } else {
        showScreen("menu");
      }
    });
  }

  const btnVictoryMenu = document.getElementById("btnVictoryMenu");
  if (btnVictoryMenu) {
    btnVictoryMenu.addEventListener("click", () => showScreen("menu"));
  }

  document.querySelectorAll("[data-back='menu']").forEach((btn) => {
    btn.addEventListener("click", () => showScreen("menu"));
  });

  document.querySelectorAll(".level-card").forEach((card) => {
    card.addEventListener("click", () => {
      startLevel(Number(card.dataset.level), card.dataset.name);
    });
  });

  window.addEventListener("keydown", (event) => {
    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
        event.code
      )
    ) {
      event.preventDefault();
    }
    state.keys.add(event.code);

    if (event.code === "Space" && currentScreen === "game") {
      pluckMonochord();
    }

    if (currentScreen === "game") {
      if (event.code === "KeyZ" || event.code === "Comma") {
        state.monochord.bridgeRatio = clampBridgeRatio(
          state.monochord.bridgeRatio - 0.005
        );
      } else if (event.code === "KeyC" || event.code === "Period") {
        state.monochord.bridgeRatio = clampBridgeRatio(
          state.monochord.bridgeRatio + 0.005
        );
      }
    }

    if (event.code === "KeyP" && (currentScreen === "game" || currentScreen === "pause")) {
      showScreen(currentScreen === "game" ? "pause" : "game");
    }

    if (event.key === "Escape" && currentScreen !== "menu") {
      showScreen("menu");
    }
  });

  window.addEventListener("keyup", (event) => {
    state.keys.delete(event.code);
  });

  // Pointer controls for dragging the movable monochord bridge
  function setBridgeFromClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const { x, w } = state.monochord.bounds;
    const strX0 = x + 34;
    const strLen = Math.max(1, w - 68);
    const ratio = (px - strX0) / strLen;
    state.monochord.bridgeRatio = clampBridgeRatio(ratio);
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (currentScreen !== "game") return;
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const { x, y, w, h } = state.monochord.bounds;
    if (px >= x && px <= x + w && py >= y && py <= y + h) {
      state.monochord.isDragging = true;
      setBridgeFromClientX(event.clientX);
      pluckMonochord();
    }
  });

  window.addEventListener("pointermove", (event) => {
    if (state.monochord.isDragging) {
      setBridgeFromClientX(event.clientX);
      canvas.style.cursor = "ew-resize";
      return;
    }
    if (currentScreen === "game") {
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const { x, y, w, h } = state.monochord.bounds;
      const overPanel = px >= x && px <= x + w && py >= y && py <= y + h;
      canvas.style.cursor = overPanel ? "ew-resize" : "default";
    } else {
      canvas.style.cursor = "default";
    }
  });

  window.addEventListener("pointerup", () => {
    state.monochord.isDragging = false;
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      if (currentScreen !== "game") return;
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const { x, y, w, h } = state.monochord.bounds;
      if (px >= x && px <= x + w && py >= y && py <= y + h) {
        event.preventDefault();
        const step = event.shiftKey ? 0.001 : 0.005;
        const delta = event.deltaY < 0 ? step : -step;
        state.monochord.bridgeRatio = clampBridgeRatio(
          state.monochord.bridgeRatio + delta
        );
      }
    },
    { passive: false }
  );

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  window.addEventListener("resize", resize);
  resize();
  requestAnimationFrame(loop);
})();
