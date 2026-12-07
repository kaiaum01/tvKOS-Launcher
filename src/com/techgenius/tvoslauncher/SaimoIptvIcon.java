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
 * Draws tvOS-style 5:3 banner cards and 1:1 dock icons for native Saimo IPTV tiles
 * (Saimo TV — Live Channels & EPG, and Saimo Filmes — Movies & Series).
 */
public final class SaimoIptvIcon {

    private static final int TV_FROM = 0xFF0EA5E9;
    private static final int TV_TO = 0xFF1D4ED8;
    private static final int MOVIES_FROM = 0xFFE11D48;
    private static final int MOVIES_TO = 0xFF6D28D9;

    private SaimoIptvIcon() {
    }

    public static Bitmap bannerChannels(int w, int h) {
        return drawCard(w, h, TV_FROM, TV_TO, "SAIMO TV", "AO VIVO", true);
    }

    public static Bitmap bannerMovies(int w, int h) {
        return drawCard(w, h, MOVIES_FROM, MOVIES_TO, "SAIMO", "FILMES", false);
    }

    public static Bitmap squareChannels(int size) {
        return drawCard(size, size, TV_FROM, TV_TO, "SAIMO", "AO VIVO", true);
    }

    public static Bitmap squareMovies(int size) {
        return drawCard(size, size, MOVIES_FROM, MOVIES_TO, "SAIMO", "FILMES", false);
    }

    private static Bitmap drawCard(
            int w, int h, int fromCol, int toCol, String title, String badge, boolean isLive) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);

        // Rich diagonal tvOS gradient + top-left specular bloom
        p.setShader(new LinearGradient(0, 0, w, h, fromCol, toCol, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(new RadialGradient(w * 0.22f, h * 0.12f, Math.max(w, h) * 0.78f,
                0x48FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(null);

        float minSide = Math.min(w, h);
        float cx = w * 0.5f;
        float cy = h * 0.42f;

        // Frosted inner screen frame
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

        // Play triangle inside the screen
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
            // Subtle broadcast wave arc on top-right of screen
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(Math.max(2f, minSide * 0.018f));
            p.setColor(0xCCFFFFFF);
            float dotR = minSide * 0.032f;
            float dotX = screen.right - minSide * 0.08f;
            float dotY = screen.top + minSide * 0.08f;
            p.setStyle(Paint.Style.FILL);
            p.setColor(0xFFEF4444);
            c.drawCircle(dotX, dotY, dotR, p);
        }

        // Bottom badge pill
        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        p.setTextSize(minSide * 0.135f);
        p.setColor(Color.WHITE);
        c.drawText(title, cx, h * 0.77f, p);

        p.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        p.setTextSize(minSide * 0.085f);
        p.setColor(0xD8FFFFFF);
        c.drawText(badge, cx, h * 0.89f, p);

        return bmp;
    }
}
