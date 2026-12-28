/* FusaTour: product-only immutable media compatibility gate after common V4 validation. */
package ee.forgr.capacitor_updater;

import java.io.*;
import java.nio.charset.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;
import java.util.regex.*;
import org.json.*;

final class FusaTourOtaPackPolicy {
    private FusaTourOtaPackPolicy() {}
    private static final int MAX_INDEX=256*1024, MAX_ICON_INDEX=2*1024*1024, MAX_CATALOGUE=1024*1024, MAX_LIST=2000;
    private static final String META="fusa-native-pack.json", DATA="data/fusatour/";
    private static final Pattern HEADER=Pattern.compile("\\A\\{\\\"schema\\\":1,\\\"packVersion\\\":\\\"([a-f0-9]{64})\\\",\\\"entries\\\":");
    private static String read(InputStream in,int max)throws IOException {
        try(InputStream source=in; ByteArrayOutputStream output=new ByteArrayOutputStream()){
            byte[] b=new byte[4096];int bytes=0;
            for(int n;(n=source.read(b))!=-1;){if(n==0)continue;if(bytes+n>max)throw new IOException("FusaTour local metadata too large");output.write(b,0,n);bytes+=n;}
            try{return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                      .decode(java.nio.ByteBuffer.wrap(output.toByteArray())).toString();}
            catch(CharacterCodingException e){throw new IOException("Invalid FusaTour UTF-8 metadata",e);}
        }
    }
    private static String entry(ZipFile z,String path,int max)throws IOException{
        ZipEntry e=z.getEntry(path);
        if(e==null||e.isDirectory()||e.getSize()<1||e.getSize()>max)throw new IOException("Missing/bounded FusaTour metadata");
        return read(z.getInputStream(e),max);
    }
    private static String hash(String s)throws IOException{
        try{return PhotoLayraLocalPolicy.hex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
        catch(GeneralSecurityException e){throw new IOException("SHA unavailable",e);}
    }
    private static JSONArray bounded(JSONArray list)throws IOException{
        if(list.length()>MAX_LIST)throw new IOException("FusaTour bounded catalogue");
        return list;
    }
    private static void requireRef(Object name,boolean nullable,Set<String> paths)throws IOException{
        if(nullable&&(name==null||name==JSONObject.NULL))return;
        if(!(name instanceof String)||((String)name).length()>512||!paths.contains("/images/"+name))throw new IOException("Catalogue media is outside immutable pack");
    }
    private static String verifiedPackVersion(String packed)throws IOException{
        Matcher header=HEADER.matcher(packed);
        if(!header.find()||!packed.endsWith("]}\n"))throw new IOException("Invalid immutable FusaTour manifest");
        String expected=header.group(1),entriesJson=packed.substring(header.end(),packed.length()-2);
        if(!entriesJson.startsWith("[")||!entriesJson.endsWith("]")||!expected.equals(hash(entriesJson)))throw new IOException("Immutable pack index digest mismatch");
        return expected;
    }
    static void validateArchive(File zip,InputStream immutableManifest,InputStream immutableIcons)throws IOException {
        // Common V4 authentication/ZIP checks already completed. Bind both exact
        // APK pack indexes before extracting any mutable web assets.
        String packed=read(immutableManifest,MAX_INDEX),icons=read(immutableIcons,MAX_ICON_INDEX);
        String expected=verifiedPackVersion(packed),expectedIcons=verifiedPackVersion(icons);
        try(ZipFile z=new ZipFile(zip)){
            Enumeration<? extends ZipEntry> names=z.entries();
            while(names.hasMoreElements()){
                String name=names.nextElement().getName().toLowerCase(Locale.ROOT);
                if(name.equals("images")||name.startsWith("images/")||name.equals("fusatour-media")||name.startsWith("fusatour-media/")||name.equals("fusatour-icons")||name.startsWith("fusatour-icons/")||name.equals("assets/taiga-ui/icons")||name.startsWith("assets/taiga-ui/icons/"))throw new IOException("OTA attempted to shadow immutable media");
            }
            String supplied=entry(z,META,256);
            if(!supplied.equals("{\"schema\":1,\"packVersion\":\""+expected+"\",\"iconPackVersion\":\""+expectedIcons+"\"}\n"))throw new IOException("OTA pack version differs from immutable APK pack");
            JSONObject iconIndex=new JSONObject(icons);JSONArray iconEntries=iconIndex.getJSONArray("entries");
            if(iconIndex.getInt("schema")!=1||iconEntries.length()!=4337)throw new IOException("Unexpected immutable icon count");
            Set<String> iconPaths=new HashSet<>();
            for(int i=0;i<iconEntries.length();i++){
                String icon=iconEntries.getJSONObject(i).getString("path");
                if(!icon.startsWith("/assets/taiga-ui/icons/")||!iconPaths.add(icon))throw new IOException("Invalid immutable icon entry");
            }
            JSONObject index=new JSONObject(packed);JSONArray images=bounded(index.getJSONArray("entries"));
            if(images.length()!=172||index.getInt("schema")!=1)throw new IOException("Unexpected immutable media count");
            Set<String> paths=new HashSet<>();
            for(int i=0;i<images.length();i++){
                String name=images.getJSONObject(i).getString("path");
                if(!name.startsWith("/images/")||!paths.add(name))throw new IOException("Invalid immutable media path");
            }
            for(String required:Arrays.asList("Fondo.webp","historias/Datos.webp","historias/Eventos.webp","historias/Simbolos.webp","historias/Comida_Tipica.webp","historias/Clima.webp"))requireRef(required,false,paths);
            for(String file:Arrays.asList("categories.json","tags.json")){
                JSONArray list=bounded(new JSONArray(entry(z,DATA+file,MAX_CATALOGUE)));
                for(int i=0;i<list.length();i++)requireRef(list.getJSONObject(i).get("image"),true,paths);
            }
            JSONArray destinations=bounded(new JSONArray(entry(z,DATA+"destinations.json",MAX_CATALOGUE)));
            JSONArray tours=bounded(new JSONArray(entry(z,DATA+"immersive-tours.json",MAX_CATALOGUE)));
            JSONArray unavailable=bounded(new JSONObject(entry(z,DATA+"asset-status.json",MAX_CATALOGUE)).getJSONArray("unavailableSupplementaryPhotos"));
            Set<String> sourceOnly=new HashSet<>();
            for(int i=0;i<unavailable.length();i++){
                JSONObject s=unavailable.getJSONObject(i);
                if(!s.getBoolean("availableLocally"))sourceOnly.add(s.getInt("destinationId")+"\0"+s.getString("source"));
            }
            if(destinations.length()<1||tours.length()<1)throw new IOException("Empty FusaTour catalogue");
            for(int i=0;i<destinations.length();i++){
                JSONObject d=destinations.getJSONObject(i);requireRef(d.get("coverImage"),true,paths);
                JSONArray gallery=bounded(d.getJSONArray("gallery")),supplementary=bounded(d.getJSONArray("supplementaryPhotos"));
                for(int j=0;j<gallery.length();j++)requireRef(gallery.getJSONObject(j).get("fileName"),false,paths);
                for(int j=0;j<supplementary.length();j++)if(!sourceOnly.contains(d.getInt("id")+"\0"+supplementary.getString(j)))throw new IOException("Unclassified supplementary source");
            }
            for(int i=0;i<tours.length();i++)requireRef(tours.getJSONObject(i).get("fileName"),false,paths);
        }catch(JSONException e){throw new IOException("Invalid bounded FusaTour catalogue",e);}
    }
}
