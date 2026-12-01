package com.monynote.app.capture;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import java.lang.ref.WeakReference;
import org.json.JSONArray;
import org.json.JSONObject;

/** JavaScript bridge: window.Capacitor.Plugins.MonyCapture */
@CapacitorPlugin(name = "MonyCapture")
public class MonyCapturePlugin extends Plugin {
    private static WeakReference<MonyCapturePlugin> live = new WeakReference<>(null);
    private long openId = -1;
    /** "add" when the widget's + was tapped */
    private String action = null;

    @Override
    public void load() {
        live = new WeakReference<>(this);
        Intent i = getActivity().getIntent();
        if (i != null) {
            openId = i.getLongExtra(Prompt.EXTRA_OPEN, -1);
            action = i.getStringExtra(com.monynote.app.widget.MonyWidgets.EXTRA_ACTION);
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        long id = intent.getLongExtra(Prompt.EXTRA_OPEN, -1);
        String a = intent.getStringExtra(com.monynote.app.widget.MonyWidgets.EXTRA_ACTION);
        if (a != null) action = a;
        if (id >= 0) openId = id;
        if (id >= 0 || a != null) notifyListeners("captured", new JSObject());
    }

    /** water was added on the widget → tell the app if it is running */
    public static void emitWater(Context c) {
        emit(c);
    }

    /** something new was captured or chosen → tell the app if it is running */
    static void emit(Context c) {
        MonyCapturePlugin p = live.get();
        if (p != null && p.getBridge() != null) p.getBridge().executeOnMainThread(() -> p.notifyListeners("captured", new JSObject()));
    }

    private boolean listenerOn() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("listener", listenerOn());
        r.put("notifications", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(r);
    }

    /** opens Android's "Notification access" page, with Money Note highlighted where supported */
    @PluginMethod
    public void openListenerSettings(PluginCall call) {
        Intent i;
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), TxListenerService.class).flattenToString());
        } else {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
        } catch (Exception e) {
            getContext().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    /** Money Note's "App info" page (Android 13+: ⋮ → "Allow restricted settings" for apps installed from a file) */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** categories (most used first), learned merchants and which sources to watch */
    @PluginMethod
    public void setConfig(PluginCall call) {
        try {
            CaptureStore.setConfig(getContext(), new JSONObject(call.getData().toString()));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** everything captured since last time (+ which one the user tapped to open) */
    @PluginMethod
    public void drain(PluginCall call) {
        JSONArray items = CaptureStore.drain(getContext());
        JSObject r = new JSObject();
        try {
            r.put("items", new JSArray(items.toString()));
        } catch (Exception e) {
            r.put("items", new JSArray());
        }
        r.put("open", openId);
        r.put("action", action);
        try {
            r.put("quick", new JSArray(CaptureStore.drainQuick(getContext()).toString()));
        } catch (Exception e) {
            r.put("quick", new JSArray());
        }
        try {
            r.put("water", new JSArray(com.monynote.app.widget.MonyWidgets.pendingWater(getContext(), true).toString()));
        } catch (Exception e) {
            r.put("water", new JSArray());
        }
        openId = -1;
        action = null;
        call.resolve(r);
    }

    /** "Hide from screenshots & recent apps" (FLAG_SECURE), chosen in Privacy settings */
    @PluginMethod
    public void setSecure(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        });
        call.resolve();
    }

    // ───────── notification sounds ─────────
    /** the phone's own sound picker (every ringtone / notification / alarm tone on the device) */
    @PluginMethod
    public void pickTone(PluginCall call) {
        Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION | RingtoneManager.TYPE_RINGTONE | RingtoneManager.TYPE_ALARM);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Sound for Money Note");
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        String cur = call.getString("current");
        if (cur != null && !cur.isEmpty()) i.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(cur));
        startActivityForResult(call, i, "toneResult");
    }

    @ActivityCallback
    private void toneResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        Intent data = result.getData();
        Uri uri = data != null ? data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI) : null;
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            r.put("cancelled", true);
            call.resolve(r);
            return;
        }
        String title = "Phone sound";
        try {
            Ringtone t = RingtoneManager.getRingtone(getContext(), uri);
            if (t != null) title = t.getTitle(getContext());
        } catch (Exception ignored) {}
        r.put("uri", uri.toString());
        r.put("title", title);
        call.resolve(r);
    }

    /** a notification channel that plays a chosen sound (a phone tone uri, or one of our tones in res/raw) */
    @PluginMethod
    public void createSoundChannel(PluginCall call) {
        if (android.os.Build.VERSION.SDK_INT < 26) {
            call.resolve();
            return;
        }
        String id = call.getString("id");
        String name = call.getString("name", "Reminders");
        String sound = call.getString("sound", "");
        boolean high = Boolean.TRUE.equals(call.getBoolean("high", false));
        boolean vibrate = !Boolean.FALSE.equals(call.getBoolean("vibrate", true));
        if (id == null) {
            call.reject("id missing");
            return;
        }
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(id) != null) {
            call.resolve();
            return;
        }
        NotificationChannel ch = new NotificationChannel(id, name, high ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
        ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PRIVATE);
        ch.enableVibration(vibrate);
        if (vibrate) ch.setVibrationPattern(new long[] {0, 180, 120, 180});
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        if ("silent".equals(sound)) ch.setSound(null, null);
        else if (sound.startsWith("content://") || sound.startsWith("android.resource://") || sound.startsWith("file://")) ch.setSound(Uri.parse(sound), aa);
        else if (!sound.isEmpty() && !"default".equals(sound)) ch.setSound(Uri.parse("android.resource://" + getContext().getPackageName() + "/raw/" + sound), aa);
        nm.createNotificationChannel(ch);
        call.resolve();
    }

    /** plays a phone tone (preview in the app) */
    @PluginMethod
    public void previewTone(PluginCall call) {
        try {
            String u = call.getString("uri");
            Ringtone t = RingtoneManager.getRingtone(getContext(), u == null || u.isEmpty() ? RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION) : Uri.parse(u));
            if (t != null) t.play();
        } catch (Exception ignored) {}
        call.resolve();
    }

    /** home-screen widgets: the app sends its latest summary */
    @PluginMethod
    public void setWidget(PluginCall call) {
        String json = call.getString("json");
        if (json != null) com.monynote.app.widget.MonyWidgets.save(getContext(), json);
        call.resolve();
    }

    /** the optional "Quick add" bar on the lock screen */
    @PluginMethod
    public void setLockBar(PluginCall call) {
        LockBar.set(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    @PluginMethod
    public void lockBar(PluginCall call) {
        JSObject r = new JSObject();
        r.put("on", LockBar.isOn(getContext()));
        call.resolve(r);
    }

    /** places "My widget" (showing one of your custom widgets) on the home screen */
    @PluginMethod
    public void pinWidget(PluginCall call) {
        long id = call.getData().optLong("id", -1);
        JSObject r = new JSObject();
        r.put("ok", id >= 0 && com.monynote.app.widget.CustomWidget.pin(getContext(), id));
        call.resolve(r);
    }

    /** a sample pop-up, so the tutorial can show how it works */
    @PluginMethod
    public void test(PluginCall call) {
        try {
            JSONObject item = new JSONObject();
            String cur = call.getString("currency", "");
            double amount = call.getDouble("amount", 45.5);
            item.put("id", CaptureStore.nextId(getContext()));
            item.put("text", "Purchase of " + cur + " " + amount + " with card ending 1234 at Coffee House. (Sample from Money Note)");
            item.put("source", "sms");
            item.put("pkg", "sample");
            item.put("at", System.currentTimeMillis());
            item.put("amount", amount);
            item.put("currency", cur);
            item.put("type", "expense");
            item.put("merchant", "Coffee House");
            item.put("sample", true);
            CaptureStore.add(getContext(), item);
            Prompt.show(getContext(), item);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }
}
