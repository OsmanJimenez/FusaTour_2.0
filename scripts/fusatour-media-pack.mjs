import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const MIME = Object.freeze({jpg:'image/jpeg', png:'image/png', webp:'image/webp'});
export const PACK_COUNT = 172;
export const PACK_SCHEMA = 1;
const namePattern = /^[\p{L}\p{N}._ ()-]+$/u;
export function validPath(path) {
  return typeof path === 'string' && path.length <= 512 && path.startsWith('/images/') &&
    path.slice(8).split('/').every(s => s.length > 0 && s !== '.' && s !== '..' &&
      s === s.normalize('NFC') && namePattern.test(s));
}
function mime(path) {return MIME[path.split('.').pop().toLowerCase()] || null;}
function magic(bytes, type) {
  return type === 'image/jpeg' ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
    type === 'image/png' ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) :
    type === 'image/webp' ? bytes.subarray(0,4).toString() === 'RIFF' && bytes.subarray(8,12).toString() === 'WEBP' : false;
}
async function scan(root, prefix = '') {
  const info=await lstat(join(root,prefix));
  if(!info.isDirectory()||info.isSymbolicLink()) throw new Error('Not a real directory');
  const result = [];
  for (const entry of await readdir(join(root,prefix), {withFileTypes:true})) {
    const path = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isSymbolicLink()) throw new Error('Symlink forbidden: '+path);
    if (entry.isDirectory()) result.push(...await scan(root,path));
    else if (entry.isFile()) result.push(path);
    else throw new Error('Special file forbidden: '+path);
  }
  return result.sort();
}
export function buildManifest(entries) {
  const sorted = [...entries].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  const seen = new Set();
  for (const e of sorted) {
    if (Object.keys(e).sort().join(',')!=='bytes,mime,path,sha256'||!validPath(e.path)||!mime(e.path)||e.mime!==mime(e.path)||!Number.isSafeInteger(e.bytes)||e.bytes<3||
        e.bytes>16*1024*1024||!/^[0-9a-f]{64}$/.test(e.sha256)||seen.has(e.path)) throw new Error('Invalid pack entry: '+e.path);
    seen.add(e.path);
  }
  return {schema:PACK_SCHEMA, packVersion:sha(JSON.stringify(sorted)), entries:sorted};
}
export function assertManifest(m) {
  const actual=buildManifest(m.entries);
  if (m.schema!==actual.schema||m.packVersion!==actual.packVersion||JSON.stringify(m.entries)!==JSON.stringify(actual.entries)) throw new Error('Invalid immutable pack manifest');
  return actual;
}
export async function catalogueRefs(dataDir) {
  const read = async file => JSON.parse(await readFile(join(dataDir,file),'utf8'));
  const [cats,tags,dest,tours,status] = await Promise.all(['categories.json','tags.json','destinations.json','immersive-tours.json','asset-status.json'].map(read));
  const refs=['/images/Fondo.webp'];
  const add = name => {
    if(name===null) return;
    if(typeof name!=='string'||!validPath('/images/'+name)) throw new Error('Unsafe catalogue media ref: '+String(name));
    refs.push('/images/'+name);
  };
  const missing = new Set(status.unavailableSupplementaryPhotos.filter(x=>x.availableLocally===false).map(x=>x.destinationId+'\0'+x.source));
  for (const x of [...cats,...tags]) add(x.image);
  for (const x of dest){ add(x.coverImage); for(const y of x.gallery) add(y.fileName);
    for(const p of x.supplementaryPhotos) {
      // Historical source-only metadata, never a local asset or remote fallback.
      if(!missing.has(x.id+'\0'+p)) throw new Error('Unclassified supplementary photo');
    }
  }
  for(const x of tours) add(x.fileName);
  return refs;
}
export function assertRefs(refs, manifest) {
  const paths = new Set(assertManifest(manifest).entries.map(x=>x.path));
  for(const path of refs) if(!paths.has(path)) throw new Error('Missing native media pack path: '+path);
}
export async function inspectImages(root) {
  const list = await scan(root);
  const entries=[];
  for(const file of list) {
    if(file==='debug.log') continue; // historical log, not image content
    const path='/images/'+file, type=mime(path);
    if(!validPath(path)||!type) throw new Error('Unexpected media file: '+file);
    const stat=await lstat(join(root,file));
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size<3||stat.size>16*1024*1024) throw new Error('Invalid media file size/type: '+file);
    const bytes=await readFile(join(root,file));
    if(!magic(bytes,type)) throw new Error('Media signature mismatch: '+file);
    entries.push({path,bytes:bytes.length,sha256:sha(bytes),mime:type});
  }
  return buildManifest(entries);
}
function isInside(base, path) {
  const rel=relative(base,path);
  return rel===''||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));
}
export async function makePack(publicDir, nativeAssetsDir) {
  const source=await realpath(publicDir);
  const target=resolve(nativeAssetsDir);
  if(isInside(source,target)||isInside(target,source)) throw new Error('Pack output must be separate from web media source');
  const parent=await realpath(dirname(target));
  if(join(parent, target.split(sep).pop())!==target) throw new Error('Output parent must not redirect via symlink');
  // Fresh path only: don't mutate existing APK assets, build outputs or user files.
  const manifest=await inspectImages(join(source,'images'));
  if(manifest.entries.length!==PACK_COUNT) throw new Error('Expected 172 immutable media files');
  assertRefs(await catalogueRefs(join(source,'data/fusatour')),manifest);
  await mkdir(target);
  for (const e of manifest.entries) {
    const dest=join(target,e.path.slice(1));
    await mkdir(dirname(dest),{recursive:true});
    await cp(join(source,e.path.slice(1)),dest,{errorOnExist:true,force:false});
    const bytes=await readFile(dest);
    if(bytes.length!==e.bytes||sha(bytes)!==e.sha256) throw new Error('Copy integrity failure');
  }
  await writeFile(join(target,'manifest.json'),JSON.stringify(manifest)+'\n',{flag:'wx'});
  return manifest;
}
export async function validateWebPack(webDir, manifest, mediaSourceDir, iconPackVersion) {
  const root=await realpath(webDir);
  const actual=await inspectImages(mediaSourceDir);
  if(assertManifest(manifest).packVersion!==actual.packVersion) throw new Error('Native media changed; requires new APK');
  assertRefs(await catalogueRefs(join(root,'data/fusatour')),manifest);
  const files=await scan(root);
  if(files.some(p=>p.toLowerCase()==='images'||p.toLowerCase().startsWith('images/'))) throw new Error('OTA web bundle must not contain media pack');
  if(files.some(p=>p.toLowerCase()==='assets/taiga-ui/icons'||p.toLowerCase().startsWith('assets/taiga-ui/icons/'))) throw new Error('OTA web bundle must not contain native icon pack');
  if(!/^[0-9a-f]{64}$/.test(iconPackVersion??'')) throw new Error('Missing immutable icon pack version');
  const packMetadata={schema:PACK_SCHEMA,packVersion:manifest.packVersion,iconPackVersion};
  await writeFile(join(root,'fusa-native-pack.json'),JSON.stringify(packMetadata)+'\n',{flag:'wx'});
  return packMetadata;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [mode,...args]=process.argv.slice(2);
  if(mode==='pack'&&args.length===2) console.log((await makePack(...args)).packVersion);
  else if(mode==='validate-web'&&args.length===4) {
    const [web,manifest,source,icons]=args;
    console.log(await validateWebPack(web, JSON.parse(await readFile(manifest,'utf8')),source,JSON.parse(await readFile(icons,'utf8')).packVersion));
  } else throw new Error('Usage: pack PUBLIC_DIR NEW_NATIVE_ASSETS/fusatour-media | validate-web WEB_DIR MANIFEST_JSON SOURCE_IMAGES ICON_MANIFEST_JSON');
}
