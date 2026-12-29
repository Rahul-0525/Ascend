import { mediaUrl } from "../api";

// Console UI SFX (using user's custom MP3s) + Background Audio Player

class AudioPool {
  private pool: HTMLAudioElement[] = [];
  private stopTimers = new WeakMap<HTMLAudioElement, number>();
  private idx = 0;

  constructor(private src: string, size = 4) {
    for (let i = 0; i < size; i++) {
      const a = new Audio(src);
      a.preload = "auto";
      this.pool.push(a);
    }
  }

  play(volume: number, startSec = 0, endSec = 0) {
    const a = this.pool[this.idx];
    this.idx = (this.idx + 1) % this.pool.length;
    if (!a) return;
    try {
      const prevTimer = this.stopTimers.get(a);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
        this.stopTimers.delete(a);
      }
      a.pause();
      a.currentTime = Math.max(0, startSec || 0);
      a.volume = Math.min(1, Math.max(0, volume));
      a.play().catch(() => {});
      if (endSec > startSec && endSec > 0) {
        const ms = Math.max(40, Math.round((endSec - Math.max(0, startSec)) * 1000));
        const t = window.setTimeout(() => {
          a.pause();
        }, ms);
        this.stopTimers.set(a, t);
      }
    } catch {
      // ignore
    }
  }
}

class ConsoleSoundEngine {
  private ctx: AudioContext | null = null;
  private navPool: AudioPool | null = null;
  private selectPool: AudioPool | null = null;

  public enabled = true;
  public volume = 0.55;
  public bgmEnabled = true;
  public bgmVolume = 0.35;
  public gameAmbientMasterVolume = 1.0;
  public bgmSource = "/audio/ambient.mp3";
  public bgmTrimStart = 0;
  public bgmTrimEnd = 0;
  public unlockSource = "/audio/unlock.mp3";
  public unlockSoundVolume = 0.55;
  public unlockTrimStart = 0;
  public unlockTrimEnd = 0;
  public bootSource = "/audio/boot.mp3";
  public bootSoundVolume = 0.55;
  public bootTrimStart = 0;
  public bootTrimEnd = 0;
  public navSource = "";
  public navSoundVolume = 0.55;
  public navTrimStart = 0;
  public navTrimEnd = 0;
  public bootSoundEnabled = true;
  public unlockSoundEnabled = true;
  public navSoundEnabled = true;

  private bgmAudio: HTMLAudioElement | null = null;
  private currentResolvedSrc = "";
  private bgmDucked = false;
  public bgmUserMuted = false;
  private gameAmbientSource: string | null = null;
  private gameAmbientVolume: number | null = null;
  private fadeTimer: number | null = null;

  private ensurePools() {
    if (!this.navPool) this.navPool = new AudioPool("/audio/nav.mp3", 4);
  }

  private ensureCtx(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainScale = 0.14
  ) {
    if (!this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    const peak = Math.max(0.001, this.volume * gainScale);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNavCustom(): boolean {
    if (!this.enabled || !this.navSoundEnabled) return false;
    const src = mediaUrl(this.navSource);
    if (!src) return false;
    if (!this.navPool || (this.navPool as unknown as { src: string }).src !== src) {
      this.navPool = new AudioPool(src, 4);
    }
    this.navPool.play(this.navSoundVolume, this.navTrimStart, this.navTrimEnd);
    return true;
  }

  move() {
    if (!this.enabled || !this.navSoundEnabled) return;
    if (!this.playNavCustom()) {
      this.tone(580, 440, 0.022, "sine", 0.045);
    }
  }

  select() {
    if (!this.enabled || !this.navSoundEnabled) return;
    if (!this.playNavCustom()) {
      this.tone(480, 560, 0.085, "sine", 0.09);
    }
  }

  back() {
    if (!this.enabled || !this.navSoundEnabled) return;
    this.tone(420, 300, 0.032, "sine", 0.05);
  }

  tab() {
    if (!this.enabled || !this.navSoundEnabled) return;
    if (!this.playNavCustom()) {
      this.tone(520, 620, 0.03, "sine", 0.05);
    }
  }

  boot(onEnded?: () => void): () => void {
    let settled = false;
    let fallbackTimer: number | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      onEnded?.();
    };

    const src = mediaUrl(this.bootSource || "/audio/boot.mp3");
    if (!this.enabled || !this.bootSoundEnabled || !src) {
      fallbackTimer = window.setTimeout(finish, 2200);
      return () => {
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      };
    }

    const a = new Audio(src);
    a.preload = "auto";
    a.volume = Math.min(1, Math.max(0, this.bootSoundVolume));
    const trimStart = Math.max(0, this.bootTrimStart || 0);
    const trimEnd = this.bootTrimEnd > trimStart ? this.bootTrimEnd : 0;

    const scheduleSafetyTimer = () => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const effectiveEnd = trimEnd > 0 ? Math.min(a.duration, trimEnd) : a.duration;
        const remainingSec = Math.max(0.3, effectiveEnd - Math.max(trimStart, a.currentTime || 0));
        fallbackTimer = window.setTimeout(() => {
          a.pause();
          finish();
        }, Math.round(remainingSec * 1000) + 2500);
      }
    };

    a.onended = finish;
    a.onerror = () => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      fallbackTimer = window.setTimeout(finish, 1800);
    };
    a.onloadedmetadata = () => {
      if (trimStart > 0 && Number.isFinite(a.duration) && trimStart < a.duration) {
        try {
          a.currentTime = trimStart;
        } catch {
          // ignore
        }
      }
      if (!a.paused) {
        scheduleSafetyTimer();
      }
    };
    a.onplaying = () => {
      scheduleSafetyTimer();
    };
    if (trimEnd > 0) {
      a.ontimeupdate = () => {
        if (a.currentTime >= trimEnd) {
          a.pause();
          finish();
        }
      };
    }
    fallbackTimer = window.setTimeout(finish, 8000);
    a.play().catch(() => {
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      fallbackTimer = window.setTimeout(finish, 1800);
    });

    return () => {
      settled = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      a.pause();
      a.onended = null;
      a.onplaying = null;
      a.onerror = null;
      a.onloadedmetadata = null;
      a.ontimeupdate = null;
    };
  }

  unlock() {
    if (!this.enabled || !this.unlockSoundEnabled) return;
    const src = mediaUrl(this.unlockSource || "/audio/unlock.mp3");
    if (!src) return;
    try {
      const a = new Audio(src);
      a.preload = "auto";
      a.volume = Math.min(1, Math.max(0, this.unlockSoundVolume));
      const trimStart = Math.max(0, this.unlockTrimStart || 0);
      const trimEnd = this.unlockTrimEnd > trimStart ? this.unlockTrimEnd : 0;
      let stopTimer: number | null = null;
      a.onloadedmetadata = () => {
        if (trimStart > 0 && Number.isFinite(a.duration) && trimStart < a.duration) {
          try {
            a.currentTime = trimStart;
          } catch {
            // ignore
          }
        }
      };
      if (trimEnd > 0) {
        a.ontimeupdate = () => {
          if (a.currentTime >= trimEnd) {
            a.pause();
          }
        };
        a.onplaying = () => {
          if (stopTimer !== null) window.clearTimeout(stopTimer);
          const ms = Math.max(60, Math.round((trimEnd - Math.max(trimStart, a.currentTime || 0)) * 1000));
          stopTimer = window.setTimeout(() => a.pause(), ms);
        };
      }
      a.onended = () => {
        if (stopTimer !== null) window.clearTimeout(stopTimer);
      };
      a.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  launch() {
    if (!this.enabled) return;
    this.tone(320, 520, 0.18, "sine", 0.1);
    setTimeout(() => this.tone(480, 640, 0.24, "sine", 0.09), 70);
  }

  // --- Background Audio Player with Smooth Crossfade ---
  private rampVolume(targetVol: number, durationMs: number, onDone?: () => void) {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const audio = this.bgmAudio;
    if (!audio || durationMs <= 40) {
      if (audio) audio.volume = Math.min(1, Math.max(0, targetVol));
      onDone?.();
      return;
    }
    const startVol = audio.volume;
    const steps = Math.max(4, Math.round(durationMs / 35));
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      audio.volume = Math.min(1, Math.max(0, startVol + (targetVol - startVol) * t));
      if (t >= 1) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        onDone?.();
      }
    }, 35);
  }

  private targetAmbientVolume(): number {
    if (this.gameAmbientSource && this.gameAmbientVolume != null) {
      return Math.min(1, Math.max(0, this.gameAmbientVolume * this.gameAmbientMasterVolume));
    }
    return Math.min(1, Math.max(0, this.bgmVolume));
  }

  setGameVolume(vol: number) {
    this.gameAmbientVolume = Math.min(1, Math.max(0, vol));
    if (this.bgmAudio && this.gameAmbientSource && !this.bgmDucked) {
      this.bgmAudio.volume = this.targetAmbientVolume();
    }
  }

  private ensureBgmAudio(): HTMLAudioElement {
    if (!this.bgmAudio) {
      const a = new Audio();
      a.loop = true;
      a.ontimeupdate = () => {
        if (this.gameAmbientSource) return;
        const start = Math.max(0, this.bgmTrimStart || 0);
        const end = this.bgmTrimEnd > start ? this.bgmTrimEnd : 0;
        if (start > 0 && a.currentTime < start - 0.15) {
          a.currentTime = start;
        }
        if (end > 0 && a.currentTime >= end) {
          a.currentTime = start;
        }
      };
      this.bgmAudio = a;
    }
    return this.bgmAudio;
  }

  setGameAmbient(source: string | null, fadeMs = 700, gameVolume?: number | null) {
    const clean = source && source.trim() ? source.trim() : null;
    const nextVol = gameVolume != null ? Math.min(1, Math.max(0, gameVolume)) : null;
    if (this.gameAmbientSource === clean) {
      if (clean && nextVol !== null && nextVol !== this.gameAmbientVolume) {
        this.setGameVolume(nextVol);
      }
      return;
    }
    this.gameAmbientSource = clean;
    this.gameAmbientVolume = clean ? nextVol : null;

    const fallbackGlobal = this.bgmEnabled ? (this.bgmSource || "/audio/ambient.mp3") : "";
    const targetSrc = mediaUrl(clean || fallbackGlobal);
    if (!targetSrc) {
      this.rampVolume(0, Math.max(100, Math.round(fadeMs / 2)), () => {
        if (!this.gameAmbientSource) {
          this.currentResolvedSrc = "";
          this.stopAmbient();
        }
      });
      return;
    }
    const firstInit = !this.bgmAudio;
    const bgm = this.ensureBgmAudio();
    if (firstInit) bgm.volume = 0;
    if (this.currentResolvedSrc === targetSrc) {
      if (!this.bgmDucked && !this.bgmUserMuted) {
        bgm.play().catch(() => {});
        this.rampVolume(this.targetAmbientVolume(), Math.round(fadeMs / 2));
      }
      return;
    }

    const half = Math.max(100, Math.round(fadeMs / 2));
    this.rampVolume(0, half, () => {
      if (!this.bgmAudio) return;
      this.bgmAudio.pause();
      this.currentResolvedSrc = targetSrc;
      this.bgmAudio.src = targetSrc;
      this.bgmAudio.load();
      if (!this.bgmDucked && !this.bgmUserMuted) {
        this.bgmAudio.play().catch(() => {});
        this.rampVolume(this.targetAmbientVolume(), half);
      }
    });
  }

  syncAmbient() {
    const fallbackGlobal = this.bgmEnabled ? (this.bgmSource || "/audio/ambient.mp3") : "";
    const resolved = mediaUrl(this.gameAmbientSource || fallbackGlobal);
    if (!resolved) {
      this.stopAmbient();
      return;
    }

    const bgm = this.ensureBgmAudio();

    if (this.currentResolvedSrc !== resolved) {
      bgm.pause();
      this.currentResolvedSrc = resolved;
      bgm.src = resolved;
      bgm.load();
    }

    if (this.fadeTimer === null) {
      bgm.volume = this.bgmDucked || this.bgmUserMuted ? 0 : this.targetAmbientVolume();
    }
    if (bgm.paused && !this.bgmDucked && !this.bgmUserMuted) {
      bgm.play().catch(() => {});
    }
  }

  toggleBackgroundAudio(): boolean {
    this.bgmUserMuted = !this.bgmUserMuted;
    if (!this.bgmAudio) return this.bgmUserMuted;
    if (this.bgmUserMuted) {
      if (this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
      this.bgmAudio.volume = 0;
      this.bgmAudio.pause();
    } else if (!this.bgmDucked && (this.gameAmbientSource || this.bgmEnabled) && this.currentResolvedSrc) {
      this.bgmAudio.volume = this.targetAmbientVolume();
      this.bgmAudio.play().catch(() => {});
    }
    return this.bgmUserMuted;
  }

  setAmbientDucked(ducked: boolean) {
    if (this.bgmDucked === ducked) return;
    this.bgmDucked = ducked;
    if (!this.bgmAudio) return;
    if (ducked) {
      if (this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
      this.bgmAudio.volume = 0;
      this.bgmAudio.pause();
    } else if (!this.bgmUserMuted && (this.gameAmbientSource || this.bgmEnabled) && this.currentResolvedSrc) {
      this.bgmAudio.volume = this.targetAmbientVolume();
      this.bgmAudio.play().catch(() => {});
    }
  }

  stopAmbient() {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
  }
}

export const sound = new ConsoleSoundEngine();
