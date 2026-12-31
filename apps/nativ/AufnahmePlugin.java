import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Nimmt den Bildschirm als Video auf (Replays, TS-52). Android fragt jedes Mal um Erlaubnis; Ton ist nicht dabei. */
@CapacitorPlugin(name = "Aufnahme")
public class AufnahmePlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        MediaProjectionManager m = (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(call, m.createScreenCaptureIntent(), "erlaubt");
    }

    @ActivityCallback
    private void erlaubt(PluginCall call, ActivityResult r) {
        if (call == null) return;
        if (r.getResultCode() != Activity.RESULT_OK || r.getData() == null) { call.reject("abgelehnt"); return; }
        AufnahmeDienst.beiStart = fehler -> { if (fehler == null) call.resolve(); else call.reject(fehler); };
        Intent i = new Intent(getContext(), AufnahmeDienst.class).putExtra("code", r.getResultCode()).putExtra("daten", r.getData());
        ContextCompat.startForegroundService(getContext(), i);
    }

    @PluginMethod
    public void stopp(PluginCall call) {
        File roh = AufnahmeDienst.beende();
        getContext().stopService(new Intent(getContext(), AufnahmeDienst.class));
        if (roh == null) { call.reject("Es wurde nichts aufgenommen"); return; }
        String name = call.getString("name", "replay").replaceAll("[/\\\\:]", "-");
        File ziel = new File(getContext().getCacheDir(), name + ".mp4");
        ziel.delete();
        if (!roh.renameTo(ziel)) ziel = roh;
        call.resolve(new JSObject().put("uri", Uri.fromFile(ziel).toString()));
    }
}
