// Synthesized Web Audio API feedback (zero external audio files required)

let audioCtx: AudioContext | null = null;
let alarmIntervalId: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Pleasant dual-tone chime for successful IN / OUT scan
 */
export function playSuccessChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playNote = (freq: number, startOffset: number, duration: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration);
  };

  playNote(660, 0, 0.14);
  playNote(880, 0.11, 0.22);
}

/**
 * Distinct low-pitched double-buzz for expired QR, outside hours, or proxy block
 */
export function playErrorBuzz(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const buzz = (startOffset: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now + startOffset);
    osc.frequency.linearRampToValueAtTime(125, now + startOffset + 0.18);
    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.linearRampToValueAtTime(0.22, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + 0.22);
  };

  buzz(0);
  buzz(0.26);
}

/**
 * Single burst of urgent high-low security siren for BANNED phone OUT attempt
 */
function playSirenBurst(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.setValueAtTime(620, now + 0.18);
  osc.frequency.setValueAtTime(920, now + 0.36);
  osc.frequency.setValueAtTime(580, now + 0.54);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.26, now + 0.03);
  gain.gain.setValueAtTime(0.26, now + 0.68);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.74);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.76);

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([250, 100, 250, 100, 350]);
    } catch {
      // ignore vibration unsupported
    }
  }
}

/**
 * Starts continuous urgent alarm siren until stopBanAlarmSiren() is called
 */
export function startBanAlarmSiren(): void {
  stopBanAlarmSiren();
  playSirenBurst();
  alarmIntervalId = window.setInterval(() => {
    playSirenBurst();
  }, 1150);
}

export function stopBanAlarmSiren(): void {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}

/**
 * Plays a short 1-burst test siren for Teacher Portal audio check
 */
export function playSingleBanAlarmBurst(): void {
  playSirenBurst();
}

/**
 * Fires a browser notification if permission was granted by the teacher
 */
export function sendBrowserBanNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body, requireInteraction: true });
    } catch {
      // ignore sandbox notification errors
    }
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}
