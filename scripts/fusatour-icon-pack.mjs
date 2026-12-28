/** Immutable Taiga SVG assets from the exact installed Atralume dependency. */
import {createHash} from 'node:crypto';
import {cp,lstat,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {JSDOM} from 'jsdom';

export const ICON_COUNT=4337;
const prefix='/assets/taiga-ui/icons/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const parser=new (new JSDOM('')).window.DOMParser();
export function validIconPath(path){
 return typeof path==='string'&&path.length<=512&&path.startsWith(prefix)&&path.endsWith('.svg')&&
 path.slice(prefix.length).split('/').every(s=>s!=='.'&&s!=='..'&&/^[A-Za-z0-9_.-]+$/.test(s));
}
export function assertSvg(bytes,name){
 if(bytes.length<5||bytes.length>256*1024)throw Error('Invalid SVG size: '+name);
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 // No custom entities, external DTDs, XML stylesheets, or processing instructions.
 if(/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(xml))throw Error('Unsafe SVG XML: '+name);
 let doc=parser.parseFromString(xml,'image/svg+xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='svg')throw Error('Malformed SVG: '+name);
 // The pinned package has exactly one namespace-free inline SVG (ali-pay).
 // Parse strict XML first, then add the default namespace to an unqualified
 // root for the validation view only. Keep original bytes for the signed pack.
 const r=doc.documentElement;
 if(r.namespaceURI===null&&r.prefix===null&&!r.hasAttribute('xmlns')){
  const validationXml=xml.replace(/^(\s*(?:<\?xml[^?]*\?>\s*)?)<svg(?=[\s/>])/,'$1<svg xmlns="http://www.w3.org/2000/svg"');
  if(validationXml===xml)throw Error('Missing SVG root namespace: '+name);
  doc=parser.parseFromString(validationXml,'image/svg+xml');
 }
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='svg'||doc.documentElement.namespaceURI!=='http://www.w3.org/2000/svg')throw Error('Malformed SVG namespace: '+name);
 for(const el of doc.querySelectorAll('*')){
  if(el.namespaceURI!=='http://www.w3.org/2000/svg'||/^(script|foreignobject|iframe|object|embed|image|a|style|animate|animatetransform|animatemotion|set|discard)$/i.test(el.localName))throw Error('Active SVG element: '+name+' '+el.localName);
  for(const attr of el.attributes){
   const key=attr.localName.toLowerCase(),value=attr.value.trim();
   if(attr.namespaceURI==='http://www.w3.org/2000/xmlns/')continue;
   if(key.startsWith('on')||key==='base'||/javascript:|data:|https?:|@import|\\|\/\*/i.test(value))throw Error('Unsafe SVG attr: '+name+' '+key);
   if(key==='href'&&!/^#[A-Za-z0-9_.:-]+$/.test(value))throw Error('External SVG reference: '+name);
   if(/url\s*\(/i.test(value)&&!/^url\(\s*['"]?#[A-Za-z0-9_.:-]+['"]?\s*\)(?:\s+#[0-9a-f]{3,8})?$/i.test(value))throw Error('Nonlocal SVG URL: '+name);
  }
 }
}
async function scan(root,p=''){
 const stat=await lstat(join(root,p));if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe icon directory');
 const ret=[];
 for(const e of await readdir(join(root,p),{withFileTypes:true})){
  const path=p?p+'/'+e.name:e.name;
  if(e.isSymbolicLink())throw Error('Icon symlink');
  if(e.isDirectory())ret.push(...await scan(root,path));
  else if(e.isFile())ret.push(path);
  else throw Error('Special icon file');
 }
 return ret.sort();
}
export function buildIconManifest(entries){
 const sorted=[...entries].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);const seen=new Set();
 for(const e of sorted){
  if(Object.keys(e).sort().join(',')!=='bytes,mime,path,sha256'||!validIconPath(e.path)||e.mime!=='image/svg+xml'||!Number.isSafeInteger(e.bytes)||e.bytes<5||e.bytes>256*1024||!/^[a-f0-9]{64}$/.test(e.sha256)||seen.has(e.path))throw Error('Invalid icon entry '+e.path);
  seen.add(e.path);
 }
 return {schema:1,packVersion:sha(JSON.stringify(sorted)),entries:sorted};
}
export async function inspectIcons(root){
 const entries=[], failures=[];
 for(const file of await scan(root)){
  const path=prefix+file;if(!validIconPath(path))throw Error('Unsafe icon path: '+file);
  const stat=await lstat(join(root,file));if(!stat.isFile()||stat.isSymbolicLink()||stat.size>256*1024)throw Error('Unsafe icon file');
  const bytes=await readFile(join(root,file));
  try{assertSvg(bytes,file);}catch(error){failures.push(String(error.message));continue;}
  entries.push({path,bytes:bytes.length,sha256:sha(bytes),mime:'image/svg+xml'});
 }
 if(failures.length)throw Error('SVG policy failed for '+failures.length+' icons: '+failures.slice(0,30).join('; '));
 return buildIconManifest(entries);
}
export async function makeIconPack(source,compiled,target){
 const manifest=await inspectIcons(compiled);
 if(manifest.entries.length!==ICON_COUNT)throw Error('Icon pack count drift; requires new native compatibility review');
 // Exact copied assets must match the installed package, not an injected built directory.
 const originals=(await scan(source)).filter(path=>path.endsWith('.svg'));
 if(originals.length!==ICON_COUNT)throw Error('Installed icon count drift');
 await mkdir(target);
 for(const e of manifest.entries){
  const rel=e.path.slice(prefix.length);const from=join(source,rel),dest=join(target,e.path.slice(1));
  const stat=await lstat(from);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Unsafe installed icon file');
  const bytes=await readFile(from);if(bytes.length!==e.bytes||sha(bytes)!==e.sha256)throw Error('Built icon differs from pinned installed package: '+rel);
  await mkdir(dirname(dest),{recursive:true});await cp(from,dest,{errorOnExist:true,force:false});
  const saved=await readFile(dest);if(saved.length!==e.bytes||sha(saved)!==e.sha256)throw Error('Icon copy mismatch');
 }
 await writeFile(join(target,'manifest.json'),JSON.stringify(manifest)+'\n',{flag:'wx'});
 return manifest;
}
