package com.monynote.app.widget;

import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.RemoteViews;
import android.widget.ScrollView;
import android.widget.TextView;
import com.monynote.app.MainActivity;
import com.monynote.app.R;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * "My widget": shows any widget the person designed inside Money Note (Widgets screen).
 * Which one is chosen when it is placed (the list below), and can be changed later (long-press → reconfigure).
 * The app writes every custom widget, already formatted, into the shared widget data ("custom").
 */
public class CustomWidget extends AppWidgetProvider {
    private static final String PREFS = "mony_custom_widget";
    private static final int[] ROWS = {R.id.w_r1, R.id.w_r2, R.id.w_r3, R.id.w_r4};

    static JSONArray list(Context c) {
        JSONArray a = MonyWidgets.data(c).optJSONArray("custom");
        return a != null ? a : new JSONArray();
    }

    static JSONObject find(Context c, long id) {
        JSONArray a = list(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && o.optLong("id") == id) return o;
        }
        return null;
    }

    static void assign(Context c, int appWidgetId, long customId) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("w_" + appWidgetId, customId).apply();
    }

    /** Android 8+: ask the launcher to place a "My widget" showing this custom widget */
    public static boolean pin(Context c, long customId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        AppWidgetManager m = c.getSystemService(AppWidgetManager.class);
        if (m == null || !m.isRequestPinAppWidgetSupported()) return false;
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("pending", customId).putLong("pending_at", System.currentTimeMillis()).apply();
        return m.requestPinAppWidget(new ComponentName(c, CustomWidget.class), null, null);
    }

    /** a widget placed from the app's "Add to home screen" button in the last 2 minutes */
    static long takePending(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long id = p.getLong("pending", -1);
        boolean fresh = System.currentTimeMillis() - p.getLong("pending_at", 0) < 120_000;
        p.edit().remove("pending").remove("pending_at").apply();
        return fresh ? id : -1;
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        for (int id : ids) {
            long cid = p.getLong("w_" + id, -1);
            if (cid < 0) {
                cid = takePending(c);
                if (cid >= 0) assign(c, id, cid);
            }
            m.updateAppWidget(id, render(c, id, cid));
        }
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        for (int id : ids) e.remove("w_" + id);
        e.apply();
    }

    static int parseColor(String s, int fallback) {
        try {
            return Color.parseColor(s);
        } catch (Exception e) {
            return fallback;
        }
    }

    /** ▁▂▃▅▇ — a tiny week chart that works in any widget */
    static String bars(JSONArray b) {
        if (b == null || b.length() == 0) return "";
        String steps = "▁▂▃▄▅▆▇█";
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < b.length(); i++) {
            double v = Math.max(0, Math.min(1, b.optJSONObject(i).optDouble("v", 0)));
            s.append(steps.charAt((int) Math.round(v * (steps.length() - 1)))).append(' ');
        }
        return s.toString().trim();
    }

    static RemoteViews render(Context c, int appWidgetId, long cid) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_custom);
        JSONObject w = cid >= 0 ? find(c, cid) : null;
        if (w == null) {
            v.setTextViewText(R.id.w_title, "🧩  My widget");
            v.setTextViewText(R.id.w_value, cid >= 0 ? "Widget deleted" : "Tap to choose");
            v.setTextViewText(R.id.w_sub, cid >= 0 ? "Tap to pick another" : "Show any widget you made in Money Note");
            v.setViewVisibility(R.id.w_prog, View.GONE);
            for (int r : ROWS) v.setViewVisibility(r, View.GONE);
            v.setInt(R.id.w_bg, "setColorFilter", 0xF21C1C1E);
            Intent i = new Intent(c, Config.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(c, 7000 + appWidgetId, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            return v;
        }
        int color = parseColor(w.optString("color"), 0xFF0A84FF);
        String bg = w.optString("bg");
        boolean filled = "gradient".equals(bg) || "solid".equals(bg);
        int text = Color.WHITE;
        int sub = filled ? 0xC8FFFFFF : 0x99EBEBF5;
        v.setInt(R.id.w_bg, "setColorFilter", filled ? color : 0xF21C1C1E);
        v.setTextViewText(R.id.w_title, w.optString("icon") + "  " + w.optString("title"));
        v.setTextColor(R.id.w_title, sub);
        v.setTextViewText(R.id.w_value, w.optString("value"));
        int tone = "bad".equals(w.optString("tone")) ? 0xFFFF453A : "warn".equals(w.optString("tone")) ? 0xFFFF9F0A : color;
        v.setTextColor(R.id.w_value, filled ? text : (w.has("tone") ? tone : color));
        v.setViewVisibility(R.id.w_value, w.optString("value").isEmpty() ? View.GONE : View.VISIBLE);
        String s = w.optString("sub");
        String chart = bars(w.optJSONArray("bars"));
        v.setTextViewText(R.id.w_sub, chart.isEmpty() ? s : chart + (s.isEmpty() ? "" : "\n" + s));
        v.setTextColor(R.id.w_sub, sub);
        if (w.has("progress")) {
            v.setViewVisibility(R.id.w_prog, View.VISIBLE);
            v.setProgressBar(R.id.w_prog, 100, (int) Math.round(w.optDouble("progress", 0) * 100), false);
        } else v.setViewVisibility(R.id.w_prog, View.GONE);
        JSONArray rows = w.optJSONArray("rows");
        boolean small = "small".equals(w.optString("size"));
        for (int i = 0; i < ROWS.length; i++) {
            JSONObject r = rows != null ? rows.optJSONObject(i) : null;
            if (r == null || (small && i >= 2)) {
                v.setViewVisibility(ROWS[i], View.GONE);
                continue;
            }
            v.setViewVisibility(ROWS[i], View.VISIBLE);
            String val = r.optString("v");
            v.setTextViewText(ROWS[i], r.optString("e") + "  " + r.optString("l") + (val.isEmpty() ? "" : "   " + val));
            v.setTextColor(ROWS[i], text);
        }
        PendingIntent tap;
        if (w.optString("url").startsWith("monynote://add")) {
            tap = PendingIntent.getActivity(c, 7500 + appWidgetId, com.monynote.app.capture.QuickAddActivity.intent(c, "expense"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        } else {
            tap = MonyWidgets.open(c, "widget:" + w.optLong("id"), 7500 + appWidgetId);
        }
        v.setOnClickPendingIntent(R.id.w_root, tap);
        return v;
    }

    /** picks which of your widgets this home-screen widget shows */
    public static class Config extends Activity {
        private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

        private int dp(int x) {
            return Math.round(x * getResources().getDisplayMetrics().density);
        }

        @Override
        protected void onCreate(Bundle b) {
            super.onCreate(b);
            setResult(RESULT_CANCELED);
            Bundle ex = getIntent().getExtras();
            if (ex != null) appWidgetId = ex.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
                finish();
                return;
            }
            // placed from the app's "Add to phone home screen" → already decided
            long pending = takePending(this);
            if (pending >= 0) {
                choose(pending);
                return;
            }

            LinearLayout root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setPadding(dp(18), dp(18), dp(18), dp(18));
            GradientDrawable g = new GradientDrawable();
            g.setColor(0xFF1C1C1E);
            g.setCornerRadius(dp(24));
            root.setBackground(g);

            TextView t = new TextView(this);
            t.setText("Which widget?");
            t.setTextColor(Color.WHITE);
            t.setTextSize(20);
            t.setTypeface(Typeface.DEFAULT_BOLD);
            root.addView(t);

            JSONArray a = list(this);
            TextView hint = new TextView(this);
            hint.setText(a.length() == 0 ? "You haven't made any widgets yet. Open Money Note → More → Widgets → + to design one." : "Pick one of the widgets you made in Money Note.");
            hint.setTextColor(0x99EBEBF5);
            hint.setPadding(0, dp(6), 0, dp(12));
            root.addView(hint);

            LinearLayout items = new LinearLayout(this);
            items.setOrientation(LinearLayout.VERTICAL);
            for (int i = 0; i < a.length(); i++) {
                JSONObject w = a.optJSONObject(i);
                if (w == null) continue;
                Button btn = new Button(this);
                btn.setAllCaps(false);
                btn.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
                btn.setText(w.optString("icon") + "   " + w.optString("title") + "\n" + w.optString("value"));
                btn.setTextColor(Color.WHITE);
                btn.setTextSize(15);
                GradientDrawable bg = new GradientDrawable();
                bg.setColor(0xFF2C2C2E);
                bg.setStroke(dp(2), parseColor(w.optString("color"), 0xFF0A84FF));
                bg.setCornerRadius(dp(16));
                btn.setBackground(bg);
                btn.setPadding(dp(16), dp(10), dp(16), dp(10));
                final long id = w.optLong("id");
                btn.setOnClickListener(x -> choose(id));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                lp.bottomMargin = dp(8);
                items.addView(btn, lp);
            }
            ScrollView sv = new ScrollView(this);
            sv.addView(items);
            root.addView(sv, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

            Button open = new Button(this);
            open.setAllCaps(false);
            open.setText(a.length() == 0 ? "Open Money Note" : "Make a new widget in Money Note");
            open.setTextColor(Color.WHITE);
            GradientDrawable ob = new GradientDrawable();
            ob.setColor(0xFF0A84FF);
            ob.setCornerRadius(dp(16));
            open.setBackground(ob);
            open.setOnClickListener(x -> {
                startActivity(new Intent(this, MainActivity.class).putExtra(MonyWidgets.EXTRA_ACTION, "widgets").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                finish();
            });
            LinearLayout.LayoutParams op = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(50));
            op.topMargin = dp(10);
            root.addView(open, op);
            setContentView(root);
        }

        private void choose(long customId) {
            assign(this, appWidgetId, customId);
            try {
                AppWidgetManager.getInstance(this).updateAppWidget(appWidgetId, render(this, appWidgetId, customId));
            } catch (Exception ignored) {}
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId));
            finish();
        }
    }

}
