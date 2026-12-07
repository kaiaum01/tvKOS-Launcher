package com.techgenius.tvoslauncher;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native 10-foot Android TV interface for Live TV (with real-time EPG) and Cinema VOD
 * (Movies & Series with posters, A-Z catalog, seasons/episodes picker, and native hardware player).
 */
public class IptvHubActivity extends Activity {

    public static final String EXTRA_MODE = "hub_mode";
    public static final String MODE_LIVE = "live";
    public static final String MODE_VOD = "vod";

    private static final String VOD_TAB_FEATURED = "featured";
    private static final String VOD_TAB_MOVIES = "movies";
    private static final String VOD_TAB_SERIES = "series";

    private static final int MAX_GRID_BATCH = 120;
    private static final String[] LETTERS = {
            "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
            "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "#"
    };

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService netPool = Executors.newFixedThreadPool(2);
    private final ExecutorService imgPool = Executors.newFixedThreadPool(4);

    private String activeMode = MODE_LIVE;
    private String activeCategory = "Todos";
    private String activeSearchQuery = "";
    private String activeVodTab = VOD_TAB_FEATURED;
    private String activeLetter = "A";
    private int currentGridLimit = MAX_GRID_BATCH;

    private List<IptvCatalog.LiveChannel> allChannels = new ArrayList<>();
    private List<IptvCatalog.LiveChannel> filteredChannels = new ArrayList<>();
    private List<IptvCatalog.VodRow> featuredRows = new ArrayList<>();
    private List<IptvCatalog.VodItem> currentLetterItems = new ArrayList<>();
    private Set<String> favoriteIds = Collections.emptySet();
    private IptvCatalog.LiveChannel focusedChannel = null;

    // Root views
    private FrameLayout root;
    private TextView tabLiveBtn;
    private TextView tabVodBtn;
    private TextView searchBtn;
    private TextView refreshBtn;
    private TextView exitBtn;
    private TextView searchBadgeTv;
    private FrameLayout contentHost;
    private LinearLayout loadingOverlay;
    private TextView loadingText;

    // Live TV views
    private LinearLayout liveRoot;
    private LinearLayout categoryListContainer;
    private LinearLayout liveGridContainer;
    private ImageView heroLogoIv;
    private TextView heroChannelNameTv;
    private TextView heroChannelMetaTv;
    private TextView heroEpgNowTv;
    private ProgressBar heroEpgProgress;
    private TextView heroEpgNextTv;
    private TextView heroEpgDescTv;

    // VOD views
    private LinearLayout vodRoot;
    private TextView vodFeaturedBtn;
    private TextView vodMoviesBtn;
    private TextView vodSeriesBtn;
    private HorizontalScrollView letterBarScroll;
    private LinearLayout letterBarContainer;
    private LinearLayout vodBodyContainer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersive();

        String m = getIntent() != null ? getIntent().getStringExtra(EXTRA_MODE) : null;
        activeMode = MODE_VOD.equals(m) ? MODE_VOD : MODE_LIVE;
        favoriteIds = IptvCatalog.getFavoriteChannelIds(this);

        buildRootUi();
        setContentView(root);
        switchMode(activeMode, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String m = intent != null ? intent.getStringExtra(EXTRA_MODE) : null;
        if (MODE_VOD.equals(m) || MODE_LIVE.equals(m)) {
            switchMode(m, false);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        netPool.shutdownNow();
        imgPool.shutdownNow();
        super.onDestroy();
    }

    private void applyImmersive() {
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

    // ------------------------------------------------------------------ Root Layout

    private void buildRootUi() {
        root = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{0xFF070C18, 0xFF0B1325, 0xFF050811});
        root.setBackground(bg);

        LinearLayout shell = new LinearLayout(this);
        shell.setOrientation(LinearLayout.VERTICAL);

        // Top Navigation Bar
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(dp(28), dp(16), dp(28), dp(14));
        topBar.setBackgroundColor(0x99060A14);

        TextView brand = new TextView(this);
        brand.setText("TV & CINEMA");
        brand.setTextColor(0xFF38BDF8);
        brand.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        brand.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        LinearLayout.LayoutParams brandLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        brandLp.setMarginEnd(dp(22));
        topBar.addView(brand, brandLp);

        tabLiveBtn = createTopButton("TV ao Vivo", () -> switchMode(MODE_LIVE, false));
        tabVodBtn = createTopButton("Filmes & Séries", () -> switchMode(MODE_VOD, false));

        addMarginEnd(topBar, tabLiveBtn, dp(10));
        addMarginEnd(topBar, tabVodBtn, dp(16));

        searchBadgeTv = new TextView(this);
        searchBadgeTv.setTextColor(0xFF38BDF8);
        searchBadgeTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        searchBadgeTv.setVisibility(View.GONE);
        topBar.addView(searchBadgeTv);

        View spacer = new View(this);
        topBar.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        searchBtn = createTopButton("Buscar", this::showSearchDialog);
        refreshBtn = createTopButton("Atualizar", () -> {
            if (MODE_LIVE.equals(activeMode)) {
                loadLiveCatalog(true);
            } else {
                loadVodFeatured(true);
            }
        });
        exitBtn = createTopButton("Início", this::finish);

        addMarginEnd(topBar, searchBtn, dp(8));
        addMarginEnd(topBar, refreshBtn, dp(8));
        topBar.addView(exitBtn);

        shell.addView(topBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Divider hairline
        View line = new View(this);
        line.setBackgroundColor(0x1EFFFFFF);
        shell.addView(line, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1))));

        // Main Content Host
        contentHost = new FrameLayout(this);
        shell.addView(contentHost, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        buildLiveLayout();
        buildVodLayout();
        contentHost.addView(liveRoot, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        contentHost.addView(vodRoot, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.addView(shell, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Centered Glass Loading Overlay
        loadingOverlay = new LinearLayout(this);
        loadingOverlay.setOrientation(LinearLayout.HORIZONTAL);
        loadingOverlay.setGravity(Gravity.CENTER_VERTICAL);
        loadingOverlay.setPadding(dp(24), dp(16), dp(24), dp(16));
        GradientDrawable lBg = new GradientDrawable();
        lBg.setColor(0xEE0B1222);
        lBg.setCornerRadius(dp(18));
        lBg.setStroke(Math.max(1, dp(1)), 0x3AFFFFFF);
        loadingOverlay.setBackground(lBg);
        loadingOverlay.setVisibility(View.GONE);

        ProgressBar pb = new ProgressBar(this);
        LinearLayout.LayoutParams pbLp = new LinearLayout.LayoutParams(dp(24), dp(24));
        pbLp.setMarginEnd(dp(14));
        loadingOverlay.addView(pb, pbLp);

        loadingText = new TextView(this);
        loadingText.setTextColor(Color.WHITE);
        loadingText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        loadingText.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        loadingOverlay.addView(loadingText);

        FrameLayout.LayoutParams loLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        loLp.gravity = Gravity.CENTER;
        root.addView(loadingOverlay, loLp);
    }

    private void addMarginEnd(LinearLayout parent, View child, int marginPx) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMarginEnd(marginPx);
        parent.addView(child, lp);
    }

    private TextView createTopButton(String label, Runnable onClick) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        tv.setPadding(dp(16), dp(8), dp(16), dp(8));
        tv.setFocusable(true);
        tv.setClickable(true);
        tv.setOnFocusChangeListener((v, hasFocus) -> styleTopButton(tv, hasFocus, isTopTabActive(tv)));
        tv.setOnClickListener(v -> {
            if (onClick != null) onClick.run();
        });
        styleTopButton(tv, false, false);
        return tv;
    }

    private boolean isTopTabActive(TextView tv) {
        return (tv == tabLiveBtn && MODE_LIVE.equals(activeMode))
                || (tv == tabVodBtn && MODE_VOD.equals(activeMode));
    }

    private void styleTopButton(TextView tv, boolean focused, boolean active) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        if (focused) {
            bg.setColor(Color.WHITE);
            tv.setTextColor(0xFF070C18);
        } else if (active) {
            bg.setColor(0xFF0284C7);
            bg.setStroke(Math.max(1, dp(1)), 0x55FFFFFF);
            tv.setTextColor(Color.WHITE);
        } else {
            bg.setColor(0x1EFFFFFF);
            bg.setStroke(Math.max(1, dp(1)), 0x26FFFFFF);
            tv.setTextColor(0xDEFFFFFF);
        }
        tv.setBackground(bg);
        tv.animate().scaleX(focused ? 1.05f : 1f).scaleY(focused ? 1.05f : 1f).setDuration(110).start();
    }

    private void refreshTopTabs() {
        styleTopButton(tabLiveBtn, tabLiveBtn.isFocused(), MODE_LIVE.equals(activeMode));
        styleTopButton(tabVodBtn, tabVodBtn.isFocused(), MODE_VOD.equals(activeMode));
    }

    private void showLoading(String msg) {
        loadingText.setText(msg);
        loadingOverlay.setVisibility(View.VISIBLE);
    }

    private void hideLoading() {
        loadingOverlay.setVisibility(View.GONE);
    }

    private void switchMode(String mode, boolean forceRefresh) {
        activeMode = mode;
        activeSearchQuery = "";
        updateSearchBadge();
        refreshTopTabs();

        if (MODE_LIVE.equals(mode)) {
            liveRoot.setVisibility(View.VISIBLE);
            vodRoot.setVisibility(View.GONE);
            if (allChannels.isEmpty() || forceRefresh) {
                loadLiveCatalog(forceRefresh);
            }
        } else {
            liveRoot.setVisibility(View.GONE);
            vodRoot.setVisibility(View.VISIBLE);
            if (featuredRows.isEmpty() || forceRefresh) {
                loadVodFeatured(forceRefresh);
            }
        }
    }

    // ------------------------------------------------------------------ Live TV UI

    private void buildLiveLayout() {
        liveRoot = new LinearLayout(this);
        liveRoot.setOrientation(LinearLayout.HORIZONTAL);

        // Left Categories Sidebar
        ScrollView catScroll = new ScrollView(this);
        catScroll.setVerticalScrollBarEnabled(false);
        catScroll.setBackgroundColor(0x6604070F);
        categoryListContainer = new LinearLayout(this);
        categoryListContainer.setOrientation(LinearLayout.VERTICAL);
        categoryListContainer.setPadding(dp(16), dp(14), dp(14), dp(24));
        catScroll.addView(categoryListContainer, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        liveRoot.addView(catScroll, new LinearLayout.LayoutParams(
                dp(210), ViewGroup.LayoutParams.MATCH_PARENT));

        // Right Area: Live EPG Hero Strip + Channel Grid
        LinearLayout rightCol = new LinearLayout(this);
        rightCol.setOrientation(LinearLayout.VERTICAL);
        rightCol.setPadding(dp(20), dp(14), dp(24), dp(12));

        // EPG Hero Preview Card
        LinearLayout heroCard = new LinearLayout(this);
        heroCard.setOrientation(LinearLayout.HORIZONTAL);
        heroCard.setGravity(Gravity.CENTER_VERTICAL);
        heroCard.setPadding(dp(18), dp(14), dp(18), dp(14));
        GradientDrawable heroBg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xCC111C33, 0x990D1629});
        heroBg.setCornerRadius(dp(18));
        heroBg.setStroke(Math.max(1, dp(1)), 0x2BFFFFFF);
        heroCard.setBackground(heroBg);

        heroLogoIv = new ImageView(this);
        heroLogoIv.setScaleType(ImageView.ScaleType.FIT_CENTER);
        heroLogoIv.setPadding(dp(8), dp(8), dp(8), dp(8));
        GradientDrawable logoBg = new GradientDrawable();
        logoBg.setColor(0x22FFFFFF);
        logoBg.setCornerRadius(dp(12));
        heroLogoIv.setBackground(logoBg);
        LinearLayout.LayoutParams hlLp = new LinearLayout.LayoutParams(dp(84), dp(62));
        hlLp.setMarginEnd(dp(16));
        heroCard.addView(heroLogoIv, hlLp);

        LinearLayout heroInfo = new LinearLayout(this);
        heroInfo.setOrientation(LinearLayout.VERTICAL);

        LinearLayout heroTopLine = new LinearLayout(this);
        heroTopLine.setOrientation(LinearLayout.HORIZONTAL);
        heroTopLine.setGravity(Gravity.CENTER_VERTICAL);

        heroChannelNameTv = new TextView(this);
        heroChannelNameTv.setText("Selecione um canal");
        heroChannelNameTv.setTextColor(Color.WHITE);
        heroChannelNameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        heroChannelNameTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        heroChannelNameTv.setSingleLine(true);
        heroChannelNameTv.setEllipsize(TextUtils.TruncateAt.END);
        heroTopLine.addView(heroChannelNameTv, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        heroChannelMetaTv = new TextView(this);
        heroChannelMetaTv.setTextColor(0xFF38BDF8);
        heroChannelMetaTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        heroChannelMetaTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        heroTopLine.addView(heroChannelMetaTv);

        heroInfo.addView(heroTopLine);

        heroEpgNowTv = new TextView(this);
        heroEpgNowTv.setText("Carregando programação ao vivo...");
        heroEpgNowTv.setTextColor(0xEEFFFFFF);
        heroEpgNowTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        heroEpgNowTv.setSingleLine(true);
        heroEpgNowTv.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams nowLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        nowLp.topMargin = dp(4);
        heroInfo.addView(heroEpgNowTv, nowLp);

        heroEpgProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        heroEpgProgress.setMax(100);
        if (Build.VERSION.SDK_INT >= 21) {
            heroEpgProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF38BDF8));
            heroEpgProgress.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x28FFFFFF));
        }
        LinearLayout.LayoutParams epLp = new LinearLayout.LayoutParams(
                dp(320), dp(4));
        epLp.topMargin = dp(5);
        epLp.bottomMargin = dp(4);
        heroInfo.addView(heroEpgProgress, epLp);

        heroEpgNextTv = new TextView(this);
        heroEpgNextTv.setTextColor(0x99FFFFFF);
        heroEpgNextTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        heroEpgNextTv.setSingleLine(true);
        heroEpgNextTv.setEllipsize(TextUtils.TruncateAt.END);
        heroInfo.addView(heroEpgNextTv);

        heroEpgDescTv = new TextView(this);
        heroEpgDescTv.setTextColor(0x88FFFFFF);
        heroEpgDescTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        heroEpgDescTv.setMaxLines(1);
        heroEpgDescTv.setEllipsize(TextUtils.TruncateAt.END);
        heroInfo.addView(heroEpgDescTv);

        heroCard.addView(heroInfo, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        LinearLayout.LayoutParams hcLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hcLp.bottomMargin = dp(12);
        rightCol.addView(heroCard, hcLp);

        // Scrollable 3-column Channel Grid
        ScrollView gridScroll = new ScrollView(this);
        gridScroll.setVerticalScrollBarEnabled(false);
        liveGridContainer = new LinearLayout(this);
        liveGridContainer.setOrientation(LinearLayout.VERTICAL);
        liveGridContainer.setPadding(0, dp(4), 0, dp(24));
        gridScroll.addView(liveGridContainer, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        rightCol.addView(gridScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        liveRoot.addView(rightCol, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
    }

    private void loadLiveCatalog(boolean forceRefresh) {
        showLoading("Carregando canais ao vivo e guia EPG...");
        netPool.execute(() -> {
            try {
                List<IptvCatalog.LiveChannel> channels = IptvCatalog.getChannels(forceRefresh);
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    allChannels = channels;
                    hideLoading();
                    renderLiveCategories();
                    applyLiveFilter();
                });
                // Load EPG asynchronously right after channels so UI appears instantly
                IptvCatalog.getEpg(forceRefresh);
                mainHandler.post(() -> {
                    if (!isFinishing() && MODE_LIVE.equals(activeMode)) {
                        renderLiveGrid();
                        if (focusedChannel != null) {
                            updateHeroEpg(focusedChannel);
                        }
                    }
                });
            } catch (Throwable t) {
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    hideLoading();
                    Toast.makeText(this, "Erro ao carregar canais: " + t.getMessage(), Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void renderLiveCategories() {
        categoryListContainer.removeAllViews();
        List<String> cats = IptvCatalog.extractCategories(allChannels);
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("Todos", allChannels.size());
        int favCount = 0;
        for (IptvCatalog.LiveChannel ch : allChannels) {
            if (favoriteIds.contains(ch.id)) favCount++;
            String c = ch.category != null ? ch.category : "Geral";
            Integer prev = counts.get(c);
            counts.put(c, prev == null ? 1 : prev + 1);
        }
        counts.put("Favoritos", favCount);

        for (String cat : cats) {
            int count = counts.containsKey(cat) ? counts.get(cat) : 0;
            TextView item = new TextView(this);
            item.setText(cat + " (" + count + ")");
            item.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            item.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
            item.setSingleLine(true);
            item.setEllipsize(TextUtils.TruncateAt.END);
            item.setPadding(dp(14), dp(10), dp(14), dp(10));
            item.setFocusable(true);
            item.setClickable(true);
            styleCategoryButton(item, false, cat.equals(activeCategory));
            item.setOnFocusChangeListener((v, hasFocus) -> styleCategoryButton(item, hasFocus, cat.equals(activeCategory)));
            item.setOnClickListener(v -> {
                activeCategory = cat;
                activeSearchQuery = "";
                currentGridLimit = MAX_GRID_BATCH;
                updateSearchBadge();
                renderLiveCategories();
                applyLiveFilter();
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.bottomMargin = dp(6);
            categoryListContainer.addView(item, lp);
        }
    }

    private void styleCategoryButton(TextView tv, boolean focused, boolean selected) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(11));
        if (focused) {
            bg.setColor(Color.WHITE);
            tv.setTextColor(0xFF070C18);
        } else if (selected) {
            bg.setColor(0x3838BDF8);
            bg.setStroke(Math.max(1, dp(1)), 0x8038BDF8);
            tv.setTextColor(Color.WHITE);
        } else {
            bg.setColor(0x10FFFFFF);
            tv.setTextColor(0xCCFFFFFF);
        }
        tv.setBackground(bg);
    }

    private void applyLiveFilter() {
        List<IptvCatalog.LiveChannel> out = new ArrayList<>();
        String q = activeSearchQuery != null ? activeSearchQuery.trim().toLowerCase(Locale.ROOT) : "";
        for (IptvCatalog.LiveChannel ch : allChannels) {
            if (!q.isEmpty()) {
                if (!ch.name.toLowerCase(Locale.ROOT).contains(q)
                        && (ch.category == null || !ch.category.toLowerCase(Locale.ROOT).contains(q))) {
                    continue;
                }
            } else if ("Favoritos".equals(activeCategory)) {
                if (!favoriteIds.contains(ch.id)) continue;
            } else if (!"Todos".equals(activeCategory)) {
                if (!activeCategory.equals(ch.category)) continue;
            }
            out.add(ch);
        }
        filteredChannels = out;
        renderLiveGrid();
        if (!filteredChannels.isEmpty()) {
            updateHeroEpg(filteredChannels.get(0));
        }
    }

    private void renderLiveGrid() {
        liveGridContainer.removeAllViews();
        if (filteredChannels.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText("Favoritos".equals(activeCategory)
                    ? "Nenhum canal favorito ainda. Pressione MENU sobre um canal para favoritar."
                    : "Nenhum canal encontrado nesta categoria.");
            empty.setTextColor(0xAAFFFFFF);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            empty.setPadding(dp(12), dp(28), dp(12), dp(12));
            liveGridContainer.addView(empty);
            return;
        }

        int cols = 3;
        int limit = Math.min(filteredChannels.size(), currentGridLimit);
        LinearLayout row = null;
        View firstCard = null;

        for (int i = 0; i < limit; i++) {
            if (i % cols == 0) {
                row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                rLp.bottomMargin = dp(10);
                liveGridContainer.addView(row, rLp);
            }
            final int chIndex = i;
            final IptvCatalog.LiveChannel ch = filteredChannels.get(i);
            View card = createChannelCard(ch, chIndex);
            if (firstCard == null) firstCard = card;

            LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(0, dp(90), 1f);
            if (i % cols != cols - 1) cLp.setMarginEnd(dp(10));
            row.addView(card, cLp);
        }

        // Pad last row so cards keep uniform width
        if (row != null) {
            int rem = limit % cols;
            if (rem != 0) {
                for (int k = rem; k < cols; k++) {
                    View pad = new View(this);
                    LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(0, dp(90), 1f);
                    if (k != cols - 1) pLp.setMarginEnd(dp(10));
                    row.addView(pad, pLp);
                }
            }
        }

        if (filteredChannels.size() > limit) {
            TextView moreBtn = createTopButton(
                    "Carregar mais canais (" + (filteredChannels.size() - limit) + " restantes)",
                    () -> {
                        currentGridLimit += MAX_GRID_BATCH;
                        renderLiveGrid();
                    });
            LinearLayout.LayoutParams mLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            mLp.gravity = Gravity.CENTER_HORIZONTAL;
            mLp.topMargin = dp(10);
            liveGridContainer.addView(moreBtn, mLp);
        }

        if (firstCard != null && !categoryListContainer.hasFocus()) {
            View target = firstCard;
            target.post(target::requestFocus);
        }
    }

    private View createChannelCard(IptvCatalog.LiveChannel ch, int indexInFiltered) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.HORIZONTAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setPadding(dp(12), dp(10), dp(12), dp(10));
        card.setFocusable(true);
        card.setClickable(true);
        styleChannelCard(card, false);

        ImageView logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setPadding(dp(4), dp(4), dp(4), dp(4));
        GradientDrawable logoBg = new GradientDrawable();
        logoBg.setColor(0x20FFFFFF);
        logoBg.setCornerRadius(dp(10));
        logo.setBackground(logoBg);
        LinearLayout.LayoutParams lLp = new LinearLayout.LayoutParams(dp(54), dp(54));
        lLp.setMarginEnd(dp(12));
        card.addView(logo, lLp);
        bindImageAsync(logo, ch.logoUrl, 128);

        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);

        boolean isFav = favoriteIds.contains(ch.id);
        TextView nameTv = new TextView(this);
        nameTv.setText((isFav ? "★ " : "") + ch.name);
        nameTv.setTextColor(Color.WHITE);
        nameTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        nameTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        nameTv.setSingleLine(true);
        nameTv.setEllipsize(TextUtils.TruncateAt.END);
        info.addView(nameTv);

        IptvCatalog.EpgEntry now = IptvCatalog.getCurrentProgram(ch);
        TextView epgTv = new TextView(this);
        epgTv.setText(now != null ? now.title : (ch.category != null ? ch.category : "Ao Vivo"));
        epgTv.setTextColor(0xB8FFFFFF);
        epgTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        epgTv.setSingleLine(true);
        epgTv.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams eLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        eLp.topMargin = dp(3);
        info.addView(epgTv, eLp);

        String quality = (!ch.sources.isEmpty() && ch.sources.get(0).quality != null)
                ? ch.sources.get(0).quality : "AO VIVO";
        TextView metaTv = new TextView(this);
        metaTv.setText(quality + " · " + ch.sources.size() + (ch.sources.size() > 1 ? " fontes" : " fonte"));
        metaTv.setTextColor(0xFF38BDF8);
        metaTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        metaTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        LinearLayout.LayoutParams mtLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mtLp.topMargin = dp(4);
        info.addView(metaTv, mtLp);

        card.addView(info, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        card.setOnFocusChangeListener((v, hasFocus) -> {
            styleChannelCard(card, hasFocus);
            if (hasFocus) {
                focusedChannel = ch;
                updateHeroEpg(ch);
            }
        });

        card.setOnClickListener(v -> playLiveChannel(ch, indexInFiltered));
        card.setOnLongClickListener(v -> {
            toggleFavoriteForChannel(ch);
            return true;
        });

        return card;
    }

    private void styleChannelCard(LinearLayout card, boolean focused) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        if (focused) {
            bg.setColor(0x3638BDF8);
            bg.setStroke(dp(2), 0xFFFFFFFF);
        } else {
            bg.setColor(0x14FFFFFF);
            bg.setStroke(Math.max(1, dp(1)), 0x1EFFFFFF);
        }
        card.setBackground(bg);
        card.animate().scaleX(focused ? 1.03f : 1f).scaleY(focused ? 1.03f : 1f).setDuration(110).start();
    }

    private void updateHeroEpg(IptvCatalog.LiveChannel ch) {
        if (ch == null) return;
        focusedChannel = ch;
        bindImageAsync(heroLogoIv, ch.logoUrl, 160);
        boolean isFav = favoriteIds.contains(ch.id);
        heroChannelNameTv.setText((isFav ? "★ " : "") + ch.name);
        heroChannelMetaTv.setText(ch.category + " · " + ch.sources.size() + " fonte(s) · MENU: Favorito");

        IptvCatalog.EpgEntry now = IptvCatalog.getCurrentProgram(ch);
        IptvCatalog.EpgEntry next = IptvCatalog.getNextProgram(ch);
        if (now != null) {
            long nowSec = System.currentTimeMillis() / 1000L;
            heroEpgNowTv.setText("Agora (" + now.timeRange() + "): " + now.title);
            heroEpgProgress.setVisibility(View.VISIBLE);
            heroEpgProgress.setProgress(Math.round(now.progress(nowSec) * 100f));
            heroEpgNextTv.setText(next != null ? ("A seguir (" + next.timeRange() + "): " + next.title) : "");
            heroEpgDescTv.setText(now.description != null ? now.description : "");
        } else {
            heroEpgNowTv.setText("Transmissão ao vivo disponível — pressione OK para assistir");
            heroEpgProgress.setVisibility(View.INVISIBLE);
            heroEpgNextTv.setText("Guia EPG sem programação detalhada neste momento");
            heroEpgDescTv.setText("");
        }
    }

    private void toggleFavoriteForChannel(IptvCatalog.LiveChannel ch) {
        if (ch == null) return;
        boolean added = IptvCatalog.toggleFavoriteChannel(this, ch.id);
        favoriteIds = IptvCatalog.getFavoriteChannelIds(this);
        Toast.makeText(this,
                added ? ("★ " + ch.name + " adicionado aos favoritos") : (ch.name + " removido dos favoritos"),
                Toast.LENGTH_SHORT).show();
        renderLiveCategories();
        if ("Favoritos".equals(activeCategory)) {
            applyLiveFilter();
        } else {
            renderLiveGrid();
            updateHeroEpg(ch);
        }
    }

    private void playLiveChannel(IptvCatalog.LiveChannel ch, int idx) {
        if (ch == null || ch.sources.isEmpty()) return;
        TvPlayerActivity.PlaybackRequest req = new TvPlayerActivity.PlaybackRequest();
        req.title = ch.name;
        req.isLive = true;
        IptvCatalog.EpgEntry now = IptvCatalog.getCurrentProgram(ch);
        IptvCatalog.EpgEntry next = IptvCatalog.getNextProgram(ch);
        if (now != null) {
            req.subtitle = "Agora: " + now.title + " (" + now.timeRange() + ")"
                    + (next != null ? "  ·  A seguir: " + next.title : "");
        } else {
            req.subtitle = ch.category != null ? ch.category : "Transmissão ao Vivo";
        }
        req.sources.addAll(ch.sources);
        req.channelList = new ArrayList<>(filteredChannels);
        req.channelIndex = idx;
        TvPlayerActivity.launch(this, req);
    }

    // ------------------------------------------------------------------ Cinema VOD UI

    private void buildVodLayout() {
        vodRoot = new LinearLayout(this);
        vodRoot.setOrientation(LinearLayout.VERTICAL);
        vodRoot.setPadding(dp(26), dp(12), dp(26), dp(12));
        vodRoot.setVisibility(View.GONE);

        // Sub-navigation row: Em Alta | Filmes A-Z | Séries A-Z
        LinearLayout subRow = new LinearLayout(this);
        subRow.setOrientation(LinearLayout.HORIZONTAL);
        subRow.setGravity(Gravity.CENTER_VERTICAL);

        vodFeaturedBtn = createVodSubTab("Em Alta", VOD_TAB_FEATURED);
        vodMoviesBtn = createVodSubTab("Filmes A–Z", VOD_TAB_MOVIES);
        vodSeriesBtn = createVodSubTab("Séries A–Z", VOD_TAB_SERIES);

        addMarginEnd(subRow, vodFeaturedBtn, dp(10));
        addMarginEnd(subRow, vodMoviesBtn, dp(10));
        subRow.addView(vodSeriesBtn);

        LinearLayout.LayoutParams srLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        srLp.bottomMargin = dp(10);
        vodRoot.addView(subRow, srLp);

        // A-Z Letter selector bar (shown in Filmes A-Z & Séries A-Z)
        letterBarScroll = new HorizontalScrollView(this);
        letterBarScroll.setHorizontalScrollBarEnabled(false);
        letterBarScroll.setVisibility(View.GONE);
        letterBarContainer = new LinearLayout(this);
        letterBarContainer.setOrientation(LinearLayout.HORIZONTAL);
        letterBarScroll.addView(letterBarContainer);
        LinearLayout.LayoutParams lbLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lbLp.bottomMargin = dp(12);
        vodRoot.addView(letterBarScroll, lbLp);

        // Scrollable VOD Body
        ScrollView vodScroll = new ScrollView(this);
        vodScroll.setVerticalScrollBarEnabled(false);
        vodBodyContainer = new LinearLayout(this);
        vodBodyContainer.setOrientation(LinearLayout.VERTICAL);
        vodBodyContainer.setPadding(0, dp(4), 0, dp(28));
        vodScroll.addView(vodBodyContainer, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        vodRoot.addView(vodScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
    }

    private TextView createVodSubTab(String label, String tabId) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        tv.setPadding(dp(16), dp(8), dp(16), dp(8));
        tv.setFocusable(true);
        tv.setClickable(true);
        tv.setOnFocusChangeListener((v, hasFocus) -> styleVodSubTab(tv, hasFocus, tabId.equals(activeVodTab)));
        tv.setOnClickListener(v -> selectVodTab(tabId));
        styleVodSubTab(tv, false, tabId.equals(activeVodTab));
        return tv;
    }

    private void styleVodSubTab(TextView tv, boolean focused, boolean active) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(11));
        if (focused) {
            bg.setColor(Color.WHITE);
            tv.setTextColor(0xFF070C18);
        } else if (active) {
            bg.setColor(0xFFE11D48);
            bg.setStroke(Math.max(1, dp(1)), 0x55FFFFFF);
            tv.setTextColor(Color.WHITE);
        } else {
            bg.setColor(0x18FFFFFF);
            tv.setTextColor(0xDDFFFFFF);
        }
        tv.setBackground(bg);
    }

    private void refreshVodSubTabs() {
        styleVodSubTab(vodFeaturedBtn, vodFeaturedBtn.isFocused(), VOD_TAB_FEATURED.equals(activeVodTab));
        styleVodSubTab(vodMoviesBtn, vodMoviesBtn.isFocused(), VOD_TAB_MOVIES.equals(activeVodTab));
        styleVodSubTab(vodSeriesBtn, vodSeriesBtn.isFocused(), VOD_TAB_SERIES.equals(activeVodTab));
    }

    private void selectVodTab(String tabId) {
        activeVodTab = tabId;
        currentGridLimit = MAX_GRID_BATCH;
        refreshVodSubTabs();
        if (VOD_TAB_FEATURED.equals(tabId)) {
            letterBarScroll.setVisibility(View.GONE);
            if (featuredRows.isEmpty()) {
                loadVodFeatured(false);
            } else {
                renderFeaturedRows();
            }
        } else {
            letterBarScroll.setVisibility(View.VISIBLE);
            renderLetterBar();
            loadVodLetter(activeLetter);
        }
    }

    private void renderLetterBar() {
        letterBarContainer.removeAllViews();
        for (String letter : LETTERS) {
            TextView btn = new TextView(this);
            btn.setText(letter);
            btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            btn.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
            btn.setGravity(Gravity.CENTER);
            btn.setPadding(dp(12), dp(7), dp(12), dp(7));
            btn.setFocusable(true);
            btn.setClickable(true);
            styleVodSubTab(btn, false, letter.equals(activeLetter));
            btn.setOnFocusChangeListener((v, hasFocus) -> styleVodSubTab(btn, hasFocus, letter.equals(activeLetter)));
            btn.setOnClickListener(v -> {
                activeLetter = letter;
                activeSearchQuery = "";
                currentGridLimit = MAX_GRID_BATCH;
                updateSearchBadge();
                renderLetterBar();
                loadVodLetter(letter);
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMarginEnd(dp(6));
            letterBarContainer.addView(btn, lp);
        }
    }

    private void loadVodFeatured(boolean forceRefresh) {
        showLoading("Carregando filmes e séries em alta...");
        netPool.execute(() -> {
            try {
                List<IptvCatalog.VodRow> rows = IptvCatalog.getFeaturedRows(forceRefresh);
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    featuredRows = rows;
                    hideLoading();
                    if (VOD_TAB_FEATURED.equals(activeVodTab)) {
                        renderFeaturedRows();
                    }
                });
            } catch (Throwable t) {
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    hideLoading();
                    Toast.makeText(this, "Erro ao carregar catálogo: " + t.getMessage(), Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void renderFeaturedRows() {
        vodBodyContainer.removeAllViews();
        String q = activeSearchQuery != null ? activeSearchQuery.trim().toLowerCase(Locale.ROOT) : "";
        View firstPoster = null;

        for (IptvCatalog.VodRow rowData : featuredRows) {
            List<IptvCatalog.VodItem> matching = new ArrayList<>();
            for (IptvCatalog.VodItem it : rowData.items) {
                if (q.isEmpty() || it.title.toLowerCase(Locale.ROOT).contains(q)) {
                    matching.add(it);
                }
            }
            if (matching.isEmpty()) continue;

            TextView header = new TextView(this);
            header.setText(rowData.title + " (" + matching.size() + ")");
            header.setTextColor(Color.WHITE);
            header.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
            header.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
            LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            hLp.topMargin = dp(8);
            hLp.bottomMargin = dp(10);
            vodBodyContainer.addView(header, hLp);

            HorizontalScrollView hsv = new HorizontalScrollView(this);
            hsv.setHorizontalScrollBarEnabled(false);
            LinearLayout rowLinear = new LinearLayout(this);
            rowLinear.setOrientation(LinearLayout.HORIZONTAL);
            rowLinear.setPadding(dp(2), dp(4), dp(12), dp(12));

            int maxRowItems = Math.min(matching.size(), 40);
            for (int i = 0; i < maxRowItems; i++) {
                IptvCatalog.VodItem item = matching.get(i);
                View card = createPosterCard(item);
                if (firstPoster == null) firstPoster = card;
                LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(dp(146), ViewGroup.LayoutParams.WRAP_CONTENT);
                cLp.setMarginEnd(dp(12));
                rowLinear.addView(card, cLp);
            }

            hsv.addView(rowLinear);
            vodBodyContainer.addView(hsv, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }

        if (vodBodyContainer.getChildCount() == 0) {
            TextView empty = new TextView(this);
            empty.setText("Nenhum título encontrado para \"" + activeSearchQuery + "\". Tente buscar em Filmes A–Z ou Séries A–Z.");
            empty.setTextColor(0xAAFFFFFF);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            empty.setPadding(dp(8), dp(24), dp(8), dp(8));
            vodBodyContainer.addView(empty);
        } else if (firstPoster != null) {
            View target = firstPoster;
            target.post(target::requestFocus);
        }
    }

    private View createPosterCard(IptvCatalog.VodItem item) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(6), dp(6), dp(6), dp(8));
        card.setFocusable(true);
        card.setClickable(true);
        styleChannelCard(card, false);

        FrameLayout posterWrap = new FrameLayout(this);
        ImageView iv = new ImageView(this);
        iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable ph = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xFF1B243B, 0xFF0E1424});
        ph.setCornerRadius(dp(10));
        iv.setBackground(ph);
        posterWrap.addView(iv, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(196)));
        bindImageAsync(iv, item.posterUrl, 342);

        TextView badge = new TextView(this);
        badge.setText(item.isSeries ? "SÉRIE" : "FILME");
        badge.setTextColor(Color.WHITE);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9);
        badge.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        badge.setPadding(dp(7), dp(3), dp(7), dp(3));
        GradientDrawable bBg = new GradientDrawable();
        bBg.setCornerRadius(dp(6));
        bBg.setColor(item.isSeries ? 0xDD7C3AED : 0xDDE11D48);
        badge.setBackground(bBg);
        FrameLayout.LayoutParams bLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bLp.gravity = Gravity.TOP | Gravity.END;
        bLp.setMargins(dp(6), dp(6), dp(6), dp(6));
        posterWrap.addView(badge, bLp);

        card.addView(posterWrap, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(196)));

        TextView titleTv = new TextView(this);
        titleTv.setText(item.title);
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        titleTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        titleTv.setMaxLines(2);
        titleTv.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams tLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tLp.topMargin = dp(7);
        card.addView(titleTv, tLp);

        if (item.year != null && !item.year.isEmpty()) {
            TextView yr = new TextView(this);
            yr.setText(item.year);
            yr.setTextColor(0x99FFFFFF);
            yr.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
            card.addView(yr);
        }

        card.setOnFocusChangeListener((v, hasFocus) -> styleChannelCard(card, hasFocus));
        card.setOnClickListener(v -> openVodItem(item));
        return card;
    }

    private void loadVodLetter(String letter) {
        boolean isSeries = VOD_TAB_SERIES.equals(activeVodTab);
        showLoading("Carregando " + (isSeries ? "séries" : "filmes") + " · Letra " + letter + "...");
        netPool.execute(() -> {
            try {
                List<IptvCatalog.VodItem> items = isSeries
                        ? IptvCatalog.getSeriesByLetter(letter)
                        : IptvCatalog.getMoviesByLetter(letter);
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    currentLetterItems = items;
                    hideLoading();
                    renderVodLetterGrid();
                });
            } catch (Throwable t) {
                mainHandler.post(() -> {
                    if (isFinishing()) return;
                    hideLoading();
                    Toast.makeText(this, "Erro ao carregar letra " + letter, Toast.LENGTH_SHORT).show();
                });
            }
        });
    }

    private void renderVodLetterGrid() {
        vodBodyContainer.removeAllViews();
        String q = activeSearchQuery != null ? activeSearchQuery.trim().toLowerCase(Locale.ROOT) : "";
        List<IptvCatalog.VodItem> list = new ArrayList<>();
        for (IptvCatalog.VodItem it : currentLetterItems) {
            if (q.isEmpty() || it.title.toLowerCase(Locale.ROOT).contains(q)) {
                list.add(it);
            }
        }
        if (list.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText("Nenhum título encontrado na letra " + activeLetter + ".");
            empty.setTextColor(0xAAFFFFFF);
            empty.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            empty.setPadding(dp(8), dp(24), dp(8), dp(8));
            vodBodyContainer.addView(empty);
            return;
        }

        int cols = 3;
        int limit = Math.min(list.size(), currentGridLimit);
        LinearLayout row = null;
        for (int i = 0; i < limit; i++) {
            if (i % cols == 0) {
                row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                rLp.bottomMargin = dp(10);
                vodBodyContainer.addView(row, rLp);
            }
            IptvCatalog.VodItem item = list.get(i);
            View card = createCompactVodCard(item);
            LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(0, dp(76), 1f);
            if (i % cols != cols - 1) cLp.setMarginEnd(dp(10));
            row.addView(card, cLp);
        }

        if (row != null) {
            int rem = limit % cols;
            if (rem != 0) {
                for (int k = rem; k < cols; k++) {
                    View pad = new View(this);
                    LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(0, dp(76), 1f);
                    if (k != cols - 1) pLp.setMarginEnd(dp(10));
                    row.addView(pad, pLp);
                }
            }
        }

        if (list.size() > limit) {
            TextView more = createTopButton(
                    "Carregar mais títulos (" + (list.size() - limit) + " restantes)",
                    () -> {
                        currentGridLimit += MAX_GRID_BATCH;
                        renderVodLetterGrid();
                    });
            LinearLayout.LayoutParams mLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            mLp.gravity = Gravity.CENTER_HORIZONTAL;
            mLp.topMargin = dp(10);
            vodBodyContainer.addView(more, mLp);
        }
    }

    private View createCompactVodCard(IptvCatalog.VodItem item) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_VERTICAL);
        card.setPadding(dp(14), dp(10), dp(14), dp(10));
        card.setFocusable(true);
        card.setClickable(true);
        styleChannelCard(card, false);

        TextView titleTv = new TextView(this);
        titleTv.setText(item.title);
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        titleTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        titleTv.setSingleLine(true);
        titleTv.setEllipsize(TextUtils.TruncateAt.END);
        card.addView(titleTv);

        String sub = item.isSeries
                ? ("Série" + (item.year != null && !item.year.isEmpty() ? " · " + item.year : "")
                + (item.episodeCount > 0 ? " · " + item.episodeCount + " episódios" : ""))
                : ("Filme · " + item.sources.size() + " fonte(s)");
        TextView subTv = new TextView(this);
        subTv.setText(sub);
        subTv.setTextColor(item.isSeries ? 0xFFC084FC : 0xFFFB7185);
        subTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sLp.topMargin = dp(4);
        card.addView(subTv, sLp);

        card.setOnFocusChangeListener((v, hasFocus) -> styleChannelCard(card, hasFocus));
        card.setOnClickListener(v -> openVodItem(item));
        return card;
    }

    private void openVodItem(IptvCatalog.VodItem item) {
        if (item == null) return;
        if (item.isSeries) {
            showLoading("Carregando episódios de " + item.title + "...");
            netPool.execute(() -> {
                try {
                    List<IptvCatalog.EpisodeItem> eps = IptvCatalog.resolveSeriesEpisodes(item);
                    mainHandler.post(() -> {
                        if (isFinishing()) return;
                        hideLoading();
                        if (eps.isEmpty()) {
                            Toast.makeText(this, "Nenhum episódio disponível para " + item.title, Toast.LENGTH_SHORT).show();
                            return;
                        }
                        showEpisodesDialog(item, eps);
                    });
                } catch (Throwable t) {
                    mainHandler.post(() -> {
                        if (isFinishing()) return;
                        hideLoading();
                        Toast.makeText(this, "Erro ao carregar episódios", Toast.LENGTH_SHORT).show();
                    });
                }
            });
        } else {
            showLoading("Preparando " + item.title + "...");
            netPool.execute(() -> {
                try {
                    List<IptvCatalog.StreamSource> sources = IptvCatalog.resolveMovieSources(item);
                    mainHandler.post(() -> {
                        if (isFinishing()) return;
                        hideLoading();
                        if (sources.isEmpty()) {
                            Toast.makeText(this, "Nenhuma fonte ativa encontrada para " + item.title, Toast.LENGTH_SHORT).show();
                            return;
                        }
                        TvPlayerActivity.PlaybackRequest req = new TvPlayerActivity.PlaybackRequest();
                        req.title = item.title;
                        req.subtitle = (item.year != null && !item.year.isEmpty() ? item.year + " · " : "")
                                + "Filme On Demand";
                        req.isLive = false;
                        req.sources.addAll(sources);
                        TvPlayerActivity.launch(this, req);
                    });
                } catch (Throwable t) {
                    mainHandler.post(() -> {
                        if (isFinishing()) return;
                        hideLoading();
                        Toast.makeText(this, "Erro ao abrir filme", Toast.LENGTH_SHORT).show();
                    });
                }
            });
        }
    }

    private void showEpisodesDialog(IptvCatalog.VodItem series, List<IptvCatalog.EpisodeItem> episodes) {
        Dialog dlg = new Dialog(this);
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
        if (dlg.getWindow() != null) {
            dlg.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(24), dp(20), dp(24), dp(20));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF50E1526);
        bg.setCornerRadius(dp(20));
        bg.setStroke(Math.max(1, dp(1)), 0x38FFFFFF);
        card.setBackground(bg);

        TextView titleTv = new TextView(this);
        titleTv.setText(series.title + " · " + episodes.size() + " episódios");
        titleTv.setTextColor(Color.WHITE);
        titleTv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        titleTv.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        card.addView(titleTv);

        ScrollView scroll = new ScrollView(this);
        LinearLayout listBox = new LinearLayout(this);
        listBox.setOrientation(LinearLayout.VERTICAL);
        listBox.setPadding(0, dp(10), 0, dp(10));

        View firstBtn = null;
        for (IptvCatalog.EpisodeItem ep : episodes) {
            TextView rowBtn = new TextView(this);
            rowBtn.setText(ep.displayTitle() + "  ·  " + ep.sources.size() + " fonte(s)");
            rowBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            rowBtn.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
            rowBtn.setPadding(dp(16), dp(12), dp(16), dp(12));
            rowBtn.setFocusable(true);
            rowBtn.setClickable(true);
            styleCategoryButton(rowBtn, false, false);
            rowBtn.setOnFocusChangeListener((v, hasFocus) -> styleCategoryButton(rowBtn, hasFocus, false));
            rowBtn.setOnClickListener(v -> {
                dlg.dismiss();
                TvPlayerActivity.PlaybackRequest req = new TvPlayerActivity.PlaybackRequest();
                req.title = series.title;
                req.subtitle = ep.displayTitle();
                req.isLive = false;
                req.sources.addAll(ep.sources);
                TvPlayerActivity.launch(this, req);
            });
            LinearLayout.LayoutParams rLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rLp.bottomMargin = dp(6);
            listBox.addView(rowBtn, rLp);
            if (firstBtn == null) firstBtn = rowBtn;
        }
        scroll.addView(listBox);

        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(340));
        sLp.topMargin = dp(10);
        sLp.bottomMargin = dp(14);
        card.addView(scroll, sLp);

        TextView closeBtn = createTopButton("Fechar", dlg::dismiss);
        LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        cLp.gravity = Gravity.END;
        card.addView(closeBtn, cLp);

        FrameLayout wrap = new FrameLayout(this);
        FrameLayout.LayoutParams wLp = new FrameLayout.LayoutParams(dp(560), ViewGroup.LayoutParams.WRAP_CONTENT);
        wLp.gravity = Gravity.CENTER;
        wrap.addView(card, wLp);

        dlg.setContentView(wrap);
        dlg.show();
        if (firstBtn != null) {
            View target = firstBtn;
            target.post(target::requestFocus);
        }
    }

    // ------------------------------------------------------------------ Search & Helpers

    private void showSearchDialog() {
        EditText input = new EditText(this);
        input.setHint(MODE_LIVE.equals(activeMode)
                ? "Nome do canal ou categoria..."
                : "Nome do filme ou série...");
        input.setText(activeSearchQuery);
        input.setSingleLine(true);

        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Buscar")
                .setView(input)
                .setPositiveButton("Buscar", (d, w) -> {
                    activeSearchQuery = input.getText().toString().trim();
                    currentGridLimit = MAX_GRID_BATCH;
                    updateSearchBadge();
                    if (MODE_LIVE.equals(activeMode)) {
                        applyLiveFilter();
                    } else if (VOD_TAB_FEATURED.equals(activeVodTab)) {
                        renderFeaturedRows();
                    } else {
                        renderVodLetterGrid();
                    }
                })
                .setNeutralButton("Limpar", (d, w) -> {
                    activeSearchQuery = "";
                    updateSearchBadge();
                    if (MODE_LIVE.equals(activeMode)) {
                        applyLiveFilter();
                    } else if (VOD_TAB_FEATURED.equals(activeVodTab)) {
                        renderFeaturedRows();
                    } else {
                        renderVodLetterGrid();
                    }
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void updateSearchBadge() {
        if (activeSearchQuery != null && !activeSearchQuery.isEmpty()) {
            searchBadgeTv.setText("Filtro: \"" + activeSearchQuery + "\"");
            searchBadgeTv.setVisibility(View.VISIBLE);
        } else {
            searchBadgeTv.setVisibility(View.GONE);
        }
    }

    private void bindImageAsync(ImageView iv, String url, int maxDim) {
        if (iv == null) return;
        iv.setTag(url);
        iv.setImageBitmap(null);
        if (url == null || url.trim().isEmpty()) return;
        imgPool.execute(() -> {
            Bitmap bmp = IptvCatalog.loadImageSync(url, maxDim);
            if (bmp != null) {
                mainHandler.post(() -> {
                    if (!isFinishing() && url.equals(iv.getTag())) {
                        iv.setImageBitmap(bmp);
                    }
                });
            }
        });
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            int code = event.getKeyCode();
            if ((code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_BOOKMARK)
                    && MODE_LIVE.equals(activeMode) && focusedChannel != null) {
                toggleFavoriteForChannel(focusedChannel);
                return true;
            }
            if (code == KeyEvent.KEYCODE_SEARCH) {
                showSearchDialog();
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }
}
