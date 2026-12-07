package com.techgenius.tvoslauncher;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Native hardware-accelerated Android TV video player (MediaPlayer + SurfaceView).
 * Supports HLS (.m3u8) live streams and MP4/VOD with:
 * - Cross-scheme redirect resolution (http <-> https)
 * - Per-source custom Referer & User-Agent HTTP headers
 * - Automatic multi-source failover + 14s prepare watchdog
 * - Channel zapping (CH+/CH- or DPAD Up/Down), VOD seeking (Left/Right), aspect toggle & tvOS Glass OSD
 */
public class TvPlayerActivity extends Activity implements SurfaceHolder.Callback {

    public static final class PlaybackRequest {
        public String title;
        public String subtitle;
        public boolean isLive;
        public final List<IptvCatalog.StreamSource> sources = new ArrayList<>();
        public List<IptvCatalog.LiveChannel> channelList;
        public int channelIndex = -1;
    }

    private static volatile PlaybackRequest pendingRequest;

    public static void launch(Context ctx, PlaybackRequest req) {
        if (ctx == null || req == null || req.sources.isEmpty()) return;
        pendingRequest = req;
        Intent intent = new Intent(ctx, TvPlayerActivity.class);
        if (!(ctx instanceof Activity)) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        ctx.startActivity(intent);
    }

    private static final long OSD_HIDE_MS = 5000L;
    private static final long WATCHDOG_MS = 14000L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService resolverPool = Executors.newSingleThreadExecutor();
    private final AtomicInteger playGeneration = new AtomicInteger(0);

    private PlaybackRequest request;
    private int currentSourceIndex = 0;
    private boolean surfaceReady = false;
    private boolean fillScreen = false;
    private boolean osdVisible = true;
    private boolean isPrepared = false;
    private int videoW = 16;
    private int videoH = 9;

    private FrameLayout root;
    private SurfaceView surfaceView;
    private MediaPlayer mediaPlayer;

    // Loading & Status HUD
    private LinearLayout loadingBox;
    private TextView loadingLabel;

    // Error panel
    private LinearLayout errorBox;
    private TextView errorMsgTv;
    private TextView errorRetryBtn;

    // Glass OSD overlay
    private FrameLayout osdLayer;
    private TextView osdBadgeTv;
    private TextView osdTitleTv;
    private TextView osdSubtitleTv;
    private TextView osdSourceTv;
    private TextView osdTimeTv;
    private ProgressBar vodSeekProgress;
    private LinearLayout osdControlsRow;
    private TextView btnPlayPause;
    private TextView btnSwitchSource;
    private TextView btnAspect;
    private TextView btnPrevCh;
    private TextView btnNextCh;
    private TextView btnBack;

    private final Runnable hideOsdRunnable = () -> setOsdVisible(false);
    private final Runnable tickProgressRunnable = new Runnable() {
        @Override
        public void run() {
            updateVodProgress();
            if (!isFinishing()) {
                handler.postDelayed(this, 1000L);
            }
        }
    };
    private final Runnable watchdogRunnable = () -> {
        if (!isPrepared && !isFinishing()) {
            advanceSourceOrFail("Tempo esgotado ao carregar transmissão");
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersiveUi();

        request = pendingRequest;
        if (request == null || request.sources.isEmpty()) {
            finish();
            return;
        }

        buildUi();
        setContentView(root);
        updateOsdHeader();
        handler.postDelayed(tickProgressRunnable, 1000L);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveUi();
    }

    private void applyImmersiveUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setKeepScreenOn(true);

        // 1. Hardware video surface
        surfaceView = new SurfaceView(this);
        surfaceView.getHolder().addCallback(this);
        FrameLayout.LayoutParams svLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT);
        svLp.gravity = Gravity.CENTER;
        root.addView(surfaceView, svLp);

        // 2. Centered glass loading pill
        loadingBox = new LinearLayout(this);
        loadingBox.setOrientation(LinearLayout.HORIZONTAL);
        loadingBox.setGravity(Gravity.CENTER_VERTICAL);
        loadingBox.setPadding(dp(22), dp(14), dp(22), dp(14));
        GradientDrawable loadBg = new GradientDrawable();
        loadBg.setColor(0xDD0B1120);
        loadBg.setCornerRadius(dp(18));
        loadBg.setStroke(Math.max(1, dp(1)), 0x38FFFFFF);
        loadingBox.setBackground(loadBg);

        ProgressBar spinner = new ProgressBar(this);
        LinearLayout.LayoutParams spLp = new LinearLayout.LayoutParams(dp(26), dp(26));
        spLp.setMarginEnd(dp(14));
        loadingBox.addView(spinner, spLp);

        loadingLabel = new TextView(this);
        loadingLabel.setText("Conectando transmissão...");
        loadingLabel.setTextColor(Color.WHITE);
        loadingLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        loadingLabel.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        loadingBox.addView(loadingLabel);

        FrameLayout.LayoutParams lbLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lbLp.gravity = Gravity.CENTER;
        root.addView(loadingBox, lbLp);

        // 3. Error recovery panel
        errorBox = new LinearLayout(this);
        errorBox.setOrientation(LinearLayout.VERTICAL);
        errorBox.setGravity(Gravity.CENTER_HORIZONTAL);
        errorBox.setPadding(dp(28), dp(24), dp(28), dp(24));
        GradientDrawable errBg = new GradientDrawable();
        errBg.setColor(0xEE101624);
        errBg.setCornerRadius(dp(22));
        errBg.setStroke(Math.max(1, dp(1)), 0x44FFFFFF);
        errorBox.setBackground(errBg);
        errorBox.setVisibility(View.GONE);

        TextView errTitle = new TextView(this);
        errTitle.setText("Transmissão indisponível no momento");
        errTitle.setTextColor(Color.WHITE);
        errTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        errTitle.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        errorBox.addView(errTitle);

        errorMsgTv = new TextView(this);
        errorMsgTv.setTextColor(0xBBFFFFFF);
        errorMsgTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errorMsgTv.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams emLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        emLp.topMargin = dp(8);
        emLp.bottomMargin = dp(18);
        errorBox.addView(errorMsgTv, emLp);

        LinearLayout errBtns = new LinearLayout(this);
        errBtns.setOrientation(LinearLayout.HORIZONTAL);
        errBtns.setGravity(Gravity.CENTER);

        errorRetryBtn = createOsdButton("Tentar novamente", () -> {
            currentSourceIndex = 0;
            startCurrentSource();
        });
        addBtnWithMargin(errBtns, errorRetryBtn);

        if (canZapChannels()) {
            TextView nextErrBtn = createOsdButton("Próximo Canal", () -> zapChannel(1));
            addBtnWithMargin(errBtns, nextErrBtn);
        }

        TextView exitErrBtn = createOsdButton("Voltar", this::finish);
        errBtns.addView(exitErrBtn);
        errorBox.addView(errBtns);

        FrameLayout.LayoutParams ebLp = new FrameLayout.LayoutParams(
                dp(520), ViewGroup.LayoutParams.WRAP_CONTENT);
        ebLp.gravity = Gravity.CENTER;
        root.addView(errorBox, ebLp);

        // 4. Full tvOS Glass OSD overlay
        osdLayer = new FrameLayout(this);
        osdLayer.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Top gradient bar
        LinearLayout topPanel = new LinearLayout(this);
        topPanel.setOrientation(LinearLayout.VERTICAL);
        topPanel.setPadding(dp(36), dp(26), dp(36), dp(20));
        topPanel.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xD8050811, 0x77050811, 0x00050811}));

        LinearLayout titleRow = new LinearLayout(this);
        titleRow.setOrientation(LinearLayout.HORIZONTAL);
        titleRow.setGravity(Gravity.CENTER_VERTICAL);

        osdBadgeTv = new TextView(this);
        osdBadgeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        osdBadgeTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        osdBadgeTv.setTextColor(Color.WHITE);
        osdBadgeTv.setPadding(dp(10), dp(4), dp(10), dp(4));
        LinearLayout.LayoutParams bdgLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bdgLp.setMarginEnd(dp(12));
        titleRow.addView(osdBadgeTv, bdgLp);

        osdTitleTv = new TextView(this);
        osdTitleTv.setTextColor(Color.WHITE);
        osdTitleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        osdTitleTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        titleRow.addView(osdTitleTv);

        topPanel.addView(titleRow);

        osdSubtitleTv = new TextView(this);
        osdSubtitleTv.setTextColor(0xCCFFFFFF);
        osdSubtitleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(4);
        topPanel.addView(osdSubtitleTv, subLp);

        osdSourceTv = new TextView(this);
        osdSourceTv.setTextColor(0xFF38BDF8);
        osdSourceTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        osdSourceTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        LinearLayout.LayoutParams srcLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        srcLp.topMargin = dp(4);
        topPanel.addView(osdSourceTv, srcLp);

        FrameLayout.LayoutParams tpLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tpLp.gravity = Gravity.TOP;
        osdLayer.addView(topPanel, tpLp);

        // Bottom control bar
        LinearLayout bottomPanel = new LinearLayout(this);
        bottomPanel.setOrientation(LinearLayout.VERTICAL);
        bottomPanel.setPadding(dp(36), dp(22), dp(36), dp(26));
        bottomPanel.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.BOTTOM_TOP,
                new int[]{0xE6050811, 0x88050811, 0x00050811}));

        vodSeekProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        vodSeekProgress.setMax(1000);
        if (Build.VERSION.SDK_INT >= 21) {
            vodSeekProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF38BDF8));
            vodSeekProgress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x33FFFFFF));
        }
        LinearLayout.LayoutParams pbLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(5));
        pbLp.bottomMargin = dp(6);
        bottomPanel.addView(vodSeekProgress, pbLp);

        osdTimeTv = new TextView(this);
        osdTimeTv.setTextColor(0xCCFFFFFF);
        osdTimeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        LinearLayout.LayoutParams tmLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tmLp.bottomMargin = dp(12);
        bottomPanel.addView(osdTimeTv, tmLp);

        osdControlsRow = new LinearLayout(this);
        osdControlsRow.setOrientation(LinearLayout.HORIZONTAL);
        osdControlsRow.setGravity(Gravity.CENTER_VERTICAL);

        btnPlayPause = createOsdButton("Pausar", this::togglePlayPause);
        btnSwitchSource = createOsdButton("Trocar Fonte", this::cycleSource);
        btnAspect = createOsdButton("Tela: Ajustar", this::toggleAspect);
        btnPrevCh = createOsdButton("Canal Anterior", () -> zapChannel(-1));
        btnNextCh = createOsdButton("Próximo Canal", () -> zapChannel(1));
        btnBack = createOsdButton("Voltar", this::finish);

        addBtnWithMargin(osdControlsRow, btnPlayPause);
        addBtnWithMargin(osdControlsRow, btnSwitchSource);
        addBtnWithMargin(osdControlsRow, btnAspect);
        if (canZapChannels()) {
            addBtnWithMargin(osdControlsRow, btnPrevCh);
            addBtnWithMargin(osdControlsRow, btnNextCh);
        }
        osdControlsRow.addView(btnBack);

        bottomPanel.addView(osdControlsRow);

        FrameLayout.LayoutParams bpLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bpLp.gravity = Gravity.BOTTOM;
        osdLayer.addView(bottomPanel, bpLp);

        root.addView(osdLayer);
    }

    private void addBtnWithMargin(LinearLayout parent, View child) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMarginEnd(dp(10));
        parent.addView(child, lp);
    }

    private TextView createOsdButton(String label, Runnable onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        tv.setPadding(dp(16), dp(9), dp(16), dp(9));
        tv.setFocusable(true);
        tv.setClickable(true);
        tv.setOnFocusChangeListener((v, hasFocus) -> {
            styleOsdButton(tv, hasFocus);
            if (hasFocus) scheduleHideOsd();
        });
        tv.setOnClickListener(v -> {
            scheduleHideOsd();
            if (onClick != null) onClick.run();
        });
        styleOsdButton(tv, false);
        return tv;
    }

    private void styleOsdButton(TextView tv, boolean focused) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        if (focused) {
            bg.setColor(Color.WHITE);
            tv.setTextColor(0xFF0A0F1C);
        } else {
            bg.setColor(0x28FFFFFF);
            bg.setStroke(Math.max(1, dp(1)), 0x33FFFFFF);
            tv.setTextColor(Color.WHITE);
        }
        tv.setBackground(bg);
        tv.animate().scaleX(focused ? 1.05f : 1f).scaleY(focused ? 1.05f : 1f).setDuration(110).start();
    }

    // ------------------------------------------------------------------ SurfaceHolder

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        surfaceReady = true;
        startCurrentSource();
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
        applyVideoScaling();
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        surfaceReady = false;
        releasePlayer();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (surfaceReady && mediaPlayer == null && !isFinishing()
                && errorBox != null && errorBox.getVisibility() != View.VISIBLE) {
            startCurrentSource();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        releasePlayer();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        resolverPool.shutdownNow();
        super.onDestroy();
    }

    // ------------------------------------------------------------------ Playback Engine

    private void startCurrentSource() {
        if (!surfaceReady || request == null || request.sources.isEmpty()) return;
        if (currentSourceIndex < 0 || currentSourceIndex >= request.sources.size()) {
            currentSourceIndex = 0;
        }

        final int gen = playGeneration.incrementAndGet();
        final IptvCatalog.StreamSource src = request.sources.get(currentSourceIndex);
        isPrepared = false;
        releasePlayer();

        errorBox.setVisibility(View.GONE);
        loadingBox.setVisibility(View.VISIBLE);
        loadingLabel.setText(String.format(Locale.getDefault(),
                "Carregando %s (%d/%d)...",
                src.displayLabel(currentSourceIndex),
                currentSourceIndex + 1,
                request.sources.size()));
        updateOsdHeader();
        setOsdVisible(true);

        handler.removeCallbacks(watchdogRunnable);
        handler.postDelayed(watchdogRunnable, WATCHDOG_MS);

        final Map<String, String> headers = new HashMap<>();
        headers.put("User-Agent", (src.userAgent != null && !src.userAgent.isEmpty())
                ? src.userAgent : IptvCatalog.DEFAULT_UA);
        if (src.referer != null && !src.referer.isEmpty()) {
            headers.put("Referer", src.referer);
        }

        resolverPool.execute(() -> {
            String resolvedUrl = IptvCatalog.resolveDirectStreamUrl(src.url, headers);
            handler.post(() -> {
                if (gen != playGeneration.get() || isFinishing() || !surfaceReady) return;
                if (resolvedUrl == null) {
                    advanceSourceOrFail("Servidor recusou a conexão (HTTP 4xx/5xx)");
                    return;
                }
                openMediaPlayer(resolvedUrl, headers, gen);
            });
        });
    }

    private void openMediaPlayer(String finalUrl, Map<String, String> headers, int gen) {
        try {
            MediaPlayer mp = new MediaPlayer();
            mediaPlayer = mp;
            mp.setDisplay(surfaceView.getHolder());
            mp.setScreenOnWhilePlaying(true);

            if (Build.VERSION.SDK_INT >= 21) {
                mp.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                        .build());
            }

            mp.setOnPreparedListener(player -> {
                if (gen != playGeneration.get() || isFinishing()) return;
                handler.removeCallbacks(watchdogRunnable);
                isPrepared = true;
                loadingBox.setVisibility(View.GONE);
                errorBox.setVisibility(View.GONE);
                videoW = Math.max(1, player.getVideoWidth());
                videoH = Math.max(1, player.getVideoHeight());
                applyVideoScaling();
                player.start();
                btnPlayPause.setText("Pausar");
                updateVodProgress();
                scheduleHideOsd();
            });

            mp.setOnVideoSizeChangedListener((player, width, height) -> {
                if (width > 0 && height > 0) {
                    videoW = width;
                    videoH = height;
                    applyVideoScaling();
                }
            });

            mp.setOnInfoListener((player, what, extra) -> {
                if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START) {
                    loadingLabel.setText("Carregando buffer...");
                    loadingBox.setVisibility(View.VISIBLE);
                } else if (what == MediaPlayer.MEDIA_INFO_BUFFERING_END
                        || what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                    loadingBox.setVisibility(View.GONE);
                }
                return false;
            });

            mp.setOnErrorListener((player, what, extra) -> {
                if (gen != playGeneration.get()) return true;
                handler.removeCallbacks(watchdogRunnable);
                advanceSourceOrFail("Erro de decodificação (" + what + "/" + extra + ")");
                return true;
            });

            mp.setOnCompletionListener(player -> {
                if (gen != playGeneration.get()) return;
                if (request.isLive) {
                    // Live HLS stream dropped — reconnect automatically
                    startCurrentSource();
                } else {
                    btnPlayPause.setText("Reproduzir");
                    setOsdVisible(true);
                }
            });

            mp.setDataSource(this, Uri.parse(finalUrl), headers);
            mp.prepareAsync();
        } catch (Throwable t) {
            handler.removeCallbacks(watchdogRunnable);
            advanceSourceOrFail(t.getMessage() != null ? t.getMessage() : "Falha ao abrir stream");
        }
    }

    private void advanceSourceOrFail(String reason) {
        if (request != null && currentSourceIndex + 1 < request.sources.size()) {
            currentSourceIndex++;
            startCurrentSource();
            return;
        }
        releasePlayer();
        loadingBox.setVisibility(View.GONE);
        errorMsgTv.setText(reason + "\nTodas as " + (request != null ? request.sources.size() : 1) + " fontes falharam.");
        errorBox.setVisibility(View.VISIBLE);
        setOsdVisible(false);
        if (errorRetryBtn != null) errorRetryBtn.post(errorRetryBtn::requestFocus);
    }

    private void releasePlayer() {
        handler.removeCallbacks(watchdogRunnable);
        isPrepared = false;
        if (mediaPlayer != null) {
            try {
                mediaPlayer.reset();
                mediaPlayer.release();
            } catch (Throwable ignored) {
            }
            mediaPlayer = null;
        }
    }

    private void applyVideoScaling() {
        if (surfaceView == null || root == null) return;
        int screenW = root.getWidth();
        int screenH = root.getHeight();
        if (screenW <= 0 || screenH <= 0) {
            screenW = getResources().getDisplayMetrics().widthPixels;
            screenH = getResources().getDisplayMetrics().heightPixels;
        }
        float videoAspect = (float) videoW / (float) Math.max(1, videoH);
        float screenAspect = (float) screenW / (float) Math.max(1, screenH);

        int targetW = screenW;
        int targetH = screenH;
        if (fillScreen) {
            if (videoAspect > screenAspect) {
                targetW = Math.round(screenH * videoAspect);
                targetH = screenH;
            } else {
                targetW = screenW;
                targetH = Math.round(screenW / videoAspect);
            }
        } else {
            if (videoAspect > screenAspect) {
                targetW = screenW;
                targetH = Math.round(screenW / videoAspect);
            } else {
                targetW = Math.round(screenH * videoAspect);
                targetH = screenH;
            }
        }

        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) surfaceView.getLayoutParams();
        lp.width = targetW;
        lp.height = targetH;
        lp.gravity = Gravity.CENTER;
        surfaceView.setLayoutParams(lp);
    }

    // ------------------------------------------------------------------ Controls & OSD

    private boolean canZapChannels() {
        return request != null && request.isLive
                && request.channelList != null && request.channelList.size() > 1
                && request.channelIndex >= 0;
    }

    private void zapChannel(int delta) {
        if (!canZapChannels()) return;
        int size = request.channelList.size();
        int nextIdx = (request.channelIndex + delta + size) % size;
        IptvCatalog.LiveChannel ch = request.channelList.get(nextIdx);
        request.channelIndex = nextIdx;
        request.title = ch.name;
        IptvCatalog.EpgEntry now = IptvCatalog.getCurrentProgram(ch);
        IptvCatalog.EpgEntry next = IptvCatalog.getNextProgram(ch);
        StringBuilder sub = new StringBuilder();
        if (now != null) {
            sub.append("Agora: ").append(now.title).append(" (").append(now.timeRange()).append(")");
            if (next != null) sub.append("   ·   A seguir: ").append(next.title);
        } else {
            sub.append(ch.category != null ? ch.category : "Transmissão ao Vivo");
        }
        request.subtitle = sub.toString();
        request.sources.clear();
        request.sources.addAll(ch.sources);
        currentSourceIndex = 0;
        startCurrentSource();
    }

    private void togglePlayPause() {
        if (mediaPlayer == null || !isPrepared) return;
        try {
            if (mediaPlayer.isPlaying()) {
                mediaPlayer.pause();
                btnPlayPause.setText("Reproduzir");
                setOsdVisible(true);
            } else {
                mediaPlayer.start();
                btnPlayPause.setText("Pausar");
                scheduleHideOsd();
            }
        } catch (Throwable ignored) {
        }
    }

    private void cycleSource() {
        if (request == null || request.sources.size() <= 1) return;
        currentSourceIndex = (currentSourceIndex + 1) % request.sources.size();
        startCurrentSource();
    }

    private void toggleAspect() {
        fillScreen = !fillScreen;
        btnAspect.setText(fillScreen ? "Tela: Preencher" : "Tela: Ajustar");
        applyVideoScaling();
    }

    private void seekRelativeMs(int deltaMs) {
        if (mediaPlayer == null || !isPrepared || request.isLive) return;
        try {
            int dur = mediaPlayer.getDuration();
            if (dur <= 0) return;
            int target = Math.max(0, Math.min(dur - 1000, mediaPlayer.getCurrentPosition() + deltaMs));
            mediaPlayer.seekTo(target);
            updateVodProgress();
            setOsdVisible(true);
            scheduleHideOsd();
        } catch (Throwable ignored) {
        }
    }

    private void updateOsdHeader() {
        if (request == null) return;
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setCornerRadius(dp(6));
        if (request.isLive) {
            badgeBg.setColor(0xFFDC2626);
            osdBadgeTv.setText("AO VIVO");
            vodSeekProgress.setVisibility(View.GONE);
            osdTimeTv.setText("Use ▲/▼ ou CH+/CH- para trocar de canal · OK exibe controles");
        } else {
            badgeBg.setColor(0xFF7C3AED);
            osdBadgeTv.setText("ON DEMAND");
            vodSeekProgress.setVisibility(View.VISIBLE);
        }
        osdBadgeTv.setBackground(badgeBg);
        osdTitleTv.setText(request.title != null ? request.title : "Player");
        osdSubtitleTv.setText(request.subtitle != null ? request.subtitle : "");
        if (!request.sources.isEmpty() && currentSourceIndex < request.sources.size()) {
            IptvCatalog.StreamSource src = request.sources.get(currentSourceIndex);
            osdSourceTv.setText(String.format(Locale.getDefault(),
                    "Fonte %d/%d · %s",
                    currentSourceIndex + 1,
                    request.sources.size(),
                    src.displayLabel(currentSourceIndex)));
        }
        btnSwitchSource.setVisibility(request.sources.size() > 1 ? View.VISIBLE : View.GONE);
    }

    private void updateVodProgress() {
        if (request == null || request.isLive || mediaPlayer == null || !isPrepared) return;
        try {
            int pos = mediaPlayer.getCurrentPosition();
            int dur = mediaPlayer.getDuration();
            if (dur > 0) {
                vodSeekProgress.setProgress((int) ((pos * 1000L) / dur));
                osdTimeTv.setText(formatMs(pos) + " / " + formatMs(dur)
                        + "   ·   ◀ / ▶ avança ou retrocede 15s");
            }
        } catch (Throwable ignored) {
        }
    }

    private static String formatMs(int ms) {
        int totalSec = Math.max(0, ms / 1000);
        int h = totalSec / 3600;
        int m = (totalSec % 3600) / 60;
        int s = totalSec % 60;
        if (h > 0) return String.format(Locale.getDefault(), "%d:%02d:%02d", h, m, s);
        return String.format(Locale.getDefault(), "%02d:%02d", m, s);
    }

    private void setOsdVisible(boolean visible) {
        osdVisible = visible;
        handler.removeCallbacks(hideOsdRunnable);
        if (visible) {
            osdLayer.setVisibility(View.VISIBLE);
            osdLayer.animate().alpha(1f).setDuration(160).start();
            if (btnPlayPause != null && errorBox.getVisibility() != View.VISIBLE) {
                btnPlayPause.post(btnPlayPause::requestFocus);
            }
            scheduleHideOsd();
        } else {
            osdLayer.animate().alpha(0f).setDuration(180)
                    .withEndAction(() -> {
                        if (!osdVisible) osdLayer.setVisibility(View.GONE);
                    }).start();
        }
    }

    private void scheduleHideOsd() {
        handler.removeCallbacks(hideOsdRunnable);
        if (osdVisible) {
            handler.postDelayed(hideOsdRunnable, OSD_HIDE_MS);
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();

            if (code == KeyEvent.KEYCODE_CHANNEL_UP) {
                zapChannel(1);
                return true;
            }
            if (code == KeyEvent.KEYCODE_CHANNEL_DOWN) {
                zapChannel(-1);
                return true;
            }
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
                togglePlayPause();
                return true;
            }
            if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_INFO) {
                setOsdVisible(!osdVisible);
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                if (osdVisible && errorBox.getVisibility() != View.VISIBLE) {
                    setOsdVisible(false);
                    return true;
                }
                finish();
                return true;
            }

            // When OSD is hidden and no error panel is shown, remote arrows control playback directly
            if (!osdVisible && errorBox.getVisibility() != View.VISIBLE) {
                if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER) {
                    setOsdVisible(true);
                    return true;
                }
                if (code == KeyEvent.KEYCODE_DPAD_UP && canZapChannels()) {
                    zapChannel(-1);
                    return true;
                }
                if (code == KeyEvent.KEYCODE_DPAD_DOWN && canZapChannels()) {
                    zapChannel(1);
                    return true;
                }
                if (code == KeyEvent.KEYCODE_DPAD_LEFT) {
                    if (request.isLive) {
                        setOsdVisible(true);
                    } else {
                        seekRelativeMs(-15000);
                    }
                    return true;
                }
                if (code == KeyEvent.KEYCODE_DPAD_RIGHT) {
                    if (request.isLive) {
                        cycleSource();
                    } else {
                        seekRelativeMs(15000);
                    }
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
