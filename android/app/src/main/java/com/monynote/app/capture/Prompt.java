package com.monynote.app.capture;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.monynote.app.MainActivity;
import com.monynote.app.R;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** The pop-up: "AED 45.50 at Carrefour — what was it for?" with category buttons. Works while the app is closed. */
public final class Prompt {
    private Prompt() {}

    public static final String CHANNEL = "capture";
    public static final String ACTION_PICK = "com.monynote.app.capture.PICK";
    public static final String EXTRA_ID = "captureId";
    public static final String EXTRA_CAT = "categoryId";
    public static final String EXTRA_CAT_NAME = "categoryName";
    public static final String EXTRA_TYPE = "type";
    public static final String EXTRA_OPEN = "openCapture";

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Transactions to confirm", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Asks what a bank SMS, email or payment was for, so you can add it in one tap");
            c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    public static int notifId(long id) {
        return (int) (id % 1_000_000_000L) + 1000;
    }

    /** category ids to offer: a learned merchant first, then the most used ones */
    static List<JSONObject> suggestions(Context c, JSONObject item) {
        JSONObject cfg = CaptureStore.config(c);
        String type = item.optString("type", "expense");
        JSONArray cats = cfg.optJSONObject("categories") != null ? cfg.optJSONObject("categories").optJSONArray(type) : null;
        List<JSONObject> out = new ArrayList<>();
        if (cats == null || cats.length() == 0) return out;
        // learned merchant → category (keywords are the app's merchant keys, longest first)
        JSONObject rules = cfg.optJSONObject("rules");
        String norm = TxDetector.key(item.optString("merchant")) + "|" + item.optString("text").toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        long learned = -1;
        int best = 0;
        if (rules != null) {
            Iterator<String> it = rules.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k.length() >= 4 && k.length() > best && norm.contains(k)) {
                    best = k.length();
                    learned = rules.optLong(k);
                }
            }
        }
        if (learned != -1) {
            for (int i = 0; i < cats.length(); i++) {
                JSONObject x = cats.optJSONObject(i);
                if (x != null && x.optLong("id") == learned) out.add(x);
            }
        }
        for (int i = 0; i < cats.length() && out.size() < 2; i++) {
            JSONObject x = cats.optJSONObject(i);
            if (x != null && x.optLong("id") != learned) out.add(x);
        }
        return out;
    }

    static String money(JSONObject item) {
        NumberFormat f = NumberFormat.getNumberInstance(Locale.getDefault());
        f.setMinimumFractionDigits(item.optDouble("amount") % 1 == 0 ? 0 : 2);
        f.setMaximumFractionDigits(2);
        return (item.optString("currency").isEmpty() ? "" : item.optString("currency") + " ") + f.format(item.optDouble("amount"));
    }

    public static void show(Context c, JSONObject item) {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        channel(c);
        long id = item.optLong("id");
        boolean income = "income".equals(item.optString("type"));
        String merchant = item.optString("merchant");
        String title = (income ? "+" : "") + money(item) + (merchant.isEmpty() ? "" : (income ? " from " : " at ") + merchant);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        // tapping the pop-up (or "More…") opens Money Note with this transaction ready
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(EXTRA_OPEN, id);
        PendingIntent openPi = PendingIntent.getActivity(c, notifId(id), open, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_mony)
            .setContentTitle(title)
            .setContentText(income ? "Money in — what was it?" : "What was it for? Tap a category to add it")
            .setStyle(new NotificationCompat.BigTextStyle().bigText(item.optString("text")))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setColor(0xFF0A84FF)
            .setAutoCancel(true)
            .setContentIntent(openPi)
            // lock screen: no amounts, shops or bank text until the phone is unlocked (MASVS-PLATFORM / privacy)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_mony)
                .setContentTitle("Money Note")
                .setContentText("New payment to confirm")
                .setColor(0xFF0A84FF)
                .build());

        int req = 0;
        for (JSONObject cat : suggestions(c, item)) {
            Intent pick = new Intent(c, CaptureActionReceiver.class)
                .setAction(ACTION_PICK)
                .putExtra(EXTRA_ID, id)
                .putExtra(EXTRA_CAT, cat.optLong("id"))
                .putExtra(EXTRA_CAT_NAME, cat.optString("emoji") + " " + cat.optString("name"))
                .putExtra(EXTRA_TYPE, item.optString("type", "expense"));
            PendingIntent pi = PendingIntent.getBroadcast(c, notifId(id) * 4 + req++, pick, flags);
            b.addAction(0, cat.optString("emoji") + " " + cat.optString("name"), pi);
        }
        b.addAction(0, "More…", openPi);
        try {
            NotificationManagerCompat.from(c).notify(notifId(id), b.build());
        } catch (SecurityException ignored) {
            // notifications not allowed
        }
    }

    /** replaces the pop-up with a short "Added ✓" confirmation */
    public static void done(Context c, long id, String title, String text) {
        channel(c);
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_mony)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setAutoCancel(true)
            .setTimeoutAfter(4000)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        try {
            NotificationManagerCompat.from(c).notify(notifId(id), b.build());
        } catch (SecurityException ignored) {}
    }
}
