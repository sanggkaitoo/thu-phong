"""Tạo bộ sách mẫu để kiểm thử: EPUB, FB2, CBZ, DOCX, TXT (nhiều bảng mã).

Chạy: python3 tests/make_samples.py <thư mục đích>
"""
import io
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw

out = Path(sys.argv[1] if len(sys.argv) > 1 else "samples")
out.mkdir(parents=True, exist_ok=True)

PARA = (
    "Trời đã về chiều, những tia nắng cuối cùng còn vương trên mái ngói rêu phong của thị trấn nhỏ. "
    "Người lữ khách dừng chân trước quán nước ven đường, lặng lẽ nhìn dòng sông uốn quanh chân núi. "
    "Ông chủ quán rót một bát chè xanh nóng hổi, hỏi khẽ: “Khách từ phương xa tới phải không?” "
)
CHAPTERS = [
    ("Chương 1: Người lữ khách", 14),
    ("Chương 2: Quán nước ven sông", 16),
    ("Chương 3: Đêm trăng Sa Pa", 12),
]


def cover_png(text="Sách mẫu", size=(600, 900), color=(120, 60, 30)):
    img = Image.new("RGB", size, color)
    d = ImageDraw.Draw(img)
    d.rectangle([30, 30, size[0] - 30, size[1] - 30], outline=(240, 220, 190), width=6)
    d.text((60, 120), text, fill=(250, 240, 220))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def make_epub(path):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>""")
        items, spine, nav = [], [], []
        for i, (title, n) in enumerate(CHAPTERS, 1):
            body = "".join(f"<p>{PARA} (đoạn {k + 1})</p>" for k in range(n))
            z.writestr(f"OEBPS/ch{i}.xhtml", f"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="vi"><head><title>{title}</title>
<link rel="stylesheet" href="style.css"/></head><body><h1>{title}</h1>{body}</body></html>""")
            items.append(f'<item id="ch{i}" href="ch{i}.xhtml" media-type="application/xhtml+xml"/>')
            spine.append(f'<itemref idref="ch{i}"/>')
            nav.append(f'<li><a href="ch{i}.xhtml">{title}</a></li>')
        z.writestr("OEBPS/style.css", "body{font-family:serif} h1{color:#803000}")
        z.writestr("OEBPS/cover.png", cover_png("Dòng sông chiều"))
        z.writestr("OEBPS/nav.xhtml", f"""<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Mục lục</title></head>
<body><nav epub:type="toc"><ol>{''.join(nav)}</ol></nav></body></html>""")
        z.writestr("OEBPS/content.opf", f"""<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">urn:uuid:11111111-2222-3333-4444-555555555555</dc:identifier>
<dc:title>Dòng sông chiều</dc:title><dc:creator>Nguyễn Văn Mẫu</dc:creator><dc:language>vi</dc:language>
<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
</metadata>
<manifest>{''.join(items)}
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="css" href="style.css" media-type="text/css"/>
<item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>
</manifest><spine>{''.join(spine)}</spine></package>""")


def make_fb2(path):
    sections = "".join(
        f"<section><title><p>{t}</p></title>" + "".join(f"<p>{PARA}</p>" for _ in range(n)) + "</section>"
        for t, n in CHAPTERS)
    path.write_text(f"""<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
<description><title-info><author><first-name>Trần</first-name><last-name>Thị Mẫu</last-name></author>
<book-title>Truyện FB2 mẫu</book-title><lang>vi</lang></title-info></description>
<body>{sections}</body></FictionBook>""", encoding="utf-8")


def make_cbz(path, ext=".cbz"):
    with zipfile.ZipFile(path.with_suffix(ext), "w") as z:
        for i in range(1, 6):
            z.writestr(f"page{i:02d}.png", cover_png(f"Trang {i}", (800, 1200), (30 + i * 30, 70, 110)))


def story_text():
    lines = ["TRUYỆN MẪU", "", "Lời tựa ngắn của người biên soạn.", ""]
    for title, n in CHAPTERS:
        lines.append(title)
        lines.append("")
        for k in range(n):
            lines.append(PARA + f"(đoạn {k + 1})")
            lines.append("")
    return "\n".join(lines)


# Bảng mã cũ: mã hoá ngược từ Unicode để tạo tệp thử (bảng viết độc lập với mã nguồn ứng dụng)
TCVN3 = dict(zip(
    "ăâêôơưđàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵĂÂÊÔƠƯĐ",
    bytes.fromhex(
        "a8a9aaabacadae" "b5b6b7b8b9" "bbbcbdbec6" "c7c8c9cacb" "cccecfd0d1" "d2d3d4d5d6"
        "d7d8dcddde" "dfe1e2e3e4" "e5e6e7e8e9" "eaebecedee" "eff1f2f3f4" "f5f6f7f8f9"
        "fafbfcfdfe" "a1a2a3a4a5a6a7")))

VNI = {
    "á": "aù", "à": "aø", "ả": "aû", "ã": "aõ", "ạ": "aï",
    "â": "aâ", "ấ": "aá", "ầ": "aà", "ẩ": "aå", "ẫ": "aã", "ậ": "aä",
    "ă": "aê", "ắ": "aé", "ằ": "aè", "ẳ": "aú", "ẵ": "aü", "ặ": "aë",
    "é": "eù", "è": "eø", "ẻ": "eû", "ẽ": "eõ", "ẹ": "eï",
    "ê": "eâ", "ế": "eá", "ề": "eà", "ể": "eå", "ễ": "eã", "ệ": "eä",
    "í": "í", "ì": "ì", "ỉ": "æ", "ĩ": "ó", "ị": "ò",
    "ó": "où", "ò": "oø", "ỏ": "oû", "õ": "oõ", "ọ": "oï",
    "ô": "oâ", "ố": "oá", "ồ": "oà", "ổ": "oå", "ỗ": "oã", "ộ": "oä",
    "ơ": "ô", "ớ": "ôù", "ờ": "ôø", "ở": "ôû", "ỡ": "ôõ", "ợ": "ôï",
    "ú": "uù", "ù": "uø", "ủ": "uû", "ũ": "uõ", "ụ": "uï",
    "ư": "ö", "ứ": "öù", "ừ": "öø", "ử": "öû", "ữ": "öõ", "ự": "öï",
    "ý": "yù", "ỳ": "yø", "ỷ": "yû", "ỹ": "yõ", "ỵ": "î", "đ": "ñ",
}
VNI.update({k.upper(): v.upper() for k, v in list(VNI.items())})


def to_tcvn3(text):
    out = bytearray()
    for ch in text:
        if ch in TCVN3:
            out.append(TCVN3[ch])
        elif ch.lower() in TCVN3 and ch != ch.lower():
            # chữ hoa có dấu thanh không có trong bảng 1 byte: dùng chữ thường
            out.append(TCVN3[ch.lower()])
        else:
            out += ch.encode("cp1252", "replace")
    return bytes(out)


def to_vni(text):
    return "".join(VNI.get(ch, ch) for ch in text).encode("cp1252", "replace")


def to_cp1258(text):
    """Windows-1258 lưu dấu thanh dạng tổ hợp: tách dấu thanh, giữ nguyên dấu mũ/móc."""
    import unicodedata
    tones = {"\u0300", "\u0301", "\u0303", "\u0309", "\u0323"}
    out = []
    for ch in text:
        parts = unicodedata.normalize("NFD", ch)
        base = unicodedata.normalize("NFC", "".join(c for c in parts if c not in tones))
        out.append(base + "".join(c for c in parts if c in tones))
    return "".join(out).encode("cp1258", "replace")


def make_txt():
    text = story_text()
    plain = text.replace("“", '"').replace("”", '"')
    (out / "truyen-utf8.txt").write_text(text, encoding="utf-8")
    (out / "truyen-utf16.txt").write_bytes(b"\xff\xfe" + text.encode("utf-16-le"))
    (out / "truyen-tcvn3.txt").write_bytes(to_tcvn3(plain))
    (out / "truyen-vni.txt").write_bytes(to_vni(plain))
    (out / "truyen-cp1258.txt").write_bytes(to_cp1258(plain))
    # Tệp bị ngắt dòng cứng ở cột 70
    import textwrap
    wrapped = []
    for block in text.split("\n\n"):
        wrapped.append("\n".join(textwrap.wrap(block, 70)) if block.strip() else "")
    (out / "truyen-ngat-dong.txt").write_text("\n\n".join(wrapped), encoding="utf-8")


def make_docx(path):
    import docx
    d = docx.Document()
    d.core_properties.title = "Tài liệu Word mẫu"
    d.core_properties.author = "Lê Văn Soạn"
    for title, n in CHAPTERS:
        d.add_heading(title, level=1)
        for k in range(n):
            p = d.add_paragraph(PARA)
            if k == 0:
                run = p.add_run(" Chữ đậm")
                run.bold = True
                run2 = p.add_run(" và chữ nghiêng.")
                run2.italic = True
    table = d.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Ô một"
    table.cell(0, 1).text = "Ô hai"
    table.cell(1, 0).text = "Ô ba"
    table.cell(1, 1).text = "Ô bốn"
    img = out / "_tmp.png"
    img.write_bytes(cover_png("Ảnh trong Word", (300, 200)))
    d.add_picture(str(img))
    d.save(path)
    img.unlink()


make_epub(out / "dong-song-chieu.epub")
make_fb2(out / "truyen-mau.fb2")
make_cbz(out / "truyen-tranh.cbz")
make_cbz(out / "truyen-tranh-zip.zip", ".zip")
make_txt()
make_docx(out / "tai-lieu.docx")
(out / "story.html").write_text(
    "<meta charset='utf-8'><style>body{font:16px serif;margin:2cm}</style>"
    + "".join(f"<h1 style='break-before:page'>{t}</h1>" + "".join(f"<p>{PARA}</p>" for _ in range(n)) for t, n in CHAPTERS),
    encoding="utf-8")
print("Đã tạo:", ", ".join(sorted(p.name for p in out.iterdir())))
