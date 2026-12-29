import { lazy, Suspense, useEffect, useState } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, Braces, Check, Clock3, Copy, Database, Eye, EyeOff,
  KeyRound, ListFilter, Maximize2, Minimize2, Plus, Trash2, WrapText,
} from 'lucide-react'

import { acceptsBody, pretty } from './api'

const JsonEditor = lazy(() => import('./Editor'))

function Editor(props) {
  return <Suspense fallback={<div className="empty">Загрузка редактора…</div>}>
    <JsonEditor {...props} />
  </Suspense>
}

function CopyButton({ value, notify }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      notify('Нет доступа к буферу обмена. Выделите текст и нажмите Ctrl+C.')
    }
  }
  return <button className="icon" title="Копировать" aria-label="Копировать" onClick={copy}>
    {copied ? <Check /> : <Copy />}
  </button>
}

function Expand({ active, toggle }) {
  const title = active ? 'Свернуть' : 'Развернуть'
  return <button className="icon" title={title} aria-label={title} onClick={toggle}>
    {active ? <Minimize2 /> : <Maximize2 />}
  </button>
}

function Tabs({ items, selected, onSelect }) {
  return <div className="tabs">
    {items.map((item, index) =>
      <button key={index} aria-pressed={selected === index} onClick={() => onSelect(index)}>
        {item}
      </button>
    )}
  </div>
}

function AgentHeader({ draft, patch }) {
  let data
  try {
    data = JSON.parse(draft.body)
  } catch {
    return <p>Исправьте JSON на вкладке «Тело», чтобы изменить User-Agent.</p>
  }
  if (!data || Array.isArray(data) || typeof data !== 'object') {
    return <p>Для второго запроса укажите объект JSON на вкладке «Тело».</p>
  }
  return <div className="agent-header">
    <b>Второй запрос · Python → /api/echo</b>
    <p>Это значение передаётся в JSON первого запроса. Python использует его как заголовок второго.</p>
    <label>User-Agent
      <textarea rows={4} spellCheck="false" placeholder="По умолчанию Chrome 124"
        value={data['User-Agent'] ?? ''}
        onChange={event => patch({ body: pretty({ ...data, 'User-Agent': event.target.value }) })} />
    </label>
  </div>
}

function HeaderRows({ draft, patch }) {
  const { headers } = draft
  function edit(index, change) {
    patch({ headers: headers.map((row, i) => i === index ? { ...row, ...change } : row) })
  }
  return <div className="section">
    <p>Заголовки описывают запрос. Отключите галочку, чтобы исключить заголовок при отправке.</p>
    {headers.map(({ name, value, enabled }, index) =>
      <div className="header-row" key={index}>
        <input type="checkbox" checked={enabled} aria-label={'Передавать заголовок ' + (index + 1)}
          onChange={e => edit(index, { enabled: e.target.checked })} />
        <input placeholder="Имя" aria-label={'Имя ' + (index + 1)} value={name}
          onChange={e => edit(index, { name: e.target.value })} />
        <input placeholder="Значение" aria-label={'Значение ' + (index + 1)} value={value}
          onChange={e => edit(index, { value: e.target.value })} />
        <button className="icon" aria-label="Удалить заголовок" title="Удалить заголовок"
          onClick={() => patch({ headers: headers.filter((_, i) => i !== index) })}><Trash2 /></button>
      </div>
    )}
    <button className="secondary" onClick={() => patch({ headers: [...headers, { name: '', value: '', enabled: true }] })}>
      <Plus /> Добавить заголовок
    </button>
    {draft.path === '/api/user-agent'
      ? <AgentHeader draft={draft} patch={patch} />
      : <p>Эхо возвращает User-Agent браузера, Content-Type, заголовки X-* и скрытый Authorization. Для изменения User-Agent откройте пример «Сравнить User-Agent».</p>}
  </div>
}

function TokenStatus({ auth }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!auth.expiresAt || auth.reason) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [auth.expiresAt, auth.reason])

  if (auth.reason) return <span className="status bad">{auth.reason}</span>
  if (!auth.expiresAt) return null
  const seconds = Math.ceil((auth.expiresAt - now) / 1000)
  if (seconds <= 0) return <span className="status bad">Срок истёк</span>
  return <span className="status">Осталось {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
}

function Auth({ auth, setAuth, tokenRequest, pending }) {
  const [visible, setVisible] = useState(false)
  return <div className="section auth">
    <div className="token-title"><b>Bearer-токен</b><TokenStatus key={auth.expiresAt} auth={auth} /></div>
    <p>Получите учебный токен на 5 минут или вставьте свой тестовый токен без префикса Bearer.</p>
    <div className="token">
      <input placeholder="Токен" aria-label="Токен" autoComplete="off"
        type={visible ? 'text' : 'password'} value={auth.token}
        onChange={e => setAuth({ enabled: true, token: e.target.value })} />
      <button className="icon" aria-label={visible ? 'Скрыть токен' : 'Показать токен'}
        onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>
    </div>
    <label className="check"><input type="checkbox" checked={auth.enabled}
      onChange={e => setAuth({ ...auth, enabled: e.target.checked })} />Отправлять Authorization: Bearer …</label>
    <div className="actions">
      <button className="secondary" disabled={pending} onClick={() => tokenRequest('POST')}>
        <KeyRound />Получить токен
      </button>
      <button className="secondary" disabled={pending || !auth.token.trim() || !!auth.reason} onClick={() => tokenRequest('DELETE')}>
        Отозвать
      </button>
    </div>
    <p>Для проверки выберите «Закрытый профиль» в примерах и отправьте запрос. После отзыва старый токен можно отправить снова и получить 401.</p>
  </div>
}

export function RequestPanel({ draft, patch, auth, setAuth, tokenRequest, pending, tab, setTab, notify, expand }) {
  const count = draft.headers.filter(row => row.enabled && row.name.trim()).length
  function format() {
    try {
      patch({ body: pretty(JSON.parse(draft.body)) })
    } catch {
      notify('Проверьте синтаксис JSON. Можно отправить запрос и увидеть ошибку сервера.')
    }
  }

  return <section className="panel" aria-label="Запрос">
    <div className="panel-head">
      <h2><span className="badge"><ArrowUpRight /></span>Запрос</h2>
      <Expand {...expand} />
    </div>
    <Tabs selected={tab} onSelect={setTab} items={[
      'Тело', <>Заголовки <small>{count}</small></>,
      <>Авторизация {auth.enabled && auth.token && <KeyRound size={14} aria-label="Токен включён" />}</>,
    ]} />
    {tab === 0 && (acceptsBody(draft) ? <>
      {draft.path === '/api/user-agent' && <p className="lab-note">Отредактируйте JSON. FastAPI передаст это значение в заголовке второго запроса к /api/echo. Сравните его с User-Agent браузера. Эта строка не подтверждает IP-адрес или личность клиента.</p>}
      {draft.path.split('?')[0] === '/api/orders' && <p className="lab-note">Каждая успешная отправка с токеном сохранит новую заявку в SQLite. Используйте вымышленные контакты.</p>}
      <div className="tools">
        <span className="language"><Braces />JSON</span>
        <button className="text-button" onClick={format}><ListFilter />Форматировать</button>
        <CopyButton value={draft.body} notify={notify} />
      </div>
      <Editor value={draft.body} onChange={body => patch({ body })} label="Тело запроса" />
    </> : <div className="empty">
      <Braces />
      <b>Запрос без тела</b>
      {draft.method === 'GET' ? 'Параметры GET укажите в адресе после знака вопроса.' : 'Для этого запроса тело не требуется.'}
    </div>)}
    {tab === 1 && <HeaderRows draft={draft} patch={patch} />}
    {tab === 2 && <Auth {...{ auth, setAuth, tokenRequest, pending }} />}
  </section>
}

function ResponseMeta({ result }) {
  const { status, statusText, duration, bytes } = result
  return <div className="meta">
    <span className={'status ' + (status >= 400 ? 'bad' : '')}>{status} {statusText}</span>
    <span title="Время до получения тела"><Clock3 />{duration} мс</span>
    <span title="Размер тела в UTF-8"><Database />{bytes} Б</span>
  </div>
}

function SentRequest({ result }) {
  return <div className="section">
    <b>Последний отправленный запрос</b>
    <p>Показаны заголовки, заданные приложением. Браузер может добавить свои или исключить служебные. Токен скрыт.</p>
    <pre>{result.method} {result.path}{'\n'}
      {result.sentHeaders.map(([name, value]) => name + ': ' + (name === 'authorization' ? (value.startsWith('Bearer ') ? 'Bearer ***' : '***') : value)).join('\n')}
      {'\n\n'}{result.sentBody}</pre>
  </div>
}

export function ResponsePanel({ result, pending, tab, setTab, notify, expand }) {
  const [raw, setRaw] = useState(false)
  useEffect(() => { setRaw(false) }, [result])
  const isJson = result?.data !== undefined
  const body = isJson && !raw ? pretty(result.data) : result?.raw

  return <section className="panel response" aria-label="Ответ">
    <div className="panel-head">
      <h2><span className="badge"><ArrowDownLeft /></span>Ответ</h2>
      {result?.status && !pending && <ResponseMeta result={result} />}
      <Expand {...expand} />
    </div>
    <Tabs selected={tab} onSelect={setTab} items={[
      'Тело', <>Заголовки {result?.headers && <small>{result.headers.length}</small>}</>, 'Что отправили',
    ]} />
    {pending || !result?.status ? <div className="empty" role="status">
      <ArrowDownLeft />{pending ? 'Ждём ответ…' : result?.error || 'Отправьте запрос, чтобы увидеть ответ сервера.'}
    </div> : <>
      {tab === 0 && <>
        <div className="tools">
          <span className="language"><Braces />{isJson && !raw ? 'JSON' : 'Текст'}</span>
          {isJson && <button className="text-button" onClick={() => setRaw(!raw)}>
            <WrapText />{raw ? 'Форматировать' : 'Исходный вид'}
          </button>}
          <CopyButton value={body} notify={notify} />
        </div>
        <Editor label="Тело ответа" value={body} plain={raw || !isJson} />
      </>}
      {tab === 1 && <dl className="section">
        {result.headers.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      </dl>}
      {tab === 2 && <SentRequest result={result} />}
    </>}
  </section>
}
