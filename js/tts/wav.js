// Tiện ích âm thanh: giải mã base64, bọc PCM thành WAV, tạo đoạn im lặng.

export const base64ToBytes = base64 => {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
}

/** Bọc dữ liệu PCM 16 bit (little-endian) thành tệp WAV. */
export const pcmToWav = (pcm, sampleRate = 24000, channels = 1) => {
    const header = new ArrayBuffer(44)
    const view = new DataView(header)
    const write = (offset, text) => {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
    }
    const bytesPerSample = 2
    write(0, 'RIFF')
    view.setUint32(4, 36 + pcm.byteLength, true)
    write(8, 'WAVE')
    write(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, channels, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * channels * bytesPerSample, true)
    view.setUint16(32, channels * bytesPerSample, true)
    view.setUint16(34, 8 * bytesPerSample, true)
    write(36, 'data')
    view.setUint32(40, pcm.byteLength, true)
    const out = new Uint8Array(44 + pcm.byteLength)
    out.set(new Uint8Array(header), 0)
    out.set(pcm, 44)
    return out.buffer
}

/** Đổi PCM 16 bit big-endian sang little-endian (audio/L16 theo chuẩn là big-endian). */
export const swapBytes16 = bytes => {
    const out = new Uint8Array(bytes.length)
    for (let i = 0; i + 1 < bytes.length; i += 2) {
        out[i] = bytes[i + 1]
        out[i + 1] = bytes[i]
    }
    return out
}

let silenceURL
/** Địa chỉ một đoạn WAV im lặng, dùng để giữ phiên âm thanh trong lúc chờ tạo giọng. */
export const silentAudioURL = () => {
    silenceURL ??= URL.createObjectURL(
        new Blob([pcmToWav(new Uint8Array(8000 * 2 * 2), 8000)], { type: 'audio/wav' }))
    return silenceURL
}

export const sha1Hex = async text => {
    const data = new TextEncoder().encode(text)
    try {
        const digest = await crypto.subtle.digest('SHA-1', data)
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
    } catch {
        let x = 2166136261
        for (const b of data) x = Math.imul(x ^ b, 16777619) >>> 0
        return `${data.length}-${x.toString(16)}`
    }
}
