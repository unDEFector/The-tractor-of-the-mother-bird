import student from './student.json'

export const pretty = (value) => JSON.stringify(value, null, 2)

const order = { tractor_id: 1, name: 'Анна', phone: '+70000000000', quantity: 1 }
const agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

export const examples = [
  { title: 'Каталог тракторов', method: 'GET', path: '/api/tractors' },
  { title: 'Фильтр по мощности', method: 'GET', path: '/api/tractors?min_power=150&sort=price' },
  { title: 'Заявка на трактор', method: 'POST', path: '/api/orders', body: order },
  { title: 'Сравнить User-Agent', method: 'POST', path: '/api/user-agent', body: { 'User-Agent': agent } },
  { title: 'Эхо запроса', method: 'POST', path: '/api/echo', body: order },
  { title: 'Проверить поля', method: 'POST', path: '/api/users', body: student },
  { title: 'Ошибка в типе данных', method: 'POST', path: '/api/users', body: { ...student, age: '24' } },
  { title: 'Получить токен', method: 'POST', path: '/api/token' },
  { title: 'Закрытый профиль', method: 'GET', path: '/api/profile' },
  { title: 'Отозвать токен', method: 'DELETE', path: '/api/token' },
]

export function newDraft(example = examples[0]) {
  const headers = [{ name: 'X-Client', value: 'AgroTrack', enabled: true }]
  // TODO 1. Только для примера «Эхо запроса» добавь заголовок X-Lesson со значением tractor.
  // Проверь example.path через if. Добавь объект по образцу X-Client в конец
  // массива через headers.push(...). Заголовок должен быть включён.

  if (example.body) {
    headers.unshift({ name: 'Content-Type', value: 'application/json', enabled: true })
  }
  return {
    method: example.method,
    path: example.path,
    body: example.body ? pretty(example.body) : '',
    headers,
  }
}

export function acceptsBody({ method, path }) {
  return !['GET', 'DELETE'].includes(method) && path.split('?')[0] !== '/api/token'
}

export function buildRequest(draft, auth) {
  if (!draft.path.startsWith('/api/')) throw Error('Введите локальный путь, который начинается с /api/.')
  const url = new URL(draft.path, location.origin)
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/') ||
      url.hash) {
    throw Error('Проверьте адрес. Используйте локальный путь /api/ без фрагмента #.')
  }

  const headers = new Headers()
  for (const row of draft.headers) {
    const name = row.name.trim()
    if (!row.enabled || (!name && !row.value)) continue
    if (!/^[!#$%&'*+.^_|`~0-9A-Za-z-]+$/.test(name)) {
      throw Error('Укажите имя заголовка латиницей без пробелов.')
    }
    if (/[^ -\x7e]/.test(row.value)) {
      throw Error('Используйте латиницу в значениях заголовков.')
    }
    if (name.toLowerCase() === 'user-agent') throw Error('Для изменения User-Agent выберите пример «Сравнить User-Agent» и отредактируйте JSON второго запроса.')
    if (headers.has(name)) throw Error('Заголовок ' + name + ' задан дважды.')
    headers.set(name, row.value)
  }
  if (auth.enabled && auth.token.trim()) {
    if (headers.has('Authorization')) throw Error('Укажите Authorization только в одной вкладке.')
    if (!/^[!-~]+$/.test(auth.token.trim())) throw Error('Проверьте символы в токене.')
    headers.set('Authorization', 'Bearer ' + auth.token.trim())
  }

  // Blob без типа позволяет отправить запрос даже без Content-Type.
  const body = acceptsBody(draft) && draft.body ? new Blob([draft.body]) : undefined
  return { headers, body, method: draft.method, redirect: 'error' }
}

export async function exchange(draft, auth) {
  const options = buildRequest(draft, auth)
  const start = performance.now()
  const response = await fetch(draft.path, options)
  const raw = await response.text()
  const duration = Math.round(performance.now() - start)
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    // Прокси может вернуть простой текст, если FastAPI недоступен.
  }

  return {
    path: draft.path,
    method: draft.method,
    sentHeaders: Array.from(options.headers),
    sentBody: options.body ? draft.body : '',
    status: response.status,
    statusText: response.statusText,
    duration,
    bytes: new Blob([raw]).size,
    headers: Array.from(response.headers),
    raw,
    data,
  }
}
