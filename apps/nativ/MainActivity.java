import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle b) {
        registerPlugin(AufnahmePlugin.class);
        super.onCreate(b);
        dunkel();
        // Capacitor stellt die Leisten nach dem Laden der Seite noch einmal ein
        for (int ms : new int[] {600, 2500, 7000}) getWindow().getDecorView().postDelayed(this::dunkel, ms);
    }

    @Override
    public void onResume() { super.onResume(); dunkel(); }

    /** Hinter Uhr und Navigationsleiste: Dunkelblau wie die Seite, helle Zeichen, auch wenn das Handy im hellen Modus ist. */
    @SuppressWarnings("deprecation")
    private void dunkel() {
        int grund = Color.rgb(20, 20, 43);
        getWindow().setStatusBarColor(grund);
        getWindow().setNavigationBarColor(grund);
        getWindow().getDecorView().setBackgroundColor(grund);
        if (getBridge() != null) ((View) getBridge().getWebView().getParent()).setBackgroundColor(grund);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setAppearanceLightStatusBars(false);
        c.setAppearanceLightNavigationBars(false);
    }
}
