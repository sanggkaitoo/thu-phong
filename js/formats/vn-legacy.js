// Nhận diện và chuyển các bảng mã tiếng Việt cũ (TCVN3/ABC, VNI-Windows) sang Unicode.
//
// Văn bản gõ bằng phông .VnTime (TCVN3) hay VNI-Times khi mở như Latin-1 sẽ hiện
// thành các ký tự lạ, ví dụ "ViÖt Nam" hoặc "Vieät Nam". Mô-đun này đoán bảng mã dựa
// trên mật độ các ký tự đặc trưng rồi chuyển về Unicode dựng sẵn.

// ---------- TCVN3 (TCVN 5712:1993, VN3) ----------

const TCVN3 = {
    0xa1: 'Ă', 0xa2: 'Â', 0xa3: 'Ê', 0xa4: 'Ô', 0xa5: 'Ơ', 0xa6: 'Ư', 0xa7: 'Đ',
    0xa8: 'ă', 0xa9: 'â', 0xaa: 'ê', 0xab: 'ô', 0xac: 'ơ', 0xad: 'ư', 0xae: 'đ',
    0xb5: 'à', 0xb6: 'ả', 0xb7: 'ã', 0xb8: 'á', 0xb9: 'ạ',
    0xbb: 'ằ', 0xbc: 'ẳ', 0xbd: 'ẵ', 0xbe: 'ắ',
    0xc6: 'ặ', 0xc7: 'ầ', 0xc8: 'ẩ', 0xc9: 'ẫ', 0xca: 'ấ', 0xcb: 'ậ',
    0xcc: 'è', 0xce: 'ẻ', 0xcf: 'ẽ', 0xd0: 'é', 0xd1: 'ẹ',
    0xd2: 'ề', 0xd3: 'ể', 0xd4: 'ễ', 0xd5: 'ế', 0xd6: 'ệ',
    0xd7: 'ì', 0xd8: 'ỉ', 0xdc: 'ĩ', 0xdd: 'í', 0xde: 'ị',
    0xdf: 'ò', 0xe1: 'ỏ', 0xe2: 'õ', 0xe3: 'ó', 0xe4: 'ọ',
    0xe5: 'ồ', 0xe6: 'ổ', 0xe7: 'ỗ', 0xe8: 'ố', 0xe9: 'ộ',
    0xea: 'ờ', 0xeb: 'ở', 0xec: 'ỡ', 0xed: 'ớ', 0xee: 'ợ',
    0xef: 'ù', 0xf1: 'ủ', 0xf2: 'ũ', 0xf3: 'ú', 0xf4: 'ụ',
    0xf5: 'ừ', 0xf6: 'ử', 0xf7: 'ữ', 0xf8: 'ứ', 0xf9: 'ự',
    0xfa: 'ỳ', 0xfb: 'ỷ', 0xfc: 'ỹ', 0xfd: 'ý', 0xfe: 'ỵ',
}

const tcvn3Map = new Map(Object.entries(TCVN3).map(([code, ch]) =>
    [String.fromCharCode(Number(code)), ch]))
const tcvn3Pattern = new RegExp(`[${[...tcvn3Map.keys()]
    .map(c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')}]`, 'g')

// TCVN3 đặt các chữ rất hay gặp (đ, ư, à, á, ạ, ă, â, ê, ô, ơ...) vào vùng U+00A1–U+00BE,
// vốn chỉ là ký hiệu trong Latin-1, VNI và Windows-1258. Đây là dấu hiệu nhận diện chắc nhất.
const TCVN3_STRONG = /[\u00a1-\u00be]/g

export const tcvn3ToUnicode = (text, { upper = false } = {}) => {
    const out = text.replace(tcvn3Pattern, c => tcvn3Map.get(c))
    // Phông ".Vn...H" hiển thị cùng mã thành chữ hoa
    return upper ? out.toLocaleUpperCase('vi') : out
}

// ---------- VNI-Windows ----------

const GRAVE = '\u0300', ACUTE = '\u0301', TILDE = '\u0303', HOOK = '\u0309', DOT = '\u0323'
const CIRC = '\u0302', BREVE = '\u0306', HORN = '\u031b'

// Ký tự dấu đi sau nguyên âm gốc → các dấu tổ hợp Unicode
const VNI_MARKS = {
    'ù': ACUTE, 'ø': GRAVE, 'û': HOOK, 'õ': TILDE, 'ï': DOT,
    'â': CIRC, 'á': CIRC + ACUTE, 'à': CIRC + GRAVE, 'å': CIRC + HOOK, 'ã': CIRC + TILDE, 'ä': CIRC + DOT,
    'ê': BREVE, 'é': BREVE + ACUTE, 'è': BREVE + GRAVE, 'ú': BREVE + HOOK, 'ü': BREVE + TILDE, 'ë': BREVE + DOT,
}
for (const [mark, value] of Object.entries(VNI_MARKS)) VNI_MARKS[mark.toUpperCase()] = value

const VNI_SINGLE = {
    'ô': 'ơ', 'ö': 'ư', 'Ô': 'Ơ', 'Ö': 'Ư', 'ñ': 'đ', 'Ñ': 'Đ',
    'í': 'í', 'ì': 'ì', 'æ': 'ỉ', 'ó': 'ĩ', 'ò': 'ị',
    'Í': 'Í', 'Ì': 'Ì', 'Æ': 'Ỉ', 'Ó': 'Ĩ', 'Ò': 'Ị',
    'î': 'ỵ', 'Î': 'Ỵ',
}

const VNI_TONES = 'ùøûõïÙØÛÕÏ'
const VNI_ALL_MARKS = Object.keys(VNI_MARKS).join('')
const vniPattern = new RegExp(
    `([aeouyAEOUY])([${VNI_ALL_MARKS}])|([ôöÔÖ])([${VNI_TONES}])?|[ñÑíìæóòÍÌÆÓÒîÎ]`, 'g')
const vniPairPattern = new RegExp(`[aeouyAEOUY][${VNI_ALL_MARKS}]|[ôöÔÖ][${VNI_TONES}]|[ñÑ]`, 'g')

// Dấu phụ hợp lệ theo nguyên âm, để không ghép nhầm các tổ hợp vô nghĩa
const validMark = (base, marks) => {
    const b = base.toLowerCase()
    if (marks.includes(CIRC)) return 'aeo'.includes(b)
    if (marks.includes(BREVE)) return b === 'a'
    return true
}

export const vniToUnicode = text => text.replace(vniPattern, (m, base, mark, horned, tone) => {
    if (base) {
        const marks = VNI_MARKS[mark]
        if (!validMark(base, marks)) return m
        return (base + marks).normalize('NFC')
    }
    if (horned) {
        const lower = horned === 'ô' || horned === 'ö'
        const vowel = horned.toLowerCase() === 'ô' ? 'o' : 'u'
        return ((lower ? vowel : vowel.toUpperCase()) + HORN + (tone ? VNI_MARKS[tone] : ''))
            .normalize('NFC')
    }
    return VNI_SINGLE[m] ?? m
})

// ---------- Nhận diện ----------

// Chữ tiếng Việt Unicode thật sự (dựng sẵn hoặc tổ hợp)
const UNICODE_VI = /[\u0102\u0103\u0110\u0111\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9\u0300-\u0309\u0323]/g

// Windows-1258 đọc như Latin-1: dấu thanh là một byte riêng (Ì ì Þ Ò ò) đứng ngay sau nguyên âm
const CP1258_PAIR = /[aeiouyâêôãõýAEIOUYÂÊÔÃÕÝ][\u00cc\u00ec\u00de\u00d2\u00f2]/g

const count = (text, pattern) => text.match(pattern)?.length ?? 0

/** Mật độ dấu hiệu của từng bảng mã, tính trên số chữ cái. */
export const legacyScores = text => {
    const sample = text.length > 60000 ? text.slice(0, 60000) : text
    const letters = count(sample, /\p{L}/gu)
    if (letters < 40) return { letters, unicode: 0, tcvn3: 0, vni: 0, cp1258: 0 }
    return {
        letters,
        unicode: count(sample, UNICODE_VI) / letters,
        tcvn3: count(sample, TCVN3_STRONG) / letters,
        vni: count(sample, vniPairPattern) / letters,
        cp1258: count(sample, CP1258_PAIR) / letters,
    }
}

/**
 * Đoán bảng mã cũ của một đoạn văn bản đã giải mã (theo Latin-1 hoặc Unicode).
 * @returns {'tcvn3' | 'vni' | 'cp1258' | null}
 */
export const detectLegacy = (text, { allowCP1258 = false } = {}) => {
    const s = legacyScores(text)
    if (s.letters < 40) return null
    // Đã có chữ Việt Unicode thì không phải bảng mã cũ
    if (s.unicode > 0.01) return null
    // Tiếng Việt có dấu ở hầu hết các từ nên mật độ ký tự đặc trưng rất cao
    const best = Math.max(s.tcvn3, s.vni, allowCP1258 ? s.cp1258 : 0)
    if (best < 0.08) return null
    if (allowCP1258 && s.cp1258 === best) return 'cp1258'
    return s.tcvn3 === best ? 'tcvn3' : 'vni'
}

export const convertLegacy = (text, encoding) =>
    encoding === 'tcvn3' ? tcvn3ToUnicode(text)
    : encoding === 'vni' ? vniToUnicode(text)
    : text

/** Chuyển sang Unicode nếu nhận ra bảng mã cũ; trả về cả tên bảng mã để hiển thị. */
export const fixLegacy = text => {
    const encoding = detectLegacy(text)
    return { text: convertLegacy(text, encoding), encoding }
}

// Tên phông chữ trong tệp Word gợi ý bảng mã
export const legacyFromFont = name => {
    if (!name) return null
    if (/^\.Vn/i.test(name)) return { encoding: 'tcvn3', upper: /H$/.test(name) }
    if (/^VNI[- ]/i.test(name)) return { encoding: 'vni', upper: false }
    return null
}
