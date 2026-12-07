export type LookMode = 'scenes' | 'classic';
export type ClockStyle = 'duo' | 'rounded' | 'tall';
export type ClockAlignment = 'dynamic' | 'left' | 'center' | 'right';
export type AppLanguage = 'pt-BR' | 'en' | 'tr';

export interface SceneSpec {
  id: string;
  title: string;
  bgAsset: string;
  fgAsset?: string;
  glassAsset?: string;
  waterSplit?: boolean;
  leftAlign?: boolean;
  darkClock?: boolean;
}

export interface LauncherAppItem {
  id: string;
  name: string;
  logo: string;
  category: 'native' | 'streaming' | 'system';
  action: 'iptv-live' | 'iptv-vod' | 'releases' | 'present' | 'settings' | 'other-apps' | 'external';
  url?: string;
  accent?: string;
  dockRow?: number;
}

export interface EpgProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  category: string;
  startTime: string; // ISO string
  endTime: string;   // ISO string
  thumbnail?: string;
  rating?: string;
}

export interface IptvChannel {
  id: string;
  number: number;
  name: string;
  group: string;
  logo: string;
  thumbnail: string;
  streamUrl: string;
  quality: '4K' | 'FHD' | 'HD' | 'SD';
  source: 'saimo-canais' | 'm3u' | 'custom';
  tvgId?: string;
  isLive: boolean;
  embedUrl?: string;
  epg: EpgProgram[];
}

export interface VodItem {
  id: string;
  title: string;
  originalTitle?: string;
  type: 'movie' | 'series';
  genre: string;
  year: number;
  duration: string;
  rating: string;
  score: string;
  synopsis: string;
  poster: string;
  backdrop: string;
  streamUrl: string;
  embedUrl?: string;
  quality: '4K HDR' | 'Full HD' | 'HD';
  source: 'saimo-filmes' | 'custom';
  seasons?: number;
  episodes?: { number: number; title: string; duration: string; streamUrl: string }[];
}

export interface IptvConfig {
  channelsPortalUrl: string;
  moviesPortalUrl: string;
  m3uUrl: string;
  epgUrl: string;
  xtreamHost: string;
  xtreamUser: string;
  defaultPlayerMode: 'native' | 'portal';
  autoPlayPreview: boolean;
  lastSyncedAt?: string;
  lastSyncSummary?: string;
}

export interface IptvCatalogResponse {
  config: IptvConfig;
  channels: IptvChannel[];
  movies: VodItem[];
}

export type ReleaseChannel = 'stable' | 'beta' | 'canary';
export type ReleaseStatus = 'published' | 'draft';
export type ReleaseSource = 'github-actions' | 'github-sync' | 'manual';

export interface PlatformRelease {
  id: string;
  version: string;
  versionCode: number;
  channel: ReleaseChannel;
  status: ReleaseStatus;
  title: string;
  changelog: string;
  downloadUrl: string;
  fileName: string;
  fileSize: number;
  sha256: string;
  minApi: number;
  mandatory: boolean;
  rolloutPercent: number;
  downloads: number;
  createdAt: string;
  publishedAt: string | null;
  author: string;
  source?: ReleaseSource;
  githubReleaseUrl?: string;
}

export interface GitHubActionsConfig {
  repo: string;
  branch: string;
  workflowFile: string;
  tokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  lastSyncedAt?: string;
  lastDispatchAt?: string;
  lastStatus?: string;
}

export interface ReleasesResponse {
  releases: PlatformRelease[];
  latestStable: PlatformRelease | null;
  latestAny: PlatformRelease | null;
  totalDownloads: number;
  nextVersions: {
    patch: string;
    minor: string;
    major: string;
  };
}

export interface WeatherInfo {
  city: string;
  tempC: number;
  condition: string;
  code: number;
  highC: number;
  lowC: number;
  humidity: number;
  windKmh: number;
  forecast: { day: string; highC: number; lowC: number; condition: string }[];
}

export interface LauncherSettings {
  lookMode: LookMode;
  activeSceneId: string;
  classicWallpaper: string;
  clockStyle: ClockStyle;
  clockAlignment: ClockAlignment;
  clock24h: boolean;
  smallClock: boolean;
  showGreeting: boolean;
  userName: string;
  dockScale: number; // 50..150
  dockRows: number;  // 1..3
  dockNames: boolean;
  uiSounds: boolean;
  language: AppLanguage;
  installedVersion: string;
  updateChannel: ReleaseChannel;
  autoCheckUpdates: boolean;
  caffeineMode: boolean;
  city: string;
}
