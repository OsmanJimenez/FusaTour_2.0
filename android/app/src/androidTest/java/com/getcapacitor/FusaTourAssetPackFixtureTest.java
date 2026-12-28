package com.getcapacitor;

import static org.junit.Assert.*;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.Collections;
import java.util.Map;
import org.junit.Test;
import org.junit.runner.RunWith;
import androidx.test.ext.junit.runners.AndroidJUnit4;

/** Verify exact built APK pack and request denials. */
@RunWith(AndroidJUnit4.class)
public class FusaTourAssetPackFixtureTest {
    private static WebResourceRequest request(String url) {return request(url,false,Collections.emptyMap());}
    private static WebResourceRequest request(String url,boolean mainFrame,Map<String,String> headers) {
        return new WebResourceRequest() {
            public Uri getUrl(){return Uri.parse(url);}
            public boolean isForMainFrame(){return mainFrame;}
            public boolean isRedirect(){return false;}
            public boolean hasGesture(){return false;}
            public String getMethod(){return "GET";}
            public Map<String,String> getRequestHeaders(){return headers;}
        };
    }
    @Test public void rejectsTraversalAndNonCanonicalPaths() {
        String[] bad={"https://localhost/images/%2e%2e/secret.png","https://localhost/images/foo%2fbar.png",
            "https://localhost/images/%252e%252e/foo.png","https://localhost/images/%5cfoo.png",
            "https://localhost/images/%00foo.png","https://localhost/images//foo.png",
            "https://localhost/images/../foo.png","https://localhost/images/%GG.png",
            "https://localhost/images/Fondo.webp?x=1","https://localhost/images/Fondo.webp#fragment"};
        for(String url:bad) assertNull(url,FusaTourAssetPack.requestPath(Uri.parse(url)));
        assertEquals("/images/1596818672Educación.webp",FusaTourAssetPack.requestPath(Uri.parse("https://localhost/images/1596818672Educaci%C3%B3n.webp")));
        assertEquals("/images/Categorias/Ecoturismo.jpg",FusaTourAssetPack.requestPath(Uri.parse("https://localhost/images/Categorias/Ecoturismo.jpg")));
    }
    @Test public void packagedImageAndPanoramaAreLocalAndUnknownCannotFallThrough() throws Exception {
        FusaTourAssetPack p=new FusaTourAssetPack(InstrumentationRegistry.getInstrumentation().getTargetContext().getAssets());
        WebResourceResponse jpeg=p.intercept(request("https://localhost/images/1596818003Cultura_360.jpg"));
        assertEquals(200,jpeg.getStatusCode()); assertEquals("image/jpeg",jpeg.getMimeType());
        long bytes=0; try(InputStream in=jpeg.getData()){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)bytes+=n;}
        assertEquals(3693650L,bytes);
        WebResourceResponse accent=p.intercept(request("https://localhost/images/1596818672Educaci%C3%B3n.webp"));
        assertEquals(200,accent.getStatusCode());try(InputStream in=accent.getData()){assertTrue(in.read()>=0);}
        assertEquals(404,p.intercept(request("https://localhost/images/not-present.jpg")).getStatusCode());
        assertEquals(404,p.intercept(request("https://localhost/images/debug.log")).getStatusCode());
        assertEquals(404,p.intercept(request("https://localhost/images/%252e%252e/foo.png")).getStatusCode());
        assertNull(p.intercept(request("https://example.com/images/1596818003Cultura_360.jpg")));
        assertEquals(404,p.intercept(request("https://localhost/assets/taiga-ui/icons/no-icon.svg")).getStatusCode());
        assertEquals(404,p.intercept(request("https://localhost/assets/taiga-ui/icons/%252e%252e/x.svg")).getStatusCode());
        assertEquals(404,p.intercept(request("https://localhost/assets/taiga-ui/icons/sun.svg",true,Collections.emptyMap())).getStatusCode());
        assertEquals(404,p.intercept(request("https://localhost/assets/taiga-ui/icons/sun.svg",false,Collections.singletonMap("Sec-Fetch-Dest","iframe"))).getStatusCode());
        assertNull(p.intercept(request("https://localhost/index.html")));
    }
}
