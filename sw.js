// Service worker của Thư Phòng: lưu sẵn mã ứng dụng để mở được khi không có mạng.
// Đổi số phiên bản mỗi lần phát hành để máy người dùng nhận bản mới.
const VERSION = 'v1.0.1'
const CACHE = `thu-phong-${VERSION}`

const CORE = [
    "./",
    "css/app.css",
    "fonts/be-vietnam-pro-italic-400-latin-ext.woff2",
    "fonts/be-vietnam-pro-italic-400-latin.woff2",
    "fonts/be-vietnam-pro-italic-400-vietnamese.woff2",
    "fonts/be-vietnam-pro-italic-700-latin-ext.woff2",
    "fonts/be-vietnam-pro-italic-700-latin.woff2",
    "fonts/be-vietnam-pro-italic-700-vietnamese.woff2",
    "fonts/be-vietnam-pro-normal-400-latin-ext.woff2",
    "fonts/be-vietnam-pro-normal-400-latin.woff2",
    "fonts/be-vietnam-pro-normal-400-vietnamese.woff2",
    "fonts/be-vietnam-pro-normal-700-latin-ext.woff2",
    "fonts/be-vietnam-pro-normal-700-latin.woff2",
    "fonts/be-vietnam-pro-normal-700-vietnamese.woff2",
    "fonts/fonts.css",
    "fonts/licenses/OFL-bevietnampro.txt",
    "fonts/licenses/OFL-literata.txt",
    "fonts/licenses/OFL-lora.txt",
    "fonts/licenses/OFL-nunito.txt",
    "fonts/literata-italic-400-700-latin-ext.woff2",
    "fonts/literata-italic-400-700-latin.woff2",
    "fonts/literata-italic-400-700-vietnamese.woff2",
    "fonts/literata-normal-400-700-latin-ext.woff2",
    "fonts/literata-normal-400-700-latin.woff2",
    "fonts/literata-normal-400-700-vietnamese.woff2",
    "fonts/lora-italic-400-700-latin-ext.woff2",
    "fonts/lora-italic-400-700-latin.woff2",
    "fonts/lora-italic-400-700-vietnamese.woff2",
    "fonts/lora-normal-400-700-latin-ext.woff2",
    "fonts/lora-normal-400-700-latin.woff2",
    "fonts/lora-normal-400-700-vietnamese.woff2",
    "fonts/nunito-italic-400-800-latin-ext.woff2",
    "fonts/nunito-italic-400-800-latin.woff2",
    "fonts/nunito-italic-400-800-vietnamese.woff2",
    "fonts/nunito-normal-400-800-latin-ext.woff2",
    "fonts/nunito-normal-400-800-latin.woff2",
    "fonts/nunito-normal-400-800-vietnamese.woff2",
    "icons/apple-touch-icon.png",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "index.html",
    "js/app.js",
    "js/backup.js",
    "js/db.js",
    "js/formats/docx.js",
    "js/formats/open.js",
    "js/formats/textbook.js",
    "js/formats/txt.js",
    "js/formats/vn-legacy.js",
    "js/importer.js",
    "js/library.js",
    "js/polyfills.js",
    "js/reader.js",
    "js/settings-panel.js",
    "js/settings.js",
    "js/tts/dictionary.js",
    "js/tts/gemini.js",
    "js/tts/narrator.js",
    "js/tts/panel.js",
    "js/tts/source.js",
    "js/tts/system.js",
    "js/tts/wav.js",
    "js/ui.js",
    "manifest.webmanifest",
    "vendor/fflate.js",
    "vendor/foliate-js/comic-book.js",
    "vendor/foliate-js/epub.js",
    "vendor/foliate-js/epubcfi.js",
    "vendor/foliate-js/fb2.js",
    "vendor/foliate-js/fixed-layout.js",
    "vendor/foliate-js/mobi.js",
    "vendor/foliate-js/overlayer.js",
    "vendor/foliate-js/paginator.js",
    "vendor/foliate-js/pdf.js",
    "vendor/foliate-js/progress.js",
    "vendor/foliate-js/search.js",
    "vendor/foliate-js/text-walker.js",
    "vendor/foliate-js/vendor/fflate.js",
    "vendor/foliate-js/vendor/pdfjs/annotation_layer_builder.css",
    "vendor/foliate-js/vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc",
    "vendor/foliate-js/vendor/pdfjs/pdf.mjs",
    "vendor/foliate-js/vendor/pdfjs/pdf.worker.mjs",
    "vendor/foliate-js/vendor/pdfjs/text_layer_builder.css",
    "vendor/foliate-js/vendor/pdfjs/wasm/jbig2.wasm",
    "vendor/foliate-js/vendor/pdfjs/wasm/openjpeg.wasm",
    "vendor/foliate-js/vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js",
    "vendor/foliate-js/vendor/pdfjs/wasm/qcms_bg.wasm",
    "vendor/foliate-js/vendor/zip.js",
    "vendor/foliate-js/view.js"
]

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE)
        // Nạp từng tệp để một tệp lỗi không làm hỏng cả lần cài đặt
        await Promise.all(CORE.map(async path => {
            try {
                const response = await fetch(path, { cache: 'reload' })
                if (response.ok) await cache.put(path, response)
            } catch (e) {
                console.warn('Không lưu sẵn được', path, e)
            }
        }))
        await self.skipWaiting()
    })())
})

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys())
            if (key.startsWith('thu-phong-') && key !== CACHE) await caches.delete(key)
        await self.clients.claim()
    })())
})

self.addEventListener('fetch', event => {
    const { request } = event
    if (request.method !== 'GET') return
    const url = new URL(request.url)
    // Chỉ xử lý tệp của chính ứng dụng; lời gọi tới Gemini đi thẳng ra mạng
    if (url.origin !== self.location.origin) return

    event.respondWith((async () => {
        const cache = await caches.open(CACHE)
        if (request.mode === 'navigate') {
            try {
                const fresh = await fetch(request)
                if (fresh.ok) cache.put('./', fresh.clone())
                return fresh
            } catch {
                return (await cache.match('./')) ?? (await cache.match('index.html')) ?? Response.error()
            }
        }
        const cached = await cache.match(request, { ignoreSearch: true })
        const refresh = fetch(request).then(response => {
            if (response.ok) cache.put(request, response.clone())
            return response
        }).catch(() => null)
        if (cached) {
            event.waitUntil(refresh)
            return cached
        }
        return (await refresh) ?? Response.error()
    })())
})
