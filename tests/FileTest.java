package app.svyazka.mobile;
import java.io.*;
import java.net.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;
public class FileTest {
    static int version=1,posts=0;
    static final class Transport extends CloudTest.Simulated {
        final ByteArrayOutputStream data=new ByteArrayOutputStream();
        Transport(URL u){super(u);}
        public OutputStream getOutputStream(){return data;}
        public String getHeaderField(String name){return "https://media.example.org/sample";}
        public int getResponseCode(){
            if(url.getHost().equals("media.example.org")){
                assert getRequestProperty("Authorization")==null;return 200;
            }
            assert getRequestProperty("Authorization").startsWith("Basic ");
            if(url.getPath().endsWith("/download")){
                assert url.getPath().endsWith("/child/attachment/att222/download");return 302;
            }
            if(url.getPath().endsWith("/data")){
                assert getRequestMethod().equals("POST");
                assert url.getPath().endsWith("/child/attachment/att222/data");
                assert getRequestProperty("X-Atlassian-Token").equals("nocheck");
                String body=new String(data.toByteArray(),UTF_8);
                assert body.contains("filename=\"test.txt\"")&&body.contains("\ufeffЛига\r\nНовая строка");
                posts++;
            }
            return 200;
        }
        public InputStream getInputStream(){
            String s=url.getPath().equals("/sample")?"\ufeffНачало\r\nСтрока":
               new JSONObject().put("id","att222").put("pageId","123").put("title","test.txt")
               .put("version",new JSONObject().put("number",version)).toString();
            return new ByteArrayInputStream(s.getBytes(UTF_8));
        }
    }
    public static void main(String[] args)throws Exception{
        URL.setURLStreamHandlerFactory(p->p.equals("https")?new URLStreamHandler(){
            protected URLConnection openConnection(URL u){return new Transport(u);}
        }:null);
        JSONObject c=new JSONObject().put("host","team.atlassian.net").put("email","me@example.org").put("wikiToken","wiki");
        Attachments.Editor ed=new Attachments.Editor();
        JSONObject first=ed.open(c,"att222");
        assert first.getString("text").equals("Начало\r\nСтрока");
        version=2;
        CloudTest.refuse(()->ed.save(c,first));assert posts==0;
        JSONObject current=ed.open(c,"222").put("text","Лига\nНовая строка");
        ed.save(c,current);
        CloudTest.refuse(()->ed.save(c,current));assert posts==1;
        System.out.println("PASS download redirect without credentials, BOM/CRLF, upload, version conflict and replay");
    }
}
