package com.monynote.app.capture;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** A category button on the pop-up was tapped (the app may be closed) */
public class CaptureActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (!Prompt.ACTION_PICK.equals(i.getAction())) return;
        long id = i.getLongExtra(Prompt.EXTRA_ID, -1);
        long cat = i.getLongExtra(Prompt.EXTRA_CAT, -1);
        if (id < 0 || cat < 0) return;
        CaptureStore.choose(c, id, cat, i.getStringExtra(Prompt.EXTRA_TYPE));
        JSONObject item = CaptureStore.get(c, id);
        String what = item != null ? Prompt.money(item) : "Transaction";
        Prompt.done(c, id, "Added ✓ " + what, "Saved as " + i.getStringExtra(Prompt.EXTRA_CAT_NAME) + " · it appears when you open Money Note");
        MonyCapturePlugin.emit(c);
    }
}
