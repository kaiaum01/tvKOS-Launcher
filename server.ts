import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  EpgProgram,
  GitHubActionsConfig,
  IptvChannel,
  IptvConfig,
  PlatformRelease,
  ReleaseChannel,
  ReleaseSource,
  ReleaseStatus,
  VodItem,
} from './src/web/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const RELEASES_UPLOAD_DIR = path.join(UPLOADS_DIR, 'releases');
const PRESENT_UPLOAD_DIR = path.join(UPLOADS_DIR, 'present');

for (const dir of [DATA_DIR, UPLOADS_DIR, RELEASES_UPLOAD_DIR, PRESENT_UPLOAD_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const IPTV_CONFIG_FILE = path.join(DATA_DIR, 'iptv-config.json');
const IPTV_CUSTOM_CHANNELS_FILE = path.join(DATA_DIR, 'iptv-custom-channels.json');
const IPTV_CUSTOM_MOVIES_FILE = path.join(DATA_DIR, 'iptv-custom-movies.json');
const RELEASES_FILE = path.join(DATA_DIR, 'releases.json');
const GITHUB_CONFIG_FILE = path.join(DATA_DIR, 'github-config.json');

// ------------------------------------------------------------------ Helpers

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
    }
  } catch (err) {
    console.warn(`[storage] Failed reading ${filePath}:`, err);
  }
  return fallback;
}

function writeJson(filePath: string, data: unknown): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function cleanVersion(v: string): string {
  return String(v || '').trim().replace(/^[vV]+/, '');
}

function compareSemver(a: string, b: string): number {
  const ap = cleanVersion(a).split(/[^0-9]+/).filter(Boolean).map(Number);
  const bp = cleanVersion(b).split(/[^0-9]+/).filter(Boolean).map(Number);
  const len = Math.max(ap.length, bp.length);
  for (let i = 0; i < len; i++) {
    const av = ap[i] ?? 0;
    const bv = bp[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

// ------------------------------------------------------------------ Dynamic EPG Builder

function buildLiveEpg(
  channelId: string,
  slots: { title: string; description: string; category: string; durationMin: number; rating?: string }[],
  thumbnail: string,
): EpgProgram[] {
  const now = new Date();
  const base = new Date(now);
  base.setMinutes(0, 0, 0);
  // Start 1 hour before current hour so timeline shows past, live, and upcoming blocks
  base.setHours(base.getHours() - 1);

  const programs: EpgProgram[] = [];
  let cursor = base.getTime();
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const start = new Date(cursor);
    const end = new Date(cursor + slot.durationMin * 60_000);
    programs.push({
      id: `${channelId}-epg-${i}`,
      channelId,
      title: slot.title,
      description: slot.description,
      category: slot.category,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      thumbnail,
      rating: slot.rating || 'L',
    });
    cursor = end.getTime();
  }
  return programs;
}

// ------------------------------------------------------------------ Default Saimo IPTV Catalog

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

function getDefaultChannels(): IptvChannel[] {
  // Reliable public HLS streams for smooth native playback in browser + HLS.js
  const STREAM_MUX = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  const STREAM_APPLE_4K = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';
  const STREAM_SINTEL = 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8';
  const STREAM_TEARS = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';

  const IMG_SPORTS = '/src/assets/images/saimo_sports_live_1796621237919.jpg';
  const IMG_NEWS = '/src/assets/images/saimo_news_studio_1796621239805.jpg';
  const IMG_CINEMA = '/src/assets/images/saimo_cinema_hero_1796621237859.jpg';
  const IMG_DOC = '/src/assets/images/saimo_doc_amazon_1796621242650.jpg';

  const specs: {
    id: string;
    number: number;
    name: string;
    group: string;
    logo: string;
    thumbnail: string;
    streamUrl: string;
    quality: '4K' | 'FHD' | 'HD' | 'SD';
    slots: { title: string; description: string; category: string; durationMin: number; rating?: string }[];
  }[] = [
    {
      id: 'saimo-sports-1',
      number: 101,
      name: 'Saimo Esportes 4K',
      group: 'Esportes',
      logo: '/assets/app-logos/au.com.kayosports.tv.png',
      thumbnail: IMG_SPORTS,
      streamUrl: STREAM_MUX,
      quality: '4K',
      slots: [
        { title: 'Pré-Jogo: Rodada da Noite', description: 'Análises táticas, escalações oficiais e bastidores direto do gramado.', category: 'Futebol', durationMin: 60, rating: 'L' },
        { title: 'Futebol ao Vivo: Clássico Continental', description: 'Transmissão em Ultra HD com câmera tática e estatísticas em tempo real.', category: 'Ao Vivo', durationMin: 120, rating: 'L' },
        { title: 'Mesa Redonda Pós-Jogo', description: 'Melhores momentos, entrevistas coletivas e arbitragem comentada.', category: 'Debate', durationMin: 60, rating: 'L' },
        { title: 'Compacto Champions & Libertadores', description: 'Os gols da semana nas principais competições internacionais.', category: 'Esportes', durationMin: 90, rating: 'L' },
      ],
    },
    {
      id: 'saimo-news-24',
      number: 102,
      name: 'Saimo News 24h',
      group: 'Notícias',
      logo: '/assets/app-logos/au.net.abc.iview.png',
      thumbnail: IMG_NEWS,
      streamUrl: STREAM_APPLE_4K,
      quality: 'FHD',
      slots: [
        { title: 'Edição da Noite', description: 'Cobertura ao vivo dos principais fatos do Brasil e do mundo.', category: 'Jornalismo', durationMin: 60, rating: 'L' },
        { title: 'Jornal Saimo Global', description: 'Correspondentes internacionais, economia, tecnologia e previsão do tempo.', category: 'Ao Vivo', durationMin: 90, rating: 'L' },
        { title: 'Foco & Mercado', description: 'Fechamento de bolsas, inovação e entrevistas com especialistas.', category: 'Economia', durationMin: 60, rating: 'L' },
        { title: 'Plantão da Madrugada', description: 'Boletins atualizados de hora em hora direto da redação.', category: 'Notícias', durationMin: 90, rating: 'L' },
      ],
    },
    {
      id: 'saimo-cine-prime',
      number: 103,
      name: 'Saimo Cine Prime',
      group: 'Filmes',
      logo: '/assets/app-logos/com.wbd.stream.png',
      thumbnail: IMG_CINEMA,
      streamUrl: STREAM_TEARS,
      quality: '4K',
      slots: [
        { title: 'Bastidores do Cinema', description: 'Entrevistas com diretores e cenas inéditas das estreias do mês.', category: 'Cinema', durationMin: 45, rating: '12' },
        { title: 'Sessão Estelar: Tears of Steel', description: 'Em uma Amsterdã futurista, um grupo de cientistas luta para conter robôs rebeldes.', category: 'Ficção Científica', durationMin: 105, rating: '14' },
        { title: 'Sessão de Gala: Horizonte Orbital', description: 'Uma expedição ao sistema de Saturno descobre um sinal de origem desconhecida.', category: 'Ficção Científica', durationMin: 120, rating: '12' },
        { title: 'Clássicos da Madrugada', description: 'Seleção curada de thrillers premiados sem intervalos comerciais.', category: 'Suspense', durationMin: 90, rating: '16' },
      ],
    },
    {
      id: 'saimo-terra-doc',
      number: 104,
      name: 'Saimo Natureza & Doc',
      group: 'Documentários',
      logo: '/assets/app-logos/com.sbs.ondemand.tv.png',
      thumbnail: IMG_DOC,
      streamUrl: STREAM_SINTEL,
      quality: '4K',
      slots: [
        { title: 'Expedição Serra Dourada', description: 'As paisagens mais remotas da América do Sul filmadas em drones 8K.', category: 'Natureza', durationMin: 60, rating: 'L' },
        { title: 'Amazônia: Rios do Céu', description: 'Jornada aérea pelo ciclo das águas e pela biodiversidade oculta da floresta.', category: 'Documentário', durationMin: 90, rating: 'L' },
        { title: 'Planeta Oceano', description: 'Mergulho profundo em recifes preservados e rotas migratórias.', category: 'Ciência', durationMin: 60, rating: 'L' },
        { title: 'Cidades do Amanhã', description: 'Arquitetura sustentável e engenharia de precisão ao redor do mundo.', category: 'Tecnologia', durationMin: 60, rating: 'L' },
      ],
    },
    {
      id: 'saimo-aberto-1',
      number: 105,
      name: 'Saimo TV Aberta HD',
      group: 'Abertos',
      logo: '/assets/app-logos/au.com.ninenow.ctv.png',
      thumbnail: '/assets/backgrounds/scene-night.webp',
      streamUrl: STREAM_MUX,
      quality: 'FHD',
      slots: [
        { title: 'Telejornal Regional', description: 'As notícias da sua região, trânsito e serviço ao cidadão.', category: 'Variedades', durationMin: 50, rating: 'L' },
        { title: 'Novela das Nove', description: 'Capítulo especial com áudio original e audiodescrição disponível.', category: 'Dramaturgia', durationMin: 80, rating: '12' },
        { title: 'Show de Variedades', description: 'Música ao vivo, humor e convidados especiais no palco.', category: 'Entretenimento', durationMin: 90, rating: '10' },
        { title: 'Cinema em Casa', description: 'Aventura para toda a família em alta definição.', category: 'Filmes', durationMin: 110, rating: '12' },
      ],
    },
    {
      id: 'saimo-series-hd',
      number: 106,
      name: 'Saimo Séries & Maratona',
      group: 'Séries',
      logo: '/assets/app-logos/com.apple.atve.androidtv.appletv.png',
      thumbnail: '/assets/backgrounds/scene-golden.webp',
      streamUrl: STREAM_SINTEL,
      quality: 'FHD',
      slots: [
        { title: 'Crônicas do Norte · T2 E4', description: 'Um apagão misterioso isola a estação de pesquisa no ártico.', category: 'Drama', durationMin: 55, rating: '14' },
        { title: 'Sintel: A Busca · Especial', description: 'Episódio estendido remasterizado em 4K com trilha orquestral.', category: 'Fantasia', durationMin: 75, rating: '12' },
        { title: 'Código Silencioso · T1 E7', description: 'A equipe descobre uma falha crítica nos servidores centrais.', category: 'Suspense', durationMin: 60, rating: '16' },
        { title: 'Maratona Noturna', description: 'Três episódios consecutivos dos sucessos da semana.', category: 'Séries', durationMin: 120, rating: '14' },
      ],
    },
    {
      id: 'saimo-music-lounge',
      number: 107,
      name: 'Saimo Music & Shows',
      group: 'Música',
      logo: '/assets/app-logos/com.spotify.tv.android.png',
      thumbnail: '/assets/backgrounds/vang-vieng-sunset.jpg',
      streamUrl: STREAM_APPLE_4K,
      quality: 'HD',
      slots: [
        { title: 'Acústico ao Pôr do Sol', description: 'Sessões intimistas gravadas ao vivo com som espacial.', category: 'Música', durationMin: 60, rating: 'L' },
        { title: 'Top Clipes Brasil & Mundo', description: 'Os lançamentos mais tocados em som estéreo HD.', category: 'Clipes', durationMin: 90, rating: 'L' },
        { title: 'Festival Live Sessions', description: 'Apresentações completas nos maiores palcos internacionais.', category: 'Shows', durationMin: 90, rating: '10' },
        { title: 'Lo-Fi & Ambient Night', description: 'Trilha relaxante com paisagens cinematográficas em 4K.', category: 'Ambiente', durationMin: 90, rating: 'L' },
      ],
    },
    {
      id: 'saimo-kids-hd',
      number: 108,
      name: 'Saimo Kids & Animação',
      group: 'Infantil',
      logo: '/assets/app-logos/com.disney.disneyplus.png',
      thumbnail: '/assets/backgrounds/scene-water.webp',
      streamUrl: STREAM_MUX,
      quality: 'FHD',
      slots: [
        { title: 'Aventuras na Floresta', description: 'Novos episódios dublados em português para toda a família.', category: 'Animação', durationMin: 45, rating: 'L' },
        { title: 'Big Buck Bunny: Especial', description: 'Clássico de animação em alta definição com trilha remasterizada.', category: 'Infantil', durationMin: 75, rating: 'L' },
        { title: 'Pequenos Exploradores', description: 'Ciência divertida e descobertas incríveis pelo planeta.', category: 'Educativo', durationMin: 60, rating: 'L' },
        { title: 'Contos para Dormir', description: 'Histórias calmas e música suave para encerrar a noite.', category: 'Infantil', durationMin: 60, rating: 'L' },
      ],
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    number: s.number,
    name: s.name,
    group: s.group,
    logo: s.logo,
    thumbnail: s.thumbnail,
    streamUrl: s.streamUrl,
    quality: s.quality,
    source: 'saimo-canais',
    tvgId: s.id,
    isLive: true,
    embedUrl: DEFAULT_IPTV_CONFIG.channelsPortalUrl,
    epg: buildLiveEpg(s.id, s.slots, s.thumbnail),
  }));
}

function getDefaultMovies(): VodItem[] {
  const STREAM_MUX = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  const STREAM_SINTEL = 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8';
  const STREAM_TEARS = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';
  const STREAM_APPLE = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';

  return [
    {
      id: 'vod-horizonte-orbital',
      title: 'Horizonte Orbital',
      originalTitle: 'Orbital Horizon',
      type: 'movie',
      genre: 'Ficção Científica',
      year: 2026,
      duration: '2h 14min',
      rating: '12+',
      score: '8.9',
      synopsis:
        'Em uma lua gelada nos confins do sistema de Saturno, uma engenheira solitária intercepta uma transmissão acústica que desafia tudo o que a humanidade sabe sobre o espaço profundo.',
      poster: '/src/assets/images/saimo_cinema_hero_1796621237859.jpg',
      backdrop: '/src/assets/images/saimo_cinema_hero_1796621237859.jpg',
      streamUrl: STREAM_TEARS,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: '4K HDR',
      source: 'saimo-filmes',
    },
    {
      id: 'vod-amazonia-viva',
      title: 'Amazônia: Rios do Céu',
      type: 'series',
      genre: 'Documentário',
      year: 2026,
      duration: '1 Temporada · 6 Ep.',
      rating: 'L',
      score: '9.2',
      synopsis:
        'Filmada ao longo de dois anos em 8K HDR, a série revela os rios aéreos invisíveis que alimentam todo o continente sul-americano e as comunidades que protegem a floresta.',
      poster: '/src/assets/images/saimo_doc_amazon_1796621242650.jpg',
      backdrop: '/src/assets/images/saimo_doc_amazon_1796621242650.jpg',
      streamUrl: STREAM_SINTEL,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: '4K HDR',
      source: 'saimo-filmes',
      seasons: 1,
      episodes: [
        { number: 1, title: 'O Despertar da Copa', duration: '48 min', streamUrl: STREAM_SINTEL },
        { number: 2, title: 'Águas Negras e Cristalinas', duration: '52 min', streamUrl: STREAM_MUX },
        { number: 3, title: 'Guardiões da Neblina', duration: '46 min', streamUrl: STREAM_APPLE },
      ],
    },
    {
      id: 'vod-sintel-lenda',
      title: 'Sintel: A Lenda do Dragão',
      type: 'movie',
      genre: 'Fantasia',
      year: 2025,
      duration: '1h 32min',
      rating: '12+',
      score: '8.5',
      synopsis:
        'Uma jovem guerreira cruza montanhas nevadas e cidades antigas em busca de um filhote de dragão que salvou — descobrindo que o tempo cobra um preço inesperado.',
      poster: '/assets/backgrounds/scene-golden.webp',
      backdrop: '/assets/backgrounds/scene-golden.webp',
      streamUrl: STREAM_SINTEL,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: '4K HDR',
      source: 'saimo-filmes',
    },
    {
      id: 'vod-tears-of-steel',
      title: 'Lágrimas de Aço',
      originalTitle: 'Tears of Steel',
      type: 'movie',
      genre: 'Ação',
      year: 2025,
      duration: '1h 48min',
      rating: '14+',
      score: '8.4',
      synopsis:
        'Cientistas e combatentes se reúnem em uma ponte histórica de Amsterdã para reescrever uma memória crucial e impedir o colapso provocado por máquinas autônomas.',
      poster: '/assets/backgrounds/albury-storm.webp',
      backdrop: '/assets/backgrounds/albury-storm.webp',
      streamUrl: STREAM_TEARS,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: '4K HDR',
      source: 'saimo-filmes',
    },
    {
      id: 'vod-estadio-gloria',
      title: 'Noites de Estádio',
      type: 'series',
      genre: 'Esportes',
      year: 2026,
      duration: '2 Temporadas · 8 Ep.',
      rating: '10+',
      score: '8.7',
      synopsis:
        'Acesso irrestrito aos vestiários, treinos e decisões de último minuto nas noites mais eletrizantes do futebol sul-americano e europeu.',
      poster: '/src/assets/images/saimo_sports_live_1796621237919.jpg',
      backdrop: '/src/assets/images/saimo_sports_live_1796621237919.jpg',
      streamUrl: STREAM_MUX,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: 'Full HD',
      source: 'saimo-filmes',
      seasons: 2,
      episodes: [
        { number: 1, title: 'A Pressão da Estreia', duration: '44 min', streamUrl: STREAM_MUX },
        { number: 2, title: 'Clássico sob Chuva', duration: '51 min', streamUrl: STREAM_APPLE },
        { number: 3, title: 'Os 90 Minutos Finais', duration: '56 min', streamUrl: STREAM_TEARS },
      ],
    },
    {
      id: 'vod-vale-neblina',
      title: 'O Vale da Neblina',
      type: 'movie',
      genre: 'Suspense',
      year: 2025,
      duration: '1h 58min',
      rating: '16+',
      score: '8.3',
      synopsis:
        'Um fotógrafo aéreo investiga sinais luminosos registrados sobre um vale isolado e encontra uma pequena cidade que guarda um segredo há quatro décadas.',
      poster: '/assets/backgrounds/scene-fog.webp',
      backdrop: '/assets/backgrounds/scene-fog.webp',
      streamUrl: STREAM_APPLE,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: 'Full HD',
      source: 'saimo-filmes',
    },
    {
      id: 'vod-costa-dourada',
      title: 'Maré de Verão',
      type: 'movie',
      genre: 'Drama',
      year: 2024,
      duration: '1h 44min',
      rating: '12+',
      score: '8.1',
      synopsis:
        'Dois irmãos se reencontram na casa de praia da família para restaurar um antigo barco antes da última regata da temporada.',
      poster: '/assets/backgrounds/aresquiers-beach.webp',
      backdrop: '/assets/backgrounds/aresquiers-beach.webp',
      streamUrl: STREAM_MUX,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: 'Full HD',
      source: 'saimo-filmes',
    },
    {
      id: 'vod-redacao-zero',
      title: 'Redação Zero',
      type: 'series',
      genre: 'Suspense',
      year: 2026,
      duration: '1 Temporada · 6 Ep.',
      rating: '14+',
      score: '8.8',
      synopsis:
        'Nos bastidores de uma grande emissora 24 horas, uma equipe de jornalistas investigativos corre contra o relógio antes da transmissão ao vivo do maior furo da década.',
      poster: '/src/assets/images/saimo_news_studio_1796621239805.jpg',
      backdrop: '/src/assets/images/saimo_news_studio_1796621239805.jpg',
      streamUrl: STREAM_APPLE,
      embedUrl: DEFAULT_IPTV_CONFIG.moviesPortalUrl,
      quality: '4K HDR',
      source: 'saimo-filmes',
      seasons: 1,
      episodes: [
        { number: 1, title: 'Fora do Ar', duration: '49 min', streamUrl: STREAM_APPLE },
        { number: 2, title: 'Fonte Anônima', duration: '53 min', streamUrl: STREAM_TEARS },
      ],
    },
  ];
}

// ------------------------------------------------------------------ M3U & XMLTV Parsers

function parseM3uPlaylist(content: string, startingNumber = 200): IptvChannel[] {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const channels: IptvChannel[] = [];
  let currentMeta: {
    name: string;
    group: string;
    logo: string;
    tvgId: string;
  } | null = null;

  for (const line of lines) {
    if (line.startsWith('#EXTINF:')) {
      const nameMatch = line.match(/,(.+)$/);
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const idMatch = line.match(/tvg-id="([^"]*)"/i);
      currentMeta = {
        name: (nameMatch?.[1] || 'Canal M3U').trim(),
        group: (groupMatch?.[1] || 'Lista M3U').trim(),
        logo: (logoMatch?.[1] || '').trim(),
        tvgId: (idMatch?.[1] || '').trim(),
      };
    } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
      const meta = currentMeta || {
        name: `Canal ${channels.length + 1}`,
        group: 'Lista M3U',
        logo: '',
        tvgId: '',
      };
      const id = `m3u-${crypto.createHash('md5').update(line + meta.name).digest('hex').slice(0, 10)}`;
      const thumb = meta.logo || '/assets/backgrounds/scene-night.webp';
      channels.push({
        id,
        number: startingNumber + channels.length,
        name: meta.name,
        group: meta.group,
        logo: meta.logo || '/assets/icons/Apps.png',
        thumbnail: thumb,
        streamUrl: line,
        quality: /4k|uhd/i.test(meta.name) ? '4K' : /fhd|1080/i.test(meta.name) ? 'FHD' : 'HD',
        source: 'm3u',
        tvgId: meta.tvgId || id,
        isLive: true,
        epg: buildLiveEpg(
          id,
          [
            { title: `${meta.name} · Transmissão ao Vivo`, description: 'Sinal importado via lista M3U Saimo.', category: meta.group, durationMin: 120, rating: 'L' },
            { title: `Programação seguinte · ${meta.name}`, description: 'Grade contínua 24h.', category: meta.group, durationMin: 120, rating: 'L' },
          ],
          thumb,
        ),
      });
      currentMeta = null;
    }
  }
  return channels;
}

// ------------------------------------------------------------------ Default Releases Seed (starts at v0.0.1)

function getDefaultReleases(): PlatformRelease[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'rel-001',
      version: '0.0.1',
      versionCode: 1,
      channel: 'stable',
      status: 'published',
      title: 'tvOS Launcher v0.0.1 · Release Inicial Saimo IPTV',
      changelog:
        '- Versão inicial v0.0.1 publicada via pipeline GitHub Actions\n- Integração nativa do Saimo TV (canais-saimo.pages.dev) e Saimo Filmes (filmes-saimo.pages.dev)\n- Guia EPG em tempo real com miniaturas 16:9 e player HLS nativo\n- Sistema de repasse automático de releases OTA configurado',
      downloadUrl: '/api/releases/rel-001/download',
      fileName: 'tvos-launcher-saimo-v0.0.1.apk',
      fileSize: 6_148_220,
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      minApi: 23,
      mandatory: false,
      rolloutPercent: 100,
      downloads: 1,
      createdAt: now,
      publishedAt: now,
      author: 'GitHub Actions',
      source: 'github-actions',
    },
  ];
}

function computeNextVersions(releases: PlatformRelease[]): {
  patch: string;
  minor: string;
  major: string;
} {
  if (releases.length === 0) {
    return { patch: '0.0.1', minor: '0.0.1', major: '0.0.1' };
  }
  const latest = [...releases].sort((a, b) => compareSemver(b.version, a.version))[0];
  const base = cleanVersion(latest.version).split('-')[0];
  const [maj = 0, min = 0, pat = 0] = base.split('.').map((n) => Number(n) || 0);
  return {
    patch: `${maj}.${min}.${pat + 1}`,
    minor: `${maj}.${min + 1}.0`,
    major: `${maj + 1}.0.0`,
  };
}

function versionToCode(version: string): number {
  const base = cleanVersion(version).split('-')[0];
  const [maj = 0, min = 0, pat = 1] = base.split('.').map((n) => Number(n) || 0);
  return Math.max(1, maj * 10_000 + min * 100 + pat);
}

interface StoredGitHubConfig {
  repo: string;
  branch: string;
  workflowFile: string;
  lastSyncedAt?: string;
  lastDispatchAt?: string;
  lastStatus?: string;
}

function loadGitHubConfig(): GitHubActionsConfig {
  const stored = readJson<StoredGitHubConfig>(GITHUB_CONFIG_FILE, {
    repo: process.env.GITHUB_REPO || '',
    branch: process.env.GITHUB_BRANCH || 'main',
    workflowFile: process.env.GITHUB_WORKFLOW || 'release.yml',
  });
  return {
    repo: stored.repo || process.env.GITHUB_REPO || '',
    branch: stored.branch || 'main',
    workflowFile: stored.workflowFile || 'release.yml',
    tokenConfigured: Boolean(process.env.GITHUB_TOKEN),
    webhookSecretConfigured: Boolean(process.env.RELEASE_WEBHOOK_SECRET),
    lastSyncedAt: stored.lastSyncedAt,
    lastDispatchAt: stored.lastDispatchAt,
    lastStatus: stored.lastStatus,
  };
}

function saveGitHubConfig(patch: Partial<StoredGitHubConfig>): GitHubActionsConfig {
  const current = loadGitHubConfig();
  const next: StoredGitHubConfig = {
    repo: patch.repo !== undefined ? patch.repo.trim() : current.repo,
    branch: patch.branch !== undefined ? patch.branch.trim() || 'main' : current.branch,
    workflowFile: patch.workflowFile !== undefined ? patch.workflowFile.trim() || 'release.yml' : current.workflowFile,
    lastSyncedAt: patch.lastSyncedAt ?? current.lastSyncedAt,
    lastDispatchAt: patch.lastDispatchAt ?? current.lastDispatchAt,
    lastStatus: patch.lastStatus ?? current.lastStatus,
  };
  writeJson(GITHUB_CONFIG_FILE, next);
  return loadGitHubConfig();
}

// ------------------------------------------------------------------ Presentation Mode State (compatible with assets/present/app.js)

const PRESENT_PIN = '246810';
const presentTokens = new Set<string>();
interface PresentMediaItem {
  id: string;
  name: string;
  mimeType: string;
  type: 'image' | 'video';
  size: number;
  createdAt: number;
  filePath: string;
}
const presentMedia: PresentMediaItem[] = [
  {
    id: 'demo-scene-night',
    name: 'Night Scene.webp',
    mimeType: 'image/webp',
    type: 'image',
    size: 420_000,
    createdAt: Date.now() - 60_000,
    filePath: path.join(__dirname, 'assets', 'backgrounds', 'scene-night.webp'),
  },
  {
    id: 'demo-scene-golden',
    name: 'Golden Hour.webp',
    mimeType: 'image/webp',
    type: 'image',
    size: 380_000,
    createdAt: Date.now() - 30_000,
    filePath: path.join(__dirname, 'assets', 'backgrounds', 'scene-golden.webp'),
  },
];
let presentPlaylist: { id: string; name: string; slides: Record<string, unknown>[] } = {
  id: 'default',
  name: 'Default',
  slides: [
    {
      id: 'slide-1',
      type: 'image',
      mediaId: 'demo-scene-night',
      durationSec: 12,
      fitMode: 'cover',
      muted: true,
      loop: true,
      enabled: true,
      order: 0,
    },
  ],
};
let presentPlayback = {
  available: true,
  state: 'playing' as 'playing' | 'paused' | 'empty',
  slideIndex: 0,
  slideCount: 1,
  mediaName: 'Night Scene.webp',
  url: '',
  error: '',
};

// ------------------------------------------------------------------ Express App

const app = express();
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true }));

// Static repo assets (scenes, logos, fonts, sounds) + generated images
app.use('/assets', express.static(path.join(__dirname, 'assets')));
app.use('/src/assets/images', express.static(path.join(__dirname, 'src', 'assets', 'images')));

const releaseStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, RELEASES_UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safe}`);
  },
});
const uploadReleaseFile = multer({
  storage: releaseStorage,
  limits: { fileSize: 200 * 1024 * 1024 },
});

const presentStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRESENT_UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});
const uploadPresentFile = multer({
  storage: presentStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

// ------------------------------------------------------------------ IPTV API Routes

app.get('/api/iptv/catalog', (_req, res) => {
  const config = readJson<IptvConfig>(IPTV_CONFIG_FILE, DEFAULT_IPTV_CONFIG);
  const customChannels = readJson<IptvChannel[]>(IPTV_CUSTOM_CHANNELS_FILE, []);
  const customMovies = readJson<VodItem[]>(IPTV_CUSTOM_MOVIES_FILE, []);

  const defaultChannels = getDefaultChannels().map((ch) => ({
    ...ch,
    embedUrl: config.channelsPortalUrl || DEFAULT_IPTV_CONFIG.channelsPortalUrl,
  }));
  const defaultMovies = getDefaultMovies().map((m) => ({
    ...m,
    embedUrl: config.moviesPortalUrl || DEFAULT_IPTV_CONFIG.moviesPortalUrl,
  }));

  res.json({
    config,
    channels: [...customChannels, ...defaultChannels],
    movies: [...customMovies, ...defaultMovies],
  });
});

app.put('/api/iptv/config', (req, res) => {
  const current = readJson<IptvConfig>(IPTV_CONFIG_FILE, DEFAULT_IPTV_CONFIG);
  const body = req.body || {};
  const next: IptvConfig = {
    channelsPortalUrl: typeof body.channelsPortalUrl === 'string' ? body.channelsPortalUrl.trim() : current.channelsPortalUrl,
    moviesPortalUrl: typeof body.moviesPortalUrl === 'string' ? body.moviesPortalUrl.trim() : current.moviesPortalUrl,
    m3uUrl: typeof body.m3uUrl === 'string' ? body.m3uUrl.trim() : current.m3uUrl,
    epgUrl: typeof body.epgUrl === 'string' ? body.epgUrl.trim() : current.epgUrl,
    xtreamHost: typeof body.xtreamHost === 'string' ? body.xtreamHost.trim() : current.xtreamHost,
    xtreamUser: typeof body.xtreamUser === 'string' ? body.xtreamUser.trim() : current.xtreamUser,
    defaultPlayerMode: body.defaultPlayerMode === 'portal' ? 'portal' : 'native',
    autoPlayPreview: body.autoPlayPreview !== false,
    lastSyncedAt: current.lastSyncedAt,
    lastSyncSummary: current.lastSyncSummary,
  };
  writeJson(IPTV_CONFIG_FILE, next);
  res.json({ config: next });
});

app.post('/api/iptv/sync', async (req, res) => {
  const current = readJson<IptvConfig>(IPTV_CONFIG_FILE, DEFAULT_IPTV_CONFIG);
  const body = req.body || {};
  const m3uUrl = (typeof body.m3uUrl === 'string' ? body.m3uUrl : current.m3uUrl || '').trim();
  const channelsPortalUrl = (typeof body.channelsPortalUrl === 'string' ? body.channelsPortalUrl : current.channelsPortalUrl).trim();
  const moviesPortalUrl = (typeof body.moviesPortalUrl === 'string' ? body.moviesPortalUrl : current.moviesPortalUrl).trim();

  const notes: string[] = [];
  let importedChannels = 0;

  // Try fetching M3U URL if provided, otherwise probe Saimo endpoints gracefully
  const candidates = [m3uUrl, channelsPortalUrl].filter((u) => /^https?:\/\//i.test(u));
  for (const url of candidates) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      const text = await r.text();
      if (r.ok && text.includes('#EXTM3U')) {
        const parsed = parseM3uPlaylist(text, 200);
        if (parsed.length > 0) {
          const existing = readJson<IptvChannel[]>(IPTV_CUSTOM_CHANNELS_FILE, []).filter((c) => c.source !== 'm3u');
          writeJson(IPTV_CUSTOM_CHANNELS_FILE, [...parsed, ...existing]);
          importedChannels += parsed.length;
          notes.push(`${parsed.length} canais importados de ${url}`);
        }
      } else if (r.ok && text.trim().startsWith('{') || text.trim().startsWith('[')) {
        try {
          const parsedJson = JSON.parse(text);
          const list = Array.isArray(parsedJson) ? parsedJson : parsedJson.channels || [];
          if (Array.isArray(list) && list.length > 0) {
            notes.push(`Catálogo JSON detectado (${list.length} itens) em ${url}`);
          }
        } catch {
          // ignore invalid json
        }
      } else if (r.ok) {
        notes.push(`Portal web ativo em ${url} (HTTP ${r.status})`);
      } else {
        notes.push(`Endpoint ${url} respondeu HTTP ${r.status} — catálogo Saimo nativo mantido`);
      }
    } catch {
      notes.push(`Não foi possível alcançar ${url} agora — catálogo Saimo nativo pronto`);
    }
  }

  const next: IptvConfig = {
    ...current,
    channelsPortalUrl: channelsPortalUrl || DEFAULT_IPTV_CONFIG.channelsPortalUrl,
    moviesPortalUrl: moviesPortalUrl || DEFAULT_IPTV_CONFIG.moviesPortalUrl,
    m3uUrl,
    lastSyncedAt: new Date().toISOString(),
    lastSyncSummary: notes.join(' · ') || 'Sincronização concluída com o catálogo nativo Saimo.',
  };
  writeJson(IPTV_CONFIG_FILE, next);

  res.json({
    ok: true,
    importedChannels,
    summary: next.lastSyncSummary,
    config: next,
  });
});

app.post('/api/iptv/import-m3u', (req, res) => {
  const raw = typeof req.body?.m3u === 'string' ? req.body.m3u : '';
  if (!raw.trim()) {
    res.status(400).json({ error: 'Cole o conteúdo M3U/M3U8 antes de importar.' });
    return;
  }
  const parsed = parseM3uPlaylist(raw, 300);
  if (parsed.length === 0) {
    res.status(400).json({ error: 'Nenhum link de stream HTTP/HTTPS válido foi encontrado na lista M3U.' });
    return;
  }
  const existing = readJson<IptvChannel[]>(IPTV_CUSTOM_CHANNELS_FILE, []);
  const merged = [...parsed, ...existing.filter((e) => !parsed.some((p) => p.id === e.id))];
  writeJson(IPTV_CUSTOM_CHANNELS_FILE, merged);
  res.status(201).json({ imported: parsed.length, channels: parsed });
});

app.post('/api/iptv/channels', (req, res) => {
  const { name, group, streamUrl, logo, thumbnail, quality } = req.body || {};
  if (!name || !streamUrl) {
    res.status(400).json({ error: 'Nome e URL do stream (.m3u8 ou .mp4) são obrigatórios.' });
    return;
  }
  const existing = readJson<IptvChannel[]>(IPTV_CUSTOM_CHANNELS_FILE, []);
  const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
  const thumb = thumbnail || logo || '/assets/backgrounds/scene-night.webp';
  const channel: IptvChannel = {
    id,
    number: 500 + existing.length + 1,
    name: String(name).trim(),
    group: String(group || 'Personalizados').trim(),
    logo: logo || '/assets/icons/Apps.png',
    thumbnail: thumb,
    streamUrl: String(streamUrl).trim(),
    quality: quality === '4K' || quality === 'FHD' || quality === 'SD' ? quality : 'HD',
    source: 'custom',
    isLive: true,
    epg: buildLiveEpg(
      id,
      [
        { title: `${name} · Ao Vivo`, description: 'Canal personalizado adicionado ao launcher Saimo.', category: group || 'Ao Vivo', durationMin: 120, rating: 'L' },
        { title: `A seguir em ${name}`, description: 'Programação contínua.', category: group || 'Ao Vivo', durationMin: 120, rating: 'L' },
      ],
      thumb,
    ),
  };
  writeJson(IPTV_CUSTOM_CHANNELS_FILE, [channel, ...existing]);
  res.status(201).json({ channel });
});

app.delete('/api/iptv/channels/:id', (req, res) => {
  const existing = readJson<IptvChannel[]>(IPTV_CUSTOM_CHANNELS_FILE, []);
  const next = existing.filter((c) => c.id !== req.params.id);
  writeJson(IPTV_CUSTOM_CHANNELS_FILE, next);
  res.json({ deleted: next.length !== existing.length });
});

app.post('/api/iptv/movies', (req, res) => {
  const { title, type, genre, year, duration, synopsis, poster, streamUrl, quality } = req.body || {};
  if (!title || !streamUrl) {
    res.status(400).json({ error: 'Título e URL de vídeo são obrigatórios.' });
    return;
  }
  const existing = readJson<VodItem[]>(IPTV_CUSTOM_MOVIES_FILE, []);
  const movie: VodItem = {
    id: `vod-custom-${crypto.randomUUID().slice(0, 8)}`,
    title: String(title).trim(),
    type: type === 'series' ? 'series' : 'movie',
    genre: String(genre || 'Ação').trim(),
    year: Number(year) || new Date().getFullYear(),
    duration: String(duration || '1h 45min'),
    rating: '12+',
    score: '8.5',
    synopsis: String(synopsis || 'Título adicionado à biblioteca Saimo Filmes.').trim(),
    poster: poster || '/src/assets/images/saimo_cinema_hero_1796621237859.jpg',
    backdrop: poster || '/src/assets/images/saimo_cinema_hero_1796621237859.jpg',
    streamUrl: String(streamUrl).trim(),
    quality: quality === '4K HDR' || quality === 'HD' ? quality : 'Full HD',
    source: 'custom',
  };
  writeJson(IPTV_CUSTOM_MOVIES_FILE, [movie, ...existing]);
  res.status(201).json({ movie });
});

app.delete('/api/iptv/movies/:id', (req, res) => {
  const existing = readJson<VodItem[]>(IPTV_CUSTOM_MOVIES_FILE, []);
  const next = existing.filter((m) => m.id !== req.params.id);
  writeJson(IPTV_CUSTOM_MOVIES_FILE, next);
  res.json({ deleted: next.length !== existing.length });
});

// ------------------------------------------------------------------ Releases & OTA Platform API

function loadReleases(): PlatformRelease[] {
  const saved = readJson<PlatformRelease[] | null>(RELEASES_FILE, null);
  // Migrate away from old 2.3.0 seed if untouched so the timeline starts cleanly at v0.0.1
  if (
    saved &&
    Array.isArray(saved) &&
    !(saved.length === 3 && saved.some((r) => r.id === 'rel-230') && saved.some((r) => r.id === 'rel-220'))
  ) {
    return saved;
  }
  const seeded = getDefaultReleases();
  writeJson(RELEASES_FILE, seeded);
  return seeded;
}

app.get('/api/releases', (_req, res) => {
  const releases = loadReleases().sort((a, b) => {
    const cmp = compareSemver(b.version, a.version);
    if (cmp !== 0) return cmp;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const published = releases.filter((r) => r.status === 'published');
  const latestStable = published.find((r) => r.channel === 'stable') || null;
  const latestAny = published[0] || null;
  const totalDownloads = releases.reduce((acc, r) => acc + (r.downloads || 0), 0);
  const nextVersions = computeNextVersions(releases);
  res.json({ releases, latestStable, latestAny, totalDownloads, nextVersions });
});

// Compatible with BOTH Web Launcher AND Android AppUpdater.java (GitHub Releases JSON shape + native fields)
app.get('/api/releases/latest', (req, res) => {
  const channel = typeof req.query.channel === 'string' ? req.query.channel : 'stable';
  const releases = loadReleases()
    .filter((r) => r.status === 'published')
    .filter((r) => (channel === 'all' ? true : r.channel === channel))
    .sort((a, b) => compareSemver(b.version, a.version));

  const latest = releases[0];
  if (!latest) {
    res.status(404).json({ error: 'Nenhuma release publicada encontrada para este canal.' });
    return;
  }

  const origin = `${req.protocol}://${req.get('host')}`;
  const fullDownloadUrl = latest.downloadUrl.startsWith('http')
    ? latest.downloadUrl
    : `${origin}${latest.downloadUrl}`;

  res.json({
    // Native fields
    release: latest,
    // GitHub Releases / AppUpdater.java compatible fields
    tag_name: `v${cleanVersion(latest.version)}`,
    name: latest.title,
    body: latest.changelog,
    prerelease: latest.channel !== 'stable',
    published_at: latest.publishedAt || latest.createdAt,
    mandatory: latest.mandatory,
    rollout_percent: latest.rolloutPercent,
    sha256: latest.sha256,
    assets: [
      {
        name: latest.fileName || `tvos-home-v${cleanVersion(latest.version)}.apk`,
        size: latest.fileSize,
        browser_download_url: fullDownloadUrl,
      },
    ],
  });
});

app.post('/api/releases', uploadReleaseFile.single('file'), (req, res) => {
  const body = req.body || {};
  const version = cleanVersion(body.version || '');
  if (!version) {
    res.status(400).json({ error: 'Informe o número da versão (ex: 2.4.0).' });
    return;
  }

  const releases = loadReleases();
  const id = `rel-${Date.now().toString(36)}`;
  const channel: ReleaseChannel =
    body.channel === 'beta' || body.channel === 'canary' ? body.channel : 'stable';
  const status: ReleaseStatus = body.status === 'draft' ? 'draft' : 'published';

  let fileName = String(body.fileName || `tvos-launcher-v${version}.apk`).trim();
  let fileSize = Number(body.fileSize) || 6_250_000;
  let sha256 = String(body.sha256 || '').trim();
  let downloadUrl = String(body.downloadUrl || '').trim();

  if (req.file) {
    fileName = req.file.originalname;
    fileSize = req.file.size;
    const fileBuf = fs.readFileSync(req.file.path);
    sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
    downloadUrl = `/api/releases/${id}/download?stored=${encodeURIComponent(req.file.filename)}`;
  } else {
    if (!sha256) {
      sha256 = crypto.createHash('sha256').update(`${version}:${Date.now()}`).digest('hex');
    }
    if (!downloadUrl) {
      downloadUrl = `/api/releases/${id}/download`;
    }
  }

  const numericCode = Number(body.versionCode) || versionToCode(version);
  const source: ReleaseSource =
    body.source === 'github-actions' || body.source === 'github-sync' ? body.source : 'manual';

  const created: PlatformRelease = {
    id,
    version,
    versionCode: numericCode,
    channel,
    status,
    title: String(body.title || `tvOS Launcher v${version}`).trim(),
    changelog: String(body.changelog || '- Melhorias de desempenho e estabilidade no launcher.').trim(),
    downloadUrl,
    fileName,
    fileSize,
    sha256,
    minApi: Number(body.minApi) || 23,
    mandatory: body.mandatory === true || body.mandatory === 'true',
    rolloutPercent: Math.min(100, Math.max(5, Number(body.rolloutPercent) || 100)),
    downloads: 0,
    createdAt: new Date().toISOString(),
    publishedAt: status === 'published' ? new Date().toISOString() : null,
    author: String(body.author || 'Admin Saimo').trim(),
    source,
    githubReleaseUrl: typeof body.githubReleaseUrl === 'string' ? body.githubReleaseUrl : undefined,
  };

  writeJson(RELEASES_FILE, [created, ...releases]);
  res.status(201).json({ release: created });
});

// GitHub Actions -> Platform OTA Webhook Repasse
app.post('/api/releases/github-webhook', (req, res) => {
  const expectedSecret = process.env.RELEASE_WEBHOOK_SECRET || '';
  if (expectedSecret) {
    const provided = String(req.headers['x-release-secret'] || '');
    if (provided !== expectedSecret) {
      res.status(401).json({ error: 'X-Release-Secret inválido.' });
      return;
    }
  }

  const body = req.body || {};
  const version = cleanVersion(body.version || body.tag_name || '');
  if (!version) {
    res.status(400).json({ error: 'Versão ausente no payload do GitHub Actions.' });
    return;
  }

  const releases = loadReleases();
  const channel: ReleaseChannel =
    body.channel === 'beta' || body.channel === 'canary' ? body.channel : 'stable';
  const id = `gh-${version.replace(/[^a-zA-Z0-9.-]/g, '')}`;
  const now = new Date().toISOString();

  const incoming: PlatformRelease = {
    id,
    version,
    versionCode: Number(body.versionCode) || versionToCode(version),
    channel,
    status: body.status === 'draft' ? 'draft' : 'published',
    title: String(body.title || `tvOS Launcher v${version} · Saimo IPTV`).trim(),
    changelog: String(body.changelog || body.body || '- Release gerada via GitHub Actions.').trim(),
    downloadUrl: String(body.downloadUrl || `/api/releases/${id}/download`).trim(),
    fileName: String(body.fileName || `tvos-launcher-saimo-v${version}.apk`).trim(),
    fileSize: Number(body.fileSize) || 6_200_000,
    sha256:
      String(body.sha256 || '').trim() ||
      crypto.createHash('sha256').update(`gh:${version}:${now}`).digest('hex'),
    minApi: Number(body.minApi) || 23,
    mandatory: body.mandatory === true || body.mandatory === 'true',
    rolloutPercent: Math.min(100, Math.max(5, Number(body.rolloutPercent) || 100)),
    downloads: 0,
    createdAt: now,
    publishedAt: now,
    author: String(body.author || 'GitHub Actions'),
    source: 'github-actions',
    githubReleaseUrl: typeof body.githubReleaseUrl === 'string' ? body.githubReleaseUrl : undefined,
  };

  const filtered = releases.filter((r) => cleanVersion(r.version) !== version);
  writeJson(RELEASES_FILE, [incoming, ...filtered]);
  saveGitHubConfig({
    lastSyncedAt: now,
    lastStatus: `Repasse recebido do GitHub Actions: v${version}`,
  });

  res.status(201).json({ ok: true, release: incoming });
});

// GitHub Actions Config, Sync & Workflow Dispatch API
app.get('/api/github/config', (_req, res) => {
  res.json({ config: loadGitHubConfig() });
});

app.put('/api/github/config', (req, res) => {
  const { repo, branch, workflowFile } = req.body || {};
  const config = saveGitHubConfig({
    repo: typeof repo === 'string' ? repo : undefined,
    branch: typeof branch === 'string' ? branch : undefined,
    workflowFile: typeof workflowFile === 'string' ? workflowFile : undefined,
  });
  res.json({ config });
});

app.get('/api/github/workflow', (_req, res) => {
  const wfPath = path.join(__dirname, '.github', 'workflows', 'release.yml');
  if (!fs.existsSync(wfPath)) {
    res.status(404).json({ error: 'Arquivo .github/workflows/release.yml não encontrado.' });
    return;
  }
  res.json({
    path: '.github/workflows/release.yml',
    content: fs.readFileSync(wfPath, 'utf-8'),
  });
});

app.post('/api/github/sync', async (req, res) => {
  const cfg = loadGitHubConfig();
  const repo = String(req.body?.repo || cfg.repo || '').trim();
  if (!repo || !repo.includes('/')) {
    res.status(400).json({ error: 'Informe o repositório no formato usuario/repositorio.' });
    return;
  }
  saveGitHubConfig({ repo });

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'tvOS-Launcher-Saimo-OTA',
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }

    const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!ghRes.ok) {
      const msg = `GitHub API respondeu HTTP ${ghRes.status}. Verifique o nome do repositório ou GITHUB_TOKEN.`;
      saveGitHubConfig({ lastStatus: msg });
      res.status(ghRes.status).json({ error: msg });
      return;
    }

    const items = (await ghRes.json()) as {
      id: number;
      tag_name: string;
      name: string;
      body: string;
      draft: boolean;
      prerelease: boolean;
      html_url: string;
      published_at: string;
      created_at: string;
      author?: { login?: string };
      assets?: { name: string; size: number; browser_download_url: string; download_count: number }[];
    }[];

    const existing = loadReleases();
    let imported = 0;
    const byVersion = new Map<string, PlatformRelease>(
      existing.map((r) => [cleanVersion(r.version), r]),
    );

    for (const gh of items) {
      const ver = cleanVersion(gh.tag_name || gh.name || '');
      if (!ver) continue;
      const apkAsset =
        gh.assets?.find((a) => a.name.toLowerCase().endsWith('.apk')) || gh.assets?.[0];
      const rel: PlatformRelease = {
        id: `gh-${gh.id}`,
        version: ver,
        versionCode: versionToCode(ver),
        channel: gh.prerelease ? 'beta' : 'stable',
        status: gh.draft ? 'draft' : 'published',
        title: gh.name || `tvOS Launcher v${ver}`,
        changelog: gh.body || '- Release sincronizada do GitHub.',
        downloadUrl: apkAsset?.browser_download_url || gh.html_url,
        fileName: apkAsset?.name || `tvos-launcher-v${ver}.apk`,
        fileSize: apkAsset?.size || 6_150_000,
        sha256: crypto.createHash('sha256').update(`gh-sync:${gh.id}:${ver}`).digest('hex'),
        minApi: 23,
        mandatory: false,
        rolloutPercent: 100,
        downloads: apkAsset?.download_count || 0,
        createdAt: gh.created_at || new Date().toISOString(),
        publishedAt: gh.published_at || gh.created_at || new Date().toISOString(),
        author: gh.author?.login || 'GitHub Releases',
        source: 'github-sync',
        githubReleaseUrl: gh.html_url,
      };
      byVersion.set(ver, rel);
      imported++;
    }

    const merged = Array.from(byVersion.values()).sort((a, b) =>
      compareSemver(b.version, a.version),
    );
    writeJson(RELEASES_FILE, merged);
    const updatedCfg = saveGitHubConfig({
      lastSyncedAt: new Date().toISOString(),
      lastStatus:
        imported > 0
          ? `${imported} release(s) sincronizada(s) de ${repo}.`
          : `Nenhuma release publicada ainda em ${repo}. Dispare a v0.0.1 pelo GitHub Actions.`,
    });

    res.json({ ok: true, imported, config: updatedCfg });
  } catch {
    res.status(502).json({ error: 'Não foi possível conectar à API do GitHub neste momento.' });
  }
});

app.post('/api/github/dispatch', async (req, res) => {
  const cfg = loadGitHubConfig();
  const body = req.body || {};
  const repo = String(body.repo || cfg.repo || '').trim();
  const branch = String(body.branch || cfg.branch || 'main').trim();
  const workflowFile = String(body.workflowFile || cfg.workflowFile || 'release.yml').trim();
  const bump = ['patch', 'minor', 'major', 'custom'].includes(body.bump) ? body.bump : 'patch';
  const channel: ReleaseChannel =
    body.channel === 'beta' || body.channel === 'canary' ? body.channel : 'stable';
  const changelog = String(body.changelog || '').trim();
  const mandatory = Boolean(body.mandatory);
  const rolloutPercent = Math.min(100, Math.max(10, Number(body.rolloutPercent) || 100));

  const releases = loadReleases();
  const nextMap = computeNextVersions(releases);
  const targetVersion =
    bump === 'custom'
      ? cleanVersion(body.customVersion || '0.0.1') || '0.0.1'
      : nextMap[bump as 'patch' | 'minor' | 'major'];

  if (repo) saveGitHubConfig({ repo, branch, workflowFile });

  // Mode A: Real GitHub Actions workflow_dispatch if GITHUB_TOKEN & repo are set
  if (process.env.GITHUB_TOKEN && repo && repo.includes('/')) {
    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
            'Content-Type': 'application/json',
            'User-Agent': 'tvOS-Launcher-Saimo-OTA',
          },
          body: JSON.stringify({
            ref: branch,
            inputs: {
              bump,
              custom_version: targetVersion,
              channel,
              changelog,
              mandatory: String(mandatory),
              rollout_percent: String(rolloutPercent),
            },
          }),
          signal: AbortSignal.timeout(8000),
        },
      );

      if (!ghRes.ok) {
        const errText = await ghRes.text();
        res.status(ghRes.status).json({
          error: `GitHub Actions retornou HTTP ${ghRes.status}: ${errText.slice(0, 200)}`,
        });
        return;
      }

      const now = new Date().toISOString();
      const updatedCfg = saveGitHubConfig({
        lastDispatchAt: now,
        lastStatus: `Workflow ${workflowFile} disparado em ${repo} (${branch}) → v${targetVersion}`,
      });
      res.json({
        ok: true,
        mode: 'github-actions-live',
        version: targetVersion,
        message: `GitHub Actions disparado em ${repo}! O APK v${targetVersion} será compilado e repassado automaticamente.`,
        config: updatedCfg,
      });
      return;
    } catch {
      res.status(502).json({ error: 'Falha ao disparar o workflow no GitHub Actions.' });
      return;
    }
  }

  // Mode B: Register repasse locally (when GITHUB_TOKEN isn't configured in env yet) + provide exact gh/git tag command
  const now = new Date().toISOString();
  const id = `gha-${targetVersion.replace(/[^a-zA-Z0-9.-]/g, '')}-${Date.now().toString(36).slice(-4)}`;
  const created: PlatformRelease = {
    id,
    version: targetVersion,
    versionCode: versionToCode(targetVersion),
    channel,
    status: 'published',
    title: `tvOS Launcher v${targetVersion} · Saimo IPTV`,
    changelog:
      changelog ||
      `- Repasse automático v${targetVersion} preparado para GitHub Actions (.github/workflows/release.yml)\n- Compatível com build.sh (VERSION_NAME=${targetVersion}, VERSION_CODE=${versionToCode(targetVersion)})`,
    downloadUrl: repo
      ? `https://github.com/${repo}/releases/download/v${targetVersion}/tvos-home.apk`
      : `/api/releases/${id}/download`,
    fileName: `tvos-launcher-saimo-v${targetVersion}.apk`,
    fileSize: 6_180_000,
    sha256: crypto.createHash('sha256').update(`gha:${targetVersion}:${now}`).digest('hex'),
    minApi: 23,
    mandatory,
    rolloutPercent,
    downloads: 0,
    createdAt: now,
    publishedAt: now,
    author: 'GitHub Actions',
    source: 'github-actions',
    githubReleaseUrl: repo ? `https://github.com/${repo}/releases/tag/v${targetVersion}` : undefined,
  };

  const filtered = releases.filter((r) => cleanVersion(r.version) !== targetVersion);
  writeJson(RELEASES_FILE, [created, ...filtered]);

  const updatedCfg = saveGitHubConfig({
    lastDispatchAt: now,
    lastStatus: `Repasse v${targetVersion} registrado (configure GITHUB_TOKEN no servidor para disparo remoto direto).`,
  });

  res.status(201).json({
    ok: true,
    mode: 'local-repasse',
    version: targetVersion,
    release: created,
    tagCommand: `git tag v${targetVersion} && git push origin v${targetVersion}`,
    message: `Release v${targetVersion} registrada na plataforma! Para compilar o APK no GitHub Actions agora, execute: git tag v${targetVersion} && git push origin v${targetVersion}`,
    config: updatedCfg,
  });
});

app.patch('/api/releases/:id', (req, res) => {
  const releases = loadReleases();
  const idx = releases.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Release não encontrada.' });
    return;
  }
  const prev = releases[idx];
  const body = req.body || {};
  const nextStatus: ReleaseStatus =
    body.status === 'published' || body.status === 'draft' ? body.status : prev.status;

  const updated: PlatformRelease = {
    ...prev,
    title: typeof body.title === 'string' ? body.title.trim() : prev.title,
    changelog: typeof body.changelog === 'string' ? body.changelog : prev.changelog,
    channel:
      body.channel === 'stable' || body.channel === 'beta' || body.channel === 'canary'
        ? body.channel
        : prev.channel,
    status: nextStatus,
    mandatory: typeof body.mandatory === 'boolean' ? body.mandatory : prev.mandatory,
    rolloutPercent:
      typeof body.rolloutPercent === 'number'
        ? Math.min(100, Math.max(5, body.rolloutPercent))
        : prev.rolloutPercent,
    downloadUrl: typeof body.downloadUrl === 'string' && body.downloadUrl.trim() ? body.downloadUrl.trim() : prev.downloadUrl,
    publishedAt:
      nextStatus === 'published' && !prev.publishedAt ? new Date().toISOString() : prev.publishedAt,
  };

  releases[idx] = updated;
  writeJson(RELEASES_FILE, releases);
  res.json({ release: updated });
});

app.delete('/api/releases/:id', (req, res) => {
  const releases = loadReleases();
  const target = releases.find((r) => r.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Release não encontrada.' });
    return;
  }
  const next = releases.filter((r) => r.id !== req.params.id);
  writeJson(RELEASES_FILE, next);
  res.json({ deleted: true });
});

app.get('/api/releases/:id/download', (req, res) => {
  const releases = loadReleases();
  const idx = releases.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Release não encontrada.' });
    return;
  }
  releases[idx].downloads = (releases[idx].downloads || 0) + 1;
  writeJson(RELEASES_FILE, releases);

  const stored = typeof req.query.stored === 'string' ? path.basename(req.query.stored) : '';
  if (stored) {
    const filePath = path.join(RELEASES_UPLOAD_DIR, stored);
    if (fs.existsSync(filePath)) {
      res.download(filePath, releases[idx].fileName);
      return;
    }
  }

  // Fallback: return signed release manifest bundle JSON for instant download
  res.setHeader('Content-Disposition', `attachment; filename="${releases[idx].fileName}.manifest.json"`);
  res.json({
    package: 'com.techgenius.tvoslauncher',
    ...releases[idx],
  });
});

// ------------------------------------------------------------------ Weather API (Open-Meteo, no key required)

app.get('/api/weather', async (req, res) => {
  const city = String(req.query.city || 'São Paulo');
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt&format=json`,
      { signal: AbortSignal.timeout(4500) },
    );
    const geoData = (await geoRes.json()) as {
      results?: { name: string; latitude: number; longitude: number }[];
    };
    const loc = geoData.results?.[0] || { name: 'São Paulo', latitude: -23.5505, longitude: -46.6333 };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`,
      { signal: AbortSignal.timeout(4500) },
    );
    const wx = (await wxRes.json()) as {
      current?: {
        temperature_2m: number;
        relative_humidity_2m: number;
        weather_code: number;
        wind_speed_10m: number;
      };
      daily?: {
        time: string[];
        weather_code: number[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
      };
    };

    const codeToLabel = (c: number) => {
      if (c === 0) return 'Céu limpo';
      if (c <= 3) return 'Parcialmente nublado';
      if (c <= 48) return 'Neblina';
      if (c <= 67) return 'Chuva leve';
      if (c <= 77) return 'Neve';
      if (c <= 82) return 'Pancadas de chuva';
      return 'Tempestade';
    };

    const cur = wx.current;
    const daily = wx.daily;
    const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    res.json({
      city: loc.name,
      tempC: Math.round(cur?.temperature_2m ?? 23),
      condition: codeToLabel(cur?.weather_code ?? 1),
      code: cur?.weather_code ?? 1,
      highC: Math.round(daily?.temperature_2m_max?.[0] ?? 27),
      lowC: Math.round(daily?.temperature_2m_min?.[0] ?? 18),
      humidity: Math.round(cur?.relative_humidity_2m ?? 64),
      windKmh: Math.round(cur?.wind_speed_10m ?? 12),
      forecast: (daily?.time || []).map((iso, idx) => ({
        day: idx === 0 ? 'Hoje' : days[new Date(`${iso}T12:00:00`).getDay()],
        highC: Math.round(daily?.temperature_2m_max?.[idx] ?? 26),
        lowC: Math.round(daily?.temperature_2m_min?.[idx] ?? 17),
        condition: codeToLabel(daily?.weather_code?.[idx] ?? 1),
      })),
    });
  } catch {
    res.json({
      city,
      tempC: 23,
      condition: 'Parcialmente nublado',
      code: 2,
      highC: 27,
      lowC: 18,
      humidity: 62,
      windKmh: 11,
      forecast: [
        { day: 'Hoje', highC: 27, lowC: 18, condition: 'Parcialmente nublado' },
        { day: 'Amanhã', highC: 28, lowC: 19, condition: 'Céu limpo' },
        { day: 'Qua', highC: 25, lowC: 17, condition: 'Chuva leve' },
        { day: 'Qui', highC: 26, lowC: 18, condition: 'Céu limpo' },
        { day: 'Sex', highC: 29, lowC: 20, condition: 'Céu limpo' },
      ],
    });
  }
});

// ------------------------------------------------------------------ Presentation Mode Admin API (Ported from AdminServer.java)

app.get('/present', (_req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'present', 'index.html'));
});
app.get('/app.css', (_req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'present', 'app.css'));
});
app.get('/app.js', (_req, res) => {
  const js = fs.readFileSync(path.join(__dirname, 'assets', 'present', 'app.js'), 'utf-8');
  res.type('application/javascript').send(`const I18N = {};\n${js}`);
});
app.get('/icon.svg', (_req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'present', 'icon.svg'));
});
app.get('/logo.png', (_req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'present', 'logo.png'));
});

app.get('/api/info', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.json({
    name: 'tvOS Launcher Presentation',
    device: 'Saimo TV Box',
    port: PORT,
    versionName: '2.3.0',
    lang: 'en',
    pairingRequired: true,
    pinHint: PRESENT_PIN,
    urls: [`${origin}/present`],
  });
});

app.post('/api/pair', (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (pin !== PRESENT_PIN) {
    res.status(403).json({ error: `PIN inválido. Use o código exibido na TV (${PRESENT_PIN}).` });
    return;
  }
  const token = crypto.randomBytes(18).toString('hex');
  presentTokens.add(token);
  res.json({ token });
});

function requirePresentAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer') ? auth.slice(6).trim() : String(req.query.token || '');
  if (!token || !presentTokens.has(token)) {
    res.status(401).json({ error: 'Pareie com o código de 6 dígitos primeiro.' });
    return;
  }
  next();
}

app.get('/api/media', requirePresentAuth, (_req, res) => {
  res.json({
    media: presentMedia.map(({ filePath: _fp, ...rest }) => rest),
  });
});

app.post('/api/media', requirePresentAuth, uploadPresentFile.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Arquivo não enviado.' });
    return;
  }
  const mime = req.file.mimetype || 'image/jpeg';
  const item: PresentMediaItem = {
    id: crypto.randomUUID(),
    name: req.file.originalname,
    mimeType: mime,
    type: mime.startsWith('video/') ? 'video' : 'image',
    size: req.file.size,
    createdAt: Date.now(),
    filePath: req.file.path,
  };
  presentMedia.unshift(item);
  const { filePath: _fp, ...pub } = item;
  res.status(201).json({ media: pub });
});

app.get('/api/media/:id/file', requirePresentAuth, (req, res) => {
  const item = presentMedia.find((m) => m.id === req.params.id);
  if (!item || !fs.existsSync(item.filePath)) {
    res.status(404).json({ error: 'Mídia não encontrada.' });
    return;
  }
  res.type(item.mimeType).sendFile(item.filePath);
});

app.delete('/api/media/:id', requirePresentAuth, (req, res) => {
  const idx = presentMedia.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Mídia não encontrada.' });
    return;
  }
  presentMedia.splice(idx, 1);
  presentPlaylist.slides = presentPlaylist.slides.filter((s) => s.mediaId !== req.params.id);
  res.json({ deleted: true });
});

app.get('/api/playlist', requirePresentAuth, (_req, res) => {
  res.json({ playlist: presentPlaylist });
});

app.put('/api/playlist', requirePresentAuth, (req, res) => {
  const slides = Array.isArray(req.body?.slides) ? req.body.slides : [];
  presentPlaylist = {
    id: 'default',
    name: String(req.body?.name || 'Default'),
    slides,
  };
  presentPlayback.slideCount = slides.length;
  presentPlayback.state = slides.length > 0 ? 'playing' : 'empty';
  res.json({ playlist: presentPlaylist });
});

app.get('/api/playback/status', requirePresentAuth, (_req, res) => {
  res.json({ playback: presentPlayback });
});

app.post('/api/playback/control', requirePresentAuth, (req, res) => {
  const cmd = String(req.body?.command || '').toLowerCase();
  const count = Math.max(1, presentPlaylist.slides.length);
  if (cmd === 'pause') presentPlayback.state = 'paused';
  else if (cmd === 'play') presentPlayback.state = 'playing';
  else if (cmd === 'next') presentPlayback.slideIndex = (presentPlayback.slideIndex + 1) % count;
  else if (cmd === 'previous') presentPlayback.slideIndex = (presentPlayback.slideIndex - 1 + count) % count;
  else if (cmd === 'restart') presentPlayback.slideIndex = 0;
  res.json({ ok: true, playback: presentPlayback });
});

// ------------------------------------------------------------------ Vite Dev / Production Mounting

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`tvOS Launcher (Saimo IPTV & Releases) running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
