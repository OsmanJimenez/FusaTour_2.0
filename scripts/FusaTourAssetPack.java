package com.getcapacitor;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

/** Native-only immutable media. Never consult a downloaded bundle or external filesystem. */
public final class FusaTourAssetPack {
    private static final String ROOT = "fusatour-media/";
    private final AssetManager assets;
    private volatile Map<String, Entry> index;
    private final java.util.Set<String> verified = ConcurrentHashMap.newKeySet();
    public FusaTourAssetPack(AssetManager assets) { this.assets = assets; }

    static boolean reserved(String path) {
        if (path == null) return false;
        String p = path.toLowerCase(java.util.Locale.ROOT);
        return p.equals("/images") || p.startsWith("/images/") || p.startsWith("/images%") || p.startsWith("/images\\");
    }
    static boolean safePath(String path) {
        if (path == null || path.length() > 512 || !path.startsWith("/images/")) return false;
        for (String segment : path.substring(8).split("/", -1)) {
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..") ||
                !java.text.Normalizer.isNormalized(segment, java.text.Normalizer.Form.NFC) ||
                !segment.matches("[\\p{L}\\p{N}._ ()-]+")) return false;
        }
        return true;
    }
    public static String requestPath(Uri uri) {
        if(uri.getEncodedQuery()!=null||uri.getEncodedFragment()!=null)return null;
        String raw = uri.getEncodedPath(), decoded = uri.getPath();
        if (raw == null || !safePath(decoded) ||
            raw.matches("(?is).*(?:%(?:2f|5c|25|00)|%(?![0-9a-f]{2})).*")) return null;
        // No escaped traversal segments; no second decode or filesystem normalization.
        return decoded;
    }
    private static String mime(String path) {
        String p = path.toLowerCase(java.util.Locale.ROOT);
        if (p.endsWith(".jpg")) return "image/jpeg";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webp")) return "image/webp";
        return null;
    }
    private static final class Entry {
        final String name, mime, hash;
        final long size;
        Entry(String name, String mime, String hash, long size) {
            this.name=name; this.mime=mime; this.hash=hash; this.size=size;
        }
    }
    private synchronized Map<String,Entry> manifest() throws Exception {
        if (index != null) return index;
        byte[] bytes;
        try(InputStream stream=assets.open(ROOT+"manifest.json")) {
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buffer=new byte[4096]; int n;
            while((n=stream.read(buffer))!=-1) {
                if(out.size()+n>256*1024) throw new IOException("manifest too large");
                out.write(buffer,0,n);
            }
            bytes=out.toByteArray();
        }
        String canonical=new String(bytes,StandardCharsets.UTF_8);
        java.util.regex.Matcher header=java.util.regex.Pattern.compile("\\A\\{\\\"schema\\\":1,\\\"packVersion\\\":\\\"([a-f0-9]{64})\\\",\\\"entries\\\":").matcher(canonical);
        if(!header.find()||!canonical.endsWith("]}\n"))throw new IOException("invalid pack manifest shape");
        String entryJson=canonical.substring(header.end(),canonical.length()-2);
        byte[] actual=MessageDigest.getInstance("SHA-256").digest(entryJson.getBytes(StandardCharsets.UTF_8));
        StringBuilder declared=new StringBuilder(64);
        for(byte b:actual)declared.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(!declared.toString().equals(header.group(1)))throw new IOException("immutable pack index digest");
        JSONObject manifest=new JSONObject(canonical);
        JSONArray entries=manifest.getJSONArray("entries");
        if(manifest.getInt("schema")!=1||!manifest.getString("packVersion").matches("[0-9a-f]{64}")||
            entries.length()!=172) throw new IOException("pack schema/count");
        Map<String,Entry> result=new HashMap<>();
        for(int i=0;i<entries.length();i++) {
            JSONObject item=entries.getJSONObject(i);
            String path=item.getString("path"), type=item.getString("mime"), hash=item.getString("sha256");
            long size=item.getLong("bytes");
            if(!safePath(path)||!type.equals(mime(path))||!hash.matches("[0-9a-f]{64}")||
                size<3||size>16*1024*1024||result.containsKey(path)) throw new IOException("invalid entry");
            result.put(path,new Entry(ROOT+path.substring(1),type,hash,size));
        }
        index=Collections.unmodifiableMap(result); return index;
    }
    private void verify(Entry e) throws Exception {
        if(verified.contains(e.name)) return;
        MessageDigest digest=MessageDigest.getInstance("SHA-256"); long total=0;
        try(InputStream in=assets.open(e.name,AssetManager.ACCESS_STREAMING)) {
            byte[] buffer=new byte[8192]; int n;
            while((n=in.read(buffer))!=-1) {
                total+=n; if(total>e.size) throw new IOException("media length");
                digest.update(buffer,0,n);
            }
        }
        StringBuilder hex=new StringBuilder(64);
        for(byte b:digest.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(total!=e.size||!hex.toString().equals(e.hash)) throw new IOException("media hash");
        verified.add(e.name);
    }
    private static WebResourceResponse deny(int code,String reason) {
        return new WebResourceResponse("text/plain","UTF-8",code,reason,
            Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));
    }
    public WebResourceResponse intercept(WebResourceRequest request) {
        Uri uri=request.getUrl();
        if(!reserved(uri.getEncodedPath())&&!reserved(uri.getPath())) return null;
        // The route belongs solely to the native HTTPS virtual server, not external hosts.
        if(!"localhost".equalsIgnoreCase(uri.getHost())) return null;
        if(!"https".equals(uri.getScheme())||
            !("localhost".equals(uri.getEncodedAuthority())||"localhost:443".equals(uri.getEncodedAuthority()))) return deny(404,"Not Found");
        if(!"GET".equals(request.getMethod())) return deny(405,"Method Not Allowed");
        String path=requestPath(uri);
        if(path==null) return deny(404,"Not Found");
        try {
            Entry e=manifest().get(path);
            if(e==null) return deny(404,"Not Found");
            verify(e); // APK bytes cannot be replaced by a mutable downloaded web bundle.
            Map<String,String> headers=new HashMap<>();
            headers.put("Content-Length",Long.toString(e.size));
            headers.put("X-Content-Type-Options","nosniff");
            headers.put("Cache-Control","no-cache");
            // Full 200 response even with Range; ordinary panorama/image fetch works without partial streams.
            return new WebResourceResponse(e.mime,null,200,"OK",headers,assets.open(e.name,AssetManager.ACCESS_STREAMING));
        } catch(Exception refused) {
            // Never fall through to downloaded assets, external network, or arbitrary local files.
            return deny(404,"Not Found");
        }
    }
}
