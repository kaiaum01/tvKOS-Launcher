package com.techgenius.tvoslauncher;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.CornerPathEffect;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;

/**
 * Draws generic tvOS-style 5:3 banner cards and 1:1 dock icons for native
 * Live TV ("TV ao Vivo") and Cinema VOD ("Filmes & Séries") launcher tiles.
 */
public final class IptvIcons {

    private static final int TV_FROM = 0xFF0EA5E9;
    private static final int TV_TO = 0xFF1D4ED8;
    private static final int VOD_FROM = 0xFFE11D48;
    private static final int VOD_TO = 0xFF6D28D9;

    private IptvIcons() {
    }

    public static Bitmap bannerLiveTv(int w, int h) {
        return drawCard(w, h, TV_FROM, TV_TO, "TV AO VIVO", "CANAIS & EPG", true);
    }

    public static Bitmap bannerVod(int w, int h) {
        return drawCard(w, h, VOD_FROM, VOD_TO, "CINEMA", "FILMES & SÉRIES", false);
    }

    public static Bitmap squareLiveTv(int size) {
        return drawCard(size, size, TV_FROM, TV_TO, "TV", "AO VIVO", true);
    }

    public static Bitmap squareVod(int size) {
        return drawCard(size, size, VOD_FROM, VOD_TO, "CINEMA", "FILMES", false);
    }

    private static Bitmap drawCard(
            int w, int h, int fromCol, int toCol, String title, String badge, boolean isLive) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);

        p.setShader(new LinearGradient(0, 0, w, h, fromCol, toCol, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(new RadialGradient(w * 0.22f, h * 0.12f, Math.max(w, h) * 0.78f,
                0x48FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(null);

        float minSide = Math.min(w, h);
        float cx = w * 0.5f;
        float cy = h * 0.40f;

        float boxW = minSide * 0.54f;
        float boxH = minSide * 0.36f;
        float boxR = minSide * 0.08f;
        RectF screen = new RectF(cx - boxW / 2f, cy - boxH / 2f, cx + boxW / 2f, cy + boxH / 2f);
        p.setColor(0x2EFFFFFF);
        c.drawRoundRect(screen, boxR, boxR, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(Math.max(2f, minSide * 0.022f));
        p.setColor(0xDDFFFFFF);
        c.drawRoundRect(screen, boxR, boxR, p);
        p.setStyle(Paint.Style.FILL);

        float triSize = boxH * 0.46f;
        Path tri = new Path();
        float px = cx + triSize * 0.1f;
        tri.moveTo(px - triSize * 0.48f, cy - triSize * 0.54f);
        tri.lineTo(px + triSize * 0.58f, cy);
        tri.lineTo(px - triSize * 0.48f, cy + triSize * 0.54f);
        tri.close();
        p.setColor(Color.WHITE);
        p.setPathEffect(new CornerPathEffect(triSize * 0.14f));
        c.drawPath(tri, p);
        p.setPathEffect(null);

        if (isLive) {
            float dotR = minSide * 0.032f;
            float dotX = screen.right - minSide * 0.08f;
            float dotY = screen.top + minSide * 0.08f;
            p.setColor(0xFFEF4444);
            c.drawCircle(dotX, dotY, dotR, p);
        }

        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        p.setTextSize(minSide * 0.14f);
        p.setColor(Color.WHITE);
        c.drawText(title, cx, h * 0.76f, p);

        p.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        p.setTextSize(minSide * 0.082f);
        p.setColor(0xD8FFFFFF);
        c.drawText(badge, cx, h * 0.89f, p);

        return bmp;
    }
}
