// Gọi Gemini TTS: chuyển văn bản thành âm thanh, tự xoay vòng nhiều khoá API khi hết lượt.
import { settings, setSettings, VOICE_STYLES } from '../settings.js'
import { base64ToBytes, pcmToWav } from './wav.js'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

// Thử lần lượt nếu mô hình đang chọn không còn hoặc chưa mở cho khoá này
export const FALLBACK_MODELS = [
    'gemini-3.8-flash-tts',
    'gemini-3.8-flash-lite-tts',
    'gemini-2.5-flash-preview-tts',
]

export class GeminiError extends Error {
    /** @param {'nokey' | 'auth' | 'quota' | 'model' | 'network' | 'empty' | 'server' | 'aborted'} kind */
    constructor(message, kind, status) {
        super(message)
        this.kind = kind
        this.status = status
    }
}

export const stylePromptOf = s => {
    const style = VOICE_STYLES.find(x => x.id === s.voiceStyle) ?? VOICE_STYLES[0]
    if (style.id === 'custom') {
        const custom = s.customStyle?.trim()
        return custom ? `Đọc đoạn văn sau bằng tiếng Việt, ${custom}` : VOICE_STYLES[0].prompt
    }
    return style.prompt
}

const maskKey = key => key.length > 10 ? `${key.slice(0, 5)}…${key.slice(-4)}` : '…'

// Trạng thái từng khoá trong phiên làm việc: bị chặn tới lúc nào, có hợp lệ không
const keyState = new Map()
let rotation = 0

const stateOf = key => {
    if (!keyState.has(key)) keyState.set(key, { blockedUntil: 0, invalid: false, lastError: '' })
    return keyState.get(key)
}

export const keyStatuses = () => (settings().geminiKeys ?? []).map(key => {
    const state = stateOf(key)
    return {
        label: maskKey(key),
        status: state.invalid ? 'invalid' : state.blockedUntil > Date.now() ? 'blocked' : 'ready',
        until: state.blockedUntil,
        lastError: state.lastError,
    }
})

export const parseKeys = text => [...new Set(text.split(/[\s,;]+/).map(k => k.trim()).filter(k => k.length >= 20))]

const delayFromError = body => {
    const detail = body?.error?.details?.find?.(d => d.retryDelay)
    const seconds = parseFloat(detail?.retryDelay)
    const message = body?.error?.message ?? ''
    const perDay = /per\s*day|PerDay|daily/i.test(JSON.stringify(body ?? ''))
    if (perDay) return 6 * 3600 * 1000
    if (Number.isFinite(seconds)) return Math.max(5, seconds) * 1000
    const m = /retry in ([\d.]+)s/i.exec(message)
    return m ? Math.max(5, parseFloat(m[1])) * 1000 : 60 * 1000
}

const requestOnce = async ({ key, model, voice, prompt, signal }) => {
    let response
    try {
        response = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal,
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseModalities: ['AUDIO'],
                    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
                },
            }),
        })
    } catch (e) {
        if (e?.name === 'AbortError') throw new GeminiError('Đã huỷ', 'aborted')
        throw new GeminiError('Không kết nối được tới máy chủ Gemini. Hãy kiểm tra mạng.', 'network')
    }
    let body = null
    try { body = await response.json() } catch { /* phản hồi không phải JSON */ }
    if (!response.ok) {
        const message = body?.error?.message ?? `Lỗi ${response.status}`
        const status = response.status
        if (status === 429) {
            const error = new GeminiError(message, 'quota', status)
            error.retryAfter = delayFromError(body)
            throw error
        }
        if (status === 401 || status === 403 || (status === 400 && /api key/i.test(message)))
            throw new GeminiError(message, 'auth', status)
        if (status === 404 || (status === 400 && /model|not found|not supported|modalit/i.test(message)))
            throw new GeminiError(message, 'model', status)
        if (status >= 500) throw new GeminiError(message, 'server', status)
        throw new GeminiError(message, 'empty', status)
    }

    const parts = body?.candidates?.[0]?.content?.parts ?? []
    const audioParts = parts.filter(p => p.inlineData?.data)
    if (!audioParts.length) {
        const reason = body?.candidates?.[0]?.finishReason ?? body?.promptFeedback?.blockReason
        throw new GeminiError(`Gemini không trả về âm thanh${reason ? ` (${reason})` : ''}`, 'empty')
    }
    const mime = audioParts[0].inlineData.mimeType ?? 'audio/L16;rate=24000'
    const chunks = audioParts.map(p => base64ToBytes(p.inlineData.data))
    const total = chunks.reduce((n, c) => n + c.length, 0)
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }

    if (/^audio\/(l16|pcm|x-raw)/i.test(mime)) {
        const rate = Number(/rate=(\d+)/i.exec(mime)?.[1]) || 24000
        return { data: pcmToWav(bytes, rate), mime: 'audio/wav' }
    }
    return { data: bytes.buffer, mime: mime.split(';')[0] }
}

/**
 * Tạo âm thanh cho một đoạn văn. Tự chuyển khoá khi một khoá hết lượt hoặc sai,
 * tự đổi mô hình khi mô hình đang chọn không dùng được.
 */
export const synthesize = async (text, { signal } = {}) => {
    const s = settings()
    const keys = s.geminiKeys ?? []
    if (!keys.length) throw new GeminiError('Chưa nhập khoá API Gemini', 'nokey')

    const prompt = `${stylePromptOf(s)}:\n\n${text}`
    const models = [...new Set([s.geminiModel, ...FALLBACK_MODELS].filter(Boolean))]
    let lastError = null
    let sawQuota = false, sawAuth = false

    for (let n = 0; n < keys.length; n++) {
        const key = keys[(rotation + n) % keys.length]
        const state = stateOf(key)
        if (state.invalid) { sawAuth = true; continue }
        if (state.blockedUntil > Date.now()) { sawQuota = true; continue }

        for (let m = 0; m < models.length; m++) {
            const model = models[m]
            try {
                let result
                try {
                    result = await requestOnce({ key, model, voice: s.geminiVoice, prompt, signal })
                } catch (e) {
                    // Lỗi tạm thời của máy chủ: thử lại một lần
                    if (e.kind !== 'server') throw e
                    await new Promise(r => setTimeout(r, 1500))
                    result = await requestOnce({ key, model, voice: s.geminiVoice, prompt, signal })
                }
                rotation = (rotation + n) % keys.length
                state.lastError = ''
                // Ghi nhớ mô hình dùng được để lần sau khỏi dò lại
                if (model !== s.geminiModel) setSettings({ geminiModel: model })
                return { ...result, model }
            } catch (e) {
                lastError = e
                if (e.kind === 'aborted' || e.kind === 'network') throw e
                state.lastError = e.message
                if (e.kind === 'model') continue            // thử mô hình kế tiếp
                if (e.kind === 'quota') {
                    state.blockedUntil = Date.now() + (e.retryAfter ?? 60000)
                    sawQuota = true
                } else if (e.kind === 'auth') {
                    state.invalid = true
                    sawAuth = true
                }
                break                                         // sang khoá kế tiếp
            }
        }
    }

    if (lastError?.kind === 'model')
        throw new GeminiError('Không có mô hình giọng đọc nào dùng được với khoá này. Hãy kiểm tra tên mô hình trong Cài đặt.', 'model')
    if (sawQuota) throw new GeminiError('Các khoá API đều đã hết lượt miễn phí. Hãy thêm khoá khác hoặc chờ lượt mới.', 'quota')
    if (sawAuth) throw new GeminiError('Khoá API không hợp lệ hoặc chưa được bật Gemini API.', 'auth')
    throw lastError ?? new GeminiError('Không tạo được giọng đọc', 'empty')
}

/** Xoá trạng thái chặn/sai của các khoá (sau khi người dùng sửa danh sách khoá). */
export const resetKeyStates = () => {
    keyState.clear()
    rotation = 0
}
