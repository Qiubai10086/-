package io.github.qiubai10086.chazhi;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.content.Intent;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SchoolHttpPlugin.class);
        registerPlugin(SecureVaultPlugin.class);
        registerPlugin(BackgroundRefreshPlugin.class);
        registerPlugin(RemindersPlugin.class);
        super.onCreate(savedInstanceState);
        ReminderCenter.INSTANCE.receiveTap(this, getIntent());
    }
    @Override protected void onNewIntent(Intent intent) {
        ReminderCenter.INSTANCE.receiveTap(this, intent);
        super.onNewIntent(intent);
    }
}
