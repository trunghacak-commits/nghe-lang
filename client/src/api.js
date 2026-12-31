import { useCallback, useEffect, useRef, useState } from 'react'

export async function api(path, body) {
  let res
  try {
    res = await fetch('/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check your connection and try again.'), { status: 0 })
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !path.endsWith('/login')) window.dispatchEvent(new Event('session-expired'))
  if (!res.ok) throw Object.assign(new Error(data.error || 'The server is not ready. Try again in a few seconds.'), { status: res.status })
  return data
}

// Đọc dữ liệu và tự hỏi lại theo chu kỳ (FR08: 10 giây). Lỗi thì giữ số liệu cũ trên màn hình.
export function usePoll(path, seconds = 10) {
  const [state, setState] = useState({ data: null, error: null, at: null })
  const seq = useRef(0)
  const refresh = useCallback(async () => {
    const mine = ++seq.current
    try {
      const data = await api(path)
      if (mine === seq.current) setState({ data, error: null, at: Date.now() })
    } catch (error) {
      if (mine === seq.current) setState((s) => ({ ...s, error }))
    }
  }, [path])
  useEffect(() => {
    setState({ data: null, error: null, at: null })
    refresh()
    const timer = seconds ? setInterval(refresh, seconds * 1000) : null
    return () => { clearInterval(timer); seq.current++ }
  }, [refresh, seconds])
  const setData = (data) => { seq.current++; setState({ data, error: null, at: Date.now() }) }
  return { ...state, refresh, setData }
}

// Chạy một thao tác, khóa nút trong lúc chờ và giữ thông báo lỗi.
export function useAction() {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const run = async (name, fn) => {
    setBusy(name)
    setError('')
    try { return await fn() } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  return { busy, error, setError, run }
}
