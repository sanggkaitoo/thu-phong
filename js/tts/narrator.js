// Bộ điều khiển nghe đọc: lấy văn bản theo lượt, tạo giọng (Gemini hoặc giọng của máy),
// phát nối tiếp, bám theo vị trí đang đọc, hẹn giờ tắt và điều khiển từ màn hình khoá.
import { settings } from '../settings.js'
import * as db from '../db.js'
import { toast } from '../ui.js'
import { TextSource } from './source.js'
import { synthesize, stylePromptOf } from './gemini.js'
import { SystemVoice, systemSupported } from './system.js'
import { silentAudioURL, sha1Hex } from './wav.js'

const SYSTEM_CHUNK = 1200

const FALLBACK_MESSAGES = {
    nokey: 'Chưa có khoá API Gemini, chuyển sang giọng của máy',
    quota: 'Các khoá Gemini đã hết lượt, chuyển sang giọng của máy',
    auth: 'Khoá Gemini không hợp lệ, chuyển sang giọng của máy',
    network: 'Mất kết nối tới Gemini, chuyển sang giọng của máy',
    model: 'Không dùng được mô hình giọng đọc, chuyển sang giọng của máy',
}

export class Narrator extends EventTarget {
    /** @type {'idle' | 'loading' | 'playing' | 'paused'} */
    state = 'idle'
    message = ''
    engine = null
    sleepUntil = 0

    #reader
    #source
    #audio = new Audio()
    #system = new SystemVoice()
    #chunks = []
    #ended = false       // đã gom tới hết sách
    #cursor = null
    #index = 0
    #itemIndex = -1
    #shownKey = null
    #token = 0
    #abort = null
    #building = Promise.resolve()
    #release = null      // giải phóng lời hứa đang chờ phát xong
    #gate = null
    #openGate = null
    #audioActive = false
    #internalPause = false
    #sleepTimer = null
    #urls = new Set()

    constructor(reader) {
        super()
        this.#reader = reader
        this.#source = new TextSource(reader)
        const audio = this.#audio
        audio.preload = 'auto'
        audio.setAttribute('playsinline', '')
        audio.addEventListener('ended', () => this.#release?.({ ended: true }))
        audio.addEventListener('error', () => {
            if (this.#audioActive) this.#release?.({ error: true })
        })
        audio.addEventListener('timeupdate', () => this.#follow())
        // Tạm dừng/phát từ bên ngoài (tai nghe, màn hình khoá, cuộc gọi đến)
        audio.addEventListener('pause', () => {
            if (this.#internalPause || !this.#audioActive || audio.ended) return
            if (this.state === 'playing') this.#enterPause()
        })
        audio.addEventListener('play', () => {
            if (this.#audioActive && this.state === 'paused') {
                this.#openGate?.()
                this.#set('playing')
            }
        })
    }

    get active() { return this.state !== 'idle' }
    get supported() { return this.#source.supported }
    get currentText() {
        return this.#chunks[this.#index]?.items?.[Math.max(0, this.#itemIndex)]?.text ?? ''
    }

    #set(state, message = '') {
        this.state = state
        this.message = message
        if ('mediaSession' in navigator)
            navigator.mediaSession.playbackState = state === 'playing' ? 'playing'
                : state === 'idle' ? 'none' : 'paused'
        this.dispatchEvent(new Event('change'))
    }

    #chooseEngine() {
        const s = settings()
        if (s.ttsEngine === 'gemini' && s.geminiKeys?.length) return 'gemini'
        if (s.ttsEngine === 'gemini') toast(FALLBACK_MESSAGES.nokey)
        return 'system'
    }

    // ---------- Điều khiển ----------

    async play() {
        if (this.state === 'paused') return this.resume()
        if (this.state !== 'idle') return
        if (!this.supported) return toast('Truyện tranh không có chữ để đọc thành tiếng')
        this.engine = this.#chooseEngine()
        if (this.engine === 'system' && !systemSupported())
            return toast('Thiết bị này không có giọng đọc của máy')
        // Phải gọi ngay trong lúc người dùng chạm thì iOS mới cho phát tiếng về sau
        this.#unlock()
        this.#setupMediaSession()
        const token = ++this.#token
        this.#reset()
        this.#source.forget()
        this.#set('loading', 'Đang chuẩn bị…')
        try {
            this.#cursor = await this.#source.currentPosition()
        } catch (e) {
            console.error(e)
            this.#cursor = { section: 0, block: 0 }
        }
        if (token === this.#token) this.#run(token)
    }

    pause() {
        if (this.state !== 'playing' && this.state !== 'loading') return
        this.#internalPause = true
        try { this.#audio.pause() } finally { this.#internalPause = false }
        if (this.engine === 'system') this.#system.cancel()
        this.#enterPause()
    }

    #enterPause() {
        this.#gate ??= new Promise(resolve => { this.#openGate = resolve })
        this.#set('paused', 'Đang tạm dừng')
    }

    resume() {
        if (this.state !== 'paused') return
        const open = this.#openGate
        this.#gate = null
        this.#openGate = null
        if (this.#audioActive) {
            this.#audio.play().then(() => this.#set('playing'))
                .catch(() => this.#set('paused', 'Chạm nút phát để tiếp tục'))
        } else this.#set(this.engine === 'gemini' ? 'loading' : 'playing', this.engine === 'gemini' ? 'Đang tạo giọng đọc…' : '')
        open?.()
    }

    toggle() {
        if (this.state === 'idle') return this.play()
        if (this.state === 'paused') return this.resume()
        return this.pause()
    }

    stop() {
        this.#token++
        this.#interrupt()
        this.#reset()
        this.setSleep(0, { silent: true })
        this.#reader.clearSpoken()
        this.engine = null
        this.#set('idle')
    }

    /** Sang lượt kế tiếp hoặc quay lại lượt trước. */
    skip(direction) {
        if (!this.active) return
        const token = ++this.#token
        this.#interrupt()
        this.#index = Math.max(0, this.#index + direction)
        this.#itemIndex = -1
        this.#set('loading', 'Đang chuẩn bị…')
        this.#run(token)
    }

    /** Tua trong lượt đang phát (chỉ với giọng AI). */
    seek(seconds) {
        if (!this.#audioActive) return
        const { duration, currentTime } = this.#audio
        if (!Number.isFinite(duration)) return
        this.#audio.currentTime = Math.min(Math.max(0, currentTime + seconds), Math.max(0, duration - 0.2))
    }

    /** Áp dụng lại cài đặt giọng: đọc lại từ đoạn đang đọc bằng cấu hình mới. */
    restart() {
        if (!this.active) return
        const item = this.#chunks[this.#index]?.items?.[Math.max(0, this.#itemIndex)]
        const position = item?.pos ?? this.#chunks[this.#index]?.start ?? this.#cursor
        const wasPaused = this.state === 'paused'
        const token = ++this.#token
        this.#interrupt()
        this.#reset()
        this.#source.forget()
        this.engine = this.#chooseEngine()
        this.#cursor = position
        if (wasPaused) return this.#finish('')
        this.#set('loading', 'Đang chuẩn bị…')
        this.#run(token)
    }

    setRate(rate) {
        this.#audio.playbackRate = rate
    }

    setSleep(minutes, { silent = false } = {}) {
        clearTimeout(this.#sleepTimer)
        this.#sleepTimer = null
        this.sleepUntil = 0
        if (minutes > 0) {
            this.sleepUntil = Date.now() + minutes * 60000
            this.#sleepTimer = setTimeout(() => {
                this.sleepUntil = 0
                this.pause()
                toast('Hết giờ hẹn: đã tạm dừng đọc')
                this.dispatchEvent(new Event('change'))
            }, minutes * 60000)
        }
        if (!silent) this.dispatchEvent(new Event('change'))
    }

    // ---------- Nội bộ ----------

    #unlock() {
        const audio = this.#audio
        this.#internalPause = true
        audio.loop = true
        audio.src = silentAudioURL()
        audio.play().catch(() => {}).finally(() => { this.#internalPause = false })
        if (systemSupported()) {
            try {
                const warmUp = new SpeechSynthesisUtterance(' ')
                warmUp.volume = 0
                speechSynthesis.speak(warmUp)
            } catch { /* bỏ qua */ }
        }
    }

    #keepAlive() {
        if (this.#audioActive) return
        const audio = this.#audio
        this.#internalPause = true
        audio.loop = true
        if (audio.src !== silentAudioURL()) audio.src = silentAudioURL()
        audio.play().catch(() => {}).finally(() => { this.#internalPause = false })
    }

    #interrupt() {
        this.#abort?.abort()
        this.#abort = null
        this.#internalPause = true
        try { this.#audio.pause() } finally { this.#internalPause = false }
        this.#audioActive = false
        this.#system.cancel()
        const release = this.#release
        this.#release = null
        release?.({ cancelled: true })
        const open = this.#openGate
        this.#gate = null
        this.#openGate = null
        open?.()
    }

    #reset() {
        for (const url of this.#urls) URL.revokeObjectURL(url)
        this.#urls.clear()
        this.#chunks = []
        this.#ended = false
        this.#index = 0
        this.#itemIndex = -1
        this.#shownKey = null
        this.#building = Promise.resolve()
    }

    #finish(message) {
        this.#token++
        this.#interrupt()
        this.#reader.clearSpoken()
        if (message) toast(message)
        this.setSleep(0, { silent: true })
        this.#set('idle')
    }

    // Gom lượt đọc theo thứ tự; nối tiếp nhau để phần nạp trước không giẫm lên vòng phát
    #chunkAt(index) {
        const task = this.#building.then(async () => {
            while (this.#chunks.length <= index && !this.#ended) {
                const size = this.engine === 'gemini' ? settings().chunkSize : SYSTEM_CHUNK
                const chunk = await this.#source.chunk(this.#cursor, size)
                if (!chunk || chunk.empty) {
                    this.#ended = chunk?.empty ?? true
                    break
                }
                this.#chunks.push(chunk)
                this.#cursor = chunk.next
            }
            return this.#chunks[index] ?? null
        })
        this.#building = task.catch(() => {})
        return task
    }

    async #run(token) {
        try {
            while (token === this.#token) {
                const chunk = await this.#chunkAt(this.#index)
                if (token !== this.#token) return
                if (!chunk) {
                    return this.#finish(this.#ended === 'scan'
                        ? 'PDF này là ảnh quét, không có lớp chữ để đọc'
                        : this.#chunks.length ? 'Đã đọc hết sách' : 'Không tìm thấy chữ để đọc')
                }
                if (this.engine === 'gemini') this.#prefetch(this.#index + 1, token)
                await this.#playChunk(chunk, token)
                if (token !== this.#token) return
                this.#index++
                this.#itemIndex = -1
            }
        } catch (e) {
            console.error(e)
            if (token === this.#token) this.#finish(`Lỗi nghe đọc: ${e?.message ?? e}`)
        }
    }

    async #prefetch(index, token) {
        try {
            const chunk = await this.#chunkAt(index)
            if (!chunk || token !== this.#token || chunk.audio) return
            chunk.audio = this.#synth(chunk)
            chunk.audio.catch(() => {})
        } catch (e) {
            console.debug('Không nạp trước được lượt kế tiếp', e)
        }
    }

    async #synth(chunk) {
        const s = settings()
        const key = await sha1Hex([s.geminiVoice, stylePromptOf(s), chunk.text].join('\u0001'))
        let cached = null
        try { cached = await db.getAudio(key) } catch { /* bộ đệm không dùng được */ }
        let data = cached?.data, mime = cached?.mime
        if (!data) {
            this.#abort ??= new AbortController()
            const result = await synthesize(chunk.text, { signal: this.#abort.signal })
            data = result.data
            mime = result.mime
            if (s.audioCacheMB > 0)
                db.putAudio(key, data, mime, s.audioCacheMB * 1024 * 1024).catch(() => {})
        }
        const url = URL.createObjectURL(new Blob([data], { type: mime }))
        this.#urls.add(url)
        return url
    }

    async #playChunk(chunk, token) {
        if (this.engine === 'gemini') {
            if (this.state !== 'paused') this.#set('loading', 'Đang tạo giọng đọc…')
            this.#keepAlive()
            let url
            try {
                chunk.audio ??= this.#synth(chunk)
                url = await chunk.audio
            } catch (e) {
                chunk.audio = null
                if (token !== this.#token || e?.kind === 'aborted') return
                console.warn(e)
                if (!systemSupported()) throw e
                toast(FALLBACK_MESSAGES[e?.kind] ?? `${e?.message ?? 'Lỗi tạo giọng'}. Chuyển sang giọng của máy`, { duration: 4500 })
                this.engine = 'system'
                this.dispatchEvent(new Event('change'))
            }
            if (token !== this.#token) return
            if (url) {
                const result = await this.#playURL(url, chunk, token)
                if (token !== this.#token || !result?.error) return
                // Tệp âm thanh hỏng: đọc lượt này bằng giọng của máy
                if (!systemSupported()) return
            }
        }
        await this.#speakSystem(chunk, token)
    }

    async #playURL(url, chunk, token) {
        if (this.state === 'paused' && this.#gate) await this.#gate
        if (token !== this.#token) return
        const audio = this.#audio
        this.#internalPause = true
        audio.loop = false
        audio.src = url
        audio.playbackRate = settings().ttsRate
        this.#internalPause = false
        this.#itemIndex = -1
        this.#audioActive = true
        const finished = new Promise(resolve => { this.#release = resolve })
        try {
            await audio.play()
            audio.playbackRate = settings().ttsRate
            if (token === this.#token) this.#set('playing')
        } catch (e) {
            if (token !== this.#token) return
            console.warn('Trình duyệt chưa cho phát tiếng', e)
            this.#gate ??= new Promise(resolve => { this.#openGate = resolve })
            this.#set('paused', 'Chạm nút phát để tiếp tục')
        }
        const result = await finished
        if (this.#release) this.#release = null
        this.#audioActive = false
        return result
    }

    async #speakSystem(chunk, token) {
        // Dừng tiếng im lặng giữ phiên để không tranh kênh âm thanh với giọng của máy
        this.#internalPause = true
        try { this.#audio.pause() } finally { this.#internalPause = false }
        const s = settings()
        for (let i = Math.max(0, this.#itemIndex); i < chunk.items.length; i++) {
            if (token !== this.#token) return
            if (this.state === 'paused' && this.#gate) {
                await this.#gate
                if (token !== this.#token) return
            }
            this.#itemIndex = i
            this.#show(chunk.items[i])
            if (this.state !== 'playing') this.#set('playing')
            const done = await this.#system.speak(chunk.items[i].text, {
                rate: settings().ttsRate, voiceURI: s.systemVoice,
            })
            if (token !== this.#token) return
            if (!done) i--   // bị tạm dừng giữa chừng: đọc lại đoạn này khi tiếp tục
        }
    }

    // Bám theo đoạn đang được đọc dựa trên tỉ lệ thời gian phát
    #follow() {
        if (!this.#audioActive) return
        const chunk = this.#chunks[this.#index]
        const { duration, currentTime } = this.#audio
        if (!chunk || !Number.isFinite(duration) || duration <= 0) return
        const target = currentTime / duration * chunk.text.length
        let sum = 0, index = chunk.items.length - 1
        for (let i = 0; i < chunk.items.length; i++) {
            sum += chunk.items[i].text.length + 1
            if (sum > target) { index = i; break }
        }
        if (index !== this.#itemIndex) {
            this.#itemIndex = index
            this.#show(chunk.items[index])
        }
    }

    #show(item) {
        if (!item) return
        const key = item.cfi ?? `page:${item.page}`
        if (key === this.#shownKey) return
        this.#shownKey = key
        if (item.cfi) this.#reader.showSpoken(item.cfi)
        else if (item.page != null && this.#reader.location?.section?.current !== item.page)
            this.#reader.view?.goTo(item.page)
        this.dispatchEvent(new Event('progress'))
    }

    #setupMediaSession() {
        if (!('mediaSession' in navigator)) return
        const { record } = this.#reader
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: record?.title ?? 'Thư Phòng',
                artist: record?.author || 'Thư Phòng',
                album: 'Thư Phòng',
                artwork: [{ src: new URL('../../icons/icon-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }],
            })
            const handlers = {
                play: () => this.resume(),
                pause: () => this.pause(),
                stop: () => this.stop(),
                nexttrack: () => this.skip(1),
                previoustrack: () => this.skip(-1),
                seekbackward: e => this.seek(-(e.seekOffset ?? 10)),
                seekforward: e => this.seek(e.seekOffset ?? 10),
            }
            for (const [action, handler] of Object.entries(handlers)) {
                try { navigator.mediaSession.setActionHandler(action, handler) } catch { /* không hỗ trợ */ }
            }
        } catch (e) {
            console.debug('Media Session không dùng được', e)
        }
    }
}
