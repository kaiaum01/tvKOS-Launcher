import React, { useEffect, useState } from 'react';
import { SCENES } from '../constants';
import type { LauncherSettings, WeatherInfo } from '../types';

interface SceneBackdropProps {
  settings: LauncherSettings;
  weather: WeatherInfo | null;
  dimmed?: boolean;
  onWeatherClick?: () => void;
}

export const SceneBackdrop: React.FC<SceneBackdropProps> = ({
  settings,
  weather,
  dimmed = false,
  onWeatherClick,
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const scene = SCENES.find((s) => s.id === settings.activeSceneId) || SCENES[0];
  const isScenes = settings.lookMode === 'scenes';
  const bgUrl = isScenes ? scene.bgAsset : settings.classicWallpaper;

  const hours24 = now.getHours();
  const displayHours = settings.clock24h
    ? String(hours24).padStart(2, '0')
    : String(hours24 % 12 || 12);
  const displayMins = String(now.getMinutes()).padStart(2, '0');
  const timeText = `${displayHours}:${displayMins}`;

  const greeting = (() => {
    const isPt = settings.language === 'pt-BR';
    if (hours24 < 6) return isPt ? 'Boa madrugada' : 'Good night';
    if (hours24 < 12) return isPt ? 'Bom dia' : 'Good morning';
    if (hours24 < 18) return isPt ? 'Boa tarde' : 'Good afternoon';
    return isPt ? 'Boa noite' : 'Good evening';
  })();

  const formattedDate = new Intl.DateTimeFormat(
    settings.language === 'pt-BR' ? 'pt-BR' : settings.language === 'tr' ? 'tr-TR' : 'en-US',
    { weekday: 'long', day: 'numeric', month: 'long' },
  ).format(now);
  const capitalizedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);

  const effectiveAlign =
    settings.clockAlignment === 'dynamic'
      ? scene.leftAlign
        ? 'left'
        : 'center'
      : settings.clockAlignment;

  const alignClass =
    effectiveAlign === 'left'
      ? 'items-start text-left pl-12 md:pl-20'
      : effectiveAlign === 'right'
        ? 'items-end text-right pr-12 md:pr-20'
        : 'items-center text-center';

  const clockFontClass =
    settings.clockStyle === 'rounded'
      ? '[font-family:var(--font-clock-rounded)] tracking-tight'
      : settings.clockStyle === 'tall'
        ? '[font-family:var(--font-clock-tall)] tracking-normal font-medium'
        : 'font-display font-bold tracking-[-0.04em]';

  const isDarkClock = isScenes && scene.darkClock;

  return (
    <div className="fixed inset-0 z-0 overflow-hidden select-none">
      {/* Base Scene Background */}
      <img
        src={bgUrl}
        alt={scene.title}
        referrerPolicy="no-referrer"
        className={`absolute inset-0 h-full w-full object-cover transition-all duration-700 ${
          dimmed ? 'scale-105 brightness-45 blur-md' : 'scale-100 brightness-95'
        }`}
      />

      {/* Top & bottom subtle readability scrims */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/65" />

      {/* Giant Refractive Glass Clock (BEHIND foreground cutout for real depth effect) */}
      {!settings.smallClock && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-[7vh] md:top-[9vh] flex flex-col transition-opacity duration-500 ${alignClass} ${
            dimmed ? 'opacity-20' : 'opacity-100'
          }`}
        >
          {/* Greeting + Date + Live Weather */}
          <div className="pointer-events-auto mb-1 flex flex-col gap-0.5">
            {settings.showGreeting && (
              <p
                className={`text-sm md:text-base font-medium tracking-wide drop-shadow ${
                  isDarkClock ? 'text-slate-900/85' : 'text-white/90'
                }`}
              >
                {greeting}, {settings.userName}
              </p>
            )}
            <button
              type="button"
              onClick={onWeatherClick}
              className={`group flex items-center gap-2 text-sm md:text-lg font-semibold tracking-tight transition-opacity hover:opacity-100 ${
                effectiveAlign === 'center' ? 'justify-center' : effectiveAlign === 'right' ? 'justify-end' : 'justify-start'
              } ${isDarkClock ? 'text-slate-900/90' : 'text-white/95'}`}
            >
              <span>{capitalizedDate}</span>
              {weather && (
                <>
                  <span aria-hidden="true" className="opacity-65">·</span>
                  <span className="tabular-nums">
                    {weather.tempC}° {weather.condition}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Giant Glass Time */}
          <div
            className={`leading-[0.88] tabular-nums select-none ${clockFontClass} ${
              isDarkClock ? 'tvos-glass-clock-dark' : 'tvos-glass-clock'
            }`}
            style={{ fontSize: 'clamp(5.25rem, 14.5vw, 12.75rem)' }}
          >
            {timeText}
          </div>
        </div>
      )}

      {/* Layered Foreground Depth Cutout (sits OVER the clock just like tvOS Launcher Night Scenes) */}
      {isScenes && scene.fgAsset && !dimmed && (
        <img
          src={scene.fgAsset}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-700"
        />
      )}

      {/* Compact Top-Left Header Clock when Small Clock mode is active */}
      {settings.smallClock && !dimmed && (
        <div className="absolute left-8 top-6 z-20 flex flex-col">
          <div className="font-display text-4xl font-bold tracking-tight text-white tabular-nums drop-shadow">
            {timeText}
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-white/80">
            <span>{capitalizedDate}</span>
            {weather && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{weather.tempC}° {weather.condition}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
