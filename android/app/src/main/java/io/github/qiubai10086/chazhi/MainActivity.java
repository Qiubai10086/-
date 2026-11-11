package io.github.qiubai10086.chazhi;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SchoolHttpPlugin.class);
        registerPlugin(SecureVaultPlugin.class);
        registerPlugin(BackgroundRefreshPlugin.class);
        registerPlugin(RemindersPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
