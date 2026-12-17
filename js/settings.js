// Cài đặt của ứng dụng, lưu trong IndexedDB (kho `kv`).
import * as db from './db.js'

export const THEMES = [
    { id: 'paper', name: 'Giấy trắng', bg: '#fbfaf7', fg: '#1d1c1a', link: '#1f5fa8', dark: false },
    { id: 'cream', name: 'Kem', bg: '#f6eedb', fg: '#3a2f1f', link: '#8a4b12', dark: false },
    { id: 'parchment', name: 'Giấy cũ', bg: '#e9dcc0', fg: '#40321f', link: '#7b3f10', dark: false },
    { id: 'sage', name: 'Xanh dịu', bg: '#dce8d6', fg: '#23301f', link: '#205c3b', dark: false },
    { id: 'mist', name: 'Xám sương', bg: '#e3e5e8', fg: '#22262b', link: '#1f5fa8', dark: false },
    { id: 'dusk', name: 'Chạng vạng', bg: '#23262d', fg: '#c9ccd3', link: '#8fbcf5', dark: true },
    { id: 'night', name: 'Đêm', bg: '#000000', fg: '#a9a9a9', link: '#7aa9e6', dark: true },
]

export const FONTS = [
    { id: 'original', name: 'Theo sách', css: '' },
    { id: 'literata', name: 'Literata', css: "'Literata', Georgia, serif" },
    { id: 'lora', name: 'Lora', css: "'Lora', Georgia, serif" },
    { id: 'newyork', name: 'New York', css: "ui-serif, 'New York', 'Iowan Old Style', Georgia, serif" },
    { id: 'georgia', name: 'Georgia', css: "Georgia, 'Times New Roman', serif" },
    { id: 'palatino', name: 'Palatino', css: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif" },
    { id: 'bevietnam', name: 'Be Vietnam Pro', css: "'Be Vietnam Pro', system-ui, sans-serif" },
    { id: 'nunito', name: 'Nunito', css: "'Nunito', system-ui, sans-serif" },
    { id: 'system', name: 'Hệ thống', css: "system-ui, -apple-system, 'Helvetica Neue', sans-serif" },
]

// Giọng dựng sẵn của Gemini TTS
export const GEMINI_VOICES = [
    { id: 'Kore', name: 'Kore', note: 'nữ, chắc giọng' },
    { id: 'Aoede', name: 'Aoede', note: 'nữ, nhẹ nhàng' },
    { id: 'Leda', name: 'Leda', note: 'nữ, trẻ trung' },
    { id: 'Zephyr', name: 'Zephyr', note: 'nữ, tươi sáng' },
    { id: 'Sulafat', name: 'Sulafat', note: 'nữ, ấm áp' },
    { id: 'Charon', name: 'Charon', note: 'nam, trầm rõ' },
    { id: 'Puck', name: 'Puck', note: 'nam, sôi nổi' },
    { id: 'Fenrir', name: 'Fenrir', note: 'nam, mạnh mẽ' },
    { id: 'Orus', name: 'Orus', note: 'nam, chắc giọng' },
    { id: 'Algieba', name: 'Algieba', note: 'nam, êm dịu' },
]

// Phong cách đọc: câu dẫn gửi kèm văn bản cho mô hình
export const VOICE_STYLES = [
    { id: 'default', name: 'Tự nhiên', prompt: 'Đọc to đoạn văn sau bằng tiếng Việt, giọng tự nhiên, rõ ràng, tốc độ vừa phải' },
    { id: 'story', name: 'Kể chuyện', prompt: 'Hãy kể đoạn truyện sau bằng tiếng Việt như một người dẫn truyện, có nhấn nhá và ngắt nghỉ theo mạch truyện' },
    { id: 'adventure', name: 'Kiếm hiệp, phiêu lưu', prompt: 'Đọc đoạn truyện sau bằng tiếng Việt với giọng hào sảng, dứt khoát, nhịp nhanh hơn ở các đoạn giao đấu' },
    { id: 'romance', name: 'Tình cảm', prompt: 'Đọc đoạn truyện sau bằng tiếng Việt với giọng dịu dàng, tình cảm, chậm rãi' },
    { id: 'horror', name: 'Kinh dị', prompt: 'Đọc đoạn truyện sau bằng tiếng Việt với giọng trầm, chậm, hồi hộp và bí ẩn' },
    { id: 'mystery', name: 'Trinh thám', prompt: 'Đọc đoạn truyện sau bằng tiếng Việt với giọng điềm tĩnh, sắc sảo, giữ nhịp căng thẳng' },
    { id: 'nonfiction', name: 'Sách kiến thức', prompt: 'Đọc đoạn sách sau bằng tiếng Việt với giọng mạch lạc, truyền cảm như một giảng viên' },
    { id: 'custom', name: 'Tự mô tả', prompt: '' },
]

export const DEFAULTS = {
    // Thư viện
    libraryLayout: 'grid',
    librarySort: 'recent',
    libraryFilter: 'all',
    // Trình đọc
    theme: 'cream',
    font: 'literata',
    fontSize: 19,
    lineHeight: 1.6,
    margin: 6,
    justify: true,
    hyphenate: false,
    flow: 'paginated',
    animated: true,
    fixedZoom: 'fit-page',
    invertFixed: false,
    // Giọng đọc
    ttsEngine: 'gemini',
    geminiKeys: [],
    geminiModel: 'gemini-3.8-flash-tts',
    geminiVoice: 'Kore',
    voiceStyle: 'story',
    customStyle: '',
    chunkSize: 3000,
    ttsRate: 1,
    systemVoice: '',
    audioCacheMB: 200,
    highlightSpoken: true,
    // Từ điển thay thế: { from, to, scope: 'both' | 'tts', matchCase }
    dictionary: [],
}

const listeners = new Set()
let current = { ...DEFAULTS }

export const loadSettings = async () => {
    try {
        const saved = await db.get('kv', 'settings')
        if (saved) current = { ...DEFAULTS, ...saved }
    } catch (e) {
        console.warn('Không đọc được cài đặt', e)
    }
    return current
}

export const settings = () => current

export const setSettings = patch => {
    current = { ...current, ...patch }
    db.put('kv', current, 'settings').catch(e => console.warn(e))
    for (const f of listeners) f(current, patch)
    return current
}

export const replaceSettings = value => {
    current = { ...DEFAULTS, ...value }
    db.put('kv', current, 'settings').catch(e => console.warn(e))
    for (const f of listeners) f(current, current)
}

export const onSettings = f => {
    listeners.add(f)
    return () => listeners.delete(f)
}

export const themeOf = id => THEMES.find(t => t.id === id) ?? THEMES[0]
export const fontOf = id => FONTS.find(f => f.id === id) ?? FONTS[0]
