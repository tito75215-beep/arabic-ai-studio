/* ================================================================
   ARABIC AI STUDIO — Main Application Controller
   Connects Preview, Storyboard, Script Gen, Free TTS, Mic Record,
   Music/SFX, Subtitles, SRT Export, and Verified H.264/AAC MP4 Export
   ================================================================ */

(function () {
  const STORAGE_KEY = 'arabic_ai_studio_project_v1';

  const state = {
    project: loadProject(),
    selectedSceneIdx: 0,
    activeTab: 'preview',
    isPlaying: false,
    playhead: 0, // global seconds
    rafId: null,
    lastFrameTs: 0,
    lastTriggeredSceneIdx: -1,
    backendHealth: { ok: false, mp4_export: false, neural_tts: false },
    neuralVoices: window.STUDIO_DATA.FALLBACK_VOICES,
    browserVoices: [],
    generatedScript: null,
    scriptVariant: 0,
    safeZoneVisible: false,
    isExporting: false,
  };

  const audio = new window.StudioAudioEngine();
  let engine = null;
  let toastTimer = null;

  // ==================== HELPERS ====================
  const $ = (id) => document.getElementById(id);

  function loadProject() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
          // Audio blob/server URLs are preserved if server-backed; drop stale blob URLs
          parsed.scenes.forEach((s) => {
            if (s.audioUrl && s.audioUrl.startsWith('blob:')) {
              s.audioUrl = null;
              s.audioSource = null;
            }
          });
          return parsed;
        }
      }
    } catch (_) {}
    return window.STUDIO_DATA.createSampleProject();
  }

  let saveTimer = null;
  function saveProject() {
    clearTimeout(saveTimer);
    const ind = $('saveIndicator');
    if (ind) ind.textContent = 'جارٍ الحفظ...';
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state.project));
        if (ind) ind.textContent = 'محفوظ تلقائياً';
      } catch (_) {
        if (ind) ind.textContent = 'مساحة المتصفح ممتلئة';
      }
    }, 300);
  }

  function totalDuration() {
    return state.project.scenes.reduce((a, s) => a + Number(s.duration || 4), 0);
  }

  function sceneStartTime(index) {
    let t = 0;
    for (let i = 0; i < index; i++) t += Number(state.project.scenes[i].duration || 4);
    return t;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function showToast(msg, duration = 2600) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(toastTimer);
    if (typeof gsap !== 'undefined') {
      gsap.killTweensOf(el);
      gsap.fromTo(el, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: 'power3.out' });
      toastTimer = setTimeout(() => {
        gsap.to(el, { y: 10, opacity: 0, duration: 0.22, ease: 'power2.in' });
      }, duration);
    } else {
      el.style.opacity = '1';
      el.style.transform = 'translateX(-50%) translateY(0)';
      toastTimer = setTimeout(() => { el.style.opacity = '0'; }, duration);
    }
  }

  function getSelectedScene() {
    if (state.selectedSceneIdx >= state.project.scenes.length) {
      state.selectedSceneIdx = Math.max(0, state.project.scenes.length - 1);
    }
    return state.project.scenes[state.selectedSceneIdx];
  }

  function getExportDims() {
    const q = Number($('exportQuality').value || 720);
    const isVert = state.project.aspectRatio === '9:16';
    if (q === 1080) return isVert ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 };
    return isVert ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  }

  // ==================== BACKEND & VOICE INIT ====================
  async function checkBackend() {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error('offline');
      const data = await res.json();
      state.backendHealth = data;

      const dot = $('backendDot');
      const text = $('backendStatusText');
      if (data.mp4_export && data.neural_tts) {
        dot.className = 'status-dot';
        text.textContent = `الخادم متصل: تصدير MP4 حقيقي (${data.video_codec}/${data.audio_codec}) + أصوات عربية عصبية مجانية.`;
      } else if (data.mp4_export) {
        dot.className = 'status-dot warn';
        text.textContent = `تصدير MP4 متاح (${data.video_codec}) • استخدم صوت المتصفح أو سجل صوتك.`;
      } else {
        dot.className = 'status-dot off';
        text.textContent = 'يعمل بوضع المتصفح فقط — التصدير سيتم عبر MediaRecorder.';
      }

      if (data.neural_tts) {
        const vr = await fetch('/api/voices');
        if (vr.ok) {
          const vd = await vr.json();
          if (Array.isArray(vd.voices) && vd.voices.length) {
            state.neuralVoices = vd.voices;
          }
        }
      }
      populateNeuralVoices();
      updateExportSpecs();
    } catch (_) {
      state.backendHealth = { ok: false, mp4_export: false, neural_tts: false };
      $('backendDot').className = 'status-dot warn';
      $('backendStatusText').textContent = 'وضع المتصفح المستقل: يمكنك استخدام صوت المتصفح المجاني والتسجيل الصوتي.';
      state.project.ttsEngine = 'browser';
      $('ttsEngineSelect').value = 'browser';
      syncTtsEngineVisibility();
      populateNeuralVoices();
      updateExportSpecs();
    }
  }

  function populateNeuralVoices() {
    const sel = $('neuralVoiceSelect');
    sel.innerHTML = '';
    state.neuralVoices.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.name;
      sel.appendChild(opt);
    });
    sel.value = state.project.neuralVoice || state.neuralVoices[0]?.id || 'ar-SA-HamedNeural';
  }

  function populateBrowserVoices() {
    const sel = $('browserVoiceSelect');
    if (!('speechSynthesis' in window)) {
      sel.innerHTML = '<option value="">متصفحك لا يدعم Web Speech API</option>';
      return;
    }
    const all = window.speechSynthesis.getVoices() || [];
    const ar = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith('ar'));
    state.browserVoices = ar.length ? ar : all;
    sel.innerHTML = '';
    if (!state.browserVoices.length) {
      sel.innerHTML = '<option value="">لم يتم العثور على أصوات — فعّل أصوات العربية في إعدادات Android</option>';
      return;
    }
    state.browserVoices.forEach((v, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${v.name} (${v.lang})`;
      sel.appendChild(opt);
    });
  }

  // ==================== NAVIGATION & TABS ====================
  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.panel').forEach((panel) => {
      const isActive = panel.id === `panel-${tab}`;
      panel.classList.toggle('active', isActive);
      if (isActive && typeof gsap !== 'undefined') {
        gsap.fromTo(panel, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform' });
      }
    });
    if (tab === 'scenes') renderStoryboard();
    if (tab === 'audio') syncAudioPanel();
    if (tab === 'export') updateExportSpecs();
  }

  // ==================== ASPECT RATIO ====================
  function setAspectRatio(ratio) {
    state.project.aspectRatio = ratio === '16:9' ? '16:9' : '9:16';
    const isVert = state.project.aspectRatio === '9:16';
    const frame = $('canvasFrame');
    const canvas = $('previewCanvas');

    frame.classList.toggle('ratio-9-16', isVert);
    frame.classList.toggle('ratio-16-9', !isVert);
    canvas.width = isVert ? 720 : 1280;
    canvas.height = isVert ? 1280 : 720;

    $('ratioBtn916').classList.toggle('active', isVert);
    $('ratioBtn169').classList.toggle('active', !isVert);
    $('stageRatioBadge').textContent = `${state.project.aspectRatio} • HD`;
    $('statRatio').textContent = state.project.aspectRatio;

    updateExportSpecs();
    renderFrame();
    saveProject();
  }

  function updateExportSpecs() {
    const { w, h } = getExportDims();
    $('specResolution').textContent = `${w} × ${h}`;
    if (state.backendHealth.mp4_export) {
      $('specCodec').textContent = `MP4 (${state.backendHealth.video_codec} / AAC)`;
    } else {
      const canMp4 = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported && (
        MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2') ||
        MediaRecorder.isTypeSupported('video/mp4')
      );
      $('specCodec').textContent = canMp4 ? 'MP4 (متصفح)' : 'WebM (بديل المتصفح)';
    }
  }

  // ==================== CANVAS RENDER & PLAYBACK ====================
  function renderFrame() {
    if (!engine) return;
    engine.render(state.project, state.playhead);
    const info = engine.getTimelineAtTime(state.project, state.playhead);
    const total = totalDuration();

    $('currentTimeText').textContent = formatTime(state.playhead);
    $('totalTimeText').textContent = formatTime(total);
    $('timelineScrubber').value = total > 0 ? Math.round((state.playhead / total) * 1000) : 0;

    if (info) {
      $('stageSceneBadge').textContent = `${info.index + 1} / ${state.project.scenes.length}`;
      document.querySelectorAll('.timeline-seg').forEach((el, idx) => {
        el.classList.toggle('active', idx === info.index);
      });
      document.querySelectorAll('.mini-scene').forEach((el, idx) => {
        el.classList.toggle('active', idx === info.index);
      });
    }
  }

  function startPlayback() {
    if (state.isPlaying) return;
    const total = totalDuration();
    if (state.playhead >= total - 0.05) state.playhead = 0;

    audio.ensureContext();
    state.isPlaying = true;
    state.lastFrameTs = performance.now();
    state.lastTriggeredSceneIdx = -1;

    $('playIcon').classList.add('hidden');
    $('pauseIcon').classList.remove('hidden');

    // Start background music from beginning of remaining time
    const remaining = Math.max(0.5, total - state.playhead);
    if (state.project.musicTrack && state.project.musicTrack !== 'none') {
      audio.previewMusic(state.project.musicTrack, state.project.musicVolume, remaining);
    }

    const tick = (ts) => {
      if (!state.isPlaying) return;
      const dt = Math.min(0.1, (ts - state.lastFrameTs) / 1000);
      state.lastFrameTs = ts;
      state.playhead += dt;

      const tTotal = totalDuration();
      const info = engine.getTimelineAtTime(state.project, state.playhead);

      // Trigger SFX + Voice when entering a scene
      if (info && info.index !== state.lastTriggeredSceneIdx) {
        state.lastTriggeredSceneIdx = info.index;
        const sc = info.scene;
        if (sc.sfx && sc.sfx !== 'none' && info.localTime < 0.35) {
          audio.playSFX(sc.sfx, state.project.sfxVolume);
        }
        if (audio.sceneAudioBuffers.has(sc.id)) {
          audio.playVoiceClip(sc.id, state.project.voiceVolume, info.localTime);
        } else if (!audio.muted && state.project.ttsEngine === 'browser' && 'speechSynthesis' in window && info.localTime < 0.35) {
          speakWithBrowserTTS(sc.text);
        }
      }

      if (state.playhead >= tTotal) {
        state.playhead = tTotal;
        renderFrame();
        stopPlayback();
        return;
      }

      renderFrame();
      state.rafId = requestAnimationFrame(tick);
    };

    state.rafId = requestAnimationFrame(tick);
  }

  function stopPlayback() {
    state.isPlaying = false;
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    audio.stopAll();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    $('playIcon').classList.remove('hidden');
    $('pauseIcon').classList.add('hidden');
  }

  function jumpToScene(index, autoPlay = false) {
    const clamped = Math.max(0, Math.min(state.project.scenes.length - 1, index));
    state.selectedSceneIdx = clamped;
    // Land at 1.1s into scene when paused so text entrance is already fully legible
    const dur = Number(state.project.scenes[clamped].duration || 4);
    state.playhead = sceneStartTime(clamped) + (autoPlay ? 0 : Math.min(1.1, dur * 0.45));
    renderFrame();
    if (state.activeTab === 'scenes') renderStoryboard();
    if (state.activeTab === 'audio') syncAudioPanel();
    if (autoPlay) {
      stopPlayback();
      state.playhead = sceneStartTime(clamped);
      startPlayback();
    }
  }

  // ==================== TIMELINE & OVERVIEW UI ====================
  function renderTimelineSegments() {
    const segWrap = $('timelineSegments');
    segWrap.innerHTML = '';
    const total = totalDuration();
    state.project.scenes.forEach((sc, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'timeline-seg';
      btn.style.flexGrow = String(Number(sc.duration || 4));
      btn.textContent = `${idx + 1}`;
      btn.title = `${sc.title} (${sc.duration}ث)`;
      btn.addEventListener('click', () => jumpToScene(idx));
      segWrap.appendChild(btn);
    });

    $('statScenes').textContent = String(state.project.scenes.length);
    $('statDuration').textContent = `${Math.round(total)} ث`;
    $('statRatio').textContent = state.project.aspectRatio;
    $('totalTimeText').textContent = formatTime(total);

    // Quick horizontal scene strip
    const strip = $('quickSceneStrip');
    strip.innerHTML = '';
    state.project.scenes.forEach((sc, idx) => {
      const preset = engine.getPreset(sc.preset);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mini-scene${idx === state.selectedSceneIdx ? ' active' : ''}`;
      card.innerHTML = `
        <div class="mini-scene-top">
          <span class="mini-scene-num">مشهد ${idx + 1}</span>
          <span>${Number(sc.duration).toFixed(1)}ث</span>
        </div>
        <div class="mini-scene-title">${escapeHtml(sc.title)}</div>
        <div class="mini-scene-swatch" style="background:${preset.swatch}"></div>
      `;
      card.addEventListener('click', () => {
        jumpToScene(idx);
      });
      strip.appendChild(card);
    });
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[m]));
  }

  // ==================== STORYBOARD & SCENE EDITOR ====================
  function renderPresetGrid() {
    const grid = $('presetGrid');
    grid.innerHTML = '';
    const scene = getSelectedScene();
    window.STUDIO_DATA.VISUAL_PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-btn${scene.preset === p.id ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="preset-dot" style="background:${p.swatch}"></span>
        <span class="preset-info">
          <span class="preset-name">${p.name}</span>
          <span class="preset-sub">${p.sub}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        scene.preset = p.id;
        renderPresetGrid();
        renderTimelineSegments();
        renderFrame();
        saveProject();
      });
      grid.appendChild(btn);
    });
  }

  function renderStoryboard() {
    const list = $('sceneList');
    list.innerHTML = '';

    state.project.scenes.forEach((sc, idx) => {
      const el = document.createElement('div');
      el.className = `scene-item${idx === state.selectedSceneIdx ? ' selected' : ''}`;
      const hasAudio = Boolean(sc.audioUrl || audio.sceneAudioBuffers.has(sc.id));
      el.innerHTML = `
        <div class="scene-item-head">
          <div class="scene-item-meta">
            <span class="scene-badge">${idx + 1}</span>
            <div style="min-width:0;">
              <div class="scene-item-title">${escapeHtml(sc.title || 'بدون عنوان')}</div>
              <div class="scene-item-sub">${Number(sc.duration).toFixed(1)} ثانية • ${escapeHtml(engine.getPreset(sc.preset).name)}</div>
            </div>
          </div>
          ${hasAudio ? '<span class="audio-tag">صوت جاهز</span>' : ''}
        </div>
        <p class="scene-item-text">${escapeHtml(sc.text)}</p>
        <div class="scene-item-actions">
          <div class="scene-mini-btns">
            <button class="mini-btn" data-act="up" ${idx === 0 ? 'disabled' : ''}>▲</button>
            <button class="mini-btn" data-act="down" ${idx === state.project.scenes.length - 1 ? 'disabled' : ''}>▼</button>
            <button class="mini-btn" data-act="dup">نسخ</button>
            <button class="mini-btn danger" data-act="del" ${state.project.scenes.length <= 1 ? 'disabled' : ''}>حذف</button>
          </div>
          <button class="mini-btn" data-act="select" style="color:var(--amber);">تعديل</button>
        </div>
      `;

      el.querySelectorAll('.mini-btn').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const act = b.dataset.act;
          if (act === 'select') {
            jumpToScene(idx);
            $('sceneEditorCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } else if (act === 'up' && idx > 0) {
            const tmp = state.project.scenes[idx - 1];
            state.project.scenes[idx - 1] = state.project.scenes[idx];
            state.project.scenes[idx] = tmp;
            state.selectedSceneIdx = idx - 1;
            refreshAll();
          } else if (act === 'down' && idx < state.project.scenes.length - 1) {
            const tmp = state.project.scenes[idx + 1];
            state.project.scenes[idx + 1] = state.project.scenes[idx];
            state.project.scenes[idx] = tmp;
            state.selectedSceneIdx = idx + 1;
            refreshAll();
          } else if (act === 'dup') {
            const copy = JSON.parse(JSON.stringify(sc));
            copy.id = `scene-${Date.now()}`;
            copy.audioUrl = null;
            copy.audioSource = null;
            state.project.scenes.splice(idx + 1, 0, copy);
            state.selectedSceneIdx = idx + 1;
            refreshAll();
            showToast('تم نسخ المشهد');
          } else if (act === 'del' && state.project.scenes.length > 1) {
            audio.sceneAudioBuffers.delete(sc.id);
            state.project.scenes.splice(idx, 1);
            state.selectedSceneIdx = Math.max(0, state.selectedSceneIdx - 1);
            refreshAll();
            showToast('تم حذف المشهد');
          }
        });
      });

      el.addEventListener('click', () => jumpToScene(idx));
      list.appendChild(el);
    });

    // Populate editor fields
    const sc = getSelectedScene();
    $('editorTitle').textContent = `تعديل المشهد ${state.selectedSceneIdx + 1}`;
    $('editSceneTitle').value = sc.title || '';
    $('editSceneKicker').value = sc.kicker || '';
    $('editSceneText').value = sc.text || '';
    $('editSceneDuration').value = String(sc.duration || 5);
    $('editDurationVal').textContent = `${Number(sc.duration || 5).toFixed(1)}s`;
    $('editSceneMotion').value = sc.motion || 'rise';
    $('editSceneTransition').value = sc.transition || 'fade';
    $('editSceneSfx').value = sc.sfx || 'none';
    $('btnClearBgImage').classList.toggle('hidden', !sc.bgImage);
    renderPresetGrid();
  }

  function addScene() {
    const presets = window.STUDIO_DATA.VISUAL_PRESETS;
    const p = presets[state.project.scenes.length % presets.length];
    state.project.scenes.push({
      id: `scene-${Date.now()}`,
      kicker: `مشهد ${state.project.scenes.length + 1}`,
      title: 'عنوان المشهد الجديد',
      text: 'اكتب هنا النص الذي سيُقرأ ويظهر كترجمة عربية متحركة على الفيديو.',
      duration: 5.0,
      preset: p.id,
      motion: 'rise',
      transition: 'fade',
      sfx: 'whoosh',
      bgImage: null,
      audioUrl: null,
      audioSource: null,
    });
    state.selectedSceneIdx = state.project.scenes.length - 1;
    refreshAll();
    jumpToScene(state.selectedSceneIdx);
    showToast('تمت إضافة مشهد جديد');
  }

  // ==================== TTS & AUDIO ====================
  function syncTtsEngineVisibility() {
    const eng = $('ttsEngineSelect').value;
    state.project.ttsEngine = eng;
    $('neuralVoiceGroup').classList.toggle('hidden', eng !== 'neural');
    $('browserVoiceGroup').classList.toggle('hidden', eng !== 'browser');
    if (eng === 'browser') populateBrowserVoices();
    saveProject();
  }

  function syncAudioPanel() {
    const sc = getSelectedScene();
    $('ttsTargetLabel').textContent = `المشهد ${state.selectedSceneIdx + 1}`;
    $('ttsEngineSelect').value = state.project.ttsEngine || 'neural';
    syncTtsEngineVisibility();
    $('ttsRate').value = String(state.project.ttsRate || 1.0);
    $('ttsRateVal').textContent = `${Number(state.project.ttsRate || 1).toFixed(2)}x`;
    $('ttsPitch').value = String(state.project.ttsPitch || 1.0);
    $('ttsPitchVal').textContent = `${Number(state.project.ttsPitch || 1).toFixed(2)}`;

    $('musicTrackSelect').value = state.project.musicTrack || 'ambient';
    $('customMusicRow').classList.toggle('hidden', state.project.musicTrack !== 'custom');
    $('voiceVolume').value = String(Math.round((state.project.voiceVolume ?? 1) * 100));
    $('voiceVolVal').textContent = `${Math.round((state.project.voiceVolume ?? 1) * 100)}%`;
    $('musicVolume').value = String(Math.round((state.project.musicVolume ?? 0.24) * 100));
    $('musicVolVal').textContent = `${Math.round((state.project.musicVolume ?? 0.24) * 100)}%`;
    $('sfxVolume').value = String(Math.round((state.project.sfxVolume ?? 0.55) * 100));
    $('sfxVolVal').textContent = `${Math.round((state.project.sfxVolume ?? 0.55) * 100)}%`;

    const hasAudio = Boolean(sc.audioUrl);
    $('sceneVoiceStatus').classList.toggle('hidden', !hasAudio);
    $('sceneAudioPlayer').classList.toggle('hidden', !hasAudio);
    $('btnRemoveSceneAudio').classList.toggle('hidden', !hasAudio);
    if (hasAudio) {
      $('sceneAudioPlayer').src = sc.audioUrl;
      $('sceneVoiceStatusText').textContent = sc.audioSource === 'mic'
        ? 'تم تسجيل صوتك لهذا المشهد وسيُدمج في MP4.'
        : sc.audioSource === 'upload'
          ? 'تم رفع ملف صوتي لهذا المشهد وسيُدمج في MP4.'
          : 'تم توليد صوت عربي عصبي لهذا المشهد وسيُدمج في MP4.';
    }
  }

  function speakWithBrowserTTS(text) {
    if (!('speechSynthesis' in window) || !text) {
      showToast('متصفحك لا يدعم القراءة الصوتية المحلية');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ar-SA';
    utter.rate = Number(state.project.ttsRate || 1.0);
    utter.pitch = Number(state.project.ttsPitch || 1.0);
    const idx = Number($('browserVoiceSelect').value || 0);
    if (state.browserVoices[idx]) utter.voice = state.browserVoices[idx];
    window.speechSynthesis.speak(utter);
  }

  async function generateNeuralTTSForScene(scene, silent = false) {
    const text = (scene.text || scene.title || '').trim();
    if (!text) return false;

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voice: $('neuralVoiceSelect').value || 'ar-SA-HamedNeural',
        rate: Number(state.project.ttsRate || 1.0),
        pitch: Number(state.project.ttsPitch || 1.0),
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'تعذّر توليد الصوت العصبي');
    }
    const data = await res.json();
    scene.audioUrl = data.url;
    scene.audioSource = 'neural';
    await audio.loadSceneAudio(scene.id, data.url);

    // Auto-extend scene duration slightly if narration is longer than scene!
    if (data.duration && data.duration + 0.5 > Number(scene.duration)) {
      scene.duration = Math.min(15, Math.ceil((data.duration + 0.6) * 2) / 2);
    }

    if (!silent) {
      showToast(`تم توليد الصوت (${data.duration.toFixed(1)} ثانية)`);
      syncAudioPanel();
      renderTimelineSegments();
      saveProject();
    }
    return true;
  }

  // ==================== REAL MP4 EXPORT ====================
  async function exportMP4() {
    if (state.isExporting) return;
    stopPlayback();
    state.isExporting = true;

    const btn = $('btnExportMP4');
    const progWrap = $('exportProgressWrap');
    const progFill = $('exportProgressFill');
    const progStage = $('exportProgressStage');
    const progPct = $('exportProgressPct');
    const resultCard = $('exportResult');

    btn.disabled = true;
    progWrap.classList.add('visible');
    resultCard.classList.remove('visible');

    const setProgress = (pct, stage) => {
      progFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      progPct.textContent = `${Math.round(pct)}%`;
      progStage.textContent = stage;
    };

    try {
      const { w, h } = getExportDims();
      const fps = Number($('exportFps').value || 30);
      const totalDur = totalDuration();
      const totalFrames = Math.max(1, Math.round(totalDur * fps));

      // Make sure any saved server audio URLs are decoded into AudioBuffers
      for (const sc of state.project.scenes) {
        if (sc.audioUrl && !audio.sceneAudioBuffers.has(sc.id)) {
          try {
            await audio.loadSceneAudio(sc.id, sc.audioUrl);
          } catch (_) {}
        }
      }

      if (state.backendHealth.mp4_export) {
        // ---- REAL SERVER H.264/AAC MP4 EXPORT ----
        setProgress(2, 'تهيئة مهمة التصدير السحابي...');
        const startRes = await fetch('/api/export/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            width: w,
            height: h,
            fps,
            total_frames: totalFrames,
            title: state.project.title || 'arabic_ai_studio',
          }),
        });
        if (!startRes.ok) throw new Error('تعذّر بدء التصدير على الخادم');
        const { job_id } = await startRes.json();

        // Mix audio offline (music + SFX + all voice clips!)
        setProgress(6, 'دمج الموسيقى والمؤثرات والتعليق الصوتي...');
        const wavBlob = await audio.renderProjectMixToWavBlob(state.project);
        if (wavBlob) {
          const afd = new FormData();
          afd.append('audio', wavBlob, 'mix.wav');
          await fetch(`/api/export/${job_id}/audio`, { method: 'POST', body: afd });
        }

        // Render frames deterministically on an offscreen canvas at full target resolution
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const batchSize = 10;

        for (let start = 0; start < totalFrames; start += batchSize) {
          const fd = new FormData();
          const indices = [];
          const end = Math.min(totalFrames, start + batchSize);

          for (let i = start; i < end; i++) {
            const t = i / fps;
            engine.render(state.project, t, off);
            const blob = await new Promise((resolve) => off.toBlob(resolve, 'image/jpeg', 0.88));
            fd.append('frames', blob, `${String(i).padStart(6, '0')}.jpg`);
            indices.push(i);
          }
          fd.append('indices', JSON.stringify(indices));

          const upRes = await fetch(`/api/export/${job_id}/frames`, { method: 'POST', body: fd });
          if (!upRes.ok) throw new Error('فشل رفع إطارات الفيديو');

          const pct = 10 + (end / totalFrames) * 76;
          setProgress(pct, `رسم ورفع الإطارات (${end} / ${totalFrames})...`);
        }

        setProgress(90, 'ترميز ملف MP4 (H.264 / AAC)...');
        const finRes = await fetch(`/api/export/${job_id}/finalize`, { method: 'POST' });
        if (!finRes.ok) {
          const err = await finRes.json().catch(() => ({}));
          throw new Error(err.detail || 'فشل تجميع ملف MP4');
        }
        const data = await finRes.json();

        setProgress(100, 'اكتمل التصدير وتم التحقق من ملف MP4!');
        const v = data.verified || {};
        const sizeMb = v.size_bytes ? (v.size_bytes / (1024 * 1024)).toFixed(2) : '—';

        $('exportedVideoPlayer').src = `${data.preview_url}?t=${Date.now()}`;
        $('downloadMp4Link').href = `${data.download_url}?download=1`;
        $('downloadMp4Link').download = data.filename;
        $('downloadMp4Link').textContent = `تحميل الفيديو MP4 (${sizeMb} MB)`;
        $('exportVerifyFacts').innerHTML = `
          <span class="verify-fact">${v.width || w}×${v.height || h}</span>
          <span class="verify-fact">${v.video_codec || 'h264'}</span>
          <span class="verify-fact">${v.audio_codec || 'no-audio'}</span>
          <span class="verify-fact">${v.duration || totalDur.toFixed(1)}s</span>
          <span class="verify-fact">${sizeMb} MB</span>
        `;
        resultCard.classList.add('visible');
        showToast('تم تصدير MP4 الحقيقي بنجاح!');
      } else {
        // ---- CLIENT-SIDE FALLBACK (MediaRecorder) ----
        setProgress(5, 'وضع المتصفح: جارٍ تسجيل الفيديو مباشرة...');
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const stream = off.captureStream(fps);
        const preferredTypes = [
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm',
        ];
        const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : undefined);
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
        const donePromise = new Promise((res) => { recorder.onstop = res; });
        recorder.start();

        const startTs = performance.now();
        await new Promise((resolve) => {
          const step = (now) => {
            const elapsed = (now - startTs) / 1000;
            if (elapsed >= totalDur) {
              engine.render(state.project, totalDur, off);
              resolve();
              return;
            }
            engine.render(state.project, elapsed, off);
            setProgress(5 + (elapsed / totalDur) * 90, `تسجيل الفيديو (${formatTime(elapsed)} / ${formatTime(totalDur)})...`);
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });

        recorder.stop();
        await donePromise;
        const outBlob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const ext = (mimeType || '').includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(outBlob);
        const sizeMb = (outBlob.size / (1024 * 1024)).toFixed(2);

        setProgress(100, `تم التسجيل بصيغة ${ext.toUpperCase()}!`);
        $('exportedVideoPlayer').src = url;
        $('downloadMp4Link').href = url;
        $('downloadMp4Link').download = `arabic_ai_studio.${ext}`;
        $('downloadMp4Link').textContent = `تحميل الفيديو ${ext.toUpperCase()} (${sizeMb} MB)`;
        $('exportVerifyFacts').innerHTML = `
          <span class="verify-fact">${w}×${h}</span>
          <span class="verify-fact">${ext.toUpperCase()}</span>
          <span class="verify-fact">${sizeMb} MB</span>
        `;
        resultCard.classList.add('visible');
        showToast(`تم الحفظ بصيغة ${ext.toUpperCase()}`);
      }
    } catch (err) {
      setProgress(0, `خطأ: ${err.message}`);
      showToast(`فشل التصدير: ${err.message}`, 4000);
    } finally {
      state.isExporting = false;
      btn.disabled = false;
    }
  }

  // ==================== SRT SUBTITLE EXPORT ====================
  function downloadSRT() {
    const fmt = (sec) => {
      const ms = Math.floor((sec % 1) * 1000);
      const totalS = Math.floor(sec);
      const h = Math.floor(totalS / 3600);
      const m = Math.floor((totalS % 3600) / 60);
      const s = totalS % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    let cursor = 0;
    const lines = state.project.scenes.map((sc, i) => {
      const dur = Number(sc.duration || 4);
      const block = `${i + 1}\n${fmt(cursor)} --> ${fmt(cursor + dur - 0.1)}\n${(sc.text || sc.title || '').trim()}\n`;
      cursor += dur;
      return block;
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(state.project.title || 'arabic_subtitles').replace(/\s+/g, '_')}.srt`;
    a.click();
    showToast('تم تحميل ملف الترجمة العربية .SRT');
  }

  function downloadProjectJSON() {
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'arabic_ai_studio_project.json';
    a.click();
    showToast('تم حفظ نسخة المشروع');
  }

  function refreshAll() {
    $('projectTitleInput').value = state.project.title || '';
    setAspectRatio(state.project.aspectRatio || '9:16');
    renderTimelineSegments();
    if (state.activeTab === 'scenes') renderStoryboard();
    if (state.activeTab === 'audio') syncAudioPanel();
    renderFrame();
    saveProject();
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // Bottom nav
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Header actions
    $('ratioBtn916').addEventListener('click', () => setAspectRatio('9:16'));
    $('ratioBtn169').addEventListener('click', () => setAspectRatio('16:9'));
    $('headerExportBtn').addEventListener('click', () => switchTab('export'));

    // Quick overview actions
    $('projectTitleInput').addEventListener('input', (e) => {
      state.project.title = e.target.value;
      saveProject();
    });
    $('btnQuickScript').addEventListener('click', () => switchTab('script'));
    $('btnQuickEdit').addEventListener('click', () => switchTab('scenes'));
    $('btnQuickAddScene').addEventListener('click', () => {
      addScene();
      switchTab('scenes');
    });

    // Transport controls
    $('btnPlayPause').addEventListener('click', () => {
      if (state.isPlaying) stopPlayback();
      else startPlayback();
    });
    $('btnPrevScene').addEventListener('click', () => jumpToScene(state.selectedSceneIdx - 1));
    $('btnNextScene').addEventListener('click', () => jumpToScene(state.selectedSceneIdx + 1));
    $('timelineScrubber').addEventListener('input', (e) => {
      if (state.isPlaying) stopPlayback();
      const pct = Number(e.target.value) / 1000;
      state.playhead = pct * totalDuration();
      const info = engine.getTimelineAtTime(state.project, state.playhead);
      if (info) state.selectedSceneIdx = info.index;
      renderFrame();
    });
    $('btnToggleMute').addEventListener('click', () => {
      const m = !audio.muted;
      audio.setMuted(m);
      $('volOnIcon').classList.toggle('hidden', m);
      $('volOffIcon').classList.toggle('hidden', !m);
      $('btnToggleMute').classList.toggle('active', m);
      showToast(m ? 'تم كتم الصوت' : 'تم تفعيل الصوت');
    });
    $('btnSafeZone').addEventListener('click', () => {
      state.safeZoneVisible = !state.safeZoneVisible;
      $('safeZoneOverlay').classList.toggle('visible', state.safeZoneVisible);
      $('btnSafeZone').classList.toggle('active', state.safeZoneVisible);
    });

    // Script Generator
    document.querySelectorAll('#topicChips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('scriptTopicInput').value = chip.dataset.topic;
        document.querySelectorAll('#topicChips .chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
      });
    });

    const runScriptGen = (bumpVariant = false) => {
      if (bumpVariant) state.scriptVariant++;
      else state.scriptVariant = 0;
      const result = window.ArabicScriptGenerator.generate({
        topic: $('scriptTopicInput').value,
        category: $('scriptCategory').value,
        dialect: $('scriptDialect').value,
        count: $('scriptDuration').value,
        tone: $('scriptTone').value,
      }, state.scriptVariant);
      state.generatedScript = result;

      const out = $('scriptOutput');
      out.innerHTML = '';
      result.scenes.forEach((sc, idx) => {
        const block = document.createElement('div');
        block.className = 'script-block';
        block.innerHTML = `
          <div class="script-block-head">
            <span>مشهد ${idx + 1} • ${escapeHtml(sc.kicker)}</span>
            <span>${sc.duration.toFixed(1)} ث</span>
          </div>
          <strong style="font-size:12.5px;display:block;margin-bottom:2px;">${escapeHtml(sc.title)}</strong>
          <p>${escapeHtml(sc.text)}</p>
        `;
        out.appendChild(block);
      });
      $('scriptMetaBadge').textContent = `${result.scenes.length} مشاهد • ~${Math.round(result.estimatedDuration)} ث`;
      $('scriptResultCard').classList.remove('hidden');
      showToast('تم توليد السكربت العربي بنجاح');
    };

    $('btnGenerateScript').addEventListener('click', () => runScriptGen(false));
    $('btnRegenerateScript').addEventListener('click', () => runScriptGen(true));
    $('btnApplyScript').addEventListener('click', () => {
      if (!state.generatedScript) return;
      state.project.title = state.generatedScript.title;
      state.project.scenes = state.generatedScript.scenes.map((s) => ({ ...s }));
      state.selectedSceneIdx = 0;
      state.playhead = 1.0;
      refreshAll();
      switchTab('scenes');
      showToast('تم إرسال المشاهد إلى الستوري بورد!');
    });

    // Storyboard & editor
    $('btnAddScene').addEventListener('click', addScene);
    $('btnPreviewThisScene').addEventListener('click', () => jumpToScene(state.selectedSceneIdx, true));
    $('editSceneTitle').addEventListener('input', (e) => {
      getSelectedScene().title = e.target.value;
      renderTimelineSegments();
      renderFrame();
      saveProject();
    });
    $('editSceneKicker').addEventListener('input', (e) => {
      getSelectedScene().kicker = e.target.value;
      renderFrame();
      saveProject();
    });
    $('editSceneText').addEventListener('input', (e) => {
      getSelectedScene().text = e.target.value;
      renderFrame();
      saveProject();
    });
    $('editSceneDuration').addEventListener('input', (e) => {
      const val = Number(e.target.value);
      getSelectedScene().duration = val;
      $('editDurationVal').textContent = `${val.toFixed(1)}s`;
      renderTimelineSegments();
      renderFrame();
      saveProject();
    });
    $('editSceneMotion').addEventListener('change', (e) => {
      getSelectedScene().motion = e.target.value;
      state.playhead = sceneStartTime(state.selectedSceneIdx) + 0.05;
      renderFrame();
      saveProject();
      jumpToScene(state.selectedSceneIdx, true);
    });
    $('editSceneTransition').addEventListener('change', (e) => {
      getSelectedScene().transition = e.target.value;
      saveProject();
    });
    $('editSceneSfx').addEventListener('change', (e) => {
      getSelectedScene().sfx = e.target.value;
      if (e.target.value !== 'none') audio.playSFX(e.target.value, state.project.sfxVolume);
      saveProject();
    });
    $('editBgImage').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        getSelectedScene().bgImage = reader.result;
        $('btnClearBgImage').classList.remove('hidden');
        renderFrame();
        saveProject();
        showToast('تمت إضافة صورة الخلفية');
      };
      reader.readAsDataURL(file);
    });
    $('btnClearBgImage').addEventListener('click', () => {
      getSelectedScene().bgImage = null;
      $('editBgImage').value = '';
      $('btnClearBgImage').classList.add('hidden');
      renderFrame();
      saveProject();
    });

    // Audio & TTS
    $('ttsEngineSelect').addEventListener('change', syncTtsEngineVisibility);
    $('neuralVoiceSelect').addEventListener('change', (e) => {
      state.project.neuralVoice = e.target.value;
      saveProject();
    });
    $('ttsRate').addEventListener('input', (e) => {
      state.project.ttsRate = Number(e.target.value);
      $('ttsRateVal').textContent = `${Number(e.target.value).toFixed(2)}x`;
      saveProject();
    });
    $('ttsPitch').addEventListener('input', (e) => {
      state.project.ttsPitch = Number(e.target.value);
      $('ttsPitchVal').textContent = `${Number(e.target.value).toFixed(2)}`;
      saveProject();
    });

    $('btnGenerateSceneTTS').addEventListener('click', async () => {
      const sc = getSelectedScene();
      if ($('ttsEngineSelect').value === 'browser' || !state.backendHealth.neural_tts) {
        speakWithBrowserTTS(sc.text || sc.title);
        showToast('تم تشغيل القراءة الصوتية عبر المتصفح');
        return;
      }
      const btn = $('btnGenerateSceneTTS');
      btn.disabled = true;
      btn.textContent = 'جارٍ التوليد...';
      try {
        await generateNeuralTTSForScene(sc);
      } catch (err) {
        showToast(err.message, 3500);
      } finally {
        btn.disabled = false;
        btn.textContent = 'توليد صوت المشهد';
      }
    });

    $('btnGenerateAllTTS').addEventListener('click', async () => {
      if ($('ttsEngineSelect').value === 'browser' || !state.backendHealth.neural_tts) {
        showToast('توليد الملفات لكل المشاهد يتطلب خادم الصوت العصبي المتاح');
        return;
      }
      const btn = $('btnGenerateAllTTS');
      btn.disabled = true;
      let okCount = 0;
      try {
        for (let i = 0; i < state.project.scenes.length; i++) {
          btn.textContent = `توليد ${i + 1}/${state.project.scenes.length}...`;
          await generateNeuralTTSForScene(state.project.scenes[i], true);
          okCount++;
        }
        syncAudioPanel();
        renderTimelineSegments();
        saveProject();
        showToast(`تم توليد صوت عربي لعدد ${okCount} مشاهد!`);
      } catch (err) {
        showToast(`خطأ: ${err.message}`, 3500);
      } finally {
        btn.disabled = false;
        btn.textContent = 'توليد صوت كل المشاهد';
      }
    });

    $('btnRecordVoice').addEventListener('click', async () => {
      const btn = $('btnRecordVoice');
      const label = $('recordBtnLabel');
      try {
        if (!audio.isRecording) {
          await audio.toggleRecordVoice();
          btn.classList.add('recording', 'btn-danger');
          label.textContent = 'إيقاف وحفظ التسجيل';
          showToast('بدأ التسجيل... تحدث الآن');
        } else {
          const blob = await audio.toggleRecordVoice();
          btn.classList.remove('recording', 'btn-danger');
          label.textContent = 'سجّل صوتك';
          if (blob && blob.size > 0) {
            const url = URL.createObjectURL(blob);
            const sc = getSelectedScene();
            sc.audioUrl = url;
            sc.audioSource = 'mic';
            await audio.loadSceneAudio(sc.id, url);
            syncAudioPanel();
            showToast('تم حفظ تسجيلك الصوتي للمشهد!');
          }
        }
      } catch (err) {
        btn.classList.remove('recording', 'btn-danger');
        label.textContent = 'سجّل صوتك';
        showToast(err.message, 3500);
      }
    });

    $('uploadSceneAudio').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const sc = getSelectedScene();
      sc.audioUrl = url;
      sc.audioSource = 'upload';
      await audio.loadSceneAudio(sc.id, url);
      syncAudioPanel();
      showToast('تم ربط الملف الصوتي بالمشهد');
    });

    $('btnRemoveSceneAudio').addEventListener('click', () => {
      const sc = getSelectedScene();
      sc.audioUrl = null;
      sc.audioSource = null;
      audio.sceneAudioBuffers.delete(sc.id);
      syncAudioPanel();
      saveProject();
      showToast('تم حذف صوت المشهد');
    });

    // Music & Volumes
    $('musicTrackSelect').addEventListener('change', (e) => {
      state.project.musicTrack = e.target.value;
      $('customMusicRow').classList.toggle('hidden', e.target.value !== 'custom');
      saveProject();
    });
    $('uploadMusicFile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await audio.loadCustomMusic(file);
      state.project.musicTrack = 'custom';
      showToast('تم تحميل الموسيقى الخاصة بنجاح');
    });
    $('btnPreviewMusic').addEventListener('click', () => {
      audio.previewMusic(state.project.musicTrack, state.project.musicVolume, 12);
    });
    $('btnStopMusic').addEventListener('click', () => audio.stopMusic());

    $('voiceVolume').addEventListener('input', (e) => {
      state.project.voiceVolume = Number(e.target.value) / 100;
      $('voiceVolVal').textContent = `${e.target.value}%`;
      saveProject();
    });
    $('musicVolume').addEventListener('input', (e) => {
      state.project.musicVolume = Number(e.target.value) / 100;
      $('musicVolVal').textContent = `${e.target.value}%`;
      saveProject();
    });
    $('sfxVolume').addEventListener('input', (e) => {
      state.project.sfxVolume = Number(e.target.value) / 100;
      $('sfxVolVal').textContent = `${e.target.value}%`;
      saveProject();
    });

    document.querySelectorAll('.sfx-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playSFX(btn.dataset.sfx, state.project.sfxVolume);
      });
    });

    // Subtitles & Export
    $('subtitleEnabled').addEventListener('change', (e) => {
      state.project.subtitles.enabled = e.target.checked;
      renderFrame();
      saveProject();
    });
    $('subtitleStyle').addEventListener('change', (e) => {
      state.project.subtitles.style = e.target.value;
      renderFrame();
      saveProject();
    });
    $('subtitlePosition').addEventListener('change', (e) => {
      state.project.subtitles.position = e.target.value;
      renderFrame();
      saveProject();
    });
    $('subtitleSize').addEventListener('input', (e) => {
      state.project.subtitles.size = Number(e.target.value) / 100;
      $('subSizeVal').textContent = `${e.target.value}%`;
      renderFrame();
      saveProject();
    });
    $('showProgressBar').addEventListener('change', (e) => {
      state.project.showProgressBar = e.target.checked;
      renderFrame();
      saveProject();
    });

    $('exportQuality').addEventListener('change', updateExportSpecs);
    $('btnExportMP4').addEventListener('click', exportMP4);
    $('btnDownloadSRT').addEventListener('click', downloadSRT);
    $('btnExportJSON').addEventListener('click', downloadProjectJSON);
    $('btnResetDemo').addEventListener('click', () => {
      stopPlayback();
      state.project = window.STUDIO_DATA.createSampleProject();
      state.selectedSceneIdx = 0;
      state.playhead = 1.4;
      refreshAll();
      syncSubtitlesUI();
      showToast('تمت استعادة المشروع التجريبي');
    });
  }

  function syncSubtitlesUI() {
    const sub = state.project.subtitles || { enabled: true, style: 'karaoke', position: 'bottom', size: 1 };
    $('subtitleEnabled').checked = sub.enabled !== false;
    $('subtitleStyle').value = sub.style || 'karaoke';
    $('subtitlePosition').value = sub.position || 'bottom';
    $('subtitleSize').value = String(Math.round((sub.size || 1) * 100));
    $('subSizeVal').textContent = `${Math.round((sub.size || 1) * 100)}%`;
    $('showProgressBar').checked = state.project.showProgressBar !== false;
  }

  // ==================== BOOT ====================
  async function init() {
    engine = new window.SceneEngine($('previewCanvas'));
    // Wait for local Cairo font to load so initial Canvas Arabic frame is crisp!
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    // Load saved neural TTS audio buffers into memory if present
    for (const sc of state.project.scenes) {
      if (sc.audioUrl && sc.audioUrl.startsWith('/api/')) {
        audio.loadSceneAudio(sc.id, sc.audioUrl).catch(() => {});
      }
    }

    state.playhead = 1.4; // Show fully composed animated sample frame immediately
    bindEvents();
    syncSubtitlesUI();
    refreshAll();
    populateBrowserVoices();
    if ('speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = populateBrowserVoices;
    }
    checkBackend();

    // Gentle entrance micro-animation on header/stage
    if (typeof gsap !== 'undefined') {
      gsap.from('.stage-wrap', { opacity: 0, y: 10, duration: 0.45, ease: 'power3.out' });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
