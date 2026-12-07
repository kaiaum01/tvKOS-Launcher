import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Clapperboard,
  ExternalLink,
  Film,
  Globe,
  Heart,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import type { IptvChannel, IptvConfig, VodItem } from '../types';
import { formatHourMin, getActiveEpg } from '../utils/epg';
import type { PlayerMedia } from './VideoPlayerModal';

export type IptvTab = 'live' | 'epg' | 'vod' | 'sources';

interface IptvHubProps {
  initialTab: IptvTab;
  config: IptvConfig;
  channels: IptvChannel[];
  movies: VodItem[];
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  onPlay: (media: PlayerMedia) => void;
  onRefreshCatalog: () => Promise<void>;
  onClose: () => void;
}

export const IptvHub: React.FC<IptvHubProps> = ({
  initialTab,
  config,
  channels,
  movies,
  favorites,
  onToggleFavorite,
  onPlay,
  onRefreshCatalog,
  onClose,
}) => {
  const [tab, setTab] = useState<IptvTab>(initialTab);
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('Todos');
  const [selectedGenre, setSelectedGenre] = useState('Todos');
  const [selectedVod, setSelectedVod] = useState<VodItem | null>(null);
  const [selectedEpgCell, setSelectedEpgCell] = useState<{
    channel: IptvChannel;
    title: string;
    description: string;
    time: string;
  } | null>(null);

  // Portal web frame mode inside Sources tab
  const [activePortalFrame, setActivePortalFrame] = useState<'canais' | 'filmes' | null>(null);

  // Source config form state
  const [channelsPortalUrl, setChannelsPortalUrl] = useState(config.channelsPortalUrl);
  const [moviesPortalUrl, setMoviesPortalUrl] = useState(config.moviesPortalUrl);
  const [m3uUrl, setM3uUrl] = useState(config.m3uUrl);
  const [epgUrl, setEpgUrl] = useState(config.epgUrl);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(config.lastSyncSummary || null);

  // Import M3U or Manual Add forms
  const [m3uPaste, setM3uPaste] = useState('');
  const [newChName, setNewChName] = useState('');
  const [newChGroup, setNewChGroup] = useState('Esportes');
  const [newChStream, setNewChStream] = useState('');
  const [newChThumb, setNewChThumb] = useState('');

  const [newVodTitle, setNewVodTitle] = useState('');
  const [newVodGenre, setNewVodGenre] = useState('Ação');
  const [newVodStream, setNewVodStream] = useState('');
  const [newVodType, setNewVodType] = useState<'movie' | 'series'>('movie');

  const channelGroups = useMemo(() => {
    const groups = new Set<string>(['Todos', 'Favoritos']);
    channels.forEach((c) => groups.add(c.group));
    return Array.from(groups);
  }, [channels]);

  const vodGenres = useMemo(() => {
    const genres = new Set<string>(['Todos', 'Filmes', 'Séries', 'Favoritos']);
    movies.forEach((m) => genres.add(m.genre));
    return Array.from(genres);
  }, [movies]);

  const filteredChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return channels.filter((ch) => {
      if (selectedGroup === 'Favoritos' && !favorites.includes(ch.id)) return false;
      if (selectedGroup !== 'Todos' && selectedGroup !== 'Favoritos' && ch.group !== selectedGroup) {
        return false;
      }
      if (!q) return true;
      const liveTitle = getActiveEpg(ch).current?.title.toLowerCase() || '';
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.group.toLowerCase().includes(q) ||
        String(ch.number).includes(q) ||
        liveTitle.includes(q)
      );
    });
  }, [channels, selectedGroup, search, favorites]);

  const filteredMovies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies.filter((m) => {
      if (selectedGenre === 'Favoritos' && !favorites.includes(m.id)) return false;
      if (selectedGenre === 'Filmes' && m.type !== 'movie') return false;
      if (selectedGenre === 'Séries' && m.type !== 'series') return false;
      if (
        !['Todos', 'Filmes', 'Séries', 'Favoritos'].includes(selectedGenre) &&
        m.genre !== selectedGenre
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        m.synopsis.toLowerCase().includes(q)
      );
    });
  }, [movies, selectedGenre, search, favorites]);

  const featuredVod = movies[0] || null;

  // Timeline bounds for EPG Grid (from 1h ago to +4h ahead)
  const epgWindow = useMemo(() => {
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() - 1);
    const totalHours = 5;
    const hours = Array.from({ length: totalHours }, (_, i) => {
      const h = new Date(start.getTime() + i * 3_600_000);
      return `${String(h.getHours()).padStart(2, '0')}:00`;
    });
    const startMs = start.getTime();
    const spanMs = totalHours * 3_600_000;
    const nowPct = Math.max(0, Math.min(100, ((Date.now() - startMs) / spanMs) * 100));
    return { startMs, spanMs, hours, nowPct };
  }, [tab]);

  const handleSaveAndSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      await fetch('/api/iptv/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelsPortalUrl, moviesPortalUrl, m3uUrl, epgUrl }),
      });
      const r = await fetch('/api/iptv/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelsPortalUrl, moviesPortalUrl, m3uUrl, epgUrl }),
      });
      const data = await r.json();
      setSyncNotice(data.summary || 'Fontes Saimo sincronizadas.');
      await onRefreshCatalog();
    } catch {
      setSyncNotice('Erro ao sincronizar fontes. Verifique as URLs informadas.');
    } finally {
      setSyncing(false);
    }
  };

  const handleImportM3u = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!m3uPaste.trim()) return;
    setSyncing(true);
    try {
      const r = await fetch('/api/iptv/import-m3u', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ m3u: m3uPaste }),
      });
      const data = await r.json();
      if (!r.ok) {
        setSyncNotice(data.error || 'Erro ao importar M3U.');
      } else {
        setM3uPaste('');
        setSyncNotice(`${data.imported} canais importados com sucesso para o Saimo TV.`);
        await onRefreshCatalog();
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChName.trim() || !newChStream.trim()) return;
    const r = await fetch('/api/iptv/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newChName,
        group: newChGroup,
        streamUrl: newChStream,
        thumbnail: newChThumb || undefined,
      }),
    });
    if (r.ok) {
      setNewChName('');
      setNewChStream('');
      setNewChThumb('');
      setSyncNotice('Canal adicionado ao Saimo TV.');
      await onRefreshCatalog();
    }
  };

  const handleAddMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVodTitle.trim() || !newVodStream.trim()) return;
    const r = await fetch('/api/iptv/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newVodTitle,
        type: newVodType,
        genre: newVodGenre,
        streamUrl: newVodStream,
      }),
    });
    if (r.ok) {
      setNewVodTitle('');
      setNewVodStream('');
      setSyncNotice('Título adicionado ao catálogo Saimo Filmes.');
      await onRefreshCatalog();
    }
  };

  const handleDeleteCustomChannel = async (id: string) => {
    await fetch(`/api/iptv/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await onRefreshCatalog();
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070a11]/95 backdrop-blur-2xl text-white">
      {/* Top 3-Zone Navigation Bar */}
      <header className="flex items-center justify-between gap-8 border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow">
            <Tv className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            Saimo IPTV
          </span>
        </div>

        <nav className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
          {[
            { id: 'live' as const, label: 'TV ao Vivo', icon: Tv },
            { id: 'epg' as const, label: 'Guia EPG', icon: CalendarClock },
            { id: 'vod' as const, label: 'Filmes & Séries', icon: Clapperboard },
            { id: 'sources' as const, label: 'Fontes Saimo', icon: Globe },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setActivePortalFrame(null);
                }}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {(tab === 'live' || tab === 'vod') && (
            <div className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/45" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'live' ? 'Buscar canal ou programa…' : 'Buscar filme ou série…'}
                className="w-56 rounded-xl border border-white/15 bg-white/8 py-2 pl-9 pr-3 text-xs text-white placeholder:text-white/45 focus:border-sky-400 focus:outline-none"
              />
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/8 text-white/85 transition hover:bg-white/20"
            aria-label="Voltar ao Launcher"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <div className="flex-1 overflow-hidden">
        {/* TAB 1: LIVE TV WITH THUMBNAILS & LIVE EPG */}
        {tab === 'live' && (
          <div className="flex h-full">
            {/* Categories Sidebar */}
            <aside className="hidden w-56 shrink-0 flex-col border-r border-white/10 p-4 md:flex overflow-y-auto tv-scroll">
              <div className="mb-3 px-2 text-xs font-medium text-white/50">Categorias</div>
              <div className="space-y-1">
                {channelGroups.map((grp) => {
                  const active = selectedGroup === grp;
                  const count =
                    grp === 'Todos'
                      ? channels.length
                      : grp === 'Favoritos'
                        ? channels.filter((c) => favorites.includes(c.id)).length
                        : channels.filter((c) => c.group === grp).length;
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setSelectedGroup(grp)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? 'bg-white text-slate-950 font-semibold'
                          : 'text-white/75 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{grp}</span>
                      <span
                        className={`font-mono-tabular text-xs ${
                          active ? 'text-slate-600' : 'text-white/45'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-auto pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setTab('sources');
                    setActivePortalFrame('canais');
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-semibold text-white/85 transition hover:bg-white/15"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Portal canais-saimo
                </button>
              </div>
            </aside>

            {/* Channel Thumbnails Grid */}
            <main className="flex-1 overflow-y-auto p-6 tv-scroll">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                    {selectedGroup === 'Todos' ? 'TV ao Vivo · Saimo Canais' : selectedGroup}
                  </h1>
                  <p className="mt-0.5 text-xs text-white/60">
                    {filteredChannels.length} canais disponíveis · Miniaturas ao vivo e grade EPG sincronizada
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('epg')}
                  className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <CalendarClock className="h-4 w-4 text-sky-400" />
                  Abrir Guia EPG Completo
                </button>
              </div>

              {filteredChannels.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 py-16 text-center">
                  <Tv className="h-10 w-10 text-white/30" />
                  <p className="mt-3 text-sm font-medium text-white/80">
                    Nenhum canal encontrado neste filtro.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroup('Todos');
                      setSearch('');
                    }}
                    className="mt-4 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950"
                  >
                    Mostrar todos os canais
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredChannels.map((ch) => {
                    const epg = getActiveEpg(ch);
                    const isFav = favorites.includes(ch.id);
                    return (
                      <article
                        key={ch.id}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-white/[0.04] transition hover:border-white/35 hover:bg-white/[0.08]"
                      >
                        {/* 16:9 Live Thumbnail Preview */}
                        <button
                          type="button"
                          onClick={() => onPlay({ kind: 'channel', channel: ch })}
                          className="relative aspect-video w-full overflow-hidden bg-slate-900 text-left"
                        >
                          <img
                            src={ch.thumbnail}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

                          {/* Channel Logo & Number Overlay */}
                          <div className="absolute left-3 top-3 flex items-center gap-2">
                            <img
                              src={ch.logo}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-7 w-7 rounded-lg bg-black/50 object-cover ring-1 ring-white/25"
                            />
                            <span className="font-mono-tabular text-xs font-semibold text-white drop-shadow">
                              {ch.number}
                            </span>
                          </div>

                          {/* Center Play Affordance on Hover */}
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
                            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-950 shadow-xl">
                              <Play className="h-5 w-5 ml-0.5 fill-current" />
                            </div>
                          </div>

                          {/* Bottom EPG Progress Bar inside Thumbnail */}
                          <div className="absolute inset-x-3 bottom-3">
                            <div className="flex items-center justify-between text-[11px] font-medium text-white/90">
                              <span className="truncate pr-2">
                                {epg.current?.title || 'Transmissão ao Vivo'}
                              </span>
                              <span className="font-mono-tabular shrink-0 text-white/70">
                                {ch.quality}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/25">
                              <div
                                className="h-full rounded-full bg-sky-400"
                                style={{ width: `${epg.progressPercent}%` }}
                              />
                            </div>
                          </div>
                        </button>

                        {/* Clean Unboxed Metadata Footer */}
                        <div className="flex items-start justify-between gap-2 p-3.5">
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-sm font-semibold text-white">
                              {ch.name}
                            </h3>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-white/55">
                              <span>{ch.group}</span>
                              {epg.current && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono-tabular">
                                    {formatHourMin(epg.current.startTime)}–{formatHourMin(epg.current.endTime)}
                                  </span>
                                </>
                              )}
                            </div>
                            {epg.next && (
                              <p className="mt-1 truncate text-[11px] text-white/45">
                                A seguir: {epg.next.title}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(ch.id)}
                              className={`rounded-lg p-1.5 transition ${
                                isFav ? 'text-rose-400' : 'text-white/40 hover:text-white'
                              }`}
                              aria-label="Favoritar canal"
                            >
                              <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                            </button>
                            {ch.source !== 'saimo-canais' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCustomChannel(ch.id)}
                                className="rounded-lg p-1.5 text-white/40 hover:text-rose-400"
                                aria-label="Remover canal"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </main>
          </div>
        )}

        {/* TAB 2: INTERACTIVE EPG PROGRAMMING GUIDE */}
        {tab === 'epg' && (
          <div className="flex h-full flex-col">
            {/* Selected Program Detail Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-white/[0.03] px-6 py-4">
              {selectedEpgCell ? (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-sky-400 font-medium">
                    <span>{selectedEpgCell.channel.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{selectedEpgCell.time}</span>
                  </div>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                    {selectedEpgCell.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-white/65 line-clamp-1">
                    {selectedEpgCell.description}
                  </p>
                </div>
              ) : (
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Guia Eletrônico de Programação (EPG)
                  </h2>
                  <p className="text-xs text-white/60">
                    Clique em qualquer programa da grade para ver detalhes ou sintonizar o canal ao vivo.
                  </p>
                </div>
              )}

              {selectedEpgCell && (
                <button
                  type="button"
                  onClick={() => onPlay({ kind: 'channel', channel: selectedEpgCell.channel })}
                  className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Assistir {selectedEpgCell.channel.name}
                </button>
              )}
            </div>

            {/* Scrollable Timeline Matrix */}
            <div className="flex-1 overflow-auto tv-scroll">
              <div className="min-w-[960px]">
                {/* Sticky Hour Header */}
                <div className="sticky top-0 z-20 flex border-b border-white/10 bg-[#0b101b]/95 backdrop-blur-md">
                  <div className="w-60 shrink-0 border-r border-white/10 px-5 py-3 text-xs font-semibold text-white/60">
                    Canal
                  </div>
                  <div className="relative grid flex-1 grid-cols-5">
                    {epgWindow.hours.map((hr) => (
                      <div
                        key={hr}
                        className="border-r border-white/10 px-3 py-3 font-mono-tabular text-xs font-medium text-white/75"
                      >
                        {hr}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Channel Rows */}
                <div className="relative divide-y divide-white/8">
                  {/* Live Red Current Time Marker */}
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-rose-500/90"
                    style={{ left: `calc(15rem + (100% - 15rem) * ${epgWindow.nowPct / 100})` }}
                  />

                  {channels.map((ch) => {
                    const active = getActiveEpg(ch);
                    return (
                      <div key={ch.id} className="flex items-stretch hover:bg-white/[0.02]">
                        {/* Channel Sticky Left Cell */}
                        <button
                          type="button"
                          onClick={() => onPlay({ kind: 'channel', channel: ch })}
                          className="flex w-60 shrink-0 items-center gap-3 border-r border-white/10 px-4 py-3 text-left transition hover:bg-white/10"
                        >
                          <img
                            src={ch.logo}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="h-9 w-9 shrink-0 rounded-lg bg-white/10 object-cover"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-tabular text-[11px] font-semibold text-sky-400">
                                {ch.number}
                              </span>
                              <span className="truncate text-sm font-semibold text-white">
                                {ch.name}
                              </span>
                            </div>
                            <span className="text-[11px] text-white/50">{ch.group}</span>
                          </div>
                        </button>

                        {/* Program Blocks Track */}
                        <div className="relative h-[74px] flex-1 overflow-hidden">
                          {ch.epg.map((prog) => {
                            const s = new Date(prog.startTime).getTime();
                            const e = new Date(prog.endTime).getTime();
                            const leftPct = Math.max(
                              0,
                              ((s - epgWindow.startMs) / epgWindow.spanMs) * 100,
                            );
                            const rightPct = Math.min(
                              100,
                              ((e - epgWindow.startMs) / epgWindow.spanMs) * 100,
                            );
                            const widthPct = rightPct - leftPct;
                            if (widthPct <= 0.5) return null;
                            const isNow = active.current?.id === prog.id;

                            return (
                              <button
                                key={prog.id}
                                type="button"
                                onClick={() =>
                                  setSelectedEpgCell({
                                    channel: ch,
                                    title: prog.title,
                                    description: prog.description,
                                    time: `${formatHourMin(prog.startTime)} – ${formatHourMin(prog.endTime)}`,
                                  })
                                }
                                onDoubleClick={() => onPlay({ kind: 'channel', channel: ch })}
                                style={{
                                  left: `${leftPct}%`,
                                  width: `calc(${widthPct}% - 4px)`,
                                }}
                                className={`absolute bottom-1.5 top-1.5 overflow-hidden rounded-xl border px-3 py-1.5 text-left transition ${
                                  isNow
                                    ? 'border-sky-400/60 bg-sky-500/20 text-white hover:bg-sky-500/30'
                                    : 'border-white/10 bg-white/[0.04] text-white/80 hover:border-white/30 hover:bg-white/10'
                                }`}
                              >
                                <div className="truncate text-xs font-semibold">{prog.title}</div>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono-tabular text-[11px] text-white/55">
                                  <span>
                                    {formatHourMin(prog.startTime)}–{formatHourMin(prog.endTime)}
                                  </span>
                                  <span>·</span>
                                  <span>{prog.category}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SAIMO FILMES & SÉRIES (VOD) */}
        {tab === 'vod' && (
          <div className="h-full overflow-y-auto tv-scroll">
            {/* Cinematic Hero Spotlight */}
            {featuredVod && !search && selectedGenre === 'Todos' && (
              <section className="relative h-[340px] md:h-[400px] w-full overflow-hidden border-b border-white/10">
                <img
                  src={featuredVod.backdrop}
                  alt={featuredVod.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#070a11] via-[#070a11]/75 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070a11] via-transparent to-black/30" />

                <div className="absolute inset-y-0 left-0 flex max-w-2xl flex-col justify-end p-8 md:p-10">
                  <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                    <span>Destaque Saimo Filmes</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredVod.genre}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{featuredVod.year}</span>
                    <span aria-hidden="true">·</span>
                    <span>{featuredVod.quality}</span>
                  </div>
                  <h1 className="mt-2 font-display text-3xl md:text-4xl font-bold tracking-tight text-white">
                    {featuredVod.title}
                  </h1>
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-white/75">
                    {featuredVod.synopsis}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onPlay({
                          kind: 'vod',
                          item: featuredVod,
                          streamUrl: featuredVod.streamUrl,
                        })
                      }
                      className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Assistir agora
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('sources');
                        setActivePortalFrame('filmes');
                      }}
                      className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur-md transition hover:bg-white/20"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Portal filmes-saimo
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Genre Filter Bar + VOD Grid */}
            <div className="p-6 md:p-8">
              <div className="mb-6 flex flex-wrap items-center gap-2">
                {vodGenres.map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      selectedGenre === genre
                        ? 'bg-white text-slate-950'
                        : 'border border-white/12 bg-white/5 text-white/75 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    {genre}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredMovies.map((item) => {
                  const isFav = favorites.includes(item.id);
                  return (
                    <article
                      key={item.id}
                      className="group overflow-hidden rounded-2xl border border-white/12 bg-white/[0.04] transition hover:border-white/35 hover:bg-white/[0.08]"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedVod(item)}
                        className="relative aspect-video w-full overflow-hidden bg-slate-900 text-left"
                      >
                        <img
                          src={item.poster}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white/85">
                          <span className="font-mono-tabular font-semibold text-amber-300">
                            ★ {item.score}
                          </span>
                          <span className="text-[11px] font-medium">{item.quality}</span>
                        </div>
                      </button>

                      <div className="flex items-start justify-between gap-2 p-4">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-semibold text-white">
                            {item.title}
                          </h3>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-white/55">
                            <span>{item.type === 'series' ? 'Série' : 'Filme'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.genre}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{item.year}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(item.id)}
                          className={`rounded-lg p-1.5 ${
                            isFav ? 'text-rose-400' : 'text-white/40 hover:text-white'
                          }`}
                          aria-label="Favoritar"
                        >
                          <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            {/* VOD Detail Modal */}
            {selectedVod && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
                onClick={() => setSelectedVod(null)}
              >
                <div
                  className="liquid-glass-panel max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl tv-scroll"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="relative aspect-video w-full overflow-hidden">
                    <img
                      src={selectedVod.backdrop}
                      alt={selectedVod.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0f121a] via-black/30 to-transparent" />
                    <button
                      type="button"
                      onClick={() => setSelectedVod(null)}
                      className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="p-6">
                    <div className="flex items-center gap-2 text-xs text-white/60">
                      <span>{selectedVod.genre}</span>
                      <span>·</span>
                      <span className="tabular-nums">{selectedVod.year}</span>
                      <span>·</span>
                      <span>{selectedVod.duration}</span>
                      <span>·</span>
                      <span>{selectedVod.rating}</span>
                      <span>·</span>
                      <span className="font-mono-tabular text-amber-300">★ {selectedVod.score}</span>
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold text-white">
                      {selectedVod.title}
                    </h2>
                    <p className="mt-3 text-sm leading-relaxed text-white/75">
                      {selectedVod.synopsis}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const target = selectedVod;
                          setSelectedVod(null);
                          onPlay({
                            kind: 'vod',
                            item: target,
                            episodeTitle: target.episodes?.[0]
                              ? `E01 · ${target.episodes[0].title}`
                              : undefined,
                            streamUrl: target.episodes?.[0]?.streamUrl || target.streamUrl,
                          });
                        }}
                        className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-slate-200"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Reproduzir no Player Nativo
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(selectedVod.id)}
                        className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/15"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            favorites.includes(selectedVod.id) ? 'fill-current text-rose-400' : ''
                          }`}
                        />
                        {favorites.includes(selectedVod.id) ? 'Nos Favoritos' : 'Favoritar'}
                      </button>
                    </div>

                    {selectedVod.episodes && selectedVod.episodes.length > 0 && (
                      <div className="mt-6 border-t border-white/10 pt-5">
                        <h3 className="mb-3 text-sm font-semibold text-white">Episódios</h3>
                        <div className="space-y-2">
                          {selectedVod.episodes.map((ep) => (
                            <button
                              key={ep.number}
                              type="button"
                              onClick={() => {
                                const target = selectedVod;
                                setSelectedVod(null);
                                onPlay({
                                  kind: 'vod',
                                  item: target,
                                  episodeTitle: `E${String(ep.number).padStart(2, '0')} · ${ep.title}`,
                                  streamUrl: ep.streamUrl,
                                });
                              }}
                              className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-left transition hover:bg-white/12"
                            >
                              <div className="flex items-center gap-3">
                                <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                                  E{String(ep.number).padStart(2, '0')}
                                </span>
                                <span className="text-sm font-medium text-white">{ep.title}</span>
                              </div>
                              <span className="font-mono-tabular text-xs text-white/55">
                                {ep.duration}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: SAIMO SOURCES, M3U IMPORT & EMBEDDED WEB PORTAL */}
        {tab === 'sources' && (
          <div className="h-full overflow-y-auto p-6 md:p-8 tv-scroll">
            {activePortalFrame ? (
              <div className="flex h-full min-h-[72vh] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <div className="flex items-center gap-2 text-xs text-white/80">
                    <Globe className="h-4 w-4 text-sky-400" />
                    <span className="font-mono-tabular">
                      {activePortalFrame === 'canais' ? channelsPortalUrl : moviesPortalUrl}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setActivePortalFrame(activePortalFrame === 'canais' ? 'filmes' : 'canais')
                      }
                      className="rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      Trocar para {activePortalFrame === 'canais' ? 'Filmes' : 'Canais'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePortalFrame(null)}
                      className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-950"
                    >
                      Voltar às Configurações
                    </button>
                  </div>
                </div>
                <iframe
                  src={activePortalFrame === 'canais' ? channelsPortalUrl : moviesPortalUrl}
                  title="Portal Web Saimo"
                  className="flex-1 w-full border-0"
                  allow="autoplay; fullscreen; encrypted-media"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="mx-auto max-w-5xl space-y-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-white">
                      Fontes Saimo IPTV &amp; Integração Nativa
                    </h1>
                    <p className="mt-1 text-sm text-white/65">
                      Configure os endpoints do Saimo Canais, Saimo Filmes, listas M3U/M3U8 e guia XMLTV EPG.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActivePortalFrame('canais')}
                      className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      <Tv className="h-4 w-4 text-sky-400" />
                      Abrir canais-saimo
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePortalFrame('filmes')}
                      className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      <Film className="h-4 w-4 text-amber-400" />
                      Abrir filmes-saimo
                    </button>
                  </div>
                </div>

                {syncNotice && (
                  <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
                    {syncNotice}
                  </div>
                )}

                {/* Primary Endpoints Card */}
                <section className="rounded-2xl border border-white/12 bg-white/[0.04] p-6">
                  <h2 className="font-display text-base font-semibold text-white">
                    Provedores Saimo &amp; Listas Remotas
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-medium text-white/65">
                        URL Saimo Canais (TV ao Vivo)
                      </span>
                      <input
                        type="url"
                        value={channelsPortalUrl}
                        onChange={(e) => setChannelsPortalUrl(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-white/65">
                        URL Saimo Filmes (VOD &amp; Séries)
                      </span>
                      <input
                        type="url"
                        value={moviesPortalUrl}
                        onChange={(e) => setMoviesPortalUrl(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-white/65">
                        Link direto M3U / M3U8 (opcional)
                      </span>
                      <input
                        type="url"
                        value={m3uUrl}
                        onChange={(e) => setM3uUrl(e.target.value)}
                        placeholder="https://canais-saimo.pages.dev/lista.m3u"
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-xs text-white placeholder:text-white/30 focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-white/65">
                        URL Guia EPG XMLTV (opcional)
                      </span>
                      <input
                        type="url"
                        value={epgUrl}
                        onChange={(e) => setEpgUrl(e.target.value)}
                        placeholder="https://canais-saimo.pages.dev/epg.xml"
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-xs text-white placeholder:text-white/30 focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-white/50">
                      {config.lastSyncedAt
                        ? `Última sincronização: ${new Date(config.lastSyncedAt).toLocaleString('pt-BR')}`
                        : 'Pronto para sincronização sob demanda'}
                    </span>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleSaveAndSync}
                      className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-slate-200 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                      {syncing ? 'Sincronizando…' : 'Salvar & Sincronizar'}
                    </button>
                  </div>
                </section>

                {/* M3U Importer + Manual Channel / Movie Creators */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* Paste M3U */}
                  <form
                    onSubmit={handleImportM3u}
                    className="flex flex-col rounded-2xl border border-white/12 bg-white/[0.04] p-6"
                  >
                    <h3 className="font-display text-base font-semibold text-white">
                      Importar Lista M3U / M3U8
                    </h3>
                    <p className="mt-1 text-xs text-white/55">
                      Cole linhas #EXTM3U / #EXTINF com tvg-logo e group-title para adicionar canais ao launcher.
                    </p>
                    <textarea
                      value={m3uPaste}
                      onChange={(e) => setM3uPaste(e.target.value)}
                      rows={6}
                      placeholder={`#EXTM3U\n#EXTINF:-1 tvg-logo="https://..." group-title="Esportes",Meu Canal HD\nhttps://exemplo.com/stream.m3u8`}
                      className="mt-3 flex-1 rounded-xl border border-white/15 bg-black/35 p-3 font-mono-tabular text-xs text-white placeholder:text-white/30 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={syncing || !m3uPaste.trim()}
                      className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-45"
                    >
                      <Upload className="h-4 w-4" />
                      Importar Canais M3U
                    </button>
                  </form>

                  {/* Manual Channel + Manual Movie */}
                  <div className="space-y-6">
                    <form
                      onSubmit={handleAddChannel}
                      className="rounded-2xl border border-white/12 bg-white/[0.04] p-5"
                    >
                      <h3 className="font-display text-sm font-semibold text-white">
                        Adicionar Canal ao Vivo
                      </h3>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          value={newChName}
                          onChange={(e) => setNewChName(e.target.value)}
                          placeholder="Nome do canal"
                          className="rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={newChGroup}
                          onChange={(e) => setNewChGroup(e.target.value)}
                          placeholder="Categoria"
                          className="rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                        <input
                          type="url"
                          value={newChStream}
                          onChange={(e) => setNewChStream(e.target.value)}
                          placeholder="URL .m3u8 ou .mp4"
                          className="sm:col-span-2 rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="mt-3 flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar Canal
                      </button>
                    </form>

                    <form
                      onSubmit={handleAddMovie}
                      className="rounded-2xl border border-white/12 bg-white/[0.04] p-5"
                    >
                      <h3 className="font-display text-sm font-semibold text-white">
                        Adicionar Filme ou Série (VOD)
                      </h3>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <input
                          type="text"
                          value={newVodTitle}
                          onChange={(e) => setNewVodTitle(e.target.value)}
                          placeholder="Título"
                          className="sm:col-span-2 rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                        <select
                          value={newVodType}
                          onChange={(e) => setNewVodType(e.target.value as 'movie' | 'series')}
                          className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
                        >
                          <option value="movie">Filme</option>
                          <option value="series">Série</option>
                        </select>
                        <input
                          type="text"
                          value={newVodGenre}
                          onChange={(e) => setNewVodGenre(e.target.value)}
                          placeholder="Gênero"
                          className="rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                        <input
                          type="url"
                          value={newVodStream}
                          onChange={(e) => setNewVodStream(e.target.value)}
                          placeholder="URL .m3u8 ou .mp4"
                          className="sm:col-span-2 rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-xs text-white placeholder:text-white/35 focus:border-sky-400 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="mt-3 flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar ao Catálogo
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
