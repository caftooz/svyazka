package app.svyazka.mobile;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;
import java.util.concurrent.*;
import java.io.*;

public class MainActivity extends Activity {
    private static final String ORIGIN = "https://local.svyazka.invalid/";
    private final ExecutorService pool = Executors.newFixedThreadPool(3);
    private WebView web;
    private Vault vault;
    private final Attachments.Editor files=new Attachments.Editor();
    private volatile JSONObject config;
    private boolean ready;
    private final Updates.Listener progress=(version,percent)->runOnUiThread(()->{
        if(web!=null&&ready)web.evaluateJavascript("releaseProgress("+JSONObject.quote(version)+","+percent+")",null);
    });
    private String shared;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        vault = new Vault(this);
        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xfff5f6fa);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        root.addView(web);
        setContentView(root);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(),"Device");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r){ return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String file = url.substring(ORIGIN.length());
                    String mime = file.endsWith(".js") ? "application/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
                    if (file.matches("index\\.html|documents\\.js|inbox\\.js|app\\.css|app\\.js|data\\.js|editor\\.js|markdown\\.js|markdown-it\\.min\\.js")) try {
                        return new WebResourceResponse(mime,"UTF-8",getAssets().open(file));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        if (state == null) receive(getIntent());
        web.loadUrl(ORIGIN+"index.html");
    }
    private void receive(Intent i) {
        if ("app.svyazka.NEW".equals(i.getAction())) shared = "";
        if (Intent.ACTION_SEND.equals(i.getAction()) && "text/plain".equals(i.getType())) {
            CharSequence extra = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            shared = extra == null ? "" : extra.subSequence(0, Math.min(30000, extra.length())).toString();
        }
        dispatch();
    }
    private void dispatch() {
        if (ready && shared != null && web != null) {
            web.evaluateJavascript("capture("+JSONObject.quote(shared)+")",null);
            shared = null;
        }
    }
    @Override protected void onResume(){
        super.onResume();
        Updates.listener=progress;
        if(web!=null){web.onResume();if(ready)web.evaluateJavascript("resumeSync()",null);}
    }
    @Override protected void onPause(){
        if(Updates.listener==progress)Updates.listener=null;
        if(web!=null)web.onPause();
        super.onPause();
    }
    @Override protected void onNewIntent(Intent i){ super.onNewIntent(i); setIntent(i); receive(i); }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed(){
        if (!ready) finish();
        else web.evaluateJavascript("goBack()", result -> { if (!"true".equals(result)) moveTaskToBack(true); });
    }
    @Override protected void onDestroy(){
        pool.shutdownNow();
        web.removeJavascriptInterface("Device");
        web.destroy();
        web = null;
        super.onDestroy();
    }
    private JSONObject publicInfo() throws Exception {
        JSONObject out = new JSONObject();
        if (config != null) for (String field : new String[]{"host","email","project","projectName","space","spaceName","me","name","bank","parent","spaceId"})
            out.put(field,config.optString(field));
        return out;
    }
    private final class Bridge {
        @JavascriptInterface public void ready(){ runOnUiThread(() -> { ready=true; dispatch(); }); }
        @JavascriptInterface public void open(String dest) {
            JSONObject cfg = config;
            String address = "https://id.atlassian.com/manage-profile/security/api-tokens";
            if (!"tokens".equals(dest)) {
                if (cfg == null || !dest.matches("/browse/[A-Za-z0-9_-]+|/wiki/pages/viewpage.action\\?pageId=[0-9]+")) return;
                address = "https://" + cfg.optString("host") + dest;
            }
            final Uri target = Uri.parse(address);
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW,target).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (ActivityNotFoundException e) { Toast.makeText(MainActivity.this,"Браузер не найден",Toast.LENGTH_SHORT).show(); }
            });
        }
        @JavascriptInterface public void send(int id, String json){
            pool.execute(() -> {
                String value = "null", err = "";
                try {
                    JSONObject m = new JSONObject(json);
                    switch (m.getString("op")) {
                        case "init":
                            String saved = vault.read("connection");
                            config = saved.isEmpty()?null:new JSONObject(saved);
                            String preferences=vault.read("preferences");
                            boolean automatic=Updates.state(MainActivity.this).getBoolean("automatic",true);
                            if(!preferences.isEmpty())automatic=new JSONObject(preferences).optBoolean("auto",automatic);
                            Updates.configure(getApplicationContext(),automatic);
                            value = publicInfo().put("installed",Updates.installed(MainActivity.this))
                                .put("automatic",automatic).put("checked",Updates.state(MainActivity.this).getLong("last",0)).toString();
                            break;
                        case "connect":
                            JSONObject next = Cloud.connect(m);
                            vault.save("connection",next.toString());
                            config = next;
                            value = publicInfo().toString();
                            break;
                        case "clear":
                            vault.clear(); config=null; files.clear();
                            break;
                        case "check":
                            value=Updates.check(getApplicationContext(),m.optBoolean("manual")).toString();break;
                        case "install":
                            Updates.install(MainActivity.this);break;
                        case "automatic":
                            Updates.configure(getApplicationContext(),m.getBoolean("enabled"));break;
                        case "fileRead":
                        case "fileSave":
                            JSONObject c=config;
                            if(c==null)throw new Cloud.Problem("Подключите сайт");
                            switch(m.getString("op")){
                                case "fileRead": value=files.open(c,m.getString("id")).toString();break;
                                case "fileSave": files.save(c,m);break;
                            }
                            break;
                        case "read":
                        case "write":
                            String key = m.getString("key");
                            if (!key.matches("demo|drafts|mode|preferences|pageDraft")) throw new Cloud.Problem("Нет такого хранилища");
                            if (m.getString("op").equals("write")) vault.save(key,m.getString("value"));
                            else value = JSONObject.quote(vault.read(key));
                            break;
                        case "api":
                            JSONObject account = config;
                            if (account == null) throw new Cloud.Problem("Подключите сайт");
                            value = Cloud.call(account,m.getString("method"),m.getString("path"),m.optString("data",""));
                            break;
                    }
                } catch (Cloud.Problem e) { err = e.getMessage(); }
                  catch (IOException e) { err = "Нет ответа. Проверьте сеть и адрес. После отправки проверьте результат перед повтором."; }
                  catch (Exception e) { err = "Не удалось обработать данные. Проверьте настройки и доступ к API."; }
                String js = "answer("+id+","+JSONObject.quote(err)+","+JSONObject.quote(value)+")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js,null); });
            });
        }
    }
}
