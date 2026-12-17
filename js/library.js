// Màn hình thư viện: kệ sách, lọc, sắp xếp, nhập và quản lý sách.
import * as db from './db.js'
import { settings, setSettings } from './settings.js'
import { importFiles, loadBookFile } from './importer.js'
import { FORMAT_LABELS } from './formats/open.js'
import {
    h, icon, iconButton, toast, openSheet, confirmDialog, promptDialog, alertDialog,
    formatPercent, formatBytes, hashHue,
} from './ui.js'

const FILTERS = [
    { id: 'all', label: 'Tất cả' },
    { id: 'reading', label: 'Đang đọc' },
    { id: 'new', label: 'Chưa đọc' },
    { id: 'done', label: 'Đã xong' },
    { id: 'favorite', label: 'Yêu thích' },
]

const SORTS = [
    { id: 'recent', label: 'Mở gần đây' },
    { id: 'added', label: 'Mới thêm' },
    { id: 'title', label: 'Tên A → Z' },
    { id: 'author', label: 'Tác giả' },
]

const collator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true })

export class Library {
    #root
    #books = []
    #coverURLs = new Map()
    #query = ''
    #onOpen
    #onSettings
    #fileInput
    #listEl
    #heroEl
    #filterEl
    #countEl
    #busyEl

    constructor(root, { onOpen, onSettings }) {
        this.#root = root
        this.#onOpen = onOpen
        this.#onSettings = onSettings
        this.#build()
    }

    #build() {
        this.#fileInput = h('input', { type: 'file', multiple: true, hidden: true, id: 'file-input' })
        this.#fileInput.addEventListener('change', async () => {
            const files = [...this.#fileInput.files]
            this.#fileInput.value = ''
            if (files.length) await this.importFiles(files)
        })

        const searchInput = h('input', {
            type: 'search', placeholder: 'Tìm theo tên sách, tác giả',
            'aria-label': 'Tìm sách', autocomplete: 'off', enterkeyhint: 'search',
        })
        searchInput.addEventListener('input', () => {
            this.#query = searchInput.value.trim()
            this.#renderList()
        })

        const sortSelect = h('select', { 'aria-label': 'Sắp xếp' },
            SORTS.map(s => h('option', { value: s.id, selected: s.id === settings().librarySort }, s.label)))
        sortSelect.addEventListener('change', () => {
            setSettings({ librarySort: sortSelect.value })
            this.#renderList()
        })

        const layoutButton = iconButton(
            settings().libraryLayout === 'grid' ? 'list' : 'grid', 'Đổi kiểu hiển thị', () => {
                const next = settings().libraryLayout === 'grid' ? 'list' : 'grid'
                setSettings({ libraryLayout: next })
                layoutButton.replaceChildren(icon(next === 'grid' ? 'list' : 'grid'))
                this.#renderList()
            })

        this.#heroEl = h('section', { class: 'hero', hidden: true })
        this.#filterEl = h('div', { class: 'chips', role: 'tablist', 'aria-label': 'Lọc sách' })
        this.#countEl = h('span', { class: 'count' })
        this.#listEl = h('div', { class: 'books' })
        this.#busyEl = h('div', { class: 'import-progress', hidden: true })

        // Mẹo cài đặt: chỉ hiện trên iPhone/iPad khi đang mở bằng Safari (chưa cài lên Màn hình chính)
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
            || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
        const standalone = navigator.standalone === true
            || globalThis.matchMedia?.('(display-mode: standalone)').matches
        let dismissed = false
        try { dismissed = localStorage.getItem('thu-phong:install-tip') === '1' } catch { /* bỏ qua */ }
        const tip = isIOS && !standalone && !dismissed ? h('div', { class: 'note install-tip' },
            h('span', {}, 'Để dùng như một ứng dụng: bấm nút Chia sẻ của Safari rồi chọn "Thêm vào Màn hình chính".'),
            iconButton('close', 'Ẩn mẹo này', () => {
                tip.remove()
                try { localStorage.setItem('thu-phong:install-tip', '1') } catch { /* bỏ qua */ }
            }, { class: 'icon-btn small' })) : null

        this.#root.replaceChildren(
            h('header', { class: 'lib-head' },
                h('div', { class: 'lib-title' },
                    h('h1', {}, 'Thư Phòng'),
                    h('div', { class: 'lib-actions' },
                        iconButton('gear', 'Cài đặt', () => this.#onSettings()),
                        h('button', { class: 'btn primary add-btn', type: 'button', onClick: () => this.pickFiles() },
                            icon('plus'), h('span', {}, 'Thêm sách')))),
                h('label', { class: 'search' }, icon('search'), searchInput)),
            tip,
            this.#busyEl,
            this.#heroEl,
            h('div', { class: 'lib-tools' },
                this.#filterEl,
                h('div', { class: 'lib-sort' }, this.#countEl, sortSelect, layoutButton)),
            this.#listEl,
            this.#fileInput)

        // Kéo thả tệp trên máy tính
        this.#root.addEventListener('dragover', e => { e.preventDefault() })
        this.#root.addEventListener('drop', async e => {
            e.preventDefault()
            const files = [...(e.dataTransfer?.files ?? [])]
            if (files.length) await this.importFiles(files)
        })
    }

    pickFiles() {
        this.#fileInput.click()
    }

    async importFiles(files) {
        this.#busyEl.hidden = false
        const result = await importFiles(files, (doneCount, total, name) => {
            this.#busyEl.textContent = doneCount < total
                ? `Đang nhập ${doneCount + 1}/${total}: ${name}`
                : 'Hoàn tất'
        })
        this.#busyEl.hidden = true
        await this.refresh()

        const parts = []
        if (result.added.length) parts.push(`Đã thêm ${result.added.length} cuốn`)
        if (result.duplicates.length) parts.push(`${result.duplicates.length} cuốn đã có sẵn`)
        if (result.failed.length) parts.push(`${result.failed.length} tệp lỗi`)
        if (result.failed.length) {
            await alertDialog({
                title: parts.join(' · '),
                message: result.failed.map(f => `${f.name}: ${f.reason}`).join('\n'),
            })
        } else if (parts.length) toast(parts.join(' · '))
        return result
    }

    async refresh() {
        this.#books = await db.listBooks()
        this.#renderFilters()
        await this.#renderHero()
        await this.#renderList()
    }

    async #coverURL(book) {
        if (!book.hasCover) return null
        if (this.#coverURLs.has(book.id)) return this.#coverURLs.get(book.id)
        const cover = await db.getCover(book.id)
        if (!cover) return null
        const url = URL.createObjectURL(new Blob([cover.data], { type: cover.type }))
        this.#coverURLs.set(book.id, url)
        return url
    }

    dropCover(id) {
        const url = this.#coverURLs.get(id)
        if (url) URL.revokeObjectURL(url)
        this.#coverURLs.delete(id)
    }

    async #coverEl(book) {
        const url = await this.#coverURL(book)
        if (url) return h('div', { class: 'cover' },
            h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' }))
        // Bìa tự vẽ cho sách không có ảnh bìa
        return h('div', { class: 'cover generated', style: { '--hue': hashHue(book.title) } },
            h('span', { class: 'g-title' }, book.title),
            book.author ? h('span', { class: 'g-author' }, book.author) : null)
    }

    #renderFilters() {
        const current = settings().libraryFilter
        this.#filterEl.replaceChildren(...FILTERS.map(f => h('button', {
            type: 'button', role: 'tab',
            class: `chip ${f.id === current ? 'on' : ''}`,
            'aria-selected': String(f.id === current),
            onClick: () => {
                setSettings({ libraryFilter: f.id })
                this.#renderFilters()
                this.#renderList()
            },
        }, f.label)))
    }

    #visibleBooks() {
        const { libraryFilter: filter, librarySort: sort } = settings()
        const q = this.#query.toLocaleLowerCase('vi')
        const list = this.#books.filter(b => {
            if (filter === 'favorite' && !b.favorite) return false
            if (filter === 'reading' && b.status !== 'reading') return false
            if (filter === 'new' && b.status !== 'new') return false
            if (filter === 'done' && b.status !== 'done') return false
            if (q && !`${b.title} ${b.author}`.toLocaleLowerCase('vi').includes(q)) return false
            return true
        })
        const by = {
            recent: (a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt),
            added: (a, b) => b.addedAt - a.addedAt,
            title: (a, b) => collator.compare(a.title, b.title),
            author: (a, b) => collator.compare(a.author || '\uffff', b.author || '\uffff')
                || collator.compare(a.title, b.title),
        }
        return list.sort(by[sort] ?? by.recent)
    }

    async #renderHero() {
        const last = this.#books
            .filter(b => b.lastOpenedAt && b.status !== 'done')
            .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0]
        if (!last) {
            this.#heroEl.hidden = true
            return
        }
        this.#heroEl.hidden = false
        this.#heroEl.replaceChildren(
            h('button', { class: 'hero-card', type: 'button', onClick: () => this.#onOpen(last.id) },
                await this.#coverEl(last),
                h('div', { class: 'hero-text' },
                    h('small', {}, 'Đọc tiếp'),
                    h('strong', {}, last.title),
                    last.author ? h('span', { class: 'muted' }, last.author) : null,
                    h('div', { class: 'progress' }, h('i', { style: { width: formatPercent(last.progress) } })),
                    h('span', { class: 'muted' },
                        `${formatPercent(last.progress)}${last.chapter ? ` · ${last.chapter}` : ''}`))))
    }

    async #renderList() {
        const books = this.#visibleBooks()
        const layout = settings().libraryLayout
        this.#listEl.className = `books ${layout}`
        this.#countEl.textContent = this.#books.length ? `${books.length} cuốn` : ''

        if (!this.#books.length) {
            this.#listEl.className = 'books empty'
            this.#listEl.replaceChildren(h('div', { class: 'empty-state' },
                icon('book'),
                h('h2', {}, 'Kệ sách đang trống'),
                h('p', {}, 'Thêm sách từ ứng dụng Tệp của iPhone: trong máy, iCloud Drive hoặc Google Drive. Hỗ trợ EPUB, PDF, MOBI, AZW3, PRC, FB2, DOCX, TXT và truyện tranh CBZ/ZIP.'),
                h('button', { class: 'btn primary', type: 'button', onClick: () => this.pickFiles() },
                    icon('plus'), h('span', {}, 'Chọn sách'))))
            return
        }
        if (!books.length) {
            this.#listEl.className = 'books empty'
            this.#listEl.replaceChildren(h('div', { class: 'empty-state small' },
                h('p', {}, this.#query ? 'Không tìm thấy sách phù hợp.' : 'Chưa có sách trong mục này.')))
            return
        }

        const items = await Promise.all(books.map(async book => {
            const badge = book.status === 'done' ? 'Xong'
                : book.progress > 0.005 ? formatPercent(book.progress) : null
            const open = () => this.#onOpen(book.id)
            const menu = e => { e.preventDefault(); e.stopPropagation(); this.#bookMenu(book) }
            const card = h('article', { class: 'book', dataset: { id: book.id } },
                h('button', { class: 'book-open', type: 'button', 'aria-label': `Đọc ${book.title}`, onClick: open },
                    await this.#coverEl(book),
                    badge ? h('span', { class: 'badge' }, badge) : null,
                    book.favorite ? h('span', { class: 'fav', 'aria-label': 'Yêu thích' }, icon('heart')) : null),
                h('div', { class: 'book-info' },
                    h('div', { class: 'book-text', onClick: open },
                        h('strong', {}, book.title),
                        h('span', { class: 'muted' }, layout === 'list'
                            ? [book.author, FORMAT_LABELS[book.format], formatBytes(book.size)].filter(Boolean).join(' · ')
                            : (book.author || FORMAT_LABELS[book.format]))),
                    iconButton('more', `Tuỳ chọn cho ${book.title}`, menu, { class: 'icon-btn small' })))
            card.addEventListener('contextmenu', menu)
            return card
        }))
        this.#listEl.replaceChildren(...items)
    }

    #bookMenu(book) {
        const item = (iconName, label, action, danger) => h('button', {
            type: 'button', class: `menu-item ${danger ? 'danger' : ''}`,
            onClick: async () => { sheet.close(); await action() },
        }, icon(iconName), h('span', {}, label))

        const setStatus = status => async () => {
            await db.updateBook(book.id, { status, ...(status === 'new' ? { progress: 0, location: null } : {}) })
            await this.refresh()
        }

        const sheet = openSheet({
            title: book.title,
            className: 'menu-sheet',
            content: h('div', { class: 'menu' },
                h('p', { class: 'muted menu-meta' },
                    [book.author, FORMAT_LABELS[book.format], formatBytes(book.size)].filter(Boolean).join(' · ')),
                item('book', 'Đọc', () => this.#onOpen(book.id)),
                item('heart', book.favorite ? 'Bỏ yêu thích' : 'Đánh dấu yêu thích', async () => {
                    await db.updateBook(book.id, { favorite: !book.favorite })
                    await this.refresh()
                }),
                book.status !== 'done' ? item('check', 'Đánh dấu đã đọc xong', setStatus('done')) : null,
                book.status !== 'new' ? item('back', 'Đặt lại thành chưa đọc', setStatus('new')) : null,
                item('upload', 'Lưu tệp sách ra Tệp, Google Drive', async () => {
                    try {
                        const { deliverFile } = await import('./backup.js')
                        const how = await deliverFile(await loadBookFile(book))
                        if (how === 'downloaded') toast('Đã tải tệp sách xuống')
                    } catch (e) {
                        console.error(e)
                        await alertDialog({ title: 'Không xuất được tệp sách', message: e?.message ?? String(e) })
                    }
                }),
                item('edit', 'Sửa tên sách, tác giả', async () => {
                    const value = await promptDialog({
                        title: 'Sửa thông tin sách',
                        fields: [
                            { name: 'title', label: 'Tên sách', value: book.title },
                            { name: 'author', label: 'Tác giả', value: book.author },
                        ],
                    })
                    if (!value || !value.title) return
                    await db.updateBook(book.id, value)
                    await this.refresh()
                }),
                item('trash', 'Xoá khỏi thư viện', async () => {
                    const ok = await confirmDialog({
                        title: 'Xoá sách này?',
                        message: `"${book.title}" cùng tiến độ đọc sẽ bị xoá khỏi ứng dụng. Tệp gốc trong ứng dụng Tệp không bị ảnh hưởng.`,
                        okLabel: 'Xoá', danger: true,
                    })
                    if (!ok) return
                    await db.deleteBook(book.id)
                    this.dropCover(book.id)
                    await this.refresh()
                    toast('Đã xoá sách')
                }, true)),
        })
    }
}
