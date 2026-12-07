import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { IptvChannel, VodItem } from '../types';
import { formatHourMin, getActiveEpg } from '../utils/epg';

export type PlayerMedia =
  | { kind: 'channel'; channel: IptvChannel }
  | { kind: 'vod'; item: VodItem; episodeTitle?: string; streamUrl: string };

interface VideoPlayerModalProps {
  media: PlayerMedia;
  channels: IptvChannel[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onSwitchChannel: (channel: IptvChannel) => void;
  onClose: () => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  media,
  channels,
  favorites,
  onToggleFavorite,
  onSwitchChannel,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [osdVisible, setOsdVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [portalEmbed, setPortalEmbed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [levels, setLevels] = useState<{ index: number; label: string }[]>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const streamUrl = media.kind === 'channel' ? media.channel.streamUrl : media.streamUrl;
  const portalUrl = media.kind === 'channel' ? media.channel.embedUrl : media.item.embedUrl;
  const mediaId = media.kind === 'channel' ? media.channel.id : media.item.id;
  const isFav = favorites.includes(mediaId);
  const epgState = media.kind === 'channel' ? getActiveEpg(media.channel) : null;

  const bumpOsd = () => {
    setOsdVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!drawerOpen && !qualityMenuOpen) setOsdVisible(false);
    }, 4500);
  };

  useEffect(() => {
    bumpOsd();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [mediaId, drawerOpen, qualityMenuOpen]);

  useEffect(() => {
    if (portalEmbed) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setErrorMsg(null);
    setLevels([]);
    setActiveLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = /\.m3u8(\?|$)/i.test(streamUrl) || streamUrl.includes('.m3u8');

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: media.kind === 'channel',
        backBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        const parsedLevels = data.levels.map((lv, idx) => ({
          index: idx,
          label: lv.height ? `${lv.height}p` : `${Math.round(lv.bitrate / 1000)} kbps`,
        }));
        setLevels(parsedLevels);
        setLoading(false);
        video.volume = volume;
        video.muted = muted;
        video.play().catch(() => {
          video.muted = true;
          setMuted(true);
          video.play().catch(() => {});
        });
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setLoading(false);
            setErrorMsg('Sinal temporariamente indisponível. Tente recarregar ou abrir no Portal Web Saimo.');
          }
        }
      });
    } else {
      video.src = streamUrl;
      video.volume = volume;
      video.muted = muted;
      const onLoaded = () => {
        setLoading(false);
        video.play().catch(() => {
          video.muted = true;
          setMuted(true);
          video.play().catch(() => {});
        });
      };
      const onErr = () => {
        setLoading(false);
        setErrorMsg('Não foi possível reproduzir este fluxo diretamente no navegador.');
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onErr);
      return () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onErr);
      };
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [streamUrl, portalEmbed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        else onClose();
      } else if (e.key === ' ' && !portalEmbed) {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowUp' && media.kind === 'channel') {
        e.preventDefault();
        stepChannel(-1);
      } else if (e.key === 'ArrowDown' && media.kind === 'channel') {
        e.preventDefault();
        stepChannel(1);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      }
      bumpOsd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, media, channels, portalEmbed, playing, muted]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  };

  const handleVolumeChange = (next: number) => {
    const v = videoRef.current;
    setVolume(next);
    if (v) {
      v.volume = next;
      if (next > 0 && v.muted) {
        v.muted = false;
        setMuted(false);
      }
    }
  };

  const handleSelectQuality = (idx: number) => {
    setActiveLevel(idx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = idx;
    }
    setQualityMenuOpen(false);
  };

  const stepChannel = (delta: number) => {
    if (media.kind !== 'channel' || channels.length === 0) return;
    const idx = channels.findIndex((c) => c.id === media.channel.id);
    const nextIdx = (idx + delta + channels.length) % channels.length;
    onSwitchChannel(channels[nextIdx]);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen may be blocked in embedded iframe
    }
  };

  const formatSec = (s: number) => {
    if (!Number.isFinite(s) || s <= 0) return '0:00';
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = Math.floor(s % 60);
    if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpOsd}
      onClick={bumpOsd}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black text-white select-none"
    >
      {/* Video Surface OR Portal Embed */}
      {portalEmbed && portalUrl ? (
        <div className="relative h-full w-full bg-slate-950 pt-16">
          <iframe
            src={portalUrl}
            title="Portal Web Saimo"
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; encrypted-media"
            allowFullScreen
          />
        </div>
      ) : (
        <video
          ref={videoRef}
          playsInline
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setLoading(true)}
          onPlaying={() => setLoading(false)}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            setDuration(e.currentTarget.duration || 0);
          }}
          className="h-full w-full object-contain bg-black"
        />
      )}

      {/* Loading Spinner */}
      {loading && !portalEmbed && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/40 backdrop-blur-xs">
          <div className="h-11 w-11 animate-spin rounded-full border-2 border-white/25 border-t-sky-400" />
          <span className="text-sm font-medium text-white/85">Sintonizando fluxo HLS…</span>
        </div>
      )}

      {/* Error Recovery */}
      {errorMsg && !portalEmbed && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6">
          <div className="liquid-glass-panel max-w-md rounded-2xl p-6 text-center">
            <h3 className="font-display text-lg font-semibold text-white">Falha ao reproduzir sinal</h3>
            <p className="mt-2 text-sm text-white/70">{errorMsg}</p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setLoading(true);
                  if (hlsRef.current) hlsRef.current.startLoad();
                }}
                className="flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
              >
                <RefreshCw className="h-4 w-4" />
                Tentar novamente
              </button>
              {portalUrl && (
                <button
                  type="button"
                  onClick={() => setPortalEmbed(true)}
                  className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/20"
                >
                  <ExternalLink className="h-4 w-4" />
                  Abrir Portal Saimo
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Glass OSD Bar */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-6 py-5 transition-opacity duration-200 ${
          osdVisible || portalEmbed ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/25"
            aria-label="Fechar player"
          >
            <X className="h-5 w-5" />
          </button>

          {media.kind === 'channel' ? (
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={media.channel.logo}
                alt={media.channel.name}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover ring-1 ring-white/20"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                    CH {media.channel.number}
                  </span>
                  <h2 className="truncate font-display text-lg font-semibold text-white">
                    {media.channel.name}
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs text-white/70">
                  <span>{media.channel.group}</span>
                  <span aria-hidden="true">·</span>
                  <span>{media.channel.quality}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-400">Ao Vivo</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-semibold text-white">
                {media.item.title}
                {media.episodeTitle ? ` — ${media.episodeTitle}` : ''}
              </h2>
              <div className="flex items-center gap-2 text-xs text-white/70">
                <span>{media.item.genre}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{media.item.year}</span>
                <span aria-hidden="true">·</span>
                <span>{media.item.quality}</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {portalUrl && (
            <button
              type="button"
              onClick={() => setPortalEmbed((p) => !p)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                portalEmbed
                  ? 'border-sky-400 bg-sky-500/25 text-white'
                  : 'border-white/20 bg-white/10 text-white/90 hover:bg-white/20'
              }`}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {portalEmbed ? 'Voltar ao Player Nativo' : 'Portal Web Saimo'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleFavorite(mediaId)}
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition ${
              isFav
                ? 'border-rose-400/60 bg-rose-500/25 text-rose-300'
                : 'border-white/20 bg-white/10 text-white/85 hover:bg-white/20'
            }`}
            aria-label="Favoritar"
          >
            <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
          {media.kind === 'channel' && (
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => !d)}
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                drawerOpen
                  ? 'border-white bg-white text-slate-950'
                  : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <ListVideo className="h-4 w-4" />
              Canais ({channels.length})
            </button>
          )}
        </div>
      </div>

      {/* Bottom Glass OSD with EPG Info & Transport Controls */}
      {!portalEmbed && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/92 via-black/65 to-transparent px-6 pb-6 pt-12 transition-opacity duration-200 ${
            osdVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          {/* Live EPG Info Strip */}
          {media.kind === 'channel' && epgState?.current && (
            <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
                  <span>Agora no Ar</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {formatHourMin(epgState.current.startTime)} – {formatHourMin(epgState.current.endTime)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-white/65 tabular-nums">
                    Restam {epgState.remainingMin} min
                  </span>
                </div>
                <h3 className="mt-0.5 font-display text-xl font-semibold text-white">
                  {epgState.current.title}
                </h3>
                <p className="mt-0.5 line-clamp-1 text-xs text-white/70">
                  {epgState.current.description}
                </p>
              </div>
              {epgState.next && (
                <div className="text-left md:text-right text-xs text-white/70 shrink-0">
                  <div className="text-white/50">A seguir</div>
                  <div className="font-medium text-white/90">
                    {formatHourMin(epgState.next.startTime)} · {epgState.next.title}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* EPG Progress OR VOD Seek Bar */}
          {media.kind === 'channel' ? (
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-sky-400 transition-all duration-500"
                style={{ width: `${epgState?.progressPercent ?? 45}%` }}
              />
            </div>
          ) : (
            <div className="mb-4 flex items-center gap-3">
              <span className="font-mono-tabular text-xs text-white/80">
                {formatSec(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  if (videoRef.current) videoRef.current.currentTime = t;
                  setCurrentTime(t);
                }}
                className="h-1.5 flex-1 cursor-pointer accent-sky-400"
              />
              <span className="font-mono-tabular text-xs text-white/70">
                {formatSec(duration)}
              </span>
            </div>
          )}

          {/* Transport Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-950 transition hover:bg-slate-200"
                aria-label={playing ? 'Pausar' : 'Reproduzir'}
              >
                {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ml-0.5" />}
              </button>

              {media.kind === 'channel' && (
                <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => stepChannel(-1)}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                    title="Canal anterior (Seta Cima)"
                  >
                    <ChevronUp className="h-4 w-4" />
                    CH-
                  </button>
                  <button
                    type="button"
                    onClick={() => stepChannel(1)}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                    title="Próximo canal (Seta Baixo)"
                  >
                    CH+
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2">
                <button type="button" onClick={toggleMute} aria-label="Áudio">
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-white/80" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-white" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-20 cursor-pointer accent-white"
                  aria-label="Volume"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 relative">
              {levels.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setQualityMenuOpen((q) => !q)}
                    className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/20"
                  >
                    <Settings2 className="h-4 w-4" />
                    {activeLevel === -1
                      ? 'Auto'
                      : levels.find((l) => l.index === activeLevel)?.label || 'Qualidade'}
                  </button>
                  {qualityMenuOpen && (
                    <div className="liquid-glass-panel absolute bottom-12 right-0 w-36 rounded-xl p-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => handleSelectQuality(-1)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left ${
                          activeLevel === -1 ? 'bg-white text-slate-950 font-semibold' : 'text-white/85 hover:bg-white/10'
                        }`}
                      >
                        <span>Automático</span>
                      </button>
                      {levels.map((lv) => (
                        <button
                          key={lv.index}
                          type="button"
                          onClick={() => handleSelectQuality(lv.index)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left tabular-nums ${
                            activeLevel === lv.index
                              ? 'bg-white text-slate-950 font-semibold'
                              : 'text-white/85 hover:bg-white/10'
                          }`}
                        >
                          <span>{lv.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20"
                aria-label="Tela cheia"
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Channel Zapping Drawer */}
      {drawerOpen && media.kind === 'channel' && (
        <aside className="liquid-glass-panel absolute bottom-4 right-4 top-20 z-30 flex w-80 md:w-96 flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h3 className="font-display text-sm font-semibold text-white">
              Zapping Rápido · Saimo TV
            </h3>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 tv-scroll">
            {channels.map((ch) => {
              const active = ch.id === media.channel.id;
              const chEpg = getActiveEpg(ch);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    onSwitchChannel(ch);
                    setPortalEmbed(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition ${
                    active
                      ? 'bg-white text-slate-950'
                      : 'bg-white/5 text-white hover:bg-white/12'
                  }`}
                >
                  <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                    <img
                      src={ch.thumbnail}
                      alt={ch.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono-tabular text-[11px] font-semibold ${
                          active ? 'text-sky-700' : 'text-sky-400'
                        }`}
                      >
                        {ch.number}
                      </span>
                      <span className="truncate text-sm font-semibold">{ch.name}</span>
                    </div>
                    <p
                      className={`truncate text-xs ${
                        active ? 'text-slate-700' : 'text-white/65'
                      }`}
                    >
                      {chEpg.current?.title || ch.group}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}
    </div>
  );
};
