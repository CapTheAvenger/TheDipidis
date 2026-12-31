import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

/** Nur im Pruefbau: zeigt das Widget in seiner Groesse, damit der Emulator ein Bild davon machen kann. */
public class WidgetBild extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        FrameLayout f = new FrameLayout(this); f.setBackgroundColor(0xFF888888); setContentView(f);
        new Thread(() -> {
            // Gleich nach dem Start hat der Emulator oft noch kein Netz
            for (int i = 0; i < 6 && !(WidgetAnbieter.speicher(this).contains("major_termine") && WidgetAnbieter.speicher(this).contains("meta_prognose")); i++) {
                WidgetAnbieter.hole(this);
                try { Thread.sleep(2000); } catch (InterruptedException x) { return; }
            }
            runOnUiThread(() -> {
                View v = WidgetAnbieter.ansicht(this).apply(getApplicationContext(), f); float d = getResources().getDisplayMetrics().density;
                FrameLayout.LayoutParams p = new FrameLayout.LayoutParams((int) (320 * d), (int) (130 * d), android.view.Gravity.CENTER); f.addView(v, p);
            });
        }).start();
    }
}
