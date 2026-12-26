import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateMarker, verifyApkInspection, requireUnusedRelease, requireVerifiedRelease, runtimeSummary,
} from './android-debug-release.mjs';

const marker = {
  schemaVersion: 1, channel: 'debug-preview', appId: 'dev.osmanjimenez.fusatour',
  versionName: '0.1.0', versionCode: 1, preview: 1,
};
const plan = validateMarker(marker, marker.versionName);
const hex = '1'.repeat(64);
const checksum = '2'.repeat(64);
const badging = "package: name='dev.osmanjimenez.fusatour' versionCode='1' versionName='0.1.0' platformBuildVersionName='17'\nsdkVersion:'26'\ntargetSdkVersion:'37'\napplication-debuggable\n";
const signature = `Verifies\nVerified using v2 scheme (APK Signature Scheme v2): true\nNumber of signers: 1\nSigner #1 certificate DN: C=US, O=Android, CN=Android Debug\nSigner #1 certificate SHA-256 digest: ${hex}\n`;
const expected = {
  [plan.asset]: { size: 12345, sha256: hex },
  [plan.checksumAsset]: { size: 93, sha256: checksum },
};
const release = {
  tag_name: plan.tag, draft: true, prerelease: true,
  html_url: `https://github.com/OsmanJimenez/FusaTour_2.0/releases/tag/${plan.tag}`,
  assets: [
    { name: plan.asset, state: 'uploaded', size: 12345, digest: `sha256:${hex}` },
    { name: plan.checksumAsset, state: 'uploaded', size: 93, digest: `sha256:${checksum}` },
  ],
};

test('derive one versioned preview tag and stable safe asset names', () => {
  assert.deepEqual(plan, {
    appId: marker.appId, versionName: '0.1.0', versionCode: 1, preview: 1,
    tag: 'android-debug-0.1.0-preview.1', asset: 'fusatour-0.1.0-debug.apk', checksumAsset: 'SHA256.txt',
  });
  assert.equal(validateMarker({ ...marker, preview: 2 }, '0.1.0').tag, 'android-debug-0.1.0-preview.2');
});
test('reject arbitrary target, release channel, invalid or unsafe versions, mismatches and extra keys', () => {
  for (const invalid of [
    { ...marker, appId: 'dev.other' },
    { ...marker, channel: 'production' },
    { ...marker, preview: 0 }, { ...marker, preview: 1.5 }, { ...marker, versionCode: 0 },
    { ...marker, schemaVersion: 2 }, { ...marker, versionName: '0.1.0\nBAD=1' },
    { ...marker, versionName: '01.1.0' }, { ...marker, target: 'master' },
  ]) assert.throws(() => validateMarker(invalid, invalid.versionName));
  assert.throws(() => validateMarker(marker, '0.2.0'));
});
test('accept verified single Android Debug signer, matching SDKs/version and debug manifest', () => {
  assert.equal(verifyApkInspection(plan, badging, signature), hex);
});
test('reject wrong package, version, target/min SDK, or non-debuggable manifest', () => {
  for (const invalid of [
    badging.replace('dev.osmanjimenez.fusatour', 'dev.fraud'),
    badging.replace("versionName='0.1.0'", "versionName='0.1.1'"),
    badging.replace("versionCode='1'", "versionCode='2'"),
    badging.replace("targetSdkVersion:'37'", "targetSdkVersion:'35'"),
    badging.replace("sdkVersion:'26'", "sdkVersion:'21'"),
    badging.replace('application-debuggable', ''),
  ]) assert.throws(() => verifyApkInspection(plan, invalid, signature));
});
test('reject invalid signatures, non-debug cert and extra signer', () => {
  for (const invalid of [
    signature.replace('Verifies', 'DOES NOT VERIFY'),
    signature.replace('(APK Signature Scheme v2): true', '(APK Signature Scheme v2): false'),
    signature.replace('CN=Android Debug', 'CN=Production'),
    signature.replace('Number of signers: 1', 'Number of signers: 2'),
    signature.replace(hex, 'not-a-digest'),
  ]) assert.throws(() => verifyApkInspection(plan, badging, invalid));
});
test('reject any existing tag/draft and malformed API response before publishing', () => {
  assert.doesNotThrow(() => requireUnusedRelease(plan.tag, '', [[{ tag_name: 'unrelated' }], []]));
  assert.throws(() => requireUnusedRelease(plan.tag, 'abc refs/tags/' + plan.tag, [[]]));
  assert.throws(() => requireUnusedRelease(plan.tag, '', [[], [release]]));
  assert.throws(() => requireUnusedRelease(plan.tag, '', { error: 'unexpected response' }));
});
test('verify draft and public metadata with exactly both correct uploaded digests', () => {
  assert.equal(requireVerifiedRelease(plan, [[release]], expected, true), release.html_url);
  assert.equal(requireVerifiedRelease(plan, [[{ ...release, draft: false }]], expected, false), release.html_url);
});
test('reject release not prerelease, wrong draft state, extra/missing/altered assets, mismatched tag or URL', () => {
  const mutate = [
    { ...release, prerelease: false },
    { ...release, draft: false },
    { ...release, assets: release.assets.slice(0, 1) },
    { ...release, assets: [...release.assets, { name: 'surprise.apk' }] },
    { ...release, assets: [{ ...release.assets[0], digest: 'sha256:' + checksum }, release.assets[1]] },
    { ...release, assets: [{ ...release.assets[0], size: 0 }, release.assets[1]] },
    { ...release, assets: [{ ...release.assets[0], state: 'starter' }, release.assets[1]] },
    { ...release, tag_name: 'unrelated' },
  ];
  for (const invalid of mutate) assert.throws(() => requireVerifiedRelease(plan, [[invalid]], expected, true));
  assert.throws(() => requireVerifiedRelease(plan, [[{ ...release, draft: false, html_url: 'https://elsewhere.invalid' }]], expected, false));
  assert.throws(() => requireVerifiedRelease(plan, [[release, release]], expected, true));
});

test('runtime release notes distinguish actual emulator test from unavailable/no physical test', () => {
  assert.match(runtimeSummary('passed', '35', ''), /emulador Android API 35/);
  assert.match(runtimeSummary('passed', '34', undefined), /emulador Android API 34/);
  assert.match(runtimeSummary('unavailable', '', 'no-kvm'), /No se ejecutó/);
  for (const [status, api, reason] of [
    ['', '', ''], ['passed', '99', ''], ['passed', '35', 'boot-failed'],
    ['unavailable', '35', 'no-kvm'], ['unavailable', '', 'unknown'],
  ]) assert.throws(() => runtimeSummary(status, api, reason));
});
