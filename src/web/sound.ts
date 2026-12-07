type SoundKind = 'navigate' | 'click' | 'back';

const SOUND_URLS: Record<SoundKind, string> = {
  navigate: '/assets/sounds/Navigate.ogg',
  click: '/assets/sounds/Click.ogg',
  back: '/assets/sounds/Back.ogg',
};

const pool: Partial<Record<SoundKind, HTMLAudioElement>> = {};

export function playTvSound(kind: SoundKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    let audio = pool[kind];
    if (!audio) {
      audio = new Audio(SOUND_URLS[kind]);
      audio.volume = kind === 'navigate' ? 0.28 : 0.36;
      pool[kind] = audio;
    }
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // Autoplay policies ignore pre-interaction playback safely
    });
  } catch {
    // Ignore audio errors
  }
}
