package dev.osmanjimenez.fusatour;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import java.security.MessageDigest;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

@RunWith(AndroidJUnit4.class)
public class PackagedCatalogueTest {
    @Test
    public void bundledOriginAndCatalogue() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("dev.osmanjimenez.fusatour", context.getPackageName());
        try (InputStream media = context.getAssets().open("fusatour-media/manifest.json");
             InputStream metadata = context.getAssets().open("public/fusa-native-pack.json")) {
            JSONObject pack = new JSONObject(read(media));
            JSONObject webPack = new JSONObject(read(metadata));
            assertEquals(BuildConfig.FUSATOUR_MEDIA_PACK_VERSION,pack.getString("packVersion"));
            assertEquals(pack.getString("packVersion"),webPack.getString("packVersion"));
            JSONArray entries=pack.getJSONArray("entries");
            assertEquals(172,entries.length());
            for(int i=0;i<entries.length();i++) {
                JSONObject entry=entries.getJSONObject(i);MessageDigest digest=MessageDigest.getInstance("SHA-256");
                long total=0;
                try(InputStream in=context.getAssets().open("fusatour-media"+entry.getString("path"))){
                    byte[] buf=new byte[8192];int n;
                    while((n=in.read(buf))!=-1){digest.update(buf,0,n);total+=n;}
                }
                assertEquals(entry.getLong("bytes"),total);
                StringBuilder hex=new StringBuilder(64);
                for(byte b:digest.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
                assertEquals(entry.getString("sha256"),hex.toString());
            }
            assertEquals(0,context.getAssets().list("public/images").length);
        }
        try(InputStream in=context.getAssets().open("fusatour-icons/manifest.json");
            InputStream metadata=context.getAssets().open("public/fusa-native-pack.json")){
            JSONObject pack=new JSONObject(read(in)),web=new JSONObject(read(metadata));
            assertEquals(BuildConfig.FUSATOUR_ICON_PACK_VERSION,pack.getString("packVersion"));
            assertEquals(pack.getString("packVersion"),web.getString("iconPackVersion"));
            JSONArray icons=pack.getJSONArray("entries");assertEquals(4337,icons.length());
            for(int i=0;i<icons.length();i++){
                JSONObject e=icons.getJSONObject(i);MessageDigest digest=MessageDigest.getInstance("SHA-256");long total=0;
                try(InputStream asset=context.getAssets().open("fusatour-icons"+e.getString("path"))){
                    byte[] bytes=new byte[8192];int n;while((n=asset.read(bytes))!=-1){digest.update(bytes,0,n);total+=n;}
                }
                assertEquals(e.getLong("bytes"),total);StringBuilder hex=new StringBuilder(64);
                for(byte x:digest.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
                assertEquals(e.getString("sha256"),hex.toString());
            }
            assertEquals(0,context.getAssets().list("public/assets/taiga-ui/icons").length);
        }
        try (InputStream index = context.getAssets().open("public/index.html")) {
            assertTrue(read(index).contains("base href=\"/\""));
        }
        try (InputStream data = context.getAssets().open("public/data/fusatour/destinations.json")) {
            JSONArray destinations = new JSONArray(read(data));
            assertTrue(destinations.length() >= 19);
        }
        try (InputStream panorama = context.getAssets().open("public/data/fusatour/immersive-tours.json")) {
            JSONArray tours = new JSONArray(read(panorama));
            assertTrue(tours.length() > 0);
        }
    }

    private String read(InputStream input) throws Exception {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] bytes = new byte[8192];
        int count;
        while ((count = input.read(bytes)) != -1) buffer.write(bytes, 0, count);
        return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
    }
}
