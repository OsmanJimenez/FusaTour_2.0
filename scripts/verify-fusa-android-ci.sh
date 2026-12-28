#!/usr/bin/env bash
set -euo pipefail
apk=android/app/build/outputs/apk/debug/app-debug.apk
testapk=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
tools="${ANDROID_HOME:?}/build-tools/36.0.0"
test -s "$apk"; test -s "$testapk"
"$tools/apksigner" verify --verbose "$apk"
"$tools/aapt" dump badging "$apk" | tee "$RUNNER_TEMP/fusa-badging.txt"
grep -F "package: name='dev.osmanjimenez.fusatour' versionCode='2' versionName='0.1.0'" "$RUNNER_TEMP/fusa-badging.txt"
grep -F "targetSdkVersion:'37'" "$RUNNER_TEMP/fusa-badging.txt"
"$tools/aapt" dump permissions "$apk" | tee "$RUNNER_TEMP/fusa-permissions.txt"
grep -F 'android.permission.INTERNET' "$RUNNER_TEMP/fusa-permissions.txt"
if grep -E 'android.permission.(READ_MEDIA_|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION|POST_NOTIFICATIONS|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE)|com.google.android.gms.permission.AD_ID' "$RUNNER_TEMP/fusa-permissions.txt";then
  echo 'Unexpected broad permission' >&2; exit 1
fi
if [[ "${PHOTOLAYRA_OTA_FIXTURE:-false}" == true ]];then grep -F 'android.permission.ACCESS_NETWORK_STATE' "$RUNNER_TEMP/fusa-permissions.txt";fi
python3 - "$apk" "$testapk" <<'PY'
import hashlib,json,os,sys,zipfile
with zipfile.ZipFile(sys.argv[1],metadata_encoding='utf-8') as z:
    manifest=json.loads(z.read('assets/fusatour-media/manifest.json'))
    icons=json.loads(z.read('assets/fusatour-icons/manifest.json'))
    pack=json.loads(z.read('assets/public/fusa-native-pack.json'))
    assert pack == {'schema': 1,'packVersion': manifest['packVersion'],'iconPackVersion': icons['packVersion']}
    assert len(manifest['entries'])==172 and manifest['packVersion']=='a6fa632334a534a14aa9998d5e793309de128ac6afe8813cb5f48161b151be33'
    total=0
    for e in manifest['entries']:
        b=z.read('assets/fusatour-media'+e['path'])
        total+=len(b)
        assert len(b)==e['bytes'] and hashlib.sha256(b).hexdigest()==e['sha256']
    assert total==84941620
    assert set(n for n in z.namelist() if n.startswith('assets/fusatour-media/images/') and not n.endswith('/')) == set('assets/fusatour-media'+e['path'] for e in manifest['entries'])
    assert len(icons['entries'])==4337 and icons['packVersion']=='6af2e8d36946a7800753b32ca59e8e8d401ff02b674d0a384c58d93505fce575'
    icon_bytes=0
    for e in icons['entries']:
        assert e['mime']=='image/svg+xml'
        b=z.read('assets/fusatour-icons'+e['path'])
        icon_bytes+=len(b)
        assert len(b)==e['bytes'] and hashlib.sha256(b).hexdigest()==e['sha256']
    assert icon_bytes==2661546
    assert set(n for n in z.namelist() if n.startswith('assets/fusatour-icons/assets/taiga-ui/icons/') and not n.endswith('/')) == set('assets/fusatour-icons'+e['path'] for e in icons['entries'])
    assert not any(n.startswith(('assets/public/images/','assets/public/assets/taiga-ui/icons/')) or 'debug.log' in n for n in z.namelist())
    c=json.loads(z.read('assets/capacitor.config.json'))
    p=json.loads(z.read('assets/capacitor.plugins.json'))
    assert not c.get('server',{}).get('url')
    u=c.get('plugins',{}).get('CapacitorUpdater')
    has=any(x.get('pkg')=='@capgo/capacitor-updater' for x in p)
    if os.environ.get('PHOTOLAYRA_OTA_FIXTURE')=='true':
        assert has and u and u['photoLayraLocalOnly'] is True and u['autoUpdate']=='off' and u['updateUrl']==u['channelUrl']==u['statsUrl']==''
    else:
        assert not has and u is None
    print('Verified immutable packs: 172 photos /',total,'bytes',manifest['packVersion'],'4337 icons /',icon_bytes,'bytes',icons['packVersion'],'OTA enabled:',has)
with zipfile.ZipFile(sys.argv[2],metadata_encoding='utf-8') as z:
    is_fixture=os.environ.get('PHOTOLAYRA_OTA_FIXTURE')=='true'
    names=set(z.namelist())
    for label in ('good','bad','mismatch','wrong-catalog','wrong-icon-pack'):
        assert ('assets/ota-fixtures/'+label+'.zip.enc' in names)==is_fixture
        assert ('assets/ota-fixtures/'+label+'-manifest.json' in names)==is_fixture
PY
sha256sum "$apk"
