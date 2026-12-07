"use client";

interface Props {
  status: "loading" | "ready" | "error";
  playing: boolean;
  plays: number;
  maxPlays: number;
  clipMs: number;
  /** Audio is locked (e.g. after a page reload): the first play needs a tap. */
  needsTap: boolean;
  label: string;
  onPlay: () => void;
  onRetry: () => void;
}

const RADIUS = 46;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The big Play/Replay control, with a ring that fills while the clip plays. */
export function PlayButton(props: Props) {
  const { status, playing, plays, maxPlays, clipMs, needsTap, label, onPlay, onRetry } = props;
  const left = Math.max(0, maxPlays - plays);
  const firstPlay = plays === 0;
  const exhausted = !firstPlay && left === 0;

  if (status === "error") {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="font-semibold">Couldn&apos;t load the audio.</p>
        <p className="text-muted max-w-64 text-sm">You can retry, or answer anyway.</p>
        <button
          type="button"
          onClick={onRetry}
          className="glass min-h-12 rounded-2xl px-6 font-bold"
        >
          Retry audio
        </button>
      </div>
    );
  }

  const ariaLabel =
    status === "loading"
      ? "Loading clip"
      : playing
        ? "Playing clip"
        : firstPlay
          ? "Play clip"
          : exhausted
            ? "No replays left"
            : `Replay clip (${left} left)`;

  const caption =
    status === "loading"
      ? "Loading clip…"
      : needsTap && firstPlay
        ? "Tap to listen"
        : playing
          ? "Listen…"
          : exhausted
            ? "No replays left — pick an answer"
            : firstPlay
              ? "Ready"
              : `${left} ${left === 1 ? "replay" : "replays"} left`;

  return (
    <div className="flex min-h-0 flex-col items-center gap-3">
      <button
        type="button"
        onClick={onPlay}
        disabled={status !== "ready" || playing || exhausted}
        aria-label={ariaLabel}
        data-testid="play-button"
        data-plays={plays}
        className={[
          "relative flex aspect-square h-[min(11rem,26dvh)] min-h-24 items-center justify-center rounded-full lg:h-[min(15rem,34dvh)]",
          "bg-accent-gradient text-accent-contrast shadow-[0_10px_40px_-8px_var(--accent)] transition-transform hover:scale-[1.03] active:scale-95",
          "focus-visible:ring-ring focus-visible:ring-4 focus-visible:outline-none",
          "disabled:active:scale-100",
          exhausted ? "opacity-40" : "",
          needsTap && firstPlay && status === "ready" ? "animate-pulse-ring" : "",
        ].join(" ")}
      >
        {playing && (
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle
              key={plays}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              className="clip-progress"
              style={
                {
                  "--clip-circumference": CIRCUMFERENCE,
                  animationDuration: `${clipMs}ms`,
                } as React.CSSProperties
              }
            />
          </svg>
        )}
        {status === "loading" ? (
          <span className="size-10 animate-spin rounded-full border-4 border-current border-t-transparent" />
        ) : firstPlay || playing ? (
          <svg viewBox="0 0 24 24" className="ml-1.5 size-1/3" aria-hidden="true">
            <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="size-1/3" aria-hidden="true">
            <path
              d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>

      <div className="flex flex-col items-center gap-1.5 text-center">
        <p className="text-sm font-semibold lg:text-base" aria-live="polite">
          {caption}
        </p>
        {!exhausted && status === "ready" && !playing && (
          <p className="text-muted hidden text-xs lg:block" aria-hidden="true">
            Press <span className="kbd">Space</span> to {firstPlay ? "play" : "replay"}
          </p>
        )}
        <div className="text-muted flex items-center gap-2 text-xs">
          <span>
            {label} · {clipMs / 1000} s
          </span>
          <span
            className="flex gap-1"
            aria-label={`${Math.min(plays, maxPlays)} of ${maxPlays} listens used`}
          >
            {Array.from({ length: maxPlays }, (_, i) => (
              <span
                key={i}
                className={`size-2 rounded-full ${i < plays ? "bg-muted/40" : "bg-accent"}`}
              />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}
