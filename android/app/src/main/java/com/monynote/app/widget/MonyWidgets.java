package com.monynote.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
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
        com.monynote.app.capture.LockBar.refresh(c);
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
        for (Class<?> k : new Class<?>[] {SafeWidget.class, SummaryWidget.class, WaterWidget.class, QuickWidget.class, FavsWidget.class, PresetsWidget.class, TodayWidget.class, CustomWidget.class}) {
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
            v.setTextViewText(R.id.w_safe_value, "Open Money Note");
            v.setTextViewText(R.id.w_safe_sub, "to set up your widget");
            v.setProgressBar(R.id.w_safe_bar, 100, 0, false);
            return;
        }
        v.setTextViewText(R.id.w_safe_value, safe.optString("value"));
        v.setTextColor(R.id.w_safe_value, toneColor(safe.optString("tone")));
        v.setTextViewText(R.id.w_safe_sub, safe.optString("sub"));
        v.setProgressBar(R.id.w_safe_bar, 100, (int) Math.round(safe.optDouble("progress", 0) * 100), false);
    }

    // ───────── 💧 water ─────────
    public static final String ACTION_WATER = "com.monynote.app.widget.WATER_ADD";
    private static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    /** water added from the widget, waiting for the app to save it */
    public static synchronized JSONArray pendingWater(Context c, boolean clear) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray a;
        try {
            a = new JSONArray(p.getString("water_pending", "[]"));
        } catch (Exception e) {
            a = new JSONArray();
        }
        if (clear) p.edit().putString("water_pending", "[]").apply();
        return a;
    }

    static synchronized void addWater(Context c, int ml) {
        JSONArray a = pendingWater(c, false);
        try {
            JSONObject x = new JSONObject();
            x.put("ml", ml);
            x.put("at", System.currentTimeMillis());
            a.put(x);
        } catch (Exception ignored) {}
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("water_pending", a.toString()).apply();
        refreshAll(c);
    }

    /** Water: today's total (+ anything added on the widget not yet seen by the app) and "+250 ml" */
    public static class WaterWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject w = data(c).optJSONObject("water");
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_water);
                v.setOnClickPendingIntent(R.id.w_root, open(c, "water", 701));
                if (w == null) {
                    v.setTextViewText(R.id.w_water_value, "Turn on in app");
                    v.setProgressBar(R.id.w_water_bar, 100, 0, false);
                    v.setTextViewText(R.id.w_water_add, "Open Money Note");
                    v.setOnClickPendingIntent(R.id.w_water_add, open(c, "water", 702));
                    m.updateAppWidget(id, v);
                    continue;
                }
                int ml = today().equals(w.optString("day")) ? w.optInt("ml") : 0;
                JSONArray pend = pendingWater(c, false);
                String day = today();
                for (int i = 0; i < pend.length(); i++) {
                    JSONObject x = pend.optJSONObject(i);
                    if (x != null && day.equals(new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(x.optLong("at"))))) ml += x.optInt("ml");
                }
                int goal = Math.max(1, w.optInt("goal", 2000));
                boolean oz = "oz".equals(w.optString("unit"));
                String amount = oz ? Math.round(ml / 29.5735) + " / " + Math.round(goal / 29.5735) + " oz" : fmt(ml) + " / " + fmt(goal);
                v.setTextViewText(R.id.w_water_value, (ml >= goal ? "✅ " : "") + amount);
                v.setProgressBar(R.id.w_water_bar, 100, Math.min(100, ml * 100 / goal), false);
                int quick = w.optInt("quick", 250);
                v.setTextViewText(R.id.w_water_add, "+ " + (oz ? Math.round(quick / 29.5735) + " oz" : quick + " ml"));
                Intent add = new Intent(c, WaterAddReceiver.class).setAction(ACTION_WATER).putExtra("ml", quick);
                v.setOnClickPendingIntent(R.id.w_water_add, PendingIntent.getBroadcast(c, 703, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                m.updateAppWidget(id, v);
            }
        }

        static String fmt(int ml) {
            return ml >= 1000 ? (Math.round(ml / 10.0) / 100.0 + " L").replace(".0 L", " L") : ml + " ml";
        }
    }

    /** the widget's "+250 ml" — saved right away on the phone; the app picks it up next time it opens */
    public static class WaterAddReceiver extends android.content.BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) {
            if (!ACTION_WATER.equals(i.getAction())) return;
            int ml = i.getIntExtra("ml", 250);
            if (ml > 0 && ml <= 5000) addWater(c, ml);
            com.monynote.app.capture.MonyCapturePlugin.emitWater(c);
        }
    }

    /** Quick add: "+ Expense" and "+ Income" open the quick-add pop-up (the app stays closed) */
    public static class QuickWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_quick);
                int f = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                v.setOnClickPendingIntent(R.id.w_quick_exp, PendingIntent.getActivity(c, 901, com.monynote.app.capture.QuickAddActivity.intent(c, "expense"), f));
                v.setOnClickPendingIntent(R.id.w_quick_inc, PendingIntent.getActivity(c, 902, com.monynote.app.capture.QuickAddActivity.intent(c, "income"), f));
                m.updateAppWidget(id, v);
            }
        }
    }

    private static final int[] FAV_IDS = {R.id.f1, R.id.f2, R.id.f3, R.id.f4};
    private static final int[] PRESET_IDS = {R.id.p1, R.id.p2, R.id.p3, R.id.p4};
    public static final String ACTION_PRESET = "com.monynote.app.widget.PRESET";

    /** Favourite categories → quick-add pop-up with that category already chosen */
    public static class FavsWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONArray favs = data(c).optJSONArray("favorites");
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_favs);
                for (int i = 0; i < FAV_IDS.length; i++) {
                    JSONObject f = favs != null ? favs.optJSONObject(i) : null;
                    if (f == null) {
                        v.setTextViewText(FAV_IDS[i], i == 0 ? "Open\napp" : "");
                        v.setOnClickPendingIntent(FAV_IDS[i], open(c, null, 1100 + i));
                        continue;
                    }
                    v.setTextViewText(FAV_IDS[i], f.optString("emoji") + "\n" + f.optString("name"));
                    Intent q = com.monynote.app.capture.QuickAddActivity.intent(c, "expense").putExtra("categoryId", f.optLong("id"));
                    v.setOnClickPendingIntent(FAV_IDS[i], PendingIntent.getActivity(c, 1100 + i, q, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                }
                m.updateAppWidget(id, v);
            }
        }
    }

    /** One-tap usual: saves the entry right away (the app adds it next time it opens) */
    public static class PresetsWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONArray ps = data(c).optJSONArray("presets");
            String cur = data(c).optString("currency");
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            boolean recent = System.currentTimeMillis() - p.getLong("preset_at", 0) < 90_000;
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_presets);
                v.setTextViewText(R.id.w_head, recent ? "✓ Saved " + p.getString("preset_name", "") : "⚡  Your usual — one tap saves");
                for (int i = 0; i < PRESET_IDS.length; i++) {
                    JSONObject x = ps != null ? ps.optJSONObject(i) : null;
                    if (x == null) {
                        v.setTextViewText(PRESET_IDS[i], i == 0 ? "Your frequent entries\nappear here" : "");
                        v.setOnClickPendingIntent(PRESET_IDS[i], open(c, null, 1200 + i));
                        continue;
                    }
                    v.setTextViewText(PRESET_IDS[i], x.optString("emoji") + " " + x.optString("name") + "\n+ " + (cur.isEmpty() ? "" : cur + " ") + x.optString("label"));
                    Intent b = new Intent(c, PresetReceiver.class).setAction(ACTION_PRESET)
                        .putExtra("categoryId", x.optLong("categoryId")).putExtra("amount", x.optDouble("amount")).putExtra("name", x.optString("emoji") + " " + x.optString("name"));
                    v.setOnClickPendingIntent(PRESET_IDS[i], PendingIntent.getBroadcast(c, 1200 + i, b, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                }
                m.updateAppWidget(id, v);
            }
        }
    }

    public static class PresetReceiver extends android.content.BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) {
            if (!ACTION_PRESET.equals(i.getAction())) return;
            double amount = i.getDoubleExtra("amount", 0);
            long cat = i.getLongExtra("categoryId", -1);
            if (!(amount > 0) || cat < 0) return;
            try {
                JSONObject e = new JSONObject();
                e.put("type", "expense");
                e.put("amount", amount);
                e.put("categoryId", cat);
                e.put("at", System.currentTimeMillis());
                com.monynote.app.capture.CaptureStore.addQuick(c, e);
            } catch (Exception ignored) {}
            c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("preset_at", System.currentTimeMillis()).putString("preset_name", i.getStringExtra("name")).apply();
            android.widget.Toast.makeText(c, "Saved " + i.getStringExtra("name"), android.widget.Toast.LENGTH_SHORT).show();
            refreshAll(c);
            com.monynote.app.capture.MonyCapturePlugin.emitWater(c);
        }
    }

    /** Today & recent */
    public static class TodayWidget extends AppWidgetProvider {
        @Override
        public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
            JSONObject d = data(c);
            JSONObject t = d.optJSONObject("todayX");
            JSONArray r = d.optJSONArray("recent");
            int[] rows = {R.id.w_r1, R.id.w_r2, R.id.w_r3};
            for (int id : ids) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
                v.setTextViewText(R.id.w_today_value, t != null ? t.optString("spent") : "Open Money Note");
                v.setTextViewText(R.id.w_today_sub, t != null ? t.optInt("count") + " item(s) · avg " + t.optString("avg") + "/day" : "");
                for (int i = 0; i < rows.length; i++) {
                    JSONObject x = r != null ? r.optJSONObject(i) : null;
                    v.setTextViewText(rows[i], x == null ? "" : x.optString("emoji") + "  " + x.optString("title") + "   " + x.optString("amount") + "  · " + x.optString("when"));
                }
                v.setOnClickPendingIntent(R.id.w_root, open(c, null, 1301));
                v.setOnClickPendingIntent(R.id.w_add, PendingIntent.getActivity(c, 1302, com.monynote.app.capture.QuickAddActivity.intent(c, "expense"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                m.updateAppWidget(id, v);
            }
        }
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
