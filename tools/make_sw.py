#!/usr/bin/env python3
"""Sinh lại danh sách tệp lưu sẵn (offline) trong sw.js.

Chạy sau mỗi lần thêm/bớt tệp của ứng dụng:

    python3 tools/make_sw.py            # giữ nguyên số phiên bản
    python3 tools/make_sw.py 1.0.1      # đổi số phiên bản để máy người dùng nhận bản mới
"""
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SW = ROOT / "sw.js"

# Không lưu sẵn: công cụ, kiểm thử, giấy phép, và các bảng phông hiếm dùng của PDF.js
# (cmaps, standard_fonts được lưu dần khi một tệp PDF cần tới).
SKIP_DIRS = ("tests", "tools", ".git", "vendor/foliate-js/vendor/pdfjs/cmaps",
             "vendor/foliate-js/vendor/pdfjs/standard_fonts")
SKIP_NAMES = {"sw.js", "icon.svg", ".gitignore", ".nojekyll"}
SKIP_SUFFIXES = (".md", ".LICENSE", ".map", ".py", ".zip")


def core_files():
    out = []
    for base, _dirs, files in os.walk(ROOT):
        rel = Path(base).relative_to(ROOT).as_posix()
        if any(rel == d or rel.startswith(d + "/") for d in SKIP_DIRS):
            continue
        for name in files:
            if name in SKIP_NAMES or name.startswith("LICENSE") or name.endswith(SKIP_SUFFIXES):
                continue
            out.append(name if rel == "." else f"{rel}/{name}")
    return ["./"] + sorted(out)


def main():
    text = SW.read_text(encoding="utf-8")
    files = core_files()
    block = "const CORE = " + json.dumps(files, ensure_ascii=False, indent=4)
    text, n = re.subn(r"const CORE = \[.*?\n\]", lambda _m: block, text, count=1, flags=re.S)
    if n != 1:
        sys.exit("Không tìm thấy khối `const CORE = [...]` trong sw.js")
    if len(sys.argv) > 1:
        text = re.sub(r"const VERSION = '[^']*'", f"const VERSION = 'v{sys.argv[1].lstrip('v')}'", text, count=1)
    SW.write_text(text, encoding="utf-8")
    version = re.search(r"const VERSION = '([^']*)'", text).group(1)
    print(f"sw.js: {len(files)} tệp lưu sẵn, phiên bản {version}")


if __name__ == "__main__":
    main()
