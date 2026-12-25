package app.svyazka.mobile;

import org.json.*;
import java.util.Base64;
import java.util.UUID;
import java.net.*;
import java.io.*;
import java.nio.*;
import javax.net.ssl.HttpsURLConnection;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Attachments {
    static final int EDIT_LIMIT = 4*1024*1024;
    private static String base(JSONObject c) throws Exception {
        return c.has("cloudId") ? "https://api.atlassian.com/ex/confluence/"+c.getString("cloudId") :
            "https://"+c.getString("host");
    }
    private static HttpsURLConnection http(URL url, JSONObject c) throws Exception {
        if (!"https".equals(url.getProtocol()) || url.getUserInfo()!=null) throw new Cloud.Problem("Небезопасный адрес файла");
        HttpsURLConnection conn=(HttpsURLConnection)url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setUseCaches(false);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(30000);
        if(c!=null) {
            String credentials=c.getString("email")+":"+c.getString("wikiToken");
            conn.setRequestProperty("Authorization","Basic "+Base64.getEncoder().encodeToString(credentials.getBytes(UTF_8)));
        }
        return conn;
    }
    static String id(String raw) throws Exception {
        if (!raw.matches("(att)?[0-9]+")) throw new Cloud.Problem("Неверный ID вложения");
        return raw.replaceFirst("^att","");
    }
    static JSONObject info(JSONObject c,String attachment) throws Exception {
        return new JSONObject(Cloud.call(c,"GET","/wiki/api/v2/attachments/att"+id(attachment),""));
    }
    private static String path(JSONObject a) throws Exception {
        String page=a.optString("pageId");
        if (!page.matches("[0-9]+")) throw new Cloud.Problem("Нужно вложение обычной страницы");
        return "/wiki/rest/api/content/"+page+"/child/attachment/att"+id(a.getString("id"));
    }
    static int version(JSONObject meta) throws Exception {return meta.getJSONObject("version").getInt("number");}
    static void httpFailure(int code) throws Exception {
        throw new Cloud.Problem((code==403||code==401?"Проверьте разрешения токена для вложений":"Не удалось получить или записать вложение")+" ("+code+")");
    }
    static byte[] download(JSONObject c,JSONObject a,int limit) throws Exception {
        if(a.optLong("fileSize")>limit)throw new Cloud.Problem("Файл слишком большой");
        URL url=new URL(base(c)+path(a)+"/download?version="+version(a));
        for(int hops=0;hops<6;hops++) {
            // The token is sent only to the initial API endpoint, never to the media redirect.
            HttpsURLConnection conn=http(url,hops==0?c:null);
            try{
                int code=conn.getResponseCode();
                if(code==302||code==303||code==307||code==301||code==308){
                    url=new URL(url,conn.getHeaderField("Location"));
                    continue;
                }
                if(code!=200)httpFailure(code);
                if(conn.getContentLengthLong()>limit)throw new Cloud.Problem("Файл слишком большой");
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                try(InputStream in=conn.getInputStream()){
                    byte[] b=new byte[16384];
                    int n;
                    while((n=in.read(b))!=-1) {
                        if(data.size()+n>limit)throw new Cloud.Problem("Превышен размер файла");
                        data.write(b,0,n);
                    }
                }
                if(a.has("fileSize")&&a.optLong("fileSize",-1)>=0&&data.size()!=a.getLong("fileSize"))
                    throw new Cloud.Problem("Размер ответа не совпал с размером файла");
                return data.toByteArray();
            }finally{conn.disconnect();}
        }
        throw new Cloud.Problem("Слишком много перенаправлений при загрузке");
    }
    private static void upload(JSONObject c,JSONObject a,byte[] content)throws Exception{
        String name=a.getString("title");
        if(name.matches("(?s).*[\"\\\\/\\r\\n].*")) throw new Cloud.Problem("Недопустимое имя файла");
        String mime=a.optString("mediaType","");
        if(!mime.matches("[a-zA-Z0-9.+_-]+/[a-zA-Z0-9.+_-]+"))mime="application/octet-stream";
        String boundary="svyazka-"+UUID.randomUUID();
        byte[] head=("--"+boundary+"\r\nContent-Disposition: form-data; name=\"minorEdit\"\r\n\r\nfalse\r\n--"+boundary+
            "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""+name+"\"\r\nContent-Type: "+mime+"\r\n\r\n").getBytes(UTF_8);
        byte[] end=("\r\n--"+boundary+"--\r\n").getBytes(UTF_8);
        HttpsURLConnection h=http(new URL(base(c)+path(a)+"/data"),c);
        try{
            h.setRequestMethod("POST");
            h.setRequestProperty("X-Atlassian-Token","nocheck");
            h.setRequestProperty("Content-Type","multipart/form-data; boundary="+boundary);
            h.setDoOutput(true);
            h.setFixedLengthStreamingMode(head.length+content.length+end.length);
            try(OutputStream o=h.getOutputStream()){o.write(head);o.write(content);o.write(end);}
            int code=h.getResponseCode();
            if(code!=200 && code!=201)httpFailure(code);
        }finally{h.disconnect();}
    }
    static final class Editor {
        private JSONObject meta;
        private byte[] original;
        private String site, ticket;
        private boolean office, bom, windows;
        synchronized JSONObject open(JSONObject c,String attachment)throws Exception {
            JSONObject a=info(c,attachment);
            String name=a.getString("title");
            boolean binary=name.matches("(?i).*\\.(docx|pptx|xlsx)");
            if (!binary&&!name.matches("(?i).*\\.(txt|md|markdown|csv|tsv|json|xml|yaml|yml|log|ini|html|css|js|ts|java|cs|py|sql|kt|tex|rst|toml)"))
                throw new Cloud.Problem("Формат пока доступен только в Confluence");
            byte[] data=download(c,a,EDIT_LIMIT);
            JSONObject out=new JSONObject().put("name",name).put("version",version(a));
            if(binary)out.put("entries",Office.read(name,data));
            else{
                if(data.length>512*1024)throw new Cloud.Problem("Текстовые файлы до 512 КБ");
                String value;
                try{value=UTF_8.newDecoder().decode(ByteBuffer.wrap(data)).toString();}
                catch(Exception e){throw new Cloud.Problem("Откройте текстовый файл в кодировке UTF-8");}
                if(value.indexOf(0)>=0)throw new Cloud.Problem("Файл не является текстовым");
                bom=value.startsWith("\ufeff");
                windows=value.contains("\r\n");
                out.put("text",bom?value.substring(1):value);
            }
            site=c.getString("host");meta=a;office=binary;original=data;ticket=UUID.randomUUID().toString();
            return out.put("ticket",ticket);
        }
        synchronized void save(JSONObject c,JSONObject m)throws Exception {
            if(ticket==null||!ticket.equals(m.getString("ticket"))||!site.equals(c.optString("host")))
                throw new Cloud.Problem("Откройте файл заново");
            byte[] data;
            if(office)data=Office.patch(meta.getString("title"),original,m.getJSONObject("changes"));
            else{
                String text=m.getString("text");
                if(windows)text=text.replace("\r\n","\n").replace("\n","\r\n");
                data=((bom?"\ufeff":"")+text).getBytes(UTF_8);
                if(data.length>512*1024)throw new Cloud.Problem("Текстовые файлы до 512 КБ");
            }
            if(data.length>EDIT_LIMIT)throw new Cloud.Problem("Файл после изменения больше 4 МБ");
            JSONObject now=info(c,meta.getString("id"));
            if(version(now)!=version(meta)||!now.getString("title").equals(meta.getString("title"))||!path(now).equals(path(meta)))
                throw new Cloud.Problem("Коллега изменил файл. Скопируйте свои правки и откройте файл заново.");
            upload(c,now,data);
            clear();
        }
        synchronized void clear(){meta=null;original=null;ticket=null;site=null;}
    }
}
