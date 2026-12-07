import React, { useState } from 'react';
import {
  Bluetooth,
  Cpu,
  Moon,
  Power,
  Rocket,
  Search,
  Settings,
  Sparkles,
  Timer,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import type { LauncherSettings, WeatherInfo } from '../types';

interface ControlPanelOverlayProps {
  settings: LauncherSettings;
  weather: WeatherInfo | null;
  onUpdateSettings: (patch: Partial<LauncherSettings>) => void;
  onOpenIptv: () => void;
  onOpenReleases: () => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenScreensaver: () => void;
  onClose: () => void;
}

export const ControlPanelOverlay: React.FC<ControlPanelOverlayProps> = ({
  settings,
  weather,
  onUpdateSettings,
  onOpenIptv,
  onOpenReleases,
  onOpenSettings,
  onOpenSearch,
  onOpenScreensaver,
  onClose,
}) => {
  const [wifiOn, setWifiOn] = useState(true);
  const [btOn, setBtOn] = useState(true);
  const [dndOn, setDndOn] = useState(false);
  const [sleepTimer, setSleepTimer] = useState(0);
  const [ramPct, setRamPct] = useState(42);

  const cycleSleep = () => {
    const opts = [0, 15, 30, 60, 120];
    const next = opts[(opts.indexOf(sleepTimer) + 1) % opts.length];
    setSleepTimer(next);
  };

  const cleanMemory = () => {
    setRamPct((prev) => Math.max(24, prev - 14));
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-end bg-black/45 p-6 md:p-10 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[390px] space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 2-Column Main Pill-Rounded Glass Grid matching screenshots_en/controlpanel.png */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setWifiOn((v) => !v)}
            className={`flex items-center gap-3 rounded-full px-4 py-3.5 text-left transition ${
              wifiOn
                ? 'bg-white text-slate-950 shadow-lg'
                : 'liquid-tile text-white'
            }`}
          >
            <Wifi className={`h-5 w-5 shrink-0 ${wifiOn ? 'text-sky-600' : 'text-white/60'}`} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Wi-Fi</div>
              <div className={`truncate text-xs ${wifiOn ? 'text-slate-600' : 'text-white/55'}`}>
                {wifiOn ? 'Saimo-5G' : 'Desligado'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setBtOn((v) => !v)}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            <Bluetooth className={`h-5 w-5 shrink-0 ${btOn ? 'text-sky-400' : 'text-white/50'}`} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Bluetooth</div>
              <div className="truncate text-xs text-white/60">{btOn ? 'Ativado' : 'Desativado'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={cleanMemory}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            <Cpu className="h-5 w-5 shrink-0 text-white/85" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">Memória</div>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular text-[11px] text-white/65">{ramPct}%</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-white" style={{ width: `${ramPct}%` }} />
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDndOn((v) => !v)}
            className={`flex items-center gap-3 rounded-full px-4 py-3.5 text-left transition ${
              dndOn ? 'bg-indigo-500/80 text-white border border-indigo-300/40' : 'liquid-tile text-white'
            }`}
          >
            <Moon className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Não Perturbe</div>
              <div className="truncate text-xs text-white/70">{dndOn ? 'Ativo' : 'Desligado'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ uiSounds: !settings.uiSounds })}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            {settings.uiSounds ? (
              <Volume2 className="h-5 w-5 shrink-0 text-white" />
            ) : (
              <VolumeX className="h-5 w-5 shrink-0 text-white/50" />
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Sons da UI</div>
              <div className="truncate text-xs text-white/60">
                {settings.uiSounds ? 'Apple TV Ativo' : 'Silencioso'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={cycleSleep}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            <Timer className="h-5 w-5 shrink-0 text-white/85" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Sleep Timer</div>
              <div className="truncate font-mono-tabular text-xs text-white/60">
                {sleepTimer > 0 ? `${sleepTimer} min` : 'Desligado'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenScreensaver();
            }}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            <Sparkles className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Modo Ambiente</div>
              <div className="truncate text-xs text-white/60">Protetor de tela</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSettings({ caffeineMode: !settings.caffeineMode })}
            className="liquid-tile flex items-center gap-3 rounded-full px-4 py-3.5 text-left text-white"
          >
            <Power className="h-5 w-5 shrink-0 text-rose-400" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Cafeína</div>
              <div className="truncate text-xs text-white/60">
                {settings.caffeineMode ? 'Tela sempre ativa' : 'Padrão'}
              </div>
            </div>
          </button>
        </div>

        {/* Bottom 4 Quick Action Square Tiles matching screenshots_en/controlpanel.png */}
        <div className="grid grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenIptv();
            }}
            title="Saimo IPTV"
            className="liquid-tile flex h-[74px] flex-col items-center justify-center gap-1 rounded-2xl text-white"
          >
            <Tv className="h-5 w-5 text-sky-400" />
            <span className="text-[11px] font-medium text-white/80">IPTV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenReleases();
            }}
            title="Releases & OTA"
            className="liquid-tile flex h-[74px] flex-col items-center justify-center gap-1 rounded-2xl text-white"
          >
            <Rocket className="h-5 w-5 text-emerald-400" />
            <span className="text-[11px] font-medium text-white/80">Releases</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            title="Configurações"
            className="liquid-tile flex h-[74px] flex-col items-center justify-center gap-1 rounded-2xl text-white"
          >
            <Settings className="h-5 w-5" />
            <span className="text-[11px] font-medium text-white/80">Ajustes</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSearch();
            }}
            title="Busca Universal"
            className="liquid-tile flex h-[74px] flex-col items-center justify-center gap-1 rounded-2xl text-white"
          >
            <Search className="h-5 w-5" />
            <span className="text-[11px] font-medium text-white/80">Busca</span>
          </button>
        </div>

        {/* Extended Weather Panel (spanning 4 columns) */}
        {weather && (
          <div className="liquid-tile rounded-2xl p-4 text-white">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-white/60">{weather.city}</div>
                <div className="mt-0.5 font-display text-2xl font-bold tabular-nums">
                  {weather.tempC}°C
                </div>
                <div className="text-xs text-white/75">{weather.condition}</div>
              </div>
              <div className="text-right font-mono-tabular text-xs text-white/70">
                <div>Máx {weather.highC}° · Mín {weather.lowC}°</div>
                <div className="mt-1 text-white/55">
                  Umid. {weather.humidity}% · Vento {weather.windKmh} km/h
                </div>
              </div>
            </div>
            {weather.forecast.length > 0 && (
              <div className="mt-3 grid grid-cols-5 gap-1.5 border-t border-white/10 pt-3 text-center">
                {weather.forecast.slice(0, 5).map((f) => (
                  <div key={f.day} className="text-[11px]">
                    <div className="text-white/55">{f.day}</div>
                    <div className="mt-0.5 font-mono-tabular font-semibold text-white">
                      {f.highC}°
                    </div>
                    <div className="font-mono-tabular text-white/45">{f.lowC}°</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
