import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  GitBranch,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { compareVersions } from '../constants';
import type {
  GitHubActionsConfig,
  PlatformRelease,
  ReleaseChannel,
  ReleaseStatus,
} from '../types';

interface ReleasesHubProps {
  releases: PlatformRelease[];
  installedVersion: string;
  activeChannel: ReleaseChannel;
  onRefresh: () => Promise<void>;
  onInstallVersion: (release: PlatformRelease) => void;
  onChangeChannel: (channel: ReleaseChannel) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function computeNext(releases: PlatformRelease[]) {
  if (releases.length === 0) return { patch: '0.0.1', minor: '0.0.1', major: '0.0.1' };
  const sorted = [...releases].sort((a, b) => {
    const clean = (v: string) => v.replace(/^[vV]+/, '').split('-')[0].split('.').map(Number);
    const ap = clean(a.version);
    const bp = clean(b.version);
    for (let i = 0; i < 3; i++) {
      if ((bp[i] || 0) !== (ap[i] || 0)) return (bp[i] || 0) - (ap[i] || 0);
    }
    return 0;
  });
  const base = sorted[0].version.replace(/^[vV]+/, '').split('-')[0];
  const [maj = 0, min = 0, pat = 0] = base.split('.').map((n) => Number(n) || 0);
  return {
    patch: `${maj}.${min}.${pat + 1}`,
    minor: `${maj}.${min + 1}.0`,
    major: `${maj + 1}.0.0`,
  };
}

export const ReleasesHub: React.FC<ReleasesHubProps> = ({
  releases,
  installedVersion,
  activeChannel,
  onRefresh,
  onInstallVersion,
  onChangeChannel,
  onClose,
}) => {
  const [view, setView] = useState<'github' | 'list' | 'publish' | 'api'>('github');
  const [filterChannel, setFilterChannel] = useState<'all' | ReleaseChannel>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const nextVersions = useMemo(() => computeNext(releases), [releases]);

  // GitHub Actions state
  const [ghConfig, setGhConfig] = useState<GitHubActionsConfig>({
    repo: '',
    branch: 'main',
    workflowFile: 'release.yml',
    tokenConfigured: false,
    webhookSecretConfigured: false,
  });
  const [ghRepo, setGhRepo] = useState('');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghWorkflow, setGhWorkflow] = useState('release.yml');
  const [ghBump, setGhBump] = useState<'patch' | 'minor' | 'major' | 'custom'>('patch');
  const [ghCustomVer, setGhCustomVer] = useState('0.0.1');
  const [ghChannel, setGhChannel] = useState<ReleaseChannel>('stable');
  const [ghChangelog, setGhChangelog] = useState(
    '- Repasse automatizado via GitHub Actions\n- Atualizações no player Saimo IPTV e guia EPG',
  );
  const [ghMandatory, setGhMandatory] = useState(false);
  const [ghRollout, setGhRollout] = useState(100);
  const [ghBusy, setGhBusy] = useState(false);
  const [workflowYaml, setWorkflowYaml] = useState('');
  const [showYaml, setShowYaml] = useState(false);

  // Manual Publish form state
  const [version, setVersion] = useState(nextVersions.patch);
  const [versionCode, setVersionCode] = useState('2');
  const [channel, setChannel] = useState<ReleaseChannel>('stable');
  const [status, setStatus] = useState<ReleaseStatus>('published');
  const [title, setTitle] = useState(`tvOS Launcher v${nextVersions.patch} · Saimo IPTV`);
  const [changelog, setChangelog] = useState(
    '- Melhorias no Saimo TV (EPG e miniaturas)\n- Correções de estabilidade no player HLS',
  );
  const [downloadUrl, setDownloadUrl] = useState('');
  const [mandatory, setMandatory] = useState(false);
  const [rolloutPercent, setRolloutPercent] = useState(100);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setVersion(nextVersions.patch);
    const parts = nextVersions.patch.split('.').map(Number);
    const code = Math.max(1, (parts[0] || 0) * 10_000 + (parts[1] || 0) * 100 + (parts[2] || 1));
    setVersionCode(String(code));
    setTitle(`tvOS Launcher v${nextVersions.patch} · Saimo IPTV`);
  }, [nextVersions.patch]);

  useEffect(() => {
    void (async () => {
      try {
        const [cfgRes, wfRes] = await Promise.all([
          fetch('/api/github/config'),
          fetch('/api/github/workflow'),
        ]);
        if (cfgRes.ok) {
          const data = await cfgRes.json();
          if (data.config) {
            setGhConfig(data.config);
            setGhRepo(data.config.repo || '');
            setGhBranch(data.config.branch || 'main');
            setGhWorkflow(data.config.workflowFile || 'release.yml');
          }
        }
        if (wfRes.ok) {
          const wf = await wfRes.json();
          setWorkflowYaml(wf.content || '');
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const filteredReleases = useMemo(() => {
    if (filterChannel === 'all') return releases;
    return releases.filter((r) => r.channel === filterChannel);
  }, [releases, filterChannel]);

  const latestForChannel = useMemo(() => {
    return (
      releases.find((r) => r.status === 'published' && r.channel === activeChannel) ||
      releases.find((r) => r.status === 'published') ||
      null
    );
  }, [releases, activeChannel]);

  const updateAvailable =
    latestForChannel !== null && compareVersions(installedVersion, latestForChannel.version);

  const totalDownloads = useMemo(
    () => releases.reduce((acc, r) => acc + (r.downloads || 0), 0),
    [releases],
  );

  const otaEndpoint = `${window.location.origin}/api/releases/latest?channel=${activeChannel}`;
  const webhookEndpoint = `${window.location.origin}/api/releases/github-webhook`;
  const resolvedDispatchVersion =
    ghBump === 'custom' ? ghCustomVer.replace(/^[vV]+/, '') || '0.0.1' : nextVersions[ghBump];

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveGitHubConfig = async () => {
    setGhBusy(true);
    try {
      const res = await fetch('/api/github/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: ghRepo, branch: ghBranch, workflowFile: ghWorkflow }),
      });
      const data = await res.json();
      if (res.ok && data.config) {
        setGhConfig(data.config);
        setNotice('Configuração do GitHub Actions salva.');
      }
    } finally {
      setGhBusy(false);
    }
  };

  const handleGitHubSync = async () => {
    if (!ghRepo.trim()) {
      setNotice('Informe o repositório GitHub (ex: usuario/tvos-launcher-saimo) antes de sincronizar.');
      return;
    }
    setGhBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: ghRepo.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'Erro ao sincronizar releases do GitHub.');
      } else {
        if (data.config) setGhConfig(data.config);
        setNotice(data.config?.lastStatus || 'Sincronização com o GitHub concluída.');
        await onRefresh();
      }
    } finally {
      setGhBusy(false);
    }
  };

  const handleDispatchGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setGhBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/github/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: ghRepo.trim(),
          branch: ghBranch.trim() || 'main',
          workflowFile: ghWorkflow.trim() || 'release.yml',
          bump: ghBump,
          customVersion: ghCustomVer.trim() || '0.0.1',
          channel: ghChannel,
          changelog: ghChangelog.trim(),
          mandatory: ghMandatory,
          rolloutPercent: ghRollout,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'Erro ao disparar repasse no GitHub Actions.');
      } else {
        if (data.config) setGhConfig(data.config);
        setNotice(data.message || `Repasse v${data.version} iniciado!`);
        await onRefresh();
      }
    } finally {
      setGhBusy(false);
    }
  };

  const handlePublishManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!version.trim()) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('version', version.trim());
      form.append('versionCode', versionCode.trim());
      form.append('channel', channel);
      form.append('status', status);
      form.append('title', title.trim());
      form.append('changelog', changelog.trim());
      form.append('mandatory', String(mandatory));
      form.append('rolloutPercent', String(rolloutPercent));
      if (downloadUrl.trim()) form.append('downloadUrl', downloadUrl.trim());
      if (selectedFile) form.append('file', selectedFile);

      const res = await fetch('/api/releases', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'Erro ao publicar release.');
      } else {
        setNotice(
          status === 'published'
            ? `Release v${data.release.version} publicada e disponível via OTA!`
            : `Rascunho v${data.release.version} salvo com sucesso.`,
        );
        setSelectedFile(null);
        setDownloadUrl('');
        await onRefresh();
        setView('list');
      }
    } catch {
      setNotice('Falha de rede ao enviar a release.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (rel: PlatformRelease) => {
    const next: ReleaseStatus = rel.status === 'published' ? 'draft' : 'published';
    await fetch(`/api/releases/${encodeURIComponent(rel.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    await onRefresh();
  };

  const handleToggleMandatory = async (rel: PlatformRelease) => {
    await fetch(`/api/releases/${encodeURIComponent(rel.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mandatory: !rel.mandatory }),
    });
    await onRefresh();
  };

  const handleDelete = async (rel: PlatformRelease) => {
    await fetch(`/api/releases/${encodeURIComponent(rel.id)}`, { method: 'DELETE' });
    await onRefresh();
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#070a11]/96 backdrop-blur-2xl text-white">
      {/* Top 3-Zone Header */}
      <header className="flex items-center justify-between gap-6 border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white">
            <Rocket className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            Releases &amp; GitHub Actions
          </span>
        </div>

        <nav className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1 overflow-x-auto">
          {[
            { id: 'github' as const, label: 'GitHub Actions' },
            { id: 'list' as const, label: 'Histórico OTA' },
            { id: 'publish' as const, label: 'Upload Manual' },
            { id: 'api' as const, label: 'Endpoint Android' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setView(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                view === t.id
                  ? 'bg-white text-slate-950'
                  : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setView('github')}
            className="hidden sm:flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 whitespace-nowrap hover:bg-slate-200"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Repasse v{nextVersions.patch}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/8 text-white/85 hover:bg-white/20"
            aria-label="Fechar Central de Releases"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-6 md:p-8 tv-scroll">
        <div className="mx-auto max-w-6xl space-y-6">
          {notice && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-100">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-emerald-200/70 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Top KPI Summary Row */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-xs text-white/55">Versão Instalada na TV</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
                v{installedVersion}
              </div>
              <div className="mt-1 text-xs text-white/50">Canal ativo: {activeChannel}</div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-xs text-white/55">Última Release ({activeChannel})</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-400">
                {latestForChannel ? `v${latestForChannel.version}` : 'v0.0.1'}
              </div>
              <div className="mt-1 text-xs text-white/50">
                {updateAvailable ? 'Nova atualização pronta para instalar' : 'Dispositivo atualizado'}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-xs text-white/55">Próximo Repasse Automático</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-sky-400">
                v{nextVersions.patch}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Base inicial: v0.0.1 · SemVer
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-xs text-white/55">Releases &amp; Downloads OTA</div>
              <div className="mt-1 font-mono-tabular text-2xl font-bold text-white">
                {releases.length} / {totalDownloads.toLocaleString('pt-BR')}
              </div>
              <div className="mt-1 text-xs text-white/50">
                Pipeline .github/workflows/release.yml
              </div>
            </div>
          </section>

          {/* OTA Live Update Banner if a newer version is available */}
          {updateAvailable && latestForChannel && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-400/35 bg-sky-500/12 p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <span>Atualização OTA Pronta</span>
                  <span>·</span>
                  <span className="font-mono-tabular">
                    v{installedVersion} → v{latestForChannel.version}
                  </span>
                  {latestForChannel.mandatory && (
                    <>
                      <span>·</span>
                      <span className="text-amber-300">Obrigatória</span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-white">
                  {latestForChannel.title}
                </h2>
                <p className="mt-1 whitespace-pre-line text-xs text-white/75">
                  {latestForChannel.changelog}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onInstallVersion(latestForChannel)}
                className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200"
              >
                <Download className="h-4 w-4" />
                Aplicar v{latestForChannel.version} no Launcher
              </button>
            </section>
          )}

          {/* VIEW 0: GITHUB ACTIONS REPASSE CONSOLE */}
          {view === 'github' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Dispatch New Repasse Form */}
                <form
                  onSubmit={handleDispatchGitHub}
                  className="lg:col-span-7 rounded-2xl border border-white/12 bg-white/[0.04] p-6 space-y-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold text-white">
                        Disparar Repasse via GitHub Actions
                      </h2>
                      <p className="mt-1 text-xs text-white/60">
                        Compila o APK com <span className="font-mono-tabular text-white">build.sh</span>, gera a tag a partir da{' '}
                        <span className="font-mono-tabular text-emerald-300">v0.0.1</span>, publica no GitHub Releases e repassa automaticamente para a plataforma OTA.
                      </p>
                    </div>
                  </div>

                  {/* SemVer Bump Selector */}
                  <div>
                    <div className="mb-2 text-xs font-medium text-white/65">
                      Versão do Repasse (SemVer)
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { id: 'patch' as const, label: 'Patch', ver: `v${nextVersions.patch}` },
                        { id: 'minor' as const, label: 'Minor', ver: `v${nextVersions.minor}` },
                        { id: 'major' as const, label: 'Major', ver: `v${nextVersions.major}` },
                        { id: 'custom' as const, label: 'Manual', ver: `v${ghCustomVer}` },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setGhBump(opt.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            ghBump === opt.id
                              ? 'border-white bg-white text-slate-950'
                              : 'border-white/12 bg-black/30 text-white hover:bg-white/10'
                          }`}
                        >
                          <div className="text-[11px] font-medium opacity-70">{opt.label}</div>
                          <div className="font-mono-tabular text-sm font-bold">{opt.ver}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {ghBump === 'custom' && (
                      <label className="block">
                        <span className="text-xs font-medium text-white/65">Versão manual</span>
                        <input
                          type="text"
                          value={ghCustomVer}
                          onChange={(e) => setGhCustomVer(e.target.value)}
                          placeholder="0.0.1"
                          className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-sm text-white focus:border-emerald-400 focus:outline-none"
                        />
                      </label>
                    )}

                    <label className="block">
                      <span className="text-xs font-medium text-white/65">Canal OTA</span>
                      <select
                        value={ghChannel}
                        onChange={(e) => setGhChannel(e.target.value as ReleaseChannel)}
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white"
                      >
                        <option value="stable">Estável (stable)</option>
                        <option value="beta">Beta</option>
                        <option value="canary">Canary</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-xs font-medium text-white/65">Rollout (%)</span>
                      <div className="mt-2.5 flex items-center gap-2">
                        <input
                          type="range"
                          min={10}
                          max={100}
                          step={5}
                          value={ghRollout}
                          onChange={(e) => setGhRollout(Number(e.target.value))}
                          className="flex-1 accent-emerald-400"
                        />
                        <span className="font-mono-tabular text-xs font-semibold w-10 text-right">
                          {ghRollout}%
                        </span>
                      </div>
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-xs font-medium text-white/65">
                      Changelog da Release (exibido no alerta de atualização da TV)
                    </span>
                    <textarea
                      rows={4}
                      value={ghChangelog}
                      onChange={(e) => setGhChangelog(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 p-3 text-xs leading-relaxed text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ghMandatory}
                        onChange={(e) => setGhMandatory(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      Marcar como atualização obrigatória
                    </label>

                    <button
                      type="submit"
                      disabled={ghBusy}
                      className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200 disabled:opacity-50"
                    >
                      <Rocket className="h-4 w-4" />
                      {ghBusy
                        ? 'Processando repasse…'
                        : `Disparar Repasse v${resolvedDispatchVersion}`}
                    </button>
                  </div>
                </form>

                {/* GitHub Repo + Secrets + Webhook Side Panel */}
                <div className="lg:col-span-5 space-y-5">
                  <section className="rounded-2xl border border-white/12 bg-white/[0.04] p-5 space-y-4">
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-4 w-4 text-sky-400" />
                      <h3 className="font-display text-base font-semibold text-white">
                        Repositório &amp; Sincronização
                      </h3>
                    </div>

                    <div className="space-y-3">
                      <label className="block">
                        <span className="text-xs text-white/60">Repositório GitHub (usuario/repo)</span>
                        <input
                          type="text"
                          value={ghRepo}
                          onChange={(e) => setGhRepo(e.target.value)}
                          placeholder="seu-usuario/tvos-launcher-saimo"
                          className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-xs text-white placeholder:text-white/30 focus:border-sky-400 focus:outline-none"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-xs text-white/60">Branch</span>
                          <input
                            type="text"
                            value={ghBranch}
                            onChange={(e) => setGhBranch(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-xs text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs text-white/60">Workflow</span>
                          <input
                            type="text"
                            value={ghWorkflow}
                            onChange={(e) => setGhWorkflow(e.target.value)}
                            className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 font-mono-tabular text-xs text-white"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={ghBusy}
                        onClick={handleSaveGitHubConfig}
                        className="rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                      >
                        Salvar Repo
                      </button>
                      <button
                        type="button"
                        disabled={ghBusy}
                        onClick={handleGitHubSync}
                        className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${ghBusy ? 'animate-spin' : ''}`} />
                        Sincronizar Releases
                      </button>
                    </div>

                    <div className="border-t border-white/10 pt-3 text-xs text-white/55 space-y-1">
                      <div>
                        Token no servidor (<span className="font-mono-tabular">GITHUB_TOKEN</span>):{' '}
                        <span className={ghConfig.tokenConfigured ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                          {ghConfig.tokenConfigured ? 'Configurado (disparo remoto ativo)' : 'Opcional (use tag git ou defina no .env)'}
                        </span>
                      </div>
                      {ghConfig.lastStatus && (
                        <div className="text-white/75">{ghConfig.lastStatus}</div>
                      )}
                    </div>
                  </section>

                  {/* Webhook & Tag Commands */}
                  <section className="rounded-2xl border border-white/12 bg-white/[0.04] p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Terminal className="h-4 w-4 text-emerald-400" />
                      <h3 className="font-display text-sm font-semibold text-white">
                        Webhook de Repasse &amp; Tag Inicial v0.0.1
                      </h3>
                    </div>

                    <div>
                      <div className="text-[11px] text-white/55">
                        Secret <span className="font-mono-tabular text-white">PLATFORM_WEBHOOK_URL</span> no GitHub Actions:
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/40 px-3 py-2">
                        <code className="truncate font-mono-tabular text-[11px] text-emerald-300">
                          {webhookEndpoint}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(webhookEndpoint, 'webhook')}
                          className="shrink-0 text-white/70 hover:text-white"
                          title="Copiar Webhook URL"
                        >
                          {copiedId === 'webhook' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-white/55">
                        Ou dispare por tag Git direto no terminal:
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/40 px-3 py-2">
                        <code className="truncate font-mono-tabular text-[11px] text-sky-300">
                          git tag v{resolvedDispatchVersion} &amp;&amp; git push origin v{resolvedDispatchVersion}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              `git tag v${resolvedDispatchVersion} && git push origin v${resolvedDispatchVersion}`,
                              'gittag',
                            )
                          }
                          className="shrink-0 text-white/70 hover:text-white"
                          title="Copiar comando git tag"
                        >
                          {copiedId === 'gittag' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowYaml((s) => !s)}
                      className="text-xs font-semibold text-sky-300 hover:text-white"
                    >
                      {showYaml
                        ? 'Ocultar .github/workflows/release.yml'
                        : 'Ver workflow criado (.github/workflows/release.yml)'}
                    </button>
                  </section>
                </div>
              </div>

              {showYaml && workflowYaml && (
                <section className="rounded-2xl border border-white/12 bg-black/55 p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-mono-tabular text-xs font-semibold text-white">
                      .github/workflows/release.yml
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(workflowYaml, 'yaml')}
                      className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20"
                    >
                      {copiedId === 'yaml' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar YAML
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-96 overflow-auto font-mono-tabular text-[11px] leading-relaxed text-slate-200 tv-scroll">
                    {workflowYaml}
                  </pre>
                </section>
              )}
            </div>
          )}

          {/* VIEW 1: RELEASES LIST */}
          {view === 'list' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
                  {(['all', 'stable', 'beta', 'canary'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setFilterChannel(ch)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        filterChannel === ch
                          ? 'bg-white text-slate-950'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {ch === 'all' ? 'Todos os canais' : ch.charAt(0).toUpperCase() + ch.slice(1)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs text-white/65">
                  <span>Canal do dispositivo:</span>
                  <select
                    value={activeChannel}
                    onChange={(e) => onChangeChannel(e.target.value as ReleaseChannel)}
                    className="rounded-lg border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white"
                  >
                    <option value="stable">Estável (stable)</option>
                    <option value="beta">Beta</option>
                    <option value="canary">Canary</option>
                  </select>
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="rounded-lg border border-white/15 bg-white/5 p-2 text-white/80 hover:bg-white/15"
                    title="Atualizar lista"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/12 bg-white/[0.03]">
                {filteredReleases.map((rel) => {
                  const isCurrent = rel.version === installedVersion;
                  const sourceLabel =
                    rel.source === 'github-actions'
                      ? 'GitHub Actions'
                      : rel.source === 'github-sync'
                        ? 'GitHub Releases'
                        : 'Upload Manual';
                  return (
                    <div
                      key={rel.id}
                      className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                          <span className="font-mono-tabular text-base font-bold text-white">
                            v{rel.version}
                          </span>
                          <span>·</span>
                          <span className="font-medium text-sky-300">{rel.channel}</span>
                          <span>·</span>
                          <span className="text-white/80">{sourceLabel}</span>
                          <span>·</span>
                          <span
                            className={
                              rel.status === 'published' ? 'text-emerald-400' : 'text-amber-300'
                            }
                          >
                            {rel.status === 'published' ? 'Publicada' : 'Rascunho'}
                          </span>
                          {isCurrent && (
                            <>
                              <span>·</span>
                              <span className="text-white font-semibold">Instalada</span>
                            </>
                          )}
                          {rel.mandatory && (
                            <>
                              <span>·</span>
                              <span className="text-rose-400 font-medium">Obrigatória</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-mono-tabular">Rollout {rel.rolloutPercent}%</span>
                        </div>

                        <h3 className="font-display text-base font-semibold text-white">
                          {rel.title}
                        </h3>

                        <p className="whitespace-pre-line text-xs leading-relaxed text-white/70">
                          {rel.changelog}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 pt-1 font-mono-tabular text-[11px] text-white/45">
                          <span>{rel.fileName}</span>
                          <span>·</span>
                          <span>{formatBytes(rel.fileSize)}</span>
                          <span>·</span>
                          <span>SHA256: {rel.sha256.slice(0, 14)}…</span>
                          <span>·</span>
                          <span>{rel.downloads} downloads</span>
                          <span>·</span>
                          <span>code {rel.versionCode}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rel.status === 'published' && !isCurrent && (
                          <button
                            type="button"
                            onClick={() => onInstallVersion(rel)}
                            className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-slate-200"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Instalar
                          </button>
                        )}
                        {rel.githubReleaseUrl && (
                          <a
                            href={rel.githubReleaseUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-medium text-white hover:bg-white/15"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            GitHub
                          </a>
                        )}
                        <a
                          href={rel.downloadUrl}
                          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-medium text-white hover:bg-white/15"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Baixar
                        </a>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rel)}
                          className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white/85 hover:bg-white/15"
                        >
                          {rel.status === 'published' ? 'Rascunho' : 'Publicar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleMandatory(rel)}
                          title="Alternar atualização obrigatória"
                          className={`rounded-xl border px-2.5 py-2 text-xs transition ${
                            rel.mandatory
                              ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                              : 'border-white/15 bg-white/5 text-white/60 hover:text-white'
                          }`}
                        >
                          <ShieldAlert className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rel)}
                          className="rounded-xl border border-white/10 bg-white/5 p-2 text-white/50 hover:border-rose-400/40 hover:text-rose-400"
                          aria-label="Excluir release"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* VIEW 2: MANUAL UPLOAD RELEASE */}
          {view === 'publish' && (
            <form
              onSubmit={handlePublishManual}
              className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 space-y-5"
            >
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Publicação Manual de APK / Pacote OTA
                </h2>
                <p className="mt-1 text-xs text-white/60">
                  Use esta opção caso queira enviar um APK compilado localmente sem passar pelo GitHub Actions.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <label className="block">
                  <span className="text-xs font-medium text-white/70">Versão (SemVer) *</span>
                  <input
                    type="text"
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="0.0.2"
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/70">Version Code</span>
                  <input
                    type="number"
                    value={versionCode}
                    onChange={(e) => setVersionCode(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-sm text-white focus:border-emerald-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/70">Canal</span>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as ReleaseChannel)}
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="stable">Estável (stable)</option>
                    <option value="beta">Beta</option>
                    <option value="canary">Canary</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white/70">Status inicial</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ReleaseStatus)}
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value="published">Publicar imediatamente</option>
                    <option value="draft">Salvar como rascunho</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-white/70">Título da Release</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-white/70">Changelog</span>
                <textarea
                  rows={4}
                  value={changelog}
                  onChange={(e) => setChangelog(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 p-3.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <span className="text-xs font-medium text-white/70">
                    Upload do Pacote (.apk / .zip / .aab)
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".apk,.zip,.aab,.json"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-1.5 flex w-full items-center justify-center gap-3 rounded-xl border border-dashed border-white/25 bg-black/25 px-4 py-5 text-xs text-white/75 transition hover:border-emerald-400 hover:bg-white/5"
                  >
                    {selectedFile ? (
                      <>
                        <FileArchive className="h-5 w-5 text-emerald-400" />
                        <span className="font-mono-tabular text-white">
                          {selectedFile.name} ({formatBytes(selectedFile.size)})
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-5 w-5 text-white/50" />
                        <span>Selecionar APK / pacote (SHA-256 automático)</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-white/70">
                    Ou URL externa de download
                  </span>
                  <input
                    type="url"
                    value={downloadUrl}
                    onChange={(e) => setDownloadUrl(e.target.value)}
                    placeholder="https://github.com/usuario/repo/releases/download/v0.0.1/tvos-home.apk"
                    className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 font-mono-tabular text-xs text-white placeholder:text-white/30 focus:border-emerald-400 focus:outline-none"
                  />
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                    <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mandatory}
                        onChange={(e) => setMandatory(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      Obrigatória
                    </label>
                    <div className="flex items-center gap-2 text-xs text-white/80">
                      <span>Rollout:</span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={rolloutPercent}
                        onChange={(e) => setRolloutPercent(Number(e.target.value))}
                        className="w-24 accent-emerald-400"
                      />
                      <span className="font-mono-tabular w-9 text-right">{rolloutPercent}%</span>
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setView('list')}
                  className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/80 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-slate-200 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {submitting ? 'Enviando…' : 'Publicar Release'}
                </button>
              </div>
            </form>
          )}

          {/* VIEW 3: ANDROID APPUPDATER / OTA API INTEGRATION */}
          {view === 'api' && (
            <section className="space-y-5 rounded-2xl border border-white/12 bg-white/[0.04] p-6">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Endpoint OTA compatível com AppUpdater.java
                </h2>
                <p className="mt-1 text-xs text-white/65">
                  Os dispositivos Android TV consultam este endpoint ou diretamente o GitHub Releases gerado pelo workflow{' '}
                  <span className="font-mono-tabular text-white">.github/workflows/release.yml</span>.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-black/40 px-4 py-3">
                <code className="truncate font-mono-tabular text-xs text-emerald-300">
                  GET {otaEndpoint}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(otaEndpoint, 'endpoint')}
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white shrink-0 hover:bg-white/20"
                >
                  {copiedId === 'endpoint' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar URL
                    </>
                  )}
                </button>
              </div>

              {latestForChannel && (
                <div>
                  <div className="mb-2 text-xs font-medium text-white/60">
                    Payload JSON atual ({activeChannel}):
                  </div>
                  <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/50 p-4 font-mono-tabular text-xs leading-relaxed text-slate-200">
                    {JSON.stringify(
                      {
                        tag_name: `v${latestForChannel.version}`,
                        name: latestForChannel.title,
                        body: latestForChannel.changelog,
                        prerelease: latestForChannel.channel !== 'stable',
                        mandatory: latestForChannel.mandatory,
                        rollout_percent: latestForChannel.rolloutPercent,
                        sha256: latestForChannel.sha256,
                        assets: [
                          {
                            name: latestForChannel.fileName,
                            size: latestForChannel.fileSize,
                            browser_download_url: latestForChannel.downloadUrl.startsWith('http')
                              ? latestForChannel.downloadUrl
                              : `${window.location.origin}${latestForChannel.downloadUrl}`,
                          },
                        ],
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
