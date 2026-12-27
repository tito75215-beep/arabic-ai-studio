/* ================================================================
   ARABIC AI STUDIO — Free Web Audio Engine
   Procedural Royalty-Free Background Music + 6 SFX + Offline WAV Mix
   + Phone Microphone Recorder
   ================================================================ */

class StudioAudioEngine {
  constructor() {
    this.ctx = null;
    this.musicNodes = [];
    this.musicInterval = null;
    this.isMusicPlaying = false;
    this.customMusicBuffer = null;
    this.customMusicUrl = null;
    this.sceneAudioBuffers = new Map(); // sceneId -> AudioBuffer
    this.activeVoiceSources = [];
    this.mediaRecorder = null;
    this.recChunks = [];
    this.isRecording = false;
    this.muted = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  // Decode an audio URL or Blob into an AudioBuffer
  async decodeUrlToBuffer(url) {
    const ctx = this.ensureContext();
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    return await ctx.decodeAudioData(arr.slice(0));
  }

  async loadSceneAudio(sceneId, url) {
    if (!url) {
      this.sceneAudioBuffers.delete(sceneId);
      return null;
    }
    const buf = await this.decodeUrlToBuffer(url);
    this.sceneAudioBuffers.set(sceneId, buf);
    return buf;
  }

  async loadCustomMusic(file) {
    const url = URL.createObjectURL(file);
    this.customMusicUrl = url;
    this.customMusicBuffer = await this.decodeUrlToBuffer(url);
    return this.customMusicBuffer;
  }

  // ================= SFX SYNTHESIZER (works live & offline!) =================
  scheduleSFX(ctx, destination, type, startTime, volume = 0.55) {
    if (!type || type === 'none' || volume <= 0) return;

    if (type === 'whoosh') {
      const len = Math.floor(ctx.sampleRate * 0.45);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(220, startTime);
      filter.frequency.exponentialRampToValueAtTime(1600, startTime + 0.19);
      filter.frequency.exponentialRampToValueAtTime(280, startTime + 0.44);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * 0.65, startTime + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.45);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      src.start(startTime);
      src.stop(startTime + 0.46);
    } else if (type === 'impact') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, startTime);
      osc.frequency.exponentialRampToValueAtTime(36, startTime + 0.48);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * 0.9, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.65);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.66);

      // Subtle crisp click
      const click = ctx.createOscillator();
      click.type = 'triangle';
      click.frequency.setValueAtTime(420, startTime);
      click.frequency.exponentialRampToValueAtTime(90, startTime + 0.08);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(volume * 0.35, startTime);
      cg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);
      click.connect(cg);
      cg.connect(destination);
      click.start(startTime);
      click.stop(startTime + 0.1);
    } else if (type === 'chime') {
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, startTime + i * 0.055);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, startTime + i * 0.055);
        gain.gain.linearRampToValueAtTime(volume * 0.22, startTime + i * 0.055 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + i * 0.055 + 0.9);
        osc.connect(gain);
        gain.connect(destination);
        osc.start(startTime + i * 0.055);
        osc.stop(startTime + i * 0.055 + 0.95);
      });
    } else if (type === 'pop') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, startTime);
      osc.frequency.exponentialRampToValueAtTime(760, startTime + 0.07);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * 0.55, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.11);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.12);
    } else if (type === 'ding') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, startTime);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * 0.4, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.75);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.78);
    } else if (type === 'rise') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, startTime);
      osc.frequency.exponentialRampToValueAtTime(440, startTime + 0.85);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, startTime);
      filter.frequency.exponentialRampToValueAtTime(2400, startTime + 0.85);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * 0.35, startTime + 0.72);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.92);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + 0.95);
    }
  }

  playSFX(type, volume = 0.55) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.scheduleSFX(ctx, ctx.destination, type, ctx.currentTime + 0.01, volume);
  }

  // ================= BACKGROUND MUSIC SCHEDULER =================
  scheduleMusicBed(ctx, destination, track, startTime, duration, volume = 0.24) {
    if (!track || track === 'none' || volume <= 0 || duration <= 0.1) return [];
    const created = [];

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.8, duration * 0.15));
    const fadeStart = Math.max(startTime + 0.3, startTime + duration - Math.min(1.0, duration * 0.2));
    master.gain.setValueAtTime(volume, fadeStart);
    master.gain.linearRampToValueAtTime(0.0001, startTime + duration);
    master.connect(destination);

    if (track === 'custom' && this.customMusicBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.customMusicBuffer;
      src.loop = true;
      src.connect(master);
      src.start(startTime);
      src.stop(startTime + duration + 0.05);
      created.push(src);
      return created;
    }

    if (track === 'ambient') {
      // Warm cinematic pad chords (Dm - Bb - F - C)
      const chords = [
        [146.83, 220.0, 293.66, 349.23],
        [116.54, 174.61, 233.08, 293.66],
        [174.61, 220.0, 261.63, 349.23],
        [130.81, 196.0, 261.63, 329.63],
      ];
      const chordDur = 4.0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 680;
      lp.connect(master);

      for (let t = 0, ci = 0; t < duration; t += chordDur, ci++) {
        const chord = chords[ci % chords.length];
        const segStart = startTime + t;
        const segEnd = Math.min(startTime + duration, segStart + chordDur + 0.6);
        chord.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, segStart);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, segStart);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.13, segStart + 0.8);
          g.gain.linearRampToValueAtTime(0.0001, segEnd);
          osc.connect(g);
          g.connect(lp);
          osc.start(segStart);
          osc.stop(segEnd + 0.05);
          created.push(osc);
        });
      }
    } else if (track === 'tech') {
      // Clean arpeggio tech pulse (120 BPM)
      const step = 0.25;
      const notes = [220, 261.63, 329.63, 440, 329.63, 261.63, 246.94, 392.0];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      lp.connect(master);

      for (let t = 0, i = 0; t < duration; t += step, i++) {
        const at = startTime + t;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(notes[i % notes.length], at);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.22, at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
        osc.connect(g);
        g.connect(lp);
        osc.start(at);
        osc.stop(at + 0.24);
        created.push(osc);

        if (i % 4 === 0) {
          const kick = ctx.createOscillator();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(110, at);
          kick.frequency.exponentialRampToValueAtTime(42, at + 0.16);
          const kg = ctx.createGain();
          kg.gain.setValueAtTime(0.42, at);
          kg.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
          kick.connect(kg);
          kg.connect(master);
          kick.start(at);
          kick.stop(at + 0.24);
          created.push(kick);
        }
      }
    } else if (track === 'cinema') {
      // Deep documentary drone
      const freqs = [55.0, 82.41, 110.0, 164.81];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, startTime);
      lp.frequency.linearRampToValueAtTime(520, startTime + duration * 0.6);
      lp.connect(master);
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(f, startTime);
        const g = ctx.createGain();
        g.gain.value = idx === 0 ? 0.22 : 0.11;
        osc.connect(g);
        g.connect(lp);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
        created.push(osc);
      });
    } else if (track === 'lofi') {
      // Soft chill beat + warm electric chords
      const beat = 0.6;
      const chords = [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66, 349.23],
      ];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 950;
      lp.connect(master);

      for (let t = 0, bi = 0; t < duration; t += beat, bi++) {
        const at = startTime + t;
        if (bi % 4 === 0) {
          const chord = chords[Math.floor(bi / 4) % chords.length];
          chord.forEach((f) => {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, at);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.001, at);
            g.gain.linearRampToValueAtTime(0.11, at + 0.12);
            g.gain.linearRampToValueAtTime(0.001, Math.min(startTime + duration, at + beat * 4));
            osc.connect(g);
            g.connect(lp);
            osc.start(at);
            osc.stop(Math.min(startTime + duration, at + beat * 4) + 0.05);
            created.push(osc);
          });
        }
        // Soft kick on 1 and 3
        if (bi % 2 === 0) {
          const k = ctx.createOscillator();
          k.type = 'sine';
          k.frequency.setValueAtTime(95, at);
          k.frequency.exponentialRampToValueAtTime(38, at + 0.15);
          const kg = ctx.createGain();
          kg.gain.setValueAtTime(0.32, at);
          kg.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
          k.connect(kg);
          kg.connect(master);
          k.start(at);
          k.stop(at + 0.22);
          created.push(k);
        }
      }
    }

    return created;
  }

  previewMusic(track, volume = 0.24, duration = 12) {
    this.stopMusic();
    if (this.muted || track === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicNodes = this.scheduleMusicBed(ctx, ctx.destination, track, ctx.currentTime + 0.02, duration, volume);
    this.isMusicPlaying = true;
  }

  stopMusic() {
    this.musicNodes.forEach((node) => {
      try { node.stop(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    });
    this.musicNodes = [];
    this.isMusicPlaying = false;
  }

  playVoiceClip(sceneId, volume = 1.0, offsetSec = 0) {
    this.stopVoices();
    if (this.muted || volume <= 0) return;
    const buf = this.sceneAudioBuffers.get(sceneId);
    if (!buf) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (offsetSec >= buf.duration - 0.05) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(ctx.currentTime + 0.01, Math.max(0, offsetSec));
    this.activeVoiceSources.push(src);
  }

  stopVoices() {
    this.activeVoiceSources.forEach((s) => {
      try { s.stop(); } catch (_) {}
      try { s.disconnect(); } catch (_) {}
    });
    this.activeVoiceSources = [];
  }

  stopAll() {
    this.stopMusic();
    this.stopVoices();
  }

  // ================= OFFLINE FULL AUDIO MIX TO WAV =================
  async renderProjectMixToWavBlob(project) {
    const totalDuration = project.scenes.reduce((acc, s) => acc + Number(s.duration || 4), 0);
    const sampleRate = 44100;
    const totalSamples = Math.ceil(totalDuration * sampleRate);
    const OfflineAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineAC) return null;

    const offline = new OfflineAC(2, totalSamples, sampleRate);

    // Background music
    if (project.musicTrack && project.musicTrack !== 'none' && project.musicVolume > 0) {
      this.scheduleMusicBed(offline, offline.destination, project.musicTrack, 0, totalDuration, project.musicVolume);
    }

    // Scene SFX + Voice clips
    let cursor = 0;
    for (const scene of project.scenes) {
      const dur = Number(scene.duration || 4);
      if (scene.sfx && scene.sfx !== 'none' && project.sfxVolume > 0) {
        this.scheduleSFX(offline, offline.destination, scene.sfx, cursor + 0.02, project.sfxVolume);
      }
      const vBuf = this.sceneAudioBuffers.get(scene.id);
      if (vBuf && project.voiceVolume > 0) {
        const src = offline.createBufferSource();
        src.buffer = vBuf;
        const g = offline.createGain();
        g.gain.value = project.voiceVolume;
        src.connect(g);
        g.connect(offline.destination);
        const startAt = cursor + 0.12;
        const playLen = Math.min(vBuf.duration, Math.max(0.1, dur - 0.12));
        src.start(startAt, 0, playLen);
      }
      cursor += dur;
    }

    const rendered = await offline.startRendering();
    return this.audioBufferToWavBlob(rendered);
  }

  audioBufferToWavBlob(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const numFrames = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = [];
    for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));

    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        let sample = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  // ================= MICROPHONE RECORDING =================
  async toggleRecordVoice() {
    if (this.isRecording) {
      return new Promise((resolve) => {
        this.mediaRecorder.onstop = () => {
          const blob = new Blob(this.recChunks, { type: this.mediaRecorder.mimeType || 'audio/webm' });
          this.mediaRecorder.stream.getTracks().forEach((t) => t.stop());
          this.isRecording = false;
          resolve(blob);
        };
        this.mediaRecorder.stop();
      });
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('الميكروفون غير مدعوم في هذا المتصفح أو يتطلب HTTPS');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recChunks = [];
    this.mediaRecorder = new MediaRecorder(stream);
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recChunks.push(e.data);
    };
    this.mediaRecorder.start();
    this.isRecording = true;
    return null;
  }
}

window.StudioAudioEngine = StudioAudioEngine;
