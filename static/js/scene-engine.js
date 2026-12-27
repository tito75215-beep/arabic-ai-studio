/* ================================================================
   ARABIC AI STUDIO — Animated Canvas + GSAP Scene Engine
   Deterministic frame rendering driven by GSAP timeline easing
   Full Arabic RTL text shaping, karaoke subtitles, transitions
   ================================================================ */

class SceneEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.imageCache = new Map(); // dataUrl -> HTMLImageElement

    // Deterministic particles seeded once
    this.particles = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 73.13) % 100) / 100,
      y: ((i * 41.79) % 100) / 100,
      r: 1.5 + (i % 5) * 1.1,
      speed: 0.015 + (i % 7) * 0.006,
      phase: i * 1.3,
      alpha: 0.14 + (i % 4) * 0.08,
    }));

    // GSAP-driven tween proxy for ultra-smooth entrance curves
    this.anim = {
      kickerY: 0, kickerAlpha: 1,
      titleY: 0, titleAlpha: 1, titleScale: 1, titleX: 0,
      lineWidth: 1,
      subAlpha: 1, subY: 0,
      camZoom: 1,
    };
    this.tl = this._buildMotionTimeline('rise');
  }

  _buildMotionTimeline(motion) {
    if (typeof gsap === 'undefined') return null;
    const a = this.anim;
    const tl = gsap.timeline({ paused: true });

    if (motion === 'pop') {
      tl.fromTo(a, { kickerY: -18, kickerAlpha: 0 }, { kickerY: 0, kickerAlpha: 1, duration: 0.45, ease: 'back.out(1.8)' }, 0)
        .fromTo(a, { titleScale: 0.78, titleAlpha: 0, titleY: 10, titleX: 0 }, { titleScale: 1, titleAlpha: 1, titleY: 0, titleX: 0, duration: 0.65, ease: 'back.out(1.6)' }, 0.12)
        .fromTo(a, { lineWidth: 0 }, { lineWidth: 1, duration: 0.5, ease: 'power3.out' }, 0.35)
        .fromTo(a, { subY: 22, subAlpha: 0 }, { subY: 0, subAlpha: 1, duration: 0.5, ease: 'power2.out' }, 0.4)
        .fromTo(a, { camZoom: 1.0 }, { camZoom: 1.07, duration: 5.0, ease: 'none' }, 0);
    } else if (motion === 'scale') {
      tl.fromTo(a, { kickerY: 14, kickerAlpha: 0 }, { kickerY: 0, kickerAlpha: 1, duration: 0.55, ease: 'power3.out' }, 0)
        .fromTo(a, { titleScale: 1.18, titleAlpha: 0, titleY: 0, titleX: 0 }, { titleScale: 1, titleAlpha: 1, titleY: 0, titleX: 0, duration: 0.85, ease: 'expo.out' }, 0.1)
        .fromTo(a, { lineWidth: 0 }, { lineWidth: 1, duration: 0.6, ease: 'power2.inOut' }, 0.32)
        .fromTo(a, { subY: 16, subAlpha: 0 }, { subY: 0, subAlpha: 1, duration: 0.55, ease: 'power2.out' }, 0.45)
        .fromTo(a, { camZoom: 1.08 }, { camZoom: 1.0, duration: 5.0, ease: 'sine.inOut' }, 0);
    } else if (motion === 'slide') {
      tl.fromTo(a, { kickerY: 0, kickerAlpha: 0 }, { kickerY: 0, kickerAlpha: 1, duration: 0.4, ease: 'power2.out' }, 0)
        .fromTo(a, { titleX: 70, titleAlpha: 0, titleScale: 1, titleY: 0 }, { titleX: 0, titleAlpha: 1, titleScale: 1, titleY: 0, duration: 0.65, ease: 'power3.out' }, 0.08)
        .fromTo(a, { lineWidth: 0 }, { lineWidth: 1, duration: 0.5, ease: 'power3.out' }, 0.28)
        .fromTo(a, { subY: 18, subAlpha: 0 }, { subY: 0, subAlpha: 1, duration: 0.5, ease: 'power2.out' }, 0.38)
        .fromTo(a, { camZoom: 1.0 }, { camZoom: 1.06, duration: 5.0, ease: 'none' }, 0);
    } else {
      // rise (default)
      tl.fromTo(a, { kickerY: 20, kickerAlpha: 0 }, { kickerY: 0, kickerAlpha: 1, duration: 0.5, ease: 'power3.out' }, 0)
        .fromTo(a, { titleY: 36, titleAlpha: 0, titleScale: 1, titleX: 0 }, { titleY: 0, titleAlpha: 1, titleScale: 1, titleX: 0, duration: 0.72, ease: 'power3.out' }, 0.1)
        .fromTo(a, { lineWidth: 0 }, { lineWidth: 1, duration: 0.55, ease: 'power3.out' }, 0.3)
        .fromTo(a, { subY: 20, subAlpha: 0 }, { subY: 0, subAlpha: 1, duration: 0.5, ease: 'power2.out' }, 0.36)
        .fromTo(a, { camZoom: 1.0 }, { camZoom: 1.08, duration: 5.0, ease: 'none' }, 0);
    }
    return tl;
  }

  getPreset(id) {
    return (
      window.STUDIO_DATA.VISUAL_PRESETS.find((p) => p.id === id) ||
      window.STUDIO_DATA.VISUAL_PRESETS[0]
    );
  }

  ensureImage(dataUrl) {
    if (!dataUrl) return null;
    if (this.imageCache.has(dataUrl)) {
      const img = this.imageCache.get(dataUrl);
      return img.complete && img.naturalWidth > 0 ? img : null;
    }
    const img = new Image();
    img.src = dataUrl;
    this.imageCache.set(dataUrl, img);
    return null;
  }

  getTimelineAtTime(project, globalTime) {
    const scenes = project.scenes;
    let total = 0;
    for (const s of scenes) total += Number(s.duration || 4);
    const t = Math.max(0, Math.min(total, globalTime));

    let cursor = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Number(scenes[i].duration || 4);
      if (t <= cursor + dur || i === scenes.length - 1) {
        return {
          index: i,
          scene: scenes[i],
          localTime: Math.max(0, t - cursor),
          duration: dur,
          progress: Math.min(1, Math.max(0, (t - cursor) / dur)),
          totalDuration: total,
          globalProgress: total > 0 ? t / total : 0,
        };
      }
      cursor += dur;
    }
    return null;
  }

  render(project, globalTime, targetCanvas = null) {
    const canvas = targetCanvas || this.canvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const info = this.getTimelineAtTime(project, globalTime);
    if (!info) return;

    const { index, scene, localTime, duration, globalProgress } = info;
    const isVertical = h > w;

    // Transition window (last 0.45s of scene when transitioning into next)
    const transDur = 0.45;
    const prevScene = index > 0 ? project.scenes[index - 1] : null;
    const inTransition = prevScene && localTime < transDur;
    const transT = inTransition ? localTime / transDur : 1;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    if (inTransition) {
      const trType = prevScene.transition || 'fade';
      const easeT = 1 - Math.pow(1 - transT, 3);

      if (trType === 'slide') {
        ctx.save();
        ctx.translate(-w * easeT * 0.28, 0);
        this._drawScene(ctx, w, h, prevScene, Number(prevScene.duration || 4), Number(prevScene.duration || 4), project, isVertical, index - 1);
        ctx.restore();

        ctx.save();
        ctx.translate(w * (1 - easeT), 0);
        this._drawScene(ctx, w, h, scene, localTime, duration, project, isVertical, index);
        ctx.restore();
      } else if (trType === 'zoom') {
        ctx.save();
        const s1 = 1 + easeT * 0.14;
        ctx.translate(w / 2, h / 2);
        ctx.scale(s1, s1);
        ctx.translate(-w / 2, -h / 2);
        this._drawScene(ctx, w, h, prevScene, Number(prevScene.duration || 4), Number(prevScene.duration || 4), project, isVertical, index - 1);
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = easeT;
        const s2 = 0.9 + easeT * 0.1;
        ctx.translate(w / 2, h / 2);
        ctx.scale(s2, s2);
        ctx.translate(-w / 2, -h / 2);
        this._drawScene(ctx, w, h, scene, localTime, duration, project, isVertical, index);
        ctx.restore();
      } else if (trType === 'flash') {
        this._drawScene(ctx, w, h, transT < 0.45 ? prevScene : scene, transT < 0.45 ? Number(prevScene.duration || 4) : localTime, duration, project, isVertical, index);
        const flashAlpha = Math.sin(transT * Math.PI) * 0.85;
        ctx.fillStyle = `rgba(255, 245, 224, ${flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
      } else {
        // smooth crossfade
        this._drawScene(ctx, w, h, prevScene, Number(prevScene.duration || 4), Number(prevScene.duration || 4), project, isVertical, index - 1);
        ctx.save();
        ctx.globalAlpha = easeT;
        this._drawScene(ctx, w, h, scene, localTime, duration, project, isVertical, index);
        ctx.restore();
      }
    } else {
      this._drawScene(ctx, w, h, scene, localTime, duration, project, isVertical, index);
    }

    // Subtle film vignette frame
    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Top studio progress bar (optional)
    if (project.showProgressBar !== false) {
      const preset = this.getPreset(scene.preset);
      const barH = Math.max(4, Math.round(h * 0.005));
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillStyle = preset.accent;
      ctx.fillRect(0, 0, w * globalProgress, barH);
    }

    ctx.restore();
  }

  _drawScene(ctx, w, h, scene, localTime, duration, project, isVertical, sceneIndex) {
    const preset = this.getPreset(scene.preset);
    const scaleUnit = Math.min(w, h) / 720;
    const t = Math.max(0, localTime);

    // Sample GSAP timeline deterministically
    if (this.currentMotion !== (scene.motion || 'rise')) {
      this.currentMotion = scene.motion || 'rise';
      this.tl = this._buildMotionTimeline(this.currentMotion);
    }
    if (this.tl) {
      // Scene 1 starts slightly ahead so MP4 thumbnail (frame 0) is bold & legible!
      const introBoost = sceneIndex === 0 ? 0.82 : 0.0;
      const sampleTime = Math.min(0.95, t + introBoost * Math.max(0, 1 - t * 2));
      this.tl.time(sampleTime);
      this.anim.camZoom = 1 + (Math.min(1, t / Math.max(1, duration)) * 0.06);
      if (scene.motion === 'scale') {
        this.anim.camZoom = 1.07 - (Math.min(1, t / Math.max(1, duration)) * 0.07);
      }
    }

    // 1. Background gradient + optional uploaded image (with Ken Burns zoom)
    ctx.save();
    const bgImg = this.ensureImage(scene.bgImage);
    const bgGrad = ctx.createLinearGradient(0, 0, w * 0.85, h);
    bgGrad.addColorStop(0, preset.bg1);
    bgGrad.addColorStop(1, preset.bg2);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (bgImg) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(this.anim.camZoom, this.anim.camZoom);
      const imgRatio = bgImg.width / bgImg.height;
      const boxRatio = w / h;
      let dw, dh;
      if (imgRatio > boxRatio) {
        dh = h;
        dw = h * imgRatio;
      } else {
        dw = w;
        dh = w / imgRatio;
      }
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // Dark cinematic overlay for crisp Arabic legibility
      const ov = ctx.createLinearGradient(0, 0, 0, h);
      ov.addColorStop(0, 'rgba(6,8,12,0.55)');
      ov.addColorStop(0.5, 'rgba(6,8,12,0.62)');
      ov.addColorStop(1, 'rgba(6,8,12,0.82)');
      ctx.fillStyle = ov;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Animated preset background artwork
    this._drawPresetArtwork(ctx, w, h, preset, t, scaleUnit, isVertical, sceneIndex);

    // 3. Subtle floating bokeh dust particles
    for (const p of this.particles) {
      const px = ((p.x + Math.sin(t * 0.35 + p.phase) * 0.03) * w + w) % w;
      const py = ((p.y - t * p.speed) * h % h + h) % h;
      ctx.beginPath();
      ctx.arc(px, py, p.r * scaleUnit, 0, Math.PI * 2);
      ctx.fillStyle = this._hexAlpha(preset.accent2, p.alpha * (0.65 + 0.35 * Math.sin(t * 2 + p.phase)));
      ctx.fill();
    }

    // 4. Subtle corner viewfinder framing ticks (pro broadcast studio touch)
    const pad = Math.round(38 * scaleUnit);
    const tick = Math.round(22 * scaleUnit);
    ctx.strokeStyle = this._hexAlpha(preset.accent, 0.35);
    ctx.lineWidth = Math.max(1.5, 2 * scaleUnit);
    ctx.beginPath();
    // top-left
    ctx.moveTo(pad, pad + tick); ctx.lineTo(pad, pad); ctx.lineTo(pad + tick, pad);
    // top-right
    ctx.moveTo(w - pad - tick, pad); ctx.lineTo(w - pad, pad); ctx.lineTo(w - pad, pad + tick);
    // bottom-left
    ctx.moveTo(pad, h - pad - tick); ctx.lineTo(pad, h - pad); ctx.lineTo(pad + tick, h - pad);
    // bottom-right
    ctx.moveTo(w - pad - tick, h - pad); ctx.lineTo(w - pad, h - pad); ctx.lineTo(w - pad, h - pad - tick);
    ctx.stroke();

    // 5. Center Hero Typography (Kicker + Bold Arabic Headline + Accent Line)
    const centerY = isVertical ? h * 0.42 : h * 0.43;
    const maxTextW = isVertical ? w * 0.82 : w * 0.72;

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Kicker label
    const kickerText = (scene.kicker || '').trim();
    if (kickerText) {
      ctx.save();
      ctx.globalAlpha = this.anim.kickerAlpha;
      const kickerFontSize = Math.round((isVertical ? 23 : 22) * scaleUnit);
      ctx.font = `700 ${kickerFontSize}px "Cairo", sans-serif`;
      const kw = ctx.measureText(kickerText).width + 36 * scaleUnit;
      const kh = kickerFontSize * 1.95;
      const ky = centerY - (isVertical ? 148 : 112) * scaleUnit + this.anim.kickerY * scaleUnit;

      this._roundRect(ctx, w / 2 - kw / 2, ky - kh / 2, kw, kh, kh / 2);
      ctx.fillStyle = this._hexAlpha(preset.accent, 0.16);
      ctx.fill();
      ctx.strokeStyle = this._hexAlpha(preset.accent, 0.5);
      ctx.lineWidth = Math.max(1, 1.5 * scaleUnit);
      ctx.stroke();

      ctx.fillStyle = preset.accent2;
      ctx.fillText(kickerText, w / 2, ky + 1 * scaleUnit);
      ctx.restore();
    }

    // Main bold Arabic headline
    ctx.save();
    ctx.globalAlpha = this.anim.titleAlpha;
    const titleSize = Math.round((isVertical ? 54 : 52) * scaleUnit);
    ctx.font = `800 ${titleSize}px "Cairo", sans-serif`;
    const titleLines = this._wrapText(ctx, scene.title || 'عنوان المشهد', maxTextW);
    const lineHeight = titleSize * 1.32;
    const blockH = titleLines.length * lineHeight;

    ctx.translate(w / 2 + this.anim.titleX * scaleUnit, centerY + this.anim.titleY * scaleUnit);
    ctx.scale(this.anim.titleScale, this.anim.titleScale);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 22 * scaleUnit;
    ctx.shadowOffsetY = 6 * scaleUnit;
    ctx.fillStyle = '#f8fafc';

    titleLines.forEach((line, i) => {
      const ly = -blockH / 2 + (i + 0.5) * lineHeight;
      ctx.fillText(line, 0, ly);
    });
    ctx.restore();

    // Animated accent underline bar
    ctx.save();
    const barW = Math.round(120 * scaleUnit * this.anim.lineWidth);
    const barH = Math.round(5 * scaleUnit);
    const barY = centerY + blockH / 2 + 28 * scaleUnit;
    this._roundRect(ctx, w / 2 - barW / 2, barY, barW, barH, barH / 2);
    ctx.fillStyle = preset.accent;
    ctx.fill();
    ctx.restore();

    // 6. Subtle animated audio spectrum visualizer bars
    this._drawAudioVisualizer(ctx, w, h, preset, t, scaleUnit, isVertical, barY + 26 * scaleUnit);

    // 7. Arabic Subtitles (timed chunks + karaoke word highlight!)
    if (project.subtitles && project.subtitles.enabled && (scene.text || '').trim()) {
      this._drawSubtitles(ctx, w, h, scene.text, t, duration, preset, project.subtitles, scaleUnit, isVertical);
    }

    // 8. Watermark / Studio label (subtle top corner)
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.font = `700 ${Math.round(14 * scaleUnit)}px "Cairo", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillText('ARABIC AI STUDIO', w - pad - 10 * scaleUnit, pad + 18 * scaleUnit);
    ctx.restore();

    ctx.restore();
  }

  _drawPresetArtwork(ctx, w, h, preset, t, s, isVertical, idx) {
    ctx.save();

    if (preset.style === 'spotlight') {
      const gx = w * (0.5 + Math.sin(t * 0.45 + idx) * 0.14);
      const gy = h * (0.34 + Math.cos(t * 0.35) * 0.06);
      const rad = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.56);
      rad.addColorStop(0, this._hexAlpha(preset.accent, 0.24));
      rad.addColorStop(0.55, this._hexAlpha(preset.accent, 0.05));
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);

      // Slow rotating architectural rings
      ctx.translate(w / 2, h * 0.42);
      ctx.rotate(t * 0.08);
      ctx.strokeStyle = this._hexAlpha(preset.accent, 0.14);
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * 0.36, 0, Math.PI * 1.35);
      ctx.stroke();
      ctx.rotate(-t * 0.14);
      ctx.strokeStyle = this._hexAlpha(preset.accent2, 0.1);
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * 0.44, 0.4, Math.PI * 1.6);
      ctx.stroke();
    } else if (preset.style === 'waves') {
      // Smooth sine wave horizon lines
      for (let l = 0; l < 4; l++) {
        ctx.beginPath();
        const baseY = h * (isVertical ? 0.62 : 0.66) + l * 28 * s;
        for (let x = 0; x <= w; x += 18) {
          const y = baseY + Math.sin(x * 0.008 + t * (1.1 + l * 0.2) + l) * (24 + l * 6) * s;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = this._hexAlpha(l % 2 === 0 ? preset.accent : preset.accent2, 0.18 - l * 0.03);
        ctx.lineWidth = (2.6 - l * 0.4) * s;
        ctx.stroke();
      }
      const g = ctx.createRadialGradient(w * 0.5, h * 0.28, 0, w * 0.5, h * 0.28, w * 0.65);
      g.addColorStop(0, this._hexAlpha(preset.accent, 0.22));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (preset.style === 'horizon') {
      const sunY = h * (isVertical ? 0.52 : 0.58) - Math.sin(Math.min(1, t / 6) * Math.PI * 0.5) * 26 * s;
      const sunR = Math.min(w, h) * 0.26;
      const sg = ctx.createRadialGradient(w / 2, sunY, 0, w / 2, sunY, sunR * 2.1);
      sg.addColorStop(0, this._hexAlpha(preset.accent2, 0.35));
      sg.addColorStop(0.4, this._hexAlpha(preset.accent, 0.16));
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h);

      // Clean geometric layered sun disk
      ctx.beginPath();
      ctx.arc(w / 2, sunY, sunR * 0.68, 0, Math.PI * 2);
      ctx.fillStyle = this._hexAlpha(preset.accent, 0.12);
      ctx.fill();
      ctx.strokeStyle = this._hexAlpha(preset.accent2, 0.28);
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();
    } else if (preset.style === 'broadcast') {
      // Diagonal architectural broadcast bands
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.22);
      for (let i = -2; i <= 2; i++) {
        const x = i * 160 * s + ((t * 24) % (160 * s));
        ctx.fillStyle = this._hexAlpha(i % 2 === 0 ? preset.accent : '#ffffff', 0.035);
        ctx.fillRect(x, -h, 64 * s, h * 2);
      }
      ctx.restore();
      const rad = ctx.createRadialGradient(w * 0.8, h * 0.18, 0, w * 0.8, h * 0.18, w * 0.7);
      rad.addColorStop(0, this._hexAlpha(preset.accent, 0.22));
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    } else if (preset.style === 'aurora') {
      const b1x = w * (0.28 + Math.sin(t * 0.4) * 0.12);
      const b1y = h * (0.3 + Math.cos(t * 0.3) * 0.08);
      const b2x = w * (0.72 + Math.cos(t * 0.36) * 0.12);
      const b2y = h * (0.62 + Math.sin(t * 0.45) * 0.08);
      [
        [b1x, b1y, preset.accent, 0.24],
        [b2x, b2y, preset.accent2, 0.16],
      ].forEach(([bx, by, col, al]) => {
        const r = Math.min(w, h) * 0.58;
        const grad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
        grad.addColorStop(0, this._hexAlpha(col, al));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      });
    } else {
      // Minimal luxe rotating diamond hairlines
      ctx.save();
      ctx.translate(w / 2, h * 0.42);
      ctx.rotate(Math.PI / 4 + t * 0.05);
      const size = Math.min(w, h) * 0.46;
      ctx.strokeStyle = this._hexAlpha(preset.accent, 0.16);
      ctx.lineWidth = 1.6 * s;
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.rotate(-0.14);
      ctx.strokeStyle = this._hexAlpha(preset.accent2, 0.09);
      ctx.strokeRect(-size * 0.62, -size * 0.62, size * 1.24, size * 1.24);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawAudioVisualizer(ctx, w, h, preset, t, s, isVertical, yPos) {
    const bars = 18;
    const gap = 7 * s;
    const bw = 4 * s;
    const totalW = bars * bw + (bars - 1) * gap;
    const startX = w / 2 - totalW / 2;

    ctx.save();
    for (let i = 0; i < bars; i++) {
      const dist = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
      const amp = (1 - dist * 0.6) * (0.35 + 0.65 * Math.abs(Math.sin(t * 4.4 + i * 0.65)));
      const bh = Math.max(5 * s, amp * (isVertical ? 28 : 22) * s);
      ctx.fillStyle = this._hexAlpha(preset.accent2, 0.55);
      this._roundRect(ctx, startX + i * (bw + gap), yPos - bh / 2, bw, bh, bw / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSubtitles(ctx, w, h, text, localTime, duration, preset, subCfg, s, isVertical) {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;

    // Split words into balanced subtitle phrases (5-7 words per chunk for crisp readability)
    const chunkSize = isVertical ? 6 : 9;
    const chunks = [];
    for (let i = 0; i < words.length; i += chunkSize) {
      chunks.push(words.slice(i, i + chunkSize));
    }

    const activeStart = 0.15;
    const activeDur = Math.max(0.5, duration - 0.35);
    const norm = Math.max(0, Math.min(0.999, (localTime - activeStart) / activeDur));
    const wordIdxGlobal = Math.floor(norm * words.length);
    const chunkIdx = Math.min(chunks.length - 1, Math.floor(wordIdxGlobal / chunkSize));
    const chunkWords = chunks[chunkIdx];
    const activeWordInChunk = wordIdxGlobal - chunkIdx * chunkSize;

    const fontSize = Math.round((isVertical ? 30 : 28) * s * (subCfg.size || 1));
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `700 ${fontSize}px "Cairo", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = this.anim.subAlpha;

    const maxSubW = isVertical ? w * 0.84 : w * 0.78;
    const lines = this._wrapWordList(ctx, chunkWords, maxSubW);
    const lineH = fontSize * 1.5;
    const boxH = lines.length * lineH + 26 * s;

    let maxLineW = 0;
    for (const line of lines) {
      const lw = ctx.measureText(line.map((it) => it.word).join(' ')).width;
      if (lw > maxLineW) maxLineW = lw;
    }
    const boxW = Math.min(w * 0.92, maxLineW + 46 * s);

    let subY;
    if (subCfg.position === 'top') subY = isVertical ? h * 0.17 : h * 0.16;
    else if (subCfg.position === 'center') subY = isVertical ? h * 0.62 : h * 0.66;
    else subY = isVertical ? h * 0.77 : h * 0.82;
    subY += this.anim.subY * s;

    const style = subCfg.style || 'karaoke';
    if (style === 'glass' || style === 'karaoke') {
      this._roundRect(ctx, w / 2 - boxW / 2, subY - boxH / 2, boxW, boxH, 16 * s);
      ctx.fillStyle = 'rgba(10, 12, 18, 0.76)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.stroke();
    } else if (style === 'box') {
      this._roundRect(ctx, w / 2 - boxW / 2, subY - boxH / 2, boxW, boxH, 10 * s);
      ctx.fillStyle = preset.accent;
      ctx.fill();
    }

    // Draw RTL lines word-by-word for active highlight
    lines.forEach((line, li) => {
      const ly = subY - ((lines.length - 1) * lineH) / 2 + li * lineH;
      const spaceW = ctx.measureText(' ').width;
      const widths = line.map((it) => ctx.measureText(it.word).width);
      const totalLineW = widths.reduce((a, b) => a + b, 0) + spaceW * (line.length - 1);

      // Start from right edge for RTL order
      let cursorX = w / 2 + totalLineW / 2;

      line.forEach((item, wi) => {
        const ww = widths[wi];
        const centerX = cursorX - ww / 2;
        const isCurrent = style === 'karaoke' && item.chunkIdx === activeWordInChunk;

        ctx.textAlign = 'center';
        if (isCurrent) {
          this._roundRect(
            ctx,
            centerX - ww / 2 - 7 * s,
            ly - fontSize * 0.68,
            ww + 14 * s,
            fontSize * 1.32,
            8 * s
          );
          ctx.fillStyle = preset.accent;
          ctx.fill();
          ctx.fillStyle = '#140e04';
          ctx.shadowBlur = 0;
        } else if (style === 'box') {
          ctx.fillStyle = '#140e04';
          ctx.shadowBlur = 0;
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = style === 'shadow' ? 16 * s : 4 * s;
          ctx.shadowOffsetY = style === 'shadow' ? 3 * s : 0;
          ctx.fillStyle = '#f8fafc';
        }
        ctx.fillText(item.word, centerX, ly);
        cursorX -= ww + spaceW;
      });
    });

    ctx.restore();
  }

  _wrapText(ctx, text, maxW) {
    const words = (text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = current + ' ' + words[i];
      if (ctx.measureText(test).width <= maxW) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
    return lines.slice(0, 4);
  }

  _wrapWordList(ctx, words, maxW) {
    const lines = [];
    let current = [];
    words.forEach((word, idx) => {
      const test = [...current.map((c) => c.word), word].join(' ');
      if (current.length > 0 && ctx.measureText(test).width > maxW) {
        lines.push(current);
        current = [{ word, chunkIdx: idx }];
      } else {
        current.push({ word, chunkIdx: idx });
      }
    });
    if (current.length) lines.push(current);
    return lines;
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  _hexAlpha(hex, alpha) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}

window.SceneEngine = SceneEngine;
