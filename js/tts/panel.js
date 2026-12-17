// Bảng điều khiển nghe đọc trong trình đọc, thanh phát thu gọn và các bảng cài đặt giọng.
import { settings, setSettings, GEMINI_VOICES, VOICE_STYLES } from '../settings.js'
import {
    h, icon, iconButton, toast, openSheet, promptDialog,
    segmented, toggle, row, stepper,
} from '../ui.js'
import { parseKeys, keyStatuses, resetKeyStates, synthesize } from './gemini.js'
import { vietnameseVoices, systemSupported } from './system.js'
import { rulesToText, textToRules } from './dictionary.js'

const STATE_LABELS = {
    idle: 'Chưa phát',
    loading: 'Đang tạo giọng đọc…',
    playing: 'Đang đọc',
    paused: 'Đang tạm dừng',
}

const statusText = narrator => {
    const base = narrator.message || STATE_LABELS[narrator.state]
    const engine = narrator.engine === 'gemini' ? 'Giọng AI Gemini'
        : narrator.engine === 'system' ? 'Giọng của máy' : ''
    const left = narrator.sleepUntil
        ? ` · tắt sau ${Math.max(1, Math.ceil((narrator.sleepUntil - Date.now()) / 60000))} phút` : ''
    return [engine, base].filter(Boolean).join(' · ') + left
}

// ---------- Thanh phát thu gọn ----------

const miniPlayers = new WeakMap()

export const ensureMiniPlayer = (reader, narrator) => {
    if (miniPlayers.has(narrator)) return
    const el = reader.miniPlayerEl
    const title = h('strong', {}, '')
    const sub = h('span', {}, '')
    const playButton = iconButton('pause', 'Tạm dừng', () => narrator.toggle())
    const body = h('button', {
        type: 'button', class: 'mini-status',
        style: { border: '0', background: 'none', textAlign: 'start', padding: '0' },
        'aria-label': 'Mở bảng nghe đọc',
        onClick: () => openNarratorPanel(reader, narrator),
    }, title, sub)
    el.replaceChildren(body, playButton, iconButton('stop', 'Dừng nghe', () => narrator.stop()))
    const render = () => {
        el.hidden = !narrator.active
        title.textContent = statusText(narrator)
        sub.textContent = narrator.currentText
        const playing = narrator.state === 'playing' || narrator.state === 'loading'
        playButton.replaceChildren(icon(playing ? 'pause' : 'play'))
        playButton.setAttribute('aria-label', playing ? 'Tạm dừng' : 'Tiếp tục')
    }
    narrator.addEventListener('change', render)
    narrator.addEventListener('progress', render)
    miniPlayers.set(narrator, render)
    render()
}

// ---------- Bảng nghe đọc ----------

export const openNarratorPanel = (reader, narrator) => {
    ensureMiniPlayer(reader, narrator)
    if (!narrator.supported) {
        openSheet({
            title: 'Nghe đọc',
            content: h('p', { class: 'muted pad' }, 'Truyện tranh chỉ có hình nên không đọc thành tiếng được.'),
        })
        return
    }

    const status = h('p', { class: 'player-status', role: 'status' })
    const playButton = iconButton('play', 'Phát', () => narrator.toggle(), { class: 'icon-btn main' })
    const controls = h('div', { class: 'player-controls' },
        iconButton('prev', 'Lượt trước', () => narrator.skip(-1)),
        playButton,
        iconButton('next', 'Lượt sau', () => narrator.skip(1)),
        iconButton('stop', 'Dừng', () => narrator.stop()))

    const timerChips = h('div', { class: 'timer-chips', role: 'group', 'aria-label': 'Hẹn giờ tắt' })
    const renderTimer = () => {
        const options = [0, 15, 30, 45, 60]
        timerChips.replaceChildren(
            ...options.map(m => h('button', {
                type: 'button',
                class: `chip ${(m === 0 && !narrator.sleepUntil) ? 'on' : ''}`,
                onClick: () => { narrator.setSleep(m); if (m) toast(`Sẽ tạm dừng sau ${m} phút`) },
            }, m ? `${m} phút` : 'Không hẹn')),
            h('button', {
                type: 'button', class: 'chip',
                onClick: async () => {
                    const value = await promptDialog({
                        title: 'Hẹn giờ tắt',
                        fields: [{ name: 'minutes', label: 'Số phút (1 đến 480)', type: 'number', value: '20' }],
                    })
                    const minutes = Math.round(Number(value?.minutes))
                    if (minutes >= 1 && minutes <= 480) {
                        narrator.setSleep(minutes)
                        toast(`Sẽ tạm dừng sau ${minutes} phút`)
                    } else if (value) toast('Số phút không hợp lệ')
                },
            }, 'Tuỳ chọn…'))
    }

    const render = () => {
        status.textContent = statusText(narrator)
        const playing = narrator.state === 'playing' || narrator.state === 'loading'
        playButton.replaceChildren(icon(playing ? 'pause' : 'play'))
        playButton.setAttribute('aria-label', playing ? 'Tạm dừng' : 'Phát')
        renderTimer()
    }

    const voiceSection = h('section', {})
    const renderVoice = async () => {
        const s = settings()
        const apply = patch => { setSettings(patch); narrator.restart() }
        const rows = [
            h('h3', {}, 'Giọng đọc'),
            row('Nguồn giọng', segmented([
                { value: 'gemini', label: 'AI Gemini' },
                { value: 'system', label: 'Của máy' },
            ], s.ttsEngine, v => { apply({ ttsEngine: v }); renderVoice() }, 'Nguồn giọng')),
        ]
        if (s.ttsEngine === 'gemini') {
            const voiceSelect = h('select', { 'aria-label': 'Giọng Gemini' },
                GEMINI_VOICES.map(v => h('option', { value: v.id, selected: v.id === s.geminiVoice }, `${v.name} (${v.note})`)))
            voiceSelect.addEventListener('change', () => apply({ geminiVoice: voiceSelect.value }))
            const styleSelect = h('select', { 'aria-label': 'Phong cách đọc' },
                VOICE_STYLES.map(v => h('option', { value: v.id, selected: v.id === s.voiceStyle }, v.name)))
            styleSelect.addEventListener('change', () => { apply({ voiceStyle: styleSelect.value }); renderVoice() })
            rows.push(row('Giọng', voiceSelect), row('Phong cách', styleSelect))
            if (s.voiceStyle === 'custom') {
                const input = h('input', {
                    type: 'text', value: s.customStyle,
                    placeholder: 'ví dụ: giọng trầm ấm, chậm rãi, hơi buồn',
                    'aria-label': 'Mô tả chất giọng',
                })
                input.addEventListener('change', () => apply({ customStyle: input.value.trim() }))
                rows.push(input)
            }
            rows.push(row('Độ dài mỗi lượt', segmented([
                { value: 1500, label: 'Ngắn' },
                { value: 3000, label: 'Vừa' },
                { value: 4500, label: 'Dài' },
            ], s.chunkSize, v => apply({ chunkSize: v }), 'Độ dài mỗi lượt'),
            'Lượt dài tốn ít lượt gọi miễn phí hơn nhưng chờ lâu hơn'))
            const count = s.geminiKeys?.length ?? 0
            rows.push(h('div', { class: `note ${count ? '' : 'warn'}` },
                count ? `Đang dùng ${count} khoá API Gemini.` : 'Chưa có khoá API Gemini nên app sẽ dùng giọng của máy.',
                ' ',
                h('button', { type: 'button', class: 'btn', style: { minHeight: '34px', marginTop: '8px' }, onClick: () => openKeysSheet(() => renderVoice()) },
                    icon('key'), h('span', {}, count ? 'Quản lý khoá' : 'Nhập khoá API'))))
        } else {
            const voices = systemSupported() ? await vietnameseVoices() : []
            if (voices.length) {
                const select = h('select', { 'aria-label': 'Giọng của máy' },
                    h('option', { value: '' }, 'Mặc định'),
                    voices.map(v => h('option', { value: v.voiceURI, selected: v.voiceURI === s.systemVoice }, v.name)))
                select.addEventListener('change', () => apply({ systemVoice: select.value }))
                rows.push(row('Giọng', select))
            } else {
                rows.push(h('div', { class: 'note warn' },
                    'Máy chưa có giọng tiếng Việt. Trên iPhone, vào Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Việt để tải giọng.'))
            }
            rows.push(h('p', { class: 'help' }, 'Giọng của máy chạy không cần mạng nhưng thường dừng khi khoá màn hình.'))
        }
        rows.push(
            row('Tốc độ', stepper({
                value: s.ttsRate, min: 0.6, max: 2, step: 0.1, label: 'tốc độ',
                format: v => `${v.toFixed(1)}×`,
                onChange: v => { setSettings({ ttsRate: v }); narrator.setRate(v) },
            })),
            row('Tô sáng đoạn đang đọc', toggle(s.highlightSpoken, v => setSettings({ highlightSpoken: v }), 'Tô sáng')))
        voiceSection.replaceChildren(...rows)
    }

    const content = h('div', { class: 'form' },
        h('section', {}, h('div', { class: 'player' }, controls, status)),
        h('section', {}, h('h3', {}, 'Hẹn giờ tắt'), timerChips),
        voiceSection,
        h('section', {},
            h('button', { type: 'button', class: 'btn block', onClick: () => openDictionarySheet(() => narrator.restart()) },
                icon('edit'), h('span', {}, 'Từ điển thay thế và phát âm'))))

    narrator.addEventListener('change', render)
    const interval = setInterval(render, 20000)
    openSheet({
        title: 'Nghe đọc', content, className: 'tall',
        onClose: () => {
            narrator.removeEventListener('change', render)
            clearInterval(interval)
        },
    })
    render()
    renderVoice()
}

// ---------- Khoá API ----------

export const openKeysSheet = onChange => {
    const s = settings()
    const area = h('textarea', {
        'aria-label': 'Khoá API Gemini, mỗi dòng một khoá',
        placeholder: 'Dán khoá API vào đây, mỗi dòng một khoá',
        autocapitalize: 'off', autocomplete: 'off', spellcheck: false,
    })
    area.value = (s.geminiKeys ?? []).join('\n')
    const modelInput = h('input', { type: 'text', value: s.geminiModel, 'aria-label': 'Tên mô hình', autocapitalize: 'off', spellcheck: false })
    const statusBox = h('div', {})
    const renderStatus = () => {
        const items = keyStatuses()
        statusBox.replaceChildren(...items.map(k => h('div', { class: 'dict-rule' },
            h('span', { class: 'pair' }, k.label),
            h('span', { class: 'tag' }, k.status === 'ready' ? 'Sẵn sàng'
                : k.status === 'blocked' ? 'Hết lượt, đang chờ' : 'Không hợp lệ'))))
    }
    const save = () => {
        const keys = parseKeys(area.value)
        setSettings({ geminiKeys: keys, geminiModel: modelInput.value.trim() || 'gemini-3.8-flash-tts' })
        resetKeyStates()
        renderStatus()
        onChange?.()
        return keys
    }
    const testButton = h('button', {
        type: 'button', class: 'btn',
        onClick: async () => {
            const keys = save()
            if (!keys.length) return toast('Chưa có khoá nào hợp lệ')
            testButton.disabled = true
            testButton.lastChild.textContent = 'Đang thử…'
            try {
                const { data, mime, model } = await synthesize('Xin chào, đây là giọng đọc thử của Thư Phòng.')
                const url = URL.createObjectURL(new Blob([data], { type: mime }))
                const audio = new Audio(url)
                audio.addEventListener('ended', () => URL.revokeObjectURL(url))
                await audio.play().catch(() => {})
                toast(`Khoá dùng được (mô hình ${model})`)
            } catch (e) {
                toast(e?.message ?? 'Không thử được', { duration: 5000 })
            } finally {
                testButton.disabled = false
                testButton.lastChild.textContent = 'Lưu và nghe thử'
                renderStatus()
            }
        },
    }, icon('play'), h('span', {}, 'Lưu và nghe thử'))

    const content = h('div', { class: 'form' },
        h('section', {},
            h('p', { class: 'help' },
                'Giọng AI dùng Gemini API của Google bằng khoá riêng của bạn. Lấy khoá miễn phí tại ',
                h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey'),
                ' (đăng nhập Gmail, bấm Create API key). Mỗi khoá miễn phí có giới hạn lượt mỗi ngày; nhập nhiều khoá từ các tài khoản khác nhau để nghe lâu hơn, app tự chuyển khoá khi hết lượt.'),
            area,
            h('label', { class: 'field' }, h('span', {}, 'Mô hình giọng đọc'), modelInput),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                h('button', { type: 'button', class: 'btn primary', onClick: () => { const keys = save(); toast(`Đã lưu ${keys.length} khoá`) } },
                    icon('check'), h('span', {}, 'Lưu')),
                testButton),
            statusBox,
            h('p', { class: 'help' }, 'Khoá chỉ lưu trên thiết bị này và chỉ gửi thẳng tới máy chủ Gemini của Google.')))
    openSheet({ title: 'Khoá API Gemini', content, className: 'tall' })
    renderStatus()
}

// ---------- Từ điển thay thế ----------

export const openDictionarySheet = onChange => {
    const listEl = h('div', { class: 'dict-list' })
    const commit = rules => {
        setSettings({ dictionary: rules })
        renderList()
        onChange?.()
    }
    const renderList = () => {
        const rules = settings().dictionary ?? []
        listEl.replaceChildren(...(rules.length ? rules.map((rule, i) => h('div', { class: 'dict-rule' },
            h('span', { class: 'pair' }, `${rule.from} → ${rule.to || '(xoá)'}`),
            h('span', { class: 'tag' }, rule.scope === 'tts' ? 'Chỉ khi nghe' : 'Đọc và nghe'),
            iconButton('trash', `Xoá luật ${rule.from}`, () => commit(rules.filter((_, k) => k !== i)), { class: 'icon-btn small' })))
            : [h('p', { class: 'help' }, 'Chưa có luật nào.')]))
    }

    const fromInput = h('input', { type: 'text', placeholder: 'Từ gốc', 'aria-label': 'Từ gốc', autocapitalize: 'off' })
    const toInput = h('input', { type: 'text', placeholder: 'Thay bằng (để trống = xoá)', 'aria-label': 'Thay bằng', autocapitalize: 'off' })
    let scope = 'tts'
    const addButton = h('button', {
        type: 'button', class: 'btn primary wide',
        onClick: () => {
            const from = fromInput.value.trim()
            if (!from) return toast('Hãy nhập từ gốc')
            commit([...(settings().dictionary ?? []).filter(r => r.from !== from),
                { from, to: toInput.value.trim(), scope, matchCase: true }])
            fromInput.value = ''
            toInput.value = ''
        },
    }, icon('plus'), h('span', {}, 'Thêm luật'))

    const bulk = h('textarea', { 'aria-label': 'Danh sách luật dạng văn bản', spellcheck: false, hidden: true })
    const bulkSave = h('button', {
        type: 'button', class: 'btn', hidden: true,
        onClick: () => {
            const rules = textToRules(bulk.value)
            commit(rules)
            toast(`Đã lưu ${rules.length} luật`)
        },
    }, 'Lưu danh sách')
    const bulkToggle = h('button', {
        type: 'button', class: 'btn',
        onClick: () => {
            bulk.hidden = !bulk.hidden
            bulkSave.hidden = bulk.hidden
            if (!bulk.hidden) bulk.value = rulesToText(settings().dictionary)
        },
    }, 'Sửa hàng loạt')

    const content = h('div', { class: 'form' },
        h('section', {},
            h('p', { class: 'help' }, 'Dùng để sửa cách đọc tên riêng, từ viết tắt, hoặc xoá dòng quảng cáo chèn trong truyện. Luật "Chỉ khi nghe" không đổi chữ trên trang.'),
            h('div', { class: 'dict-add' },
                fromInput, toInput,
                h('div', { class: 'wide' }, segmented([
                    { value: 'tts', label: 'Chỉ khi nghe' },
                    { value: 'both', label: 'Cả đọc và nghe' },
                ], scope, v => { scope = v }, 'Phạm vi áp dụng')),
                addButton)),
        h('section', {}, h('h3', {}, 'Các luật đang dùng'), listEl),
        h('section', {},
            h('div', { style: { display: 'flex', gap: '8px' } }, bulkToggle, bulkSave),
            bulk,
            h('p', { class: 'help' }, 'Mỗi dòng một luật: từ gốc => thay thế. Thêm " | nghe" ở cuối nếu chỉ áp dụng khi nghe.')))
    openSheet({ title: 'Từ điển thay thế', content, className: 'tall' })
    renderList()
}
