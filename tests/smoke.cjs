// Kiểm thử nhanh trên trình duyệt giả lập iPhone (Chromium + Playwright).
//
//   python3 tests/make_samples.py /tmp/thu-phong-samples
//   python3 -m http.server 8765 --bind 127.0.0.1      (chạy ở thư mục gốc của dự án)
//   node tests/smoke.cjs /tmp/thu-phong-samples http://127.0.0.1:8765/
//
// Kịch bản: nhập mọi tệp mẫu, mở từng cuốn và lật trang, rồi nghe đọc với máy chủ Gemini giả lập.
const { chromium, devices } = require('playwright')
const fs = require('fs')
const path = require('path')

const samples = process.argv[2] ?? '/tmp/thu-phong-samples'
const url = process.argv[3] ?? 'http://127.0.0.1:8765/'

const tone = seconds => {
    const n = Math.floor(24000 * seconds)
    const buf = Buffer.alloc(n * 2)
    for (let i = 0; i < n; i++)
        buf.writeInt16LE(Math.round(Math.sin(i / 24000 * 2 * Math.PI * 330) * 3000), i * 2)
    return buf.toString('base64')
}

const main = async () => {
    const failures = []
    const check = (ok, label) => {
        console.log(`${ok ? '  đạt ' : '  LỖI '} ${label}`)
        if (!ok) failures.push(label)
    }
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
    const context = await browser.newContext({ ...devices['iPhone 14'] })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))

    let calls = 0
    await page.route('https://generativelanguage.googleapis.com/**', route => {
        calls++
        const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
        if (route.request().headers()['x-goog-api-key']?.endsWith('-1'))
            return route.fulfill({ status: 429, headers, body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }) })
        return route.fulfill({
            status: 200, headers,
            body: JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: tone(1.5) } }] } }] }),
        })
    })

    await page.goto(url)
    await page.waitForFunction(() => globalThis.thuPhong)

    console.log('Nhập sách')
    const files = fs.readdirSync(samples).map(f => path.join(samples, f))
    await page.setInputFiles('#file-input', files)
    await page.waitForFunction(() => document.getElementById('toast')?.classList.contains('show')
        || document.querySelector('.dialog'), null, { timeout: 120000 })
    const dialog = await page.$('.dialog')
    if (dialog) {
        console.log('   ', (await dialog.innerText()).replace(/\n+/g, ' | '))
        await page.click('.dialog .btn')
    }
    const books = await page.evaluate(async () =>
        (await thuPhong.db.listBooks()).map(b => ({ id: b.id, file: b.fileName, format: b.format })))
    check(books.length >= files.length - 1, `nhập được ${books.length}/${files.length} tệp (tệp trùng nội dung bị bỏ qua)`)

    console.log('Mở và lật trang')
    for (const book of books) {
        await page.evaluate(id => document.querySelector(`.book[data-id="${id}"] .book-open`).click(), book.id)
        await page.waitForFunction(() => document.querySelector('.reader-loading')?.hidden, null, { timeout: 30000 })
        await page.waitForTimeout(500)
        const where = () => page.evaluate(() => `${document.querySelector('.reader-bottom output')?.textContent} ${thuPhong.reader.location?.cfi ?? ''}`)
        const before = await where()
        const text = await page.evaluate(() =>
            (thuPhong.reader.view?.renderer.getContents()[0]?.doc?.body?.innerText ?? '').trim().slice(0, 40))
        await page.evaluate(() => thuPhong.reader.next())
        await page.waitForTimeout(600)
        const after = await where()
        const opened = await page.evaluate(() => Boolean(thuPhong.reader.view))
        check(opened && (book.format === 'cbz' || text.length > 0) && before !== after,
            `${book.file} [${book.format}] ${before.split(' ')[0]} → ${after.split(' ')[0]} "${text.replace(/\s+/g, ' ')}"`)
        await page.evaluate(() => thuPhong.reader.close())
        await page.waitForTimeout(300)
    }

    console.log('Nghe đọc (Gemini giả lập: khoá 1 hết lượt, khoá 2 dùng được)')
    const epub = books.find(b => b.format === 'epub') ?? books.find(b => b.format === 'txt')
    await page.evaluate(() => thuPhong.setSettings({
        geminiKeys: ['AIzaSy-khoa-gia-lap-de-kiem-thu-1', 'AIzaSy-khoa-gia-lap-de-kiem-thu-2'], chunkSize: 1500,
    }))
    await page.evaluate(id => document.querySelector(`.book[data-id="${id}"] .book-open`).click(), epub.id)
    await page.waitForFunction(() => document.querySelector('.reader-loading')?.hidden && thuPhong.reader.view)
    await page.waitForTimeout(500)
    await page.click('#tts-button')
    await page.waitForSelector('.sheet.show .player-controls')
    await page.evaluate(async () => { globalThis.__narrator = await thuPhong.reader.narrator() })
    await page.click('.player-controls .main')
    await page.waitForFunction(() => __narrator.state === 'playing', null, { timeout: 15000 })
    check(true, 'phát được sau khi tự chuyển sang khoá thứ hai')
    const first = await page.evaluate(() => __narrator.currentText)
    await page.waitForTimeout(2500)
    const later = await page.evaluate(() => __narrator.currentText)
    check(first !== later, 'vị trí đọc tiến dần theo âm thanh')
    await page.evaluate(() => __narrator.pause())
    check(await page.evaluate(() => __narrator.state === 'paused'), 'tạm dừng')
    await page.evaluate(() => __narrator.stop())
    check(await page.evaluate(() => __narrator.state === 'idle'), 'dừng hẳn')
    check(calls >= 2, `đã gọi Gemini ${calls} lần`)

    check(errors.length === 0, `không có lỗi JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`)
    await browser.close()
    console.log(failures.length ? `\n${failures.length} mục lỗi` : '\nTất cả đều đạt')
    process.exit(failures.length ? 1 : 0)
}

main().catch(e => { console.error(e); process.exit(1) })
