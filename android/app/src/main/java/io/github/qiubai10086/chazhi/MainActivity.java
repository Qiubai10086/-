package io.github.qiubai10086.chazhi;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.content.Intent;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        if (BuildConfig.S4_TEST_TOOLS) {
            try { registerPlugin((Class<? extends com.getcapacitor.Plugin>)Class.forName("io.github.qiubai10086.chazhi.S4ToolsPlugin")); }
            catch (ClassNotFoundException error) { throw new IllegalStateException("Missing test-only tools",error); }
        }
        registerPlugin(SchoolHttpPlugin.class);
        registerPlugin(SecureVaultPlugin.class);
        registerPlugin(BackgroundRefreshPlugin.class);
        registerPlugin(RemindersPlugin.class);
        super.onCreate(savedInstanceState);
        // Bridge initialization applies its release default; enable only afterwards.
        if (BuildConfig.S4_TEST_TOOLS) android.webkit.WebView.setWebContentsDebuggingEnabled(true);
        ReminderCenter.INSTANCE.receiveTap(this, getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {
        ReminderCenter.INSTANCE.receiveTap(this, intent);
        super.onNewIntent(intent);
    }
}
