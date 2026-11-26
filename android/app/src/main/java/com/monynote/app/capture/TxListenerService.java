package com.monynote.app.capture;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Locale;
import org.json.JSONObject;

/**
 * Runs in the background once the user allows "Notification access" for Mony Note.
 * Looks at new notifications from SMS, e-mail and banking/payment apps; when one is a money movement,
 * it keeps it on the phone and shows the "what was it for?" pop-up. Nothing is uploaded.
 */
public class TxListenerService extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            handle(sbn);
        } catch (Exception ignored) {
            // never crash the listener
        }
    }

    private void handle(StatusBarNotification sbn) throws Exception {
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.equals(getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_ONGOING_EVENT) != 0 || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        JSONObject cfg = CaptureStore.config(this);
        if (!cfg.optBoolean("enabled", true)) return;
        String source = sourceOf(pkg);
        JSONObject sources = cfg.optJSONObject("sources");
        if (sources != null && !sources.optBoolean(source, true)) return;

        Bundle x = n.extras;
        if (x == null) return;
        CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence txt = x.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence title = x.getCharSequence(Notification.EXTRA_TITLE);
        String body = big != null ? big.toString() : txt != null ? txt.toString() : "";
        if (body.isEmpty()) return;

        TxDetector.Result r = TxDetector.detect(body);
        if (r == null && title != null) r = TxDetector.detect(title + " " + body);
        if (r == null) return;

        JSONObject item = new JSONObject();
        item.put("id", CaptureStore.nextId(this));
        item.put("text", body);
        item.put("title", title != null ? title.toString() : "");
        item.put("source", source);
        item.put("pkg", pkg);
        item.put("at", System.currentTimeMillis());
        item.put("amount", r.amount);
        item.put("currency", r.currency);
        item.put("type", r.type);
        item.put("merchant", r.merchant);
        if (!CaptureStore.add(this, item)) return; // same message twice (SMS + bank app)

        if (cfg.optBoolean("popup", true)) Prompt.show(this, item);
        MonyCapturePlugin.emit(this);
    }

    static String sourceOf(String pkg) {
        String p = pkg.toLowerCase(Locale.ROOT);
        if (p.contains("messag") || p.contains("sms") || p.contains("mms") || p.equals("com.android.mms")) return "sms";
        if (p.equals("com.google.android.gm") || p.contains("mail") || p.contains("outlook") || p.contains("email")) return "email";
        return "apps";
    }
}
