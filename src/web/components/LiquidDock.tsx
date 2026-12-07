import React, { useState } from 'react';
import { Clapperboard, Rocket, Tv } from 'lucide-react';
import type { LauncherAppItem } from '../types';

interface LiquidDockProps {
  apps: LauncherAppItem[];
  focusedIndex: number;
  dockScale: number; // 50..150
  dockRows: number;  // 1..3
  showNames: boolean;
  hasUpdateBadge: boolean;
  onFocusIndex: (idx: number) => void;
  onLaunchApp: (app: LauncherAppItem) => void;
}

export const LiquidDock: React.FC<LiquidDockProps> = ({
  apps,
  focusedIndex,
  dockScale,
  dockRows,
  showNames,
  hasUpdateBadge,
  onFocusIndex,
  onLaunchApp,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeIdx = hoveredIdx !== null ? hoveredIdx : focusedIndex;

  // Base tile size 64px scaled cleanly from 50% to 150%
  const scaleFactor = Math.max(0.5, Math.min(1.5, dockScale / 100));
  const tilePx = Math.round(62 * scaleFactor);
  const radiusPx = Math.round(16 * scaleFactor);

  const itemsPerRow = Math.ceil(apps.length / Math.max(1, Math.min(3, dockRows)));
  const rows: LauncherAppItem[][] = [];
  for (let i = 0; i < apps.length; i += itemsPerRow) {
    rows.push(apps.slice(i, i + itemsPerRow));
  }

  const renderAppArtwork = (app: LauncherAppItem) => {
    if (app.id === 'saimo-tv') {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-800 text-white">
          <Tv className="h-[46%] w-[46%] stroke-[2.2]" />
          <span className="mt-0.5 text-[9px] font-bold tracking-wider uppercase opacity-95">
            TV
          </span>
        </div>
      );
    }
    if (app.id === 'saimo-filmes') {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-amber-500 via-orange-600 to-rose-700 text-white">
          <Clapperboard className="h-[46%] w-[46%] stroke-[2.2]" />
          <span className="mt-0.5 text-[9px] font-bold tracking-wider uppercase opacity-95">
            VOD
          </span>
        </div>
      );
    }
    if (app.id === 'releases-hub') {
      return (
        <div className="relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-500 via-teal-600 to-slate-800 text-white">
          <Rocket className="h-[46%] w-[46%] stroke-[2.2]" />
          <span className="mt-0.5 text-[9px] font-bold tracking-wider uppercase opacity-95">
            OTA
          </span>
          {hasUpdateBadge && (
            <span
              className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-amber-300 ring-2 ring-slate-900"
              aria-label="Atualização disponível"
            />
          )}
        </div>
      );
    }
    return (
      <img
        src={app.logo}
        alt={app.name}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
      />
    );
  };

  return (
    <div className="relative flex flex-col items-center">
      <div className="liquid-glass flex flex-col items-center gap-2.5 rounded-[30px] px-4 py-3 max-w-[94vw] overflow-x-auto tv-scroll">
        {rows.map((rowApps, rowIdx) => (
          <div key={rowIdx} className="flex items-center justify-center gap-2.5 md:gap-3.5">
            {rowApps.map((app) => {
              const globalIdx = apps.findIndex((a) => a.id === app.id);
              const isFocused = activeIdx === globalIdx;
              return (
                <div key={app.id} className="relative flex flex-col items-center">
                  {/* Floating tvOS App Name Callout Bubble */}
                  {showNames && isFocused && (
                    <div className="pointer-events-none absolute -top-10 z-30 whitespace-nowrap rounded-xl border border-white/20 bg-slate-950/88 px-3 py-1 text-xs font-semibold text-white shadow-lg backdrop-blur-md">
                      {app.name}
                    </div>
                  )}

                  <button
                    type="button"
                    onMouseEnter={() => {
                      setHoveredIdx(globalIdx);
                      onFocusIndex(globalIdx);
                    }}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => onFocusIndex(globalIdx)}
                    onClick={() => onLaunchApp(app)}
                    aria-label={app.name}
                    style={{
                      width: `${tilePx}px`,
                      height: `${tilePx}px`,
                      borderRadius: `${radiusPx}px`,
                    }}
                    className={`relative shrink-0 overflow-hidden bg-slate-900/90 transition-transform duration-150 ease-out focus-visible:outline-none ${
                      isFocused
                        ? 'z-20 scale-110 ring-[2.5px] ring-white shadow-[0_12px_28px_rgba(0,0,0,0.6)]'
                        : 'scale-100 ring-1 ring-white/15 hover:scale-105'
                    }`}
                  >
                    {renderAppArtwork(app)}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
