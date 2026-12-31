import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Startbildschirm-Widget (TS-53): naechstes Major und Top-Decks der Prognose, direkt von thedipidis.app; ohne Netz bleibt der letzte Stand. */
public class WidgetAnbieter extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(new ComponentName(c, WidgetAnbieter.class), ansicht(c));
        final PendingResult r = goAsync();
        new Thread(() -> {
            try { hole(c); m.updateAppWidget(new ComponentName(c, WidgetAnbieter.class), ansicht(c)); } finally { r.finish(); }
        }).start();
    }

    static SharedPreferences speicher(Context c) { return c.getSharedPreferences("widget", Context.MODE_PRIVATE); }

    static void hole(Context c) {
        for (String n : new String[] {"major_termine", "meta_prognose"}) {
            try {
                HttpURLConnection h = (HttpURLConnection) new URL("https://thedipidis.app/data/" + n + ".json").openConnection();
                h.setConnectTimeout(3000); h.setReadTimeout(3000); // der Aufruf des Systems darf nicht lange dauern
                if (h.getResponseCode() != 200) continue;
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192];
                try (InputStream e = h.getInputStream()) { for (int k; (k = e.read(b)) > 0; ) o.write(b, 0, k); }
                String s = o.toString("UTF-8"); new JSONObject(s);
                speicher(c).edit().putString(n, s).apply();
            } catch (Exception x) { android.util.Log.w("Widget", n + ": " + x); /* der letzte Stand bleibt */ }
        }
    }

    static RemoteViews ansicht(Context c) {
        boolean de = Locale.getDefault().getLanguage().equals("de");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        String ort = de ? "Kein Termin" : "No date", wann = "", decks = "", anteile = "";
        try {
            JSONArray t = new JSONObject(speicher(c).getString("major_termine", "{}")).getJSONArray("termine");
            String ab = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()), tag = null;
            List<String> orte = new ArrayList<>();
            for (int i = 0; i < t.length(); i++) {
                String d = t.getJSONObject(i).getString("datum");
                if (t.getJSONObject(i).optString("bis", d).compareTo(ab) < 0 || (tag != null && !d.equals(tag))) continue;
                tag = d; orte.add(t.getJSONObject(i).getString("ort"));
            }
            if (tag != null) {
                Date d = new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(tag);
                long n = Math.round((d.getTime() - new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(ab).getTime()) / 86400000.0); // gerundet: Tage mit Zeitumstellung
                ort = android.text.TextUtils.join(", ", orte);
                wann = android.text.format.DateFormat.format(android.text.format.DateFormat.getBestDateTimePattern(Locale.getDefault(), "d MMM"), d)
                    + (n > 1 ? (de ? " · in " + n + " Tagen" : " · in " + n + " days") : n == 1 ? (de ? " · morgen" : " · tomorrow") : (de ? " · läuft" : " · live"));
            }
        } catch (Exception x) { /* noch nichts geladen */ }
        try {
            JSONArray p = new JSONObject(speicher(c).getString("meta_prognose", "{}")).getJSONArray("prognose");
            List<JSONObject> l = new ArrayList<>(); for (int i = 0; i < p.length(); i++) l.add(p.getJSONObject(i));
            l.sort((a, b) -> Double.compare(b.optDouble("prognose", 0), a.optDouble("prognose", 0)));
            for (JSONObject d : l.subList(0, Math.min(5, l.size()))) {
                decks += (decks.isEmpty() ? "" : "\n") + d.getString("archetyp_name");
                anteile += (anteile.isEmpty() ? "" : "\n") + String.format(Locale.getDefault(), "%.1f %%", d.getDouble("prognose"));
            }
        } catch (Exception x) { /* noch nichts geladen */ }
        v.setTextViewText(R.id.w_kopf, de ? "Nächstes Major" : "Next major");
        v.setTextViewText(R.id.w_ort, ort); v.setTextViewText(R.id.w_wann, wann);
        v.setTextViewText(R.id.w_kopf2, de ? "Top-Decks (Prognose)" : "Top decks (forecast)");
        v.setTextViewText(R.id.w_decks, decks); v.setTextViewText(R.id.w_anteile, anteile);
        v.setOnClickPendingIntent(R.id.w_grund, PendingIntent.getActivity(c, 0, new Intent(Intent.ACTION_VIEW, Uri.parse("tcgshowdown://open?p=%2Fshowdown%2F"), c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return v;
    }
}
