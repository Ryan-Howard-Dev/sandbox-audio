import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'vitest';
const root=resolve('.');
const read=(p: string)=>readFileSync(resolve(root,p),'utf8');
const n=read('src-tauri/nsis/installer-template.nsi'), l=read('src-tauri/nsis/English.nsh'), c=JSON.parse(read('src-tauri/tauri.conf.json'));
test('installer visible caption and PE descriptive metadata use Sandbox Audio',()=>{
 assert.match(n,/^!define DISPLAYPRODUCTNAME "Sandbox Audio"$/m);
 for (const line of ['Name "${DISPLAYPRODUCTNAME}"','VIAddVersionKey "ProductName" "${DISPLAYPRODUCTNAME}"','VIAddVersionKey "FileDescription" "${DISPLAYPRODUCTNAME}"']) assert.ok(n.split(/\r?\n/).includes(line),line);
});
test('installer maintenance messages use the visible name, except actual legacy shortcut guidance',()=>{
 const strings=l.split(/\r?\n/).filter(v=>v.startsWith('LangString '));
 assert.ok(strings.some(v=>v.includes('existing Sandbox Music Start Menu entry')));
 assert.ok(strings.some(v=>v.includes('Welcome to Sandbox Audio Setup')));
 for(const line of strings) assert.doesNotMatch(line,/\$\{PRODUCTNAME\}|\{\{product_name\}\}/);
});
test('package, executable, install and upgrade identity unchanged',()=>{
 assert.equal(c.productName,'Sandbox Music'); assert.equal(c.mainBinaryName,'Sandbox Music'); assert.equal(c.identifier,'rd.sheepskin.sandboxmusic');
 assert.equal(c.bundle.windows.nsis.installMode,'currentUser'); assert.equal(c.bundle.windows.nsis.startMenuFolder,'Sandbox Music'); assert.equal(c.bundle.windows.certificateThumbprint,null);
 for(const line of ['!define PRODUCTNAME "{{product_name}}"','!define MANUFACTURER "{{manufacturer}}"','!define MAINBINARYNAME "{{main_binary_name}}"','!define BUNDLEID "{{bundle_id}}"','!define UNINSTKEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCTNAME}"','!define MANUPRODUCTKEY "${MANUKEY}\\${PRODUCTNAME}"','StrCmp "$R0$R1" "${PRODUCTNAME}${MANUFACTURER}" 0 wix_loop','WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"','WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"']) assert.ok(n.split(/\r?\n/).some(v=>v.trim()===line),line);
});
test('window, onboarding and Android already use approved visible name',()=>{
 assert.equal(c.app.windows[0].title,'Sandbox Audio');
 for(const f of ['src/components/OnboardingWizard.tsx','src/components/ServerSetup.tsx','src/shell/SystemLogin.tsx']) assert.match(read(f),/onboarding-brand">Sandbox Audio</);
 assert.match(read('android/app/src/main/res/values/strings.xml'),/<string name="app_name">Sandbox Audio<\/string>/);
});
