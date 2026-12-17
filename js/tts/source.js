// Nguồn văn bản cho giọng đọc: tách sách thành các khối (đoạn văn) kèm vị trí để tô sáng.
import { settings } from '../settings.js'
import { applyDictionary, applyToDocument } from './dictionary.js'
import { fixLegacy } from '../formats/vn-legacy.js'

const BLOCK_TAGS = new Set([
    'p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'dd', 'dt',
    'td', 'th', 'pre', 'section', 'article', 'figcaption', 'caption', 'body', 'center',
])
const SKIP_TAGS = new Set(['script', 'style', 'rt', 'rp', 'noscript', 'svg', 'math', 'head'])

const blockAncestor = node => {
    for (let el = node.parentElement; el; el = el.parentElement)
        if (BLOCK_TAGS.has(el.localName)) return el
    return node.ownerDocument.body
}

const isSkipped = node => {
    for (let el = node.parentElement; el; el = el.parentElement) {
        if (SKIP_TAGS.has(el.localName)) return true
        // số chú thích dạng [1] trong thẻ sup
        if (el.localName === 'sup' && el.querySelector('a')) return true
    }
    return false
}

/** Tách tài liệu của một chương thành các khối văn bản theo thứ tự đọc. */
export const blocksOfDocument = doc => {
    if (!doc?.body) return []
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    const blocks = []
    let current = null
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue.trim() || isSkipped(node)) continue
        const owner = blockAncestor(node)
        if (!current || current.owner !== owner) {
            current = { owner, first: node, last: node, text: '' }
            blocks.push(current)
        }
        current.last = node
        current.text += node.nodeValue
    }
    return blocks.map(b => {
        const range = doc.createRange()
        range.setStart(b.first, 0)
        range.setEnd(b.last, b.last.nodeValue.length)
        return { text: b.text.replace(/\s+/g, ' ').trim(), range }
    }).filter(b => b.text)
}

// Cắt một khối quá dài theo câu để vừa giới hạn mỗi lần tạo giọng
const splitLong = (text, max) => {
    if (text.length <= max) return [text]
    const sentences = text.match(/[^.!?…]+[.!?…]*["”’)\]]*\s*/g) ?? [text]
    const out = []
    let current = ''
    for (const sentence of sentences) {
        if (current && (current + sentence).length > max) {
            out.push(current.trim())
            current = ''
        }
        if (sentence.length > max) {
            for (let i = 0; i < sentence.length; i += max) out.push(sentence.slice(i, i + max).trim())
        } else current += sentence
    }
    if (current.trim()) out.push(current.trim())
    return out.filter(Boolean)
}

const cleanPDFText = text => fixLegacy(text
    .replace(/-\n(?=\p{Ll})/gu, '')    // nối từ bị gạch nối cuối dòng
    .replace(/\n{2,}/g, '\u0001')
    .replace(/\n/g, ' ')
    .replace(/\u0001/g, '\n')
    .replace(/[ \t]+/g, ' ')).text.trim()

export class TextSource {
    #reader
    #cache = new Map()

    constructor(reader) {
        this.#reader = reader
    }

    get supported() {
        return this.#reader.format !== 'cbz'
    }

    get sectionCount() {
        return this.#reader.book?.sections?.length ?? 0
    }

    /** Các khối của một chương: { text, cfi }. */
    async blocks(index) {
        if (this.#cache.has(index)) return this.#cache.get(index)
        const { book, view, format } = this.#reader
        const section = book.sections[index]
        let blocks = []
        if (section && section.linear !== 'no') {
            if (format === 'pdf') {
                const text = cleanPDFText(await book.getText(index))
                blocks = text ? text.split('\n').filter(t => t.trim())
                    .map(t => ({ text: t.trim(), cfi: null, page: index })) : []
            } else if (!view.isFixedLayout) {
                // Chương đang hiển thị dùng tài liệu thật; chương khác dựng ngoài màn hình
                const live = view.renderer.getContents().find(c => c.index === index)?.doc
                const doc = live ?? await section.createDocument?.()
                // Bản dựng ngoài màn hình phải được thay chữ giống trang đang hiển thị
                // thì vị trí (CFI) của từng đoạn mới khớp nhau
                if (!live) applyToDocument(doc, settings().dictionary)
                blocks = blocksOfDocument(doc).map(b => {
                    let cfi = null
                    try { cfi = view.getCFI(index, b.range) } catch { /* không định vị được */ }
                    return { text: b.text, cfi, range: live ? b.range : null }
                })
            }
        }
        this.#cache.set(index, blocks)
        // Chỉ giữ vài chương gần nhất trong bộ nhớ
        if (this.#cache.size > 6) this.#cache.delete(this.#cache.keys().next().value)
        return blocks
    }

    forget() {
        this.#cache.clear()
    }

    /** Vị trí bắt đầu đọc: khối đầu tiên còn nằm trong phần đang hiển thị. */
    async currentPosition() {
        const { view, location } = this.#reader
        const index = location?.section?.current
            ?? view.renderer.getContents()[0]?.index ?? 0
        if (view.isFixedLayout) return { section: index, block: 0 }
        this.#cache.delete(index)
        const blocks = await this.blocks(index)
        const visible = location?.range
        let block = 0
        if (visible) {
            const found = blocks.findIndex(b => {
                try {
                    return b.range && b.range.comparePoint(visible.startContainer, visible.startOffset) <= 0
                } catch {
                    return false
                }
            })
            if (found >= 0) block = found
        }
        return { section: index, block }
    }

    /**
     * Gom các khối thành một lượt đọc dài tối đa `maxChars`, bắt đầu từ `position`.
     * @returns {Promise<null | { items: object[], text: string, start: object, next: object }>}
     */
    async chunk(position, maxChars) {
        const rules = settings().dictionary
        const total = this.sectionCount
        let { section, block } = position
        let piece = position.piece ?? 0
        const items = []
        let size = 0
        let emptySections = 0

        while (section < total) {
            const blocks = await this.blocks(section)
            if (block >= blocks.length) {
                // Hết chương: chỉ gom tiếp sang chương sau khi lượt hiện tại còn quá ngắn
                if (!items.length) {
                    if (!blocks.length && ++emptySections > 30 && this.#reader.format === 'pdf')
                        return { empty: 'scan' }
                } else if (size >= maxChars * 0.35) break
                section++
                block = 0
                piece = 0
                continue
            }
            const source = blocks[block]
            // Chữ trên trang đã được thay theo luật "đọc và nghe"; PDF thì chưa
            const target = this.#reader.format === 'pdf' ? 'tts' : 'ttsOnly'
            const pieces = splitLong(applyDictionary(source.text, rules, target), maxChars)
            let full = false
            for (; piece < pieces.length; piece++) {
                if (items.length && size + pieces[piece].length > maxChars) { full = true; break }
                items.push({
                    text: pieces[piece], cfi: source.cfi, section, page: source.page,
                    pos: { section, block, piece },
                })
                size += pieces[piece].length
            }
            if (full) break
            block++
            piece = 0
            if (size >= maxChars) break
        }
        if (!items.length) return null
        return {
            items,
            text: items.map(i => i.text).join('\n'),
            start: position,
            next: { section, block, piece },
        }
    }
}
