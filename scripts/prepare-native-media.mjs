/** Create an isolated native web root + immutable APK media pack.
 * The original browser preview and project media are never modified. */
import {cp,lstat,mkdir,readFile,realpath,rename,rm,writeFile,mkdtemp,readdir} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makePack,inspectImages,validateWebPack} from './fusatour-media-pack.mjs';
import {makeIconPack} from './fusatour-icon-pack.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const dist=join(root,'dist');
const full=join(dist,'fusatour-android-full','browser');
const native=join(dist,'fusatour-android');
const pack=join(root,'.native-media-pack');
const marker='.fusatour-generated';
const tag='FusaTour native media split schema 1\n';
// Hosting crawler/domain files belong to Pages/full preview only, never the native WebView.
const hostingOnly=new Set(['CNAME','sitemap.xml','robots.txt','.nojekyll']);
async function webInventory(dir,rel=''){
 const list=[];
 for(const e of await readdir(join(dir,rel),{withFileTypes:true})){
  const path=rel?rel+'/'+e.name:e.name;
  if(e.isDirectory())list.push(...await webInventory(dir,path));
  else if(e.isFile())list.push(path);
  else throw Error('Unexpected native web entry: '+path);
 }
 return list.sort();
}
async function assertDir(path) {
 const s=await lstat(path);
 if(!s.isDirectory()||s.isSymbolicLink()||await realpath(path)!==resolve(path)) throw Error('Generated path redirected: '+path);
}
async function releaseGenerated(path) {
 try{await assertDir(path);}
 catch(e){if(e.code==='ENOENT')return;throw e;}
 if(await readFile(join(path,marker),'utf8')!==tag) throw Error('Refusing to replace non-generated path: '+path);
 await rm(path,{recursive:true});
}
await assertDir(dist);
await assertDir(full);
await assertDir(join(root,'public'));
let temp=await mkdtemp(join(dist,'.fusatour-split-'));
try {
 const packTemp=join(temp,'pack'), webTemp=join(temp,'native');
 await mkdir(join(packTemp,'assets'),{recursive:true});await mkdir(webTemp);
 const manifest=await makePack(join(root,'public'),join(packTemp,'assets/fusatour-media'));
 const icons=await makeIconPack(join(root,'node_modules/@osmanjimenez/atralume/assets/taiga-ui/icons'),join(full,'assets/taiga-ui/icons'),join(packTemp,'assets/fusatour-icons'));
 // Native code 2 binds these verified immutable packs. Changing either pack
 // requires an explicitly reviewed native version bump, never a web update.
 if(manifest.packVersion!=='a6fa632334a534a14aa9998d5e793309de128ac6afe8813cb5f48161b151be33'||icons.packVersion!=='6af2e8d36946a7800753b32ca59e8e8d401ff02b674d0a384c58d93505fce575')throw Error('Immutable native pack changed; new APK code/contract required');
 const compiled=await inspectImages(join(full,'images'));
 if(compiled.packVersion!==manifest.packVersion) throw Error('Built preview media differs from source pack');
 await cp(full,join(webTemp,'browser'),{recursive:true,filter:src=>{
   const rel=src.slice(full.length+1).replaceAll('\\','/');
   return !hostingOnly.has(rel)&&rel!=='images'&&!rel.startsWith('images/')&&rel!=='assets/taiga-ui/icons'&&!rel.startsWith('assets/taiga-ui/icons/');
 }});
 await validateWebPack(join(webTemp,'browser'),manifest,join(root,'public/images'),icons.packVersion);
 const inventory=await webInventory(join(webTemp,'browser'));
 console.log('Native web runtime inventory ('+inventory.length+' files): '+JSON.stringify(inventory));
 const unsupported=inventory.filter(name=>!(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name)&&name.split('/').every(p=>p&&p!=='.'&&p!=='..')&&/\.(?:html|js|mjs|css|json|webmanifest|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|txt|map)$/.test(name)));
 if(unsupported.length){
  console.warn('Native web files not compatible with bounded OTA ZIP: '+JSON.stringify(unsupported));
  if(process.env.PHOTOLAYRA_OTA_ENABLED==='true'||process.env.PHOTOLAYRA_OTA_FIXTURE==='true')throw Error('Unsupported OTA runtime asset; review without relaxing ZIP policy');
 }
 await writeFile(join(packTemp,marker),tag,{flag:'wx'});
 await writeFile(join(webTemp,marker),tag,{flag:'wx'});
 // Check both replacement permissions before deleting either generated root.
 for(const path of [pack,native])try{
   await assertDir(path);
   if(await readFile(join(path,marker),'utf8')!==tag)throw Error('Refusing non-generated output: '+path);
 }catch(e){if(e.code!=='ENOENT')throw e;try{await lstat(path);throw Error('Generated output missing marker: '+path);}catch(x){if(x.code!=='ENOENT')throw x;}}
 await releaseGenerated(pack);await releaseGenerated(native);
 await rename(packTemp,pack);await rename(webTemp,native);
 console.log('Native media pack '+manifest.packVersion+'; '+manifest.entries.length+' immutable entries; '+icons.entries.length+' immutable SVG icons; icon pack '+icons.packVersion+'; web media/icons removed');
}finally{await rm(temp,{recursive:true,force:true});}
