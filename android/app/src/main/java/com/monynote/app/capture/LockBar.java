package com.monynote.app.capture;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import com.monynote.app.MainActivity;
import com.monynote.app.R;
import com.monynote.app.widget.MonyWidgets;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Android's "lock screen widgets": most phones don't allow real widgets on the lock screen,
 * so Money Note offers the same one-tap entry in the places that DO show there:
 *  • a quiet, pinned "Quick add" notification (Expense · Income · +Water) — optional, off by default
 *  • Quick Settings tiles (swipe down, even when locked): Add expense, Add income, Water, Scan receipt, Next bill
 * The quick-add pop-up opens over the lock screen and only shows category names (no balances).
 */
public final class LockBar {
    private LockBar() {}

    static final String PREFS = "mony_lockbar";
    static final String CHANNEL = "quickbar";
    static final int ID = 4242;

    public static boolean isOn(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", false);
    }

    public static void set(Context c, boolean on) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply();
        if (on) show(c);
        else c.getSystemService(NotificationManager.class).cancel(ID);
    }

    /** called whenever the app sends fresh widget data */
    public static void refresh(Context c) {
        if (isOn(c)) show(c);
        TileService.requestListeningState(c, new android.content.ComponentName(c, WaterTile.class));
        TileService.requestListeningState(c, new android.content.ComponentName(c, BillTile.class));
    }

    static PendingIntent quick(Context c, String type, int req) {
        return PendingIntent.getActivity(c, req, QuickAddActivity.intent(c, type), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent water(Context c, int ml) {
        Intent i = new Intent(c, MonyWidgets.WaterAddReceiver.class).setAction(MonyWidgets.ACTION_WATER).putExtra("ml", ml);
        return PendingIntent.getBroadcast(c, 4300, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent openApp(Context c, String action, int req) {
        Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (action != null) i.putExtra(MonyWidgets.EXTRA_ACTION, action);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static JSONObject data(Context c) {
        try {
            return new JSONObject(c.getSharedPreferences("mony_widget", Context.MODE_PRIVATE).getString("json", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    @SuppressLint("MissingPermission")
    static void show(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Quick add bar", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("A quiet bar to add expenses and water from the lock screen");
            ch.setShowBadge(false);
            ch.setSound(null, null);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        JSONObject d = data(c);
        JSONObject t = d.optJSONObject("todayX");
        JSONObject w = d.optJSONObject("water");
        boolean hidden = d.optBoolean("hidden");
        String line = t != null && !hidden ? "Today " + t.optString("spent") : "Tap to add an expense";
        if (w != null) line += "  ·  💧 " + w.optString("text");
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(R.drawable.ic_stat_mony)
            .setContentTitle("💸 Quick add")
            .setContentText(line)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(quick(c, "expense", 4310))
            .addAction(new Notification.Action.Builder(null, "💸 Expense", quick(c, "expense", 4311)).build())
            .addAction(new Notification.Action.Builder(null, "💰 Income", quick(c, "income", 4312)).build());
        if (w != null) b.addAction(new Notification.Action.Builder(null, "💧 +" + w.optInt("quick", 250) + " " + w.optString("unit", "ml"), water(c, w.optInt("quick", 250))).build());
        else b.addAction(new Notification.Action.Builder(null, "🧾 Bills", openApp(c, "bills", 4313)).build());
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        try {
            nm.notify(ID, b.build());
        } catch (Exception ignored) {}
    }

    /** brings the bar back after a restart or an app update */
    public static class Boot extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) {
            String a = i.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
                if (isOn(c)) show(c);
            }
        }
    }

    // ───── Quick Settings tiles (they also work on the lock screen) ─────
    static void launch(TileService s, PendingIntent pi, Intent fallback) {
        if (Build.VERSION.SDK_INT >= 34) s.startActivityAndCollapse(pi);
        else {
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            s.startActivityAndCollapse(fallback);
        }
    }

    static void label(TileService s, String label, String sub) {
        Tile t = s.getQsTile();
        if (t == null) return;
        t.setState(Tile.STATE_INACTIVE);
        t.setLabel(label);
        if (Build.VERSION.SDK_INT >= 29) t.setSubtitle(sub);
        t.updateTile();
    }

    public static class IncomeTile extends TileService {
        @Override
        public void onStartListening() {
            label(this, "Add income", "Money Note");
        }

        @SuppressLint("StartActivityAndCollapseDeprecated")
        @Override
        public void onClick() {
            launch(this, quick(this, "income", 4320), QuickAddActivity.intent(this, "income"));
        }
    }

    public static class WaterTile extends TileService {
        @Override
        public void onStartListening() {
            JSONObject w = data(this).optJSONObject("water");
            label(this, w != null ? "+" + w.optInt("quick", 250) + " " + w.optString("unit", "ml") + " water" : "Water", w != null ? w.optString("text") : "Turn on in Money Note");
        }

        @Override
        public void onClick() {
            JSONObject w = data(this).optJSONObject("water");
            if (w == null) {
                launchWater();
                return;
            }
            int ml = w.optInt("quick", 250);
            Intent i = new Intent(this, MonyWidgets.WaterAddReceiver.class).setAction(MonyWidgets.ACTION_WATER).putExtra("ml", ml);
            sendBroadcast(i);
            Tile t = getQsTile();
            if (t != null) {
                t.setState(Tile.STATE_ACTIVE);
                if (Build.VERSION.SDK_INT >= 29) t.setSubtitle("✓ +" + ml + " added");
                t.updateTile();
            }
        }

        @SuppressLint("StartActivityAndCollapseDeprecated")
        private void launchWater() {
            Intent i = new Intent(this, MainActivity.class).putExtra(MonyWidgets.EXTRA_ACTION, "water");
            launch(this, openApp(this, "water", 4330), i);
        }
    }

    public static class ScanTile extends TileService {
        @Override
        public void onStartListening() {
            label(this, "Scan receipt", "Money Note");
        }

        @SuppressLint("StartActivityAndCollapseDeprecated")
        @Override
        public void onClick() {
            Intent i = new Intent(this, MainActivity.class).putExtra(MonyWidgets.EXTRA_ACTION, "scan");
            launch(this, openApp(this, "scan", 4340), i);
        }
    }

    public static class BillTile extends TileService {
        @Override
        public void onStartListening() {
            JSONArray b = data(this).optJSONArray("bills");
            JSONObject x = b != null ? b.optJSONObject(0) : null;
            label(this, x != null ? x.optString("emoji") + " " + x.optString("name") : "Bills", x != null ? x.optString("when") + " · " + x.optString("amount") : "Nothing due");
        }

        @SuppressLint("StartActivityAndCollapseDeprecated")
        @Override
        public void onClick() {
            Intent i = new Intent(this, MainActivity.class).putExtra(MonyWidgets.EXTRA_ACTION, "bills");
            launch(this, openApp(this, "bills", 4350), i);
        }
    }
}
