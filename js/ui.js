// Thành phần giao diện dùng chung: tạo phần tử, biểu tượng, bảng trượt, hộp thoại, thông báo.

export const h = (tag, attrs = {}, ...children) => {
    const el = document.createElement(tag)
    for (const [key, value] of Object.entries(attrs ?? {})) {
        if (value == null || value === false) continue
        if (key === 'class') el.className = value
        else if (key === 'style' && typeof value === 'object') {
            for (const [prop, v] of Object.entries(value)) {
                if (prop.startsWith('--')) el.style.setProperty(prop, v)
                else el.style[prop] = v
            }
        }
        else if (key === 'dataset') Object.assign(el.dataset, value)
        else if (key === 'html') el.innerHTML = value
        else if (key.startsWith('on') && typeof value === 'function')
            el.addEventListener(key.slice(2).toLowerCase(), value)
        else if (key in el && key !== 'list' && typeof value !== 'string') el[key] = value
        else el.setAttribute(key, value === true ? '' : value)
    }
    for (const child of children.flat(Infinity)) {
        if (child == null || child === false) continue
        el.append(child.nodeType ? child : document.createTextNode(String(child)))
    }
    return el
}

const svg = body => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`

export const ICONS = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    back: svg('<path d="M15 5l-7 7 7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
    grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>'),
    gear: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),
    more: svg('<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>'),
    toc: svg('<path d="M5 6h14M5 12h10M5 18h14"/>'),
    type: svg('<path d="M4 18l4.5-12h1L14 18M5.6 14h6.8"/><path d="M16 18l2.6-7h.8L22 18M17 15.6h4"/>'),
    headphones: svg('<path d="M4 14v-2a8 8 0 0116 0v2"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6"/>'),
    play: svg('<path d="M7 4.8v14.4a.6.6 0 00.9.5l12-7.2a.6.6 0 000-1L7.9 4.3a.6.6 0 00-.9.5z" fill="currentColor"/>'),
    pause: svg('<rect x="6" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1" fill="currentColor"/>'),
    stop: svg('<rect x="6" y="6" width="12" height="12" rx="1.6" fill="currentColor"/>'),
    next: svg('<path d="M6 5l9 7-9 7z" fill="currentColor"/><path d="M18 5v14"/>'),
    prev: svg('<path d="M18 5l-9 7 9 7z" fill="currentColor"/><path d="M6 5v14"/>'),
    heart: svg('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0112 7.3a4.3 4.3 0 017.5 2.5C19.500 15.400 12 20 12 20z"/>'),
    trash: svg('<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7"/>'),
    edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    moon: svg('<path d="M20 14.5A8 8 0 019.500 4a8 8 0 1010.500 10.500z"/>'),
    timer: svg('<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.500 2.500h5"/>'),
    book: svg('<path d="M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20"/>'),
    download: svg('<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19.500h14"/>'),
    upload: svg('<path d="M12 15V4M7.500 8.500L12 4l4.500 4.500M5 19.500h14"/>'),
    key: svg('<circle cx="8" cy="15" r="4"/><path d="M11 12l8.500-8.500M16 6.500l2.500 2.500"/>'),
    info: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.600v.1"/>'),
    zoomIn: svg('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500M8.500 11h5M11 8.500v5"/>'),
    zoomOut: svg('<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500M8.500 11h5"/>'),
}

export const icon = name => h('span', { class: 'icon', html: ICONS[name] ?? '' })

export const iconButton = (name, label, onClick, extra = {}) =>
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, title: label, onClick, ...extra }, icon(name))

// ---------- Thông báo nổi ----------

let toastTimer
export const toast = (message, { duration = 2800 } = {}) => {
    let el = document.getElementById('toast')
    if (!el) {
        el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' })
        document.body.append(el)
    }
    el.textContent = message
    el.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => el.classList.remove('show'), duration)
}

// ---------- Bảng trượt từ dưới lên ----------

const openSheets = []

export const openSheet = ({ title, content, className = '', onClose }) => {
    const backdrop = h('div', { class: 'sheet-backdrop' })
    const body = h('div', { class: 'sheet-body' }, content)
    const sheet = h('div', { class: `sheet ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'sheet-head' },
            h('h2', {}, title),
            iconButton('close', 'Đóng', () => close())),
        body)
    const close = () => {
        if (!backdrop.isConnected) return
        backdrop.classList.remove('show')
        sheet.classList.remove('show')
        const i = openSheets.indexOf(api)
        if (i >= 0) openSheets.splice(i, 1)
        setTimeout(() => { backdrop.remove(); sheet.remove() }, 260)
        onClose?.()
    }
    backdrop.addEventListener('click', close)
    document.body.append(backdrop, sheet)
    // ép trình duyệt tính bố cục trước khi thêm lớp chuyển động
    void sheet.offsetHeight
    backdrop.classList.add('show')
    sheet.classList.add('show')
    const api = { close, body, sheet, setContent: c => body.replaceChildren(c) }
    openSheets.push(api)
    return api
}

export const closeAllSheets = () => { for (const s of [...openSheets]) s.close() }
export const hasOpenSheet = () => openSheets.length > 0

addEventListener('keydown', e => {
    if (e.key === 'Escape' && openSheets.length) openSheets[openSheets.length - 1].close()
})

// ---------- Hộp thoại ----------

const dialog = ({ title, message, body, buttons }) => new Promise(resolve => {
    const backdrop = h('div', { class: 'dialog-backdrop' })
    const finish = value => { backdrop.remove(); resolve(value) }
    const box = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', {}, title),
        message ? h('p', {}, message) : null,
        body,
        h('div', { class: 'dialog-actions' }, buttons.map(b =>
            h('button', {
                type: 'button',
                class: `btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`,
                onClick: () => finish(typeof b.value === 'function' ? b.value() : b.value),
            }, b.label))))
    backdrop.append(box)
    backdrop.addEventListener('click', e => { if (e.target === backdrop) finish(null) })
    document.body.append(backdrop)
    box.querySelector('input, textarea')?.focus()
})

export const confirmDialog = ({ title, message, okLabel = 'Đồng ý', danger = false }) =>
    dialog({
        title, message,
        buttons: [
            { label: 'Huỷ', value: false },
            { label: okLabel, value: true, primary: !danger, danger },
        ],
    }).then(Boolean)

export const alertDialog = ({ title, message }) =>
    dialog({ title, message, buttons: [{ label: 'Đã hiểu', value: true, primary: true }] })

export const promptDialog = ({ title, message, fields }) => {
    const inputs = fields.map(f => h('label', { class: 'field' },
        h('span', {}, f.label),
        h('input', { type: f.type ?? 'text', value: f.value ?? '', placeholder: f.placeholder ?? '', name: f.name })))
    const body = h('div', { class: 'dialog-fields' }, inputs)
    return dialog({
        title, message, body,
        buttons: [
            { label: 'Huỷ', value: null },
            {
                label: 'Lưu', primary: true,
                value: () => Object.fromEntries(inputs.map(l => {
                    const input = l.querySelector('input')
                    return [input.name, input.value.trim()]
                })),
            },
        ],
    })
}

// ---------- Thành phần biểu mẫu nhỏ ----------

export const segmented = (options, value, onChange, label) => {
    const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label })
    const render = v => group.replaceChildren(...options.map(o =>
        h('button', {
            type: 'button', role: 'radio',
            'aria-checked': String(o.value === v),
            class: o.value === v ? 'on' : '',
            onClick: () => { render(o.value); onChange(o.value) },
        }, o.label)))
    render(value)
    return group
}

export const toggle = (checked, onChange, label) => {
    const input = h('input', { type: 'checkbox', checked, 'aria-label': label })
    input.addEventListener('change', () => onChange(input.checked))
    return h('span', { class: 'switch' }, input, h('span', { class: 'switch-track' }))
}

export const row = (label, control, hint) => h('div', { class: 'row' },
    h('div', { class: 'row-label' }, h('span', {}, label), hint ? h('small', {}, hint) : null),
    h('div', { class: 'row-control' }, control))

export const stepper = ({ value, min, max, step, format = v => v, onChange, label }) => {
    let v = value
    const out = h('output', {}, format(v))
    const set = nv => {
        v = Math.min(max, Math.max(min, Math.round(nv * 100) / 100))
        out.textContent = format(v)
        onChange(v)
    }
    return h('div', { class: 'stepper', role: 'group', 'aria-label': label },
        h('button', { type: 'button', 'aria-label': `Giảm ${label}`, onClick: () => set(v - step) }, '−'),
        out,
        h('button', { type: 'button', 'aria-label': `Tăng ${label}`, onClick: () => set(v + step) }, '+'))
}

// ---------- Tiện ích ----------

export const formatBytes = bytes => {
    if (!bytes && bytes !== 0) return ''
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
    return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export const formatPercent = fraction =>
    `${Math.round(Math.min(1, Math.max(0, fraction ?? 0)) * 100)}%`

export const debounce = (f, wait) => {
    let timer
    const g = (...args) => {
        clearTimeout(timer)
        timer = setTimeout(() => f(...args), wait)
    }
    g.flush = (...args) => { clearTimeout(timer); f(...args) }
    return g
}

export const hashHue = text => {
    let x = 0
    for (const ch of text ?? '') x = (x * 31 + ch.codePointAt(0)) >>> 0
    return x % 360
}
