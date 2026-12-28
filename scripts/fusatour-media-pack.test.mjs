import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildManifest,assertManifest,validPath,assertRefs,inspectImages,validateWebPack} from './fusatour-media-pack.mjs';
const fixture={path:'/images/Educación (0).PNG',bytes:8,sha256:'a'.repeat(64),mime:'image/png'};
test('native path policy includes actual spaces, accents, parentheses, nested folders',()=>{
 for(const name of [fixture.path,'/images/Categorias/Ecoturismo.jpg','/images/Fondo.webp']) assert.equal(validPath(name),true,name);
 for(const name of ['/Images/Fondo.webp','/images/../secret.png','/images//x.png','/images/%2e%2e/x.png','/images/%252f.png','/images/a\\b.png','/images/a%20b.png','/images/a\0b.png','/images/.','/images/','/images/a?b.png']) assert.equal(validPath(name),false,name);
});
test('manifest canonical hash, duplicate/type/size/path and changed pack rejected',()=>{
 const other={...fixture,path:'/images/a.png'};
 const manifest=buildManifest([fixture,other]);
 assert.deepEqual(manifest,buildManifest([other,fixture]));
 assertManifest(manifest);assertRefs([fixture.path],manifest);
 assert.throws(()=>assertRefs(['/images/new.png'],manifest));
 assert.throws(()=>buildManifest([fixture,fixture]));
 assert.throws(()=>buildManifest([{...fixture,mime:'text/html'}]));
 assert.throws(()=>buildManifest([{...fixture,bytes:17*1024*1024}]));
 assert.throws(()=>assertManifest({...manifest,packVersion:'c'.repeat(64)}));
 assert.throws(()=>assertManifest({...manifest,entries:[other, {...fixture,bytes:9}]}));
});
test('scan rejects unknown formats and mislabeled media, omits historical debug log',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fusa-pack-'));
 try{
   await writeFile(join(dir,'a.PNG'),Buffer.from([137,80,78,71,13,10,26,10]));
   await writeFile(join(dir,'debug.log'),'not media');
   assert.equal((await inspectImages(dir)).entries.length,1);
   await writeFile(join(dir,'bad.jpg'),'not image');
   await assert.rejects(inspectImages(dir),/signature/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('OTA web validation rejects any duplicate media and changed native pack',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fusa-web-'));
 try{
   const media=join(dir,'source'), web=join(dir,'web'), data=join(web,'data/fusatour');
   await mkdir(media);await mkdir(data,{recursive:true});
   await writeFile(join(media,'Fondo.webp'),Buffer.from('RIFF0000WEBP'));
   for(const [file,content] of Object.entries({'categories.json':[],'tags.json':[],'destinations.json':[],'immersive-tours.json':[],'asset-status.json':{unavailableSupplementaryPhotos:[]}}))
     await writeFile(join(data,file),JSON.stringify(content));
   const manifest=await inspectImages(media);
   await mkdir(join(web,'images'));await writeFile(join(web,'images','bad.jpg'),'fake');
   await assert.rejects(validateWebPack(web,manifest,media,'a'.repeat(64)),/must not contain media/);
   await rm(join(web,'images'),{recursive:true});
   await validateWebPack(web,manifest,media,'a'.repeat(64));
   await writeFile(join(media,'Fondo.webp'),Buffer.from('RIFF1111WEBP'));
   await assert.rejects(validateWebPack(web,manifest,media,'a'.repeat(64)),/requires new APK/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
