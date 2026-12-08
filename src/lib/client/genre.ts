"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_GENRE, GENRES, type Genre } from "../game/config";

const STORAGE_KEY = "name-that-band:genre";
const listeners = new Set<() => void>();
let memoryGenre: Genre | null = null;

const isGenre = (value: unknown): value is Genre =>
  typeof value === "string" && (GENRES as readonly string[]).includes(value);

function read(): Genre {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isGenre(stored)) return stored;
  } catch {
    // Storage blocked: fall back to this page session's choice.
  }
  return memoryGenre ?? DEFAULT_GENRE;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Remembers the genre the player picked last, for the start and scores screens. */
export function setGenre(genre: Genre): void {
  memoryGenre = genre;
  try {
    window.localStorage.setItem(STORAGE_KEY, genre);
  } catch {
    // Kept in memory only.
  }
  for (const listener of listeners) listener();
}

/** The genre the player picked last (metalcore until they pick one). */
export function useGenre(): Genre {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_GENRE);
}
