package app.svyazka.mobile;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import javax.xml.parsers.*;
import javax.xml.transform.*;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Edits selected XML text nodes and cells. Unedited package parts stay byte-identical. */
final class Office {
    private static final String WORD="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static final String DRAW="http://schemas.openxmlformats.org/drawingml/2006/main";
    private static final String SHEET="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private final Map<String,byte[]> entries=new TreeMap<>();
    private final JSONArray fields=new JSONArray();
    private final JSONObject changes;
    private int applied, chars;

    static JSONArray read(String name,byte[] data)throws Exception{return new Office(name,data,null).fields;}
    static byte[] patch(String name,byte[] data,JSONObject updates)throws Exception{
        Office pkg=new Office(name,data,updates);
        if(pkg.applied!=updates.length()||pkg.applied==0)throw new Cloud.Problem("Нет доступных изменений");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(out)){
            for(Map.Entry<String,byte[]> e:pkg.entries.entrySet()){
                zip.putNextEntry(new ZipEntry(e.getKey()));
                zip.write(e.getValue());zip.closeEntry();
            }
        }
        return out.toByteArray();
    }
    private static Document parse(byte[] bytes)throws Exception{
        String raw=UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes)).toString();
        if(raw.contains("<!DOCTYPE")||raw.contains("<!ENTITY")||raw.indexOf(0)>=0)
            throw new Cloud.Problem("Неподдерживаемая разметка документа");
        DocumentBuilderFactory f=DocumentBuilderFactory.newInstance();
        f.setNamespaceAware(true);
        f.setExpandEntityReferences(false);
        DocumentBuilder parser=f.newDocumentBuilder();
        parser.setEntityResolver((pub,sys)->{throw new org.xml.sax.SAXException();});
        return parser.parse(new org.xml.sax.InputSource(new StringReader(raw.startsWith("\ufeff")?raw.substring(1):raw)));
    }
    private static String text(Element e,String ns){
        NodeList list=e.getElementsByTagNameNS(ns,"t");
        StringBuilder s=new StringBuilder();
        for(int i=0;i<list.getLength();i++)s.append(list.item(i).getTextContent());
        return s.toString();
    }
    private String record(String label,String current,boolean numeric)throws Exception{
        int index=fields.length();
        if(index>=1800||(chars+=current.length())>420000) throw new Cloud.Problem("Слишком много текста или ячеек для мобильного редактора");
        fields.put(new JSONObject().put("label",label).put("value",current).put("numeric",numeric));
        if(changes==null||!changes.has(""+index))return null;
        String next=changes.getString(""+index);
        if(next.matches("(?s).*[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F].*"))throw new Cloud.Problem("В тексте есть недопустимые символы");
        applied++;
        return next;
    }
    private void sheet(Document d,String label,List<String> shared)throws Exception{
        NodeList cells=d.getElementsByTagNameNS(SHEET,"c");
        for(int i=0;i<cells.getLength();i++){
            Element c=(Element)cells.item(i);
            String type=c.getAttribute("t");
            if(c.getElementsByTagNameNS(SHEET,"f").getLength()!=0)continue;
            boolean number=type.isEmpty()||type.equals("n");
            if(!number&&!type.equals("s")&&!type.equals("inlineStr"))continue;
            Node original=c.getElementsByTagNameNS(SHEET,type.equals("inlineStr")?"is":"v").item(0);
            if(original==null)continue;
            String value=original.getTextContent();
            if(type.equals("s"))value=shared.get(Integer.parseInt(value));
            if(type.equals("inlineStr"))value=text((Element)original,SHEET);
            String v=record(label+" · "+c.getAttribute("r"),value,number);
            if(v==null)continue;
            if(number){
                v=v.replace(',','.');
                if(!v.matches("-?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[Ee][+-]?[0-9]+)?")||!Double.isFinite(Double.parseDouble(v)))
                    throw new Cloud.Problem("В ячейке "+c.getAttribute("r")+" должно быть число");
                original.setTextContent(v);
            }else{
                Element inline=d.createElementNS(SHEET,"is"),t=d.createElementNS(SHEET,"t");
                t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
                t.setTextContent(v);inline.appendChild(t);c.replaceChild(inline,original);c.setAttribute("t","inlineStr");
            }
        }
    }
    private void runs(Document d,String label,String ns)throws Exception{
        NodeList runs=d.getElementsByTagNameNS(ns,"t");
        for(int i=0;i<runs.getLength();i++){
            Element e=(Element)runs.item(i);
            String old=e.getTextContent();
            if(old.trim().isEmpty())continue;
            String v=record(label+" · "+(i+1),old,false);
            if(v!=null){
                e.setTextContent(v);
                if(ns.equals(WORD))e.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
            }
        }
    }
    private Office(String name,byte[] data,JSONObject updates)throws Exception{
        changes=updates;
        int total=0;
        try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(data))){
            ZipEntry e;
            byte[] buf=new byte[8192];
            while((e=zip.getNextEntry())!=null){
                String file=e.getName();
                if(file.contains("..")||file.startsWith("/")||file.contains("\\")||entries.containsKey(file)||file.startsWith("_xmlsignatures/")||file.endsWith("vbaProject.bin"))
                    throw new Cloud.Problem("Подписанные или нестандартные документы недоступны для изменений");
                ByteArrayOutputStream o=new ByteArrayOutputStream();
                int n;
                while((n=zip.read(buf))!=-1){
                    total+=n;
                    if(entries.size()>1500||total>12*1024*1024)throw new Cloud.Problem("Слишком большой документ после распаковки");
                    o.write(buf,0,n);
                }
                entries.put(file,o.toByteArray());
            }
        }
        if(!entries.containsKey("[Content_Types].xml"))throw new Cloud.Problem("Нужен обычный документ Office без пароля");
        List<String> shared=new ArrayList<>();
        if(entries.containsKey("xl/sharedStrings.xml")){
            NodeList list=parse(entries.get("xl/sharedStrings.xml")).getElementsByTagNameNS(SHEET,"si");
            for(int i=0;i<list.getLength();i++)shared.add(text((Element)list.item(i),SHEET));
        }
        String suffix=name.toLowerCase(Locale.ROOT);
        for(Map.Entry<String,byte[]> part:entries.entrySet()){
            String k=part.getKey();
            boolean word=suffix.endsWith(".docx")&&k.equals("word/document.xml");
            boolean slide=suffix.endsWith(".pptx")&&k.matches("ppt/slides/slide[0-9]+\\.xml");
            boolean spreadsheet=suffix.endsWith(".xlsx")&&k.matches("xl/worksheets/sheet[0-9]+\\.xml");
            if(!(word||slide||spreadsheet))continue;
            if(part.getValue().length>2500000)throw new Cloud.Problem("Раздел документа слишком большой");
            Document d=parse(part.getValue());
            String num=k.replaceAll("[^0-9]","");
            int before=applied;
            if(spreadsheet)sheet(d,"Лист "+num,shared);
            else runs(d,word?"Текст":"Слайд "+num,word?WORD:DRAW);
            if(before!=applied){
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                Transformer tr=TransformerFactory.newInstance().newTransformer();
                tr.setOutputProperty(OutputKeys.ENCODING,"UTF-8");
                tr.transform(new DOMSource(d),new StreamResult(out));
                part.setValue(out.toByteArray());
            }
        }
        if(fields.length()==0)throw new Cloud.Problem("Нет поддерживаемых текстовых фрагментов или ячеек");
    }
}
