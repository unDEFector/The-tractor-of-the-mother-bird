import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft, BookOpen, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, History,
  Layers, Lightbulb, RotateCcw, Send, SquareTerminal, X,
} from 'lucide-react'
import { examples, exchange, newDraft, pretty } from './api'
import Shop from './Shop'
import { RequestPanel, ResponsePanel } from './Panels'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/cyrillic-400.css'
import './styles.css'
import './shop.css'

function Header({ online, open }) {
  return <header>
    <div className="container nav">
      <a className="back-store" href="#catalog"><ArrowLeft />В магазин</a>
      <nav>
        <span className="active"><SquareTerminal />Консоль</span>
        <button onClick={() => open('История')}><History />История</button>
      </nav>
      <div className={'online' + (online === false ? ' offline' : '')}>
        <span className="dot" />
        {online === null ? 'Проверка…' : online ? 'Сервер доступен' : 'Нет связи'}
      </div>
      <button className="help" onClick={() => open('Справка')} aria-label="Справка">
        <BookOpen /><span>Справка</span>
      </button>
    </div>
  </header>
}

function Examples({ load }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  useEffect(() => {
    function close(e) {
      if (e.key === 'Escape' || !root.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])

  return <div ref={root} className="examples">
    <button className="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Layers />Примеры<ChevronDown />
    </button>
    {open && <div className="menu">
      {examples.map(example => <button key={example.title}
        onClick={() => { load(newDraft(example)); setOpen(false) }}>
        <b className={example.method}>{example.method}</b>{example.title}
      </button>)}
    </div>}
  </div>
}

function Address({ draft, patch, send, pending }) {
  return <form className="address" onSubmit={e => { e.preventDefault(); send() }}>
    <div className={'method ' + draft.method}>
      <select aria-label="Метод HTTP" value={draft.method} onChange={e => patch({ method: e.target.value })}>
        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(method => <option key={method}>{method}</option>)}
      </select>
      <ChevronDown />
    </div>
    <label className="path">
      <span>{location.origin}</span>
      <input aria-label="Путь API" spellCheck="false" value={draft.path}
        onChange={e => patch({ path: e.target.value })} />
    </label>
    <button className="primary" disabled={pending}><Send />{pending ? 'Отправка…' : 'Отправить'}</button>
  </form>
}

const tips = [
  <>Откройте «Историю» и выберите запрос магазина. Измените <code>min_power</code> в адресе каталога или <code>quantity</code> в JSON заявки.</>,
  <>Выберите «Сравнить User-Agent» и замените значение в JSON на <code>Tractor/1.0</code>. Сравните заголовки двух запросов.</>,
  <>Добавьте заголовок <code>X-Lesson</code> со значением <code>one</code> и найдите его в поле <code>headers</code> ответа /api/echo.</>,
  <>В примере «Проверить поля» замените число <code>24</code> строкой <code>"24"</code>. Сервер вернёт ошибку 422.</>,
  <>Откройте «Закрытый профиль» и отправьте запрос. Получите токен во вкладке «Авторизация» и повторите запрос.</>,
]

function Tips() {
  const [step, setStep] = useState(0)
  return <aside>
    <span className="bulb"><Lightbulb /></span>
    <div><b>Попробуйте сами</b><p>{tips[step]}</p></div>
    <div className="pager">
      <button className="icon" aria-label="Предыдущая подсказка" onClick={() => setStep((step + tips.length - 1) % tips.length)}><ChevronLeft /></button>
      {step + 1} / {tips.length}
      <button className="icon" aria-label="Следующая подсказка" onClick={() => setStep((step + 1) % tips.length)}><ChevronRight /></button>
    </div>
  </aside>
}

function Dialog({ title, close, children }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} onClose={close} aria-label={title} onClick={e => {
    if (e.target === dialog.current) close()
  }}>
    <div className="dialog-content">
      <div className="panel-head"><h2>{title}</h2><button className="icon" aria-label="Закрыть" onClick={close}><X /></button></div>
      {children}
    </div>
  </dialog>
}

function Help() {
  return <div className="section">
    <h3>Как работает API</h3>
    <p>React отправляет HTTP-запрос по указанному адресу. FastAPI выбирает обработчик по пути и методу. В ответ приходят код состояния, заголовки и тело.</p>
    <h3>Из чего состоит запрос</h3>
    <p>GET получает данные, POST передаёт их на обработку. В примере /api/echo можно также попробовать PUT и PATCH. DELETE /api/token отзывает токен.</p>
    <p>Заголовок <code>Content-Type</code> указывает формат тела. Установите <code>application/json</code>. JSON передаётся текстом. Объект записывают в фигурных скобках, массив в квадратных. Строки и имена полей заключают в двойные кавычки. Числа, true, false и null пишут без кавычек.</p>
    <h3>Доступ по токену</h3>
    <p>Выберите «Закрытый профиль» и нажмите «Отправить». Получите токен на вкладке «Авторизация». При следующей отправке клиент добавит заголовок <code>Authorization: Bearer …</code>. Проверку выполняет сервер. Используйте только учебные данные.</p>
    <h3>Как читать ответ</h3>
    <p>200 и 201 означают успех. 400 указывает на неверный JSON, 401 на ошибку авторизации, 404 на неизвестный адрес, 405 на неподходящий метод, 415 на неверный Content-Type, 422 на ошибку в полях.</p>
    <a href="/docs" target="_blank" rel="noreferrer">Документация FastAPI <ExternalLink /></a>
  </div>
}

const noAuth = { enabled: false, token: '' }

function Lab({ auth, setAuth, history, setHistory, record }) {
  const [draft, setDraft] = useState(() => history[0]?.draft ?? newDraft())
  const [result, setResult] = useState(history[0]?.response)
  const [pending, setPending] = useState(false)
  const [dialog, setDialog] = useState('')
  const initialLoad = useRef(!history.length)
  const [requestTab, setRequestTab] = useState(0)
  const [responseTab, setResponseTab] = useState(0)
  const [expanded, setExpanded] = useState('')
  const [message, notify] = useState('')
  const [online, setOnline] = useState(null)
  const patch = change => setDraft(prev => ({ ...prev, ...change }))
  useEffect(() => {
    if (initialLoad.current && history.length) {
      initialLoad.current = false
      setResult(history[0].response)
    }
  }, [history])

  async function send(request = draft, credentials = auth) {
    if (pending) return
    setPending(true)
    if (expanded === 'request-only') setExpanded('')
    notify('')
    setResponseTab(0)
    try {
      const response = await exchange(request, credentials)
      setResult(response)
      setOnline(response.status < 500)
      if (response.data?.access_token && request.path === '/api/token') {
        setAuth({
          enabled: true, token: response.data.access_token,
          expiresAt: Date.now() + response.data.expires_in * 1000,
        })
        notify('Токен добавлен во вкладку «Авторизация».')
      }
      if (response.data?.revoked || response.status === 401) {
        const sent = response.sentHeaders.find(([key]) => key === 'authorization')?.[1]
        setAuth(current => sent === 'Bearer ' + current.token.trim()
          ? { ...current, reason: current.reason || (response.data?.revoked ? 'Отозван' : 'Отклонён сервером') }
          : current)
      }
      record(request, response)
    } catch (error) {
      if (error instanceof TypeError) {
        setOnline(false)
        setResult({ error: 'Нет связи с FastAPI. Запустите сервер и повторите запрос.' })
      } else {
        setResult({ error: error.message })
      }
    } finally {
      setPending(false)
    }
  }

  // Просмотр истории не должен повторно отправлять заявку.
  useEffect(() => {
    async function ping() {
      try {
        const response = await fetch('/api/health')
        setOnline(response.ok && (await response.json()).status === 'ok')
      } catch {
        setOnline(false)
      }
    }
    ping()
    const timer = setInterval(ping, 30000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => notify(''), 4000)
    return () => clearTimeout(timer)
  }, [message])

  useEffect(() => {
    function keydown(event) {
      if (dialog) return
      if (event.key === 'Escape') setExpanded('')
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        send()
      }
    }
    document.addEventListener('keydown', keydown, true)
    return () => document.removeEventListener('keydown', keydown, true)
  })

  function load(next, previous = null) {
    setDraft(next)
    setResult(previous)
    setRequestTab(0)
    setResponseTab(0)
    setDialog('')
    setExpanded('')
    notify('')
  }

  function reset() {
    setAuth(noAuth)
    load(newDraft())
  }

  function tokenRequest(method) {
    const tokenDraft = { path: '/api/token', headers: [], method, body: '' }
    send(tokenDraft, method === 'POST' ? noAuth : { ...auth, enabled: true })
  }

  const expand = name => ({ active: expanded === name, toggle: () => setExpanded(expanded ? '' : name) })

  return <>
    <Header online={online} open={setDialog} />
    <main className="container">
      <div className="title">
        <h1>Запросы магазина</h1>
        <div className="actions">
          <button className="text-button reset" onClick={reset}><RotateCcw />Сбросить</button>
          <Examples load={load} />
        </div>
      </div>
      <Address {...{ draft, patch, send, pending }} />
      <div className={'panels ' + expanded}>
        <RequestPanel {...{ draft, patch, auth, setAuth, tokenRequest, pending, notify }}
          tab={requestTab} setTab={setRequestTab} expand={expand('request-only')} />
        <ResponsePanel {...{ result, pending, notify }}
          tab={responseTab} setTab={setResponseTab} expand={expand('response-only')} />
      </div>
      <Tips />
    </main>
    {message && <div role="status" className="toast">{message}</div>}
    {dialog && <Dialog title={dialog} close={() => setDialog('')}>
      {dialog === 'Справка' ? <Help /> : <div className="section history">
        {history.length ? <>
          <p>Выберите запрос и посмотрите сохранённый ответ. При повторной отправке токен берётся из вкладки «Авторизация».</p>
          {history.map(({ draft, response, time }, index) =>
            <button key={index} onClick={() => load(draft, response)}>
              <b className={draft.method}>{draft.method}</b><code>{draft.path}</code>
              <span className={'status ' + (response.status >= 400 ? 'bad' : '')}>{response.status}</span>{time}
            </button>
          )}
          <button className="secondary" onClick={() => setHistory([])}>Очистить историю</button>
        </> : <p>Здесь появятся последние 25 запросов этой вкладки.</p>}
      </div>}
    </Dialog>}
  </>
}

function App() {
  const [lab, setLab] = useState(location.hash === '#api')
  const [history, setHistory] = useState([])
  const [auth, setAuth] = useState(noAuth)
  useEffect(() => {
    function navigate() {
      setLab(location.hash === '#api')
      requestAnimationFrame(() => {
        if (location.hash === '#catalog') document.getElementById('catalog')?.scrollIntoView()
        else window.scrollTo(0, 0)
      })
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  function record(request, result) {
    const headers = request.headers.filter(row => row.name.trim().toLowerCase() !== 'authorization')
    const response = {
      ...result,
      sentHeaders: result.sentHeaders.map(([name, value]) => [name, name === 'authorization' ? 'Bearer ***' : value]),
    }
    if (result.data?.access_token) {
      response.data = { ...result.data, access_token: '***' }
      response.raw = pretty(response.data)
    }
    const entry = { draft: { ...request, headers }, response, time: new Date().toLocaleTimeString('ru') }
    setHistory(prev => [entry, ...prev].slice(0, 25))
  }

  async function shopRequest(path, method = 'GET', body, credentials = noAuth) {
    const draft = newDraft({ path, method, body })
    const response = await exchange(draft, credentials)
    record(draft, response)
    if (response.status >= 400) {
      const error = new Error(response.data?.detail || 'Сервер недоступен.')
      error.status = response.status
      throw error
    }
    return response.data
  }

  async function submitOrder(body) {
    let credentials = auth
    if (!auth.enabled || !auth.expiresAt || auth.reason || auth.expiresAt <= Date.now() + 2000) {
      const token = await shopRequest('/api/token', 'POST')
      credentials = { enabled: true, token: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 }
      setAuth(credentials)
    }
    try {
      return await shopRequest('/api/orders', 'POST', body, credentials)
    } catch (error) {
      if (error.status === 401) setAuth(noAuth)
      throw error
    }
  }

  return <>
    <div hidden={lab}><Shop request={shopRequest} submitOrder={submitOrder} hidden={lab} /></div>
    {lab && <Lab {...{ auth, setAuth, history, setHistory, record }} />}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
