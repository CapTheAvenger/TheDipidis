import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.MediaRecorder;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import androidx.core.app.NotificationCompat;
import java.io.File;

/** Android verlangt für eine Bildschirmaufnahme einen sichtbaren Dienst. Er lebt nur, solange aufgenommen wird. */
public class AufnahmeDienst extends Service {
    interface Start { void fertig(String fehler); }
    static Start beiStart;
    private static MediaProjection projektion;
    private static VirtualDisplay bild;
    private static MediaRecorder rekorder;
    private static File datei;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("aufnahme", "Video aufnehmen", NotificationManager.IMPORTANCE_LOW));
            Notification n = new NotificationCompat.Builder(this, "aufnahme").setSmallIcon(android.R.drawable.presence_video_online).setContentTitle("Replay wird aufgenommen").build();
            if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION); else startForeground(7, n);

            DisplayMetrics m = new DisplayMetrics();
            ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(m);
            // Höchstens 1080 × 1920 und durch 16 teilbar: mehr oder Krummes lehnen günstige Geräte ab
            double f = Math.min(1.0, Math.min(1080.0 / Math.min(m.widthPixels, m.heightPixels), 1920.0 / Math.max(m.widthPixels, m.heightPixels)));
            int b = (int) (m.widthPixels * f) / 16 * 16, h = (int) (m.heightPixels * f) / 16 * 16;
            datei = new File(getCacheDir(), "aufnahme.mp4");
            datei.delete();
            rekorder = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
            rekorder.setVideoSource(MediaRecorder.VideoSource.SURFACE);
            rekorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            rekorder.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
            rekorder.setVideoSize(b, h);
            rekorder.setVideoFrameRate(30);
            rekorder.setVideoEncodingBitRate(6_000_000);
            rekorder.setOutputFile(datei.getAbsolutePath());
            rekorder.prepare();

            Intent daten = i.getParcelableExtra("daten");
            projektion = ((MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE)).getMediaProjection(i.getIntExtra("code", 0), daten);
            // Pflicht seit Android 14; beendet jemand die Aufnahme über die Statusleiste, bleibt bis dahin Aufgenommenes erhalten
            projektion.registerCallback(new MediaProjection.Callback() {}, new Handler(Looper.getMainLooper()));
            bild = projektion.createVirtualDisplay("replay", b, h, m.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, rekorder.getSurface(), null, null);
            rekorder.start();
            melde(null);
        } catch (Exception e) {
            datei = null;
            raeumeAuf();
            melde(String.valueOf(e.getMessage()));
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private static void melde(String fehler) { Start s = beiStart; beiStart = null; if (s != null) s.fertig(fehler); }

    static File beende() {
        File d = datei;
        try { if (rekorder != null) rekorder.stop(); } catch (RuntimeException e) { d = null; } // zu kurz: kein Bild angekommen
        raeumeAuf();
        datei = null;
        return d;
    }

    private static void raeumeAuf() {
        if (bild != null) bild.release();
        if (rekorder != null) rekorder.release();
        if (projektion != null) projektion.stop();
        bild = null; rekorder = null; projektion = null;
    }

    @Override public void onDestroy() { raeumeAuf(); super.onDestroy(); }
}
