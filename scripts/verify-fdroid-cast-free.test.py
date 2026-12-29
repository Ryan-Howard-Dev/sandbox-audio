#!/usr/bin/env python3
# Deterministic synthetic APK controls; not executable Android applications.
import io
import pathlib
import runpy
import struct
import unittest
import zipfile
SCANNER=runpy.run_path(str(pathlib.Path(__file__).with_name('verify-fdroid-cast-free.py')))
inspect=SCANNER['inspect_apk']; MARKER=SCANNER['MARKER']
def fake_dex(descriptor):
    data=bytearray(153+len(descriptor)+1);data[:8]=b'dex\n035\0'
    for off,val in ((32,len(data)),(40,0x12345678),(56,1),(60,112),(64,1),(68,116),(96,1),(100,120),(112,152),(116,0),(120,0)):
        struct.pack_into('<I',data,off,val)
    data[152]=len(descriptor);data[153:153+len(descriptor)]=descriptor
    return bytes(data)
def fake_apk(desc=b'Lrd/sheepskin/sandboxmusic/Core;',mf=b'<manifest/>',html=MARKER,extra=b'',extra_files=None):
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w') as z:
        z.writestr('classes.dex',fake_dex(desc));z.writestr('AndroidManifest.xml',mf)
        z.writestr('assets/public/index.html',html);z.writestr('assets/public/test.js',extra)
        for n,data in (extra_files or {}).items(): z.writestr(n,data)
    b.seek(0);return b
CASES=[
 ('zero blocked classes',{},False),
 ('Play Services class',{'desc':b'Lcom/google/android/gms/cast/framework/CastContext;'},True),
 ('Firebase class',{'desc':b'Lcom/google/firebase/FirebaseApp;'},True),
 ('Cast provider manifest',{'mf':b'com.google.android.gms.cast.framework.OPTIONS_PROVIDER_CLASS_NAME'},True),
 ('missing distribution marker',{'html':b'<html/>'},True),
 ('external sender URL',{'extra':b'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'},True),
 ('bundled local sender',{'extra_files':{'assets/public/cast_sender.js':b'/* fixture */'}},True),
 ('HTML local sender reference',{'html':MARKER+b'<script src="./cast_sender.js"></script>'},True),
 ('HTML encoded local sender reference',{'html':MARKER+b'<SCRIPT SRC="%63ast_sender.js?x=1"></SCRIPT>'},True),
 ('bundled uppercase minified sender',{'extra_files':{'assets/public/CAST_SENDER.MIN.JS':b'/* fixture */'}},True),
 ('harmless JS querySelector substring',{'extra':b'document.querySelector(\'script[src*="cast_sender.js"]\')'},False),
 ('harmless inline HTML querySelector substring',{'html':MARKER+b'<script>document.querySelector(\'script[src*="cast_sender.js"]\')</script>'},False),
 ('query parameter only, not sender path',{'html':MARKER+b'<script src="./app.js?test=cast_sender.js"></script>'},False),
]
class ScannerControls(unittest.TestCase):
    def test_controls(self):
        for label,args,want_rejection in CASES:
            with self.subTest(label=label):
                observed=inspect(fake_apk(**args))
                self.assertEqual(bool(observed['violations']),want_rejection,observed)
                print(f'PASS {label}: expected_reject={want_rejection} violations={observed["violations"]}')
if __name__=='__main__':unittest.main(verbosity=2)
