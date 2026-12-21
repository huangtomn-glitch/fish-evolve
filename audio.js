// 深海捕鱼 · 声音全部用 WebAudio 现场合成，没有任何音频文件
window.DSF = window.DSF || {};
(function () {
  'use strict';
  const A = { ctx: null, master: null, sfxBus: null, muted: false, started: false, noiseBuf: null, ambGain: null };

  function ensure() {
    if (A.ctx) return A.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      A.ctx = new Ctx();
      A.master = A.ctx.createGain(); A.master.gain.value = 0.9; A.master.connect(A.ctx.destination);
      A.sfxBus = A.ctx.createGain(); A.sfxBus.gain.value = 1.0; A.sfxBus.connect(A.master);
      const len = Math.floor(A.ctx.sampleRate * 1.2);
      A.noiseBuf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
      const d = A.noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; }
    } catch (e) { A.ctx = null; }
    return A.ctx;
  }

  function now() { return A.ctx ? A.ctx.currentTime : 0; }

  function envGain(g, vol, when, attack, dur) {
    g.gain.cancelScheduledValues(when);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  }

  function tone(f, f2, dur, type, vol, delay, attack) {
    if (!A.ctx || A.muted) return;
    const t0 = now() + (delay || 0);
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2 && f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    envGain(g, vol, t0, attack || 0.008, dur);
    o.connect(g); g.connect(A.sfxBus);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function noise(dur, freq, q, vol, delay, type) {
    if (!A.ctx || A.muted || !A.noiseBuf) return;
    const t0 = now() + (delay || 0);
    const s = A.ctx.createBufferSource(); s.buffer = A.noiseBuf;
    s.playbackRate.value = 1.4;
    const f = A.ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq || 900, t0); f.Q.value = q || 0.8;
    const g = A.ctx.createGain(); envGain(g, vol || 0.15, t0, 0.01, dur);
    s.connect(f); f.connect(g); g.connect(A.sfxBus);
    s.start(t0, Math.random() * 0.4); s.stop(t0 + dur + 0.05);
  }

  // 环境底噪：低沉的水下嗡鸣
  function startAmbient() {
    if (!A.ctx || A.started) return;
    A.started = true;
    try {
      const src = A.ctx.createBufferSource(); src.buffer = A.noiseBuf; src.loop = true;
      const lp = A.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.4;
      const g = A.ctx.createGain(); g.gain.value = 0.0;
      g.gain.linearRampToValueAtTime(0.55, now() + 2.0);
      src.connect(lp); lp.connect(g); g.connect(A.master);
      src.start();
      A.ambGain = g;
      // 缓慢的呼吸起伏
      const lfo = A.ctx.createOscillator(); lfo.frequency.value = 0.11;
      const lg = A.ctx.createGain(); lg.gain.value = 0.12;
      lfo.connect(lg); lg.connect(g.gain); lfo.start();
      // 偶尔冒个泡
      setInterval(() => { if (!A.muted && document.visibilityState === 'visible') bubble(); }, 2600);
    } catch (e) { /* ignore */ }
  }

  const api = {
    ensure,
    resume() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); },
    startAmbient,
    setMuted(m) {
      A.muted = !!m;
      if (A.master) A.master.gain.value = m ? 0 : 0.9;
    },
    isMuted() { return A.muted; },
    // 开炮：低频"咚"+ 气喷
    shoot(power) {
      const p = power || 1;
      tone(190 * p, 55, 0.16, 'sine', 0.32);
      noise(0.12, 1100, 0.9, 0.09, 0, 'bandpass');
      tone(420, 260, 0.06, 'triangle', 0.06);
    },
    // 网张开：水里 "噗通"
    net() { noise(0.22, 760, 0.7, 0.1); tone(300, 520, 0.12, 'sine', 0.05); },
    // 打中但没抓住
    hit() { tone(240, 150, 0.08, 'triangle', 0.18); noise(0.05, 2000, 1.2, 0.05); },
    // 抓住鱼
    capture(size) {
      const s = size || 1;
      tone(700 / s, 1150 / s, 0.09, 'sine', 0.16);
      tone(1050 / s, 1560 / s, 0.12, 'triangle', 0.1, 0.05);
      noise(0.16, 1300, 0.8, 0.07, 0.02);
    },
    coin(n) { tone(1500 + Math.min(8, n || 0) * 90, 2100 + Math.min(8, n || 0) * 90, 0.05, 'square', 0.04); },
    combo(n) { tone(520 + n * 60, 780 + n * 70, 0.12, 'triangle', 0.12); },
    bomb() { tone(120, 40, 0.5, 'sine', 0.45); noise(0.5, 420, 0.5, 0.3, 0, 'lowpass'); },
    shark() { tone(68, 44, 0.7, 'sawtooth', 0.14); tone(74, 40, 0.7, 'sine', 0.2, 0.05); },
    golden() { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, f * 1.01, 0.22, 'sine', 0.11, i * 0.07)); },
    ultimate() {
      noise(1.6, 320, 0.4, 0.32, 0, 'lowpass');
      tone(160, 900, 0.9, 'sine', 0.2);
      tone(240, 1200, 1.2, 'triangle', 0.12, 0.1);
      tone(1400, 320, 1.4, 'sine', 0.1, 0.3);
    },
    bubble,
    click() { tone(660, 880, 0.06, 'triangle', 0.1); },
    bet() { tone(900, 1200, 0.07, 'triangle', 0.1); },
    warn() { tone(300, 220, 0.18, 'square', 0.08); },
    jackpot() {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.14, i * 0.075));
      noise(0.4, 2000, 0.6, 0.06, 0.1);
    },
  };

  function bubble() {
    if (!A.ctx || A.muted) return;
    const f = 500 + Math.random() * 700;
    tone(f, f * 1.8, 0.07, 'sine', 0.035 + Math.random() * 0.03);
  }

  window.DSF.audio = api;
})();
