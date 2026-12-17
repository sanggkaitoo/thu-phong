// Sao lưu và khôi phục: gói tiến độ đọc, cài đặt, từ điển, bìa và (tuỳ chọn) tệp sách vào một tệp ZIP.
import { Zip, ZipPassThrough, ZipDeflate, strToU8 } from '../vendor/fflate.js'
import * as db from './db.js'
import { settings, replaceSettings, DEFAULTS } from './settings.js'
import { makeZipLoader } from './formats/open.js'
import { confirmDialog } from './ui.js'

const APP_ID = 'thu-phong'
const FORMAT_VERSION = 1

const safeName = name => (name || 'sach').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')

const stamp = () => {
    const d = new Date()
    const two = n => String(n).padStart(2, '0')
    return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
}

/**
 * Tạo tệp sao lưu.
 * @param {{ includeBooks?: boolean, includeKeys?: boolean, onProgress?: (done: number, total: number) => void }} options
 * @returns {Promise<File>}
 */
export const createBackup = async ({ includeBooks = false, includeKeys = false, onProgress } = {}) => {
    const books = await db.listBooks()
    const chunks = []
    let resolveDone, rejectDone
    const finished = new Promise((resolve, reject) => { resolveDone = resolve; rejectDone = reject })
    const zip = new Zip((error, chunk, final) => {
        if (error) return rejectDone(error)
        chunks.push(chunk)
        if (final) resolveDone()
    })

    const addText = (name, text) => {
        const entry = new ZipDeflate(name, { level: 6 })
        zip.add(entry)
        entry.push(strToU8(text), true)
    }
    const addBinary = (name, data) => {
        const entry = new ZipPassThrough(name)
        zip.add(entry)
        entry.push(new Uint8Array(data), true)
    }

    const savedSettings = { ...settings() }
    if (!includeKeys) delete savedSettings.geminiKeys

    addText('backup.json', JSON.stringify({
        app: APP_ID,
        version: FORMAT_VERSION,
        exportedAt: new Date().toISOString(),
        includesBooks: includeBooks,
        settings: savedSettings,
        books,
    }, null, 1))

    let n = 0
    for (const book of books) {
        onProgress?.(n++, books.length)
        if (book.hasCover) {
            const cover = await db.getCover(book.id)
            if (cover?.data) addBinary(`covers/${book.id}.jpg`, cover.data)
        }
        if (includeBooks) {
            const data = await db.getFile(book.id)
            if (data) addBinary(`books/${book.id}/${safeName(book.fileName)}`, data)
        }
    }
    onProgress?.(books.length, books.length)
    zip.end()
    await finished
    return new File(chunks, `thu-phong-sao-luu-${stamp()}.zip`, { type: 'application/zip' })
}

const download = file => {
    const url = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = url
    a.download = file.name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return 'downloaded'
}

/**
 * Đưa tệp cho người dùng: bảng chia sẻ của iOS (Lưu vào Tệp → iCloud Drive, Google Drive…)
 * hoặc tải xuống trên máy tính.
 * @returns {Promise<'shared' | 'downloaded' | 'cancelled'>}
 */
export const deliverFile = async file => {
    // Chỉ gửi tệp, không kèm tiêu đề: iOS sẽ lưu tiêu đề thành một tệp văn bản thừa
    const data = { files: [file] }
    if (!navigator.canShare?.(data)) return download(file)
    try {
        await navigator.share(data)
        return 'shared'
    } catch (e) {
        if (e?.name === 'AbortError') return 'cancelled'
        if (e?.name !== 'NotAllowedError') {
            console.warn('Không chia sẻ được, chuyển sang tải xuống', e)
            return download(file)
        }
    }
    // Chuẩn bị tệp lâu quá nên trình duyệt không còn coi là "vừa chạm": xin thêm một lần chạm
    const ok = await confirmDialog({
        title: 'Tệp đã sẵn sàng',
        message: `${file.name}\nBấm Lưu, rồi chọn "Lưu vào Tệp" để cất vào Google Drive hoặc iCloud Drive.`,
        okLabel: 'Lưu',
    })
    if (!ok) return 'cancelled'
    try {
        await navigator.share(data)
        return 'shared'
    } catch (e) {
        if (e?.name === 'AbortError') return 'cancelled'
        console.warn('Không chia sẻ được, chuyển sang tải xuống', e)
        return download(file)
    }
}

const mergeSettings = imported => {
    const current = settings()
    const merged = { ...DEFAULTS, ...current, ...imported }
    // Khoá API: gộp cả hai bên; từ điển: gộp theo từ gốc, bản sao lưu được ưu tiên
    merged.geminiKeys = [...new Set([...(current.geminiKeys ?? []), ...(imported.geminiKeys ?? [])])]
    const rules = new Map()
    for (const rule of [...(current.dictionary ?? []), ...(imported.dictionary ?? [])])
        if (rule?.from) rules.set(rule.from, rule)
    merged.dictionary = [...rules.values()]
    return merged
}

/**
 * Khôi phục từ tệp sao lưu (ZIP) và gộp với dữ liệu đang có.
 * Sách trùng nhau giữ tiến độ của lần đọc gần nhất.
 */
export const restoreBackup = async (file, { onProgress } = {}) => {
    const loader = await makeZipLoader(file)
    const manifestText = await loader.loadText('backup.json')
    if (!manifestText) throw new Error('Đây không phải tệp sao lưu của Thư Phòng')
    let manifest
    try { manifest = JSON.parse(manifestText) } catch { throw new Error('Tệp sao lưu bị hỏng') }
    if (manifest.app !== APP_ID) throw new Error('Đây không phải tệp sao lưu của Thư Phòng')
    if (manifest.version > FORMAT_VERSION)
        throw new Error('Tệp sao lưu được tạo bằng phiên bản mới hơn. Hãy cập nhật ứng dụng.')

    const summary = { added: 0, updated: 0, missing: 0, settings: false }
    if (manifest.settings) {
        replaceSettings(mergeSettings(manifest.settings))
        summary.settings = true
    }

    const local = await db.listBooks()
    const byFingerprint = new Map(local.map(b => [b.fingerprint, b]))
    const books = manifest.books ?? []
    let n = 0
    for (const record of books) {
        onProgress?.(n++, books.length)
        const existing = byFingerprint.get(record.fingerprint)
        if (existing) {
            const newer = (record.lastOpenedAt ?? 0) > (existing.lastOpenedAt ?? 0)
            const patch = { favorite: Boolean(existing.favorite || record.favorite) }
            if (newer) Object.assign(patch, {
                progress: record.progress, location: record.location, chapter: record.chapter,
                status: record.status, lastOpenedAt: record.lastOpenedAt,
            })
            await db.updateBook(existing.id, patch)
            summary.updated++
            continue
        }
        const path = `books/${record.id}/${safeName(record.fileName)}`
        const blob = loader.has(path) ? await loader.loadBlob(path) : null
        if (!blob) { summary.missing++; continue }
        const coverBlob = loader.has(`covers/${record.id}.jpg`)
            ? await loader.loadBlob(`covers/${record.id}.jpg`) : null
        const cover = coverBlob ? { data: await coverBlob.arrayBuffer(), type: 'image/jpeg' } : null
        await db.addBook({ ...record, hasCover: Boolean(cover) }, await blob.arrayBuffer(), cover)
        summary.added++
    }
    onProgress?.(books.length, books.length)
    return summary
}
