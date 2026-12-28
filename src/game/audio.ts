import { HEIGHT, NEARNESS_CLOSE, NEARNESS_FAR, WIDTH } from './constants';
import type { Hunter, PlayerState, SaveState, ScreenMode, SurfaceType } from './types';

export class HushAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private gameplayBus: GainNode | null = null;
  private caughtBus: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private echoInput: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private nextBeatTime = 0;
  private caughtActiveUntil = 0;
  private occlusionResolver: ((px: number, py: number, sx: number, sy: number) => number) | null = null;

  setOcclusionResolver(fn: (px: number, py: number, sx: number, sy: number) => number): void {
    this.occlusionResolver = fn;
  }

  init(saveState: SaveState, screenMode: ScreenMode): void {
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        const ctxAudio = new AudioCtx();
        const limiter = ctxAudio.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 6;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.12;
        limiter.connect(ctxAudio.destination);

        const compressor = ctxAudio.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.15;
        compressor.connect(limiter);

        const master = ctxAudio.createGain();
        master.gain.value = saveState.muted ? 0 : saveState.volume;
        master.connect(compressor);

        const gameplayBus = ctxAudio.createGain();
        gameplayBus.gain.value = 0;
        gameplayBus.connect(master);

        const caughtBus = ctxAudio.createGain();
        caughtBus.gain.value = 1;
        caughtBus.connect(master);

        const echoInput = ctxAudio.createGain();
        echoInput.gain.value = 0.55;
        const echoDelay = ctxAudio.createDelay(1.0);
        echoDelay.delayTime.value = 0.23;
        const echoFilter = ctxAudio.createBiquadFilter();
        echoFilter.type = 'lowpass';
        echoFilter.frequency.value = 1050;
        const echoFeedback = ctxAudio.createGain();
        echoFeedback.gain.value = 0.34;
        const echoOut = ctxAudio.createGain();
        echoOut.gain.value = 0.5;

        echoInput.connect(echoDelay);
        echoDelay.connect(echoFilter);
        echoFilter.connect(echoFeedback);
        echoFeedback.connect(echoDelay);
        echoFilter.connect(echoOut);
        echoOut.connect(gameplayBus);

        const ambientGain = ctxAudio.createGain();
        ambientGain.gain.value = 1.0;
        ambientGain.connect(gameplayBus);

        const bufferSize = ctxAudio.sampleRate;
        const noiseBuffer = ctxAudio.createBuffer(1, bufferSize, ctxAudio.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        const droneFilter = ctxAudio.createBiquadFilter();
        droneFilter.type = 'lowpass';
        droneFilter.frequency.value = 130;
        droneFilter.Q.value = 0.8;

        const droneGain = ctxAudio.createGain();
        droneGain.gain.value = 0;

        const oscA = ctxAudio.createOscillator();
        oscA.type = 'sine';
        oscA.frequency.value = 52;

        const oscB = ctxAudio.createOscillator();
        oscB.type = 'triangle';
        oscB.frequency.value = 52.6;

        const oscBGain = ctxAudio.createGain();
        oscBGain.gain.value = 0.35;

        oscA.connect(droneFilter);
        oscB.connect(oscBGain);
        oscBGain.connect(droneFilter);
        droneFilter.connect(droneGain);
        droneGain.connect(ambientGain);

        oscA.start();
        oscB.start();

        this.ctx = ctxAudio;
        this.masterGain = master;
        this.gameplayBus = gameplayBus;
        this.caughtBus = caughtBus;
        this.ambientGain = ambientGain;
        this.echoInput = echoInput;
        this.droneGain = droneGain;
        this.droneFilter = droneFilter;
        this.noiseBuffer = noiseBuffer;
        this.nextBeatTime = ctxAudio.currentTime + 0.35;
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.applyVolume(saveState, screenMode);
    } catch {
      // Ignore blocked audio contexts gracefully
    }
  }

  resetBeatTimer(): void {
    if (this.ctx) {
      this.nextBeatTime = this.ctx.currentTime + 0.35;
    }
  }

  applyVolume(saveState: SaveState, screenMode: ScreenMode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(saveState.muted ? 0 : saveState.volume, now, 0.025);
    }
    if (this.gameplayBus) {
      const active = screenMode === 'playing' || screenMode === 'caught';
      this.gameplayBus.gain.setTargetAtTime(active ? 1 : 0, now, 0.04);
    }
  }

  playStorySlideTurn(isJournal: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Soft low resonance
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isJournal ? 196 : 148, now);
    osc.frequency.exponentialRampToValueAtTime(isJournal ? 112 : 88, now + (isJournal ? 0.9 : 0.6));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(isJournal ? 0.065 : 0.045, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isJournal ? 1.05 : 0.72));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.15);

    // Subtle paper whisper for the torn journal page
    if (isJournal && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.04, now + 0.05);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.4);
    }
  }

  destroy(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.gameplayBus = null;
      this.ambientGain = null;
      this.echoInput = null;
      this.droneGain = null;
      this.droneFilter = null;
      this.noiseBuffer = null;
    }
  }

  playStoneClick(saveState: SaveState, screenMode: ScreenMode): void {
    this.init(saveState, screenMode);
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.04);

    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.14, now + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 2.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.09, now + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.035);
    }
  }

  private createSpatialTarget(
    player: PlayerState,
    sourceX: number,
    sourceY: number,
    maxDist = 440,
    useAmbientDuck = false
  ): GainNode | null {
    if (!this.ctx || !this.gameplayBus) return null;
    const dist = Math.hypot(sourceX - player.x, sourceY - player.y);
    if (dist > maxDist) return null;

    const normDist = dist / maxDist;
    const occlusion = this.occlusionResolver
      ? Math.max(0, Math.min(1, this.occlusionResolver(player.x, player.y, sourceX, sourceY)))
      : 0;

    const gainFactor = Math.pow(Math.max(0, 1 - normDist), 1.3) * (1 - occlusion * 0.42);
    const pan = Math.max(-0.95, Math.min(0.95, (sourceX - player.x) / 260));

    const inputNode = this.ctx.createGain();
    inputNode.gain.value = gainFactor;

    const muffleFilter = this.ctx.createBiquadFilter();
    muffleFilter.type = 'lowpass';
    muffleFilter.frequency.value = occlusion > 0.05 ? 380 + (1 - occlusion) * 1850 : 6500;
    muffleFilter.Q.value = occlusion > 0.05 ? 0.9 : 0.5;
    inputNode.connect(muffleFilter);

    const dryGain = this.ctx.createGain();
    dryGain.gain.value = Math.max(0.18, 1 - normDist * 0.35 - occlusion * 0.38);

    const wetSend = this.ctx.createGain();
    wetSend.gain.value = Math.min(0.92, 0.16 + normDist * 0.5 + occlusion * 0.36);

    const outDest = useAmbientDuck && this.ambientGain ? this.ambientGain : this.gameplayBus;

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      muffleFilter.connect(panner);
      panner.connect(dryGain);
      panner.connect(wetSend);
    } else {
      muffleFilter.connect(dryGain);
      muffleFilter.connect(wetSend);
    }

    dryGain.connect(outDest);
    if (this.echoInput) {
      wetSend.connect(this.echoInput);
    }

    return inputNode;
  }

  private routeThroughFormants(
    sourceNode: AudioNode,
    formants: Array<[number, number, number]>,
    destNode: AudioNode
  ): void {
    if (!this.ctx) return;
    const merge = this.ctx.createGain();
    merge.gain.value = 1.0;
    merge.connect(destNode);

    for (const [freq, q, gainVal] of formants) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.value = gainVal;
      sourceNode.connect(bp);
      bp.connect(g);
      g.connect(merge);
    }
  }

  playBootStep(creeping: boolean, surfaceType: SurfaceType): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = creeping ? 0.022 : 0.048;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(creeping ? 88 : 118, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.06);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(vol, now + 0.008);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

    osc.connect(oscGain);
    oscGain.connect(this.gameplayBus);
    osc.start(now);
    osc.stop(now + 0.075);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';

    let dur = 0.048;
    let noiseVol = vol * 0.55;
    if (surfaceType === 'water') {
      filter.frequency.setValueAtTime(1050, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      filter.Q.value = 1.9;
      dur = 0.14;
      noiseVol = creeping ? vol * 1.1 : vol * 1.5;
    } else if (surfaceType === 'gravel') {
      filter.frequency.value = 2500 + Math.random() * 600;
      filter.Q.value = 1.1;
      dur = 0.085;
      noiseVol = creeping ? vol * 0.85 : vol * 1.35;
    } else {
      filter.frequency.value = 1650;
      filter.Q.value = 1.5;
    }

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(noiseVol, now + 0.006);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.gameplayBus);
    noise.start(now);
    noise.stop(now + dur + 0.015);
  }

  playLooseBeamCreak(player: PlayerState, bx: number, by: number): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, bx, by, 300) || this.gameplayBus;
    if (!dest) return;
    const now = this.ctx.currentTime;
    const dur = 0.24;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const baseF = 165 + Math.random() * 45;
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.linearRampToValueAtTime(baseF * 0.74, now + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 6.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playClothRustle(creeping: boolean): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = creeping ? 0.09 : 0.07;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620 + Math.random() * 140, now);
    filter.Q.value = 1.1;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(creeping ? 0.013 : 0.022, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.gameplayBus);
    noise.start(now);
    noise.stop(now + dur + 0.01);
  }

  playLanternCreak(): void {
    if (!this.ctx || !this.gameplayBus) return;
    const now = this.ctx.currentTime;
    const dur = 0.16;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    const startF = 1120 + Math.random() * 240;
    const endF = startF * (0.86 + Math.random() * 0.24);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + dur);

    filter.type = 'bandpass';
    filter.frequency.value = (startF + endF) * 0.5;
    filter.Q.value = 9.0;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.014, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.gameplayBus);

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playCharacterGasp(): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.21;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.18, now + 0.025);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(this.gameplayBus);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    this.routeThroughFormants(noise, [[760, 4.2, 0.7], [1580, 5.0, 0.55], [2600, 6.0, 0.25]], out);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.linearRampToValueAtTime(420, now + dur);
    const og = this.ctx.createGain();
    og.gain.value = 0.14;
    osc.connect(og);
    this.routeThroughFormants(og, [[780, 4.5, 0.6], [1600, 5.0, 0.4]], out);

    noise.start(now);
    osc.start(now);
    noise.stop(now + dur + 0.02);
    osc.stop(now + dur + 0.02);
  }

  playCharacterScream(): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.52;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.28, now + 0.028);
    out.gain.setValueAtTime(0.24, now + dur * 0.48);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(this.gameplayBus);
    if (this.echoInput) {
      const echoSend = this.ctx.createGain();
      echoSend.gain.value = 0.42;
      out.connect(echoSend);
      echoSend.connect(this.echoInput);
    }

    const glottal = this.ctx.createOscillator();
    glottal.type = 'sawtooth';
    glottal.frequency.setValueAtTime(430, now);
    glottal.frequency.linearRampToValueAtTime(515, now + 0.11);
    glottal.frequency.exponentialRampToValueAtTime(340, now + dur);

    const vib = this.ctx.createOscillator();
    const vibG = this.ctx.createGain();
    vib.frequency.value = 28;
    vibG.gain.value = 18;
    vib.connect(vibG);
    vibG.connect(glottal.frequency);

    const gMix = this.ctx.createGain();
    gMix.gain.value = 0.55;
    glottal.connect(gMix);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nMix = this.ctx.createGain();
    nMix.gain.value = 0.48;
    noise.connect(nMix);

    const vocalFormants: Array<[number, number, number]> = [
      [790, 5.2, 0.72],
      [1490, 6.2, 0.55],
      [2620, 7.0, 0.3],
    ];
    this.routeThroughFormants(gMix, vocalFormants, out);
    this.routeThroughFormants(nMix, vocalFormants, out);

    glottal.start(now);
    vib.start(now);
    noise.start(now);
    glottal.stop(now + dur + 0.02);
    vib.stop(now + dur + 0.02);
    noise.stop(now + dur + 0.02);
  }

  playRapidBreath(intensity: number): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.34 - intensity * 0.08;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.045 + intensity * 0.075, now + dur * 0.35);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(this.gameplayBus);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    this.routeThroughFormants(noise, [[520, 3.0, 0.65], [1480, 3.4, 0.48]], out);

    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playHidingWhimper(): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.38;

    const damp = this.ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 880;
    damp.connect(this.gameplayBus);

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.06, now + 0.06);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(damp);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(285, now);
    osc.frequency.exponentialRampToValueAtTime(242, now + dur);

    const wobble = this.ctx.createOscillator();
    const wobbleG = this.ctx.createGain();
    wobble.frequency.value = 9.5;
    wobbleG.gain.value = 11;
    wobble.connect(wobbleG);
    wobbleG.connect(osc.frequency);

    const oMix = this.ctx.createGain();
    oMix.gain.value = 0.42;
    osc.connect(oMix);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nMix = this.ctx.createGain();
    nMix.gain.value = 0.35;
    noise.connect(nMix);

    this.routeThroughFormants(oMix, [[560, 4.5, 0.7], [1180, 5.0, 0.35]], out);
    this.routeThroughFormants(nMix, [[640, 3.5, 0.5]], out);

    osc.start(now);
    wobble.start(now);
    noise.start(now);
    osc.stop(now + dur + 0.02);
    wobble.stop(now + dur + 0.02);
    noise.stop(now + dur + 0.02);
  }

  playLongExhale(): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.85;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.085, now + 0.09);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(this.gameplayBus);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    this.routeThroughFormants(noise, [[460, 2.8, 0.7], [1220, 3.2, 0.4]], out);

    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playEmberCrackle(player: PlayerState, sourceX: number, sourceY: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 240, true);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200 + Math.random() * 1900;
    filter.Q.value = 4.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.035, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    noise.connect(filter);
    filter.connect(g);
    g.connect(dest);
    noise.start(now);
    noise.stop(now + 0.022);
  }

  playWaterDrip(player: PlayerState, dx: number, dy: number, inPool: boolean): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, dx, dy, 420, true);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    const baseF = inPool ? 980 + Math.random() * 260 : 1280 + Math.random() * 340;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.exponentialRampToValueAtTime(baseF * 1.48, now + 0.042);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(inPool ? 0.045 : 0.028, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  playDistantRockfall(player: PlayerState): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const rx = Math.random() < 0.5 ? 40 + Math.random() * 140 : WIDTH - (40 + Math.random() * 140);
    const ry = 60 + Math.random() * (HEIGHT - 120);
    const dest = this.createSpatialTarget(player, rx, ry, 760, true) || this.ambientGain;
    if (!dest) return;

    const now = this.ctx.currentTime;
    const thuds = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < thuds; i++) {
      const t = now + i * (0.11 + Math.random() * 0.14);
      const dur = 0.28 + Math.random() * 0.22;

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180 + Math.random() * 140;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.095 / (1 + i * 0.25), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      noise.connect(lp);
      lp.connect(g);
      g.connect(dest);
      noise.start(t);
      noise.stop(t + dur + 0.02);
    }
  }

  playWindThroughCracks(player: PlayerState): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer) return;
    const wx = Math.random() < 0.5 ? 30 : WIDTH - 30;
    const wy = 100 + Math.random() * (HEIGHT - 200);
    const dest = this.createSpatialTarget(player, wx, wy, 750, true) || this.ambientGain;

    const now = this.ctx.currentTime;
    const dur = 3.2 + Math.random() * 2.0;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.linearRampToValueAtTime(510, now + dur * 0.45);
    bp.frequency.linearRampToValueAtTime(250, now + dur);
    bp.Q.value = 4.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(bp);
    bp.connect(g);
    g.connect(dest);
    noise.start(now);
    noise.stop(now + dur + 0.03);
  }

  playDoorGrind(player: PlayerState, doorX: number, doorY: number): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 1.4;

    const dest = this.createSpatialTarget(player, doorX, doorY + 10, 800) || this.gameplayBus;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(0.24, now + 0.14);
    out.gain.setValueAtTime(0.22, now + dur * 0.7);
    out.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    out.connect(dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.linearRampToValueAtTime(36, now + dur);

    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 140;

    osc.connect(oscFilter);
    oscFilter.connect(out);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(220, now);
    nFilter.frequency.linearRampToValueAtTime(160, now + dur);
    nFilter.Q.value = 1.8;

    const nGain = this.ctx.createGain();
    nGain.gain.value = 0.75;

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(out);

    osc.start(now);
    noise.start(now);
    osc.stop(now + dur + 0.03);
    noise.stop(now + dur + 0.03);
  }

  playWetClick(player: PlayerState, sourceX: number, sourceY: number): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 410);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const triggerPop = (offset: number, pitch: number) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch, now + offset);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.36, now + offset + 0.022);

      filter.type = 'bandpass';
      filter.frequency.value = pitch * 0.95;
      filter.Q.value = 4.2;

      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(0.095, now + offset + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.028);

      osc.connect(filter);
      filter.connect(g);
      g.connect(dest);

      osc.start(now + offset);
      osc.stop(now + offset + 0.032);
    };

    triggerPop(0, 1700 + Math.random() * 450);
    if (Math.random() < 0.6) {
      triggerPop(0.055 + Math.random() * 0.03, 1350 + Math.random() * 380);
    }
  }

  playCreatureGrowl(player: PlayerState, sourceX: number, sourceY: number): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 420);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const dur = 0.68;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.12);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    env.connect(dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72, now);
    osc.frequency.linearRampToValueAtTime(56, now + dur);

    const flutter = this.ctx.createOscillator();
    const flutterG = this.ctx.createGain();
    flutter.frequency.value = 19;
    flutterG.gain.value = 14;
    flutter.connect(flutterG);
    flutterG.connect(osc.frequency);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 230;
    lp.Q.value = 3.2;

    osc.connect(lp);
    lp.connect(env);
    osc.start(now);
    flutter.start(now);
    osc.stop(now + dur + 0.02);
    flutter.stop(now + dur + 0.02);
  }

  playCreatureChargeShriek(player: PlayerState, sourceX: number, sourceY: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 460);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const dur = 0.48;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.21, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    env.connect(dest);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.linearRampToValueAtTime(1120, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(480, now + dur);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    bp.Q.value = 2.0;

    osc.connect(bp);
    bp.connect(env);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const ng = this.ctx.createGain();
    ng.gain.value = 0.42;
    noise.connect(ng);
    ng.connect(bp);

    osc.start(now);
    noise.start(now);
    osc.stop(now + dur + 0.02);
    noise.stop(now + dur + 0.02);
  }

  playCeilingThud(reduceJumpscares: boolean): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const peak = reduceJumpscares ? 0.16 : 0.36;

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.24);
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(peak, now + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(og);
    og.connect(this.gameplayBus);
    osc.start(now);
    osc.stop(now + 0.34);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(peak * 0.72, now + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.gameplayBus);
    if (this.echoInput) {
      const send = this.ctx.createGain();
      send.gain.value = 0.52;
      ng.connect(send);
      send.connect(this.echoInput);
    }
    noise.start(now);
    noise.stop(now + 0.32);
  }

  playBoulderGrab(player: PlayerState, bx: number, by: number, reduceJumpscares: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, bx, by, 420) || this.gameplayBus;
    if (!dest) return;
    const now = this.ctx.currentTime;
    const peak = reduceJumpscares ? 0.1 : 0.24;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(950, now + 0.22);
    bp.Q.value = 3.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(peak, now + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    noise.start(now);
    noise.stop(now + 0.28);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(peak * 0.75, now + 0.012);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(og);
    og.connect(dest);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playCloseBreathing(sidePan: number, reduceJumpscares: boolean): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.88;
    const peak = reduceJumpscares ? 0.09 : 0.22;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.linearRampToValueAtTime(520, now + dur * 0.4);
    filter.frequency.linearRampToValueAtTime(280, now + dur);
    filter.Q.value = 2.4;

    const rattleLfo = this.ctx.createOscillator();
    const rattleDepth = this.ctx.createGain();
    rattleLfo.frequency.value = 17;
    rattleDepth.gain.value = peak * 0.28;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + dur * 0.34);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    rattleLfo.connect(rattleDepth);
    rattleDepth.connect(env.gain);

    noise.connect(filter);
    filter.connect(env);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.92, Math.min(0.92, sidePan));
      env.connect(panner);
      panner.connect(this.gameplayBus);
    } else {
      env.connect(this.gameplayBus);
    }

    noise.start(now);
    rattleLfo.start(now);
    noise.stop(now + dur + 0.03);
    rattleLfo.stop(now + dur + 0.03);
  }

  playRattlingBreath(player: PlayerState, sourceX: number, sourceY: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 410);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const dur = 0.72;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(490, now + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(290, now + dur);
    filter.Q.value = 2.6;

    const rattleLfo = this.ctx.createOscillator();
    const rattleDepth = this.ctx.createGain();
    rattleLfo.frequency.value = 21 + Math.random() * 5;
    rattleDepth.gain.value = 0.045;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.095, now + dur * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    rattleLfo.connect(rattleDepth);
    rattleDepth.connect(env.gain);

    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);

    noise.start(now);
    rattleLfo.start(now);
    noise.stop(now + dur + 0.02);
    rattleLfo.stop(now + dur + 0.02);
  }

  playScrapingClaw(player: PlayerState, sourceX: number, sourceY: number, onObstacle: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, sourceX, sourceY, 390);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const dur = onObstacle ? 0.11 : 0.075;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = onObstacle ? 2800 : 1950;
    filter.frequency.setValueAtTime(baseFreq, now);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.62, now + dur);
    filter.Q.value = onObstacle ? 3.8 : 2.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(onObstacle ? 0.085 : 0.05, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(env);
    env.connect(dest);

    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  private scheduleHeartbeat(when: number, intensity: number): void {
    if (!this.ctx || !this.gameplayBus) return;

    const playThump = (time: number, startFreq: number, endFreq: number, peakGain: number) => {
      if (!this.ctx || !this.gameplayBus) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.11);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(110 + intensity * 60, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peakGain, time + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.gameplayBus);

      osc.start(time);
      osc.stop(time + 0.17);
    };

    const baseGain = 0.025 + intensity * 0.3;
    playThump(when, 68, 34, baseGain);
    playThump(when + 0.16, 74, 38, baseGain * 0.68);
  }

  playCallTone(): void {
    if (!this.ctx || !this.gameplayBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const harmonicGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.exponentialRampToValueAtTime(368, now + 0.9);

    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(588, now);
    harmonic.frequency.exponentialRampToValueAtTime(552, now + 0.9);

    harmonicGain.gain.value = 0.2;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    osc.connect(filter);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.gameplayBus);
    if (this.echoInput) {
      const send = this.ctx.createGain();
      send.gain.value = 0.45;
      gain.connect(send);
      send.connect(this.echoInput);
    }

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 1.0);
    harmonic.stop(now + 1.0);
  }

  playScreech(reduceJumpscares: boolean): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.78;
    const peak = reduceJumpscares ? 0.14 : 0.42;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(peak, now + 0.018);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    outGain.connect(this.gameplayBus);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(920, now);
    osc1.frequency.exponentialRampToValueAtTime(410, now + dur);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(1260, now);
    osc2.frequency.exponentialRampToValueAtTime(530, now + dur);

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 34;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);

    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'bandpass';
    oscFilter.frequency.setValueAtTime(1450, now);
    oscFilter.frequency.exponentialRampToValueAtTime(750, now + dur);
    oscFilter.Q.value = 1.6;

    osc1.connect(oscFilter);
    osc2.connect(oscFilter);
    oscFilter.connect(outGain);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1850;
    noiseFilter.Q.value = 1.1;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.55;

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(outGain);

    osc1.start(now);
    osc2.start(now);
    lfo.start(now);
    noise.start(now);

    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
    noise.stop(now + dur + 0.02);
  }

  playMimicCall(player: PlayerState, mx: number, my: number): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, mx, my, 520);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const dur = 1.05;

    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const harmonicGain = this.ctx.createGain();
    const wobble = this.ctx.createOscillator();
    const wobbleGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(386, now);
    osc.frequency.exponentialRampToValueAtTime(338, now + dur);

    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(574, now);
    harmonic.frequency.exponentialRampToValueAtTime(505, now + dur);
    harmonicGain.gain.value = 0.25;

    wobble.frequency.value = 7.5;
    wobbleGain.gain.value = 9;
    wobble.connect(wobbleGain);
    wobbleGain.connect(osc.frequency);
    wobbleGain.connect(harmonic.frequency);

    filter.type = 'bandpass';
    filter.frequency.value = 690;
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(now);
    harmonic.start(now);
    wobble.start(now);
    osc.stop(now + dur + 0.03);
    harmonic.stop(now + dur + 0.03);
    wobble.stop(now + dur + 0.03);
  }

  playPhantomFootstep(player: PlayerState, bx: number, by: number): void {
    if (!this.ctx) return;
    const dest = this.createSpatialTarget(player, bx, by, 260);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(92, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.07);

    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.065, now + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    thud.connect(tg);
    tg.connect(dest);
    thud.start(now);
    thud.stop(now + 0.09);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200, now);
      bp.frequency.exponentialRampToValueAtTime(1250, now + 0.06);
      bp.Q.value = 2.5;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, now);
      ng.gain.linearRampToValueAtTime(0.055, now + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(dest);
      noise.start(now);
      noise.stop(now + 0.075);
    }
  }

  playEdgeSting(reduceJumpscares: boolean): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 0.72;
    const peak = reduceJumpscares ? 0.05 : 0.14;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(peak, now + 0.025);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    outGain.connect(this.gameplayBus);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(470, now + dur);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(556, now);
    osc2.frequency.exponentialRampToValueAtTime(498, now + dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 720;
    filter.Q.value = 1.8;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(outGain);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 1400;
    noiseFilter.Q.value = 2.4;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.18;

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(outGain);

    osc1.start(now);
    osc2.start(now);
    noise.start(now);

    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
    noise.stop(now + dur + 0.02);
  }

  playStoneThrowWhoosh(): void {
    if (!this.ctx || !this.gameplayBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(1480, now + 0.085);
    filter.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.gameplayBus);
    noise.start(now);
    noise.stop(now + 0.12);
  }

  playStoneLureImpact(player: PlayerState, sx: number, sy: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dest = this.createSpatialTarget(player, sx, sy, 620, true);
    if (!dest) return;

    const now = this.ctx.currentTime;
    const strikes = [
      { t: 0, gain: 0.24, freq: 1120 },
      { t: 0.095, gain: 0.11, freq: 1460 },
      { t: 0.17, gain: 0.055, freq: 1760 },
    ];
    for (const s of strikes) {
      const start = now + s.t;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s.freq, start);
      osc.frequency.exponentialRampToValueAtTime(s.freq * 0.48, start + 0.036);

      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.0001, start);
      og.gain.linearRampToValueAtTime(s.gain, start + 0.002);
      og.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      osc.connect(og);
      og.connect(dest);
      osc.start(start);
      osc.stop(start + 0.05);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850 + Math.random() * 450;
      bp.Q.value = 3.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, start);
      ng.gain.linearRampToValueAtTime(s.gain * 0.8, start + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.0001, start + 0.028);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(dest);
      n.start(start);
      n.stop(start + 0.032);
    }
  }

  playOilRefill(): void {
    if (!this.ctx || !this.gameplayBus) return;
    const now = this.ctx.currentTime;
    const notes = [
      { t: 0, f0: 520, f1: 760, g: 0.08, dur: 0.075 },
      { t: 0.085, f0: 660, f1: 980, g: 0.07, dur: 0.09 },
      { t: 0.175, f0: 840, f1: 1180, g: 0.055, dur: 0.11 },
    ];
    for (const n of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f0, now + n.t);
      osc.frequency.exponentialRampToValueAtTime(n.f1, now + n.t + n.dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + n.t);
      g.gain.linearRampToValueAtTime(n.g, now + n.t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.dur + 0.02);
      osc.connect(g);
      g.connect(this.gameplayBus);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.03);
    }
  }

  playGoldenEmberPickup(): void {
    if (!this.ctx || !this.gameplayBus) return;
    const now = this.ctx.currentTime;
    const freqs = [587.3, 880, 1174.7];
    for (let i = 0; i < freqs.length; i++) {
      const start = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.085 - i * 0.015, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
      osc.connect(g);
      g.connect(this.gameplayBus);
      osc.start(start);
      osc.stop(start + 0.76);
    }
  }

  playCaughtSequence(reduceJumpscares: boolean): void {
    if (!this.ctx || !this.caughtBus || !this.gameplayBus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const scale = reduceJumpscares ? 0.42 : 0.88;
    const out = this.caughtBus;

    this.caughtActiveUntil = now + 4.35;

    // 1. Cut ALL game sound out completely for 0.5 seconds
    this.gameplayBus.gain.cancelScheduledValues(now);
    this.gameplayBus.gain.setValueAtTime(Math.max(0.0001, this.gameplayBus.gain.value), now);
    this.gameplayBus.gain.linearRampToValueAtTime(0.0001, now + 0.02);

    // Master soften envelope (highs trimmed when Reduce Jumpscares is on)
    const safetyFilter = ctx.createBiquadFilter();
    safetyFilter.type = 'lowpass';
    safetyFilter.frequency.value = reduceJumpscares ? 1450 : 4800;
    safetyFilter.Q.value = 0.7;
    safetyFilter.connect(out);

    // 2. Wet breath right beside the explorer (t = 0.50s .. 1.05s)
    {
      const start = now + 0.5;
      const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(-0.82, start);
        panner.connect(safetyFilter);
      }
      const dest: AudioNode = panner ?? safetyFilter;

      const breathSrc = ctx.createBufferSource();
      breathSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(640, start);
      bp.frequency.linearRampToValueAtTime(1180, start + 0.24);
      bp.frequency.exponentialRampToValueAtTime(420, start + 0.52);
      bp.Q.value = 2.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.28 * scale, start + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.54);

      breathSrc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      breathSrc.start(start);
      breathSrc.stop(start + 0.56);

      // Damp mouth click at end of breath
      const click = ctx.createOscillator();
      click.type = 'sine';
      click.frequency.setValueAtTime(920, start + 0.36);
      click.frequency.exponentialRampToValueAtTime(240, start + 0.4);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, start + 0.36);
      cg.gain.linearRampToValueAtTime(0.11 * scale, start + 0.366);
      cg.gain.exponentialRampToValueAtTime(0.0001, start + 0.41);
      click.connect(cg);
      cg.connect(dest);
      click.start(start + 0.36);
      click.stop(start + 0.42);
    }

    // 3a. Deep boom (t = 1.08s)
    {
      const start = now + 1.08;
      const boom = ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(96, start);
      boom.frequency.exponentialRampToValueAtTime(28, start + 0.58);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, start);
      bg.gain.linearRampToValueAtTime(0.62 * scale, start + 0.018);
      bg.gain.exponentialRampToValueAtTime(0.0001, start + 0.68);
      boom.connect(bg);
      bg.connect(safetyFilter);
      boom.start(start);
      boom.stop(start + 0.72);
    }

    // 3b. Layered screech with scraping claws (t = 1.15s .. 2.02s)
    {
      const start = now + 1.15;
      const dur = 0.86;
      const screechGain = ctx.createGain();
      screechGain.gain.setValueAtTime(0.0001, start);
      screechGain.gain.linearRampToValueAtTime(0.24 * scale, start + 0.045);
      screechGain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(reduceJumpscares ? 980 : 1850, start);
      bp.frequency.exponentialRampToValueAtTime(reduceJumpscares ? 680 : 1120, start + dur);
      bp.Q.value = 1.9;
      bp.connect(screechGain);
      screechGain.connect(safetyFilter);

      for (const f of reduceJumpscares ? [420, 466] : [690, 742, 1180]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(f * 0.74, start + dur);
        const og = ctx.createGain();
        og.gain.value = 0.34;
        osc.connect(og);
        og.connect(bp);
        osc.start(start);
        osc.stop(start + dur + 0.03);
      }

      // Rapid scraping claws noise sweeps
      const scrapes = [0.02, 0.2, 0.42, 0.62];
      for (const off of scrapes) {
        const st = start + off;
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(1400, st);
        sf.frequency.exponentialRampToValueAtTime(reduceJumpscares ? 900 : 2900, st + 0.11);
        sf.Q.value = 3.8;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, st);
        sg.gain.linearRampToValueAtTime(0.2 * scale, st + 0.015);
        sg.gain.exponentialRampToValueAtTime(0.0001, st + 0.14);
        n.connect(sf);
        sf.connect(sg);
        sg.connect(safetyFilter);
        n.start(st);
        n.stop(st + 0.16);
      }
    }

    // 4. Explorer scream, cut off suddenly (t = 1.38s .. hard cutoff at 1.76s)
    {
      const start = now + 1.38;
      const cutAt = now + 1.76;
      const gate = ctx.createGain();
      gate.gain.setValueAtTime(0.0001, start);
      gate.gain.linearRampToValueAtTime(0.32 * scale, start + 0.04);
      gate.gain.setValueAtTime(0.28 * scale, cutAt - 0.012);
      // Sudden cut off
      gate.gain.linearRampToValueAtTime(0.0001, cutAt);
      gate.connect(safetyFilter);

      const vocalFilter = ctx.createBiquadFilter();
      vocalFilter.type = 'bandpass';
      vocalFilter.frequency.setValueAtTime(reduceJumpscares ? 780 : 1220, start);
      vocalFilter.frequency.exponentialRampToValueAtTime(reduceJumpscares ? 980 : 1580, cutAt);
      vocalFilter.Q.value = 2.8;
      vocalFilter.connect(gate);

      const sOsc = ctx.createOscillator();
      sOsc.type = 'sawtooth';
      sOsc.frequency.setValueAtTime(reduceJumpscares ? 360 : 520, start);
      sOsc.frequency.exponentialRampToValueAtTime(reduceJumpscares ? 440 : 690, cutAt);
      sOsc.connect(vocalFilter);

      const sNoise = ctx.createBufferSource();
      sNoise.buffer = this.noiseBuffer;
      const snGain = ctx.createGain();
      snGain.gain.value = 0.25;
      sNoise.connect(snGain);
      snGain.connect(vocalFilter);

      sOsc.start(start);
      sNoise.start(start);
      sOsc.stop(cutAt + 0.02);
      sNoise.stop(cutAt + 0.02);
    }

    // 5. Slowing heartbeat fading into a low drone (t = 1.90s .. 4.20s)
    {
      const beatOffsets = [0, 0.44, 0.98, 1.66];
      for (let i = 0; i < beatOffsets.length; i++) {
        const bt = now + 1.9 + beatOffsets[i];
        const amp = (0.42 - i * 0.09) * scale;
        const thumps = [
          { dt: 0, f: 64, g: amp },
          { dt: 0.14, f: 52, g: amp * 0.65 },
        ];
        for (const th of thumps) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(th.f, bt + th.dt);
          osc.frequency.exponentialRampToValueAtTime(30, bt + th.dt + 0.15);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, bt + th.dt);
          g.gain.linearRampToValueAtTime(th.g, bt + th.dt + 0.014);
          g.gain.exponentialRampToValueAtTime(0.0001, bt + th.dt + 0.18);
          osc.connect(g);
          g.connect(safetyFilter);
          osc.start(bt + th.dt);
          osc.stop(bt + th.dt + 0.2);
        }
      }

      const droneStart = now + 1.95;
      const droneEnd = now + 4.25;
      const dOsc = ctx.createOscillator();
      dOsc.type = 'sine';
      dOsc.frequency.setValueAtTime(48, droneStart);
      dOsc.frequency.linearRampToValueAtTime(39, droneEnd);
      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0.0001, droneStart);
      dg.gain.linearRampToValueAtTime(0.24 * scale, droneStart + 0.55);
      dg.gain.setValueAtTime(0.22 * scale, droneEnd - 0.8);
      dg.gain.exponentialRampToValueAtTime(0.0001, droneEnd);
      dOsc.connect(dg);
      dg.connect(safetyFilter);
      dOsc.start(droneStart);
      dOsc.stop(droneEnd + 0.05);
    }
  }

  update(
    screenMode: ScreenMode,
    player: PlayerState,
    hunters: Hunter[],
    ambientSilenceDuck: number
  ): void {
    if (!this.ctx || !this.droneGain || !this.droneFilter) return;
    const now = this.ctx.currentTime;

    if (this.gameplayBus) {
      const active = screenMode === 'playing' && now >= this.caughtActiveUntil - 0.2;
      if (screenMode === 'caught') {
        this.gameplayBus.gain.setTargetAtTime(0.0001, now, 0.01);
      } else {
        this.gameplayBus.gain.setTargetAtTime(active ? 1 : 0, now, 0.04);
      }
    }

    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(ambientSilenceDuck, now, 0.08);
    }

    if (screenMode === 'story') {
      player.nearness = 0;
      this.droneGain.gain.setTargetAtTime(0.032 * ambientSilenceDuck, now, 0.35);
      this.droneFilter.frequency.setTargetAtTime(108, now, 0.35);
      return;
    }

    if (screenMode !== 'playing') {
      player.nearness = 0;
      this.droneGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    let minDist = Infinity;
    for (const h of hunters) {
      const d = Math.hypot(player.x - h.x, player.y - h.y);
      if (d < minDist) minDist = d;
    }

    const linearNearness = Math.max(
      0,
      Math.min(1, (NEARNESS_FAR - minDist) / (NEARNESS_FAR - NEARNESS_CLOSE))
    );
    const nearness = Math.pow(linearNearness, 1.25);
    player.nearness = nearness;

    const targetDroneGain = (0.02 + nearness * 0.14) * ambientSilenceDuck;
    const targetFilterFreq = 115 + nearness * 135;

    this.droneGain.gain.setTargetAtTime(targetDroneGain, now, 0.1);
    this.droneFilter.frequency.setTargetAtTime(targetFilterFreq, now, 0.1);

    if (nearness > 0.03 && ambientSilenceDuck > 0.5) {
      const beatInterval = 1.22 - nearness * 0.72;
      if (this.nextBeatTime < now - 0.25) {
        this.nextBeatTime = now;
      }
      if (now >= this.nextBeatTime) {
        this.scheduleHeartbeat(now, nearness);
        this.nextBeatTime = now + beatInterval;
      }
    } else {
      this.nextBeatTime = now + 0.2;
    }
  }

  playWaterSplash(player: PlayerState, sx: number, sy: number, loudness = 0.7): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const target = this.createSpatialTarget(player, sx, sy, 460);
    if (!target) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.08, Math.min(0.45, loudness * 0.34));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 + loudness * 460, now);
    bp.frequency.exponentialRampToValueAtTime(1600, now + 0.09);
    bp.frequency.exponentialRampToValueAtTime(360, now + 0.32);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    noise.connect(bp);
    bp.connect(g);
    g.connect(target);
    noise.start(now);
    noise.stop(now + 0.36);

    // Secondary soft plop
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210 + Math.random() * 60, now + 0.02);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.09);
    og.gain.setValueAtTime(0.0001, now + 0.02);
    og.gain.linearRampToValueAtTime(vol * 0.28, now + 0.032);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(og);
    og.connect(target);
    osc.start(now + 0.02);
    osc.stop(now + 0.13);
  }

  playBoneCrunch(player: PlayerState, sx: number, sy: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const target = this.createSpatialTarget(player, sx, sy, 440);
    if (!target) return;
    const now = this.ctx.currentTime;

    // 3 quick brittle bone snaps
    const offsets = [0, 0.042, 0.095];
    offsets.forEach((off, idx) => {
      if (!this.ctx || !this.noiseBuffer) return;
      const t = now + off;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 + idx * 420 + Math.random() * 260, t);
      bp.Q.value = 3.2;

      const g = this.ctx.createGain();
      const peak = idx === 0 ? 0.34 : 0.22 - idx * 0.04;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);

      noise.connect(bp);
      bp.connect(g);
      g.connect(target);
      noise.start(t);
      noise.stop(t + 0.08);
    });
  }
}
