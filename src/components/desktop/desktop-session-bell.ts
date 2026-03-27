"use client";

export function playDesktopBellTone(
  audioVolume: number,
  audioContextRef: React.MutableRefObject<AudioContext | null>,
) {
  if (audioVolume <= 0 || typeof window === "undefined") {
    return;
  }
  const AudioContextCtor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) {
    return;
  }
  const context = audioContextRef.current ?? new AudioContextCtor();
  audioContextRef.current = context;
  if (context.state === "suspended") {
    void context.resume().catch(() => undefined);
  }
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gain.gain.value = Math.min(1, Math.max(0, audioVolume / 100));
  oscillator.connect(gain);
  gain.connect(context.destination);
  const now = context.currentTime;
  gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  oscillator.start(now);
  oscillator.stop(now + 0.2);
}
