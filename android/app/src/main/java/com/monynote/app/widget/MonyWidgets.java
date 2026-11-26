package com.monynote.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import com.monynote.app.MainActivity;
import com.monynote.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Home-screen widgets. The app saves a small ready-to-show summary (see homeSummary() in widgets.ts);
 * the widgets only display it, so they cost no battery and work while the app is closed.
 */
public final class MonyWidgets {
    private MonyWidgets() {}

    public static final String EXTRA_ACTION = "widgetAction";
    private static final String PREFS = "mony_widget";

    public static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("json", json).apply();
        refreshAll(c);
    }

    static JSONObject data(Context c) {
        try {
            return new JSONObject(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("json", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> k : new Class<?>[] {SafeWidget.class, SummaryWidget.class}) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, k));
            if (ids.length == 0) continue;
            Intent i = new Intent(c, k).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            c.sendBroadcast(i);
        }
    }

    static PendingIntent open(Context c, String action, int req) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (action != null) i.putExtra(EXTRA_ACTION, action);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static int toneColor(String tone) {
        switch (tone) {
            case "bad": return 0xFFFF453A;
            case "warn": return 0xFFFF9F0A;
            default: return 0xFF30D158;
        }
    }

    /** fills the "safe to spend" part shared by both widgets */
    static void fillSafe(RemoteViews v, JSONObject d) {
        JSONObject safe = d.optJSONObject("safe");
        if (safe == null) {
            v.setTextViewText(R.id.w_safe_value, "Open Mony Note");
            v.setTextViewText(R.id.w_safe_sub, "to set up your widget");
            v.setProgressBar(R.id.w_safe_bar, 100, 0, false);
            return;
        }
        v.setTextViewText(R.id.w_safe_value, safe.optString("value"));
        v.setTextColor(R.id.w_safe_value, toneColor(safe.optString("tone")));
        v.setTextViewText(R.id.w_safe_sub, safe.optString("sub"));
        v.setProgressBar(R.id.w_safe_bar, 100, (int) Math.round(safe.optDouble("progress", 0) * 100), false);
    }

    /** Small: safe to spend today */
    public static class SafeWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject d = data(c);
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_safe);
                fillSafe(v, d);
                v.setOnClickPendingIntent(R.id.w_root, open(c, null, 501));
                m.updateAppWidget(id, v);
            }
        }
    }

    /** Medium: safe to spend + balance, today, this month + an "add" button */
    public static class SummaryWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject d = data(c);
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_summary);
                fillSafe(v, d);
                v.setTextViewText(R.id.w_balance, d.optString("balance", "—"));
                v.setTextViewText(R.id.w_today, d.optString("today", "—"));
                v.setTextViewText(R.id.w_month, d.optString("month", "—"));
                JSONArray top = d.optJSONArray("top");
                StringBuilder s = new StringBuilder();
                for (int i = 0; top != null && i < top.length() && i < 2; i++) {
                    JSONObject t = top.optJSONObject(i);
                    if (t == null) continue;
                    if (s.length() > 0) s.append("   ");
                    s.append(t.optString("emoji")).append(' ').append(t.optString("value"));
                }
                v.setTextViewText(R.id.w_top, s.length() > 0 ? s.toString() : "Top spending shows here");
                v.setOnClickPendingIntent(R.id.w_root, open(c, null, 601));
                v.setOnClickPendingIntent(R.id.w_add, open(c, "add", 602));
                m.updateAppWidget(id, v);
            }
        }
    }
}
