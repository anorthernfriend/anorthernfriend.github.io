(() => {
  'use strict';

  // =========================================================================
  // 1. AKALIKO P4.3 CORE PRIMITIVES (WarmReservoir, Homeostasis, Flexible)
  // =========================================================================
  const AkalikoLane = Object.freeze({
    userAgency: 'userAgency',
    activeSignal: 'activeSignal',
    choreography: 'choreography',
    backgroundPrep: 'backgroundPrep',
  });

  class WarmReservoir {
    constructor(maxEntries = 12) {
      this.maxEntries = maxEntries;
      this.map = new Map();
    }
    draw(key) {
      if (!this.map.has(key)) return null;
      const val = this.map.get(key);
      this.map.delete(key);
      this.map.set(key, val);
      return val;
    }
    put(key, val) {
      if (this.map.has(key)) this.map.delete(key);
      while (this.map.size >= this.maxEntries) {
        const oldest = this.map.keys().next().value;
        this.map.delete(oldest);
      }
      this.map.set(key, val);
    }
  }

  class HomeostasisController {
    constructor() {
      this.smoothedSemitones = null;
      this.lastRawHz = null;
      this.stableFrames = 0;
    }
    resetPitch() {
      this.smoothedSemitones = null;
      this.lastRawHz = null;
      this.stableFrames = 0;
    }
    // Dampens octave jumps and consonant jitter so the visual bead never twitches
    smoothPitch(hz, baseHz, octaveFold = true) {
      if (!hz || hz < 55 || hz > 600) {
        this.stableFrames = Math.max(0, this.stableFrames - 1);
        return null;
      }
      // Simple octave-jump guard against previous frame
      if (this.lastRawHz) {
        const ratio = hz / this.lastRawHz;
        if (ratio > 1.85 && ratio < 2.15) hz *= 0.5;
        else if (ratio > 0.46 && ratio < 0.54) hz *= 2.0;
      }
      this.lastRawHz = hz;
      let semis = 12 * Math.log2(hz / baseHz);
      if (octaveFold) {
        while (semis > 6) semis -= 12;
        while (semis < -6) semis += 12;
      }
      if (this.smoothedSemitones === null) {
        this.smoothedSemitones = semis;
      } else {
        this.smoothedSemitones = this.smoothedSemitones * 0.72 + semis * 0.28;
      }
      this.stableFrames++;
      return this.smoothedSemitones;
    }
  }

  // =========================================================================
  // 2. CHANTS (Exact Syllable Underlines & Macrons from A Chanting Guide PDF)
  // =========================================================================
  const CHANTS = window.AKALIKO_CHANTS;
  // =========================================================================
  // 3. STATE & DOM REFERENCES
  // =========================================================================
  const state = {
    themeIdx: 0,
    themes: [
      { id: 'zenSuzuri', label: 'Zen Inkstone' },
      { id: 'night', label: 'Starlight OLED' },
      { id: 'zenWashi', label: 'Zen Washi' },
    ],
    mode: 'practice', // 'practice' | 'hall'
    showEnglish: true,
    autoFade: true,
    droneOn: false,
    followVoice: false,
    showHorizon: true,
    lineStaff: true,
    voiceCoach: true,
    octaveFold: true,
    toleranceSemitones: 0.55,
    stepDir: null,
    toneVolume: 0.55,
    baseHz: 110.0,
    intervalSemitones: 2,
    currentChant: 'morning_opening',
    selectedStanza: 0,
    selectedSegment: null,
    targetLevel: 0,
    activeToneLevel: null,
    familiarity: {},
  };

  const STORAGE_KEY = 'akaliko_chanting_v1';
  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.toleranceSemitones === 'number') state.toleranceSemitones = parsed.toleranceSemitones;
        if (typeof parsed.showHorizon === 'boolean') state.showHorizon = parsed.showHorizon;
        if (typeof parsed.lineStaff === 'boolean') state.lineStaff = parsed.lineStaff;
        if (typeof parsed.voiceCoach === 'boolean') state.voiceCoach = parsed.voiceCoach;
        if (parsed.familiarity && typeof parsed.familiarity === 'object') state.familiarity = parsed.familiarity;
      }
    } catch (_) {}
  }
  function saveLocalState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        toleranceSemitones: state.toleranceSemitones,
        showHorizon: state.showHorizon,
        lineStaff: state.lineStaff,
        voiceCoach: state.voiceCoach,
        familiarity: state.familiarity,
      }));
    } catch (_) {}
  }
  loadLocalState();

  const reservoir = new WarmReservoir(16);
  const homeostasis = new HomeostasisController();

  const el = {
    btnInfo: document.getElementById('btnInfo'),
    infoCard: document.getElementById('infoCard'),
    btnTheme: document.getElementById('btnTheme'),
    modePractice: document.getElementById('modePractice'),
    modeHall: document.getElementById('modeHall'),
    practiceDot: document.getElementById('practiceDot'),
    btnEnglish: document.getElementById('btnEnglish'),
    btnSilence: document.getElementById('btnSilence'),
    pitchPanel: document.getElementById('pitchPanel'),
    basePitchSelect: document.getElementById('basePitchSelect'),
    intervalSelect: document.getElementById('intervalSelect'),
    btnToolsToggle: document.getElementById('btnToolsToggle'),
    toolsDrawer: document.getElementById('toolsDrawer'),
    practiceSummary: document.getElementById('practiceSummary'),
    toleranceSelect: document.getElementById('toleranceSelect'),
    btnFamiliarity: document.getElementById('btnFamiliarity'),
    btnResetProgress: document.getElementById('btnResetProgress'),
    btnAutoFade: document.getElementById('btnAutoFade'),
    btnStepUp: document.getElementById('btnStepUp'),
    btnStepDown: document.getElementById('btnStepDown'),
    btnCatchLeader: document.getElementById('btnCatchLeader'),
    btnOctaveFold: document.getElementById('btnOctaveFold'),
    btnDrone: document.getElementById('btnDrone'),
    btnFollowVoice: document.getElementById('btnFollowVoice'),
    btnPrevStanza: document.getElementById('btnPrevStanza'),
    btnRepeatStanza: document.getElementById('btnRepeatStanza'),
    btnNextStanza: document.getElementById('btnNextStanza'),
    stanzaCounter: document.getElementById('stanzaCounter'),
    btnHorizon: document.getElementById('btnHorizon'),
    btnLineStaff: document.getElementById('btnLineStaff'),
    btnVoiceCoach: document.getElementById('btnVoiceCoach'),
    voiceCoachBanner: document.getElementById('voiceCoachBanner'),
    btnAnchorRoom: document.getElementById('btnAnchorRoom'),
    dbFill: document.getElementById('dbFill'),
    dbHallMark: document.getElementById('dbHallMark'),
    dbVal: document.getElementById('dbVal'),
    toneVolSlider: document.getElementById('toneVolSlider'),
    toneVolVal: document.getElementById('toneVolVal'),
    noteLow: document.getElementById('noteLow'),
    noteBase: document.getElementById('noteBase'),
    noteHigh: document.getElementById('noteHigh'),
    bandNoteP2: document.getElementById('bandNoteP2'),
    bandNoteP1: document.getElementById('bandNoteP1'),
    bandNote0: document.getElementById('bandNote0'),
    bandNoteM1: document.getElementById('bandNoteM1'),
    bandNoteM2: document.getElementById('bandNoteM2'),
    toneBtns: Array.from(document.querySelectorAll('.tone-btn')),
    chantSelect: document.getElementById('chantSelect'),
    chantTitle: document.getElementById('chantTitle'),
    stanzaList: document.getElementById('stanzaList'),
    targetGlow: document.getElementById('targetGlow'),
    waveCanvas: document.getElementById('waveCanvas'),
    voiceBead: document.getElementById('voiceBead'),
    btnMic: document.getElementById('btnMic'),
    micStatus: document.getElementById('micStatus'),
    whisper: document.getElementById('whisper'),
  };

  // =========================================================================
  // 4. CLOSED-LOOP WHISPER (Lens 7: Zero Silent Taps)
  // =========================================================================
  let whisperTimer = null;
  function whisper(msg, durationMs = 2600) {
    clearTimeout(whisperTimer);
    el.whisper.textContent = msg;
    el.whisper.classList.add('show');
    whisperTimer = setTimeout(() => {
      el.whisper.classList.remove('show');
    }, durationMs);
  }

  // =========================================================================
  // 5. PITCH & NOTE HELPERS
  // =========================================================================
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  function hzToNoteName(hz) {
    const midi = Math.round(69 + 12 * Math.log2(hz / 440));
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return `${name}${octave}`;
  }

  function levelToHz(level) {
    const semis = level * state.intervalSemitones;
    return state.baseHz * Math.pow(2, semis / 12);
  }

  function updateTriadLabels() {
    const low2Hz = levelToHz(-2);
    const lowHz = levelToHz(-1);
    const baseHz = levelToHz(0);
    const highHz = levelToHz(1);
    const high2Hz = levelToHz(2);
    el.noteLow.textContent = `${hzToNoteName(lowHz)} · ${Math.round(lowHz)} Hz`;
    el.noteBase.textContent = `${hzToNoteName(baseHz)} · ${Math.round(baseHz)} Hz`;
    el.noteHigh.textContent = `${hzToNoteName(highHz)} · ${Math.round(highHz)} Hz`;
    if (el.bandNoteP2) el.bandNoteP2.textContent = hzToNoteName(high2Hz);
    if (el.bandNoteP1) el.bandNoteP1.textContent = hzToNoteName(highHz);
    if (el.bandNote0) el.bandNote0.textContent = hzToNoteName(baseHz);
    if (el.bandNoteM1) el.bandNoteM1.textContent = hzToNoteName(lowHz);
    if (el.bandNoteM2) el.bandNoteM2.textContent = hzToNoteName(low2Hz);
  }

  // =========================================================================
  // 6. WARM HARMONIC AUDIO ENGINE + fadeOutBells (1400 ms)
  // =========================================================================
  let audioCtx = null;
  let activeVoice = null;
  let droneVoice = null;
  let autoFadeTimer = null;
  let stepTimers = [];

  function ensureAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx({ latencyHint: 'playback' });
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function createHarmonicVoice(hz, gainValue) {
    const ctx = ensureAudioCtx();
    const cacheKey = `${hz.toFixed(2)}`;
    let recipe = reservoir.draw(cacheKey);
    if (!recipe) {
      const isLowMale = hz < 150;
      recipe = [
        { mult: 1, gain: isLowMale ? 0.42 : 0.62 },
        { mult: 2, gain: isLowMale ? 0.36 : 0.20 },
        { mult: 3, gain: isLowMale ? 0.14 : 0.08 },
      ];
      reservoir.put(cacheKey, recipe);
    }
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(1400, hz * 5.2);

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(gainValue, now + 0.18);

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    const oscs = recipe.map((part) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz * part.mult, now);
      g.gain.setValueAtTime(part.gain, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      return osc;
    });
    return { masterGain, oscs };
  }

  function fadeOutVoice(voice, fadeMs = 1400) {
    if (!voice || !audioCtx) return;
    const now = audioCtx.currentTime;
    try {
      voice.masterGain.gain.cancelScheduledValues(now);
      voice.masterGain.gain.setValueAtTime(voice.masterGain.gain.value, now);
      voice.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
      setTimeout(() => {
        voice.oscs.forEach((o) => {
          try { o.stop(); o.disconnect(); } catch (_) {}
        });
        try { voice.masterGain.disconnect(); } catch (_) {}
      }, fadeMs + 80);
    } catch (_) {}
  }

  function cancelStepDrill() {
    stepTimers.forEach((id) => clearTimeout(id));
    stepTimers = [];
    state.stepDir = null;
    el.btnStepUp.classList.remove('active');
    el.btnStepDown.classList.remove('active');
  }

  function fadeOutBells(fadeMs = 1400, { includeDrone = false } = {}) {
    clearTimeout(autoFadeTimer);
    cancelStepDrill();
    if (activeVoice) {
      const voice = activeVoice;
      activeVoice = null;
      state.activeToneLevel = null;
      updateToneBtnUI();
      fadeOutVoice(voice, fadeMs);
    } else {
      state.activeToneLevel = null;
      updateToneBtnUI();
    }
    if (includeDrone && droneVoice) {
      const d = droneVoice;
      droneVoice = null;
      state.droneOn = false;
      el.btnDrone.classList.remove('active');
      el.btnDrone.textContent = 'Drone: Off';
      fadeOutVoice(d, fadeMs);
    }
  }

  function droneTargetGain() {
    return (0.02 + state.toneVolume * 0.42) * 0.24;
  }

  function toggleDrone() {
    if (state.mode === 'hall') {
      whisper('Drone stays off in Hall Mode.');
      return;
    }
    if (state.droneOn) {
      const d = droneVoice;
      droneVoice = null;
      state.droneOn = false;
      el.btnDrone.classList.remove('active');
      el.btnDrone.textContent = 'Drone: Off';
      fadeOutVoice(d, 1400);
      whisper('Anchor drone fading out.');
      return;
    }
    droneVoice = createHarmonicVoice(state.baseHz, droneTargetGain());
    state.droneOn = true;
    el.btnDrone.classList.add('active');
    el.btnDrone.textContent = 'Drone: Quiet';
    whisper('Earbud anchor drone on (soft baseline).');
  }

  function runStepDrill(dir) {
    if (state.mode === 'hall') {
      whisper('Hall Mode is muted — switch to Solo Practice.');
      return;
    }
    if (state.stepDir === dir) {
      fadeOutBells(1200);
      return;
    }
    fadeOutBells(250);
    state.stepDir = dir;
    el.btnStepUp.classList.toggle('active', dir === 1);
    el.btnStepDown.classList.toggle('active', dir === -1);

    const steps = [0, dir, 0];
    const stepMs = 1550;
    steps.forEach((lvl, idx) => {
      const id = setTimeout(() => {
        if (state.stepDir !== dir) return;
        state.targetLevel = lvl;
        updateHorizonTarget();
        if (activeVoice) fadeOutVoice(activeVoice, 240);
        activeVoice = createHarmonicVoice(levelToHz(lvl), 0.02 + state.toneVolume * 0.42);
        state.activeToneLevel = lvl;
        updateToneBtnUI();
      }, idx * stepMs);
      stepTimers.push(id);
    });

    const endId = setTimeout(() => {
      if (state.stepDir !== dir) return;
      fadeOutBells(1200);
      if (micActive) whisper('Your turn — echo the contour.');
    }, steps.length * stepMs);
    stepTimers.push(endId);
  }

  function runCatchLeader() {
    if (state.mode === 'hall') {
      whisper('Hall Mode is muted — switch to Solo Practice.');
      return;
    }
    fadeOutBells(250);
    const nominalHz = parseFloat(el.basePitchSelect.value);
    const offsets = [-2, -1, 0, 1, 2];
    const pick = offsets[Math.floor(Math.random() * offsets.length)];
    const leaderHz = nominalHz * Math.pow(2, pick / 12);
    state.baseHz = leaderHz;
    state.targetLevel = 0;
    homeostasis.resetPitch();
    updateTriadLabels();
    updateHorizonTarget();
    if (state.droneOn && droneVoice) {
      fadeOutVoice(droneVoice, 250);
      droneVoice = createHarmonicVoice(state.baseHz, droneTargetGain());
    }

    activeVoice = createHarmonicVoice(leaderHz, 0.02 + state.toneVolume * 0.42);
    state.activeToneLevel = 0;
    updateToneBtnUI();
    whisper(`Leader pitch: ${hzToNoteName(leaderHz)} — listen, then match.`);

    const endId = setTimeout(() => {
      fadeOutBells(1200);
    }, 2200);
    stepTimers.push(endId);
  }

  function playReferencePitch(level, { keepStep = false } = {}) {
    if (state.mode === 'hall') {
      whisper('Hall Mode is muted — switch to Solo Practice for pitch tone.');
      return;
    }
    if (!keepStep && state.activeToneLevel === level && state.stepDir === null) {
      fadeOutBells(1400);
      return;
    }
    fadeOutBells(350);

    const hz = levelToHz(level);
    activeVoice = createHarmonicVoice(hz, 0.02 + state.toneVolume * 0.42);
    state.activeToneLevel = level;
    updateToneBtnUI();

    if (state.autoFade) {
      // AkalikoFlexible [T, T + Δ] gentle auto-fade (shorter when mic is listening to clear speaker bleed)
      const baseWait = micActive ? 2400 : 4800;
      const deltaMs = Math.round(Math.random() * 500);
      autoFadeTimer = setTimeout(() => {
        fadeOutBells(1400);
      }, baseWait + deltaMs);
    }
  }

  function updateToneBtnUI() {
    el.toneBtns.forEach((btn) => {
      const lvl = Number(btn.dataset.level);
      btn.classList.toggle('playing', state.activeToneLevel === lvl);
    });
  }

  // =========================================================================
  // 7. ON-DEVICE MICROPHONE PITCH HORIZON (100% RAM, ZERO TELEMETRY)
  // =========================================================================
  let micStream = null;
  let micSource = null;
  let analyser = null;
  let micRaf = null;
  let micActive = false;

  // Normalized autocorrelation pitch estimator (YIN-style simplicity, no external libs)
  function detectPitchHz(buf, sampleRate) {
    const size = buf.length;
    let rms = 0;
    for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / size);
    if (rms < 0.015) return null; // quiet room / breath pause

    const minPeriod = Math.floor(sampleRate / 450);
    const maxPeriod = Math.floor(sampleRate / 65);
    let bestOffset = -1;
    let bestCorr = 0;

    for (let offset = minPeriod; offset <= maxPeriod; offset++) {
      let corr = 0;
      let norm1 = 0;
      let norm2 = 0;
      for (let i = 0; i < size - offset; i++) {
        const a = buf[i];
        const b = buf[i + offset];
        corr += a * b;
        norm1 += a * a;
        norm2 += b * b;
      }
      const denom = Math.sqrt(norm1 * norm2);
      if (denom > 0) {
        const normCorr = corr / denom;
        if (normCorr > bestCorr) {
          bestCorr = normCorr;
          bestOffset = offset;
        }
      }
    }
    if (bestCorr > 0.86 && bestOffset > 0) {
      return sampleRate / bestOffset;
    }
    return null;
  }

  function updateHorizonTarget() {
    const lvl = state.targetLevel;
    const topMap = { 2: 8, 1: 28, 0: 48, '-1': 68, '-2': 88 };
    el.targetGlow.style.top = `${topMap[lvl] ?? 48}px`;
    el.targetGlow.classList.add('visible');
  }

  const TRAIL_WINDOW_MS = 7000;
  const pitchTrail = [];

  function clearWaveform() {
    pitchTrail.length = 0;
    const canvas = el.waveCanvas;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (ctx2d) ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  }

  function drawWaveform(buf, settled, currentY) {
    const canvas = el.waveCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx2d = canvas.getContext('2d');
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx2d.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const fgColor = styles.getPropertyValue('--fg').trim() || '#D8D2C6';
    const accentColor = styles.getPropertyValue('--accent').trim() || '#C46453';

    // 1. Slow-scrolling Ink Ribbon pitch trail (last 7s leading into center bead)
    const nowMs = performance.now();
    pitchTrail.push({ t: nowMs, y: currentY, settled });
    while (pitchTrail.length && nowMs - pitchTrail[0].t > TRAIL_WINDOW_MS) {
      pitchTrail.shift();
    }

    if (pitchTrail.length > 1) {
      ctx2d.save();
      ctx2d.lineWidth = 2.0;
      ctx2d.lineCap = 'round';
      ctx2d.lineJoin = 'round';
      let inPath = false;
      for (let i = 0; i < pitchTrail.length; i++) {
        const pt = pitchTrail[i];
        if (pt.y === null) {
          if (inPath) { ctx2d.stroke(); inPath = false; }
          continue;
        }
        const age = nowMs - pt.t;
        const x = w * 0.5 - (age / TRAIL_WINDOW_MS) * (w * 0.46);
        if (!inPath) {
          ctx2d.beginPath();
          ctx2d.strokeStyle = pt.settled ? accentColor : fgColor;
          ctx2d.globalAlpha = 0.72;
          ctx2d.moveTo(x, pt.y);
          inPath = true;
        } else {
          ctx2d.lineTo(x, pt.y);
        }
      }
      if (inPath) ctx2d.stroke();
      ctx2d.restore();
    }

    // 2. Subtle zero-crossing-stabilized voice waveform
    let startIdx = 0;
    const searchLimit = Math.min(buf.length - 512, 512);
    for (let i = 1; i < searchLimit; i++) {
      if (buf[i - 1] < 0 && buf[i] >= 0) {
        startIdx = i;
        break;
      }
    }

    ctx2d.save();
    ctx2d.globalAlpha = 0.45;
    ctx2d.strokeStyle = settled ? accentColor : fgColor;
    ctx2d.lineWidth = 1.25;
    ctx2d.lineJoin = 'round';
    ctx2d.beginPath();

    const samples = Math.min(512, buf.length - startIdx);
    const midY = h / 2;
    let peak = 0.02;
    for (let i = 0; i < samples; i++) {
      const a = Math.abs(buf[startIdx + i]);
      if (a > peak) peak = a;
    }
    const gain = Math.min(1.0, 0.24 / Math.max(peak, 0.08)) * (h * 0.34) / 0.24;

    for (let i = 0; i < samples; i++) {
      const x = (i / (samples - 1)) * w;
      const y = midY + buf[startIdx + i] * gain;
      if (i === 0) ctx2d.moveTo(x, y);
      else ctx2d.lineTo(x, y);
    }
    ctx2d.stroke();
    ctx2d.restore();
  }

  const HALL_THRESHOLD_DB = -22;
  let lastLoopMs = performance.now();
  let voicedAccumMs = 0;
  let silenceAccumMs = 0;
  let smoothedDb = null;
  let stanzaPassesDone = 0;
  let passWrapArmed = false;
  let activeStaffRefs = null;
  let voiceTracePoints = [];
  let lastTraceX = -10;

  function clearStaffTrace() {
    if (activeStaffRefs && activeStaffRefs.cells) {
      for (const c of activeStaffRefs.cells) {
        c.dot.classList.remove('active', 'settled');
      }
      activeStaffRefs.lastActiveIdx = -1;
    }
  }

  function resetFollowCounters(startProgress = 0) {
    lastLoopMs = performance.now();
    voicedAccumMs = startProgress > 0 ? startProgress * currentStanzaTargetMs() : 0;
    silenceAccumMs = 0;
    stanzaPassesDone = 0;
    passWrapArmed = false;
    clearStaffTrace();
  }

  const STAFF_X0 = 24;
  const STAFF_SPAN = 952;

  const COACH_TIPS = {
    high: [
      'Slightly high — soften your jaw and relax the vocal folds to settle down.',
      'Slightly high — drop your shoulders and let the tone rest into your chest.',
      'Slightly high — ease throat tension; exhale a warm, unforced breath.',
    ],
    low: [
      'Slightly low — engage gentle belly support and steady your airflow.',
      'Slightly low — increase steady air volume without pushing from the throat.',
      'Slightly low — lift the soft palate slightly and let the tone project forward.',
    ],
    steady: [
      'Steady on pitch — keep that relaxed, even airflow.',
      'Centered — effortless breath and open throat.',
    ],
  };

  let coachZone = null;
  let coachHoldMs = 0;
  let coachLastTipMs = 0;
  let coachTipIdx = { high: 0, low: 0, steady: 0 };

  function clearVoiceCoach() {
    coachZone = null;
    coachHoldMs = 0;
    if (el.voiceCoachBanner) {
      el.voiceCoachBanner.textContent = '';
      el.voiceCoachBanner.className = 'voice-coach-banner';
    }
  }

  function updateVoiceCoach(semis, expectedLvl, dt, nowMs) {
    if (!state.voiceCoach || !el.voiceCoachBanner || state.mode === 'hall') {
      clearVoiceCoach();
      return;
    }
    if (semis === null || homeostasis.stableFrames < 2) {
      coachHoldMs = Math.max(0, coachHoldMs - dt * 0.5);
      return;
    }
    const diff = semis - expectedLvl * state.intervalSemitones;
    const zone = Math.abs(diff) <= state.toleranceSemitones
      ? 'steady'
      : (diff > 0 ? 'high' : 'low');

    if (zone === coachZone) {
      coachHoldMs += dt;
    } else {
      coachZone = zone;
      coachHoldMs = dt;
    }

    const thresholdMs = zone === 'steady' ? 850 : 650;
    if (coachHoldMs >= thresholdMs && (nowMs - coachLastTipMs >= 3600 || !el.voiceCoachBanner.classList.contains('show'))) {
      const pool = COACH_TIPS[zone];
      const idx = coachTipIdx[zone] % pool.length;
      coachTipIdx[zone] += 1;
      coachLastTipMs = nowMs;
      el.voiceCoachBanner.textContent = pool[idx];
      el.voiceCoachBanner.className = 'voice-coach-banner show ' + (zone === 'steady' ? 'steady' : 'adjust');
    }
  }

  function stanzaRepeatCount(stanza) {
    if (!stanza || !stanza.role) return 1;
    const m = stanza.role.match(/×(\d+)/);
    return m ? Math.max(1, Number(m[1])) : 1;
  }

  function currentStanzaTargetMs() {
    const chant = CHANTS[state.currentChant];
    const stanza = chant && chant.stanzas[state.selectedStanza];
    if (!stanza) return 3500;
    const textLen = stanza.segments.reduce((sum, s) => sum + s.text.length, 0);
    return Math.max(2200, textLen * 85);
  }

  function micLoop() {
    if (!micActive || !analyser) return;
    const nowMs = performance.now();
    const dt = Math.min(120, Math.max(0, nowMs - lastLoopMs));
    lastLoopMs = nowMs;

    const buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);

    // Calm dBFS level meter from RMS of the current frame
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) sumSq += buf[i] * buf[i];
    const rms = Math.sqrt(sumSq / buf.length);
    const rawDb = rms > 1e-5 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;
    smoothedDb = smoothedDb === null ? rawDb : smoothedDb * 0.65 + rawDb * 0.35;
    if (el.dbFill && el.dbVal) {
      const pct = Math.max(0, Math.min(100, ((smoothedDb + 60) / 60) * 100));
      el.dbFill.style.width = `${pct.toFixed(0)}%`;
      el.dbFill.classList.toggle('hall', smoothedDb >= HALL_THRESHOLD_DB && smoothedDb <= -8);
      el.dbFill.classList.toggle('hot', smoothedDb > -8);
      if (el.dbHallMark) el.dbHallMark.classList.toggle('reached', smoothedDb >= HALL_THRESHOLD_DB);
      el.dbVal.textContent = `${Math.round(smoothedDb)} dB`;
    }

    const hz = detectPitchHz(buf, audioCtx.sampleRate);
    const semis = homeostasis.smoothPitch(hz, state.baseHz, state.octaveFold);

    let settled = false;
    let currentY = null;
    const targetMs = currentStanzaTargetMs();
    if (semis === null || homeostasis.stableFrames < 2) {
      el.voiceBead.classList.remove('active', 'settled');
      clearStaffTrace();
      silenceAccumMs += dt;
      // If user pauses after chanting most/all of the line, arm a fresh pass on next voice
      if (voicedAccumMs >= targetMs * 0.65 && silenceAccumMs >= 360) {
        passWrapArmed = true;
      }
    } else {
      if (passWrapArmed) {
        passWrapArmed = false;
        voicedAccumMs = 0;
        clearStaffTrace();
      }
      silenceAccumMs = 0;
      voicedAccumMs += dt;

      // Map [-interval*2.4, +interval*2.4] semitones calmly onto [104px..8px]
      const span = state.intervalSemitones * 2.4;
      const clamped = Math.max(-span, Math.min(span, semis));
      // 0 semis -> 56px; +1 step -> 36px; +2 -> 16px; -1 -> 76px; -2 -> 96px
      const yPx = 56 - (clamped / state.intervalSemitones) * 20;
      currentY = Math.max(8, Math.min(104, yPx));
      el.voiceBead.style.top = `${currentY.toFixed(1)}px`;
      el.voiceBead.classList.add('active');

      const targetSemis = state.targetLevel * state.intervalSemitones;
      settled = Math.abs(semis - targetSemis) <= state.toleranceSemitones;
      el.voiceBead.classList.toggle('settled', settled);

      let expectedLvl = state.targetLevel;
      if (state.lineStaff && activeStaffRefs && activeStaffRefs.cells.length > 0) {
        const progress = Math.min(0.9999, voicedAccumMs / targetMs);
        const cells = activeStaffRefs.cells;
        let activeIdx = Math.min(cells.length - 1, Math.floor(progress * cells.length));
        for (let i = 0; i < cells.length; i++) {
          if (progress >= cells[i].p0 && progress <= cells[i].p1) {
            activeIdx = i;
            break;
          }
        }
        if (activeStaffRefs.lastActiveIdx !== undefined && activeStaffRefs.lastActiveIdx !== activeIdx && activeStaffRefs.lastActiveIdx >= 0) {
          cells[activeStaffRefs.lastActiveIdx].dot.classList.remove('active', 'settled');
        }
        activeStaffRefs.lastActiveIdx = activeIdx;
        const cell = cells[activeIdx];
        expectedLvl = cell.level;
        const staffSettled = Math.abs(semis - expectedLvl * state.intervalSemitones) <= state.toleranceSemitones;
        // Map [-1.5..+1.5] steps onto [34px..2px] inside 36px .syl-staff (0 -> 18px, +1 -> 7px, -1 -> 29px)
        const dotY = Math.max(3, Math.min(33, 18 - (semis / state.intervalSemitones) * 11));
        cell.dot.style.top = `${dotY.toFixed(1)}px`;
        cell.dot.classList.add('active');
        cell.dot.classList.toggle('settled', staffSettled);
      }
      updateVoiceCoach(semis, expectedLvl, dt, nowMs);
    }
    if (semis === null || homeostasis.stableFrames < 2) {
      updateVoiceCoach(null, state.targetLevel, dt, nowMs);
    }

    // Breath-cadence voice following: respect explicit repeats (e.g. ×3) before advancing
    if (state.followVoice && voicedAccumMs >= targetMs * 0.85 && silenceAccumMs >= 380) {
      const chant = CHANTS[state.currentChant];
      const curStanza = chant && chant.stanzas[state.selectedStanza];
      const needed = stanzaRepeatCount(curStanza);
      stanzaPassesDone += 1;
      if (stanzaPassesDone < needed) {
        voicedAccumMs = 0;
        silenceAccumMs = 0;
        passWrapArmed = true;
      } else if (chant && state.selectedStanza + 1 < chant.stanzas.length) {
        state.selectedStanza += 1;
        state.selectedSegment = null;
        state.targetLevel = chant.stanzas[state.selectedStanza].targetLevel;
        resetFollowCounters();
        updateHorizonTarget();
        renderChant();
        const targetEl = el.stanzaList.children[state.selectedStanza];
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else {
        voicedAccumMs = 0;
        silenceAccumMs = 0;
        passWrapArmed = true;
      }
    }

    drawWaveform(buf, settled, currentY);
    micRaf = requestAnimationFrame(micLoop);
  }

  async function toggleMic() {
    if (state.mode === 'hall') {
      whisper('Microphone stays off in Hall Mode.');
      return;
    }
    if (micActive) {
      stopMic();
      whisper('Microphone stopped.');
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      whisper('Mic requires http://localhost or https:// (browsers block mic on file://).', 4200);
      return;
    }
    try {
      const ctx = ensureAudioCtx();
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
      micSource = ctx.createMediaStreamSource(micStream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      micSource.connect(analyser);
      micActive = true;
      homeostasis.resetPitch();
      el.btnMic.classList.add('active');
      el.btnMic.textContent = 'Listening…';
      el.micStatus.textContent = 'In-RAM · not saved';
      micLoop();
    } catch (err) {
      const name = err && err.name ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        whisper('Mic permission denied — allow microphone in browser site settings.', 3800);
      } else if (name === 'NotFoundError') {
        whisper('No microphone device found.', 3200);
      } else {
        whisper(`Microphone unavailable (${name || 'blocked'}).`, 3200);
      }
    }
  }

  function stopMic() {
    micActive = false;
    cancelAnimationFrame(micRaf);
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    if (micSource) {
      try { micSource.disconnect(); } catch (_) {}
      micSource = null;
    }
    analyser = null;
    el.btnMic.classList.remove('active');
    el.btnMic.textContent = 'Listen (Mic)';
    el.micStatus.textContent = 'In-RAM only';
    el.voiceBead.classList.remove('active', 'settled');
    smoothedDb = null;
    if (el.dbFill && el.dbVal) {
      el.dbFill.style.width = '0%';
      el.dbFill.classList.remove('hall', 'hot');
      if (el.dbHallMark) el.dbHallMark.classList.remove('reached');
      el.dbVal.textContent = '— dB';
    }
    clearVoiceCoach();
    clearWaveform();
  }

  // =========================================================================
  // 8. CHANT RENDERING
  // =========================================================================
  const FAM_STATES = [
    { symbol: '◦', label: '◦ New' },
    { symbol: '◐', label: '◐ Practicing' },
    { symbol: '●', label: '● Comfortable' },
  ];

  function updateSummaryLine() {
    const cents = Math.round(state.toleranceSemitones * 100);
    const tolWord = cents >= 50 ? 'Wide' : cents >= 35 ? 'Standard' : 'Focused';
    el.practiceSummary.textContent = `${hzToNoteName(state.baseHz)} · ±${state.intervalSemitones} st · ${tolWord} (±${cents}¢)`;
  }

  function updateFamiliarityUI() {
    const lvl = state.familiarity[state.currentChant] || 0;
    const info = FAM_STATES[lvl] || FAM_STATES[0];
    el.btnFamiliarity.textContent = info.label;
    el.btnFamiliarity.classList.toggle('active', lvl === 2);
    Array.from(el.chantSelect.options).forEach((opt) => {
      if (!opt.dataset.baseLabel) opt.dataset.baseLabel = opt.textContent.replace(/^[◦◐●]\s*/, '');
      const f = state.familiarity[opt.value] || 0;
      const sym = FAM_STATES[f]?.symbol || '◦';
      opt.textContent = `${sym} ${opt.dataset.baseLabel}`;
    });
  }

  function staffLevelToY(lvl) {
    if (lvl >= 2) return 10;
    if (lvl === 1) return 19;
    if (lvl === 0) return 28;
    if (lvl === -1) return 37;
    return 46;
  }

  function splitPaliSyllables(text) {
    // Keep bracketed cues like (BOW DOWN) as trailing non-syllable text
    const words = text.split(/(\([^)]*\)|\s+|-)/);
    const out = [];
    const VOWELS = 'aāiīuūeo';
    const LONG_VOWELS = 'āīūeo';
    const ASPIRATED = new Set(['bh', 'dh', 'ḍh', 'gh', 'jh', 'kh', 'ph', 'th', 'ṭh']);

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const token = words[wIdx];
      if (!token) continue;
      if (/^\([^)]*\)$/.test(token)) {
        out.push({ text: token, isNote: false, isLong: false, wordGap: true, hasNextInWord: false });
        continue;
      }
      if (/^[\s-]+$/.test(token)) {
        if (out.length > 0 && /\s/.test(token)) {
          out[out.length - 1].wordGap = true;
        }
        if (token === '-' && out.length > 0) {
          out[out.length - 1].text += '-';
          out[out.length - 1].hasNextInWord = false;
        }
        continue;
      }
      const lower = token.toLowerCase();
      const nuclei = [];
      for (let i = 0; i < lower.length; i++) {
        if (VOWELS.includes(lower[i])) nuclei.push(i);
      }
      if (nuclei.length === 0) {
        out.push({ text: token, isNote: false, isLong: false, wordGap: false, hasNextInWord: false });
        continue;
      }
      const bounds = [0];
      for (let n = 0; n < nuclei.length - 1; n++) {
        const v1 = nuclei[n];
        const v2 = nuclei[n + 1];
        const between = lower.slice(v1 + 1, v2).replace(/[^a-zāīūṅñṭḍṇḷṁ]/g, '');
        if (between.length <= 1 || (between.length === 2 && ASPIRATED.has(between))) {
          bounds.push(v1 + 1);
        } else {
          // Closed syllable: first consonant closes the syllable (e.g. bud-dho, sam-mā)
          bounds.push(Math.min(v2, v1 + 2));
        }
      }
      bounds.push(token.length);

      for (let s = 0; s < bounds.length - 1; s++) {
        const syl = token.slice(bounds[s], bounds[s + 1]);
        const sylLow = syl.toLowerCase();
        const hasLongVowel = Array.from(sylLow).some((c) => LONG_VOWELS.includes(c)) || sylLow.includes('ay');
        const endsWithM = /[ṁṅ][^aāiīuūeo]*$/i.test(sylLow);
        const endsWithConsonant = /[bcdfghjklmnpqrstvwxyzṭḍṇḷñ][^aāiīuūeo]*$/i.test(sylLow.replace(/[.,;:!?'"’”]+$/g, ''));
        out.push({
          text: syl,
          isNote: true,
          isLong: hasLongVowel || endsWithM || endsWithConsonant,
          wordGap: false,
          hasNextInWord: s < bounds.length - 2,
        });
      }
    }
    return out;
  }

  function appendAnnotatedSyllable(container, text) {
    // Match retroflex (ḍh, ṭh, ḍ, ṭ, ṇ, ḷ) and aspirated clusters before standalone unaspirated (k, p, t)
    const tokenRe = /(ḍh|ṭh|[ḍṭṇḷ]|kh|ph|th|bh|dh|gh|jh|[kpt])/gi;
    let lastIdx = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > lastIdx) {
        container.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));
      }
      const chunk = m[0];
      const low = chunk.toLowerCase();
      if (low === 'ḍh' || low === 'ṭh' || low === 'ḍ' || low === 'ṭ' || low === 'ṇ' || low === 'ḷ') {
        const sp = document.createElement('span');
        sp.className = 'c-retro';
        sp.title = 'Retroflex: curl tongue tip back against palate';
        sp.textContent = chunk;
        container.appendChild(sp);
      } else if (low === 'k' || low === 'p' || low === 't') {
        const sp = document.createElement('span');
        sp.className = 'c-unasp';
        sp.title = `Unaspirated ${low}: no puff of breath (as in ${low === 'k' ? 'skin' : low === 'p' ? 'spot' : 'stop'})`;
        sp.textContent = chunk;
        container.appendChild(sp);
      } else {
        container.appendChild(document.createTextNode(chunk));
      }
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
  }

  function buildSyllableStaffLine(stanza, idx, isSelected) {
    const wrap = document.createElement('div');
    wrap.className = 'line-staff-wrap';

    const labels = document.createElement('div');
    labels.className = 'staff-labels';
    labels.setAttribute('aria-hidden', 'true');
    const hiLbl = document.createElement('span');
    hiLbl.textContent = hzToNoteName(levelToHz(1));
    const baseLbl = document.createElement('span');
    baseLbl.className = 'base';
    baseLbl.textContent = hzToNoteName(levelToHz(0));
    const loLbl = document.createElement('span');
    loLbl.textContent = hzToNoteName(levelToHz(-1));
    labels.appendChild(hiLbl);
    labels.appendChild(baseLbl);
    labels.appendChild(loLbl);

    const row = document.createElement('div');
    row.className = 'staff-syl-row';

    const cells = [];
    const totalChars = Math.max(1, stanza.segments.reduce((s, seg) => s + seg.text.length, 0));
    let charCursor = 0;

    stanza.segments.forEach((seg, segIdx) => {
      const syls = splitPaliSyllables(seg.text);
      const isSegActive = isSelected && state.selectedSegment === segIdx;
      const lvlCls = seg.level === 1 ? 'p-high' : seg.level === -1 ? 'p-low' : 'p-base';
      const segLen = Math.max(1, seg.text.length);
      let segSylChars = 0;

      syls.forEach((syl) => {
        const cell = document.createElement('span');
        cell.className = 'syl-cell' + (syl.wordGap ? ' word-gap' : '');

        const staff = document.createElement('span');
        staff.className = 'syl-staff';
        staff.setAttribute('aria-hidden', 'true');
        const midLine = document.createElement('span');
        midLine.className = 'syl-staff-mid';
        staff.appendChild(midLine);

        if (syl.isNote) {
          const pill = document.createElement('span');
          pill.className = `syl-note-pill ${syl.isLong ? 'long' : 'short'} lvl-${seg.level}`;
          staff.appendChild(pill);
        }

        let dot = null;
        const sylP0 = (charCursor + segSylChars) / totalChars;
        const sylP1 = (charCursor + segSylChars + syl.text.length) / totalChars;
        if (isSelected && syl.isNote) {
          dot = document.createElement('span');
          dot.className = 'syl-voice-dot';
          staff.appendChild(dot);
          cells.push({ dot, level: seg.level, p0: sylP0, p1: sylP1 });
        }
        segSylChars += syl.text.length;

        const txt = document.createElement('span');
        const lenCls = syl.isNote ? (syl.isLong ? ' syl-full' : ' syl-half') : '';
        txt.className = `syl-text ${lvlCls}${lenCls}` + (isSegActive ? ' seg-active' : '');
        appendAnnotatedSyllable(txt, syl.text);
        if (syl.hasNextInWord) {
          const sep = document.createElement('span');
          sep.className = 'syl-sep';
          sep.textContent = '·';
          txt.appendChild(sep);
        }

        cell.appendChild(staff);
        cell.appendChild(txt);
        cell.addEventListener('click', (e) => {
          e.stopPropagation();
          state.selectedStanza = idx;
          state.selectedSegment = segIdx;
          state.targetLevel = seg.level;
          resetFollowCounters(syl.isNote ? sylP0 : 0);
          updateHorizonTarget();
          renderChant();
          if (state.mode === 'practice') {
            playReferencePitch(seg.level);
          }
        });
        row.appendChild(cell);
      });
      charCursor += segLen;
    });

    if (isSelected) {
      activeStaffRefs = { cells, lastActiveIdx: -1 };
    }

    wrap.appendChild(labels);
    wrap.appendChild(row);
    return wrap;
  }

  function updateStanzaNav() {
    const chant = CHANTS[state.currentChant];
    const total = chant ? chant.stanzas.length : 1;
    if (el.stanzaCounter) {
      el.stanzaCounter.textContent = `${state.selectedStanza + 1} / ${total}`;
    }
    if (el.btnPrevStanza) el.btnPrevStanza.disabled = state.selectedStanza <= 0;
    if (el.btnNextStanza) el.btnNextStanza.disabled = state.selectedStanza >= total - 1;
  }

  function goToStanza(idx, playTone = false) {
    const chant = CHANTS[state.currentChant];
    if (!chant || idx < 0 || idx >= chant.stanzas.length) return;
    state.selectedStanza = idx;
    state.selectedSegment = null;
    state.targetLevel = chant.stanzas[idx].targetLevel;
    resetFollowCounters();
    updateHorizonTarget();
    renderChant();
    const targetEl = el.stanzaList.children[idx];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (playTone && state.mode === 'practice') {
      playReferencePitch(state.targetLevel);
    }
  }

  function renderChant() {
    const chant = CHANTS[state.currentChant];
    el.chantTitle.textContent = chant.title;
    el.stanzaList.innerHTML = '';
    activeStaffRefs = null;
    updateFamiliarityUI();
    updateStanzaNav();

    chant.stanzas.forEach((stanza, idx) => {
      const div = document.createElement('div');
      div.className = 'stanza' + (idx === state.selectedStanza ? ' selected' : '');
      div.setAttribute('role', 'button');
      div.setAttribute('tabindex', '0');

      const roleRow = document.createElement('div');
      roleRow.className = 'stanza-role';
      roleRow.innerHTML = `<span>${stanza.role}</span><span>${
        stanza.targetLevel === 1 ? '↑ High' : stanza.targetLevel === -1 ? '↓ Low' : '— Base'
      }</span>`;

      const pali = document.createElement('div');
      pali.className = 'pali-line';
      stanza.segments.forEach((seg, segIdx) => {
        const span = document.createElement('span');
        span.textContent = seg.text;
        const isSegActive = idx === state.selectedStanza && state.selectedSegment === segIdx;
        span.className =
          (seg.level === 1 ? 'p-high' : seg.level === -1 ? 'p-low' : 'p-base') +
          (isSegActive ? ' seg-active' : '');
        span.addEventListener('click', (e) => {
          e.stopPropagation();
          state.selectedStanza = idx;
          state.selectedSegment = segIdx;
          state.targetLevel = seg.level;
          updateHorizonTarget();
          renderChant();
          if (state.mode === 'practice') {
            playReferencePitch(seg.level);
          }
        });
        pali.appendChild(span);
      });

      const eng = document.createElement('div');
      eng.className = 'eng-line' + (state.showEnglish ? '' : ' hidden');
      eng.textContent = stanza.en;

      div.appendChild(roleRow);
      if (state.lineStaff) {
        div.appendChild(buildSyllableStaffLine(stanza, idx, idx === state.selectedStanza));
      } else {
        div.appendChild(pali);
      }
      div.appendChild(eng);

      const selectAndHear = () => {
        state.selectedStanza = idx;
        state.selectedSegment = null;
        state.targetLevel = stanza.targetLevel;
        resetFollowCounters();
        updateHorizonTarget();
        renderChant();
        if (state.mode === 'practice') {
          playReferencePitch(stanza.targetLevel);
        }
      };

      div.addEventListener('click', selectAndHear);
      div.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectAndHear();
        }
      });

      el.stanzaList.appendChild(div);
    });
  }

  // =========================================================================
  // 9. UI EVENT BINDINGS (0 ms userAgency)
  // =========================================================================
  el.btnInfo.addEventListener('click', () => {
    const open = el.infoCard.classList.toggle('open');
    el.btnInfo.setAttribute('aria-expanded', String(open));
  });

  el.btnTheme.addEventListener('click', () => {
    state.themeIdx = (state.themeIdx + 1) % state.themes.length;
    const theme = state.themes[state.themeIdx];
    document.documentElement.setAttribute('data-theme', theme.id);
    el.btnTheme.textContent = theme.label;
  });

  function setMode(mode) {
    state.mode = mode;
    const isPractice = mode === 'practice';
    el.modePractice.classList.toggle('active', isPractice);
    el.modeHall.classList.toggle('active', !isPractice);
    el.modePractice.setAttribute('aria-selected', String(isPractice));
    el.modeHall.setAttribute('aria-selected', String(!isPractice));
    el.pitchPanel.classList.toggle('hall-muted', !isPractice);
    el.pitchPanel.classList.toggle('hall-only', !isPractice);
    el.practiceDot.style.display = isPractice ? 'inline-block' : 'none';

    if (!isPractice) {
      fadeOutBells(900, { includeDrone: true });
      stopMic();
      whisper('Hall Mode — audio muted & mic off.');
    } else {
      whisper('Solo Practice — tap any tone or stanza to hear pitch.');
    }
  }

  el.modePractice.addEventListener('click', () => setMode('practice'));
  el.modeHall.addEventListener('click', () => setMode('hall'));

  el.btnEnglish.addEventListener('click', () => {
    state.showEnglish = !state.showEnglish;
    el.btnEnglish.classList.toggle('active', state.showEnglish);
    el.btnEnglish.textContent = state.showEnglish ? 'Pāli + English' : 'Pāli Only';
    renderChant();
  });

  el.btnSilence.addEventListener('click', () => {
    fadeOutBells(1400, { includeDrone: true });
    whisper('Fading out gently.');
  });

  el.btnToolsToggle.addEventListener('click', () => {
    const open = el.toolsDrawer.classList.toggle('open');
    el.btnToolsToggle.setAttribute('aria-expanded', String(open));
    el.btnToolsToggle.textContent = open ? 'Practice Tools ▴' : 'Practice Tools ▾';
  });

  el.toleranceSelect.value = String(state.toleranceSemitones.toFixed(2));
  el.toleranceSelect.addEventListener('change', (e) => {
    state.toleranceSemitones = parseFloat(e.target.value);
    updateSummaryLine();
    saveLocalState();
  });

  el.btnFamiliarity.addEventListener('click', () => {
    const cur = state.familiarity[state.currentChant] || 0;
    const next = (cur + 1) % 3;
    state.familiarity[state.currentChant] = next;
    updateFamiliarityUI();
    saveLocalState();
    whisper(`Marked: ${FAM_STATES[next].label}`);
  });

  el.btnResetProgress.addEventListener('click', () => {
    state.familiarity = {};
    saveLocalState();
    updateFamiliarityUI();
    whisper('Local familiarity marks cleared.');
  });

  el.basePitchSelect.addEventListener('change', (e) => {
    state.baseHz = parseFloat(e.target.value);
    updateTriadLabels();
    updateSummaryLine();
    renderChant();
    if (state.droneOn && droneVoice) {
      fadeOutVoice(droneVoice, 250);
      droneVoice = createHarmonicVoice(state.baseHz, droneTargetGain());
    }
    if (state.activeToneLevel !== null) {
      const lvl = state.activeToneLevel;
      state.activeToneLevel = null;
      playReferencePitch(lvl);
    }
  });

  el.intervalSelect.addEventListener('change', (e) => {
    state.intervalSemitones = parseInt(e.target.value, 10);
    updateTriadLabels();
    updateSummaryLine();
    renderChant();
  });

  el.toneVolSlider.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10);
    state.toneVolume = pct / 100;
    el.toneVolVal.textContent = `${pct}%`;
    if (activeVoice && audioCtx) {
      const targetGain = 0.02 + state.toneVolume * 0.42;
      activeVoice.masterGain.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.04);
    }
    if (droneVoice && audioCtx) {
      droneVoice.masterGain.gain.setTargetAtTime(droneTargetGain(), audioCtx.currentTime, 0.04);
    }
  });

  el.btnStepUp.addEventListener('click', () => runStepDrill(1));
  el.btnStepDown.addEventListener('click', () => runStepDrill(-1));
  el.btnCatchLeader.addEventListener('click', runCatchLeader);
  el.btnOctaveFold.addEventListener('click', () => {
    state.octaveFold = !state.octaveFold;
    el.btnOctaveFold.classList.toggle('active', state.octaveFold);
    el.btnOctaveFold.textContent = `Octave: ${state.octaveFold ? 'Fold' : 'Exact'}`;
    homeostasis.resetPitch();
    whisper(state.octaveFold ? 'Octave-fold on (A2 ↔ A3 align on BASE).' : 'Exact octave matching.');
  });
  el.btnFollowVoice.addEventListener('click', () => {
    state.followVoice = !state.followVoice;
    el.btnFollowVoice.classList.toggle('active', state.followVoice);
    el.btnFollowVoice.textContent = `Follow: ${state.followVoice ? 'Voice' : 'Off'}`;
    resetFollowCounters();
    if (state.followVoice && !micActive) {
      whisper('Turn on Listen (Mic) to auto-scroll with your chanting.');
    } else {
      whisper(state.followVoice ? 'Auto-scrolls on breath pause after each stanza.' : 'Manual scrolling.');
    }
  });

  if (el.btnPrevStanza) {
    el.btnPrevStanza.addEventListener('click', () => goToStanza(state.selectedStanza - 1, true));
  }
  if (el.btnRepeatStanza) {
    el.btnRepeatStanza.addEventListener('click', () => {
      goToStanza(state.selectedStanza, true);
      whisper('Restarted current line.');
    });
  }
  if (el.btnNextStanza) {
    el.btnNextStanza.addEventListener('click', () => goToStanza(state.selectedStanza + 1, true));
  }
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToStanza(state.selectedStanza - 1, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToStanza(state.selectedStanza + 1, true);
    }
  });

  function updateHorizonToggleButton() {
    if (!el.btnHorizon) return;
    el.btnHorizon.classList.toggle('active', state.showHorizon);
    el.btnHorizon.setAttribute('aria-pressed', String(state.showHorizon));
    el.btnHorizon.textContent = `Graph: ${state.showHorizon ? 'On' : 'Off'}`;
    if (el.pitchPanel) {
      el.pitchPanel.classList.toggle('graph-hidden', !state.showHorizon);
    }
  }

  if (el.btnHorizon) {
    el.btnHorizon.addEventListener('click', () => {
      state.showHorizon = !state.showHorizon;
      updateHorizonToggleButton();
      saveLocalState();
      whisper(state.showHorizon ? 'Top pitch graph shown.' : 'Top pitch graph hidden.');
    });
  }

  function updateLineStaffButton() {
    if (!el.btnLineStaff) return;
    el.btnLineStaff.classList.toggle('active', state.lineStaff);
    el.btnLineStaff.setAttribute('aria-pressed', String(state.lineStaff));
    el.btnLineStaff.textContent = `Staff: ${state.lineStaff ? 'On' : 'Off'}`;
  }

  if (el.btnLineStaff) {
    el.btnLineStaff.addEventListener('click', () => {
      state.lineStaff = !state.lineStaff;
      updateLineStaffButton();
      saveLocalState();
      renderChant();
      whisper(state.lineStaff ? 'Line contour staff shown above each line.' : 'Line contour staff hidden.');
    });
  }

  function updateVoiceCoachButton() {
    if (!el.btnVoiceCoach) return;
    el.btnVoiceCoach.classList.toggle('active', state.voiceCoach);
    el.btnVoiceCoach.setAttribute('aria-pressed', String(state.voiceCoach));
    el.btnVoiceCoach.textContent = `Tips: ${state.voiceCoach ? 'On' : 'Off'}`;
    if (!state.voiceCoach) clearVoiceCoach();
  }

  if (el.btnVoiceCoach) {
    el.btnVoiceCoach.addEventListener('click', () => {
      state.voiceCoach = !state.voiceCoach;
      updateVoiceCoachButton();
      saveLocalState();
      whisper(state.voiceCoach ? 'Gentle vocal technique tips enabled.' : 'Vocal technique tips hidden.');
    });
  }

  el.btnAnchorRoom.addEventListener('click', () => {
    if (!micActive || !homeostasis.lastRawHz) {
      whisper('Turn on Listen (Mic) while someone chants to lock room pitch.');
      return;
    }
    state.baseHz = homeostasis.lastRawHz;
    state.targetLevel = 0;
    homeostasis.resetPitch();
    updateTriadLabels();
    updateHorizonTarget();
    whisper(`BASE locked to room pitch (${hzToNoteName(state.baseHz)} · ${Math.round(state.baseHz)} Hz).`);
  });
  el.btnDrone.addEventListener('click', toggleDrone);

  el.btnAutoFade.addEventListener('click', () => {
    state.autoFade = !state.autoFade;
    el.btnAutoFade.classList.toggle('active', state.autoFade);
    el.btnAutoFade.textContent = `Auto-fade: ${state.autoFade ? 'On' : 'Off'}`;
    whisper(state.autoFade ? 'Tone will gently fade after ~5 s.' : 'Tone stays on until tapped.');
  });

  el.toneBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const lvl = Number(btn.dataset.level);
      state.targetLevel = lvl;
      updateHorizonTarget();
      playReferencePitch(lvl);
    });
  });

  el.chantSelect.addEventListener('change', (e) => {
    state.currentChant = e.target.value;
    state.selectedStanza = 0;
    state.selectedSegment = null;
    resetFollowCounters();
    state.targetLevel = CHANTS[state.currentChant].stanzas[0].targetLevel;
    updateHorizonTarget();
    renderChant();
  });

  el.btnMic.addEventListener('click', toggleMic);

  // Initial render
  updateTriadLabels();
  updateSummaryLine();
  updateHorizonToggleButton();
  updateLineStaffButton();
  updateVoiceCoachButton();
  updateHorizonTarget();
  renderChant();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
