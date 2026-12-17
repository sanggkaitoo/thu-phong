// Dựng "sách" trong bộ nhớ từ danh sách chương HTML, theo giao diện sách mà foliate-js dùng.

export const escapeHTML = text => String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const BASE_CSS = `
    body { margin: 0; line-height: 1.6; }
    p { margin: 0; text-indent: 1.4em; }
    p.first, p.center { text-indent: 0; }
    p.center { text-align: center; }
    h1, h2, h3, h4 { line-height: 1.25; margin: 1.2em 0 0.8em; text-align: center; break-after: avoid; }
    h1 { font-size: 1.5em; } h2 { font-size: 1.3em; } h3 { font-size: 1.15em; } h4 { font-size: 1em; }
    img { max-width: 100%; height: auto; }
    table { border-collapse: collapse; margin: 1em auto; max-width: 100%; }
    td, th { border: 1px solid currentColor; padding: 0.25em 0.5em; vertical-align: top; }
    td p { text-indent: 0; }
    .blank { height: 0.8em; }
`

const wrapDocument = (title, lang, bodyHTML) => `<!DOCTYPE html>
<html lang="${escapeHTML(lang)}"><head><meta charset="utf-8">
<title>${escapeHTML(title)}</title><style>${BASE_CSS}</style></head>
<body>${bodyHTML}</body></html>`

/**
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.author]
 * @param {string} [options.language]
 * @param {{ title: string, html: string }[]} options.chapters
 * @param {() => void} [options.onDestroy]
 */
export const makeHtmlBook = ({ title, author, language = 'vi', chapters, onDestroy }) => {
    const urls = new Map()
    const documentOf = i => wrapDocument(chapters[i].title, language, chapters[i].html)

    const book = {
        metadata: { title, author, language },
        rendition: {},
        dir: 'ltr',
    }
    book.sections = chapters.map((chapter, i) => ({
        id: i,
        size: chapter.html.length,
        linear: 'yes',
        load: () => {
            if (!urls.has(i)) urls.set(i, URL.createObjectURL(
                new Blob([documentOf(i)], { type: 'text/html' })))
            return urls.get(i)
        },
        unload: () => {
            const url = urls.get(i)
            if (url) URL.revokeObjectURL(url)
            urls.delete(i)
        },
        createDocument: () => new DOMParser().parseFromString(documentOf(i), 'text/html'),
    }))
    book.toc = chapters.map((chapter, i) => ({ label: chapter.title, href: `sec:${i}` }))
    const indexOf = href => {
        const i = Number(String(href).replace(/^sec:/, ''))
        return Number.isInteger(i) && i >= 0 && i < chapters.length ? i : 0
    }
    book.resolveHref = href => ({ index: indexOf(href), anchor: doc => doc.body })
    book.splitTOCHref = href => [indexOf(href), null]
    book.getTOCFragment = doc => doc.documentElement
    book.isExternal = href => /^(https?|mailto|tel):/i.test(href)
    book.destroy = () => {
        for (const url of urls.values()) URL.revokeObjectURL(url)
        urls.clear()
        onDestroy?.()
    }
    return book
}
