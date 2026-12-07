"use client";

import { getPlayerId } from "./player";

/**
 * Playback of exact snippets with the Web Audio API.
 *
 * - The whole 30 s preview is fetched (through /api/audio) and decoded before
 *   the round starts, so playing is instant.
 * - Snippets are played with AudioBufferSourceNode.start(when, offset, duration),
 *   which is sample-accurate. Seeking an <audio> element is not: it lands near
 *   the offset and starts late on mobile.
 * - Mobile browsers (iOS Safari especially) keep audio locked until a tap, so
 *   `unlock()` must be called synchronously inside a tap handler.
 * - Without Web Audio (only very old browsers, or Playwright's WebKit build for
 *   Windows) loading fails, and the round lets the player answer anyway.
 */

export interface PlaybackRecord {
  kind: "clip" | "reveal";
  url: string;
  offsetMs: number;
  durationMs: number;
  /** AudioContext times (s) the sound is scheduled to start and end. */
  startTime: number;
  endTime: number;
}

export interface LoadedAudio {
  buffer: AudioBuffer;
  durationMs: number;
}

export interface Playback {
  /** Resolves when the snippet ends or is stopped. */
  ended: Promise<void>;
  stop(): void;
  /** How long from now until the sound starts (it may be scheduled after another one). */
  startsInMs: number;
  /** How long it plays. */
  durationMs: number;
}

/** Short fade in/out so cutting into the middle of a song doesn't click. */
const FADE_S = 0.008;
/** Scheduling a little ahead lets the audio thread start exactly on time. */
const LEAD_S = 0.03;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private readonly loaded = new Map<string, Promise<LoadedAudio>>();
  /** Sounds playing now or scheduled to play. */
  private sounds: Sound[] = [];

  private context(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctor) throw new Error("This browser can't play Web Audio.");
      this.ctx = new Ctor({ latencyHint: "interactive" });
      // iOS: play as media so the ringer switch doesn't mute the game.
      if (navigator.audioSession) navigator.audioSession.type = "playback";
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.stop();
      });
    }
    return this.ctx;
  }

  /** Call from a tap handler: resumes the context and primes iOS with a silent sound. */
  unlock(): void {
    try {
      const ctx = this.context();
      if (ctx.state !== "running") void ctx.resume().catch(() => undefined);
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      silent.connect(ctx.destination);
      silent.start(0);
    } catch {
      // No Web Audio: the round shows an audio error and can still be answered.
    }
  }

  /**
   * Whether sound can start without a tap. Resuming outside a tap works where
   * the page already had one (Chrome's sticky activation, an unlocked iOS
   * context); otherwise the caller asks the player to tap.
   */
  async canPlayWithoutTap(timeoutMs = 400): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx) return false;
    const running = () => ctx.state === "running";
    if (running()) return true;
    const resumed = ctx.resume().then(
      () => true,
      () => false,
    );
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
    return (await Promise.race([resumed, timeout])) && running();
  }

  /** Fetches and decodes a preview once; later calls share the same promise. */
  load(url: string): Promise<LoadedAudio> {
    let pending = this.loaded.get(url);
    if (!pending) {
      pending = (async () => {
        const response = await fetch(url, { headers: { "x-player-id": getPlayerId() } });
        if (!response.ok) throw new Error(`Audio request failed (${response.status})`);
        const buffer = await this.context().decodeAudioData(await response.arrayBuffer());
        return { buffer, durationMs: buffer.duration * 1000 };
      })();
      pending.catch(() => this.loaded.delete(url));
      this.loaded.set(url, pending);
    }
    return pending;
  }

  /** Frees decoded audio that is no longer needed (keeps memory low on phones). */
  release(keep: readonly string[]): void {
    for (const url of this.loaded.keys()) if (!keep.includes(url)) this.loaded.delete(url);
  }

  /**
   * Plays exactly `durationMs` of the preview, starting at `offsetMs`.
   *
   * With `after`, the sound continues that playback: if it is still playing
   * and ends where this one starts in the song, this one is scheduled at its
   * end time on the audio clock, without fades in between, so the two join
   * seamlessly. Otherwise whatever plays is stopped and this starts now.
   */
  play(
    kind: PlaybackRecord["kind"],
    url: string,
    audio: LoadedAudio,
    offsetMs: number,
    durationMs: number,
    options: { after?: Playback | null } = {},
  ): Playback {
    const ctx = this.context();
    const offset = Math.max(0, Math.min(offsetMs, audio.durationMs - 50)) / 1000;
    const duration = Math.max(50, Math.min(durationMs, audio.durationMs - offset * 1000)) / 1000;

    const previous = this.sounds.find((s) => s.playback === options.after);
    const seamless =
      previous !== undefined &&
      previous.url === url &&
      Math.abs(previous.endOffset - offset) < 0.001 &&
      previous.endTime > ctx.currentTime + LEAD_S;
    if (!seamless) this.stop();
    const when = seamless ? previous.endTime : ctx.currentTime + LEAD_S;

    const source = ctx.createBufferSource();
    source.buffer = audio.buffer;
    const gain = ctx.createGain();
    if (seamless) {
      // Keep the previous sound at full volume to its end instead of fading out.
      previous.gain.gain.cancelScheduledValues(previous.endTime - FADE_S);
      previous.gain.gain.setValueAtTime(1, previous.endTime - FADE_S);
      gain.gain.setValueAtTime(1, when);
    } else {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + FADE_S);
    }
    gain.gain.setValueAtTime(1, when + duration - FADE_S);
    gain.gain.linearRampToValueAtTime(0, when + duration);
    source.connect(gain).connect(ctx.destination);

    let done!: () => void;
    const ended = new Promise<void>((resolve) => (done = resolve));
    const sound: Sound = {
      playback: {
        ended,
        stop: () => this.stopSound(sound),
        startsInMs: Math.max(0, (when - ctx.currentTime) * 1000),
        durationMs: duration * 1000,
      },
      source,
      gain,
      url,
      endTime: when + duration,
      endOffset: offset + duration,
      done,
    };
    source.onended = () => {
      this.sounds = this.sounds.filter((s) => s !== sound);
      done();
    };
    source.start(when, offset, duration);
    this.sounds.push(sound);

    (window.__ntbAudioLog ??= []).push({
      kind,
      url,
      offsetMs: Math.round(offset * 1000),
      durationMs: Math.round(duration * 1000),
      startTime: when,
      endTime: when + duration,
    });
    return sound.playback;
  }

  private stopSound(sound: Sound): void {
    this.sounds = this.sounds.filter((s) => s !== sound);
    try {
      sound.source.stop();
    } catch {
      // Already stopped.
    }
    sound.done();
  }

  /** Stops everything that plays or is scheduled. */
  stop(): void {
    for (const sound of this.sounds) this.stopSound(sound);
  }
}

interface Sound {
  playback: Playback;
  source: AudioBufferSourceNode;
  gain: GainNode;
  url: string;
  /** AudioContext time (s) the sound ends. */
  endTime: number;
  /** Position in the preview (s) where the sound ends. */
  endOffset: number;
  done: () => void;
}

let engine: AudioEngine | null = null;

/** The app-wide audio engine (one AudioContext for the whole session). */
export function audio(): AudioEngine {
  engine ??= new AudioEngine();
  return engine;
}
