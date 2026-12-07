import React, { useState } from 'react';
import {
  Check,
  CloudSun,
  Globe,
  Image as ImageIcon,
  Info,
  Rocket,
  Tv,
  User,
  X,
} from 'lucide-react';
import { CLASSIC_WALLPAPERS, SCENES } from '../constants';
import type { ClockAlignment, ClockStyle, LauncherSettings } from '../types';

interface SettingsModalProps {
  settings: LauncherSettings;
  onUpdate: (patch: Partial<LauncherSettings>) => void;
  onOpenIptvSources: () => void;
  onOpenReleases: () => void;
  onClose: () => void;
}

type SettingsSection = 'appearance' | 'weather' | 'iptv' | 'updates' | 'profile' | 'about';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onOpenIptvSources,
  onOpenReleases,
  onClose,
}) => {
  const [section, setSection] = useState<SettingsSection>('appearance');
  const [cityInput, setCityInput] = useState(settings.city);

  const navItems: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'appearance', label: 'Aparência e cenas', icon: ImageIcon },
    { id: 'iptv', label: 'Saimo IPTV & EPG', icon: Tv },
    { id: 'updates', label: 'Releases e atualizações', icon: Rocket },
    { id: 'weather', label: 'Clima e localização', icon: CloudSun },
    { id: 'profile', label: 'Perfil e idioma', icon: User },
    { id: 'about', label: 'Sobre o Launcher', icon: Info },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 md:p-8 backdrop-blur-xl"
      onClick={onClose}
    >
      <div
        className="liquid-glass-panel flex h-[84vh] w-full max-w-5xl overflow-hidden rounded-3xl text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left Sidebar matching screenshots_en/Setting1.png */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-white/10 p-6">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="font-display text-xl font-bold tracking-tight">Ajustes da Home</h1>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white text-slate-950 font-semibold shadow'
                      : 'text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/8 py-2.5 text-xs font-semibold text-white/85 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
              Fechar Ajustes (Esc)
            </button>
          </div>
        </aside>

        {/* Right Panel */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8 tv-scroll">
          {section === 'appearance' && (
            <div className="space-y-6">
              <h2 className="font-display text-2xl font-bold">Aparência e cenas</h2>

              {/* DOCK */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-white/50">Dock</div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold">Tamanho do Dock</div>
                      <div className="text-xs text-white/55">Ajuste de 50% a 150% em tempo real</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={50}
                        max={150}
                        step={5}
                        value={settings.dockScale}
                        onChange={(e) => onUpdate({ dockScale: Number(e.target.value) })}
                        className="w-32 accent-white"
                      />
                      <span className="font-mono-tabular w-12 text-right text-sm font-semibold">
                        {settings.dockScale}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-white/8 pt-4">
                    <div>
                      <div className="text-sm font-semibold">Linhas do Dock</div>
                      <div className="text-xs text-white/55">Distribua os apps em 1 a 3 linhas</div>
                    </div>
                    <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
                      {[1, 2, 3].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => onUpdate({ dockRows: r })}
                          className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                            settings.dockRows === r
                              ? 'bg-white text-slate-950'
                              : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {r} {r === 1 ? 'linha' : 'linhas'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* LOOK */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-white/50">Estilo visual</div>
                <div className="space-y-2">
                  {[
                    {
                      id: 'scenes' as const,
                      title: 'Night scenes',
                      sub: 'Relógio de vidro em camadas com recorte de profundidade nas montanhas',
                    },
                    {
                      id: 'classic' as const,
                      title: 'Clássico',
                      sub: 'Papel de parede fotográfico em tela cheia',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ lookMode: opt.id })}
                      className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3.5 text-left transition hover:bg-white/10"
                    >
                      <div>
                        <div className="text-sm font-semibold">{opt.title}</div>
                        <div className="text-xs text-white/55">{opt.sub}</div>
                      </div>
                      {settings.lookMode === opt.id && (
                        <Check className="h-5 w-5 text-white shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* SCENES / WALLPAPERS */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-white/50">
                  {settings.lookMode === 'scenes' ? 'Cenas Night Scenes' : 'Papéis de Parede Clássicos'}
                </div>
                <div className="space-y-2">
                  {settings.lookMode === 'scenes'
                    ? SCENES.map((sc) => {
                        const active = settings.activeSceneId === sc.id;
                        return (
                          <button
                            key={sc.id}
                            type="button"
                            onClick={() => onUpdate({ activeSceneId: sc.id })}
                            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-left transition hover:bg-white/10"
                          >
                            <div className="flex items-center gap-3.5">
                              <img
                                src={sc.bgAsset}
                                alt={sc.title}
                                referrerPolicy="no-referrer"
                                className="h-10 w-16 rounded-lg object-cover ring-1 ring-white/15"
                              />
                              <span className="text-sm font-medium">{sc.title}</span>
                            </div>
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                                active
                                  ? 'border-emerald-400 bg-emerald-500 text-white'
                                  : 'border-white/30'
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })
                    : CLASSIC_WALLPAPERS.map((wp) => {
                        const active = settings.classicWallpaper === wp.asset;
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onClick={() => onUpdate({ classicWallpaper: wp.asset })}
                            className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-left transition hover:bg-white/10"
                          >
                            <div className="flex items-center gap-3.5">
                              <img
                                src={wp.asset}
                                alt={wp.title}
                                referrerPolicy="no-referrer"
                                className="h-10 w-16 rounded-lg object-cover ring-1 ring-white/15"
                              />
                              <span className="text-sm font-medium">{wp.title}</span>
                            </div>
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                                active
                                  ? 'border-emerald-400 bg-emerald-500 text-white'
                                  : 'border-white/30'
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                </div>
              </div>

              {/* CLOCK OPTIONS */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-white/50">Relógio</div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm font-semibold">Estilo do Relógio</span>
                    <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
                      {(
                        [
                          { id: 'duo', label: 'iPhone Duo' },
                          { id: 'rounded', label: 'Arredondado' },
                          { id: 'tall', label: 'Tall Glass' },
                        ] as { id: ClockStyle; label: string }[]
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onUpdate({ clockStyle: st.id })}
                          className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                            settings.clockStyle === st.id
                              ? 'bg-white text-slate-950'
                              : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
                    <span className="text-sm font-semibold">Alinhamento</span>
                    <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
                      {(
                        [
                          { id: 'dynamic', label: 'Dinâmico' },
                          { id: 'left', label: 'Esquerda' },
                          { id: 'center', label: 'Centro' },
                          { id: 'right', label: 'Direita' },
                        ] as { id: ClockAlignment; label: string }[]
                      ).map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => onUpdate({ clockAlignment: al.id })}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                            settings.clockAlignment === al.id
                              ? 'bg-white text-slate-950'
                              : 'text-white/70 hover:text-white'
                          }`}
                        >
                          {al.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 pt-4">
                    <span className="text-sm font-semibold">Formato 24 horas</span>
                    <input
                      type="checkbox"
                      checked={settings.clock24h}
                      onChange={(e) => onUpdate({ clock24h: e.target.checked })}
                      className="h-4 w-4 accent-white"
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 pt-4">
                    <span className="text-sm font-semibold">Relógio compacto no topo</span>
                    <input
                      type="checkbox"
                      checked={settings.smallClock}
                      onChange={(e) => onUpdate({ smallClock: e.target.checked })}
                      className="h-4 w-4 accent-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'iptv' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Saimo IPTV &amp; EPG</h2>
              <p className="text-sm text-white/65">
                Os portais <span className="font-mono-tabular text-white">canais-saimo.pages.dev</span> e{' '}
                <span className="font-mono-tabular text-white">filmes-saimo.pages.dev</span> estão integrados nativamente ao launcher com player HLS, miniaturas 16:9 e grade EPG.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenIptvSources();
                }}
                className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-slate-200"
              >
                <Tv className="h-4 w-4" />
                Gerenciar Fontes, Listas M3U &amp; EPG
              </button>
            </div>
          )}

          {section === 'updates' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Releases &amp; Atualizações OTA</h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-white/70">Versão instalada</span>
                  <span className="font-mono-tabular text-sm font-bold">v{settings.installedVersion}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-white/70">Verificação automática</span>
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdates}
                    onChange={(e) => onUpdate({ autoCheckUpdates: e.target.checked })}
                    className="h-4 w-4 accent-white"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReleases();
                }}
                className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-slate-200"
              >
                <Rocket className="h-4 w-4" />
                Abrir Plataforma de Releases &amp; Enviar Atualização
              </button>
            </div>
          )}

          {section === 'weather' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Clima e localização</h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-white/65">Cidade para previsão ao vivo (Open-Meteo)</span>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={cityInput}
                      onChange={(e) => setCityInput(e.target.value)}
                      className="flex-1 rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdate({ city: cityInput.trim() || 'São Paulo' })}
                      className="rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                    >
                      Atualizar
                    </button>
                  </div>
                </label>
              </div>
            </div>
          )}

          {section === 'profile' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Perfil e idioma</h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-white/65">Nome exibido na saudação</span>
                  <input
                    type="text"
                    value={settings.userName}
                    onChange={(e) => onUpdate({ userName: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                  />
                </label>

                <div className="flex items-center justify-between border-t border-white/8 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Globe className="h-4 w-4 text-white/60" />
                    Idioma da interface
                  </div>
                  <select
                    value={settings.language}
                    onChange={(e) =>
                      onUpdate({ language: e.target.value as LauncherSettings['language'] })
                    }
                    className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-medium text-white"
                  >
                    <option value="pt-BR">Português (Brasil)</option>
                    <option value="en">English</option>
                    <option value="tr">Türkçe</option>
                  </select>
                </div>

                <div className="flex items-center justify-between border-t border-white/8 pt-4">
                  <span className="text-sm font-semibold">Mostrar saudação acima do relógio</span>
                  <input
                    type="checkbox"
                    checked={settings.showGreeting}
                    onChange={(e) => onUpdate({ showGreeting: e.target.checked })}
                    className="h-4 w-4 accent-white"
                  />
                </div>
              </div>
            </div>
          )}

          {section === 'about' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold">Sobre o tvOS Launcher</h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 space-y-2 text-sm text-white/75">
                <div className="flex justify-between">
                  <span>Versão ativa</span>
                  <span className="font-mono-tabular font-semibold text-white">
                    v{settings.installedVersion}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Motor de IPTV</span>
                  <span className="text-white">Saimo TV + HLS.js + Guia EPG Nativo</span>
                </div>
                <div className="flex justify-between">
                  <span>Distribuição OTA</span>
                  <span className="font-mono-tabular text-white">/api/releases/latest</span>
                </div>
                <div className="flex justify-between">
                  <span>Modo Apresentação</span>
                  <span className="font-mono-tabular text-white">/present (PIN 246810)</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
