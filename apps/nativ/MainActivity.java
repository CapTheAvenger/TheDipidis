import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle b) {
        registerPlugin(AufnahmePlugin.class);
        super.onCreate(b);
        // Hinter Uhr und Navigationsleiste: Dunkelblau wie die Seite statt Weiß
        int grund = Color.rgb(20, 20, 43);
        getWindow().getDecorView().setBackgroundColor(grund);
        ((View) getBridge().getWebView().getParent()).setBackgroundColor(grund);
    }
}
