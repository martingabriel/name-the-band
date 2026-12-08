import { z } from "zod";
import {
  DEFAULT_GENRE,
  DIFFICULTIES,
  GENRES,
  OPTIONS_PER_ROUND,
  TOTAL_ROUNDS,
} from "../game/config";

export const PLAYER_HEADER = "x-player-id";

export const playerIdSchema = z.uuid();
export const gameIdSchema = z.uuid();
export const audioTokenSchema = z.uuid();
export const difficultySchema = z.enum(DIFFICULTIES);
export const genreSchema = z.enum(GENRES);

export const roundNumberSchema = z.coerce.number().int().min(1).max(TOTAL_ROUNDS);

export const createGameBody = z.strictObject({
  // Older clients don't send a genre; they only knew metalcore.
  genre: genreSchema.default(DEFAULT_GENRE),
  difficulty: difficultySchema,
});

export const answerBody = z.strictObject({
  round: z.number().int().min(1).max(TOTAL_ROUNDS),
  optionIndex: z
    .number()
    .int()
    .min(0)
    .max(OPTIONS_PER_ROUND - 1),
});

export type CreateGameBody = z.infer<typeof createGameBody>;
export type AnswerBody = z.infer<typeof answerBody>;
