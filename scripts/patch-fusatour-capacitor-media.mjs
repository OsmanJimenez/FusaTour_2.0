import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const file=join(root,'node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/WebViewLocalServer.java');
const target=join(dirname(file),'FusaTourAssetPack.java');
const companion=await readFile(new URL('./FusaTourAssetPack.java',import.meta.url),'utf8');
if(createHash('sha256').update(companion).digest('hex')!=='1040746a6214597ec5a56fc50de3985881735a788d1753931b3f9d1298b7f2d7')throw Error('Immutable media resolver source hash drift');
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const pin='a843f2b9b9ab989a060c63b237a49d39fe04207c';
const changes=[
 ['    private final Bridge bridge;','    private final Bridge bridge;\n    private final FusaTourAssetPack fusaTourAssetPack;'],
 ['        this.bridge = bridge;','        this.bridge = bridge;\n        this.fusaTourAssetPack = new FusaTourAssetPack(context.getApplicationContext().getAssets());'],
 ['        Uri loadingUrl = request.getUrl();\n\n        if (Bridge.isInternalProxyPath','        Uri loadingUrl = request.getUrl();\n        WebResourceResponse immutableMedia = fusaTourAssetPack.intercept(request);\n        if (immutableMedia != null) return immutableMedia;\n\n        if (Bridge.isInternalProxyPath']
];
const pkg=JSON.parse(await readFile(join(root,'node_modules/@capacitor/android/package.json'),'utf8'));
if(pkg.version!=='9.2.1') throw new Error('Capacitor version drift');
let source=await readFile(file,'utf8');
function once(s,from,to) {
 if(s.split(from).length!==2) throw new Error('Patch source drift: '+from);
 return s.replace(from,to);
}
if(source.includes('private final FusaTourAssetPack')) {
 let original=source;
 for(const [from,to] of [...changes].reverse()) original=once(original,to,from);
 if(gitBlob(Buffer.from(original))!==pin) throw new Error('Previously patched source altered');
 if(await readFile(target,'utf8')!==companion) throw new Error('Previously patched companion altered');
 console.log('FusaTour media patch already exact');
} else {
 if(gitBlob(Buffer.from(source))!==pin) throw new Error('Pinned Capacitor source hash mismatch');
 for(const [from,to] of changes) source=once(source,from,to);
 // Refuse to overwrite any unexpected companion; npm ci gives a fresh dependency tree.
 await writeFile(target,companion,{flag:'wx'});
 await writeFile(file,source);
 console.log('FusaTour media patch applied to exact Capacitor 9.2.1');
}
