import type { LauncherAppItem, LauncherSettings, SceneSpec } from './types';

export const SCENES: SceneSpec[] = [
  {
    id: 'night',
    title: 'Night',
    bgAsset: '/assets/backgrounds/scene-night.webp',
    fgAsset: '/assets/backgrounds/scene-night-fg.webp',
    glassAsset: '/assets/backgrounds/scene-night-glass.webp',
    leftAlign: false,
    darkClock: false,
  },
  {
    id: 'golden',
    title: 'Golden Hour',
    bgAsset: '/assets/backgrounds/scene-golden.webp',
    fgAsset: '/assets/backgrounds/scene-golden-fg.webp',
    glassAsset: '/assets/backgrounds/scene-golden-glass.webp',
    leftAlign: false,
    darkClock: false,
  },
  {
    id: 'water',
    title: 'Waterline',
    bgAsset: '/assets/backgrounds/scene-water.webp',
    glassAsset: '/assets/backgrounds/scene-water-glass.webp',
    waterSplit: true,
    leftAlign: false,
    darkClock: false,
  },
  {
    id: 'fog',
    title: 'Fog',
    bgAsset: '/assets/backgrounds/scene-fog.webp',
    fgAsset: '/assets/backgrounds/scene-fog-fg.webp',
    glassAsset: '/assets/backgrounds/scene-fog-glass.webp',
    leftAlign: true,
    darkClock: true,
  },
  {
    id: 'dawn',
    title: 'Rainforest Dawn',
    bgAsset: '/assets/backgrounds/scene-dawn.webp',
    fgAsset: '/assets/backgrounds/scene-dawn-fg.webp',
    glassAsset: '/assets/backgrounds/scene-dawn-glass.webp',
    leftAlign: false,
    darkClock: false,
  },
];

export const CLASSIC_WALLPAPERS = [
  { id: 'albury-storm', title: 'Albury Storm', asset: '/assets/backgrounds/albury-storm.webp' },
  { id: 'aresquiers-beach', title: 'Aresquiers Beach', asset: '/assets/backgrounds/aresquiers-beach.webp' },
  { id: 'grose-valley', title: 'Grose Valley', asset: '/assets/backgrounds/grose-valley.jpg' },
  { id: 'tessellated-pavement', title: 'Tessellated Pavement', asset: '/assets/backgrounds/tessellated-pavement.jpg' },
  { id: 'vang-vieng-sunset', title: 'Vang Vieng Sunset', asset: '/assets/backgrounds/vang-vieng-sunset.jpg' },
];

export const DEFAULT_LAUNCHER_APPS: LauncherAppItem[] = [
  {
    id: 'saimo-tv',
    name: 'TV ao Vivo',
    logo: '',
    category: 'native',
    action: 'iptv-live',
    accent: 'from-sky-500 to-blue-700',
  },
  {
    id: 'saimo-filmes',
    name: 'Filmes & Séries',
    logo: '',
    category: 'native',
    action: 'iptv-vod',
    accent: 'from-rose-500 to-violet-700',
  },
  {
    id: 'releases-hub',
    name: 'Releases & OTA',
    logo: '',
    category: 'native',
    action: 'releases',
    accent: 'from-emerald-500 to-teal-700',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    logo: '/assets/app-logos/com.google.android.youtube.tv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.youtube.com/tv',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    logo: '/assets/app-logos/com.netflix.ninja.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.netflix.com',
  },
  {
    id: 'prime-video',
    name: 'Prime Video',
    logo: '/assets/app-logos/com.amazon.amazonvideo.livingroom.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.primevideo.com',
  },
  {
    id: 'max',
    name: 'Max',
    logo: '/assets/app-logos/com.wbd.stream.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.max.com',
  },
  {
    id: 'disney-plus',
    name: 'Disney+',
    logo: '/assets/app-logos/com.disney.disneyplus.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.disneyplus.com',
  },
  {
    id: 'apple-tv',
    name: 'Apple TV+',
    logo: '/assets/app-logos/com.apple.atve.androidtv.appletv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://tv.apple.com',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    logo: '/assets/app-logos/com.spotify.tv.android.png',
    category: 'streaming',
    action: 'external',
    url: 'https://open.spotify.com',
  },
  {
    id: 'other-apps',
    name: 'Outros Apps',
    logo: '/assets/icons/Apps.png',
    category: 'system',
    action: 'other-apps',
  },
  {
    id: 'presentation',
    name: 'Apresentação',
    logo: '/assets/present/icon.svg',
    category: 'system',
    action: 'present',
  },
  {
    id: 'settings',
    name: 'Configurações',
    logo: '/assets/icons/System Settings.png',
    category: 'system',
    action: 'settings',
  },
];

export const EXTRA_APPS: LauncherAppItem[] = [
  {
    id: 'twitch',
    name: 'Twitch',
    logo: '/assets/app-logos/tv.twitch.android.app.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.twitch.tv',
  },
  {
    id: 'kayo',
    name: 'Kayo Sports',
    logo: '/assets/app-logos/au.com.kayosports.tv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://kayosports.com.au',
  },
  {
    id: 'paramount',
    name: 'Paramount+',
    logo: '/assets/app-logos/com.cbs.ca.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.paramountplus.com',
  },
  {
    id: 'stan',
    name: 'Stan',
    logo: '/assets/app-logos/au.com.stan.and.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.stan.com.au',
  },
  {
    id: 'abc-iview',
    name: 'ABC iview',
    logo: '/assets/app-logos/au.net.abc.iview.png',
    category: 'streaming',
    action: 'external',
    url: 'https://iview.abc.net.au',
  },
  {
    id: 'sbs',
    name: 'SBS On Demand',
    logo: '/assets/app-logos/com.sbs.ondemand.tv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.sbs.com.au/ondemand',
  },
  {
    id: 'ninenow',
    name: '9Now',
    logo: '/assets/app-logos/au.com.ninenow.ctv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.9now.com.au',
  },
  {
    id: 'tenplay',
    name: '10 Play',
    logo: '/assets/app-logos/au.com.tenplay.png',
    category: 'streaming',
    action: 'external',
    url: 'https://10play.com.au',
  },
  {
    id: 'foxtel',
    name: 'Foxtel',
    logo: '/assets/app-logos/au.com.foxtel.atv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://www.foxtel.com.au',
  },
  {
    id: 'binge',
    name: 'Binge',
    logo: '/assets/app-logos/au.com.streamotion.ares.tv.png',
    category: 'streaming',
    action: 'external',
    url: 'https://binge.com.au',
  },
];

export const DEFAULT_SETTINGS: LauncherSettings = {
  lookMode: 'scenes',
  activeSceneId: 'night',
  classicWallpaper: '/assets/backgrounds/grose-valley.jpg',
  clockStyle: 'duo',
  clockAlignment: 'dynamic',
  clock24h: true,
  smallClock: false,
  showGreeting: true,
  userName: 'Kaio',
  dockScale: 100,
  dockRows: 1,
  dockNames: true,
  uiSounds: true,
  language: 'pt-BR',
  installedVersion: '0.0.1',
  updateChannel: 'stable',
  autoCheckUpdates: true,
  caffeineMode: true,
  city: 'São Paulo',
};

export function compareVersions(current: string, remote: string): boolean {
  const clean = (s: string) => s.trim().replace(/^[vV]+/, '');
  const cp = clean(current).split(/[^0-9]+/).filter(Boolean).map(Number);
  const rp = clean(remote).split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(cp.length, rp.length);
  for (let i = 0; i < len; i++) {
    const cv = cp[i] ?? 0;
    const rv = rp[i] ?? 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}
