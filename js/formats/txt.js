// Đọc tệp văn bản thuần: đoán bảng mã, nối dòng bị ngắt cứng, tự chia chương.
import { makeHtmlBook, escapeHTML } from './textbook.js'
import { fixLegacy, detectLegacy, convertLegacy } from './vn-legacy.js'

const decodeWith = (label, bytes, fatal = false) =>
    new TextDecoder(label, { fatal }).decode(bytes)

/** Giải mã mảng byte thành chuỗi Unicode, kèm tên bảng mã đã nhận. */
export const decodeText = bytes => {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
    let text, encoding
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
        text = decodeWith('utf-8', b.subarray(3)); encoding = 'UTF-8'
    } else if (b[0] === 0xff && b[1] === 0xfe) {
        text = decodeWith('utf-16le', b.subarray(2)); encoding = 'UTF-16 LE'
    } else if (b[0] === 0xfe && b[1] === 0xff) {
        text = decodeWith('utf-16be', b.subarray(2)); encoding = 'UTF-16 BE'
    } else {
        try {
            text = decodeWith('utf-8', b, true); encoding = 'UTF-8'
        } catch {
            // Không phải UTF-8: thử các bảng mã một byte
            const latin = decodeWith('windows-1252', b)
            const legacy = detectLegacy(latin, { allowCP1258: true })
            if (legacy === 'tcvn3' || legacy === 'vni') return {
                text: convertLegacy(latin, legacy).normalize('NFC'),
                encoding: legacy === 'tcvn3' ? 'TCVN3 (ABC)' : 'VNI-Windows',
            }
            text = decodeWith('windows-1258', b).normalize('NFC')
            encoding = 'Windows-1258'
        }
    }
    // Văn bản UTF-8 nhưng nội dung vẫn là mã phông cũ (chép từ Word đời cũ)
    const legacy = fixLegacy(text)
    if (legacy.encoding) {
        text = legacy.text
        encoding += legacy.encoding === 'tcvn3' ? ' + TCVN3' : ' + VNI'
    }
    return { text: text.normalize('NFC'), encoding }
}

// ---------- Tách đoạn ----------

const median = numbers => {
    if (!numbers.length) return 0
    const sorted = [...numbers].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
}

const HEADING_WORDS = 'chương|chuong|hồi|quyển|phần|tập|tiết|thiên|chapter|part|book|volume'
const NUMBER_WORDS = 'một|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười|mươi|trăm|nghìn|ngàn|lẻ|linh|nhất|nhì'
const HEADING_DIGIT = new RegExp(
    `^(?:${HEADING_WORDS})\\s+(?:thứ\\s+)?\\d+(?=$|[\\s:.\\-–—,)])`, 'i')
// Số La Mã hoặc số viết bằng chữ dễ trùng với câu văn thường nên xét chặt hơn
const HEADING_WORDNUM = new RegExp(
    `^(?:${HEADING_WORDS})\\s+(?:thứ\\s+)?(?:[ivxlcdm]+(?![a-zà-ỹ])|(?:${NUMBER_WORDS})(?:\\s+(?:${NUMBER_WORDS}))*)(?=$|[\\s:.\\-–—,)])`, 'i')
const HEADING_ALONE = /^(?:mở đầu|lời mở đầu|lời nói đầu|lời tựa|lời giới thiệu|phi lộ|tiết tử|phiên ngoại|ngoại truyện|vĩ thanh|lời kết|kết thúc|hậu ký|prologue|epilogue|preface|introduction|foreword|afterword)(?=$|[\s:.\-–—])/i
const HEADING_ORDINAL = /^đệ\s+\S+\s+(?:chương|hồi|quyển|tập)(?=$|[\s:.\-–—])/i

export const isHeading = line => {
    const t = line.trim()
    if (!t || t.length > 90) return false
    if (/[,;]$/.test(t)) return false
    if (HEADING_DIGIT.test(t) || HEADING_ORDINAL.test(t)) return true
    const looksLikeSentence = /[.?!…"”»]$/.test(t)
    if (HEADING_WORDNUM.test(t)) return t.length <= 60 && !looksLikeSentence
    return HEADING_ALONE.test(t) && t.length <= 40 && !looksLikeSentence
}

/** Chia văn bản thành các đoạn; tự nối những dòng bị xuống hàng cứng giữa câu. */
export const toParagraphs = text => {
    const lines = text.replace(/\r\n?/g, '\n').split('\n')
    const filled = lines.filter(l => l.trim())
    if (!filled.length) return []
    const blanks = lines.length - filled.length
    const lengths = filled.map(l => l.trim().length)
    const mid = median(lengths)
    const max = lengths.reduce((a, b) => Math.max(a, b), 0)
    const longLines = lengths.filter(n => n >= mid * 0.7 && n <= mid * 1.3).length / lengths.length
    // Dấu hiệu ngắt dòng cứng: có dòng trống ngăn đoạn và độ dài dòng rất đều
    const hardWrapped = blanks >= lines.length * 0.08
        && mid >= 35 && mid <= 100 && max <= mid * 1.6 && longLines >= 0.55

    if (!hardWrapped) return filled.map(l => l.trim())

    const paragraphs = []
    let current = []
    const flush = () => {
        if (current.length) paragraphs.push(current.join(' '))
        current = []
    }
    for (const raw of lines) {
        const line = raw.trim()
        if (!line) { flush(); continue }
        if (isHeading(line)) { flush(); paragraphs.push(line); continue }
        current.push(line)
    }
    flush()
    return paragraphs
}

// ---------- Chia chương ----------

const TARGET = 12000   // số ký tự mỗi phần khi sách không có tiêu đề chương
const HARD_MAX = 60000 // chương dài hơn mức này sẽ được chia nhỏ để hiển thị mượt

const renderChapter = (heading, paragraphs) => {
    const parts = []
    if (heading) parts.push(`<h2>${escapeHTML(heading)}</h2>`)
    paragraphs.forEach((p, i) =>
        parts.push(`<p${i === 0 ? ' class="first"' : ''}>${escapeHTML(p)}</p>`))
    return parts.join('\n')
}

const chunkBySize = (paragraphs, target) => {
    const groups = []
    let current = [], size = 0
    for (const p of paragraphs) {
        if (size + p.length > target && current.length) {
            groups.push(current)
            current = []
            size = 0
        }
        current.push(p)
        size += p.length
    }
    if (current.length) groups.push(current)
    return groups
}

export const splitChapters = (paragraphs, bookTitle) => {
    const headings = []
    paragraphs.forEach((p, i) => { if (isHeading(p)) headings.push(i) })

    const chapters = []
    const push = (title, heading, body) => {
        const size = body.reduce((n, p) => n + p.length, 0)
        if (size <= HARD_MAX) {
            chapters.push({ title, html: renderChapter(heading, body) })
            return
        }
        chunkBySize(body, HARD_MAX / 2).forEach((group, k) => chapters.push({
            title: k ? `${title} (tiếp ${k + 1})` : title,
            html: renderChapter(k ? null : heading, group),
        }))
    }

    if (headings.length >= 2) {
        const preface = paragraphs.slice(0, headings[0])
        if (preface.join('').trim().length > 0) push(bookTitle || 'Mở đầu', null, preface)
        headings.forEach((start, k) => {
            const end = headings[k + 1] ?? paragraphs.length
            const title = paragraphs[start]
            push(title, title, paragraphs.slice(start + 1, end))
        })
    } else {
        const groups = chunkBySize(paragraphs, TARGET)
        groups.forEach((group, k) => chapters.push({
            title: groups.length > 1 ? `Phần ${k + 1}` : (bookTitle || 'Nội dung'),
            html: renderChapter(null, group),
        }))
    }
    if (!chapters.length) chapters.push({ title: bookTitle || 'Nội dung', html: '<p></p>' })
    return chapters
}

export const makeTXT = async file => {
    const { text, encoding } = decodeText(new Uint8Array(await file.arrayBuffer()))
    const title = file.name.replace(/\.[^.]+$/, '')
    const chapters = splitChapters(toParagraphs(text), title)
    const book = makeHtmlBook({ title, chapters })
    book.sourceEncoding = encoding
    return book
}
