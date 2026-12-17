// Đọc tệp Word (.docx): chuyển đoạn văn, tiêu đề, bảng và ảnh sang HTML rồi chia chương.
import { makeHtmlBook, escapeHTML } from './textbook.js'
import { convertLegacy, legacyFromFont, detectLegacy } from './vn-legacy.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'

const attr = (el, name) => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`)
const child = (el, name) => {
    for (const c of el?.children ?? []) if (c.namespaceURI === W && c.localName === name) return c
    return null
}
const isOn = el => {
    if (!el) return false
    const val = attr(el, 'val')
    return val == null || (val !== '0' && val !== 'false' && val !== 'none')
}

const MIME = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml',
}

const parseXML = text => new DOMParser().parseFromString(text, 'application/xml')

export const makeDOCX = async (loader, file) => {
    const documentXML = await loader.loadText('word/document.xml')
    if (!documentXML) throw new Error('Tệp Word không có nội dung')
    const doc = parseXML(documentXML)

    // Quan hệ: rId → đường dẫn ảnh
    const rels = new Map()
    const relsXML = await loader.loadText('word/_rels/document.xml.rels')
    if (relsXML) for (const rel of parseXML(relsXML).getElementsByTagName('Relationship'))
        rels.set(rel.getAttribute('Id'), rel.getAttribute('Target'))

    // Kiểu đoạn: styleId → cấp tiêu đề
    const headingStyles = new Map()
    const stylesXML = await loader.loadText('word/styles.xml')
    if (stylesXML) for (const style of parseXML(stylesXML).getElementsByTagNameNS(W, 'style')) {
        const id = attr(style, 'styleId')
        const name = attr(child(style, 'name'), 'val') ?? ''
        const outline = attr(child(child(style, 'pPr'), 'outlineLvl'), 'val')
        const m = /^(?:heading|tiêu đề|title)\s*(\d)?$/i.exec(name)
        if (m) headingStyles.set(id, m[1] ? Number(m[1]) : 1)
        else if (outline != null) headingStyles.set(id, Number(outline) + 1)
    }

    const core = await loader.loadText('docProps/core.xml')
    let title = file.name.replace(/\.[^.]+$/, ''), author
    if (core) {
        const coreDoc = parseXML(core)
        const text = name => coreDoc.getElementsByTagName(name)[0]?.textContent?.trim()
        title = text('dc:title') || title
        author = text('dc:creator') || undefined
    }

    const imageURLs = []
    const imageCache = new Map()
    const imageFor = async rId => {
        if (imageCache.has(rId)) return imageCache.get(rId)
        let url = null
        const target = rels.get(rId)
        if (target && !/^https?:/i.test(target)) {
            const path = target.startsWith('/') ? target.slice(1) : `word/${target}`
            const ext = path.split('.').pop().toLowerCase()
            if (MIME[ext]) {
                const blob = await loader.loadBlob(path, MIME[ext])
                if (blob) {
                    url = URL.createObjectURL(blob)
                    imageURLs.push(url)
                }
            }
        }
        imageCache.set(rId, url)
        return url
    }

    // Văn bản toàn tệp dùng mã phông cũ mà không khai báo phông → đoán theo nội dung
    const globalLegacy = detectLegacy(doc.documentElement.textContent ?? '')

    const runToHTML = async run => {
        const rPr = child(run, 'rPr')
        const fonts = child(rPr, 'rFonts')
        const fontHint = legacyFromFont(attr(fonts, 'ascii') ?? attr(fonts, 'hAnsi'))
        const fix = text => {
            if (fontHint) {
                const out = convertLegacy(text, fontHint.encoding)
                return fontHint.upper ? out.toLocaleUpperCase('vi') : out
            }
            return globalLegacy ? convertLegacy(text, globalLegacy) : text
        }
        let html = ''
        for (const node of run.children) {
            if (node.namespaceURI === W) {
                if (node.localName === 't') html += escapeHTML(fix(node.textContent))
                else if (node.localName === 'tab') html += '&emsp;'
                else if (node.localName === 'br' || node.localName === 'cr')
                    html += attr(node, 'type') === 'page' ? '' : '<br>'
                else if (node.localName === 'noBreakHyphen') html += '\u2011'
                else if (node.localName === 'drawing' || node.localName === 'pict') {
                    const blip = node.getElementsByTagNameNS(A, 'blip')[0]
                    const legacyImage = [...node.getElementsByTagName('*')]
                        .find(el => el.localName === 'imagedata')
                    const rId = blip?.getAttributeNS(R, 'embed')
                        ?? legacyImage?.getAttributeNS(R, 'id')
                    const url = rId ? await imageFor(rId) : null
                    if (url) html += `<img src="${url}" alt="">`
                }
            }
        }
        if (!html) return ''
        if (isOn(child(rPr, 'b'))) html = `<b>${html}</b>`
        if (isOn(child(rPr, 'i'))) html = `<i>${html}</i>`
        if (isOn(child(rPr, 'u'))) html = `<u>${html}</u>`
        if (isOn(child(rPr, 'strike'))) html = `<s>${html}</s>`
        const vert = attr(child(rPr, 'vertAlign'), 'val')
        if (vert === 'superscript') html = `<sup>${html}</sup>`
        else if (vert === 'subscript') html = `<sub>${html}</sub>`
        return html
    }

    const inlineToHTML = async parent => {
        let html = ''
        for (const node of parent.children) {
            if (node.namespaceURI !== W) continue
            if (node.localName === 'r') html += await runToHTML(node)
            else if (['hyperlink', 'smartTag', 'ins', 'sdt', 'sdtContent', 'fldSimple'].includes(node.localName))
                html += await inlineToHTML(node)
        }
        return html
    }

    // Mỗi khối: { html, heading (cấp, nếu là tiêu đề), text, size }
    const blocks = []
    const walk = async parent => {
        for (const node of parent.children) {
            if (node.namespaceURI !== W) continue
            if (node.localName === 'p') {
                const pPr = child(node, 'pPr')
                const styleId = attr(child(pPr, 'pStyle'), 'val')
                const outline = attr(child(pPr, 'outlineLvl'), 'val')
                const level = headingStyles.get(styleId)
                    ?? (outline != null && Number(outline) < 9 ? Number(outline) + 1 : null)
                const align = attr(child(pPr, 'jc'), 'val')
                const listed = child(pPr, 'numPr')
                const inner = await inlineToHTML(node)
                const text = inner.replace(/<[^>]+>/g, '').replace(/&\w+;/g, ' ').trim()
                if (!inner.trim()) {
                    blocks.push({ html: '<div class="blank"></div>', size: 0 })
                } else if (level) {
                    const tag = `h${Math.min(4, level + 1)}`
                    blocks.push({ html: `<${tag}>${inner}</${tag}>`, heading: level, text, size: text.length })
                } else {
                    const cls = align === 'center' ? ' class="center"' : ''
                    blocks.push({
                        html: `<p${cls}>${listed ? '• ' : ''}${inner}</p>`,
                        text, size: text.length,
                    })
                }
            } else if (node.localName === 'tbl') {
                let html = '<table>'
                let size = 0
                for (const tr of node.children) {
                    if (tr.localName !== 'tr') continue
                    html += '<tr>'
                    for (const tc of tr.children) {
                        if (tc.localName !== 'tc') continue
                        let cell = ''
                        for (const p of tc.getElementsByTagNameNS(W, 'p'))
                            cell += `<p>${await inlineToHTML(p)}</p>`
                        size += cell.length
                        html += `<td>${cell}</td>`
                    }
                    html += '</tr>'
                }
                blocks.push({ html: html + '</table>', size })
            } else if (node.localName === 'sdt' || node.localName === 'sdtContent') {
                await walk(node)
            }
        }
    }
    const body = doc.getElementsByTagNameNS(W, 'body')[0]
    if (!body) throw new Error('Tệp Word không có nội dung')
    await walk(body)

    // Chia chương theo cấp tiêu đề cao nhất có trong tệp; không có thì chia theo độ dài
    const levels = blocks.filter(b => b.heading).map(b => b.heading)
    const topLevel = levels.length >= 2 ? Math.min(...levels) : null
    const chapters = []
    let current = { title: title, parts: [], size: 0 }
    const flush = () => {
        if (current.parts.some(p => !p.includes('class="blank"')))
            chapters.push({ title: current.title, html: current.parts.join('\n') })
    }
    for (const block of blocks) {
        const startNew = topLevel
            ? block.heading === topLevel
            : current.size > 14000 && block.size > 0
        if (startNew) {
            flush()
            current = {
                title: topLevel ? block.text : `Phần ${chapters.length + 1}`,
                parts: [], size: 0,
            }
        }
        current.parts.push(block.html)
        current.size += block.size
    }
    flush()
    if (!topLevel && chapters.length > 1) chapters[0].title = 'Phần 1'
    if (!chapters.length) chapters.push({ title, html: '<p></p>' })

    return makeHtmlBook({
        title, author, chapters,
        onDestroy: () => imageURLs.forEach(url => URL.revokeObjectURL(url)),
    })
}
