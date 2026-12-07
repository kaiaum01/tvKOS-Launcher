import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  ChevronRight,
  Clapperboard,
  Download,
  ExternalLink,
  Play,
  Rocket,
  Search,
  SlidersHorizontal,
  Tv,
  X,
} from 'lucide-react';
import {
  DEFAULT_LAUNCHER_APPS,
  DEFAULT_SETTINGS,
  EXTRA_APPS,
  compareVersions,
} from './constants';
import { playTvSound } from './sound';
import type {
  IptvCatalogResponse,
  IptvChannel,
  IptvConfig,
  LauncherAppItem,
  LauncherSettings,
  PlatformRelease,
  ReleasesResponse,
  VodItem,
  WeatherInfo,
} from './types';
import { formatHourMin, getActiveEpg } from './utils/epg';
import { ControlPanelOverlay } from './components/ControlPanelOverlay';
import { IptvHub, type IptvTab } from './components/IptvHub';
import { LiquidDock } from './components/LiquidDock';
import { ReleasesHub } from './components/ReleasesHub';
import { SceneBackdrop } from './components/SceneBackdrop';
import { SettingsModal } from './components/SettingsModal';
import { UniversalSearchModal } from './components/UniversalSearchModal';
import { VideoPlayerModal, type PlayerMedia } from './components/VideoPlayerModal';

const SETTINGS_KEY = 'tvos.launcher.settings.v3';
const FAVORITES_KEY = 'tvos.launcher.favorites.v1';

const DEFAULT_IPTV_CONFIG: IptvConfig = {
  channelsPortalUrl: 'https://canais-saimo.pages.dev/',
  moviesPortalUrl: 'https://filmes-saimo.pages.dev/',
  m3uUrl: '',
  epgUrl: '',
  xtreamHost: '',
  xtreamUser: '',
  defaultPlayerMode: 'native',
  autoPlayPreview: true,
};

type ActiveModal =
  | null
  | { kind: 'iptv'; tab: IptvTab }
  | { kind: 'releases' }
  | { kind: 'control-panel' }
  | { kind: 'settings' }
  | { kind: 'search' }
  | { kind: 'other-apps' }
  | { kind: 'presentation' }
  | { kind: 'screensaver' }
  | { kind: 'ota-prompt'; release: PlatformRelease };

export function App() {
  const [settings, setSettings] = useState<LauncherSettings>(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(FAVORITES_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return ['saimo-sports-1', 'saimo-cine-prime', 'vod-horizonte-orbital'];
  });

  const [focusedDockIdx, setFocusedDockIdx] = useState(0);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [playerMedia, setPlayerMedia] = useState<PlayerMedia | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [installingRelease, setInstallingRelease] = useState<{
    release: PlatformRelease;
    progress: number;
  } | null>(null);

  // Backend data
  const [iptvConfig, setIptvConfig] = useState<IptvConfig>(DEFAULT_IPTV_CONFIG);
  const [channels, setChannels] = useState<IptvChannel[]>([]);
  const [movies, setMovies] = useState<VodItem[]>([]);
  const [releases, setReleases] = useState<PlatformRelease[]>([]);
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [shelfExpanded, setShelfExpanded] = useState(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const updateSettings = useCallback((patch: Partial<LauncherSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/iptv/catalog');
      if (!res.ok) return;
      const data = (await res.json()) as IptvCatalogResponse;
      setIptvConfig(data.config);
      setChannels(data.channels || []);
      setMovies(data.movies || []);
    } catch {
      // keep existing state
    }
  }, []);

  const fetchReleases = useCallback(async () => {
    try {
      const res = await fetch('/api/releases');
      if (!res.ok) return;
      const data = (await res.json()) as ReleasesResponse;
      setReleases(data.releases || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchWeather = useCallback(async (city: string) => {
    try {
      const res = await fetch(`/api/weather?city=${encodeURIComponent(city)}`);
      if (!res.ok) return;
      const data = (await res.json()) as WeatherInfo;
      setWeather(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
    void fetchReleases();
  }, [fetchCatalog, fetchReleases]);

  useEffect(() => {
    void fetchWeather(settings.city);
  }, [settings.city, fetchWeather]);

  const latestAvailableRelease = useMemo(() => {
    const pub = releases.find(
      (r) => r.status === 'published' && r.channel === settings.updateChannel,
    );
    if (pub && compareVersions(settings.installedVersion, pub.version)) {
      return pub;
    }
    return null;
  }, [releases, settings.updateChannel, settings.installedVersion]);

  const startInstallRelease = useCallback(
    (rel: PlatformRelease) => {
      playTvSound('click', settings.uiSounds);
      setModal(null);
      setInstallingRelease({ release: rel, progress: 8 });
      // Trigger download counter on backend
      void fetch(rel.downloadUrl, { method: 'GET' }).catch(() => {});

      let p = 8;
      const interval = window.setInterval(() => {
        p += 22;
        if (p >= 100) {
          window.clearInterval(interval);
          setInstallingRelease({ release: rel, progress: 100 });
          window.setTimeout(() => {
            updateSettings({ installedVersion: rel.version });
            setInstallingRelease(null);
            void fetchReleases();
            showToast(`Launcher atualizado para v${rel.version} com sucesso!`);
          }, 500);
        } else {
          setInstallingRelease({ release: rel, progress: p });
        }
      }, 280);
    },
    [settings.uiSounds, updateSettings, fetchReleases, showToast],
  );

  const launchApp = useCallback(
    (app: LauncherAppItem) => {
      playTvSound('click', settings.uiSounds);
      if (app.action === 'iptv-live') {
        setModal({ kind: 'iptv', tab: 'live' });
      } else if (app.action === 'iptv-vod') {
        setModal({ kind: 'iptv', tab: 'vod' });
      } else if (app.action === 'releases') {
        setModal({ kind: 'releases' });
      } else if (app.action === 'settings') {
        setModal({ kind: 'settings' });
      } else if (app.action === 'other-apps') {
        setModal({ kind: 'other-apps' });
      } else if (app.action === 'present') {
        setModal({ kind: 'presentation' });
      } else if (app.action === 'external') {
        showToast(`${app.name} — disponível na Android TV ou via Saimo TV integrado.`);
      }
    },
    [settings.uiSounds, showToast],
  );

  // Keyboard / TV Remote D-Pad navigation on Home Screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (playerMedia) return;
      if (modal) {
        if (e.key === 'Escape') {
          playTvSound('back', settings.uiSounds);
          setModal(null);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        playTvSound('navigate', settings.uiSounds);
        setFocusedDockIdx((i) => (i + 1) % DEFAULT_LAUNCHER_APPS.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        playTvSound('navigate', settings.uiSounds);
        setFocusedDockIdx(
          (i) => (i - 1 + DEFAULT_LAUNCHER_APPS.length) % DEFAULT_LAUNCHER_APPS.length,
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const app = DEFAULT_LAUNCHER_APPS[focusedDockIdx];
        if (app) launchApp(app);
      } else if (e.key === '/' || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        playTvSound('click', settings.uiSounds);
        setModal({ kind: 'search' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, playerMedia, focusedDockIdx, launchApp, settings.uiSounds]);

  const focusedApp = DEFAULT_LAUNCHER_APPS[focusedDockIdx];
  const isHomeOverlayOpen = modal !== null && modal.kind !== 'screensaver';

  return (
    <div className="relative h-screen w-screen overflow-hidden select-none">
      {/* Layered Night Scenes Backdrop + Giant Glass Clock behind foreground mountain cutout */}
      <SceneBackdrop
        settings={settings}
        weather={weather}
        dimmed={isHomeOverlayOpen}
        onWeatherClick={() => {
          playTvSound('click', settings.uiSounds);
          setModal({ kind: 'control-panel' });
        }}
      />

      {/* Top-Right Circular Liquid Glass Controls (matching tvOS Launcher Home) */}
      {modal?.kind !== 'screensaver' && (
        <header className="fixed right-6 top-6 z-20 flex items-center gap-2.5">
          {latestAvailableRelease && (
            <button
              type="button"
              onClick={() => {
                playTvSound('click', settings.uiSounds);
                setModal({ kind: 'ota-prompt', release: latestAvailableRelease });
              }}
              className="liquid-glass flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold text-white transition hover:scale-105"
            >
              <Download className="h-3.5 w-3.5 text-emerald-300" />
              <span className="whitespace-nowrap">
                Atualização v{latestAvailableRelease.version}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playTvSound('click', settings.uiSounds);
              setModal({ kind: 'search' });
            }}
            aria-label="Busca Universal"
            title="Busca Universal (/)"
            className="liquid-glass flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:scale-105"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              playTvSound('click', settings.uiSounds);
              setModal({ kind: 'control-panel' });
            }}
            aria-label="Painel de Controle"
            title="Painel de Controle"
            className="liquid-glass flex h-11 w-11 items-center justify-center rounded-full text-white transition hover:scale-105"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </header>
      )}

      {/* Home Bottom Area: Dock-Linked Native Saimo Live Shelf + Resizable Liquid Glass Dock */}
      {modal?.kind !== 'screensaver' && (
        <div className="fixed inset-x-0 bottom-5 z-20 flex flex-col items-center gap-4 px-4">
          {/* Dock-Linked Focused App Shelf (Saimo TV Live / Saimo Filmes / Releases OTA) */}
          {shelfExpanded &&
            (focusedApp?.id === 'saimo-tv' ||
              focusedApp?.id === 'saimo-filmes' ||
              focusedApp?.id === 'releases-hub') && (
              <section
                aria-label="Prateleira Nativa do Launcher"
                className="w-full max-w-[1140px] transition-all duration-200"
              >
                {focusedApp.id === 'saimo-tv' && channels.length > 0 && (
                  <div className="liquid-glass rounded-3xl p-4">
                    <div className="mb-3 flex items-center justify-between px-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Tv className="h-4 w-4 text-sky-400" />
                        <span>Saimo TV · Agora no Ar</span>
                        <span className="text-white/45 font-normal">·</span>
                        <span className="text-white/65 font-normal">
                          Guia EPG ao vivo &amp; miniaturas
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'iptv', tab: 'epg' })}
                          className="flex items-center gap-1 text-xs font-semibold text-sky-300 hover:text-white"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          Guia EPG
                        </button>
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'iptv', tab: 'live' })}
                          className="flex items-center gap-0.5 text-xs font-semibold text-white/85 hover:text-white"
                        >
                          Ver todos ({channels.length})
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShelfExpanded(false)}
                          className="rounded-lg p-1 text-white/50 hover:text-white"
                          title="Minimizar prateleira"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      {channels.slice(0, 4).map((ch) => {
                        const epg = getActiveEpg(ch);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              playTvSound('click', settings.uiSounds);
                              setPlayerMedia({ kind: 'channel', channel: ch });
                            }}
                            className="group relative aspect-video overflow-hidden rounded-2xl border border-white/15 bg-slate-950 text-left transition hover:scale-[1.03] hover:border-white/50"
                          >
                            <img
                              src={ch.thumbnail}
                              alt={ch.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                            <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                              <img
                                src={ch.logo}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-5 w-5 rounded-md bg-black/50 object-cover"
                              />
                              <span className="text-[11px] font-semibold text-white drop-shadow">
                                {ch.name}
                              </span>
                            </div>
                            <div className="absolute inset-x-2.5 bottom-2.5">
                              <div className="truncate text-xs font-semibold text-white">
                                {epg.current?.title || ch.group}
                              </div>
                              <div className="mt-0.5 flex items-center justify-between font-mono-tabular text-[10px] text-white/65">
                                <span>
                                  {epg.current
                                    ? `${formatHourMin(epg.current.startTime)}–${formatHourMin(epg.current.endTime)}`
                                    : 'Ao Vivo'}
                                </span>
                                <span>{ch.quality}</span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/20">
                                <div
                                  className="h-full rounded-full bg-sky-400"
                                  style={{ width: `${epg.progressPercent}%` }}
                                />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {focusedApp.id === 'saimo-filmes' && movies.length > 0 && (
                  <div className="liquid-glass rounded-3xl p-4">
                    <div className="mb-3 flex items-center justify-between px-1">
                      <div className="flex items-center gap-2 text-xs font-semibold text-white">
                        <Clapperboard className="h-4 w-4 text-amber-400" />
                        <span>Saimo Filmes &amp; Séries</span>
                        <span className="text-white/45 font-normal">·</span>
                        <span className="text-white/65 font-normal">
                          filmes-saimo.pages.dev integrado
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'iptv', tab: 'vod' })}
                          className="flex items-center gap-0.5 text-xs font-semibold text-white/85 hover:text-white"
                        >
                          Catálogo completo ({movies.length})
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShelfExpanded(false)}
                          className="rounded-lg p-1 text-white/50 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      {movies.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            playTvSound('click', settings.uiSounds);
                            setPlayerMedia({ kind: 'vod', item: m, streamUrl: m.streamUrl });
                          }}
                          className="group relative aspect-video overflow-hidden rounded-2xl border border-white/15 bg-slate-950 text-left transition hover:scale-[1.03] hover:border-white/50"
                        >
                          <img
                            src={m.poster}
                            alt={m.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                          <div className="absolute inset-x-2.5 bottom-2.5">
                            <div className="truncate text-xs font-semibold text-white">
                              {m.title}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] text-white/70">
                              <span>
                                {m.genre} · {m.year}
                              </span>
                              <span className="font-mono-tabular text-amber-300">★ {m.score}</span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {focusedApp.id === 'releases-hub' && (
                  <div className="liquid-glass flex flex-wrap items-center justify-between gap-4 rounded-3xl px-5 py-4">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                        <Rocket className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-white">
                          <span>Central de Releases &amp; Atualizações OTA</span>
                          <span className="text-white/40">·</span>
                          <span className="font-mono-tabular text-xs text-emerald-300">
                            v{settings.installedVersion} instalada
                          </span>
                        </div>
                        <p className="text-xs text-white/65">
                          {releases.length} releases cadastradas · Envie novos APKs, gerencie canais stable/beta e publique atualizações OTA.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModal({ kind: 'releases' })}
                      className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                    >
                      Gerenciar &amp; Enviar Release
                    </button>
                  </div>
                )}
              </section>
            )}

          {/* Small Restore Shelf pill button only when shelf was manually minimized on Saimo tiles */}
          {!shelfExpanded &&
            (focusedApp?.id === 'saimo-tv' ||
              focusedApp?.id === 'saimo-filmes' ||
              focusedApp?.id === 'releases-hub') && (
              <button
                type="button"
                onClick={() => setShelfExpanded(true)}
                className="liquid-glass rounded-full px-4 py-1.5 text-xs font-medium text-white/85 hover:text-white"
              >
                Mostrar prateleira {focusedApp.name}
              </button>
            )}

          {/* Multi-Row Liquid Glass Dock */}
          <LiquidDock
            apps={DEFAULT_LAUNCHER_APPS}
            focusedIndex={focusedDockIdx}
            dockScale={settings.dockScale}
            dockRows={settings.dockRows}
            showNames={settings.dockNames}
            hasUpdateBadge={latestAvailableRelease !== null}
            onFocusIndex={(idx) => {
              if (idx !== focusedDockIdx) {
                playTvSound('navigate', settings.uiSounds);
                setFocusedDockIdx(idx);
              }
            }}
            onLaunchApp={launchApp}
          />
        </div>
      )}

      {/* Screensaver / Lock Screen tap-to-wake */}
      {modal?.kind === 'screensaver' && (
        <button
          type="button"
          onClick={() => {
            playTvSound('click', settings.uiSounds);
            setModal(null);
          }}
          className="fixed inset-0 z-30 flex items-end justify-center pb-10 text-xs font-medium text-white/55"
        >
          Clique ou pressione Esc para voltar ao Launcher
        </button>
      )}

      {/* Native Saimo IPTV Complete Hub */}
      {modal?.kind === 'iptv' && (
        <IptvHub
          initialTab={modal.tab}
          config={iptvConfig}
          channels={channels}
          movies={movies}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onPlay={(m) => {
            playTvSound('click', settings.uiSounds);
            setPlayerMedia(m);
          }}
          onRefreshCatalog={fetchCatalog}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setModal(null);
          }}
        />
      )}

      {/* Releases & OTA Updates Platform */}
      {modal?.kind === 'releases' && (
        <ReleasesHub
          releases={releases}
          installedVersion={settings.installedVersion}
          activeChannel={settings.updateChannel}
          onRefresh={fetchReleases}
          onInstallVersion={startInstallRelease}
          onChangeChannel={(ch) => updateSettings({ updateChannel: ch })}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setModal(null);
          }}
        />
      )}

      {/* Glass Control Panel Overlay */}
      {modal?.kind === 'control-panel' && (
        <ControlPanelOverlay
          settings={settings}
          weather={weather}
          onUpdateSettings={updateSettings}
          onOpenIptv={() => setModal({ kind: 'iptv', tab: 'live' })}
          onOpenReleases={() => setModal({ kind: 'releases' })}
          onOpenSettings={() => setModal({ kind: 'settings' })}
          onOpenSearch={() => setModal({ kind: 'search' })}
          onOpenScreensaver={() => setModal({ kind: 'screensaver' })}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setModal(null);
          }}
        />
      )}

      {/* Home Settings Modal */}
      {modal?.kind === 'settings' && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onOpenIptvSources={() => setModal({ kind: 'iptv', tab: 'sources' })}
          onOpenReleases={() => setModal({ kind: 'releases' })}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setModal(null);
          }}
        />
      )}

      {/* Universal Liquid Glass Search Modal */}
      {modal?.kind === 'search' && (
        <UniversalSearchModal
          apps={[...DEFAULT_LAUNCHER_APPS, ...EXTRA_APPS]}
          channels={channels}
          movies={movies}
          onLaunchApp={launchApp}
          onPlay={(m) => setPlayerMedia(m)}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setModal(null);
          }}
        />
      )}

      {/* macOS 26 Other Apps Frosted Glass Modal */}
      {modal?.kind === 'other-apps' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-6 backdrop-blur-xl"
          onClick={() => setModal(null)}
        >
          <div
            className="liquid-glass-panel w-full max-w-3xl rounded-3xl p-6 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">Outros Aplicativos</h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
              {EXTRA_APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    setModal(null);
                    launchApp(app);
                  }}
                  className="group flex flex-col items-center gap-2 rounded-2xl p-3 transition hover:bg-white/10"
                >
                  <img
                    src={app.logo}
                    alt={app.name}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-2xl object-cover shadow-md transition group-hover:scale-105"
                  />
                  <span className="truncate text-xs font-medium text-white/85">{app.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Presentation Mode Embedded Admin Modal */}
      {modal?.kind === 'presentation' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 md:p-8 backdrop-blur-xl"
          onClick={() => setModal(null)}
        >
          <div
            className="liquid-glass-panel flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 text-white">
              <div className="flex items-center gap-3">
                <img src="/assets/present/icon.svg" alt="" className="h-7 w-7" />
                <div>
                  <div className="font-display text-sm font-bold">Modo Apresentação</div>
                  <div className="text-xs text-white/60">
                    Código de pareamento da TV:{' '}
                    <span className="font-mono-tabular font-bold text-emerald-300">246810</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/present"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Nova aba
                </a>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src="/present"
              title="tvOS Launcher Presentation Admin"
              className="flex-1 w-full border-0 bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* Native OTA Update Prompt Modal */}
      {modal?.kind === 'ota-prompt' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl"
          onClick={() => setModal(null)}
        >
          <div
            className="liquid-glass-panel w-full max-w-lg rounded-3xl p-6 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                <Rocket className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xs font-semibold text-emerald-300">
                  Atualização OTA Disponível
                </div>
                <h2 className="font-display text-xl font-bold">
                  v{modal.release.version} · {modal.release.title}
                </h2>
              </div>
            </div>
            <div className="mt-4 rounded-2xl border border-white/10 bg-black/35 p-4 text-xs leading-relaxed whitespace-pre-line text-white/80">
              {modal.release.changelog}
            </div>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/10"
              >
                Mais tarde
              </button>
              <button
                type="button"
                onClick={() => startInstallRelease(modal.release)}
                className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200"
              >
                <Download className="h-4 w-4" />
                Baixar e Atualizar Agora
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Installing OTA Progress Overlay */}
      {installingRelease && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-xl">
          <div className="liquid-glass-panel w-full max-w-md rounded-3xl p-6 text-center text-white">
            <Rocket className="mx-auto h-8 w-8 text-emerald-400" />
            <h3 className="mt-3 font-display text-lg font-bold">
              Instalando v{installingRelease.release.version}…
            </h3>
            <p className="mt-1 text-xs text-white/65">
              Verificando assinatura SHA-256 e aplicando pacote OTA
            </p>
            <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-200"
                style={{ width: `${installingRelease.progress}%` }}
              />
            </div>
            <div className="mt-2 font-mono-tabular text-xs text-white/75">
              {installingRelease.progress}%
            </div>
          </div>
        </div>
      )}

      {/* Native Full-Screen HLS.js IPTV & VOD Player */}
      {playerMedia && (
        <VideoPlayerModal
          media={playerMedia}
          channels={channels}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onSwitchChannel={(ch) => {
            playTvSound('navigate', settings.uiSounds);
            setPlayerMedia({ kind: 'channel', channel: ch });
          }}
          onClose={() => {
            playTvSound('back', settings.uiSounds);
            setPlayerMedia(null);
          }}
        />
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="fixed left-1/2 top-6 z-50 -translate-x-1/2 rounded-full border border-white/20 bg-slate-950/90 px-5 py-2.5 text-xs font-semibold text-white shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
