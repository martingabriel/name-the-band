"use client";

export type OptionState = "idle" | "pending" | "correct" | "wrong" | "dimmed";

const STYLES: Record<OptionState, string> = {
  idle: "bg-surface border-surface-2 enabled:active:bg-surface-2",
  pending: "bg-surface-2 border-ring",
  correct: "bg-success border-success text-success-contrast",
  wrong: "bg-danger border-danger text-danger-contrast",
  dimmed: "bg-surface border-surface-2 opacity-45",
};

interface Props {
  bandName: string;
  title: string;
  state: OptionState;
  disabled: boolean;
  onSelect: () => void;
}

/** One answer, labelled "Band – Song". */
export function OptionButton({ bandName, title, state, disabled, onSelect }: Props) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      data-testid="option"
      data-state={state}
      className={[
        "flex h-13 w-full items-center gap-3 rounded-xl border-2 px-4 text-left transition-colors",
        "[@media(max-height:620px)]:h-11",
        "focus-visible:ring-ring focus-visible:ring-4 focus-visible:outline-none",
        "disabled:cursor-default",
        STYLES[state],
      ].join(" ")}
    >
      <span className="line-clamp-2 min-w-0 flex-1 text-[0.95rem] leading-tight">
        <span className="font-bold">{bandName}</span> – {title}
      </span>
      {state === "correct" && (
        <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-label="Correct answer">
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {state === "wrong" && (
        <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-label="Your answer">
          <path
            d="M6.5 6.5l11 11M17.5 6.5l-11 11"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  );
}
