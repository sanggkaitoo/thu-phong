// Bổ sung vài hàm JavaScript mới mà Safari trên iOS đời cũ (trước 17.4) chưa có.

if (!Object.groupBy) Object.groupBy = (items, callback) => {
    const out = Object.create(null)
    let i = 0
    for (const item of items) (out[callback(item, i++)] ??= []).push(item)
    return out
}

if (!Map.groupBy) Map.groupBy = (items, callback) => {
    const out = new Map()
    let i = 0
    for (const item of items) {
        const key = callback(item, i++)
        if (out.has(key)) out.get(key).push(item)
        else out.set(key, [item])
    }
    return out
}

if (!Promise.withResolvers) Promise.withResolvers = function () {
    let resolve, reject
    const promise = new this((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

for (const type of [Array, Uint8Array]) {
    if (!type.prototype.findLastIndex) Object.defineProperty(type.prototype, 'findLastIndex', {
        configurable: true, writable: true,
        value(callback, thisArg) {
            for (let i = this.length - 1; i >= 0; i--)
                if (callback.call(thisArg, this[i], i, this)) return i
            return -1
        },
    })
    if (!type.prototype.findLast) Object.defineProperty(type.prototype, 'findLast', {
        configurable: true, writable: true,
        value(callback, thisArg) {
            const i = this.findLastIndex(callback, thisArg)
            return i < 0 ? undefined : this[i]
        },
    })
}
