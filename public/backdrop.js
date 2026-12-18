(() => {
  const gradientEl = document.getElementById("bg-gradient");
  const canvas = document.getElementById("bg-particles");
  const ctx = canvas ? canvas.getContext("2d") : null;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const TRANSITION_MS = 800;

  // Each tab's theme: colors, mood, and particle style
  const TAB_THEMES = {
    movies: {
      mood: "cinema",
      c1: [153, 27, 27],   // Deep red
      c2: [217, 119, 6],   // Gold
      c3: [120, 20, 30],   // Rich crimson
    },
    series: {
      mood: "modern",
      c1: [124, 58, 237],  // Violet
      c2: [6, 182, 212],   // Cyan
      c3: [79, 70, 229],   // Indigo-violet
    },
    kdrama: {
      mood: "soft",
      c1: [244, 114, 182], // Soft pink
      c2: [192, 132, 252], // Lavender
      c3: [251, 182, 206], // Blossom blush
    },
    cdrama: {
      mood: "elegant",
      c1: [16, 185, 129],  // Jade green
      c2: [217, 119, 6],   // Gold
      c3: [5, 150, 105],   // Deep jade
    },
  };

  let activeCategory = "movies";
  let currentMood = TAB_THEMES.movies.mood;
  let prevMood = null;
  let moodFade = 1;

  let currentPalette = clonePalette(TAB_THEMES.movies);
  let startPalette = clonePalette(currentPalette);
  let targetPalette = clonePalette(currentPalette);
  let transitionStart = 0;

  let particles = [];
  let beams = [];
  let inkClouds = [];
  let rafId = null;
  let lastFrameTime = 0;
  let activeTitleRequestId = 0;

  // Hidden canvas for poster color extraction
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = 24;
  sampleCanvas.height = 36;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  const posterColorCache = new Map();

  function clonePalette(p) {
    return {
      c1: [...p.c1],
      c2: [...p.c2],
      c3: [...p.c3],
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(rgbA, rgbB, t) {
    return [
      Math.round(lerp(rgbA[0], rgbB[0], t)),
      Math.round(lerp(rgbA[1], rgbB[1], t)),
      Math.round(lerp(rgbA[2], rgbB[2], t)),
    ];
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function getParticleCap() {
    return window.innerWidth < 768 ? 60 : 120;
  }

  function applyGradient(p) {
    if (!gradientEl) return;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const alpha1 = isDark ? 0.48 : 0.38;
    const alpha2 = isDark ? 0.42 : 0.32;
    const alpha3 = isDark ? 0.34 : 0.24;

    gradientEl.style.background = [
      `radial-gradient(circle at 18% 22%, rgba(${p.c1.join(",")}, ${alpha1}), transparent 56%)`,
      `radial-gradient(circle at 82% 28%, rgba(${p.c2.join(",")}, ${alpha2}), transparent 54%)`,
      `radial-gradient(circle at 50% 85%, rgba(${p.c3.join(",")}, ${alpha3}), transparent 60%)`,
      `linear-gradient(135deg, var(--bg-base), var(--bg-base))`,
    ].join(", ");
  }

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    initSceneElements();
  }

  function initSceneElements() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap = getParticleCap();
    const isSmall = w < 768;

    // Reserve slots for beams/clouds so total drawn elements stay strictly <= cap (60 / 120)
    const beamCount = isSmall ? 3 : 5;
    const cloudCount = isSmall ? 4 : 7;
    const mainCount = Math.max(20, cap - Math.max(beamCount, cloudCount));

    particles = Array.from({ length: mainCount }, (_, idx) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      size: 2 + Math.random() * 4.5,
      length: 36 + Math.random() * 90,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 0.15 + Math.random() * 0.35,
      speed: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.22 + Math.random() * 0.35,
      slot: idx % 3,
    }));

    beams = Array.from({ length: beamCount }, (_, idx) => ({
      x: (w / beamCount) * idx + Math.random() * 80,
      width: (isSmall ? 90 : 150) + Math.random() * 90,
      angle: 0.18 + Math.random() * 0.22,
      phase: Math.random() * Math.PI * 2,
      speed: 0.25 + Math.random() * 0.25,
    }));

    inkClouds = Array.from({ length: cloudCount }, (_, idx) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: (isSmall ? 70 : 120) + Math.random() * 90,
      vx: (Math.random() - 0.5) * 0.14,
      vy: (Math.random() - 0.5) * 0.1,
      alpha: 0.08 + Math.random() * 0.08,
      slot: idx % 2,
    }));
  }

  function updateElements(dtFactor) {
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const pt of particles) {
      pt.phase += 0.015 * dtFactor;
      if (currentMood === "modern") {
        // Streaming horizontal/slightly angled glowing lines
        pt.x += (1.1 + pt.speed) * dtFactor;
        pt.y += Math.sin(pt.phase) * 0.12 * dtFactor;
        if (pt.x - pt.length > w + 30) {
          pt.x = -pt.length - 20;
          pt.y = Math.random() * h;
        }
      } else if (currentMood === "soft") {
        // Slow floating petals drifting down and swaying
        pt.x += (Math.sin(pt.phase) * 0.35 + 0.18) * dtFactor;
        pt.y += (0.28 + pt.speed * 0.22) * dtFactor;
        if (pt.y > h + 20) {
          pt.y = -20;
          pt.x = Math.random() * w;
        }
        if (pt.x > w + 20) pt.x = -20;
      } else if (currentMood === "elegant") {
        // Lanterns gently rising
        pt.x += Math.sin(pt.phase * 0.8) * 0.22 * dtFactor;
        pt.y -= (0.22 + pt.speed * 0.18) * dtFactor;
        if (pt.y < -25) {
          pt.y = h + 25;
          pt.x = Math.random() * w;
        }
      } else {
        // Cinema slow dust motes
        pt.x += (pt.vx + Math.sin(pt.phase) * 0.12) * dtFactor;
        pt.y -= (0.12 + pt.speed * 0.1) * dtFactor;
        if (pt.y < -15) pt.y = h + 15;
        if (pt.x < -15) pt.x = w + 15;
        if (pt.x > w + 15) pt.x = -15;
      }
    }

    for (const beam of beams) {
      beam.phase += 0.008 * beam.speed * dtFactor;
    }

    for (const cloud of inkClouds) {
      cloud.x += cloud.vx * dtFactor;
      cloud.y += cloud.vy * dtFactor;
      if (cloud.x < -cloud.r) cloud.x = w + cloud.r;
      if (cloud.x > w + cloud.r) cloud.x = -cloud.r;
      if (cloud.y < -cloud.r) cloud.y = h + cloud.r;
      if (cloud.y > h + cloud.r) cloud.y = -cloud.r;
    }
  }

  function drawMoodLayer(mood, opacityMultiplier) {
    if (!ctx || opacityMultiplier <= 0.01) return;
    const h = window.innerHeight;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const visScale = (isDark ? 1 : 0.85) * opacityMultiplier;
    const slots = [currentPalette.c1, currentPalette.c2, currentPalette.c3];

    if (mood === "cinema") {
      // Soft light beams
      for (const beam of beams) {
        const xShift = Math.sin(beam.phase) * 60;
        const x0 = beam.x + xShift;
        const grad = ctx.createLinearGradient(x0, 0, x0 + Math.sin(beam.angle) * h, h);
        const gold = slots[1];
        grad.addColorStop(0, `rgba(${gold[0]}, ${gold[1]}, ${gold[2]}, ${0.12 * visScale})`);
        grad.addColorStop(0.6, `rgba(${gold[0]}, ${gold[1]}, ${gold[2]}, ${0.04 * visScale})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.beginPath();
        ctx.moveTo(x0 - beam.width * 0.35, -20);
        ctx.lineTo(x0 + beam.width * 0.35, -20);
        ctx.lineTo(x0 + Math.sin(beam.angle) * h + beam.width * 1.1, h + 20);
        ctx.lineTo(x0 + Math.sin(beam.angle) * h - beam.width * 0.7, h + 20);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Slow cinema dust motes
      for (const pt of particles) {
        const rgb = slots[pt.slot];
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.65, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${pt.alpha * visScale})`;
        ctx.fill();
      }
      return;
    }

    if (mood === "modern") {
      // Thin glowing lines moving like a stream
      ctx.lineCap = "round";
      for (const pt of particles) {
        const rgb = slots[pt.slot];
        const grad = ctx.createLinearGradient(pt.x - pt.length, pt.y, pt.x, pt.y);
        grad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
        grad.addColorStop(0.7, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${pt.alpha * 0.85 * visScale})`);
        grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${pt.alpha * visScale})`);

        ctx.beginPath();
        ctx.moveTo(pt.x - pt.length, pt.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.lineWidth = Math.max(1, pt.size * 0.38);
        ctx.strokeStyle = grad;
        ctx.stroke();
      }
      return;
    }

    if (mood === "soft") {
      // Slow floating petals
      for (const pt of particles) {
        const rgb = slots[pt.slot];
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.phase * 0.6);
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size * 1.15, pt.size * 0.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${pt.alpha * 0.9 * visScale})`;
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (mood === "elegant") {
      // Soft ink clouds
      for (const cloud of inkClouds) {
        const rgb = slots[cloud.slot];
        const grad = ctx.createRadialGradient(cloud.x, cloud.y, cloud.r * 0.1, cloud.x, cloud.y, cloud.r);
        grad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${cloud.alpha * visScale})`);
        grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
        ctx.beginPath();
        ctx.arc(cloud.x, cloud.y, cloud.r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Small lanterns
      const lanternGold = slots[1];
      for (const pt of particles) {
        const glowR = pt.size * 2.4;
        const glow = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, glowR);
        glow.addColorStop(0, `rgba(${lanternGold[0]}, ${lanternGold[1]}, ${lanternGold[2]}, ${pt.alpha * 1.1 * visScale})`);
        glow.addColorStop(1, `rgba(${lanternGold[0]}, ${lanternGold[1]}, ${lanternGold[2]}, 0)`);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.size * 0.55, pt.size * 0.78, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${lanternGold[0]}, ${lanternGold[1]}, ${lanternGold[2]}, ${Math.min(0.85, pt.alpha * 1.5) * visScale})`;
        ctx.fill();
      }
    }
  }

  function renderFrame(now) {
    if (motionQuery.matches || document.hidden) {
      rafId = null;
      return;
    }

    const dtMs = lastFrameTime ? Math.min(50, now - lastFrameTime) : 16.67;
    lastFrameTime = now;
    const dtFactor = dtMs / 16.67;

    if (transitionStart > 0) {
      const elapsed = now - transitionStart;
      const rawT = Math.min(1, elapsed / TRANSITION_MS);
      const t = easeInOut(rawT);
      currentPalette = {
        c1: lerpRgb(startPalette.c1, targetPalette.c1, t),
        c2: lerpRgb(startPalette.c2, targetPalette.c2, t),
        c3: lerpRgb(startPalette.c3, targetPalette.c3, t),
      };
      moodFade = t;
      applyGradient(currentPalette);
      if (rawT >= 1) {
        transitionStart = 0;
        prevMood = null;
        moodFade = 1;
      }
    }

    if (ctx && canvas) {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      updateElements(dtFactor);
      if (prevMood && prevMood !== currentMood && moodFade < 1) {
        drawMoodLayer(prevMood, 1 - moodFade);
      }
      drawMoodLayer(currentMood, moodFade);
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function syncAnimationState() {
    if (motionQuery.matches) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (ctx && canvas) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
      currentPalette = clonePalette(targetPalette);
      prevMood = null;
      moodFade = 1;
      applyGradient(currentPalette);
      return;
    }

    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
      return;
    }

    if (!rafId) {
      lastFrameTime = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function transitionToPalette(nextPalette, nextMood) {
    targetPalette = clonePalette(nextPalette);

    if (nextMood && nextMood !== currentMood) {
      prevMood = currentMood;
      currentMood = nextMood;
      moodFade = 0;
    }

    if (motionQuery.matches) {
      currentPalette = clonePalette(targetPalette);
      prevMood = null;
      moodFade = 1;
      applyGradient(currentPalette);
      return;
    }

    startPalette = clonePalette(currentPalette);
    transitionStart = performance.now();
    syncAnimationState();
  }

  function extractPosterColors(posterUrl) {
    if (posterColorCache.has(posterUrl)) {
      return Promise.resolve(posterColorCache.get(posterUrl));
    }

    return new Promise((resolve) => {
      if (!sampleCtx || !posterUrl) {
        resolve(null);
        return;
      }
      const img = new Image();
      let triedProxy = false;
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          sampleCtx.clearRect(0, 0, sampleCanvas.width, sampleCanvas.height);
          sampleCtx.drawImage(img, 0, 0, sampleCanvas.width, sampleCanvas.height);
          const pixels = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;

          const buckets = new Map();
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let totalCount = 0;

          for (let i = 0; i < pixels.length; i += 4) {
            const a = pixels[i + 3];
            if (a < 128) continue;
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            sumR += r;
            sumG += g;
            sumB += b;
            totalCount += 1;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const saturation = max === 0 ? 0 : (max - min) / max;
            const brightness = max / 255;

            // Prefer vibrant mid-tone colors over pure black/white
            if (brightness < 0.14 || brightness > 0.94) continue;

            const qr = Math.round(r / 32) * 32;
            const qg = Math.round(g / 32) * 32;
            const qb = Math.round(b / 32) * 32;
            const key = `${qr},${qg},${qb}`;
            const weight = 1 + saturation * 4;
            const entry = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };
            entry.r += r;
            entry.g += g;
            entry.b += b;
            entry.count += 1;
            entry.score += weight;
            buckets.set(key, entry);
          }

          if (totalCount === 0) {
            resolve(null);
            return;
          }

          const ranked = Array.from(buckets.values())
            .sort((a, b) => b.score - a.score)
            .map((e) => [
              Math.round(e.r / e.count),
              Math.round(e.g / e.count),
              Math.round(e.b / e.count),
            ]);

          const avg = [
            Math.round(sumR / totalCount),
            Math.round(sumG / totalCount),
            Math.round(sumB / totalCount),
          ];

          const extracted = {
            c1: ranked[0] || avg,
            c2: ranked[1] || ranked[0] || avg,
            c3: ranked[2] || avg,
          };
          posterColorCache.set(posterUrl, extracted);
          resolve(extracted);
        } catch {
          if (!triedProxy) {
            const match = posterUrl.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w92|w500)(\/[a-zA-Z0-9._-]+)$/);
            if (match) {
              triedProxy = true;
              img.removeAttribute("crossOrigin");
              img.src = `/api/image?size=w92&path=${encodeURIComponent(match[1])}`;
              return;
            }
          }
          resolve(null);
        }
      };
      img.onerror = () => {
        if (!triedProxy) {
          const match = posterUrl.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w92|w500)(\/[a-zA-Z0-9._-]+)$/);
          if (match) {
            triedProxy = true;
            img.removeAttribute("crossOrigin");
            img.src = `/api/image?size=w92&path=${encodeURIComponent(match[1])}`;
            return;
          }
        }
        resolve(null);
      };
      img.src = posterUrl;
    });
  }

  function blendPalettes(tabTheme, posterPalette) {
    return {
      c1: lerpRgb(tabTheme.c1, posterPalette.c1, 0.65),
      c2: lerpRgb(tabTheme.c2, posterPalette.c2, 0.65),
      c3: lerpRgb(tabTheme.c3, posterPalette.c3, 0.55),
    };
  }

  window.BackdropTheme = {
    setCategory(category) {
      activeCategory = TAB_THEMES[category] ? category : "movies";
      activeTitleRequestId += 1;
      const theme = TAB_THEMES[activeCategory];
      transitionToPalette(theme, theme.mood);
    },
    setTitleTheme(item) {
      if (!item) return;
      const cat = TAB_THEMES[item.category] ? item.category : activeCategory;
      const theme = TAB_THEMES[cat];
      const reqId = ++activeTitleRequestId;
      const sampleUrl = item.posterThumbUrl || item.posterUrl;

      if (!sampleUrl) {
        transitionToPalette(theme, theme.mood);
        return;
      }

      extractPosterColors(sampleUrl).then((posterColors) => {
        if (reqId !== activeTitleRequestId) return;
        if (!posterColors) {
          transitionToPalette(theme, theme.mood);
          return;
        }
        transitionToPalette(blendPalettes(theme, posterColors), theme.mood);
      });
    },
    refreshContrast() {
      applyGradient(currentPalette);
    },
  };

  window.addEventListener("resize", resizeCanvas);
  document.addEventListener("visibilitychange", syncAnimationState);

  if (typeof motionQuery.addEventListener === "function") {
    motionQuery.addEventListener("change", syncAnimationState);
  }

  resizeCanvas();
  applyGradient(currentPalette);
  syncAnimationState();
})();
