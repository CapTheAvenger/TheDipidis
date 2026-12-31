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
            WidgetAnbieter.hole(this);
            runOnUiThread(() -> {
                View v = WidgetAnbieter.ansicht(this).apply(getApplicationContext(), f); float d = getResources().getDisplayMetrics().density;
                FrameLayout.LayoutParams p = new FrameLayout.LayoutParams((int) (320 * d), (int) (130 * d), android.view.Gravity.CENTER); f.addView(v, p);
            });
        }).start();
    }
}
