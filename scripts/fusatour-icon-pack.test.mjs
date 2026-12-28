import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertSvg,validIconPath,buildIconManifest} from './fusatour-icon-pack.mjs';
const prefix='/assets/taiga-ui/icons/';
test('icon path strictly preserves exact name, blocks traversal and shadowing',()=>{
 assert.equal(validIconPath(prefix+'sun.svg'),true);
 for(const p of [prefix+'../a.svg',prefix+'nested//a.svg',prefix+'foo%2fbar.svg',prefix+'x\\a.svg','/images/x.svg',prefix+'a.svg?query',prefix+'a.SVG'])assert.equal(validIconPath(p),false,p);
});
test('SVG passive content only, internal fragment permitted',()=>{
 const svg=body=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'+body+'</svg>');
 assert.doesNotThrow(()=>assertSvg(svg('<path d="M0 0L1 1"/><use href="#safe"/>'),'ok.svg'));
 for(const body of ['<script>alert(1)</script>','<path onload="x"/>','<foreignObject/>','<image href="https://example.org/a"/>','<use href="//example.org/a"/>','<path fill="url(https://example.org/a)"/>','<style>@import "https://example.org";</style>','<path xml:base="https://example.org"/>'])
  assert.throws(()=>assertSvg(svg(body),'unsafe.svg'),body);
});
test('icon manifest canonical deterministic, duplicates and MIME forbidden',()=>{
 const a={path:prefix+'a.svg',bytes:10,sha256:'a'.repeat(64),mime:'image/svg+xml'},b={...a,path:prefix+'b.svg'};
 assert.deepEqual(buildIconManifest([a,b]),buildIconManifest([b,a]));
 assert.throws(()=>buildIconManifest([a,a]));assert.throws(()=>buildIconManifest([{...a,mime:'text/html'}]));
});
