const DOM_PRIMARY_BUTTON = 1;
const DOM_SECONDARY_BUTTON = 2;
const DOM_AUXILIARY_BUTTON = 4;
const DOM_BACK_BUTTON = 8;
const DOM_FORWARD_BUTTON = 16;

const VNC_LEFT_BUTTON = 1;
const VNC_MIDDLE_BUTTON = 2;
const VNC_RIGHT_BUTTON = 4;
const VNC_WHEEL_UP_BUTTON = 8;
const VNC_WHEEL_DOWN_BUTTON = 16;
const VNC_BUTTON_SIX = 32;
const VNC_BUTTON_SEVEN = 64;

export function mapDesktopPointerButtons(
  protocol: "vnc" | "rdp",
  buttons: number,
  emulateMiddleButton = false,
): number {
  if (protocol !== "vnc") {
    return buttons;
  }

  if (
    emulateMiddleButton &&
    (buttons & DOM_PRIMARY_BUTTON) !== 0 &&
    (buttons & DOM_SECONDARY_BUTTON) !== 0 &&
    (buttons & DOM_AUXILIARY_BUTTON) === 0
  ) {
    return VNC_MIDDLE_BUTTON;
  }

  let mask = 0;
  if (buttons & DOM_PRIMARY_BUTTON) mask |= VNC_LEFT_BUTTON;
  if (buttons & DOM_AUXILIARY_BUTTON) mask |= VNC_MIDDLE_BUTTON;
  if (buttons & DOM_SECONDARY_BUTTON) mask |= VNC_RIGHT_BUTTON;
  if (buttons & DOM_BACK_BUTTON) mask |= VNC_BUTTON_SIX;
  if (buttons & DOM_FORWARD_BUTTON) mask |= VNC_BUTTON_SEVEN;
  return mask;
}

export function createVncWheelButtonPulses(
  deltaY: number,
  threshold = 120,
  speed = 10,
): number[] {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return [];
  }

  const safeThreshold = Math.max(1, threshold);
  const speedScale = Math.max(1, speed) / 10;
  const stepCount = Math.min(
    16,
    Math.max(1, Math.ceil((Math.abs(deltaY) / safeThreshold) * speedScale)),
  );
  const buttonMask = deltaY > 0 ? VNC_WHEEL_DOWN_BUTTON : VNC_WHEEL_UP_BUTTON;
  return Array.from({ length: stepCount }, () => buttonMask);
}
