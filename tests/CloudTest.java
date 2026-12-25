package app.svyazka.mobile;

import java.net.*;
import java.util.Base64;
import java.io.*;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;
import static java.nio.charset.StandardCharsets.UTF_8;

// In-memory transport. No request in this test accesses a network or a user account.
public final class CloudTest {
    static boolean scoped;
    static String id="abcdef11-abcd-1234-1234-000000000022";
    static int status=200;
    static class Simulated extends HttpsURLConnection {
        Simulated(URL u) {super(u);}
        public void disconnect(){}
        public void connect(){}
        public boolean usingProxy(){return false;}
        public String getCipherSuite(){return "";}
        public Certificate[] getServerCertificates(){return null;}
        public Certificate[] getLocalCertificates(){return null;}
        public OutputStream getOutputStream(){return new ByteArrayOutputStream();}
        public int getResponseCode(){return status;}
        public String getHeaderField(String key){
            return key.equals("Link")?"</wiki/api/v2/spaces/24/pages?cursor=more>; rel=\"next\"":null;
        }
        public InputStream getInputStream(){
            String url=getURL().toExternalForm();
            String auth=getRequestProperty("Authorization");
            assert !getInstanceFollowRedirects();
            String result="{}";
            if(url.endsWith("/_edge/tenant_info")){
                assert auth==null;
                assert url.equals("https://team.atlassian.net/_edge/tenant_info");
                result="{\"cloudId\":\""+id+"\"}";
            }else{
                boolean con=url.contains("/wiki/");
                String base=scoped?"https://api.atlassian.com/ex/"+(con?"confluence/":"jira/")+id:"https://team.atlassian.net";
                assert url.startsWith(base+"/"):url;
                assert ("Basic "+Base64.getEncoder().encodeToString(("a@example.org:"+(scoped&&con?"wiki":"jira")).getBytes(UTF_8))).equals(auth);
                if(url.endsWith("/myself"))result="{\"accountId\":\"a1\"}";
                if(url.endsWith("/project/VOL"))result="{\"name\":\"Volley\"}";
                if(url.endsWith("/spaces?keys=WORK"))result="{\"results\":[{\"id\":\"24\",\"key\":\"WORK\",\"name\":\"Shared\"}]}";
                if(url.endsWith("/pages/50"))result="{\"spaceId\":\"24\",\"title\":\"Ideas\"}";
            }
            return new ByteArrayInputStream(result.getBytes(UTF_8));
        }
    }
    static void refuse(RunnableWithError action) throws Exception {
        try{action.run();throw new AssertionError("Operation must fail");}catch(Cloud.Problem expected){}
    }
    interface RunnableWithError {void run() throws Exception;}
    public static void main(String[] args) throws Exception {
        URL.setURLStreamHandlerFactory(protocol->protocol.equals("https")?new URLStreamHandler(){
            protected URLConnection openConnection(URL u){return new Simulated(u);}
        }:null);
        for(boolean mode:new boolean[]{false,true}){
            scoped=mode;
            JSONObject c=new JSONObject().put("host","https://team.atlassian.net/wiki").put("project","vol").put("space","WORK")
                .put("parent","https://team.atlassian.net/wiki/spaces/WORK/pages/50/Ideas").put("email","a@example.org")
                .put("jiraToken","jira").put("wikiToken","wiki").put("scoped",mode);
            JSONObject cfg=Cloud.connect(c);
            assert cfg.getString("bank").equals("Ideas")&&cfg.getString("me").equals("a1");
            Cloud.call(cfg,"GET","/wiki/rest/api/content/search?cql=test","");
            Cloud.call(cfg,"POST","/wiki/api/v2/pages","{}");
            Cloud.call(cfg,"POST","/wiki/rest/api/content/55/label","[]");
            Cloud.call(cfg,"POST","/rest/api/3/search/jql","{}");
            Cloud.call(cfg,"POST","/rest/api/3/issue","{}");
            Cloud.call(cfg,"PUT","/rest/api/3/issue/VOL-5","{}");
            Cloud.call(cfg,"GET","/rest/api/3/issue/createmeta/VOL/issuetypes?maxResults=100","");
            Cloud.call(cfg,"POST","/rest/api/3/issue/VOL-5/transitions","{}");
            Cloud.call(cfg,"POST","/rest/api/3/issue/VOL-5/comment","{}");
            assert Cloud.call(cfg,"GET","/wiki/api/v2/spaces/24/pages?depth=all","").contains("cursor=more");
            Cloud.call(cfg,"GET","/wiki/api/v2/folders/12","");
            Cloud.call(cfg,"GET","/wiki/api/v2/pages/50/properties?key=emoji-title-published","");
            Cloud.call(cfg,"POST","/wiki/api/v2/pages?root-level=true","{}");
            JSONObject property = new JSONObject().put("key","emoji-title-published").put("value","1f4da");
            Cloud.call(cfg,"POST","/wiki/api/v2/pages/50/properties",property.toString());
            refuse(()->Cloud.call(cfg,"GET","/wiki/api/v2/pages/50/properties?key=other",""));
            refuse(()->Cloud.call(cfg,"POST","/wiki/api/v2/pages/50/properties",property.put("key","other").toString()));
            status=204;
            Cloud.call(cfg,"DELETE","/rest/api/3/issue/VOL-5","");
            Cloud.call(cfg,"DELETE","/wiki/api/v2/pages/50","");
            status=200;
            refuse(()->Cloud.call(cfg,"DELETE","/rest/api/3/issue/VOL-5?deleteSubtasks=true",""));
            refuse(()->Cloud.call(cfg,"DELETE","/wiki/api/v2/pages/50?purge=true",""));
            refuse(()->Cloud.call(cfg,"DELETE","/wiki/api/v2/spaces/24",""));
            refuse(()->Cloud.call(cfg,"POST","/rest/api/3/project/VOL",""));
            refuse(()->Cloud.connect(c.put("host","team.atlassian.net.example.org")));
            for(int code:new int[]{301,401,403,429,500}){
                status=code;
                refuse(()->Cloud.call(cfg,"GET","/rest/api/3/myself",""));
            }
            status=200;
        }
        System.out.println("PASS connection, cloud routing, classic and scoped credentials, endpoint restrictions, error handling");
    }
}
