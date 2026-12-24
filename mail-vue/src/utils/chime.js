// A short two-note sound for messages that arrive while the app is open. Browsers only allow sound
// after the user has interacted with the page; until then this stays silent.
let context;
export function chime() {
  try {
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    context ||= new AudioContext();
    context.resume();
    [880, 1320].forEach((frequency, index) => {
      const start = context.currentTime + index * 0.12, tone = context.createOscillator(), gain = context.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.12, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + 0.25);
    });
    navigator.vibrate?.(120);
  } catch { /* sound is optional */ }
}
