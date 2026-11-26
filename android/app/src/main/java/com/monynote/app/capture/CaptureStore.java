package com.monynote.app.capture;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Captured transactions wait here (on the phone only) until the app opens and records them.
 * Also keeps the categories + learned merchants the app shares, so the pop-up can offer the right buttons
 * while the app is closed.
 */
public final class CaptureStore {
    private CaptureStore() {}

    private static final String PREFS = "mony_capture";
    private static final int MAX = 200;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static synchronized JSONArray items(Context c) {
        try {
            return new JSONArray(prefs(c).getString("items", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void save(Context c, JSONArray a) {
        // keep the newest MAX
        if (a.length() > MAX) {
            JSONArray b = new JSONArray();
            for (int i = a.length() - MAX; i < a.length(); i++) b.put(a.opt(i));
            a = b;
        }
        prefs(c).edit().putString("items", a.toString()).apply();
    }

    /** returns false for a duplicate (same text in the last 10 minutes) */
    public static synchronized boolean add(Context c, JSONObject item) {
        JSONArray a = items(c);
        long now = System.currentTimeMillis();
        String text = item.optString("text");
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x != null && text.equals(x.optString("text")) && now - x.optLong("at") < 10 * 60 * 1000) return false;
        }
        a.put(item);
        save(c, a);
        return true;
    }

    public static synchronized JSONObject get(Context c, long id) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x != null && x.optLong("id") == id) return x;
        }
        return null;
    }

    /** the user tapped a category button on the pop-up */
    public static synchronized void choose(Context c, long id, long categoryId, String type) {
        JSONArray a = items(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x != null && x.optLong("id") == id) {
                try {
                    x.put("categoryId", categoryId);
                    x.put("type", type);
                    x.put("drained", false);
                } catch (Exception ignored) {}
            }
        }
        save(c, a);
    }

    /** the app takes everything not taken yet */
    public static synchronized JSONArray drain(Context c) {
        JSONArray a = items(c);
        JSONArray out = new JSONArray();
        JSONArray keep = new JSONArray();
        long now = System.currentTimeMillis();
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            if (x == null) continue;
            if (!x.optBoolean("drained")) {
                out.put(x);
                try {
                    x.put("drained", true);
                } catch (Exception ignored) {}
            }
            // remember drained items for a day so a late button tap still finds them
            if (now - x.optLong("at") < 24 * 60 * 60 * 1000) keep.put(x);
        }
        save(c, keep);
        return out;
    }

    // ───── quick add (pop-up / tile / widget) — waiting for the app to record them ─────
    public static synchronized void addQuick(Context c, JSONObject e) {
        JSONArray a;
        try {
            a = new JSONArray(prefs(c).getString("quick", "[]"));
        } catch (Exception x) {
            a = new JSONArray();
        }
        a.put(e);
        prefs(c).edit().putString("quick", a.toString()).apply();
    }

    public static synchronized JSONArray drainQuick(Context c) {
        JSONArray a;
        try {
            a = new JSONArray(prefs(c).getString("quick", "[]"));
        } catch (Exception x) {
            a = new JSONArray();
        }
        prefs(c).edit().putString("quick", "[]").apply();
        return a;
    }

    // ───── settings shared by the app ─────
    public static JSONObject config(Context c) {
        try {
            return new JSONObject(prefs(c).getString("config", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static void setConfig(Context c, JSONObject cfg) {
        prefs(c).edit().putString("config", cfg.toString()).apply();
    }

    public static synchronized long nextId(Context c) {
        long id = Math.max(System.currentTimeMillis(), prefs(c).getLong("lastId", 0) + 1);
        prefs(c).edit().putLong("lastId", id).apply();
        return id;
    }
}
