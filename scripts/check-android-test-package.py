"""Inspect this project's APK boundary with stdlib DEX parsing and Android aapt2.
No device access, signing secrets, or user data. Run on unsigned or signed APKs.
"""
import argparse
import json
import re
import struct
import subprocess
import zipfile
from pathlib import Path

PACKAGE = "io.github.qiubai10086.chazhi"
DESCRIPTOR = "L" + PACKAGE.replace(".", "/") + "/"

class Dex:
    def __init__(self, data):
        self.data = data
        if not data.startswith(b"dex\n"):
            raise ValueError("Not a standard DEX file")
        count, start = self.u32(56), self.u32(60)
        self.strings = []
        for i in range(count):
            offset = self.u32(start + i * 4)
            _, offset = self.uleb(offset)
            self.strings.append(data[offset:data.index(b"\0", offset)].decode("utf-8", errors="replace"))
        self.types = [self.strings[self.u32(self.u32(68) + i * 4)] for i in range(self.u32(64))]
        self.classes = {}
        for i in range(self.u32(96)):
            at = self.u32(100) + i * 32
            self.classes[self.types[self.u32(at)]] = at
    def u32(self, offset):
        return struct.unpack_from("<I", self.data, offset)[0]
    def uleb(self, offset):
        value = shift = 0
        while True:
            byte = self.data[offset]; offset += 1
            value |= (byte & 127) << shift
            if not byte & 128:
                return value, offset
            shift += 7
            if shift > 35:
                raise ValueError("Invalid ULEB128")
    def encoded(self, offset):
        header = self.data[offset]; offset += 1
        kind, arg = header & 31, header >> 5
        if kind == 31:
            return bool(arg), offset
        if kind == 30:
            return None, offset
        if kind == 28:
            count, offset = self.uleb(offset); values = []
            for _ in range(count):
                value, offset = self.encoded(offset); values.append(value)
            return values, offset
        if kind == 29:
            _, offset = self.uleb(offset); count, offset = self.uleb(offset)
            for _ in range(count):
                _, offset = self.uleb(offset); _, offset = self.encoded(offset)
            return None, offset
        size = arg + 1
        value = int.from_bytes(self.data[offset:offset + size], "little")
        return value, offset + size
    def static_boolean(self, descriptor, name):
        at = self.classes[descriptor]
        offset = self.u32(at + 24)
        static_count, offset = self.uleb(offset)
        for _ in range(3):
            _, offset = self.uleb(offset)
        values_offset = self.u32(at + 28)
        values = []
        if values_offset:
            count, values_offset = self.uleb(values_offset)
            for _ in range(count):
                value, values_offset = self.encoded(values_offset); values.append(value)
        index = 0
        for slot in range(static_count):
            delta, offset = self.uleb(offset); index += delta
            access, offset = self.uleb(offset)
            field = self.u32(84) + index * 8
            type_index = struct.unpack_from("<H", self.data, field + 2)[0]
            field_name = self.strings[self.u32(field + 4)]
            if field_name == name:
                if self.types[type_index] != "Z" or not access & 8:
                    raise ValueError("Expected static boolean: " + name)
                value = values[slot] if slot < len(values) else False
                if not isinstance(value, bool):
                    raise ValueError("Non-boolean encoded value: " + name)
                return value
        raise ValueError("Missing static flag: " + name)

def check_apk(apk, expect_test, aapt2):
    with zipfile.ZipFile(apk) as archive:
        names = archive.namelist()
        dexes = [Dex(archive.read(name)) for name in names if re.fullmatch(r"classes[0-9]*\.dex", name)]
        if not dexes:
            raise ValueError("APK has no dex")
        configs = [dex for dex in dexes if DESCRIPTOR + "BuildConfig;" in dex.classes]
        if len(configs) != 1:
            raise ValueError("Missing or ambiguous application BuildConfig")
        flag = configs[0].static_boolean(DESCRIPTOR + "BuildConfig;", "S4_TEST_TOOLS")
        debug = configs[0].static_boolean(DESCRIPTOR + "BuildConfig;", "DEBUG")
        test_classes = sorted(c for dex in dexes for c in dex.classes if c.startswith(DESCRIPTOR + "S4"))
        script = "assets/public/s4-test-tools.mjs" in names
        assets = [name for name in names if name.startswith("assets/") and name.endswith((".mjs", ".js", ".html"))]
        markers = [name for name in assets if any(marker in archive.read(name) for marker in [b"s4Start", b"__s4", b"data-d4-", b"s4-test-tools.mjs"])]
    output = subprocess.run([str(aapt2), "dump", "badging", str(apk)], check=True, text=True, encoding="utf-8", capture_output=True).stdout
    if f"package: name='{PACKAGE}'" not in output:
        raise ValueError("Unexpected application package")
    manifest_debug = "application-debuggable" in output
    if flag != expect_test:
        raise ValueError("S4_TEST_TOOLS does not match requested package kind")
    if debug or manifest_debug:
        raise ValueError("Release must not be debuggable")
    if expect_test:
        if not script or DESCRIPTOR + "S4ToolsPlugin;" not in test_classes or not markers:
            raise ValueError("Test fixture is incomplete")
    elif test_classes or script or markers:
        raise ValueError("Test entry/classes/assets leaked into clean APK")
    return {"apk": Path(apk).name, "bytes": Path(apk).stat().st_size, "testPackage": expect_test,
            "S4_TEST_TOOLS": flag, "buildConfigDebug": debug, "manifestDebuggable": manifest_debug,
            "dexCount": len(dexes), "testClasses": test_classes, "testAssets": markers, "passed": True}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True, type=Path)
    parser.add_argument("--expect", choices=["test", "clean"], required=True)
    parser.add_argument("--aapt2", type=Path, default=Path(".local/tools/android-sdk/build-tools/36.0.0/aapt2.exe"))
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    report = check_apk(args.apk, args.expect == "test", args.aapt2)
    value = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True); args.report.write_text(value, encoding="utf-8")
    print(value)

if __name__ == "__main__":
    main()
