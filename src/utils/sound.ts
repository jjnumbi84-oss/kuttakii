// Web Audio API synthesizer for subtle nocturnal chimes, call tones, weather ambience, and ambient music tracks
// Respects master, ambient, message, notification, and music volumes.

class AuroraAudioEngine {
  private ctx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientActive = false;

  private synthMusicTimer: number | null = null;
  private synthMusicGain: GainNode | null = null;
  private synthMusicNodes: OscillatorNode[] = [];
  private synthMusicVol = 0.65;

  private masterVol = 0.65;
  private ambientVol = 0.4;
  private messageVol = 0.7;
  private notifVol = 0.75;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setVolumes(vols: { master?: number; ambient?: number; message?: number; notification?: number }) {
    if (typeof vols.master === 'number') this.masterVol = vols.master;
    if (typeof vols.ambient === 'number') this.ambientVol = vols.ambient;
    if (typeof vols.message === 'number') this.messageVol = vols.message;
    if (typeof vols.notification === 'number') this.notifVol = vols.notification;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.masterVol * this.ambientVol * 0.18, this.ctx.currentTime, 0.25);
    }
    if (this.synthMusicGain && this.ctx) {
      this.synthMusicGain.gain.setTargetAtTime(this.masterVol * this.synthMusicVol * 0.14, this.ctx.currentTime, 0.15);
    }
  }

  public setMusicVolume(vol: number) {
    this.synthMusicVol = Math.max(0, Math.min(1, vol));
    if (this.synthMusicGain && this.ctx) {
      this.synthMusicGain.gain.setTargetAtTime(this.masterVol * this.synthMusicVol * 0.14, this.ctx.currentTime, 0.15);
    }
  }

  public playMessageSound(preset = 'crystalline') {
    const ctx = this.ensureContext();
    if (!ctx || this.masterVol === 0 || this.messageVol === 0) return;

    const vol = this.masterVol * this.messageVol * 0.14;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (preset === 'soft_drop') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
    } else if (preset === 'starlight_pluck') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.14);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(987, now + 0.12);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playNotificationSound(kind: 'mention' | 'call' | 'notification' | 'join' | 'leave' = 'notification') {
    const ctx = this.ensureContext();
    if (!ctx || this.masterVol === 0 || this.notifVol === 0) return;
    const vol = this.masterVol * this.notifVol * 0.16;
    const now = ctx.currentTime;

    const freqs =
      kind === 'mention' ? [659.25, 987.77] :
      kind === 'call' ? [523.25, 659.25, 783.99] :
      kind === 'join' ? [440, 587.33] :
      kind === 'leave' ? [587.33, 392] :
      [587.33, 880];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playThunderRumble() {
    const ctx = this.ensureContext();
    if (!ctx || this.masterVol === 0 || this.ambientVol === 0) return;

    const duration = 2.6;
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 3.2;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(140, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + duration);

    const gain = ctx.createGain();
    const peak = this.masterVol * this.ambientVol * 0.35;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(peak, ctx.currentTime + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public updateAmbientWeather(enabled: boolean, condition: string, ambientPreset = 'cosmic_rain') {
    const wantsWeatherNoise = condition === 'rain' || condition === 'heavy_rain' || condition === 'thunderstorm' || condition === 'snow';
    const wantsCustomAmbience = ambientPreset === 'deep_space_hum' || ambientPreset === 'night_wind';
    if (!enabled || (!wantsWeatherNoise && !wantsCustomAmbience)) {
      this.stopAmbient();
      return;
    }
    if (this.ambientActive) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = condition === 'snow' || ambientPreset === 'deep_space_hum' ? 280 : 950;
    filter.Q.value = condition === 'snow' ? 1.5 : 0.7;

    const gain = ctx.createGain();
    gain.gain.value = this.masterVol * this.ambientVol * 0.14;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.ambientSource = src;
    this.ambientGain = gain;
    this.ambientActive = true;
  }

  public stopAmbient() {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
      } catch {}
      this.ambientSource.disconnect();
      this.ambientSource = null;
    }
    if (this.ambientGain) {
      this.ambientGain.disconnect();
      this.ambientGain = null;
    }
    this.ambientActive = false;
  }

  public startSynthTrack(trackUrl: string) {
    this.stopSynthTrack();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const presets: Record<string, number[]> = {
      'synth://aurora_drift': [220, 277.18, 329.63, 440],
      'synth://obsidian_pulse': [146.83, 220, 261.63, 329.63],
      'synth://starlight_echo': [261.63, 329.63, 392, 493.88],
      'synth://midnight_horizon': [196, 246.94, 293.66, 392],
      'synth://solar_wind': [174.61, 220, 261.63, 349.23],
    };
    const chord = presets[trackUrl] || presets['synth://aurora_drift'];

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.masterVol * this.synthMusicVol * 0.14;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.synthMusicGain = masterGain;

    // Soft ambient pad drone + melodic arpeggio pulse
    const padOsc = ctx.createOscillator();
    padOsc.type = 'sine';
    padOsc.frequency.value = chord[0] / 2;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.55;
    padOsc.connect(padGain);
    padGain.connect(filter);
    padOsc.start();
    this.synthMusicNodes.push(padOsc);

    let step = 0;
    const playStep = () => {
      if (!this.ctx || !this.synthMusicGain) return;
      const now = this.ctx.currentTime;
      const noteOsc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      noteOsc.type = step % 2 === 0 ? 'triangle' : 'sine';
      noteOsc.frequency.setValueAtTime(chord[step % chord.length], now);
      noteGain.gain.setValueAtTime(0.001, now);
      noteGain.gain.linearRampToValueAtTime(0.42, now + 0.12);
      noteGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      noteOsc.connect(noteGain);
      noteGain.connect(filter);
      noteOsc.start(now);
      noteOsc.stop(now + 1.5);
      step += 1;
    };

    playStep();
    this.synthMusicTimer = window.setInterval(playStep, 1100);
  }

  public stopSynthTrack() {
    if (this.synthMusicTimer !== null) {
      clearInterval(this.synthMusicTimer);
      this.synthMusicTimer = null;
    }
    for (const node of this.synthMusicNodes) {
      try {
        node.stop();
      } catch {}
      node.disconnect();
    }
    this.synthMusicNodes = [];
    if (this.synthMusicGain) {
      this.synthMusicGain.disconnect();
      this.synthMusicGain = null;
    }
  }
}

export const soundEngine = new AuroraAudioEngine();
