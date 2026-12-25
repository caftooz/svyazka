package app.svyazka.mobile;

import java.util.Base64;
import org.json.*;
import java.net.*;
import java.io.*;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Cloud {
    static final class Problem extends Exception {
        Problem(String why) { super(why); }
    }

    private static String request(String address, String auth, String method, String payload) throws Exception {
        HttpsURLConnection http = (HttpsURLConnection) new URL(address).openConnection();
        try {
            http.setInstanceFollowRedirects(false);
            http.setUseCaches(false);
            http.setConnectTimeout(12000);
            http.setReadTimeout(25000);
            http.setRequestMethod(method);
            http.setRequestProperty("Accept","application/json");
            if (auth != null) http.setRequestProperty("Authorization","Basic " +
                Base64.getEncoder().encodeToString(auth.getBytes(UTF_8)));
            if (method.equals("POST") || method.equals("PUT")) {
                http.setRequestProperty("Content-Type","application/json; charset=utf-8");
                http.setDoOutput(true);
                byte[] data = payload.getBytes(UTF_8);
                http.setFixedLengthStreamingMode(data.length);
                try (OutputStream out = http.getOutputStream()) { out.write(data); }
            }
            int status = http.getResponseCode();
            boolean ok = status >= 200 && status < 300;
            InputStream source = ok ? http.getInputStream() : http.getErrorStream();
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            if (source != null) try (InputStream input = source) {
                byte[] bytes = new byte[8192];
                int n;
                while ((n = input.read(bytes)) != -1) {
                    if (buf.size() + n > 6000000) throw new Problem("Слишком большой ответ. Откройте страницу в браузере.");
                    buf.write(bytes,0,n);
                }
            }
            String text = buf.toString("UTF-8");
            if (!ok) {
                String hint = "Не удалось выполнить запрос";
                if (status == 401) hint = "Проверьте почту и срок действия токена";
                if (status == 403) hint = "Нет доступа. Проверьте права и разрешения токена";
                if (status == 404) hint = "Объект не найден или недоступен";
                if (status == 429) hint = "Лимит запросов. Повторите позже";
                if (status == 409) hint = "Страница изменилась. Откройте свежую версию перед сохранением";
                if (status == 400 || status == 422) {
                    hint = "Проверьте поля и уникальность заголовка";
                    try {
                        JSONObject error = new JSONObject(text);
                        String detail = error.optString("message","");
                        if (error.optJSONArray("errorMessages") != null) detail += " " + error.optJSONArray("errorMessages").join(" ");
                        if (error.optJSONObject("errors") != null) detail += " " + error.getJSONObject("errors");
                        if (!detail.trim().isEmpty()) hint = detail.substring(0, Math.min(360,detail.length()));
                    } catch (JSONException ignored) {}
                }
                throw new Problem(hint + " (" + status + ")");
            }
            if (text.trim().isEmpty()) return "{}";
            if (!text.trim().startsWith("{")) throw new Problem("Ожидался JSON. Проверьте адрес сайта и доступ к API.");
            // A paginated v2 response may carry the cursor only in its Link header.
            if (method.equals("GET") && address.contains("/wiki/api/v2/spaces/") && address.contains("/pages?")) {
                String link = http.getHeaderField("Link");
                if(link != null) {
                    java.util.regex.Matcher m=java.util.regex.Pattern.compile("<([^>]+)>;\\s*rel=\"?next").matcher(link);
                    if(m.find())return new JSONObject(text).put("nextPageLink",m.group(1)).toString();
                }
            }
            return text;
        } finally { http.disconnect(); }
    }

    static String call(JSONObject cfg, String method, String path, String data) throws Exception {
        String route = path.split("\\?",2)[0];
        boolean jira = route.startsWith("/rest/api/3/");
        boolean read = route.matches("/rest/api/3/(myself|project/[A-Za-z0-9_]+|issue/createmeta/[A-Za-z0-9_]+/issuetypes|issue/[A-Za-z0-9_-]+(/(transitions|comment))?)")
            || route.matches("/wiki/(api/v2/(spaces|spaces/[0-9]+/pages|folders/[0-9]+|pages/[0-9]+(/attachments)?|attachments(/(att)?[0-9]+)?)|rest/api/content/search)");
        boolean create = route.matches("/rest/api/3/(search/jql|issue|issue/[A-Za-z0-9_-]+/(transitions|comment))")
            || route.matches("/wiki/(api/v2/pages|rest/api/content/[0-9]+/label)");
        // Only the published title emoji can be requested or created through this route.
        if(path.matches("/wiki/api/v2/pages/[0-9]+/properties[?]key=emoji-title-published"))read=true;
        if(method.equals("POST") && path.matches("/wiki/api/v2/pages/[0-9]+/properties")){
            JSONObject property = new JSONObject(data);
            create = property.length()==2 && "emoji-title-published".equals(property.optString("key"))
                && property.optString("value").matches("[0-9a-f]{4,6}(-[0-9a-f]{4,6}){0,12}");
        }
        boolean edit = route.matches("/rest/api/3/issue/[A-Za-z0-9_-]+|/wiki/api/v2/pages/[0-9]+");
        // No purge, draft deletion, cascading deletes or arbitrary query parameters.
        boolean remove = method.equals("DELETE") && path.matches("/rest/api/3/issue/[A-Za-z][A-Za-z0-9_]*-[0-9]+|/wiki/api/v2/pages/[0-9]+");
        if (!(remove || method.equals("GET") && read || method.equals("POST") && create || method.equals("PUT") && edit)
            || path.contains("#") || path.contains("\\") || path.contains("\n") || path.contains("\r"))
            throw new Problem("Недопустимый запрос");
        String base = "https://" + cfg.getString("host");
        if (cfg.has("cloudId")) base = "https://api.atlassian.com/ex/" + (jira?"jira/":"confluence/") + cfg.getString("cloudId");
        String token = cfg.getString(jira?"jiraToken":"wikiToken");
        try {
            return request(base + path, cfg.getString("email")+":"+token, method, data);
        } catch (Problem e) { throw new Problem((jira?"Jira · ":"Confluence · ") + e.getMessage()); }
    }

    static JSONObject connect(JSONObject input) throws Exception {
        String host = input.getString("host").trim().toLowerCase(Locale.ROOT).replaceFirst("^https://","").replaceFirst("/.*$","");
        if (!host.contains(".")) host += ".atlassian.net";
        if (!host.matches("[a-z0-9][a-z0-9-]{0,62}\\.atlassian\\.net"))
            throw new Problem("Нужен адрес вида team.atlassian.net");
        String project = input.getString("project").trim().toUpperCase(Locale.ROOT);
        String space = input.getString("space").trim();
        String parent = input.getString("parent").trim().replaceFirst("^https://[^/]+/wiki/spaces/[^/]+/pages/([0-9]+).*","$1");
        if (!project.matches("[A-Z][A-Z0-9_]*") || !space.matches("[~A-Za-z0-9_:-]+") || !parent.matches("[0-9]*"))
            throw new Problem("Проверьте ключи проекта и пространства, а также ID страницы.");
        String email = input.getString("email").trim(), jiraToken = input.getString("jiraToken").trim();
        if (!email.contains("@") || email.contains(":") || jiraToken.isEmpty()) throw new Problem("Укажите почту и токен.");
        boolean scoped = input.optBoolean("scoped");
        String wikiToken = scoped ? input.getString("wikiToken").trim() : jiraToken;
        if (wikiToken.isEmpty()) throw new Problem("Введите токен Confluence.");
        JSONObject cfg = new JSONObject().put("host",host).put("email",email).put("project",project)
            .put("space",space).put("parent",parent).put("jiraToken",jiraToken).put("wikiToken",wikiToken);
        if (scoped) {
            String id = new JSONObject(request("https://"+host+"/_edge/tenant_info",null,"GET","")).getString("cloudId");
            if (!id.matches("[0-9a-fA-F-]{36}")) throw new Problem("Не найден ID облака");
            cfg.put("cloudId",id);
        }
        JSONObject me = new JSONObject(call(cfg,"GET","/rest/api/3/myself",""));
        cfg.put("me",me.getString("accountId")).put("name",me.optString("displayName",email));
        JSONObject projectData = new JSONObject(call(cfg,"GET","/rest/api/3/project/"+project,""));
        cfg.put("projectName", projectData.getString("name"));
        JSONArray list = new JSONObject(call(cfg,"GET","/wiki/api/v2/spaces?keys="+URLEncoder.encode(space,"UTF-8"),"")).getJSONArray("results");
        if (list.length()==0) throw new Problem("Проверьте ключ пространства Confluence и доступ к нему.");
        JSONObject sp = list.getJSONObject(0);
        cfg.put("spaceId",sp.getString("id")).put("space",sp.getString("key")).put("spaceName",sp.getString("name"));
        if (!parent.isEmpty()) {
            JSONObject page = new JSONObject(call(cfg,"GET","/wiki/api/v2/pages/"+parent,""));
            if (!page.getString("spaceId").equals(cfg.getString("spaceId"))) throw new Problem("Банк идей находится в другом пространстве.");
            cfg.put("bank",page.getString("title"));
        }
        return cfg;
    }
}
