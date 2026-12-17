// Từ điển thay thế: sửa cách phát âm khi nghe, hoặc thay cả chữ hiển thị lẫn giọng đọc.

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const isWordChar = ch => /[\p{L}\p{N}]/u.test(ch)

const compile = rule => {
    const from = rule.from ?? ''
    if (!from) return null
    // Chỉ khớp nguyên từ khi mẫu bắt đầu/kết thúc bằng chữ hoặc số
    const before = isWordChar(from[0]) ? '(?<![\\p{L}\\p{N}])' : ''
    const after = isWordChar(from[from.length - 1]) ? '(?![\\p{L}\\p{N}])' : ''
    try {
        return new RegExp(before + escapeRegExp(from) + after, rule.matchCase === false ? 'giu' : 'gu')
    } catch {
        return null
    }
}

/**
 * @param {string} text
 * @param {{ from: string, to: string, scope: 'both' | 'tts', matchCase?: boolean }[]} rules
 * @param {'read' | 'tts' | 'ttsOnly'} target  'read': chỉ luật áp cho cả đọc lẫn nghe;
 *   'tts': mọi luật; 'ttsOnly': chỉ luật riêng cho phần nghe
 */
export const applyDictionary = (text, rules, target) => {
    let out = text
    for (const rule of rules ?? []) {
        if (target === 'read' && rule.scope !== 'both') continue
        if (target === 'ttsOnly' && rule.scope !== 'tts') continue
        const pattern = compile(rule)
        if (pattern) out = out.replace(pattern, () => rule.to ?? '')
    }
    return out
}

export const hasReadingRules = rules => (rules ?? []).some(r => r.scope === 'both' && r.from)

/** Thay chữ ngay trong tài liệu của chương đang hiển thị. */
export const applyToDocument = (doc, rules) => {
    if (!hasReadingRules(rules) || !doc?.body) return
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
    const nodes = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node)
    for (const node of nodes) {
        const parent = node.parentElement?.localName
        if (parent === 'script' || parent === 'style') continue
        const replaced = applyDictionary(node.nodeValue, rules, 'read')
        if (replaced !== node.nodeValue) node.nodeValue = replaced
    }
}

// ---------- Nhập/xuất dạng văn bản: mỗi dòng "gốc => thay thế", thêm " | nghe" nếu chỉ áp khi nghe ----------

export const rulesToText = rules => (rules ?? [])
    .map(r => `${r.from} => ${r.to}${r.scope === 'tts' ? ' | nghe' : ''}`)
    .join('\n')

export const textToRules = text => {
    const rules = []
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim()
        if (!line || line.startsWith('#')) continue
        const m = /^(.*?)\s*(?:=>|=)\s*(.*?)(?:\s*\|\s*(nghe|tts))?$/i.exec(line)
        if (!m || !m[1]) continue
        rules.push({ from: m[1], to: m[2] ?? '', scope: m[3] ? 'tts' : 'both', matchCase: true })
    }
    return rules
}
