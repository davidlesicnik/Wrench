let opening: Promise<IDBDatabase> | undefined

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('wrench-maintenance', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('records')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch(error => {
    opening = undefined
    throw error
  })
  return opening
}

export async function stored<T>(key: string): Promise<T | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction('records').objectStore('records').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function save<T>(key: string, value: T) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('records', 'readwrite')
    transaction.objectStore('records').put(value, key)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function moveRecords<T extends { id: string }>(source: string, destination: string, prepare: (item: T) => T | undefined) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('records', 'readwrite')
    const records = transaction.objectStore('records')
    const from = records.get(source)
    const to = records.get(destination)
    to.onsuccess = () => {
      const legacy: T[] | undefined = from.result
      if (!legacy?.length) return
      const imported = legacy.map(prepare).filter(item => item !== undefined)
      if (!imported.length) return
      const current: T[] = to.result ?? []
      const importedIds = new Set(imported.map(item => item.id))
      records.put([...current, ...imported.filter(item => !current.some(row => row.id === item.id))], destination)
      const retained = legacy.filter(item => !importedIds.has(item.id))
      if (retained.length) records.put(retained, source)
      else records.delete(source)
    }
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}
