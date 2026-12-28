package dev.osmanjimenez.fusatour.ota;

import android.Manifest;
import android.app.Instrumentation;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Base64;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import dev.osmanjimenez.fusatour.BuildConfig;
import dev.osmanjimenez.fusatour.MainActivity;
import dev.osmanjimenez.fusatour.FusaMediaWebViewTest;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Tests the real native OTA facade, streaming/framing and patched Capgo
 * installer against ephemeral encrypted signed fixtures from the test APK.
 * The instrumented loopback connector is native-test-only and never ships
 * in the production app; production direct TLS transport remains fixed-host. */
@RunWith(AndroidJUnit4.class)
public class FusaTourOtaIntegrationTest {
    private static final Instrumentation inst=InstrumentationRegistry.getInstrumentation();
    private String eval(ActivityScenario<MainActivity> scenario,String js)throws Exception {
        AtomicReference<String> value=new AtomicReference<>();CountDownLatch done=new CountDownLatch(1);
        scenario.onActivity(a->a.getBridge().getWebView().evaluateJavascript(js,r->{value.set(r);done.countDown();}));
        assertTrue("WebView evaluation callback",done.await(12,TimeUnit.SECONDS));return value.get();
    }
    private void waitFor(ActivityScenario<MainActivity> scenario,String js)throws Exception {
        long end=SystemClock.elapsedRealtime()+60000;String result="";
        while(SystemClock.elapsedRealtime()<end){
            try{result=eval(scenario,js);if("true".equals(result))return;}catch(IllegalStateException ignored){}
            SystemClock.sleep(250);
        }
        try{
            System.out.println("OTA failure UI: "+eval(scenario,"document.body?.innerText?.slice(0,1800)"));
            System.out.println("OTA failure metadata: "+eval(scenario,"JSON.stringify({origin:location.origin,hash:location.hash,marker:document.querySelector('meta[name=fusatour-ota-fixture]')?.content})"));
        }catch(Exception ignored){}
        fail("OTA WebView condition not met: "+js+" last="+result);
    }
    private void tap(ActivityScenario<MainActivity> scenario,String selector)throws Exception {
        String q=JSONObject.quote(selector);
        assertEquals("true",eval(scenario,"(()=>{const e=document.querySelector("+q+");if(!e)return false;e.scrollIntoView({block:'center',behavior:'instant'});return true})()"));
        SystemClock.sleep(400);
        JSONArray rect=new JSONArray(eval(scenario,"(()=>{const e=document.querySelector("+q+");const r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return [x,y,devicePixelRatio,e.contains(document.elementFromPoint(x,y))]})()"));
        assertTrue("OTA tap target visible "+selector+" "+rect,rect.getBoolean(3));
        int[] origin=new int[2];scenario.onActivity(a->a.getBridge().getWebView().getLocationOnScreen(origin));
        float x=(float)(origin[0]+rect.getDouble(0)*rect.getDouble(2)),y=(float)(origin[1]+rect.getDouble(1)*rect.getDouble(2));
        long t=SystemClock.uptimeMillis();
        MotionEvent down=MotionEvent.obtain(t,t,MotionEvent.ACTION_DOWN,x,y,0),up=MotionEvent.obtain(t,t+60,MotionEvent.ACTION_UP,x,y,0);
        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{assertTrue(inst.getUiAutomation().injectInputEvent(down,true));SystemClock.sleep(60);assertTrue(inst.getUiAutomation().injectInputEvent(up,true));}finally{down.recycle();up.recycle();}
    }
    private void openSettings(ActivityScenario<MainActivity> s)throws Exception {
        waitFor(s,"!!document.querySelector('[data-fusa-ota-open]')");
        if(!"true".equals(eval(s,"Boolean(document.querySelector('[data-fusa-ota-panel]'))")))tap(s,"[data-fusa-ota-open]");
        waitFor(s,"!!document.querySelector('[data-fusa-ota-panel] [data-fusa-ota-check]')");
    }
    private void closeSettings(ActivityScenario<MainActivity> s)throws Exception {
        if("true".equals(eval(s,"Boolean(document.querySelector('[data-fusa-ota-panel]'))")))tap(s,"button[aria-label='Cerrar actualizaciones']");
        waitFor(s,"!document.querySelector('[data-fusa-ota-panel]')");
    }
    private void connectFixture(ActivityScenario<MainActivity> s,FixtureServer server){
        s.onActivity(a->{
            PhotoLayraOtaPlugin p=(PhotoLayraOtaPlugin)a.getBridge().getPlugin("PhotoLayraOta").getInstance();
            assertNotNull(p);p.setFixtureConnector(server::open);
        });
    }
    private static byte[] readAll(InputStream in)throws IOException {
        try(InputStream source=in;ByteArrayOutputStream dest=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;while((n=source.read(buf))!=-1){dest.write(buf,0,n);if(dest.size()>11*1024*1024)throw new IOException("fixture bound");}return dest.toByteArray();
        }
    }
    private static final class FixtureServer implements Closeable {
        enum Mode {GOOD,BAD,MISMATCH,WRONG_CATALOG,WRONG_ICON_PACK,TAMPER_MANIFEST,TAMPER_BUNDLE}
        final byte[] goodManifest,goodBundle,badManifest,badBundle,mismatchManifest,mismatchBundle,wrongCatalogManifest,wrongCatalogBundle,wrongIconManifest,wrongIconBundle;
        final ServerSocket listener; final Thread thread;
        volatile Mode mode=Mode.GOOD;volatile int manifestRequests,redirectRequests,bundleRequests;
        FixtureServer()throws Exception{
            var assets=inst.getContext().getAssets();
            goodManifest=readAll(assets.open("ota-fixtures/good-manifest.json"));goodBundle=readAll(assets.open("ota-fixtures/good.zip.enc"));
            badManifest=readAll(assets.open("ota-fixtures/bad-manifest.json"));badBundle=readAll(assets.open("ota-fixtures/bad.zip.enc"));
            mismatchManifest=readAll(assets.open("ota-fixtures/mismatch-manifest.json"));mismatchBundle=readAll(assets.open("ota-fixtures/mismatch.zip.enc"));
            wrongCatalogManifest=readAll(assets.open("ota-fixtures/wrong-catalog-manifest.json"));wrongCatalogBundle=readAll(assets.open("ota-fixtures/wrong-catalog.zip.enc"));
            wrongIconManifest=readAll(assets.open("ota-fixtures/wrong-icon-pack-manifest.json"));wrongIconBundle=readAll(assets.open("ota-fixtures/wrong-icon-pack.zip.enc"));
            listener=new ServerSocket(0,6,InetAddress.getByName("127.0.0.1"));
            thread=new Thread(()->{while(!listener.isClosed())try(Socket peer=listener.accept()){serve(peer);}catch(IOException e){if(!listener.isClosed())System.out.println("OTA fixture socket: "+e.getClass().getSimpleName());}},"fusatour-ota-fixture-server");
            thread.setDaemon(true);thread.start();
        }
        OtaTransport.Response open(URI url)throws IOException{
            String path;
            if(url.equals(OtaTransport.MANIFEST_URI))path="/manifest";
            else if("github.com".equals(url.getHost()))path="/redirect";
            else if("release-assets.githubusercontent.com".equals(url.getHost()))path="/payload";
            else throw new IOException("unexpected fixture origin");
            Socket socket=new Socket();socket.connect(new InetSocketAddress("127.0.0.1",listener.getLocalPort()),10000);socket.setSoTimeout(10000);
            try{
                socket.getOutputStream().write(("GET "+path+" HTTP/1.1\r\nHost: fixture.local\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                socket.getOutputStream().flush();
                return OtaTransport.parseHttp(new BufferedInputStream(socket.getInputStream()),socket);
            }catch(IOException e){socket.close();throw e;}
        }
        private void serve(Socket peer)throws IOException{
            peer.setSoTimeout(10000);BufferedReader request=new BufferedReader(new InputStreamReader(peer.getInputStream(),StandardCharsets.US_ASCII));
            String line=request.readLine();if(line==null)return;
            String header;do{header=request.readLine();}while(header!=null&&!header.isEmpty());
            String path=line.split(" ")[1];OutputStream out=peer.getOutputStream();Mode selected=mode;
            if(path.equals("/redirect")){
                redirectRequests++;
                out.write(("HTTP/1.1 302 Found\r\nLocation: https://release-assets.githubusercontent.com/fusatour-qa/bundle.zip.enc?fixture=1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));out.flush();return;
            }
            byte[] payload;
            if(path.equals("/manifest")){manifestRequests++;payload=(selected==Mode.BAD?badManifest:selected==Mode.MISMATCH?mismatchManifest:selected==Mode.WRONG_CATALOG?wrongCatalogManifest:selected==Mode.WRONG_ICON_PACK?wrongIconManifest:goodManifest).clone();if(selected==Mode.TAMPER_MANIFEST)payload[payload.length/2]^=1;}
            else if(path.equals("/payload")){bundleRequests++;payload=(selected==Mode.BAD?badBundle:selected==Mode.MISMATCH?mismatchBundle:selected==Mode.WRONG_CATALOG?wrongCatalogBundle:selected==Mode.WRONG_ICON_PACK?wrongIconBundle:goodBundle).clone();if(selected==Mode.TAMPER_BUNDLE)payload[payload.length/2]^=1;}
            else throw new IOException("unexpected fixture path");
            out.write(("HTTP/1.1 200 OK\r\nContent-Length: "+payload.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            for(int i=0;i<payload.length;i+=8192){out.write(payload,i,Math.min(8192,payload.length-i));}out.flush();
        }
        @Override public void close()throws IOException{listener.close();}
    }

    private void status(ActivityScenario<MainActivity> s)throws Exception {
        eval(s,"window.__otaStatus=null;Capacitor.nativePromise('PhotoLayraOta','status',{}).then(r=>window.__otaStatus=r);true");
        waitFor(s,"!!window.__otaStatus&&window.__otaStatus.enabled===true");
    }
    private void assertPreferences(ActivityScenario<MainActivity> s,String expected)throws Exception {
        assertEquals(expected,eval(s,"[localStorage.getItem('fusatour-theme'),localStorage.getItem('fusatour-font-scale')]"));
        assertEquals("true",eval(s,"document.documentElement.classList.contains('dark')===(localStorage.getItem('fusatour-theme')==='dark')&&document.documentElement.style.getPropertyValue('--reading-scale')===localStorage.getItem('fusatour-font-scale')"));
    }
    @Test public void signedUpdateMediaPackMismatchAndRollbackPreserveNativeCatalogueAndPreferences()throws Exception{
        assertTrue(BuildConfig.PHOTOLAYRA_OTA_FIXTURE);
        assertEquals(2,inst.getTargetContext().getPackageManager().getPackageInfo("dev.osmanjimenez.fusatour",0).getLongVersionCode());
        try(FixtureServer server=new FixtureServer();ActivityScenario<MainActivity> s=ActivityScenario.launch(MainActivity.class)){
            waitFor(s,"location.origin==='https://localhost'&&!!document.querySelector('#hero-title')&&!!document.querySelector('.app-shell main')");
            FusaMediaWebViewTest.assertMedia(s);connectFixture(s,server);
            tap(s,".utility-nav button");
            eval(s,"location.href='/blog/monumento-lucho-herrera/';true");
            waitFor(s,"!!document.querySelector('button[aria-label=\"Aumentar tamaño de lectura\"]')");
            tap(s,"button[aria-label='Aumentar tamaño de lectura']");
            String expected=eval(s,"[localStorage.getItem('fusatour-theme'),localStorage.getItem('fusatour-font-scale')]");
            assertFalse(expected.contains("null"));assertPreferences(s,expected);
            eval(s,"location.href='/';true");waitFor(s,"!!document.querySelector('#hero-title')");
            connectFixture(s,server);openSettings(s);
            server.mode=FixtureServer.Mode.TAMPER_MANIFEST;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-check]:not([disabled])')&&document.querySelector('[data-fusa-ota-message]')?.textContent.includes('No se pudo verificar la actualización.')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.TAMPER_BUNDLE;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-check]:not([disabled])')&&document.querySelector('[data-fusa-ota-message]')?.textContent.includes('La descarga no pudo validarse.')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.MISMATCH;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-check]:not([disabled])')&&document.querySelector('[data-fusa-ota-message]')?.textContent.includes('La descarga no pudo validarse.')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.WRONG_CATALOG;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-check]:not([disabled])')&&document.querySelector('[data-fusa-ota-message]')?.textContent.includes('La descarga no pudo validarse.')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.WRONG_ICON_PACK;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-check]:not([disabled])')&&document.querySelector('[data-fusa-ota-message]')?.textContent.includes('La descarga no pudo validarse.')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===0&&!window.__otaStatus.pending"));
            server.mode=FixtureServer.Mode.GOOD;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-activate]:not([disabled])')");
            status(s);assertEquals("true",eval(s,"window.__otaStatus.revision===1&&window.__otaStatus.pending&&!document.querySelector('meta[name=fusatour-ota-fixture]')"));
            tap(s,"[data-fusa-ota-activate]");
            waitFor(s,"document.querySelector('meta[name=fusatour-ota-fixture]')?.content==='good'&&location.origin==='https://localhost'&&!!document.querySelector('#hero-title')");
            FusaMediaWebViewTest.assertMedia(s);assertPreferences(s,expected);
            openSettings(s);connectFixture(s,server);
            server.mode=FixtureServer.Mode.BAD;tap(s,"[data-fusa-ota-check]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-download]:not([disabled])')");tap(s,"[data-fusa-ota-download]");
            waitFor(s,"!!document.querySelector('[data-fusa-ota-activate]:not([disabled])')");tap(s,"[data-fusa-ota-activate]");
            waitFor(s,"document.querySelector('meta[name=fusatour-ota-fixture]')?.content==='bad'");
            waitFor(s,"document.querySelector('meta[name=fusatour-ota-fixture]')?.content==='good'&&!!document.querySelector('#hero-title')");
            FusaMediaWebViewTest.assertMedia(s);assertPreferences(s,expected);
            openSettings(s);connectFixture(s,server);status(s);
            assertEquals("true",eval(s,"window.__otaStatus.revision===2&&!window.__otaStatus.pending"));
            assertTrue(server.manifestRequests>=7&&server.redirectRequests>=6&&server.bundleRequests>=6);
            assertEquals(2,inst.getTargetContext().getPackageManager().getPackageInfo("dev.osmanjimenez.fusatour",0).getLongVersionCode());
        }
    }
}
