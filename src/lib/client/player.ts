"use client";

const STORAGE_KEY = "name-that-band:player-id";
let memoryId: string | null = null;

/**
 * RFC 4122 v4 UUID. `crypto.randomUUID` only exists in secure contexts, and a
 * phone opening the server over plain http://192.168.x.x is not one, so fall
 * back to `crypto.getRandomValues`, which works everywhere.
 */
function uuidV4(): string {
  if (typeof crypto.randomUUID === "function" && window.isSecureContext) {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Anonymous player ID, created on first visit and kept in localStorage. */
export function getPlayerId(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && UUID.test(stored)) return stored;
    const created = uuidV4();
    window.localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    // Storage blocked (e.g. some private modes): keep one ID for this page session.
    memoryId ??= uuidV4();
    return memoryId;
  }
}
