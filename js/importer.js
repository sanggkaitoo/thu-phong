// Nhập sách vào thư viện: nhận diện định dạng, lấy tên/tác giả/bìa, lưu tệp gốc.
import * as db from './db.js'
import { openBook, metadataOf } from './formats/open.js'

const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('')

/** Dấu vân tay của tệp để chống nhập trùng: kích thước + SHA-1 của 256 KB đầu. */
export const fingerprintOf = async file => {
    const head = await file.slice(0, 262144).arrayBuffer()
    try {
        return `${file.size}-${hex(await crypto.subtle.digest('SHA-1', head))}`
    } catch {
        // Ngữ cảnh không an toàn (http) không có Web Crypto: dùng phép băm đơn giản
        let x = 2166136261
        for (const b of new Uint8Array(head)) x = Math.imul(x ^ b, 16777619) >>> 0
        return `${file.size}-${x.toString(16)}`
    }
}

const newId = () => crypto.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Thu nhỏ ảnh bìa để thư viện nhẹ và tải nhanh. */
export const makeThumbnail = async (blob, maxWidth = 420) => {
    if (!blob) return null
    try {
        const bitmap = await createImageBitmap(blob)
        const scale = Math.min(1, maxWidth / bitmap.width)
        const width = Math.max(1, Math.round(bitmap.width * scale))
        const height = Math.max(1, Math.round(bitmap.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
        bitmap.close?.()
        const out = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.84))
        if (!out) return null
        return { data: await out.arrayBuffer(), type: 'image/jpeg' }
    } catch (e) {
        console.warn('Không tạo được ảnh bìa', e)
        return null
    }
}

/**
 * Nhập một tệp. Trả về { book } khi thành công, { duplicate } khi đã có,
 * hoặc ném lỗi khi không đọc được.
 */
export const importFile = async (file, existing, extra = {}) => {
    const fingerprint = await fingerprintOf(file)
    const duplicate = existing.find(b => b.fingerprint === fingerprint)
    if (duplicate) return { duplicate }

    const { book, format } = await openBook(file)
    let cover = null
    try {
        const meta = metadataOf(book, file)
        try {
            cover = await makeThumbnail(await book.getCover?.())
        } catch (e) {
            console.warn('Không lấy được bìa', e)
        }
        const now = Date.now()
        const record = {
            id: newId(),
            title: meta.title,
            author: meta.author,
            format,
            fileName: file.name,
            size: file.size,
            fingerprint,
            sections: book.sections?.length ?? 0,
            hasCover: Boolean(cover),
            addedAt: now,
            lastOpenedAt: 0,
            progress: 0,
            location: null,
            status: 'new',       // new | reading | done
            favorite: false,
            ...extra,
        }
        await db.addBook(record, await file.arrayBuffer(), cover)
        return { book: record }
    } finally {
        try { book.destroy?.() } catch { /* bỏ qua */ }
    }
}

export const friendlyError = e => {
    const message = e?.message ?? String(e)
    // Thông báo đã viết sẵn bằng tiếng Việt thì giữ nguyên
    if (/[\u00c0-\u1ef9]/.test(message)) return message
    if (/drm|encrypt/i.test(message)) return 'Sách có khoá bản quyền (DRM) nên không mở được'
    if (/password/i.test(message)) return 'Tệp có mật khẩu nên không mở được'
    // Thông báo kỹ thuật bằng tiếng Anh từ thư viện: thêm lời giải thích
    return `Tệp hỏng hoặc không đúng định dạng (${message})`
}

/** Nhập nhiều tệp, báo tiến độ qua `onProgress(done, total, name)`. */
export const importFiles = async (files, onProgress) => {
    const existing = await db.listBooks()
    const result = { added: [], duplicates: [], failed: [] }
    let n = 0
    for (const file of files) {
        onProgress?.(n++, files.length, file.name)
        try {
            const r = await importFile(file, existing)
            if (r.duplicate) result.duplicates.push(file.name)
            else {
                result.added.push(r.book)
                existing.push(r.book)
            }
        } catch (e) {
            console.error(e)
            result.failed.push({ name: file.name, reason: friendlyError(e) })
        }
    }
    onProgress?.(files.length, files.length, '')
    return result
}

const MIME_BY_EXT = {
    epub: 'application/epub+zip', pdf: 'application/pdf', txt: 'text/plain',
    mobi: 'application/x-mobipocket-ebook', prc: 'application/x-mobipocket-ebook',
    azw: 'application/vnd.amazon.ebook', azw3: 'application/vnd.amazon.ebook',
    fb2: 'application/x-fictionbook+xml', cbz: 'application/vnd.comicbook+zip', zip: 'application/zip',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export const loadBookFile = async record => {
    const data = await db.getFile(record.id)
    if (!data) throw new Error('Không tìm thấy tệp sách trong bộ nhớ của ứng dụng')
    const name = record.fileName || `${record.title}.${record.format}`
    const ext = (/\.([^.]+)$/.exec(name)?.[1] ?? '').toLowerCase()
    return new File([data], name, { type: MIME_BY_EXT[ext] ?? 'application/octet-stream' })
}
