// Lớp lưu trữ IndexedDB: sách, tệp gốc, ảnh bìa, cài đặt và bộ đệm âm thanh.

const DB_NAME = 'thu-phong'
const DB_VERSION = 1

let dbPromise

const wrap = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
})

const done = tx => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch bị huỷ'))
})

export const openDB = () => dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains('books'))
            db.createObjectStore('books', { keyPath: 'id' })
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files')
        if (!db.objectStoreNames.contains('covers')) db.createObjectStore('covers')
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
        if (!db.objectStoreNames.contains('audio')) {
            const store = db.createObjectStore('audio', { keyPath: 'key' })
            store.createIndex('used', 'used')
        }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Cơ sở dữ liệu đang bị khoá'))
})

const store = async (name, mode = 'readonly') => {
    const db = await openDB()
    const tx = db.transaction(name, mode)
    return { tx, store: tx.objectStore(name) }
}

export const get = async (name, key) => {
    const { store: s } = await store(name)
    return wrap(s.get(key))
}

export const getAll = async name => {
    const { store: s } = await store(name)
    return wrap(s.getAll())
}

export const put = async (name, value, key) => {
    const { tx, store: s } = await store(name, 'readwrite')
    if (key === undefined) s.put(value)
    else s.put(value, key)
    return done(tx)
}

export const del = async (name, key) => {
    const { tx, store: s } = await store(name, 'readwrite')
    s.delete(key)
    return done(tx)
}

export const clear = async name => {
    const { tx, store: s } = await store(name, 'readwrite')
    s.clear()
    return done(tx)
}

// ---------- Sách ----------

export const listBooks = () => getAll('books')
export const getBook = id => get('books', id)
export const saveBook = book => put('books', book)

export const updateBook = async (id, patch) => {
    const db = await openDB()
    const tx = db.transaction('books', 'readwrite')
    const s = tx.objectStore('books')
    const book = await wrap(s.get(id))
    if (!book) return null
    Object.assign(book, patch)
    s.put(book)
    await done(tx)
    return book
}

export const addBook = async (book, data, cover) => {
    const db = await openDB()
    const tx = db.transaction(['books', 'files', 'covers'], 'readwrite')
    tx.objectStore('books').put(book)
    tx.objectStore('files').put(data, book.id)
    if (cover) tx.objectStore('covers').put(cover, book.id)
    return done(tx)
}

export const deleteBook = async id => {
    const db = await openDB()
    const tx = db.transaction(['books', 'files', 'covers'], 'readwrite')
    tx.objectStore('books').delete(id)
    tx.objectStore('files').delete(id)
    tx.objectStore('covers').delete(id)
    return done(tx)
}

export const getFile = id => get('files', id)
export const getCover = id => get('covers', id)
export const putCover = (id, cover) => put('covers', cover, id)

// ---------- Bộ đệm âm thanh (xoá mục dùng lâu nhất khi vượt hạn mức) ----------

export const getAudio = async key => {
    const item = await get('audio', key)
    if (!item) return null
    item.used = Date.now()
    put('audio', item).catch(() => {})
    return item
}

export const putAudio = async (key, data, mime, limitBytes) => {
    await put('audio', { key, data, mime, size: data.byteLength, used: Date.now() })
    if (limitBytes) await trimAudio(limitBytes)
}

export const audioUsage = async () => {
    const { store: s } = await store('audio')
    return new Promise((resolve, reject) => {
        let bytes = 0, count = 0
        const request = s.openCursor()
        request.onsuccess = () => {
            const cursor = request.result
            if (!cursor) return resolve({ bytes, count })
            bytes += cursor.value.size ?? 0
            count++
            cursor.continue()
        }
        request.onerror = () => reject(request.error)
    })
}

export const trimAudio = async limitBytes => {
    let { bytes } = await audioUsage()
    if (bytes <= limitBytes) return
    const { tx, store: s } = await store('audio', 'readwrite')
    const request = s.index('used').openCursor()
    request.onsuccess = () => {
        const cursor = request.result
        if (!cursor || bytes <= limitBytes) return
        bytes -= cursor.value.size ?? 0
        cursor.delete()
        cursor.continue()
    }
    return done(tx)
}

export const estimateStorage = async () => {
    try {
        const { usage, quota } = await navigator.storage.estimate()
        return { usage, quota }
    } catch {
        return {}
    }
}

export const requestPersistence = async () => {
    try {
        if (await navigator.storage.persisted()) return true
        return await navigator.storage.persist()
    } catch {
        return false
    }
}
