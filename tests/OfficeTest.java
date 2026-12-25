package app.svyazka.mobile;
import java.nio.file.*;
import org.json.*;
public class OfficeTest {
    public static void main(String[] args)throws Exception{
        for(String suffix:new String[]{"docx","pptx","xlsx"}){
            String name="test."+suffix;
            byte[] data=Files.readAllBytes(Paths.get(args[0],name));
            JSONArray fields=Office.read(name,data);
            JSONObject changes=new JSONObject().put("0","Новый & <текст>");
            if(suffix.equals("xlsx")){
                assert fields.length()==3;
                changes.put("1","41");
                boolean refused=false;
                try{Office.patch(name,data,new JSONObject().put("1","text"));}catch(Cloud.Problem ex){refused=true;}
                assert refused;
            }
            byte[] result=Office.patch(name,data,changes);
            Files.write(Paths.get(args[0],"edited."+suffix),result);
            assert Office.read(name,result).getJSONObject(0).getString("value").equals("Новый & <текст>");
            System.out.println("PASS "+name);
        }
    }
}
