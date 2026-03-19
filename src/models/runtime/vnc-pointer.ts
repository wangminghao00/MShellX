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
): number {
  if (protocol !== "vnc") {
    return buttons;
  }

  let mask = 0;
  if (buttons & DOM_PRIMARY_BUTTON) mask |= VNC_LEFT_BUTTON;
  if (buttons & DOM_AUXILIARY_BUTTON) mask |= VNC_MIDDLE_BUTTON;
  if (buttons & DOM_SECONDARY_BUTTON) mask |= VNC_RIGHT_BUTTON;
  if (buttons & DOM_BACK_BUTTON) mask |= VNC_BUTTON_SIX;
  if (buttons & DOM_FORWARD_BUTTON) mask |= VNC_BUTTON_SEVEN;
  return mask;
}

export function createVncWheelButtonPulses(deltaY: number): number[] {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return [];
  }

  const stepCount = Math.min(8, Math.max(1, Math.ceil(Math.abs(deltaY) / 100)));
  const buttonMask = deltaY > 0 ? VNC_WHEEL_DOWN_BUTTON : VNC_WHEEL_UP_BUTTON;
  return Array.from({ length: stepCount }, () => buttonMask);
}
