import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream, constants, copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const APP_ID = 'dev.osmanjimenez.fusatour';
const KEYS = ['appId', 'channel', 'preview', 'schemaVersion', 'versionCode', 'versionName'];
const SHA256 = /^[0-9a-f]{64}$/;
const VERSION = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const fail = (message) => { throw new Error(message); };
const positiveInt = (value) => Number.isSafeInteger(value) && value >= 1 && value <= 2_100_000_000;

export function validateMarker(marker, packageVersion) {
  if (!marker || typeof marker !== 'object' || Array.isArray(marker) ||
      Object.keys(marker).sort().join(',') !== KEYS.join(',')) fail('Unexpected release marker fields');
  if (marker.schemaVersion !== 1 || marker.channel !== 'debug-preview' || marker.appId !== APP_ID) {
    fail('Only the FusaTour temporary debug channel is allowed');
  }
  if (typeof marker.versionName !== 'string' || !VERSION.test(marker.versionName) ||
      marker.versionName !== packageVersion || !positiveInt(marker.versionCode) || !positiveInt(marker.preview)) {
    fail('Release version/preview must be explicit and agree with package.json');
  }
  return {
    appId: APP_ID,
    versionName: marker.versionName,
    versionCode: marker.versionCode,
    preview: marker.preview,
    tag: `android-debug-${marker.versionName}-preview.${marker.preview}`,
    asset: `fusatour-${marker.versionName}-debug.apk`,
    checksumAsset: 'SHA256.txt',
  };
}

export function verifyApkInspection(plan, badging, signature) {
  const identity = badging.match(/^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'(?: |$)/m);
  if (!identity || identity[1] !== plan.appId || identity[2] !== String(plan.versionCode) ||
      identity[3] !== plan.versionName || !/^sdkVersion:'26'$/m.test(badging) ||
      !/^targetSdkVersion:'37'$/m.test(badging) || !/^application-debuggable$/m.test(badging)) {
    fail('APK identity, version, SDK or debuggable manifest does not match the release marker');
  }
  const dn = signature.match(/^Signer #1 certificate DN: (.+)$/m)?.[1];
  const digest = signature.match(/^Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})$/m)?.[1];
  if (!/^Verifies$/m.test(signature) || !/^Verified using v2 scheme \(APK Signature Scheme v2\): true$/m.test(signature) ||
      !/^Number of signers: 1$/m.test(signature) || !dn ||
      [...dn.split(/,\s*/)].sort().join(',') !== 'C=US,CN=Android Debug,O=Android' || !digest) {
    fail('APK must verify with exactly one Android Debug signer and v2 signature');
  }
  return digest;
}

export function requireUnusedRelease(tag, tagRefs, releasePages) {
  if (typeof tagRefs !== 'string' || tagRefs.trim() !== '') fail('Tag already exists; release will not be overwritten');
  const releases = unwrapReleasePages(releasePages);
  if (releases.some((release) => release.tag_name === tag)) fail('Release or draft already exists; no overwrite');
}

function unwrapReleasePages(pages) {
  if (!Array.isArray(pages) || !pages.every((page) => Array.isArray(page) &&
      page.every((release) => release && typeof release.tag_name === 'string'))) fail('Unexpected GitHub Releases response');
  return pages.flat();
}

export function requireVerifiedRelease(plan, pages, expected, draft) {
  const matches = unwrapReleasePages(pages).filter((release) => release.tag_name === plan.tag);
  if (matches.length !== 1) fail('Exactly one release expected for the tag');
  const release = matches[0];
  if (release.draft !== draft || release.prerelease !== true || !Array.isArray(release.assets) ||
      release.assets.length !== 2) fail('Release must remain a prerelease with exactly two assets');
  for (const name of [plan.asset, plan.checksumAsset]) {
    const assets = release.assets.filter((asset) => asset.name === name);
    const item = expected[name];
    if (assets.length !== 1 || !item || assets[0].state !== 'uploaded' ||
        assets[0].size !== item.size || assets[0].digest !== `sha256:${item.sha256}`) {
      fail(`Release asset did not match verified local bytes: ${name}`);
    }
  }
  if (!draft && (typeof release.html_url !== 'string' ||
      release.html_url !== `https://github.com/OsmanJimenez/FusaTour_2.0/releases/tag/${plan.tag}`)) {
    fail('Unexpected public release URL');
  }
  return release.html_url;
}


export function runtimeSummary(status, api, reason) {
  if (status === 'passed' && ['35', '34'].includes(api) && !reason) {
    return `La prueba instrumentada de paquete y catálogo se aprobó en emulador Android API ${api}; Android aceptó el inicio de MainActivity. No equivale a validar la interfaz, el giroscopio o los gestos en un teléfono físico.`;
  }
  const unavailable = {
    'no-kvm': 'el runner no disponía de virtualización KVM',
    'sdk-unavailable': 'las herramientas o la imagen oficial del emulador no estuvieron disponibles',
    'boot-failed': 'el emulador de CI no pudo completar el arranque',
  };
  if (status === 'unavailable' && !api && Object.hasOwn(unavailable, reason)) {
    return `No se ejecutó la prueba instrumentada Android porque ${unavailable[reason]}. Solo se verificó la compilación del APK y del APK de instrumentación; no hay validación de ejecución ni de teléfono físico.`;
  }
  fail('Runtime gate must report a supported passed/unavailable result explicitly');
}

export async function digestFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function readPlan() {
  return validateMarker(json('android/debug-release.json'), json('package.json').version);
}

async function inspectFile(plan, apk, expectedSha) {
  if (!SHA256.test(expectedSha) || !statSync(apk).isFile() || statSync(apk).size === 0) fail('Invalid input APK/hash');
  const sdk = process.env.ANDROID_HOME;
  if (!sdk) fail('ANDROID_HOME must point to the official Android SDK');
  const tools = join(sdk, 'build-tools', '36.0.0');
  const badging = execFileSync(join(tools, 'aapt'), ['dump', 'badging', apk], { encoding: 'utf8' });
  const signature = execFileSync(join(tools, 'apksigner'), ['verify', '--verbose', '--print-certs', apk], { encoding: 'utf8' });
  const cert = verifyApkInspection(plan, badging, signature);
  const sha = await digestFile(apk);
  if (sha !== expectedSha) fail('APK SHA-256 differs from the exact CI build');
  return { sha256: sha, certSha256: cert, size: statSync(apk).size };
}

async function expectedAssets(plan, dir, expectedSha) {
  const result = {};
  for (const name of [plan.asset, plan.checksumAsset]) {
    const file = join(dir, name);
    result[name] = { size: statSync(file).size, sha256: await digestFile(file) };
  }
  if (!SHA256.test(expectedSha) || result[plan.asset].sha256 !== expectedSha ||
      readFileSync(join(dir, plan.checksumAsset), 'utf8') !== `${expectedSha}  ${plan.asset}\n`) {
    fail('Prepared release APK/checksum no longer agree with the verified CI hash');
  }
  return result;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const plan = readPlan();
  if (command === 'plan') {
    console.log(JSON.stringify(plan, null, 2));
  } else if (command === 'inspect') {
    console.log(JSON.stringify(await inspectFile(plan, args[0], args[1]), null, 2));
  } else if (command === 'prepare') {
    const [apk, dir, expectedSha, commit] = args;
    const runtime = process.env.CI_ANDROID_RUNTIME_STATUS
      ? runtimeSummary(process.env.CI_ANDROID_RUNTIME_STATUS, process.env.CI_ANDROID_RUNTIME_API, process.env.CI_ANDROID_RUNTIME_REASON)
      : 'Preparación local de archivos: no se ejecutó instrumentación en este paso.';
    if (!/^[0-9a-f]{40}$/.test(commit)) fail('Exact Git commit required');
    const verified = await inspectFile(plan, apk, expectedSha);
    // Prepared files are private runner scratch until the publish job verifies them.
    mkdirSync(dir);
    copyFileSync(apk, join(dir, plan.asset), constants.COPYFILE_EXCL);
    writeFileSync(join(dir, plan.checksumAsset), `${verified.sha256}  ${plan.asset}\n`, { flag: 'wx' });
    writeFileSync(join(dir, 'release-notes.md'), [
      '# FusaTour Android · APK debug temporal de prueba',
      '',
      `Versión ${plan.versionName} (código ${plan.versionCode}), preview ${plan.preview}. Commit: \`${commit}\`.`,
      'Esta compilación de evaluación está firmada con una clave Android Debug, no con una clave de producción.',
      'No es una publicación de Google Play ni una versión estable. No se garantiza compatibilidad de actualización entre APK debug; puede ser necesario desinstalar una versión previa (se perderían sus preferencias locales).',
      'Instala únicamente si aceptas probar la app y confías en este repositorio. El catálogo y panoramas están incluidos; Google Maps es opcional y requiere Internet.',
      runtime,
      '',
      `SHA-256 del APK: \`${verified.sha256}\`. También disponible en SHA256.txt.`,
      `Huella SHA-256 del certificado debug usado en esta compilación: \`${verified.certSha256}\`.`,
      '',
    ].join('\n'), { flag: 'wx' });
    await expectedAssets(plan, dir, expectedSha);
    console.log(JSON.stringify({ ...plan, ...verified }, null, 2));
  } else if (command === 'require-unused') {
    requireUnusedRelease(plan.tag, readFileSync(args[0], 'utf8'), json(args[1]));
  } else if (command === 'verify-draft' || command === 'verify-public') {
    const url = requireVerifiedRelease(plan, json(args[0]), await expectedAssets(plan, args[1], args[2]), command === 'verify-draft');
    if (command === 'verify-public') console.log(url);
  } else {
    fail('Usage: plan | inspect APK SHA256 | prepare APK DIR SHA256 COMMIT | require-unused REFS RELEASES | verify-draft RELEASES DIR SHA256 | verify-public RELEASES DIR SHA256');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
