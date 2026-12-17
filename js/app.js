// Điểm khởi động: nạp cài đặt, dựng thư viện và trình đọc, đăng ký service worker.
import './polyfills.js'
import * as db from './db.js'
import { loadSettings, settings, setSettings } from './settings.js'
import { Library } from './library.js'
import { Reader } from './reader.js'
import { toast, alertDialog } from './ui.js'

const libraryEl = document.getElementById('library')
const readerEl = document.getElementById('reader')
const themeMeta = document.querySelector('meta[name="theme-color"]')

const chromeColor = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()

let library, reader

const showLibrary = async () => {
    readerEl.hidden = true
    libraryEl.hidden = false
    themeMeta?.setAttribute('content', chromeColor())
    await library.refresh()
}

const openBook = async id => {
    const record = await db.getBook(id)
    if (!record) return toast('Không tìm thấy sách')
    libraryEl.hidden = true
    readerEl.hidden = false
    await reader.open(record)
}

const openSettings = async () => {
    const { openSettingsPanel } = await import('./settings-panel.js')
    openSettingsPanel({ onDataChanged: () => library.refresh() })
}

const registerServiceWorker = async () => {
    if (!('serviceWorker' in navigator)) return
    if (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) return
    try {
        await navigator.serviceWorker.register('sw.js')
    } catch (e) {
        console.warn('Không đăng ký được service worker', e)
    }
}

const main = async () => {
    try {
        await db.openDB()
    } catch (e) {
        console.error(e)
        await alertDialog({
            title: 'Không mở được bộ nhớ của ứng dụng',
            message: 'Trình duyệt đang chặn lưu trữ (thường gặp ở chế độ Duyệt riêng tư). Hãy mở bằng Safari ở chế độ thường rồi thêm vào Màn hình chính.',
        })
    }
    await loadSettings()
    reader = new Reader(readerEl, { onClose: showLibrary })
    library = new Library(libraryEl, { onOpen: openBook, onSettings: openSettings })
    await showLibrary()
    db.requestPersistence()
    registerServiceWorker()
    // Dùng cho kiểm thử tự động
    globalThis.thuPhong = { library, reader, db, settings, setSettings }
}

main().catch(e => {
    console.error(e)
    document.body.append(Object.assign(document.createElement('p'), {
        textContent: `Lỗi khởi động: ${e?.message ?? e}`,
        style: 'padding:2rem',
    }))
})
