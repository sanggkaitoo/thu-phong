// Giọng đọc có sẵn của máy (Web Speech API). Dùng làm dự phòng khi không có giọng AI.

const synth = () => globalThis.speechSynthesis

export const systemSupported = () => Boolean(synth() && globalThis.SpeechSynthesisUtterance)

let voicesCache = null
let voicesAt = 0

/** Danh sách giọng; trên iOS danh sách về trễ nên chờ sự kiện `voiceschanged`. */
export const listVoices = () => {
    if (!systemSupported()) return Promise.resolve([])
    const now = synth().getVoices()
    if (now.length) return Promise.resolve(now)
    // Chưa có giọng: chỉ chờ một lần, không chờ lại trước mỗi câu đọc
    if (voicesCache && Date.now() - voicesAt < 15000) return voicesCache
    voicesAt = Date.now()
    voicesCache = new Promise(resolve => {
        let settled = false
        const finish = () => {
            if (settled) return
            settled = true
            resolve(synth().getVoices())
        }
        synth().addEventListener?.('voiceschanged', finish, { once: true })
        setTimeout(finish, 1200)
    })
    return voicesCache
}

export const vietnameseVoices = async () =>
    (await listVoices()).filter(v => /^vi([-_]|$)/i.test(v.lang))

// Máy đọc ổn định hơn với các câu ngắn; câu quá dài dễ bị cắt giữa chừng
export const splitForSpeech = (text, max = 220) => {
    const sentences = text.match(/[^.!?…。\n]+[.!?…。]*["”’)\]]*\s*|\n+/g) ?? [text]
    const out = []
    let current = ''
    const push = () => { if (current.trim()) out.push(current.trim()); current = '' }
    for (const sentence of sentences) {
        if (sentence.length > max) {
            push()
            // Câu rất dài: cắt theo dấu phẩy rồi theo khoảng trắng
            let rest = sentence
            while (rest.length > max) {
                let cut = rest.lastIndexOf(',', max)
                if (cut < max * 0.4) cut = rest.lastIndexOf(' ', max)
                if (cut <= 0) cut = max
                out.push(rest.slice(0, cut + 1).trim())
                rest = rest.slice(cut + 1)
            }
            current = rest
        } else if ((current + sentence).length > max) {
            push()
            current = sentence
        } else current += sentence
    }
    push()
    return out.filter(Boolean)
}

export class SystemVoice {
    #cancelled = false

    /** Đọc một đoạn văn; trả về khi đọc xong hoặc bị dừng. */
    async speak(text, { rate = 1, voiceURI = '' } = {}) {
        if (!systemSupported()) throw new Error('Thiết bị không hỗ trợ giọng đọc của máy')
        this.#cancelled = false
        const voices = await listVoices()
        const voice = voices.find(v => v.voiceURI === voiceURI)
            ?? voices.find(v => /^vi([-_]|$)/i.test(v.lang))
        for (const piece of splitForSpeech(text)) {
            if (this.#cancelled) return false
            await new Promise((resolve, reject) => {
                const utterance = new SpeechSynthesisUtterance(piece)
                utterance.lang = voice?.lang ?? 'vi-VN'
                // Một số máy từ chối đối tượng giọng: khi đó để hệ thống tự chọn theo ngôn ngữ
                try { if (voice) utterance.voice = voice } catch { /* dùng giọng mặc định */ }
                utterance.rate = rate
                utterance.onend = () => resolve()
                utterance.onerror = e => {
                    if (e.error === 'canceled' || e.error === 'interrupted') resolve()
                    else reject(new Error(`Giọng của máy báo lỗi: ${e.error}`))
                }
                synth().speak(utterance)
            })
        }
        return !this.#cancelled
    }

    cancel() {
        this.#cancelled = true
        try { synth()?.cancel() } catch { /* bỏ qua */ }
    }
}
