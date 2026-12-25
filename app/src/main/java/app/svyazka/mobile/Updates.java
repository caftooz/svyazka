package app.svyazka.mobile;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.*;
import java.util.Arrays;
import org.json.*;

final class Updates {
    private Updates(){}
    static File target(Context app){return new File(app.getCacheDir(),"Svyazka.apk");}
    static Uri uri(Context app){return Uri.parse("content://"+app.getPackageName()+".updates/Svyazka.apk");}

    @SuppressWarnings("deprecation")
    private static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;
    }
    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if(Build.VERSION.SDK_INT>=28)return info.signingInfo==null?null:info.signingInfo.getApkContentsSigners();
        return info.signatures;
    }
    @SuppressWarnings("deprecation")
    static PackageInfo validate(Context ctx,File apk)throws Exception{
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageManager pm=ctx.getPackageManager();
        PackageInfo here=pm.getPackageInfo(ctx.getPackageName(),flags);
        PackageInfo next=pm.getPackageArchiveInfo(apk.getAbsolutePath(),flags);
        if(next==null||!here.packageName.equals(next.packageName)||signers(here)==null||signers(here).length==0||
            !Arrays.equals(signers(here),signers(next)))throw new Cloud.Problem("У APK другая подпись или имя пакета. Установка отменена.");
        if(code(next)<=code(here))return null;
        if(next.applicationInfo==null||next.applicationInfo.minSdkVersion>Build.VERSION.SDK_INT)
            throw new Cloud.Problem("Эта версия требует более новую версию Android.");
        return next;
    }
    interface Listener { void changed(String version,int percent); }
    static volatile Listener listener;
    static SharedPreferences state(Context ctx){return ctx.getSharedPreferences("github-updates",Context.MODE_PRIVATE);}
    static void configure(Context ctx,boolean enabled){
        state(ctx).edit().putBoolean("automatic",enabled).apply();
        UpdateJob.schedule(ctx,enabled);
    }
    static boolean sameDay(long now,long then){
        if(then<=0||then>now)return false;
        java.util.Calendar a=java.util.Calendar.getInstance(),b=java.util.Calendar.getInstance();
        a.setTimeInMillis(now);b.setTimeInMillis(then);
        return a.get(java.util.Calendar.YEAR)==b.get(java.util.Calendar.YEAR)&&
            a.get(java.util.Calendar.DAY_OF_YEAR)==b.get(java.util.Calendar.DAY_OF_YEAR);
    }
    private static void report(String version,int percent){
        Listener l=listener;
        if(l!=null)l.changed(version,percent);
    }
    static String installed(Context ctx)throws Exception{
        return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),0).versionName;
    }
    private static JSONObject result(Context ctx,PackageInfo local)throws Exception{
        return new JSONObject().put("version",local==null?"":local.versionName)
            .put("installed",installed(ctx)).put("checked",state(ctx).getLong("last",0));
    }
    static synchronized JSONObject check(Context app,boolean manual)throws Exception{
        SharedPreferences prefs=state(app);
        File cached=target(app);
        PackageInfo local=null;
        if(cached.exists()){
            try{local=validate(app,cached);}catch(Exception ignored){}
            if(local==null)cached.delete();
        }
        long now=System.currentTimeMillis();
        if(!manual&&(!prefs.getBoolean("automatic",true)||sameDay(now,prefs.getLong("last",0))||
                (now>=prefs.getLong("attempt",0)&&now-prefs.getLong("attempt",0)<900000L)))
            return result(app,local).put("skipped",true);
        prefs.edit().putLong("attempt",now).apply();
        try{
            GitHubRelease release=GitHubRelease.latest(installed(app));
            if(release!=null&&(local==null||GitHubRelease.compare(release.version,local.versionName)>0)){
                report(release.version,0);
                File f=File.createTempFile("update-",".apk",app.getCacheDir());
                try{
                    release.download(f,percent->report(release.version,percent));
                    PackageInfo info=validate(app,f);
                    if(info==null||!release.version.equals(info.versionName)||(local!=null&&code(info)<=code(local)))
                        throw new Cloud.Problem("Версия APK не соответствует релизу или уже установлена");
                    if(!f.renameTo(cached))throw new IOException();
                    local=info;
                }finally{f.delete();}
            }
            prefs.edit().putLong("last",System.currentTimeMillis()).apply();
            return result(app,local);
        }finally{
            report(local==null?"":local.versionName,-1);
        }
    }

    static synchronized void install(Activity activity)throws Exception{
        if(validate(activity,target(activity))==null)throw new Cloud.Problem("Проверьте наличие новой версии");
        boolean allowed=activity.getPackageManager().canRequestPackageInstalls();
        Intent intent=allowed?new Intent(Intent.ACTION_VIEW).setDataAndType(uri(activity),"application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION):
            new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName()));
        try{activity.startActivity(intent);}catch(ActivityNotFoundException e){throw new Cloud.Problem("На устройстве нет доступного установщика");}
        if(!allowed)throw new Cloud.Problem("Разрешите установку из «Связки», затем нажмите «Установить» ещё раз.");
    }
}
