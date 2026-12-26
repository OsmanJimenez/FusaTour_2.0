package dev.osmanjimenez.fusatour;

import static org.junit.Assert.*;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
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
