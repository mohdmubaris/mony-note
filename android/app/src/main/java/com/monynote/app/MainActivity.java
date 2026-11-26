package com.monynote.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.monynote.app.capture.MonyCapturePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // our own native plugin: bank SMS / email / payment notifications → "what was it for?" pop-up
        registerPlugin(MonyCapturePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
