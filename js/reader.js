// Màn hình đọc sách: hiển thị, lật trang, mục lục, giao diện chữ và lưu tiến độ.
import '../vendor/foliate-js/view.js'
import { Overlayer } from '../vendor/foliate-js/overlayer.js'
import * as db from './db.js'
import { settings, setSettings, onSettings, themeOf, fontOf, THEMES, FONTS } from './settings.js'
import { openBook } from './formats/open.js'
import { loadBookFile, friendlyError } from './importer.js'
import { applyToDocument } from './tts/dictionary.js'
import {
    h, icon, iconButton, toast, openSheet, closeAllSheets, hasOpenSheet, alertDialog,
    segmented, toggle, row, stepper, debounce, formatPercent,
} from './ui.js'

// Khai báo phông chữ được chèn vào từng chương (chạy trong khung riêng)
let fontFaceCSS
const loadFontFaces = async () => {
    if (fontFaceCSS != null) return fontFaceCSS
    try {
        const base = new URL('../fonts/', import.meta.url)
        const css = await (await fetch(new URL('fonts.css', base))).text()
        fontFaceCSS = css.replace(/url\((?!['"]?(?:data|https?|blob):)['"]?([^'")]+)['"]?\)/g,
            (_, path) => `url("${new URL(path, base)}")`)
    } catch (e) {
        console.warn('Không nạp được phông chữ', e)
        fontFaceCSS = ''
    }
    return fontFaceCSS
}

const bookCSS = s => {
    const theme = themeOf(s.theme)
    const font = fontOf(s.font)
    const forceColors = theme.id !== 'paper'
    return `
    @namespace epub "http://www.idpf.org/2007/ops";
    html {
        color-scheme: ${theme.dark ? 'dark' : 'light'};
        font-size: ${s.fontSize}px !important;
        -webkit-text-size-adjust: 100% !important;
        text-size-adjust: 100% !important;
    }
    html, body {
        background: ${theme.bg} !important;
        color: ${theme.fg} !important;
    }
    body {
        font-size: 1rem !important;
        ${font.css ? `font-family: ${font.css} !important;` : ''}
    }
    ${font.css ? `p, div, li, blockquote, dd, dt, td, th, span, a, em, i, b, strong, h1, h2, h3, h4, h5, h6 {
        font-family: inherit !important;
    }` : ''}
    p, div, li, blockquote, dd { font-size: 1em !important; }
    ${forceColors ? `
    body * {
        color: inherit !important;
        background-color: transparent !important;
        border-color: currentColor !important;
    }` : ''}
    a:any-link { color: ${theme.link} !important; }
    p, li, blockquote, dd {
        line-height: ${s.lineHeight} !important;
        text-align: ${s.justify ? 'justify' : 'start'};
        -webkit-hyphens: ${s.hyphenate ? 'auto' : 'manual'};
        hyphens: ${s.hyphenate ? 'auto' : 'manual'};
        widows: 2;
        orphans: 2;
    }
    [align="left"] { text-align: left; }
    [align="right"] { text-align: right; }
    [align="center"] { text-align: center; }
    pre { white-space: pre-wrap !important; }
    img, svg { max-width: 100% !important; ${theme.dark ? 'filter: brightness(0.85);' : ''} }
    aside[epub|type~="endnote"], aside[epub|type~="footnote"],
    aside[epub|type~="note"], aside[epub|type~="rearnote"] { display: none; }
    ::selection { background: ${theme.dark ? 'rgba(120,160,255,.45)' : 'rgba(60,120,255,.28)'}; }
    `
}

const flattenTOC = (items, depth = 0, out = []) => {
    for (const item of items ?? []) {
        out.push({ item, depth })
        if (item.subitems?.length) flattenTOC(item.subitems, depth + 1, out)
    }
    return out
}

export class Reader {
    #root
    #onClose
    #stage
    #top
    #bottom
    #loading
    #titleEl
    #chapterEl
    #slider
    #percentEl
    #miniPlayer
    #barsVisible = true
    #unsubscribe
    #save
    #lastHighlight
    #narratorPromise
    record = null
    view = null
    book = null
    format = null
    location = null

    constructor(root, { onClose }) {
        this.#root = root
        this.#onClose = onClose
        this.#build()
    }

    get isFixed() { return Boolean(this.view?.isFixedLayout) }
    get isOpen() { return Boolean(this.view) }

    #build() {
        this.#stage = h('div', { class: 'reader-stage' })
        this.#titleEl = h('strong', {})
        this.#chapterEl = h('span', {})
        this.#top = h('header', { class: 'reader-bar reader-top' },
            iconButton('back', 'Về thư viện', () => this.close()),
            h('div', { class: 'reader-title' }, this.#titleEl, this.#chapterEl),
            iconButton('toc', 'Mục lục', () => this.#openTOC()),
            iconButton('type', 'Giao diện đọc', () => this.#openAppearance()),
            iconButton('headphones', 'Nghe đọc', () => this.#openNarrator(), { id: 'tts-button' }))

        this.#slider = h('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Vị trí trong sách' })
        this.#percentEl = h('output', {}, '0%')
        this.#slider.addEventListener('input', () => {
            this.#percentEl.textContent = this.#positionLabel(this.#slider.value / 1000)
        })
        this.#slider.addEventListener('change', () => {
            this.#goToFraction(this.#slider.value / 1000)
        })
        this.#bottom = h('footer', { class: 'reader-bar reader-bottom' },
            iconButton('prev', 'Chương trước', () => this.#adjacentSection(-1), { class: 'icon-btn small' }),
            this.#slider,
            iconButton('next', 'Chương sau', () => this.#adjacentSection(1), { class: 'icon-btn small' }),
            this.#percentEl)

        this.#miniPlayer = h('div', { class: 'mini-player', hidden: true })
        this.#loading = h('div', { class: 'reader-loading' }, h('span', { class: 'spinner' }), h('span', {}, 'Đang mở sách…'))
        this.#root.replaceChildren(this.#stage, this.#top, this.#bottom, this.#miniPlayer, this.#loading)

        addEventListener('keydown', e => {
            if (!this.isOpen || hasOpenSheet()) return
            if (e.target.matches?.('input, textarea, select')) return
            if (e.key === 'ArrowLeft' || e.key === 'PageUp') this.prev()
            else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') this.next()
            else if (e.key === 'Escape') this.close()
        })
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this.#save?.flush()
        })
        addEventListener('pagehide', () => this.#save?.flush())
    }

    get miniPlayerEl() { return this.#miniPlayer }

    // ---------- Mở / đóng ----------

    async open(record) {
        if (this.view) await this.close({ silent: true })
        this.record = record
        this.#loading.hidden = false
        this.#titleEl.textContent = record.title
        this.#chapterEl.textContent = ''
        this.#setBars(true)
        try {
            const file = await loadBookFile(record)
            const [{ book, format }] = await Promise.all([openBook(file), loadFontFaces()])
            this.book = book
            this.format = format

            const view = document.createElement('foliate-view')
            this.view = view
            this.#stage.replaceChildren(view)
            await view.open(book)
            view.addEventListener('load', e => this.#onLoad(e.detail))
            view.addEventListener('relocate', e => this.#onRelocate(e.detail))
            view.addEventListener('draw-annotation', e => {
                const { draw } = e.detail
                draw(Overlayer.highlight, { color: themeOf(settings().theme).dark ? '#7fb2ff' : '#ffb300' })
            })
            // Bấm vào lề (ngoài nội dung chương)
            view.addEventListener('click', e => this.#handleTap(e.clientX))

            this.#root.classList.toggle('fixed', this.isFixed)
            this.#save = debounce(() => this.#persist(), 700)
            this.applyAppearance()
            this.#unsubscribe = onSettings((_, patch) => {
                const keys = Object.keys(patch)
                const visual = ['theme', 'font', 'fontSize', 'lineHeight', 'margin', 'justify',
                    'hyphenate', 'flow', 'animated', 'fixedZoom', 'invertFixed']
                if (keys.some(k => visual.includes(k))) this.applyAppearance()
            })

            if (record.location) await view.init({ lastLocation: record.location })
            else await view.renderer.next()

            await db.updateBook(record.id, {
                lastOpenedAt: Date.now(),
                status: record.status === 'done' ? 'done' : 'reading',
            })
            this.#loading.hidden = true
            setTimeout(() => { if (this.view === view && !hasOpenSheet()) this.#setBars(false) }, 2200)
        } catch (e) {
            console.error(e)
            this.#loading.hidden = true
            await alertDialog({
                title: 'Không mở được sách',
                message: friendlyError(e),
            })
            await this.close({ silent: true })
        }
    }

    async close({ silent = false } = {}) {
        closeAllSheets()
        const narrator = await this.#narratorPromise?.catch(() => null)
        narrator?.stop()
        this.#save?.flush()
        this.#unsubscribe?.()
        this.#unsubscribe = null
        try { this.view?.close() } catch (e) { console.warn(e) }
        this.view?.remove()
        try { this.book?.destroy?.() } catch { /* bỏ qua */ }
        this.view = null
        this.book = null
        this.location = null
        this.#lastHighlight = null
        this.#narratorPromise = null
        this.#miniPlayer.hidden = true
        this.#stage.replaceChildren()
        if (!silent) this.#onClose()
        else if (!this.record) this.#onClose()
    }

    // ---------- Giao diện chữ, màu ----------

    applyAppearance() {
        const s = settings()
        const theme = themeOf(s.theme)
        const style = this.#root.style
        style.setProperty('--reader-bg', theme.bg)
        style.setProperty('--reader-fg', theme.fg)
        style.setProperty('--reader-link', theme.link)
        this.#root.dataset.dark = String(theme.dark)
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg)

        const renderer = this.view?.renderer
        if (!renderer) return
        if (this.isFixed) {
            renderer.setAttribute('zoom', s.fixedZoom)
            this.#root.classList.toggle('invert', Boolean(s.invertFixed) && this.format === 'pdf')
        } else {
            renderer.setAttribute('flow', s.flow)
            renderer.setAttribute('gap', `${s.margin * 2}%`)
            renderer.setAttribute('margin', '40px')
            renderer.setAttribute('max-inline-size', '720px')
            renderer.setAttribute('max-column-count', '2')
            if (s.animated) renderer.setAttribute('animated', '')
            else renderer.removeAttribute('animated')
            renderer.setStyles?.([fontFaceCSS ?? '', bookCSS(s)])
        }
    }

    // ---------- Sự kiện từ trình hiển thị ----------

    #onLoad({ doc }) {
        // Luật từ điển áp cho cả phần đọc: thay chữ ngay trên trang
        if (!this.isFixed) applyToDocument(doc, settings().dictionary)
        doc.addEventListener('click', e => {
            if (e.defaultPrevented) return
            if (e.target.closest?.('a[href]')) return
            const selection = doc.getSelection?.()
            if (selection && selection.type === 'Range' && !selection.isCollapsed) return
            const frame = doc.defaultView?.frameElement
            if (!frame) return
            const rect = frame.getBoundingClientRect()
            const scale = frame.offsetWidth ? rect.width / frame.offsetWidth : 1
            this.#handleTap(rect.left + e.clientX * scale)
        })
        if (this.isFixed) {
            // Vuốt ngang để lật trang với sách dàn trang cố định (PDF, truyện tranh)
            let start = null
            doc.addEventListener('touchstart', e => {
                start = e.touches.length === 1
                    ? { x: e.touches[0].screenX, y: e.touches[0].screenY, t: Date.now() } : null
            }, { passive: true })
            doc.addEventListener('touchend', e => {
                if (!start) return
                const touch = e.changedTouches[0]
                const dx = touch.screenX - start.x
                const dy = touch.screenY - start.y
                const quick = Date.now() - start.t < 600
                start = null
                const host = this.view?.renderer
                const pannable = host && host.scrollWidth > host.clientWidth + 2
                if (quick && !pannable && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
                    dx < 0 ? this.next() : this.prev()
            }, { passive: true })
        }
    }

    #handleTap(clientX) {
        if (!this.view) return
        const ratio = clientX / innerWidth
        if (this.#barsVisible) return this.#setBars(false)
        const scrolled = !this.isFixed && settings().flow === 'scrolled'
        if (scrolled) return this.#setBars(true)
        if (ratio >= 0.3 && ratio <= 0.7) return this.#setBars(true)
        // Trình dàn trang tự căn lại trang ở khung hình kế tiếp sau mỗi lần chạm;
        // chờ nó xong rồi mới lật để hai chuyển động không giành nhau
        requestAnimationFrame(() => requestAnimationFrame(() =>
            ratio < 0.3 ? this.prev() : this.next()))
    }

    #setBars(visible) {
        this.#barsVisible = visible
        this.#root.classList.toggle('bars-hidden', !visible)
    }

    #positionLabel(fraction) {
        if (this.isFixed) {
            const total = this.book?.sections?.length ?? 1
            return `${Math.min(total, Math.floor(fraction * total) + 1)}/${total}`
        }
        return formatPercent(fraction)
    }

    #onRelocate(location) {
        this.location = location
        const total = this.book?.sections?.length ?? 1
        const index = location.section?.current ?? 0
        const fraction = this.isFixed ? (index + 1) / total : (location.fraction ?? 0)
        const chapter = location.tocItem?.label?.trim() ?? ''
        this.#chapterEl.textContent = chapter
        if (document.activeElement !== this.#slider)
            this.#slider.value = String(Math.round((this.isFixed ? index / Math.max(1, total - 1) : fraction) * 1000))
        this.#percentEl.textContent = this.isFixed ? `${index + 1}/${total}` : formatPercent(fraction)

        // Chân trang: phần trăm và tên chương
        const feet = this.view?.renderer?.feet
        if (feet?.length) {
            feet[0].textContent = chapter
            feet[feet.length - 1].textContent = feet.length > 1
                ? formatPercent(fraction) : `${formatPercent(fraction)}${chapter ? ` · ${chapter}` : ''}`
        }
        this.pending = { progress: fraction, location: location.cfi, chapter }
        this.#save?.()
        this.onRelocate?.(location)
    }

    async #persist() {
        if (!this.record || !this.pending) return
        const patch = { ...this.pending, lastOpenedAt: Date.now() }
        if (patch.progress >= 0.995) patch.status = 'done'
        this.pending = null
        try {
            const updated = await db.updateBook(this.record.id, patch)
            if (updated) this.record = updated
        } catch (e) {
            console.warn('Không lưu được tiến độ', e)
        }
    }

    // ---------- Điều hướng ----------

    async next() {
        try { await this.view?.next() } catch (e) { console.warn(e) }
    }

    async prev() {
        try { await this.view?.prev() } catch (e) { console.warn(e) }
    }

    async #goToFraction(fraction) {
        if (!this.view) return
        if (this.isFixed) {
            const total = this.book.sections.length
            await this.view.goTo(Math.min(total - 1, Math.round(fraction * (total - 1))))
        } else await this.view.goToFraction(fraction)
    }

    async #adjacentSection(direction) {
        if (!this.view) return
        const total = this.book.sections.length
        const current = this.location?.section?.current ?? 0
        let index = current + direction
        while (index >= 0 && index < total && this.book.sections[index].linear === 'no') index += direction
        if (index < 0 || index >= total) return toast(direction > 0 ? 'Đã ở chương cuối' : 'Đã ở chương đầu')
        await this.view.goTo(index)
    }

    // ---------- Mục lục ----------

    #openTOC() {
        const entries = flattenTOC(this.book?.toc)
        const currentItem = this.location?.tocItem
        let content
        if (!entries.length) {
            content = h('p', { class: 'muted pad' }, 'Sách này không có mục lục.')
        } else {
            content = h('nav', { class: 'toc', 'aria-label': 'Mục lục' }, entries.map(({ item, depth }) => {
                const current = currentItem && (item === currentItem || item.id === currentItem.id)
                return h('button', {
                    type: 'button',
                    class: `toc-item ${current ? 'current' : ''}`,
                    style: { paddingInlineStart: `${16 + depth * 16}px` },
                    'aria-current': current ? 'true' : null,
                    onClick: async () => {
                        sheet.close()
                        try { await this.view.goTo(item.href) } catch (e) { console.warn(e) }
                    },
                }, item.label?.trim() || '(không tên)')
            }))
        }
        const sheet = openSheet({ title: 'Mục lục', content, className: 'tall' })
        requestAnimationFrame(() =>
            sheet.body.querySelector('.current')?.scrollIntoView({ block: 'center' }))
    }

    // ---------- Bảng giao diện đọc ----------

    #openAppearance() {
        const s = settings()
        const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Màu nền' })
        const renderSwatches = () => swatches.replaceChildren(...THEMES.map(t => h('button', {
            type: 'button', role: 'radio', title: t.name, 'aria-label': t.name,
            'aria-checked': String(settings().theme === t.id),
            class: `swatch ${settings().theme === t.id ? 'on' : ''}`,
            style: { background: t.bg, color: t.fg },
            onClick: () => { setSettings({ theme: t.id }); renderSwatches() },
        }, 'Aa')))
        renderSwatches()

        const parts = [h('section', {}, h('h3', {}, 'Màu nền'), swatches)]

        if (this.isFixed) {
            const zoomOptions = [
                { value: 'fit-page', label: 'Vừa trang' },
                { value: 'fit-width', label: 'Vừa ngang' },
                { value: '1.5', label: '150%' },
                { value: '2', label: '200%' },
            ]
            parts.push(h('section', {},
                h('h3', {}, 'Trang'),
                row('Thu phóng', segmented(zoomOptions, String(s.fixedZoom), v => setSettings({ fixedZoom: v }), 'Thu phóng')),
                this.format === 'pdf'
                    ? row('Đảo màu đọc đêm', toggle(s.invertFixed, v => setSettings({ invertFixed: v }), 'Đảo màu'),
                        'Nền tối, chữ sáng cho PDF')
                    : null))
        } else {
            const fontSelect = h('select', { 'aria-label': 'Phông chữ' },
                FONTS.map(f => h('option', { value: f.id, selected: f.id === s.font }, f.name)))
            fontSelect.addEventListener('change', () => setSettings({ font: fontSelect.value }))
            parts.push(h('section', {},
                h('h3', {}, 'Chữ'),
                row('Phông chữ', fontSelect),
                row('Cỡ chữ', stepper({
                    value: s.fontSize, min: 12, max: 36, step: 1, label: 'cỡ chữ',
                    format: v => `${v}`, onChange: v => setSettings({ fontSize: v }),
                })),
                row('Giãn dòng', stepper({
                    value: s.lineHeight, min: 1.1, max: 2.4, step: 0.1, label: 'giãn dòng',
                    format: v => v.toFixed(1), onChange: v => setSettings({ lineHeight: v }),
                })),
                row('Lề hai bên', stepper({
                    value: s.margin, min: 2, max: 14, step: 1, label: 'lề',
                    format: v => `${v}%`, onChange: v => setSettings({ margin: v }),
                })),
                row('Căn đều hai bên', toggle(s.justify, v => setSettings({ justify: v }), 'Căn đều')),
                row('Tự ngắt từ cuối dòng', toggle(s.hyphenate, v => setSettings({ hyphenate: v }), 'Ngắt từ'))))
            parts.push(h('section', {},
                h('h3', {}, 'Cách lật'),
                row('Kiểu đọc', segmented([
                    { value: 'paginated', label: 'Lật trang' },
                    { value: 'scrolled', label: 'Cuộn dọc' },
                ], s.flow, v => setSettings({ flow: v }), 'Kiểu đọc')),
                row('Hiệu ứng trượt trang', toggle(s.animated, v => setSettings({ animated: v }), 'Hiệu ứng'))))
        }
        openSheet({ title: 'Giao diện đọc', content: h('div', { class: 'form' }, parts) })
    }

    // ---------- Nghe đọc ----------

    async narrator() {
        this.#narratorPromise ??= Promise.all([import('./tts/narrator.js'), import('./tts/panel.js')])
            .then(([{ Narrator }, { ensureMiniPlayer }]) => {
                const narrator = new Narrator(this)
                ensureMiniPlayer(this, narrator)
                return narrator
            })
        return this.#narratorPromise
    }

    async #openNarrator() {
        try {
            const { openNarratorPanel } = await import('./tts/panel.js')
            openNarratorPanel(this, await this.narrator())
        } catch (e) {
            console.error(e)
            toast('Không mở được bảng nghe đọc')
        }
    }

    /** Tô sáng đoạn đang được đọc và đưa trang tới đó. */
    async showSpoken(cfi) {
        if (!this.view) return
        await this.clearSpoken()
        try {
            const resolved = this.view.resolveNavigation(cfi)
            if (!resolved) return
            await this.view.renderer.goTo(resolved)
            if (settings().highlightSpoken) {
                this.#lastHighlight = { value: cfi }
                await this.view.addAnnotation(this.#lastHighlight)
            }
        } catch (e) {
            console.debug('Không tô sáng được đoạn đang đọc', e)
        }
    }

    async clearSpoken() {
        if (!this.#lastHighlight || !this.view) return
        const annotation = this.#lastHighlight
        this.#lastHighlight = null
        try { await this.view.deleteAnnotation(annotation) } catch { /* bỏ qua */ }
    }
}
