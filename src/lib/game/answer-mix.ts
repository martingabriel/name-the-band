import { FAME_TIER_OVERRIDES } from "../bands";
import type { Band } from "../tracks/types";
import {
  ANSWERS_PER_TIER,
  FAME_TIER_MIN_FANS,
  FAME_TIERS,
  MAX_ANSWER_SHARE,
  TOTAL_ROUNDS,
  type FameTier,
} from "./config";
import { pick, pickWeighted, type Rng } from "./random";

/**
 * Which bands a game's answers come from: a set number of big, mid-size and
 * small bands per game (ANSWERS_PER_TIER), any band within a group equally likely.
 */
export interface AnswerMix {
  tierOf: ReadonlyMap<number, FameTier>;
  /** Answers per game from each group, for this genre's bands. */
  perGame: Readonly<Record<FameTier, number>>;
}

export function fameTier(fans: number | undefined): FameTier {
  if (fans === undefined) return "mid";
  if (fans >= FAME_TIER_MIN_FANS.big) return "big";
  return fans >= FAME_TIER_MIN_FANS.mid ? "mid" : "small";
}

/**
 * The answer mix for a genre's playable bands. A group with few bands takes at
 * most MAX_ANSWER_SHARE of its band count per game; the rest moves down a group
 * (big → mid → small), and only if the small bands can't take it either, back up.
 * A band in `overrides` (FAME_TIER_OVERRIDES) is in that group whatever its fans.
 */
export function answerMix(
  bands: readonly Band[],
  fansByBand: ReadonlyMap<number, number>,
  overrides: ReadonlyMap<number, { tier: FameTier }> = FAME_TIER_OVERRIDES,
): AnswerMix {
  const tierOf = new Map(
    bands.map((b) => [b.id, overrides.get(b.id)?.tier ?? fameTier(fansByBand.get(b.id))]),
  );
  const count = (tier: FameTier) => [...tierOf.values()].filter((t) => t === tier).length;
  const perGame: Record<FameTier, number> = { big: 0, mid: 0, small: 0 };
  let carry = 0;
  for (const tier of FAME_TIERS) {
    const wanted = ANSWERS_PER_TIER[tier] + carry;
    const cap = tier === "small" ? count(tier) : Math.floor(count(tier) * MAX_ANSWER_SHARE);
    perGame[tier] = Math.min(wanted, cap);
    carry = wanted - perGame[tier];
  }
  // Too few bands overall for the caps: fill up from the biggest group again.
  for (const tier of FAME_TIERS) {
    const extra = Math.min(carry, count(tier) - perGame[tier]);
    perGame[tier] += extra;
    carry -= extra;
  }
  return { tierOf, perGame };
}

/** Answers per group still to come in a game, after its previous answers. */
export function remainingAnswers(
  mix: AnswerMix,
  previousAnswerBandIds: readonly number[],
): Record<FameTier, number> {
  const remaining = { ...mix.perGame };
  for (const id of previousAnswerBandIds) {
    const tier = mix.tierOf.get(id);
    if (tier) remaining[tier] = Math.max(0, remaining[tier] - 1);
  }
  return remaining;
}

/**
 * The next answer band: a group with answers left (chosen in proportion to how
 * many it has left, so the order within a game is random), then any of its
 * candidate bands. Without a mix, or if no group with answers left has a
 * candidate, any candidate.
 */
export function pickAnswerBand<T extends Band>(
  rng: Rng,
  candidates: readonly T[],
  mix?: { mix: AnswerMix; remaining: Readonly<Record<FameTier, number>> },
): T {
  if (!mix) return pick(rng, candidates);
  const inTier = (tier: FameTier) => candidates.filter((b) => mix.mix.tierOf.get(b.id) === tier);
  const open = FAME_TIERS.filter((t) => mix.remaining[t] > 0 && inTier(t).length > 0);
  if (open.length === 0) return pick(rng, candidates);
  const tier = pickWeighted(rng, open, (t) => mix.remaining[t]);
  return pick(rng, inTier(tier));
}

/** TOTAL_ROUNDS is what ANSWERS_PER_TIER adds up to. */
export const ANSWERS_PER_GAME = FAME_TIERS.reduce((n, t) => n + ANSWERS_PER_TIER[t], 0);
if (ANSWERS_PER_GAME !== TOTAL_ROUNDS) {
  throw new Error(`ANSWERS_PER_TIER adds up to ${ANSWERS_PER_GAME}, not ${TOTAL_ROUNDS}`);
}
