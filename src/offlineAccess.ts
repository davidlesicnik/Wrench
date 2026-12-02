import { useEffect, useState } from 'react'

export type Owner = { account: string, scope: string }

export function ownerHeaders({ account, scope }: Owner): Record<string, string> {
  return account ? { 'X-Wrench-Account': account, 'X-Wrench-Garage': scope } : {}
}

export function vehicleRequest(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (!navigator.onLine && (!init.method || init.method === 'GET') && navigator.serviceWorker?.controller) {
    headers.set('X-Wrench-Offline-Only', '1')
  }
  return fetch(path, { ...init, headers })
}

export function savedAt(response: Response) {
  return Number(response.headers.get('X-Wrench-Saved-At')) || 0
}

const supported = typeof window !== 'undefined' && import.meta.env.PROD
  && 'serviceWorker' in navigator && Boolean(navigator.locks)
let registration: Promise<ServiceWorkerRegistration> | undefined

async function offlineMessage(action: 'status' | 'enable-offline' | 'clear-offline') {
  let worker = navigator.serviceWorker.controller
  if (!worker) {
    registration ??= navigator.serviceWorker.register('/maintenance-worker.js').catch(error => {
      registration = undefined
      throw error
    })
    await registration
    worker = (await navigator.serviceWorker.ready).active
  }
  if (!worker) throw new Error('Offline access is unavailable in this browser.')
  return new Promise<Owner | null>((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject(new Error('Offline setup took too long. Try again online.'))
    }, 120_000)
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout)
      channel.port1.close()
      if (data.error) reject(new Error(data.error))
      else resolve(data.owner ? { account: data.owner.account, scope: data.owner.garage } : null)
    }
    worker.postMessage(action, [channel.port2])
  })
}

export function useOfflineAccess(recheckGarage: () => void) {
  const [owner, setOwner] = useState<Owner | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!supported) return
    let mounted = true
    const read = () => { void offlineMessage('status').then(value => {
      if (mounted) setOwner(value)
    }).catch(() => {}) }
    const changed = (event: MessageEvent) => {
      if (event.data !== 'wrench-offline-access-changed') return
      setOwner(null)
      recheckGarage()
    }
    read()
    navigator.serviceWorker.addEventListener('controllerchange', read)
    navigator.serviceWorker.addEventListener('message', changed)
    window.addEventListener('online', read)
    return () => {
      mounted = false
      navigator.serviceWorker.removeEventListener('controllerchange', read)
      navigator.serviceWorker.removeEventListener('message', changed)
      window.removeEventListener('online', read)
    }
  }, [recheckGarage])

  async function change(action: 'enable-offline' | 'clear-offline') {
    setBusy(true)
    setError('')
    try {
      setOwner(await offlineMessage(action))
      recheckGarage()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change offline access.')
    } finally { setBusy(false) }
  }
  return { supported, owner, busy, error, change }
}
