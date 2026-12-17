// Nhận diện định dạng tệp và mở thành đối tượng "sách" cho trình hiển thị.
const FOLIATE = '../../vendor/foliate-js/'

export class UnsupportedFormatError extends Error {}

export const FORMAT_LABELS = {
    epub: 'EPUB', pdf: 'PDF', mobi: 'MOBI', azw3: 'AZW3', fb2: 'FB2',
    cbz: 'Truyện tranh', docx: 'Word', txt: 'Văn bản',
}

const IMAGE_EXT = /\.(jpe?g|png|gif|bmp|webp|avif)$/i

const extOf = name => (/\.([^.]+)$/.exec(name ?? '')?.[1] ?? '').toLowerCase()

const headOf = async (file, n) => new Uint8Array(await file.slice(0, n).arrayBuffer())

const startsWith = (bytes, ...signature) => signature.every((b, i) => bytes[i] === b)

// Bộ nạp tệp nén dùng zip.js (đọc ngẫu nhiên, không cần nạp cả tệp vào bộ nhớ)
export const makeZipLoader = async file => {
    const { configure, ZipReader, BlobReader, TextWriter, BlobWriter } =
        await import(`${FOLIATE}vendor/zip.js`)
    configure({ useWebWorkers: false })
    const reader = new ZipReader(new BlobReader(file))
    const entries = await reader.getEntries()
    const map = new Map(entries.map(entry => [entry.filename, entry]))
    const load = f => (name, ...args) => map.has(name) ? f(map.get(name), ...args) : null
    return {
        entries,
        has: name => map.has(name),
        loadText: load(entry => entry.getData(new TextWriter())),
        loadBlob: load((entry, type) => entry.getData(new BlobWriter(type))),
        getSize: name => map.get(name)?.uncompressedSize ?? 0,
    }
}

const looksLikeText = bytes => {
    if (!bytes.length) return false
    // BOM của UTF-16
    if (startsWith(bytes, 0xff, 0xfe) || startsWith(bytes, 0xfe, 0xff)) return true
    let control = 0
    for (const b of bytes) {
        if (b === 0) return false
        if (b < 9 || (b > 13 && b < 32)) control++
    }
    return control / bytes.length < 0.02
}

/**
 * Mở một tệp sách.
 * @param {File} file
 * @returns {Promise<{ book: object, format: string }>}
 */
export const openBook = async file => {
    if (!file?.size) throw new UnsupportedFormatError('Tệp rỗng hoặc không đọc được')
    const ext = extOf(file.name)
    const head = await headOf(file, 4096)

    // --- Tệp nén ZIP: EPUB, DOCX, truyện tranh, FB2 nén ---
    if (startsWith(head, 0x50, 0x4b, 0x03, 0x04)) {
        const loader = await makeZipLoader(file)
        if (loader.has('word/document.xml')) {
            const { makeDOCX } = await import('./docx.js')
            return { book: await makeDOCX(loader, file), format: 'docx' }
        }
        if (loader.has('META-INF/container.xml') || ext === 'epub') {
            const { EPUB } = await import(`${FOLIATE}epub.js`)
            return { book: await new EPUB(loader).init(), format: 'epub' }
        }
        const fb2Entry = loader.entries.find(e => /\.fb2$/i.test(e.filename))
        if (fb2Entry) {
            const { makeFB2 } = await import(`${FOLIATE}fb2.js`)
            return { book: await makeFB2(await loader.loadBlob(fb2Entry.filename)), format: 'fb2' }
        }
        if (loader.entries.some(e => IMAGE_EXT.test(e.filename))) {
            const { makeComicBook } = await import(`${FOLIATE}comic-book.js`)
            const book = makeComicBook(loader, file)
            book.metadata = { title: file.name.replace(/\.[^.]+$/, '') }
            // Mục lục theo số trang thay cho tên tệp ảnh
            book.toc = book.sections.map((s, i) => ({ label: `Trang ${i + 1}`, href: s.id }))
            book.rendition = { layout: 'pre-paginated', spread: 'none' }
            return { book, format: 'cbz' }
        }
        throw new UnsupportedFormatError('Tệp nén này không chứa sách hay truyện tranh')
    }

    // --- PDF ---
    if (startsWith(head, 0x25, 0x50, 0x44, 0x46, 0x2d)) {
        const { makePDF } = await import(`${FOLIATE}pdf.js`)
        const book = await makePDF(file)
        book.rendition = { layout: 'pre-paginated', spread: 'none' }
        if (!book.metadata?.title) book.metadata = {
            ...book.metadata, title: file.name.replace(/\.[^.]+$/, ''),
        }
        if (!book.toc?.length) book.toc = null
        return { book, format: 'pdf' }
    }

    // --- MOBI / AZW3 / PRC ---
    const { isMOBI, MOBI } = await import(`${FOLIATE}mobi.js`)
    if (await isMOBI(file)) {
        const fflate = await import(`${FOLIATE}vendor/fflate.js`)
        const book = await new MOBI({ unzlib: fflate.unzlibSync }).open(file)
        return { book, format: ext === 'azw3' || ext === 'azw' ? 'azw3' : 'mobi' }
    }

    // Tệp Kindle/Palm không đúng kiểu sách Mobipocket (thường do DRM hoặc là PalmDOC đời cũ)
    if (['mobi', 'prc', 'azw', 'azw3', 'pdb'].includes(ext) && !looksLikeText(head))
        throw new UnsupportedFormatError(
            'Tệp Kindle/Mobipocket này không đọc được: có thể bị khoá bản quyền (DRM) hoặc thuộc kiểu PalmDOC đời cũ')

    // --- FB2 ---
    const headText = new TextDecoder('utf-8').decode(head)
    if (ext === 'fb2' || /<FictionBook[\s>]/.test(headText)) {
        const { makeFB2 } = await import(`${FOLIATE}fb2.js`)
        return { book: await makeFB2(file), format: 'fb2' }
    }

    // --- RAR: chưa hỗ trợ, báo rõ để người dùng đổi sang CBZ/ZIP ---
    if (startsWith(head, 0x52, 0x61, 0x72, 0x21))
        throw new UnsupportedFormatError('Chưa hỗ trợ tệp RAR/CBR. Hãy nén lại thành ZIP hoặc CBZ.')

    // --- Văn bản thuần ---
    if (ext === 'txt' || (!['doc', 'rtf', 'djvu', 'chm', 'lit'].includes(ext) && looksLikeText(head))) {
        const { makeTXT } = await import('./txt.js')
        return { book: await makeTXT(file), format: 'txt' }
    }

    throw new UnsupportedFormatError(`Chưa hỗ trợ định dạng ${ext ? '.' + ext : 'này'}`)
}

// ---------- Siêu dữ liệu ----------

const textOf = x => {
    if (!x) return ''
    if (typeof x === 'string') return x
    if (Array.isArray(x)) return x.map(textOf).filter(Boolean).join(', ')
    if (typeof x === 'object') {
        if (x.name) return textOf(x.name)
        const keys = Object.keys(x)
        return keys.length ? textOf(x[keys[0]]) : ''
    }
    return String(x)
}

export const metadataOf = (book, file) => ({
    title: textOf(book.metadata?.title).trim() || file.name.replace(/\.[^.]+$/, ''),
    author: textOf(book.metadata?.author).trim(),
    language: textOf(book.metadata?.language).trim(),
})
