/**
 * CozyAudio — zero-asset Web Audio synthesizer for re:spec Starwood Island.
 *
 * Strictly muted by default (`enabled = false`) until explicitly toggled on, and
 * creates/resumes AudioContext only after a user gesture (`unlock()`).
 */
import {
  foleyForItem,
  isFoleyKind,
  MATERIAL_PLACE_PRESET,
  PENTATONIC_HZ,
  voiceProfileFor,
  type FoleyKind,
} from "./synthConfig";

export interface AmbienceInput {
  rain: number;
  wind: number;
  inRoom: boolean;
}

interface AmbienceNodes {
  waveGain: GainNode;
  waveFilter: BiquadFilterNode;
  rainGain: GainNode;
  rainFilter: BiquadFilterNode;
  windGain: GainNode;
  lfo: OscillatorNode;
  sources: AudioBufferSourceNode[];
}

export class CozyAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private ambience: AmbienceNodes | null = null;
  private _enabled = false;
  private unlocked = false;
  private popCursor = 0;
  private disposed = false;

  get enabled(): boolean {
    return this._enabled;
  }

  /** Call inside a pointer/key gesture handler to allow Web Audio playback once enabled. */
  unlock(): void {
    if (this.disposed) return;
    this.unlocked = true;
    if (this._enabled) this.ensureContext();
  }

  setEnabled(on: boolean): void {
    if (this.disposed) return;
    this._enabled = on;
    if (on) {
      if (this.unlocked) this.ensureContext();
      if (this.ctx && this.master) {
        if (this.ctx.state === "suspended") void this.ctx.resume();
        this.master.gain.setTargetAtTime(0.45, this.ctx.currentTime, 0.04);
      }
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || !this._enabled || !this.unlocked) return null;
    if (typeof window === "undefined") return null;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    if (!this.ctx) {
      try {
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = 0.45;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
        this.noiseBuf = this.buildPinkNoise(ctx, 2.5);
        this.ambience = this.startAmbience(ctx, master, this.noiseBuf);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  private buildPinkNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    // Gentle crossfade loop seam over first/last 512 samples
    const fade = Math.min(512, Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      ch[i] = ch[i] * k + ch[len - fade + i] * (1 - k);
    }
    return buf;
  }

  private startAmbience(ctx: AudioContext, master: GainNode, noise: AudioBuffer): AmbienceNodes {
    const makeNoiseSrc = () => {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.start();
      return s;
    };

    // Ocean waves: lowpassed pink noise modulated by slow 0.11 Hz LFO
    const waveSrc = makeNoiseSrc();
    const waveFilter = ctx.createBiquadFilter();
    waveFilter.type = "lowpass";
    waveFilter.frequency.value = 320;
    const waveBase = ctx.createGain();
    waveBase.gain.value = 0.04;
    const waveGain = ctx.createGain();
    waveGain.gain.value = 1;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoAmp = ctx.createGain();
    lfoAmp.gain.value = 0.022;
    lfo.connect(lfoAmp);
    lfoAmp.connect(waveBase.gain);
    lfo.start();
    waveSrc.connect(waveFilter);
    waveFilter.connect(waveBase);
    waveBase.connect(waveGain);
    waveGain.connect(master);

    // Rain bed
    const rainSrc = makeNoiseSrc();
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.65;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);

    // Wind bed
    const windSrc = makeNoiseSrc();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 380;
    windFilter.Q.value = 1.4;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);

    return { waveGain, waveFilter, rainGain, rainFilter, windGain, lfo, sources: [waveSrc, rainSrc, windSrc] };
  }

  /** Update rain/wave/wind background mix smoothly (safe to call every frame). */
  setAmbience(input: AmbienceInput): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.ambience) return;
    const now = ctx.currentTime;
    const a = this.ambience;
    const muffle = input.inRoom ? 0.35 : 1;
    a.waveFilter.frequency.setTargetAtTime(input.inRoom ? 160 : 320, now, 0.25);
    a.waveGain.gain.setTargetAtTime(muffle, now, 0.25);
    a.rainFilter.frequency.setTargetAtTime(input.inRoom ? 520 : 950, now, 0.25);
    a.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, input.rain)) * 0.14 * muffle, now, 0.25);
    const windLvl = input.inRoom ? 0 : Math.max(0, Math.min(1, (input.wind - 12) / 28)) * 0.06;
    a.windGain.gain.setTargetAtTime(windLvl, now, 0.25);
  }

  /** Per-species cute syllable voice blips. */
  playPetVoice(species: string): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const v = voiceProfileFor(species);
    const t0 = ctx.currentTime;
    for (let i = 0; i < v.syllables; i++) {
      const start = t0 + i * (v.stepMs / 1000);
      const dur = 0.055;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = v.wave;
      const jitter = 0.94 + Math.random() * 0.12;
      osc.frequency.setValueAtTime(v.baseHz * jitter, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, v.endHz * jitter), start + dur);
      filter.type = "lowpass";
      filter.frequency.value = 1800;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      osc.start(start);
      osc.stop(start + dur + 0.01);
    }
  }

  /** Cozy ascending pentatonic UI / placement pop. */
  playPop(stepIndex?: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const idx = stepIndex !== undefined ? Math.abs(stepIndex) % PENTATONIC_HZ.length : this.popCursor++ % PENTATONIC_HZ.length;
    const hz = PENTATONIC_HZ[idx];
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz * 0.85, t0);
    osc.frequency.exponentialRampToValueAtTime(hz, t0 + 0.025);
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.16, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.12);
  }

  /** Bright two-note pentatonic sparkle chime for collecting island items. */
  playCollect(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const notes = [PENTATONIC_HZ[3], PENTATONIC_HZ[5]];
    notes.forEach((hz, i) => {
      const start = ctx.currentTime + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(this.master!);
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  /** Warm three-note pentatonic arpeggio for claiming gifts & level-ups. */
  playCelebrate(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const notes = [PENTATONIC_HZ[0], PENTATONIC_HZ[2], PENTATONIC_HZ[4], PENTATONIC_HZ[5]];
    notes.forEach((hz, i) => {
      const start = ctx.currentTime + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(hz, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(this.master!);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  /** Play a short tone sweep routed to master gain. */
  private playTone(
    ctx: AudioContext,
    t0: number,
    wave: OscillatorType,
    startHz: number,
    endHz: number,
    durSec: number,
    peakGain: number
  ): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(startHz, t0);
    if (endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), t0 + durSec * 0.88);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.01, durSec * 0.16));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.012);
  }

  /** Play a filtered pink-noise puff routed to master gain. */
  private playNoise(
    ctx: AudioContext,
    t0: number,
    filterType: BiquadFilterType,
    freqHz: number,
    q: number,
    durSec: number,
    peakGain: number
  ): void {
    if (!this.master || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freqHz;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.012, durSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0, Math.random() * 1.2, durSec + 0.02);
  }

  /** Studio: cozy rising blip when lifting a placed prop or grabbing a drawer item. */
  playPickup(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    this.playTone(ctx, ctx.currentTime, "sine", 420, 660, 0.065, 0.14);
  }

  /** Studio: crisp notch tick when rotating an item by 90°. */
  playRotate(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    this.playTone(ctx, ctx.currentTime, "triangle", 760, 540, 0.035, 0.13);
  }

  /** Studio: soft low muted thud when dropping on an invalid or blocked tile. */
  playInvalid(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime;
    this.playTone(ctx, t0, "sine", 155, 92, 0.115, 0.15);
    this.playNoise(ctx, t0, "lowpass", 260, 0.7, 0.09, 0.07);
  }

  /** Studio: material-distinct tactile placement pop when an item lands. */
  playPlace(kindOrItemId: FoleyKind | string): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const kind: FoleyKind = isFoleyKind(kindOrItemId) ? kindOrItemId : foleyForItem(kindOrItemId);
    const p = MATERIAL_PLACE_PRESET[kind];
    const t0 = ctx.currentTime;
    this.playTone(ctx, t0, p.wave, p.startHz, p.endHz, p.durSec, p.gain);
    if (p.overtoneHz && p.overtoneGain) {
      this.playTone(ctx, t0, "sine", p.overtoneHz, p.overtoneHz * 0.94, p.durSec * 0.82, p.overtoneGain);
    }
    if (p.noiseHz && p.noiseGain) {
      this.playNoise(ctx, t0, "bandpass", p.noiseHz, p.noiseQ ?? 1.0, p.durSec, p.noiseGain);
    }
  }

  /** Procedural tactile material foley (wood, stone, ceramic, metal, fabric, water, grass). */
  playFoley(kindOrItemId: FoleyKind | string): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    const kind: FoleyKind = isFoleyKind(kindOrItemId) ? kindOrItemId : foleyForItem(kindOrItemId);
    const t0 = ctx.currentTime;

    if (kind === "wood" || kind === "stone" || kind === "ceramic" || kind === "metal" || kind === "water") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      if (kind === "wood") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(250, t0);
        osc.frequency.exponentialRampToValueAtTime(125, t0 + 0.065);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.2, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
      } else if (kind === "stone") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(180, t0);
        osc.frequency.exponentialRampToValueAtTime(102, t0 + 0.08);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.2, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);
      } else if (kind === "metal") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(1240, t0);
        osc.frequency.exponentialRampToValueAtTime(920, t0 + 0.11);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.13, t0 + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.125);
      } else if (kind === "ceramic") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(980, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.14, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(360, t0);
        osc.frequency.exponentialRampToValueAtTime(740, t0 + 0.08);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.16, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);
      }
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 0.13);
      return;
    }

    // Fabric / grass filtered noise burst
    this.playNoise(ctx, t0, "bandpass", kind === "fabric" ? 420 : 1450, kind === "fabric" ? 0.9 : 1.3, 0.09, 0.15);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this._enabled = false;
    if (this.ambience) {
      for (const s of this.ambience.sources) {
        try {
          s.stop();
        } catch {
          /* ignore */
        }
      }
      try {
        this.ambience.lfo.stop();
      } catch {
        /* ignore */
      }
      this.ambience = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.master = null;
    this.noiseBuf = null;
  }
}
