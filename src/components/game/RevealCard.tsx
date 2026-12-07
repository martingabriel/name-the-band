"use client";

import type { RoundResultView } from "@/lib/game/views";

interface Props {
  result: RoundResultView;
  isLast: boolean;
  advancing: boolean;
  onNext: () => void;
}

/** Shown after answering: right or wrong, the album cover and the song. */
export function RevealCard({ result, isLast, advancing, onNext }: Props) {
  const { answer, correct } = result;
  return (
    <div className="animate-pop-in short:h-auto flex h-full min-h-0 w-full flex-col items-center gap-2">
      <div className="short:grid short:flex-none short:grid-cols-[4rem_1fr] short:items-center short:gap-x-3 short:gap-y-1 flex min-h-0 w-full flex-1 flex-col items-center gap-2">
        <p
          role="status"
          data-testid="verdict"
          className={`short:col-start-2 short:row-start-1 short:justify-self-start short:px-3 short:py-0.5 short:text-xs shrink-0 rounded-full px-4 py-1 text-sm font-black tracking-wide uppercase ${
            correct ? "bg-success text-success-contrast" : "bg-danger text-danger-contrast"
          }`}
        >
          {correct ? "Correct!" : "Wrong"}
        </p>
        <div className="short:col-start-1 short:row-span-2 short:row-start-1 short:size-16 short:flex-none flex min-h-0 w-full flex-1 items-center justify-center">
          {answer.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Deezer's CDN serves the size we need; no optimizer in between.
            <img
              src={answer.coverUrl}
              alt={`Album cover of ${answer.albumTitle || answer.title}`}
              width={500}
              height={500}
              className="short:size-16 short:rounded-lg aspect-square h-full max-h-56 w-auto rounded-2xl object-cover shadow-2xl lg:max-h-80"
            />
          ) : (
            <div className="bg-surface-2 text-muted short:size-16 flex aspect-square h-full max-h-56 items-center justify-center rounded-2xl text-xs lg:max-h-80">
              No cover
            </div>
          )}
        </div>
        <div className="short:col-start-2 short:row-start-2 short:text-left min-w-0 shrink-0 text-center leading-tight">
          <p
            className="short:text-base line-clamp-1 text-lg font-black lg:text-3xl"
            data-testid="reveal-band"
          >
            {answer.bandName}
          </p>
          <p className="line-clamp-1 font-semibold lg:text-xl" data-testid="reveal-title">
            {answer.title}
          </p>
          {answer.albumTitle && (
            <p className="text-muted line-clamp-1 text-xs">{answer.albumTitle}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onNext}
        disabled={advancing}
        className="bg-accent-gradient text-accent-contrast focus-visible:ring-ring flex h-12 w-full shrink-0 items-center justify-center gap-3 rounded-2xl font-bold transition-transform focus-visible:ring-4 focus-visible:outline-none active:scale-[0.98] disabled:opacity-60 lg:h-14 lg:text-lg"
      >
        {advancing ? "Loading…" : isLast ? "See results" : "Next round"}
        <span
          className="kbd hidden border-current/30 bg-transparent lg:inline-flex"
          aria-hidden="true"
        >
          Enter
        </span>
      </button>
    </div>
  );
}
