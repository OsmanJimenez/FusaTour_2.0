package dev.osmanjimenez.fusatour;

import static org.junit.Assert.*;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Actual WebView fetch from native HTTPS origin, not a static APK archive-only assertion. */
@RunWith(AndroidJUnit4.class)
public class FusaMediaWebViewTest {
    public static String eval(ActivityScenario<MainActivity> s,String js)throws Exception{
        AtomicReference<String> value=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
        s.onActivity(a->a.getBridge().getWebView().evaluateJavascript(js,r->{value.set(r);done.countDown();}));
        assertTrue("WebView evaluation",done.await(15,TimeUnit.SECONDS));return value.get();
    }
    public static void waitFor(ActivityScenario<MainActivity> s,String js)throws Exception{
        long end=SystemClock.elapsedRealtime()+90000;String last="";
        while(SystemClock.elapsedRealtime()<end){
            try{last=eval(s,js);if("true".equals(last))return;}catch(IllegalStateException ignored){}
            SystemClock.sleep(250);
        }
        fail("WebView condition unmet "+js+" last="+last);
    }
    public static void assertMedia(ActivityScenario<MainActivity> s)throws Exception{
        String[] paths={"/images/Fondo.webp","/images/1596818672Educación.webp",
            "/images/1596813683Plaza_360.jpg","/images/1596818003Cultura_360.jpg",
            "/images/1596818032Cultura_360.jpg","/images/1597154617Cultura_360.jpg"};
        JSONArray requested=new JSONArray();for(String p:paths)requested.put(p);
        JSONObject expected;
        try(InputStream in=InstrumentationRegistry.getInstrumentation().getTargetContext().getAssets().open("fusatour-media/manifest.json")){
            expected=new JSONObject(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        assertEquals(BuildConfig.FUSATOUR_MEDIA_PACK_VERSION,expected.getString("packVersion"));
        // Check real pinned SVGs referenced by the Fusa UI, not merely arbitrary icons.
        JSONObject iconManifest;
        try(InputStream in=InstrumentationRegistry.getInstrumentation().getTargetContext().getAssets().open("fusatour-icons/manifest.json")){
            iconManifest=new JSONObject(new String(in.readAllBytes(),StandardCharsets.UTF_8));
        }
        assertEquals(BuildConfig.FUSATOUR_ICON_PACK_VERSION,iconManifest.getString("packVersion"));
        JSONArray iconEntries=iconManifest.getJSONArray("entries");assertEquals(4337,iconEntries.length());
        JSONArray iconRequests=new JSONArray();
        for(String name:new String[]{"sun","moon","house","map","star","clock","x","share-2","chevron-right"}){
            JSONObject selected=null;
            for(int i=0;i<iconEntries.length();i++){
                JSONObject entry=iconEntries.getJSONObject(i);String path=entry.getString("path");
                if(path.endsWith("/"+name+".svg")){selected=entry;break;}
                if(path.endsWith("/tuiIcon"+name.substring(0,1).toUpperCase(java.util.Locale.ROOT)+name.substring(1)+".svg"))selected=entry;
            }
            assertNotNull("Pinned UI icon missing: "+name,selected);iconRequests.put(selected.getString("path"));
        }
        String js="window.__fusaQaMedia=null;window.__fusaQaError=null;(async()=>{const paths="+requested+";const icons="+iconRequests+
          ";const result=await Promise.all(paths.map(async p=>{const url=p.split('/').map(encodeURIComponent).join('/');"+
          "const r=await fetch(url,{cache:'no-store'});const b=await r.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('');"+
          "await new Promise((ok,bad)=>{const image=new Image();image.onload=()=>image.naturalWidth>0?ok():bad(Error('image empty'));image.onerror=bad;image.src=url});"+
          "return [p,r.status,r.headers.get('content-type'),b.byteLength,hash]}));"+
          "const iconResults=await Promise.all(icons.map(async p=>{const r=await fetch(p,{cache:'no-store'});const b=await r.arrayBuffer();const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b))).map(x=>x.toString(16).padStart(2,'0')).join('');return [p,r.status,r.headers.get('content-type'),b.byteLength,hash]}));"+
          "const [missing,encoded,log,catalog]=await Promise.all([fetch('/images/no-such-media.jpg'),fetch('/images/%252e%252e/x.jpg'),fetch('/images/debug.log'),fetch('/data/fusatour/immersive-tours.json')]);"+
          "const noIcon=await fetch('/assets/taiga-ui/icons/not-present-fusa.svg');const badIcon=await fetch('/assets/taiga-ui/icons/%252e%252e/x.svg');window.__fusaQaMedia=[result,missing.status,encoded.status,log.status,(await catalog.json()).length,iconResults,noIcon.status,badIcon.status]})().catch(e=>window.__fusaQaError=String(e));true";
        eval(s,js);waitFor(s,"window.__fusaQaMedia!==null||window.__fusaQaError!==null");
        assertEquals("Media fetch error","null",eval(s,"window.__fusaQaError"));
        JSONArray results=new JSONArray(eval(s,"window.__fusaQaMedia"));
        assertEquals(404,results.getInt(1));assertEquals(404,results.getInt(2));assertEquals(404,results.getInt(3));assertEquals(4,results.getInt(4));
        assertEquals(404,results.getInt(6));assertEquals(404,results.getInt(7));
        JSONArray iconRows=results.getJSONArray(5);assertEquals(iconRequests.length(),iconRows.length());
        for(int i=0;i<iconRows.length();i++){
            JSONArray row=iconRows.getJSONArray(i);JSONObject entry=null;
            for(int j=0;j<iconEntries.length();j++)if(iconEntries.getJSONObject(j).getString("path").equals(row.getString(0)))entry=iconEntries.getJSONObject(j);
            assertNotNull(entry);assertEquals(200,row.getInt(1));assertTrue(row.getString(2).startsWith("image/svg+xml"));
            assertEquals(entry.getLong("bytes"),row.getLong(3));assertEquals(entry.getString("sha256"),row.getString(4));
        }
        JSONArray rows=results.getJSONArray(0);assertEquals(paths.length,rows.length());
        for(int i=0;i<rows.length();i++){
            JSONArray r=rows.getJSONArray(i);JSONObject entry=null;
            JSONArray entries=expected.getJSONArray("entries");
            for(int j=0;j<entries.length();j++)if(entries.getJSONObject(j).getString("path").equals(r.getString(0)))entry=entries.getJSONObject(j);
            assertNotNull(entry);assertEquals(200,r.getInt(1));assertTrue(r.getString(2).startsWith(entry.getString("mime")));
            assertEquals(entry.getLong("bytes"),r.getLong(3));assertEquals(entry.getString("sha256"),r.getString(4));
        }
    }
    @Test public void builtinOnlineIndependentNativeWebViewMedia()throws Exception{
        try(ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
            waitFor(s,"location.origin==='https://localhost'&&!!document.querySelector('#hero-title')&&!!document.querySelector('.app-shell main')");
            assertMedia(s);
            // Navigate real app route, not isolated static catalogue.
            eval(s,"location.href='/blog/monumento-lucho-herrera/';true");
            waitFor(s,"location.pathname.includes('monumento-lucho-herrera')&&document.body.innerText.includes('Monumento Lucho Herrera')");
            assertMedia(s);
        }
    }
}
