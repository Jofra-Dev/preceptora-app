package app.preceptora.mobile;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LoopbackPlugin.class); // plugin proprio: retorno do login em 127.0.0.1 (precisa vir antes do super)
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
