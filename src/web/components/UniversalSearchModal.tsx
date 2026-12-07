import React, { useMemo, useState } from 'react';
import { Clapperboard, Play, Search, Tv, X } from 'lucide-react';
import type { IptvChannel, LauncherAppItem, VodItem } from '../types';
import { getActiveEpg } from '../utils/epg';
import type { PlayerMedia } from './VideoPlayerModal';

interface UniversalSearchModalProps {
  apps: LauncherAppItem[];
  channels: IptvChannel[];
  movies: VodItem[];
  onLaunchApp: (app: LauncherAppItem) => void;
  onPlay: (media: PlayerMedia) => void;
  onClose: () => void;
}

export const UniversalSearchModal: React.FC<UniversalSearchModalProps> = ({
  apps,
  channels,
  movies,
  onLaunchApp,
  onPlay,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const matchedChannels = useMemo(() => {
    if (!q) return channels.slice(0, 4);
    return channels.filter((c) => {
      const epgTitle = getActiveEpg(c).current?.title.toLowerCase() || '';
      return (
        c.name.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        epgTitle.includes(q)
      );
    });
  }, [channels, q]);

  const matchedMovies = useMemo(() => {
    if (!q) return movies.slice(0, 4);
    return movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        m.synopsis.toLowerCase().includes(q),
    );
  }, [movies, q]);

  const matchedApps = useMemo(() => {
    if (!q) return apps.slice(0, 6);
    return apps.filter((a) => a.name.toLowerCase().includes(q));
  }, [apps, q]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-black/65 px-4 pt-[10vh] backdrop-blur-xl"
      onClick={onClose}
    >
      <div
        className="liquid-glass-panel w-full max-w-3xl overflow-hidden rounded-3xl text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <Search className="h-5 w-5 text-white/60 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar canais Saimo TV, programas no EPG, filmes, séries ou apps…"
            className="flex-1 bg-transparent text-base text-white placeholder:text-white/45 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto p-5 space-y-6 tv-scroll">
          {/* Live Channels */}
          {matchedChannels.length > 0 && (
            <div>
              <div className="mb-2.5 flex items-center gap-2 text-xs font-medium text-white/55">
                <Tv className="h-3.5 w-3.5 text-sky-400" />
                Canais ao Vivo &amp; EPG
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {matchedChannels.slice(0, 6).map((ch) => {
                  const epg = getActiveEpg(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onPlay({ kind: 'channel', channel: ch });
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-left transition hover:border-white/30 hover:bg-white/10"
                    >
                      <img
                        src={ch.thumbnail}
                        alt={ch.name}
                        referrerPolicy="no-referrer"
                        className="h-12 w-20 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{ch.name}</div>
                        <div className="truncate text-xs text-white/60">
                          {epg.current?.title || ch.group}
                        </div>
                      </div>
                      <Play className="h-4 w-4 shrink-0 text-white/60" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Movies & Series */}
          {matchedMovies.length > 0 && (
            <div>
              <div className="mb-2.5 flex items-center gap-2 text-xs font-medium text-white/55">
                <Clapperboard className="h-3.5 w-3.5 text-amber-400" />
                Saimo Filmes &amp; Séries
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {matchedMovies.slice(0, 6).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onPlay({ kind: 'vod', item: m, streamUrl: m.streamUrl });
                    }}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-left transition hover:border-white/30 hover:bg-white/10"
                  >
                    <img
                      src={m.poster}
                      alt={m.title}
                      referrerPolicy="no-referrer"
                      className="h-12 w-20 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{m.title}</div>
                      <div className="truncate text-xs text-white/60">
                        {m.genre} · {m.year} · ★ {m.score}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Apps */}
          {matchedApps.length > 0 && (
            <div>
              <div className="mb-2.5 text-xs font-medium text-white/55">Aplicativos</div>
              <div className="flex flex-wrap gap-2">
                {matchedApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onLaunchApp(app);
                    }}
                    className="rounded-xl border border-white/12 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    {app.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchedChannels.length === 0 && matchedMovies.length === 0 && matchedApps.length === 0 && (
            <div className="py-10 text-center text-sm text-white/55">
              Nenhum resultado encontrado para “{query}”.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
