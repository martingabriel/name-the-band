/** Browser APIs that TypeScript's DOM library doesn't describe (yet). */

/** Safari 17+: lets Web Audio play as media, even with the ringer switch on silent. */
interface AudioSession {
  type: "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";
}

interface Navigator {
  readonly audioSession?: AudioSession;
}

interface Window {
  /** Safari before 14.1. */
  webkitAudioContext?: typeof AudioContext;
  /** Every clip the audio engine played (for end-to-end tests). */
  __ntbAudioLog?: import("../lib/client/audio").PlaybackRecord[];
}
