#!/usr/bin/env python3
"""Fail closed on defined Play Services/Firebase classes or Cast sender/provider in F-Droid APKs.
This does not prove general F-Droid inclusion or verify APK identity/signing.
"""
import argparse
import io
import re
import struct
import sys
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

MARKER = b'<meta name="sandbox-distribution" content="fdroid">'
PROPRIETARY_CLASSES = ('Lcom/google/android/gms/', 'Lcom/google/firebase/')
CAST_MANIFEST = (
    'com.google.android.gms.cast.framework.OPTIONS_PROVIDER_CLASS_NAME',
    'rd.sheepskin.sandboxmusic.CastOptionsProvider',
    'com.google.android.gms.cast.framework',
)
CAST_SENDER = re.compile(rb'gstatic\.com/cv/js/sender|cast_sender\.js\?loadCastFramework', re.I)
CAST_SENDER_FILENAME = re.compile(r'^cast_sender(?:\.min)?\.js$', re.I)

def cast_sender_path(value):
    if not value:
        return False
    try:
        path = unquote(urlsplit(value.strip()).path).replace('\\', '/')
    except ValueError:
        return False
    return bool(CAST_SENDER_FILENAME.fullmatch(path.rsplit('/', 1)[-1]))

class CastSenderHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.includes_sender = False

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            for name, value in attrs:
                if name == 'src' and cast_sender_path(value):
                    self.includes_sender = True

def html_loads_cast_sender(data):
    parser = CastSenderHTMLParser()
    parser.feed(data.decode('utf-8', 'replace'))
    parser.close()
    return parser.includes_sender

def dex_class_defs(data):
    if len(data) < 112 or data[:4] != b'dex\n' or data[7] != 0:
        raise ValueError('invalid DEX header')
    u32 = lambda n: struct.unpack_from('<I', data, n)[0]
    if u32(40) != 0x12345678 or u32(32) != len(data):
        raise ValueError('invalid DEX size or byte order')
    ns, so, nt, to, nc, co = (u32(n) for n in (56, 60, 64, 68, 96, 100))
    for count, pos, width in ((ns, so, 4), (nt, to, 4), (nc, co, 32)):
        if pos + count * width > len(data):
            raise ValueError('invalid DEX table bounds')
    for i in range(nc):
        ti = u32(co + i * 32)
        if ti >= nt:
            raise ValueError('invalid DEX class type')
        si = u32(to + ti * 4)
        if si >= ns:
            raise ValueError('invalid DEX type string')
        pos = u32(so + si * 4)
        for _ in range(5):
            if pos >= len(data):
                raise ValueError('invalid DEX string offset')
            b = data[pos]
            pos += 1
            if not b & 0x80:
                break
        else:
            raise ValueError('invalid DEX string length')
        yield data[pos:data.index(b'\0', pos)].decode('utf-8', 'replace')

def inspect_apk(source):
    """Accept path or readable file-like object. Return defined-class counts and violations."""
    with zipfile.ZipFile(source) as apk:
        names = apk.namelist()
        if len(set(names)) != len(names):
            raise ValueError('duplicate APK ZIP entries')
        dex_names = [n for n in names if re.fullmatch(r'classes(?:\d+)?\.dex', n)]
        if not dex_names or 'AndroidManifest.xml' not in names or 'assets/public/index.html' not in names:
            raise ValueError('required APK entries missing')
        total = 0
        blocked = 0
        for n in dex_names:
            for name in dex_class_defs(apk.read(n)):
                total += 1
                if name.startswith(PROPRIETARY_CLASSES):
                    blocked += 1
        if not total:
            raise ValueError('no defined DEX classes')
        violations = []
        if blocked:
            violations.append(f'{blocked} blocked Play Services/Firebase class definitions')
        m = apk.read('AndroidManifest.xml')
        for name in CAST_MANIFEST:
            if name.encode() in m or name.encode('utf-16le') in m:
                violations.append(f'Cast manifest reference: {name}')
        if MARKER not in apk.read('assets/public/index.html'):
            violations.append('missing F-Droid asset marker')
        for n in names:
            if n.startswith('assets/') and cast_sender_path(n):
                violations.append(f'Bundled Google Cast sender asset: {n}')
            if n.startswith('assets/') and n.lower().endswith(('.html', '.js', '.mjs', '.json')):
                contents = apk.read(n)
                if CAST_SENDER.search(contents):
                    violations.append(f'Google Cast sender URL in {n}')
                if n.lower().endswith('.html') and html_loads_cast_sender(contents):
                    violations.append(f'Google Cast sender script reference in {n}')
        return {'dex_files': len(dex_names), 'defined_classes': total,
                'blocked_classes': blocked, 'violations': violations}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('apks', nargs='+')
    args = parser.parse_args()
    bad = False
    for name in args.apks:
        try:
            result = inspect_apk(name)
            print(name, result)
            bad |= bool(result['violations'])
        except (OSError, ValueError, zipfile.BadZipFile, struct.error) as exc:
            print(f'{name}: invalid or unreadable APK: {exc}', file=sys.stderr)
            bad = True
    return int(bad)

if __name__ == '__main__':
    sys.exit(main())
