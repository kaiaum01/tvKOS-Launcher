package com.techgenius.tvoslauncher;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Native Android TV activity integrating Saimo IPTV directly into the tvOS Launcher APK:
 * - Canais ao Vivo & EPG: https://canais-saimo.pages.dev/
 * - Filmes & Séries VOD:  https://filmes-saimo.pages.dev/
 *
 * Includes hardware-accelerated fullscreen HTML5/HLS playback, TV remote D-Pad focus
 * styling, auto-hiding tvOS glass navigation bar, and direct OTA update check.
 */
public class SaimoIptvActivity extends Activity {

    public static final String EXTRA_MODE = "saimo_mode";
    public static final String EXTRA_URL = "saimo_url";
    public static final String MODE_CHANNELS = "channels";
    public static final String MODE_MOVIES = "movies";

    private static final String TV_CHROME_UA =
            "Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

    private static final long BAR_AUTO_HIDE_MS = 5000L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView webView;
    private FrameLayout fullscreenContainer;
    private View customVideoView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private LinearLayout topBar;
    private TextView tabChannels;
    private TextView tabMovies;
    private TextView btnReload;
    private TextView btnUpdate;
    private TextView btnExit;
    private ProgressBar progressBar;
    private LinearLayout errorOverlay;
    private TextView errorSubtitle;
    private TextView retryBtn;
    private TextView toastBadge;

    private String currentMode = MODE_CHANNELS;
    private String currentUrl = BuildRepoConfig.SAIMO_CHANNELS_URL;
    private boolean topBarVisible = true;
    private long lastBackPressMs = 0L;

    private final Runnable hideTopBarRunnable = () -> setTopBarVisible(false);
    private final Runnable hideToastRunnable = () -> {
        if (toastBadge != null) {
            toastBadge.animate().alpha(0f).setDuration(220)
                    .withEndAction(() -> toastBadge.setVisibility(View.GONE)).start();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersiveUi();
        resolveIntent(getIntent());
        buildUi();
        setContentView(root);
        loadPortal(currentMode, currentUrl);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        resolveIntent(intent);
        loadPortal(currentMode, currentUrl);
    }

    private void resolveIntent(Intent intent) {
        String mode = intent != null ? intent.getStringExtra(EXTRA_MODE) : null;
        String url = intent != null ? intent.getStringExtra(EXTRA_URL) : null;
        if (MODE_MOVIES.equals(mode)) {
            currentMode = MODE_MOVIES;
            currentUrl = (url != null && !url.trim().isEmpty()) ? url.trim() : BuildRepoConfig.SAIMO_MOVIES_URL;
        } else {
            currentMode = MODE_CHANNELS;
            currentUrl = (url != null && !url.trim().isEmpty()) ? url.trim() : BuildRepoConfig.SAIMO_CHANNELS_URL;
        }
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

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        exitFullscreenVideo();
        if (webView != null) {
            try {
                webView.stopLoading();
                webView.loadUrl("about:blank");
                webView.destroy();
            } catch (Throwable ignored) {
            }
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF060913);
        root.setKeepScreenOn(true);

        // 1. Hardware-accelerated WebView for Saimo TV / Saimo Filmes
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF060913);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSupportZoom(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setUserAgentString(TV_CHROME_UA);

        try {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(webView, true);
        } catch (Throwable ignored) {
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return false;
                String scheme = uri.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    return false;
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (progressBar != null) progressBar.setVisibility(View.GONE);
                injectTvFocusEnhancements(view);
                scheduleAutoHideTopBar();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    String desc = error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "Falha de conexão";
                    showErrorOverlay(desc);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (progressBar == null) return;
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customVideoView != null) {
                    if (callback != null) callback.onCustomViewHidden();
                    return;
                }
                customVideoView = view;
                customViewCallback = callback;
                setTopBarVisible(false);
                fullscreenContainer.removeAllViews();
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                fullscreenContainer.setVisibility(View.VISIBLE);
                webView.setVisibility(View.GONE);
                applyImmersiveUi();
            }

            @Override
            public void onHideCustomView() {
                exitFullscreenVideo();
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // 2. Fullscreen HTML5/HLS video container
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.setVisibility(View.GONE);
        root.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // 3. Slim cyan loading bar at top edge
        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setIndeterminate(false);
        if (Build.VERSION.SDK_INT >= 21) {
            progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF38BDF8));
            progressBar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x22FFFFFF));
        }
        FrameLayout.LayoutParams progLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
        progLp.gravity = Gravity.TOP;
        root.addView(progressBar, progLp);

        // 4. Auto-hiding tvOS Glass floating navigation bar
        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(16), dp(10), dp(16), dp(10));
        GradientDrawable barBg = new GradientDrawable();
        barBg.setColor(0xDF0E1422);
        barBg.setCornerRadius(dp(18));
        barBg.setStroke(Math.max(1, dp(1)), 0x38FFFFFF);
        topBar.setBackground(barBg);

        TextView brand = new TextView(this);
        brand.setText("SAIMO IPTV");
        brand.setTextColor(0xFF38BDF8);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        LinearLayout.LayoutParams brandLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        brandLp.setMarginEnd(dp(14));
        topBar.addView(brand, brandLp);

        tabChannels = createBarButton("Canais ao Vivo", () -> {
            loadPortal(MODE_CHANNELS, BuildRepoConfig.SAIMO_CHANNELS_URL);
            scheduleAutoHideTopBar();
        });
        tabMovies = createBarButton("Filmes & Séries", () -> {
            loadPortal(MODE_MOVIES, BuildRepoConfig.SAIMO_MOVIES_URL);
            scheduleAutoHideTopBar();
        });
        btnReload = createBarButton("Recarregar", () -> {
            hideErrorOverlay();
            if (webView != null) webView.reload();
            scheduleAutoHideTopBar();
        });
        btnUpdate = createBarButton("Atualizações (v" + AppUpdater.getCurrentVersion(this) + ")", () -> {
            AppUpdater.manualCheckAndPrompt(this, null);
        });
        btnExit = createBarButton("Launcher", this::finish);

        addBarButton(tabChannels);
        addBarButton(tabMovies);
        addBarButton(btnReload);
        addBarButton(btnUpdate);
        addBarButton(btnExit);

        FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        barLp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        barLp.topMargin = dp(14);
        root.addView(topBar, barLp);

        // 5. Offline / Error glass overlay
        errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setPadding(dp(32), dp(28), dp(32), dp(28));
        GradientDrawable errBg = new GradientDrawable();
        errBg.setColor(0xEE111624);
        errBg.setCornerRadius(dp(22));
        errBg.setStroke(Math.max(1, dp(1)), 0x38FFFFFF);
        errorOverlay.setBackground(errBg);
        errorOverlay.setVisibility(View.GONE);

        TextView errTitle = new TextView(this);
        errTitle.setText("Não foi possível carregar o Saimo IPTV");
        errTitle.setTextColor(Color.WHITE);
        errTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        errTitle.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        errTitle.setGravity(Gravity.CENTER);
        errorOverlay.addView(errTitle);

        errorSubtitle = new TextView(this);
        errorSubtitle.setTextColor(0xB8FFFFFF);
        errorSubtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errorSubtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams esLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        esLp.topMargin = dp(10);
        esLp.bottomMargin = dp(20);
        errorOverlay.addView(errorSubtitle, esLp);

        LinearLayout errActions = new LinearLayout(this);
        errActions.setOrientation(LinearLayout.HORIZONTAL);
        errActions.setGravity(Gravity.CENTER);

        retryBtn = createBarButton("Tentar novamente", () -> {
            hideErrorOverlay();
            loadPortal(currentMode, currentUrl);
        });
        TextView switchBtn = createBarButton("Alternar Canais/Filmes", () -> {
            hideErrorOverlay();
            if (MODE_CHANNELS.equals(currentMode)) {
                loadPortal(MODE_MOVIES, BuildRepoConfig.SAIMO_MOVIES_URL);
            } else {
                loadPortal(MODE_CHANNELS, BuildRepoConfig.SAIMO_CHANNELS_URL);
            }
        });
        TextView closeBtn = createBarButton("Voltar ao Launcher", this::finish);

        LinearLayout.LayoutParams eaLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        eaLp.setMarginEnd(dp(10));
        errActions.addView(retryBtn, eaLp);
        errActions.addView(switchBtn, new LinearLayout.LayoutParams(eaLp));
        errActions.addView(closeBtn);
        errorOverlay.addView(errActions);

        FrameLayout.LayoutParams errLp = new FrameLayout.LayoutParams(
                dp(540), ViewGroup.LayoutParams.WRAP_CONTENT);
        errLp.gravity = Gravity.CENTER;
        root.addView(errorOverlay, errLp);

        // 6. Floating glass toast badge (e.g. Back to exit / Menu hint)
        toastBadge = new TextView(this);
        toastBadge.setTextColor(Color.WHITE);
        toastBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        toastBadge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        toastBadge.setPadding(dp(18), dp(10), dp(18), dp(10));
        GradientDrawable toastBg = new GradientDrawable();
        toastBg.setColor(0xE0111827);
        toastBg.setCornerRadius(dp(16));
        toastBg.setStroke(Math.max(1, dp(1)), 0x38FFFFFF);
        toastBadge.setBackground(toastBg);
        toastBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams tbLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tbLp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        tbLp.bottomMargin = dp(28);
        root.addView(toastBadge, tbLp);
    }

    private void addBarButton(TextView btn) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMarginEnd(dp(8));
        topBar.addView(btn, lp);
    }

    private TextView createBarButton(String label, Runnable onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        tv.setPadding(dp(14), dp(8), dp(14), dp(8));
        tv.setFocusable(true);
        tv.setClickable(true);
        tv.setOnFocusChangeListener((v, hasFocus) -> {
            updateBarButtonStyle(tv, hasFocus, isActiveTab(tv));
            if (hasFocus) {
                handler.removeCallbacks(hideTopBarRunnable);
            }
        });
        tv.setOnClickListener(v -> {
            if (onClick != null) onClick.run();
        });
        updateBarButtonStyle(tv, false, false);
        return tv;
    }

    private boolean isActiveTab(TextView tv) {
        return (tv == tabChannels && MODE_CHANNELS.equals(currentMode))
                || (tv == tabMovies && MODE_MOVIES.equals(currentMode));
    }

    private void updateBarButtonStyle(TextView tv, boolean focused, boolean active) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        if (focused) {
            bg.setColor(Color.WHITE);
            tv.setTextColor(0xFF0A0E17);
        } else if (active) {
            bg.setColor(0xFF0284C7);
            bg.setStroke(Math.max(1, dp(1)), 0x66FFFFFF);
            tv.setTextColor(Color.WHITE);
        } else {
            bg.setColor(0x22FFFFFF);
            bg.setStroke(Math.max(1, dp(1)), 0x26FFFFFF);
            tv.setTextColor(0xE0FFFFFF);
        }
        tv.setBackground(bg);
        tv.animate().scaleX(focused ? 1.05f : 1f).scaleY(focused ? 1.05f : 1f).setDuration(110).start();
    }

    private void refreshTabStyles() {
        if (tabChannels != null) updateBarButtonStyle(tabChannels, tabChannels.isFocused(), MODE_CHANNELS.equals(currentMode));
        if (tabMovies != null) updateBarButtonStyle(tabMovies, tabMovies.isFocused(), MODE_MOVIES.equals(currentMode));
    }

    private void loadPortal(String mode, String url) {
        currentMode = mode;
        currentUrl = url;
        hideErrorOverlay();
        refreshTabStyles();
        if (progressBar != null) {
            progressBar.setProgress(12);
            progressBar.setVisibility(View.VISIBLE);
        }
        if (webView != null) {
            webView.loadUrl(url);
            webView.requestFocus();
        }
        showGlassToast(MODE_MOVIES.equals(mode)
                ? "Saimo Filmes · Pressione MENU para trocar entre Canais e Filmes"
                : "Saimo Canais ao Vivo · Pressione MENU para alternar para Filmes");
        scheduleAutoHideTopBar();
    }

    private void setTopBarVisible(boolean visible) {
        topBarVisible = visible;
        if (topBar == null) return;
        handler.removeCallbacks(hideTopBarRunnable);
        if (visible) {
            topBar.setVisibility(View.VISIBLE);
            topBar.animate().alpha(1f).translationY(0f).setDuration(180).start();
            TextView focusTarget = MODE_MOVIES.equals(currentMode) ? tabMovies : tabChannels;
            if (focusTarget != null) focusTarget.post(focusTarget::requestFocus);
        } else {
            topBar.animate().alpha(0f).translationY(-dp(24)).setDuration(180)
                    .withEndAction(() -> {
                        if (!topBarVisible && topBar != null) {
                            topBar.setVisibility(View.GONE);
                        }
                    }).start();
            if (webView != null && fullscreenContainer.getVisibility() != View.VISIBLE) {
                webView.requestFocus();
            }
        }
    }

    private void scheduleAutoHideTopBar() {
        handler.removeCallbacks(hideTopBarRunnable);
        handler.postDelayed(hideTopBarRunnable, BAR_AUTO_HIDE_MS);
    }

    private void showErrorOverlay(String detail) {
        if (errorOverlay == null) return;
        if (progressBar != null) progressBar.setVisibility(View.GONE);
        if (errorSubtitle != null) {
            errorSubtitle.setText(currentUrl + "\n" + detail);
        }
        errorOverlay.setVisibility(View.VISIBLE);
        if (retryBtn != null) retryBtn.post(retryBtn::requestFocus);
    }

    private void hideErrorOverlay() {
        if (errorOverlay != null) errorOverlay.setVisibility(View.GONE);
    }

    private void showGlassToast(String msg) {
        if (toastBadge == null) return;
        handler.removeCallbacks(hideToastRunnable);
        toastBadge.setText(msg);
        toastBadge.setVisibility(View.VISIBLE);
        toastBadge.setAlpha(0f);
        toastBadge.animate().alpha(1f).setDuration(180).start();
        handler.postDelayed(hideToastRunnable, 3400L);
    }

    private void exitFullscreenVideo() {
        if (customVideoView != null) {
            if (fullscreenContainer != null) {
                fullscreenContainer.removeAllViews();
                fullscreenContainer.setVisibility(View.GONE);
            }
            customVideoView = null;
            if (customViewCallback != null) {
                try {
                    customViewCallback.onCustomViewHidden();
                } catch (Throwable ignored) {
                }
                customViewCallback = null;
            }
            if (webView != null) {
                webView.setVisibility(View.VISIBLE);
                webView.requestFocus();
            }
        }
    }

    private void injectTvFocusEnhancements(WebView view) {
        if (view == null) return;
        String js = "(function(){"
                + "if(document.getElementById('saimo-tv-focus-css')) return;"
                + "var st=document.createElement('style');"
                + "st.id='saimo-tv-focus-css';"
                + "st.textContent='a:focus,button:focus,[tabindex]:focus,input:focus{outline:3px solid #38bdf8 !important;outline-offset:2px !important;box-shadow:0 0 16px rgba(56,189,248,0.65) !important;}';"
                + "document.head && document.head.appendChild(st);"
                + "})();";
        try {
            view.evaluateJavascript(js, null);
        } catch (Throwable ignored) {
        }
    }

    private void toggleVideoPlaybackJs() {
        if (webView == null) return;
        String js = "(function(){var v=document.querySelector('video');if(!v)return;if(v.paused)v.play();else v.pause();})();";
        try {
            webView.evaluateJavascript(js, null);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            if (code == KeyEvent.KEYCODE_MENU
                    || code == KeyEvent.KEYCODE_INFO
                    || code == KeyEvent.KEYCODE_GUIDE
                    || code == KeyEvent.KEYCODE_BOOKMARK) {
                setTopBarVisible(!topBarVisible);
                return true;
            }
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                    || code == KeyEvent.KEYCODE_MEDIA_PLAY
                    || code == KeyEvent.KEYCODE_MEDIA_PAUSE) {
                toggleVideoPlaybackJs();
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_DOWN && topBarVisible && topBar != null && topBar.hasFocus()) {
                setTopBarVisible(false);
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                if (customVideoView != null) {
                    exitFullscreenVideo();
                    return true;
                }
                if (errorOverlay != null && errorOverlay.getVisibility() == View.VISIBLE) {
                    finish();
                    return true;
                }
                if (topBarVisible) {
                    setTopBarVisible(false);
                    return true;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs < 2500L) {
                    finish();
                } else {
                    lastBackPressMs = now;
                    showGlassToast("Pressione Voltar novamente para sair · MENU abre barra Saimo");
                }
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
