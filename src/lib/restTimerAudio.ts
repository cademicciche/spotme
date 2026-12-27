// Lightweight Web Audio API notification chime for rest timer completion.
// Synthesizes a clean two-tone bell ding with zero external audio assets so it works offline in the PWA.

type AudioContextCtor = new () => AudioContext;

let sharedAudioCtx: AudioContext | null = null;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Unlock/resume the shared AudioContext during a user gesture (click/tap/key)
 * so subsequent rest-completion chimes aren't blocked by browser autoplay policies.
 */
export function unlockRestTimerAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio initialization errors on unsupported/restricted environments
  }
}

function scheduleChimeNotes(ctx: AudioContext): void {
  const now = ctx.currentTime;

  const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
    const start = now + startOffset;
    const stop = start + duration;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peakGain, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, stop);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(stop + 0.02);
  };

  // Bright, clean two-note ascending chime (A5 -> E6) with subtle bell harmonic
  playTone(880, 0, 0.42, 0.24);
  playTone(1760, 0, 0.28, 0.06);
  playTone(1318.51, 0.14, 0.6, 0.22);
  playTone(2637.02, 0.14, 0.36, 0.05);
}

/**
 * Play a pleasant notification ding when the rest countdown finishes.
 * Safe no-op if Web Audio is unavailable or blocked.
 */
export function playRestCompleteDing(): boolean {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([120, 60, 120]);
      } catch {
        // Vibration is best-effort
      }
    }

    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx
        .resume()
        .then(() => {
          scheduleChimeNotes(ctx);
        })
        .catch(() => {});
      return true;
    }

    scheduleChimeNotes(ctx);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reset cached AudioContext (intended for unit tests).
 */
export function resetRestTimerAudioForTests(): void {
  sharedAudioCtx = null;
}
