"use client";

export type HapticKind = "tap" | "success" | "error";

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 10,
  success: [18, 60, 18],
  error: [70, 50, 70],
};

let iosSwitch: HTMLLabelElement | null = null;

/**
 * iOS Safari has no Vibration API, but since iOS 18 toggling a native switch
 * control gives a light haptic tick. A hidden one is toggled for feedback.
 */
function iosTick(): void {
  if (!iosSwitch) {
    iosSwitch = document.createElement("label");
    iosSwitch.setAttribute("aria-hidden", "true");
    iosSwitch.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    iosSwitch.append(input);
    document.body.append(iosSwitch);
  }
  iosSwitch.click();
}

/** Short vibration feedback where the device supports it; does nothing otherwise. */
export function haptic(kind: HapticKind): void {
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(PATTERNS[kind]);
      return;
    }
    if (/iP(hone|ad|od)/.test(navigator.userAgent)) {
      iosTick();
      if (kind === "error") setTimeout(iosTick, 120);
    }
  } catch {
    // Haptics are a nicety; never let them break a tap.
  }
}
