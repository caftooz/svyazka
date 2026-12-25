package app.svyazka.mobile;

import org.json.*;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Public GitHub API only. No account data or Atlassian credentials enter this client. */
final class GitHubRelease {
    static final String REPO="caftooz/svyazka";
    private static final String API="https://api.github.com/repos/"+REPO+"/releases/latest";
    private static final String PREFIX="https://github.com/"+REPO+"/releases/download/";
    static final int LIMIT=32*1024*1024;
    final String version, url, sha;
    final long size;
    interface Progress { void report(int percent); }

    private GitHubRelease(String version,String url,String sha,long size){
        this.version=version;this.url=url;this.sha=sha;this.size=size;
    }

    static int compare(String a,String b)throws Cloud.Problem{
        String pattern="[0-9]{1,8}\\.[0-9]{1,8}(\\.[0-9]{1,8})?";
        if(!a.matches(pattern)||!b.matches(pattern))throw new Cloud.Problem("Неверный номер версии релиза");
        String[] x=a.split("\\."),y=b.split("\\.");
        for(int i=0;i<3;i++){
            int cmp=Integer.compare(i<x.length?Integer.parseInt(x[i]):0,i<y.length?Integer.parseInt(y[i]):0);
            if(cmp!=0)return cmp;
        }
        return 0;
    }
    static GitHubRelease parse(JSONObject r,String installed)throws Exception{
        if(r.optBoolean("draft")||r.optBoolean("prerelease"))return null;
        String tag=r.getString("tag_name"), v=tag.replaceFirst("^v","");
        if(compare(v,installed)<=0)return null;
        JSONArray list=r.getJSONArray("assets");
        for(int i=0;i<list.length();i++){
            JSONObject a=list.getJSONObject(i);
            if(!"Svyazka.apk".equals(a.optString("name"))||!"uploaded".equals(a.optString("state")))continue;
            String address=a.getString("browser_download_url"),digest=a.optString("digest","");
            long size=a.getLong("size");
            if(!(PREFIX+tag+"/Svyazka.apk").equals(address)||size<1||size>LIMIT)
                throw new Cloud.Problem("Некорректный адрес или размер APK");
            if(a.isNull("digest"))digest="";
            if(!digest.isEmpty()&&!digest.matches("sha256:[0-9a-fA-F]{64}"))
                throw new Cloud.Problem("Неизвестный формат контрольной суммы GitHub");
            return new GitHubRelease(v,address,digest.toLowerCase(Locale.ROOT),size);
        }
        throw new Cloud.Problem("В новом релизе отсутствует Svyazka.apk");
    }

    private static HttpsURLConnection connect(URL url,boolean metadata)throws Exception{
        String host=url.getHost().toLowerCase(Locale.ROOT);
        if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||(url.getPort()!=-1&&url.getPort()!=443)||
           !(metadata?"api.github.com".equals(host):("github.com".equals(host)||"release-assets.githubusercontent.com".equals(host)||
            "objects.githubusercontent.com".equals(host)||"github-releases.githubusercontent.com".equals(host))))
            throw new Cloud.Problem("Отменён переход за пределы GitHub");
        HttpsURLConnection h=(HttpsURLConnection)url.openConnection();
        h.setUseCaches(false);
        h.setInstanceFollowRedirects(false);
        h.setConnectTimeout(12000);
        h.setReadTimeout(25000);
        h.setRequestProperty("User-Agent","Svyazka-Android");
        h.setRequestProperty("Accept",metadata?"application/vnd.github+json":"application/octet-stream");
        h.setRequestProperty("Accept-Encoding","identity");
        return h;
    }
    private static void validateStatus(int status)throws Cloud.Problem{
        if(status==404)throw new Cloud.Problem("Публичный релиз не найден. Проверьте доступность caftooz/svyazka.");
        if(status==403||status==429)throw new Cloud.Problem("GitHub ограничил запросы. Повторите проверку позже.");
        if(status!=200)throw new Cloud.Problem("Не удалось получить релиз с GitHub ("+status+")");
    }
    static GitHubRelease latest(String installed)throws Exception{
        HttpsURLConnection h=connect(new URL(API),true);
        try{
            validateStatus(h.getResponseCode());
            try(InputStream in=h.getInputStream()){
                ByteArrayOutputStream body=new ByteArrayOutputStream();
                byte[] chunk=new byte[8192];int n;
                while((n=in.read(chunk))!=-1){
                    if(body.size()+n>1024*1024)throw new Cloud.Problem("Слишком большой ответ GitHub");
                    body.write(chunk,0,n);
                }
                return parse(new JSONObject(new String(body.toByteArray(),UTF_8)),installed);
            }
        }finally{h.disconnect();}
    }
    void download(File file,Progress listener)throws Exception{
        URL dest=new URL(url);
        for(int hop=0;hop<5;hop++){
            HttpsURLConnection h=connect(dest,false);
            try{
                int status=h.getResponseCode();
                if(status==301||status==302||status==303||status==307||status==308){
                    dest=new URL(dest,h.getHeaderField("Location"));continue;
                }
                validateStatus(status);
                MessageDigest hash=MessageDigest.getInstance("SHA-256");
                int total=0,last=-1;
                try(InputStream in=h.getInputStream();FileOutputStream out=new FileOutputStream(file)){
                    int n;byte[] chunk=new byte[16384];
                    while((n=in.read(chunk))!=-1){
                        if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                        total+=n;
                        if(total>size)throw new Cloud.Problem("Размер APK не совпадает с релизом");
                        out.write(chunk,0,n);hash.update(chunk,0,n);
                        int current=(int)(100L*total/size);
                        if(current!=last){listener.report(current);last=current;}
                    }
                }
                if(total!=size)throw new Cloud.Problem("APK скачан не полностью. Повторите проверку.");
                StringBuilder hex=new StringBuilder("sha256:");
                for(byte b:hash.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));
                if(!sha.isEmpty()&&!sha.equals(hex.toString()))throw new Cloud.Problem("Контрольная сумма APK не совпадает с GitHub");
                return;
            }finally{h.disconnect();}
        }
        throw new Cloud.Problem("Слишком много перенаправлений от GitHub");
    }
}
