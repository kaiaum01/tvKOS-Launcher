package com.techgenius.tvoslauncher;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.LruCache;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Native IPTV & VOD catalog engine for Android TV:
 * - Parses live channel feeds (canais.txt) with multi-source failover, custom Referer & User-Agent
 * - Parses real-time EPG schedules (epg.json) and matches channel slugs automatically
 * - Parses VOD index (indice.txt), curated rows (destaques.txt), movies (filmes-<L>.txt),
 *   and series + episodes (series-<L>.txt + series-<L>-<chunk>.txt)
 */
public final class IptvCatalog {

    public static final String DEFAULT_UA =
            "Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

    private static final String PREF_FAVS = "iptv_favorites_v1";
    private static final String KEY_FAV_CHANNELS = "fav_channels";

    public static final class StreamSource {
        public String url;
        public String label;
        public String quality;
        public String referer;
        public String userAgent;
        public String clearKey;
        public String audioTag; // "dub" or "leg" for VOD

        public String displayLabel(int idx) {
            StringBuilder sb = new StringBuilder();
            if (audioTag != null && !audioTag.isEmpty()) {
                sb.append("dub".equalsIgnoreCase(audioTag) ? "Dublado" : "Legendado");
            }
            if (label != null && !label.isEmpty()) {
                if (sb.length() > 0) sb.append(" · ");
                sb.append(label);
            }
            if (quality != null && !quality.isEmpty()) {
                if (sb.length() > 0) sb.append(" · ");
                sb.append(quality);
            }
            if (sb.length() == 0) {
                sb.append("Fonte ").append(idx + 1);
            }
            return sb.toString();
        }
    }

    public static final class LiveChannel {
        public String id;
        public String name;
        public String category;
        public String logoUrl;
        public String epgSlug;
        public final List<StreamSource> sources = new ArrayList<>();
    }

    public static final class EpgEntry {
        public long startSec;
        public long endSec;
        public String title;
        public String description;

        public boolean isLiveNow(long nowSec) {
            return nowSec >= startSec && nowSec < endSec;
        }

        public float progress(long nowSec) {
            long dur = endSec - startSec;
            if (dur <= 0) return 0f;
            float p = (float) (nowSec - startSec) / (float) dur;
            return Math.max(0f, Math.min(1f, p));
        }

        public String timeRange() {
            SimpleDateFormat fmt = new SimpleDateFormat("HH:mm", Locale.getDefault());
            return fmt.format(new Date(startSec * 1000L)) + " - " + fmt.format(new Date(endSec * 1000L));
        }
    }

    public static final class VodRow {
        public String title;
        public final List<VodItem> items = new ArrayList<>();
    }

    public static final class VodItem {
        public String title;
        public String year;
        public String letter;
        public String posterUrl;
        public boolean isSeries;
        public int seriesChunk = -1;
        public int episodeCount = 0;
        public final List<StreamSource> sources = new ArrayList<>();
    }

    public static final class EpisodeItem {
        public int season;
        public int episode;
        public String audioTag;
        public final List<StreamSource> sources = new ArrayList<>();

        public String displayTitle() {
            String base = String.format(Locale.getDefault(), "T%02d · E%02d", season, episode);
            if (audioTag != null && !audioTag.isEmpty()) {
                return base + ("dub".equalsIgnoreCase(audioTag) ? " (Dublado)" : " (Legendado)");
            }
            return base;
        }
    }

    private static volatile List<LiveChannel> cachedChannels = null;
    private static volatile Map<String, List<EpgEntry>> cachedEpg = null;
    private static volatile long lastChannelsFetchMs = 0L;
    private static volatile long lastEpgFetchMs = 0L;

    private static volatile Map<Integer, String> cachedBases = null;
    private static volatile List<VodRow> cachedFeaturedRows = null;
    private static final Map<String, List<VodItem>> cachedMoviesByLetter = new ConcurrentHashMap<>();
    private static final Map<String, List<VodItem>> cachedSeriesByLetter = new ConcurrentHashMap<>();
    private static final Map<String, String> cachedSeriesChunks = new ConcurrentHashMap<>();

    private static final LruCache<String, Bitmap> IMAGE_CACHE = new LruCache<String, Bitmap>(160) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return 1;
        }
    };

    private IptvCatalog() {
    }

    // ------------------------------------------------------------------ Live Channels

    public static List<LiveChannel> getChannels(boolean forceRefresh) throws Exception {
        long now = System.currentTimeMillis();
        if (!forceRefresh && cachedChannels != null && !cachedChannels.isEmpty()
                && (now - lastChannelsFetchMs) < 10 * 60 * 1000L) {
            return cachedChannels;
        }

        String raw = fetchText(BuildRepoConfig.LIVE_DATA_BASE_URL + "canais.txt");
        List<LiveChannel> list = parseChannelsText(raw);
        if (!list.isEmpty()) {
            cachedChannels = list;
            lastChannelsFetchMs = now;
        }
        return list;
    }

    public static List<LiveChannel> getCachedChannelsOrEmpty() {
        return cachedChannels != null ? cachedChannels : Collections.emptyList();
    }

    public static List<String> extractCategories(List<LiveChannel> channels) {
        LinkedHashSet<String> set = new LinkedHashSet<>();
        set.add("Todos");
        set.add("Favoritos");
        for (LiveChannel ch : channels) {
            if (ch.category != null && !ch.category.trim().isEmpty()) {
                set.add(ch.category.trim());
            }
        }
        return new ArrayList<>(set);
    }

    private static List<LiveChannel> parseChannelsText(String text) {
        List<LiveChannel> result = new ArrayList<>();
        LiveChannel cur = null;
        StreamSource curSrc = null;

        String[] lines = text.split("\\r?\\n");
        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            int colon = line.indexOf(':');
            if (colon <= 0) continue;

            String key = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
            String val = line.substring(colon + 1).trim();
            if (val.isEmpty()) continue;

            if ("canal".equals(key)) {
                if (cur != null && !cur.sources.isEmpty()) {
                    result.add(cur);
                }
                cur = new LiveChannel();
                cur.name = val;
                cur.id = slugify(val);
                cur.epgSlug = normalizeEpgKey(val);
                cur.category = "Geral";
                curSrc = null;
            } else if (cur != null) {
                if ("categoria".equals(key)) {
                    cur.category = val;
                } else if ("logo".equals(key)) {
                    cur.logoUrl = val;
                } else if ("epg".equals(key)) {
                    cur.epgSlug = val.toLowerCase(Locale.ROOT);
                } else if ("fonte".equals(key)) {
                    if (isUsableStreamUrl(val)) {
                        curSrc = new StreamSource();
                        curSrc.url = val;
                        cur.sources.add(curSrc);
                    } else {
                        curSrc = null;
                    }
                } else if (curSrc != null) {
                    if ("nome".equals(key)) {
                        curSrc.label = val;
                    } else if ("qualidade".equals(key)) {
                        curSrc.quality = val;
                    } else if ("referer".equals(key)) {
                        curSrc.referer = val;
                    } else if ("agente".equals(key)) {
                        curSrc.userAgent = val;
                    } else if ("chave".equals(key)) {
                        curSrc.clearKey = val;
                    }
                }
            }
        }
        if (cur != null && !cur.sources.isEmpty()) {
            result.add(cur);
        }
        return result;
    }

    private static boolean isUsableStreamUrl(String url) {
        if (url == null) return false;
        String u = url.trim().toLowerCase(Locale.ROOT);
        if (!u.startsWith("http://") && !u.startsWith("https://")) return false;
        if (u.contains("desativado.invalid")) return false;
        if (u.endsWith("/error.txt") || u.endsWith("error.txt")) return false;
        return true;
    }

    // ------------------------------------------------------------------ Live EPG

    public static Map<String, List<EpgEntry>> getEpg(boolean forceRefresh) {
        long now = System.currentTimeMillis();
        if (!forceRefresh && cachedEpg != null && (now - lastEpgFetchMs) < 15 * 60 * 1000L) {
            return cachedEpg;
        }
        try {
            String raw = fetchText(BuildRepoConfig.LIVE_DATA_BASE_URL + "epg.json");
            JSONObject root = new JSONObject(raw);
            JSONObject g = root.optJSONObject("g");
            Map<String, List<EpgEntry>> map = new HashMap<>();
            if (g != null) {
                Iterator<String> keys = g.keys();
                while (keys.hasNext()) {
                    String slug = keys.next();
                    JSONArray arr = g.optJSONArray(slug);
                    if (arr == null) continue;
                    List<EpgEntry> entries = new ArrayList<>(arr.length());
                    for (int i = 0; i < arr.length(); i++) {
                        JSONArray item = arr.optJSONArray(i);
                        if (item == null || item.length() < 3) continue;
                        EpgEntry e = new EpgEntry();
                        e.startSec = item.optLong(0, 0L);
                        e.endSec = item.optLong(1, 0L);
                        e.title = item.optString(2, "");
                        e.description = item.length() >= 4 ? item.optString(3, "") : "";
                        entries.add(e);
                    }
                    if (!entries.isEmpty()) {
                        map.put(slug.toLowerCase(Locale.ROOT), entries);
                    }
                }
            }
            cachedEpg = map;
            lastEpgFetchMs = now;
            return map;
        } catch (Throwable ignored) {
            return cachedEpg != null ? cachedEpg : Collections.emptyMap();
        }
    }

    public static List<EpgEntry> findEpgForChannel(LiveChannel ch) {
        Map<String, List<EpgEntry>> epg = cachedEpg;
        if (epg == null || epg.isEmpty() || ch == null) return Collections.emptyList();

        List<EpgEntry> direct = epg.get(ch.epgSlug);
        if (direct != null) return direct;

        String slug = slugify(ch.name);
        direct = epg.get(slug);
        if (direct != null) return direct;

        String compact = slug.replace("-", "");
        for (Map.Entry<String, List<EpgEntry>> ent : epg.entrySet()) {
            String k = ent.getKey();
            if (k.equals(compact) || k.replace("-", "").equals(compact)) {
                return ent.getValue();
            }
        }
        // Prefix fallback (e.g., "globo-sp" -> "globo" or "espn-brasil" -> "espn")
        for (Map.Entry<String, List<EpgEntry>> ent : epg.entrySet()) {
            String k = ent.getKey();
            if (slug.startsWith(k + "-") || k.startsWith(slug + "-")) {
                return ent.getValue();
            }
        }
        return Collections.emptyList();
    }

    public static EpgEntry getCurrentProgram(LiveChannel ch) {
        List<EpgEntry> list = findEpgForChannel(ch);
        if (list.isEmpty()) return null;
        long nowSec = System.currentTimeMillis() / 1000L;
        for (EpgEntry e : list) {
            if (e.isLiveNow(nowSec)) return e;
        }
        return null;
    }

    public static EpgEntry getNextProgram(LiveChannel ch) {
        List<EpgEntry> list = findEpgForChannel(ch);
        if (list.isEmpty()) return null;
        long nowSec = System.currentTimeMillis() / 1000L;
        for (EpgEntry e : list) {
            if (e.startSec > nowSec) return e;
        }
        return null;
    }

    // ------------------------------------------------------------------ VOD (Movies & Series)

    public static Map<Integer, String> getVodBases() throws Exception {
        if (cachedBases != null && !cachedBases.isEmpty()) return cachedBases;
        String raw = fetchText(BuildRepoConfig.VOD_DATA_BASE_URL + "indice.txt");
        Map<Integer, String> map = new HashMap<>();
        for (String line : raw.split("\\r?\\n")) {
            String t = line.trim();
            if (!t.startsWith("base:")) continue;
            String rest = t.substring(5).trim();
            int sp = rest.indexOf(' ');
            if (sp <= 0) continue;
            try {
                int id = Integer.parseInt(rest.substring(0, sp).trim());
                String prefix = rest.substring(sp + 1).trim();
                if (!prefix.contains("desativado.invalid")) {
                    map.put(id, prefix);
                }
            } catch (NumberFormatException ignored) {
            }
        }
        cachedBases = map;
        return map;
    }

    public static List<VodRow> getFeaturedRows(boolean forceRefresh) throws Exception {
        if (!forceRefresh && cachedFeaturedRows != null && !cachedFeaturedRows.isEmpty()) {
            return cachedFeaturedRows;
        }
        getVodBases();
        String raw = fetchText(BuildRepoConfig.VOD_DATA_BASE_URL + "destaques.txt");
        String posterBase = "https://image.tmdb.org/t/p/w342";
        List<VodRow> rows = new ArrayList<>();
        VodRow curRow = null;

        for (String rawLine : raw.split("\\r?\\n")) {
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            if (line.startsWith("capa:")) {
                posterBase = line.substring(5).trim();
                continue;
            }
            String[] parts = rawLine.split("\t", -1);
            if (parts.length < 2) continue;
            String type = parts[0].trim();
            if ("fila".equals(type)) {
                curRow = new VodRow();
                curRow.title = parts[1].trim();
                rows.add(curRow);
            } else if (("f".equals(type) || "s".equals(type)) && curRow != null) {
                VodItem item = new VodItem();
                item.isSeries = "s".equals(type);
                item.title = parts[1].trim();
                item.letter = parts.length > 2 && !parts[2].trim().isEmpty()
                        ? parts[2].trim().toUpperCase(Locale.ROOT)
                        : bucketForTitle(item.title);
                item.year = parts.length > 3 ? parts[3].trim() : "";
                String poster = parts.length > 4 ? parts[4].trim() : "";
                if (!poster.isEmpty()) {
                    item.posterUrl = poster.startsWith("http") ? poster : (posterBase + poster);
                }
                curRow.items.add(item);
            }
        }
        if (!rows.isEmpty()) {
            cachedFeaturedRows = rows;
        }
        return rows;
    }

    public static List<VodItem> getMoviesByLetter(String letter) throws Exception {
        String key = normalizeBucket(letter);
        List<VodItem> existing = cachedMoviesByLetter.get(key);
        if (existing != null) return existing;

        Map<Integer, String> bases = getVodBases();
        String encoded = "#".equals(key) ? "%23" : URLEncoder.encode(key, "UTF-8");
        String raw = fetchText(BuildRepoConfig.VOD_DATA_BASE_URL + "filmes-" + encoded + ".txt");
        List<VodItem> list = new ArrayList<>();
        for (String rawLine : raw.split("\\r?\\n")) {
            if (rawLine.trim().isEmpty() || rawLine.startsWith("#")) continue;
            String[] parts = rawLine.split("\t");
            if (parts.length < 2) continue;
            VodItem item = new VodItem();
            item.isSeries = false;
            item.title = parts[0].trim();
            item.letter = key;
            for (int i = 1; i < parts.length; i++) {
                String seg = parts[i].trim();
                int eq = seg.indexOf('=');
                if (eq <= 0) continue;
                String audioTag = seg.substring(0, eq).trim();
                String urlsCsv = seg.substring(eq + 1).trim();
                parseVodSourcesInto(urlsCsv, audioTag, bases, item.sources);
            }
            if (!item.sources.isEmpty()) {
                list.add(item);
            }
        }
        cachedMoviesByLetter.put(key, list);
        return list;
    }

    public static List<VodItem> getSeriesByLetter(String letter) throws Exception {
        String key = normalizeBucket(letter);
        List<VodItem> existing = cachedSeriesByLetter.get(key);
        if (existing != null) return existing;

        getVodBases();
        String encoded = "#".equals(key) ? "%23" : URLEncoder.encode(key, "UTF-8");
        String raw = fetchText(BuildRepoConfig.VOD_DATA_BASE_URL + "series-" + encoded + ".txt");
        List<VodItem> list = new ArrayList<>();
        for (String rawLine : raw.split("\\r?\\n")) {
            if (rawLine.trim().isEmpty() || rawLine.startsWith("#")) continue;
            String[] parts = rawLine.split("\t", -1);
            if (parts.length < 4) continue;
            VodItem item = new VodItem();
            item.isSeries = true;
            item.title = parts[0].trim();
            item.year = parts[1].trim();
            item.letter = key;
            try {
                item.seriesChunk = Integer.parseInt(parts[2].trim());
            } catch (NumberFormatException ignored) {
                item.seriesChunk = 0;
            }
            try {
                item.episodeCount = Integer.parseInt(parts[3].trim());
            } catch (NumberFormatException ignored) {
                item.episodeCount = 0;
            }
            list.add(item);
        }
        cachedSeriesByLetter.put(key, list);
        return list;
    }

    /** Resolves playable stream sources for a movie item (including featured items from destaques.txt). */
    public static List<StreamSource> resolveMovieSources(VodItem item) throws Exception {
        if (item == null) return Collections.emptyList();
        if (!item.sources.isEmpty()) return item.sources;

        String bucket = normalizeBucket(item.letter != null && !item.letter.isEmpty()
                ? item.letter : bucketForTitle(item.title));
        List<VodItem> movies = getMoviesByLetter(bucket);
        String targetExact = normalizeTitle(item.title);
        String targetNoYear = normalizeTitle(stripYear(item.title));

        VodItem bestPartial = null;
        for (VodItem m : movies) {
            String mn = normalizeTitle(m.title);
            if (mn.equals(targetExact)) {
                item.sources.addAll(m.sources);
                return item.sources;
            }
            if (bestPartial == null) {
                String mnNoYear = normalizeTitle(stripYear(m.title));
                if (mnNoYear.equals(targetNoYear) || mn.startsWith(targetNoYear)) {
                    bestPartial = m;
                }
            }
        }
        if (bestPartial != null) {
            item.sources.addAll(bestPartial.sources);
        }
        return item.sources;
    }

    /** Loads all seasons and episodes for a series item. */
    public static List<EpisodeItem> resolveSeriesEpisodes(VodItem item) throws Exception {
        if (item == null) return Collections.emptyList();
        String bucket = normalizeBucket(item.letter != null && !item.letter.isEmpty()
                ? item.letter : bucketForTitle(item.title));
        int chunk = item.seriesChunk;
        String matchTitle = item.title;
        String matchYear = item.year != null ? item.year : "";

        if (chunk < 0) {
            List<VodItem> allSeries = getSeriesByLetter(bucket);
            String targetNorm = normalizeTitle(stripYear(item.title));
            VodItem found = null;
            for (VodItem s : allSeries) {
                if (normalizeTitle(s.title).equals(normalizeTitle(item.title))) {
                    found = s;
                    if (matchYear.isEmpty() || matchYear.equals(s.year)) break;
                } else if (found == null && normalizeTitle(stripYear(s.title)).equals(targetNorm)) {
                    found = s;
                }
            }
            if (found == null) return Collections.emptyList();
            chunk = found.seriesChunk;
            matchTitle = found.title;
            matchYear = found.year != null ? found.year : "";
            item.seriesChunk = chunk;
            item.episodeCount = found.episodeCount;
        }

        Map<Integer, String> bases = getVodBases();
        String cacheKey = bucket + "-" + chunk;
        String chunkRaw = cachedSeriesChunks.get(cacheKey);
        if (chunkRaw == null) {
            String encoded = "#".equals(bucket) ? "%23" : URLEncoder.encode(bucket, "UTF-8");
            chunkRaw = fetchText(BuildRepoConfig.VOD_DATA_BASE_URL + "series-" + encoded + "-" + chunk + ".txt");
            cachedSeriesChunks.put(cacheKey, chunkRaw);
        }

        List<EpisodeItem> episodes = new ArrayList<>();
        String normTarget = normalizeTitle(matchTitle);
        boolean inTarget = false;
        boolean foundExactYear = false;

        for (String rawLine : chunkRaw.split("\\r?\\n")) {
            if (rawLine.isEmpty()) continue;
            if (rawLine.startsWith("@")) {
                if (inTarget && foundExactYear && !episodes.isEmpty()) break;
                String header = rawLine.substring(1);
                String[] hp = header.split("\t", -1);
                String hTitle = hp[0].trim();
                String hYear = hp.length > 1 ? hp[1].trim() : "";
                if (normalizeTitle(hTitle).equals(normTarget)) {
                    if (!matchYear.isEmpty() && matchYear.equals(hYear)) {
                        episodes.clear();
                        inTarget = true;
                        foundExactYear = true;
                    } else if (!foundExactYear) {
                        inTarget = true;
                    } else {
                        inTarget = false;
                    }
                } else {
                    inTarget = false;
                }
            } else if (inTarget) {
                String[] epParts = rawLine.split("\t");
                if (epParts.length < 4) continue;
                EpisodeItem ep = new EpisodeItem();
                try {
                    ep.season = Integer.parseInt(epParts[0].trim());
                    ep.episode = Integer.parseInt(epParts[1].trim());
                } catch (NumberFormatException ignored) {
                    continue;
                }
                ep.audioTag = epParts[2].trim();
                parseVodSourcesInto(epParts[3].trim(), ep.audioTag, bases, ep.sources);
                if (!ep.sources.isEmpty()) {
                    episodes.add(ep);
                }
            }
        }
        return episodes;
    }

    private static void parseVodSourcesInto(
            String csv, String audioTag, Map<Integer, String> bases, List<StreamSource> out) {
        if (csv == null || csv.isEmpty()) return;
        for (String tokenRaw : csv.split(",")) {
            String token = tokenRaw.trim();
            if (token.isEmpty()) continue;
            String resolved = resolveVodToken(token, bases);
            if (resolved != null && isUsableStreamUrl(resolved)) {
                StreamSource src = new StreamSource();
                src.url = resolved;
                src.audioTag = audioTag;
                out.add(src);
            }
        }
    }

    private static String resolveVodToken(String token, Map<Integer, String> bases) {
        if (token.startsWith("http://") || token.startsWith("https://")) {
            return token;
        }
        int colon = token.indexOf(':');
        if (colon > 0) {
            try {
                int baseId = Integer.parseInt(token.substring(0, colon).trim());
                String suffix = token.substring(colon + 1).trim();
                String prefix = bases.get(baseId);
                if (prefix == null || prefix.isEmpty()) return null;
                String joined = prefix + suffix;
                String lower = joined.toLowerCase(Locale.ROOT);
                if (!lower.contains("?") && !lower.endsWith(".mp4") && !lower.endsWith(".mkv")
                        && !lower.endsWith(".m3u8") && !lower.endsWith(".ts")) {
                    joined = joined + ".mp4";
                }
                return joined;
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ Favorites & Image Cache

    public static Set<String> getFavoriteChannelIds(Context c) {
        if (c == null) return Collections.emptySet();
        SharedPreferences sp = c.getSharedPreferences(PREF_FAVS, Context.MODE_PRIVATE);
        return new HashSet<>(sp.getStringSet(KEY_FAV_CHANNELS, Collections.emptySet()));
    }

    public static boolean toggleFavoriteChannel(Context c, String channelId) {
        if (c == null || channelId == null) return false;
        SharedPreferences sp = c.getSharedPreferences(PREF_FAVS, Context.MODE_PRIVATE);
        Set<String> set = new HashSet<>(sp.getStringSet(KEY_FAV_CHANNELS, Collections.emptySet()));
        boolean added;
        if (set.contains(channelId)) {
            set.remove(channelId);
            added = false;
        } else {
            set.add(channelId);
            added = true;
        }
        sp.edit().putStringSet(KEY_FAV_CHANNELS, set).apply();
        return added;
    }

    public static Bitmap loadImageSync(String urlStr, int maxDim) {
        if (urlStr == null || urlStr.trim().isEmpty()) return null;
        String key = urlStr + "@" + maxDim;
        Bitmap cached = IMAGE_CACHE.get(key);
        if (cached != null && !cached.isRecycled()) return cached;

        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("User-Agent", DEFAULT_UA);
            if (conn.getResponseCode() != 200) return null;

            byte[] bytes;
            try (InputStream is = conn.getInputStream();
                 java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream()) {
                byte[] buf = new byte[16384];
                int n;
                int total = 0;
                while ((n = is.read(buf)) > 0 && total < 2 * 1024 * 1024) {
                    bos.write(buf, 0, n);
                    total += n;
                }
                bytes = bos.toByteArray();
            }

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            int sample = 1;
            int maxSrc = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxSrc / sample > maxDim * 2) {
                sample *= 2;
            }
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (bmp != null) {
                IMAGE_CACHE.put(key, bmp);
            }
            return bmp;
        } catch (Throwable ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ------------------------------------------------------------------ Network & Normalization

    public static String fetchText(String urlStr) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(18000);
            conn.setRequestProperty("User-Agent", DEFAULT_UA);
            conn.setRequestProperty("Accept", "*/*");
            int code = conn.getResponseCode();
            if (code != 200) {
                throw new Exception("HTTP " + code + " (" + urlStr + ")");
            }
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line).append('\n');
                }
            }
            return sb.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Follows up to 6 HTTP/HTTPS redirects (including cross-scheme http <-> https)
     * without downloading the video body, returning the final direct stream URL or null if HTTP >= 400.
     */
    public static String resolveDirectStreamUrl(String startUrl, Map<String, String> headers) {
        String current = startUrl;
        for (int i = 0; i < 6; i++) {
            HttpURLConnection conn = null;
            try {
                URL u = new URL(current);
                conn = (HttpURLConnection) u.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                String lower = current.toLowerCase(Locale.ROOT);
                if (!lower.contains(".m3u8")) {
                    conn.setRequestProperty("Range", "bytes=0-1");
                }
                if (headers != null) {
                    for (Map.Entry<String, String> e : headers.entrySet()) {
                        conn.setRequestProperty(e.getKey(), e.getValue());
                    }
                }
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null || loc.trim().isEmpty()) return current;
                    current = new URL(u, loc.trim()).toString();
                    continue;
                }
                if (code == 404 || code == 410 || code >= 500) {
                    return null;
                }
                return current;
            } catch (Throwable t) {
                return current;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
        return current;
    }

    public static String slugify(String s) {
        if (s == null) return "";
        String norm = Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "");
        return norm.toLowerCase(Locale.ROOT)
                .replace("&", "")
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
    }

    private static String normalizeEpgKey(String name) {
        if (name == null) return "";
        String cleaned = name
                .replaceAll("(?i)\\b(fhd|uhd|4k|hd|sd|h265|hevc|60fps|br|brasil)\\b", " ")
                .trim();
        return slugify(cleaned);
    }

    private static String normalizeTitle(String s) {
        if (s == null) return "";
        String norm = Normalizer.normalize(s, Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "");
        return norm.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }

    private static String stripYear(String s) {
        if (s == null) return "";
        return s.replaceAll("\\s*\\(\\d{4}\\)\\s*$", "").trim();
    }

    private static String bucketForTitle(String title) {
        if (title == null || title.isEmpty()) return "#";
        String norm = Normalizer.normalize(title.trim(), Normalizer.Form.NFD)
                .replaceAll("\\p{InCombiningDiacriticalMarks}+", "");
        if (norm.isEmpty()) return "#";
        char ch = Character.toUpperCase(norm.charAt(0));
        return (ch >= 'A' && ch <= 'Z') ? String.valueOf(ch) : "#";
    }

    private static String normalizeBucket(String letter) {
        if (letter == null || letter.trim().isEmpty()) return "#";
        char ch = Character.toUpperCase(letter.trim().charAt(0));
        return (ch >= 'A' && ch <= 'Z') ? String.valueOf(ch) : "#";
    }
}
