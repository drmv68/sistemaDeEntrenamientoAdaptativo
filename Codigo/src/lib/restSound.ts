// Se prepara en el gesto que inicia el descanso para navegadores móviles.
let audio: AudioContext | undefined;
export function prepareTone() {
  try {
    const Context =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    if (!audio || audio.state === 'closed') audio = new Context();
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch {
    /* El temporizador sigue disponible sin audio. */
  }
}
export function finishTone() {
  try {
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(740, now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
    oscillator.start(now);
    oscillator.stop(now + 0.34);
  } catch {
    /* Un contexto suspendido no interrumpe los avisos. */
  }
}
export function releaseTone() {
  if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
  audio = undefined;
}
