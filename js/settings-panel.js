// Bảng cài đặt chung: giọng đọc AI, từ điển, sao lưu/khôi phục, bộ nhớ, hướng dẫn cài đặt.
import * as db from './db.js'
import { settings, setSettings } from './settings.js'
import {
    h, icon, toast, openSheet, confirmDialog, alertDialog, toggle, row, formatBytes,
} from './ui.js'

const APP_VERSION = '1.0.1'

const isStandalone = () => globalThis.matchMedia?.('(display-mode: standalone)').matches
    || navigator.standalone === true

export const openSettingsPanel = ({ onDataChanged }) => {
    const s = settings()

    // ----- Giọng đọc -----
    const keyCount = h('span', {})
    const renderKeyCount = () => {
        const n = settings().geminiKeys?.length ?? 0
        keyCount.textContent = n ? `Đã lưu ${n} khoá` : 'Chưa có khoá'
    }
    renderKeyCount()
    const voiceSection = h('section', {},
        h('h3', {}, 'Nghe truyện giọng AI'),
        h('p', { class: 'help' }, 'Giọng AI dùng Gemini của Google với khoá API miễn phí của riêng bạn. Không có khoá, app dùng giọng đọc có sẵn của máy.'),
        row(keyCount, h('button', {
            type: 'button', class: 'btn',
            onClick: async () => (await import('./tts/panel.js')).openKeysSheet(renderKeyCount),
        }, icon('key'), h('span', {}, 'Khoá API'))),
        row('Từ điển thay thế', h('button', {
            type: 'button', class: 'btn',
            onClick: async () => (await import('./tts/panel.js')).openDictionarySheet(),
        }, icon('edit'), h('span', {}, 'Mở'))))

    // ----- Sao lưu -----
    let includeBooks = false, includeKeys = false
    const backupStatus = h('p', { class: 'help', role: 'status' })
    const restoreInput = h('input', { type: 'file', hidden: true, id: 'restore-input' })
    restoreInput.addEventListener('change', async () => {
        const file = restoreInput.files[0]
        restoreInput.value = ''
        if (!file) return
        try {
            backupStatus.textContent = 'Đang khôi phục…'
            const { restoreBackup } = await import('./backup.js')
            const r = await restoreBackup(file, {
                onProgress: (n, total) => { backupStatus.textContent = `Đang khôi phục ${n}/${total}…` },
            })
            backupStatus.textContent = ''
            await onDataChanged?.()
            await alertDialog({
                title: 'Đã khôi phục',
                message: [
                    `Thêm mới ${r.added} cuốn, cập nhật tiến độ ${r.updated} cuốn.`,
                    r.missing ? `${r.missing} cuốn có trong bản sao lưu nhưng không kèm tệp sách: hãy thêm lại tệp, tiến độ sẽ được giữ khi khôi phục lần nữa.` : '',
                ].filter(Boolean).join('\n'),
            })
        } catch (e) {
            console.error(e)
            backupStatus.textContent = ''
            await alertDialog({ title: 'Không khôi phục được', message: e?.message ?? String(e) })
        }
    })
    const backupButton = h('button', {
        type: 'button', class: 'btn primary',
        onClick: async () => {
            backupButton.disabled = true
            try {
                backupStatus.textContent = 'Đang tạo tệp sao lưu…'
                const { createBackup, deliverFile } = await import('./backup.js')
                const file = await createBackup({
                    includeBooks, includeKeys,
                    onProgress: (n, total) => { backupStatus.textContent = `Đang gói ${n}/${total} cuốn…` },
                })
                backupStatus.textContent = `Tệp sao lưu: ${file.name} (${formatBytes(file.size)})`
                const how = await deliverFile(file)
                if (how === 'downloaded') toast('Đã tải tệp sao lưu xuống')
            } catch (e) {
                console.error(e)
                backupStatus.textContent = ''
                await alertDialog({ title: 'Không sao lưu được', message: e?.message ?? String(e) })
            } finally {
                backupButton.disabled = false
            }
        },
    }, icon('download'), h('span', {}, 'Tạo bản sao lưu'))
    const backupSection = h('section', {},
        h('h3', {}, 'Sao lưu và khôi phục'),
        h('p', { class: 'help' }, 'Bản sao lưu là một tệp ZIP chứa tiến độ đọc, cài đặt, từ điển và ảnh bìa. Lưu tệp vào iCloud Drive hoặc Google Drive qua ứng dụng Tệp để chuyển sang máy khác.'),
        row('Kèm cả tệp sách', toggle(false, v => { includeBooks = v }, 'Kèm tệp sách'), 'Tệp sẽ lớn hơn nhiều'),
        row('Kèm khoá API', toggle(false, v => { includeKeys = v }, 'Kèm khoá API'), 'Chỉ bật khi tự giữ tệp'),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            backupButton,
            h('button', { type: 'button', class: 'btn', onClick: () => restoreInput.click() },
                icon('upload'), h('span', {}, 'Khôi phục từ tệp'))),
        backupStatus, restoreInput)

    // ----- Bộ nhớ -----
    const storageInfo = h('p', { class: 'help' }, 'Đang tính…')
    const refreshStorage = async () => {
        const [{ usage, quota }, audio, books] = await Promise.all([
            db.estimateStorage(), db.audioUsage().catch(() => ({ bytes: 0, count: 0 })), db.listBooks(),
        ])
        const bookBytes = books.reduce((n, b) => n + (b.size ?? 0), 0)
        storageInfo.textContent = [
            `${books.length} cuốn sách (${formatBytes(bookBytes)})`,
            `âm thanh đã tạo ${formatBytes(audio.bytes)}`,
            usage != null ? `tổng đang dùng ${formatBytes(usage)}${quota ? ` trên ${formatBytes(quota)}` : ''}` : '',
        ].filter(Boolean).join(' · ')
    }
    refreshStorage()
    const cacheSelect = h('select', { 'aria-label': 'Dung lượng lưu âm thanh' },
        [0, 100, 200, 500, 1000].map(mb => h('option', { value: mb, selected: mb === s.audioCacheMB },
            mb ? `${mb} MB` : 'Không lưu')))
    cacheSelect.addEventListener('change', () => setSettings({ audioCacheMB: Number(cacheSelect.value) }))
    const storageSection = h('section', {},
        h('h3', {}, 'Bộ nhớ'),
        storageInfo,
        row('Lưu lại âm thanh đã tạo', cacheSelect, 'Nghe lại không tốn lượt gọi'),
        h('button', {
            type: 'button', class: 'btn',
            onClick: async () => {
                const ok = await confirmDialog({
                    title: 'Xoá âm thanh đã tạo?',
                    message: 'Sách và tiến độ đọc không bị ảnh hưởng.', okLabel: 'Xoá', danger: true,
                })
                if (!ok) return
                await db.clear('audio')
                await refreshStorage()
                toast('Đã xoá âm thanh đã lưu')
            },
        }, icon('trash'), h('span', {}, 'Xoá âm thanh đã lưu')))

    // ----- Cài lên Màn hình chính -----
    const installSection = isStandalone() ? null : h('section', {},
        h('h3', {}, 'Cài lên iPhone, iPad'),
        h('ol', { class: 'steps' },
            h('li', {}, 'Mở trang này bằng Safari.'),
            h('li', {}, 'Bấm nút Chia sẻ (hình vuông có mũi tên lên).'),
            h('li', {}, 'Chọn "Thêm vào Màn hình chính" rồi bấm Thêm.')),
        h('p', { class: 'help' }, 'Sau khi cài, app mở toàn màn hình, dùng được khi không có mạng và dữ liệu không bị Safari tự dọn.'))

    // ----- Giới thiệu -----
    const aboutSection = h('section', {},
        h('h3', {}, 'Giới thiệu'),
        h('p', { class: 'help' },
            `Thư Phòng ${APP_VERSION}. Sách và tiến độ đọc chỉ lưu trên thiết bị này; app không có máy chủ, không quảng cáo, không theo dõi.`),
        h('p', { class: 'help' },
            'Dùng các thư viện mã nguồn mở: foliate-js (MIT), PDF.js (Apache 2.0), zip.js (BSD), fflate (MIT); phông Literata, Lora, Be Vietnam Pro, Nunito (SIL OFL).'))

    openSheet({
        title: 'Cài đặt',
        className: 'tall',
        content: h('div', { class: 'form' }, voiceSection, backupSection, storageSection, installSection, aboutSection),
    })
}
