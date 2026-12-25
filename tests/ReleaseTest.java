package app.svyazka.mobile;

import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

public class ReleaseTest {
    static JSONObject release,asset;
    static String host="release-assets.githubusercontent.com";
    static int apiStatus=200;
    static class Fake extends CloudTest.Simulated{
        Fake(URL url){super(url);}
        public int getResponseCode(){
            assert getRequestProperty("Authorization")==null;
            assert !getInstanceFollowRedirects();
            if(url.getHost().equals("api.github.com")){
                assert url.getPath().equals("/repos/caftooz/svyazka/releases/latest");return apiStatus;
            }
            return url.getHost().equals("github.com")?302:200;
        }
        public String getHeaderField(String name){return "https://"+host+"/signed/asset";}
        public InputStream getInputStream(){
            String data=url.getHost().equals("api.github.com")?release.toString():"abc";
            return new ByteArrayInputStream(data.getBytes(UTF_8));
        }
    }
    public static void main(String[] args)throws Exception{
        URL.setURLStreamHandlerFactory(p->p.equals("https")?new URLStreamHandler(){
            protected URLConnection openConnection(URL u){return new Fake(u);}
        }:null);
        assert GitHubRelease.compare("1.10","1.9.9")>0;
        assert GitHubRelease.compare("1.3.0","1.3")==0;
        String link="https://github.com/caftooz/svyazka/releases/download/v1.3/Svyazka.apk";
        asset=new JSONObject().put("name","Svyazka.apk").put("state","uploaded")
            .put("size",3).put("browser_download_url",link)
            .put("digest","sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        release=new JSONObject().put("tag_name","v1.3").put("assets",new JSONArray().put(asset));
        GitHubRelease r=GitHubRelease.latest("1.2");assert r.version.equals("1.3");
        assert GitHubRelease.latest("1.3")==null && GitHubRelease.latest("2.0")==null;
        release.put("prerelease",true);assert GitHubRelease.latest("1.2")==null;release.remove("prerelease");
        release.put("draft",true);assert GitHubRelease.latest("1.2")==null;release.remove("draft");
        File f=File.createTempFile("svyazka-", ".apk");
        try{
            List<Integer> percentages=new ArrayList<>();
            r.download(f,percentages::add);
            assert Arrays.equals(Files.readAllBytes(f.toPath()),"abc".getBytes(UTF_8));
            assert percentages.contains(100);
            host="untrusted.invalid"; CloudTest.refuse(()->r.download(f,p->{}));
            host="objects.githubusercontent.com";
            asset.put("digest","sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
            CloudTest.refuse(()->GitHubRelease.parse(release,"1.2").download(f,p->{}));
            asset.put("size",GitHubRelease.LIMIT+1);CloudTest.refuse(()->GitHubRelease.parse(release,"1.2"));
            asset.put("size",3).put("browser_download_url",link.replace("caftooz","other"));
            CloudTest.refuse(()->GitHubRelease.parse(release,"1.2"));
            for(int status:new int[]{404,403,429,500}){apiStatus=status;CloudTest.refuse(()->GitHubRelease.latest("1.2"));}
        }finally{f.delete();}
        System.out.println("PASS GitHub feed, stable versions, redirects, SHA-256, progress, size and HTTP errors");
    }
}
