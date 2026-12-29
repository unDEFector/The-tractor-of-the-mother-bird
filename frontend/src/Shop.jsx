import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowRight, ArrowUpDown, Check, ChevronDown, CodeXml, Fuel, Gauge,
  Heart, Menu, RotateCcw, Search, Settings2, X,
} from 'lucide-react'

const money = amount => amount.toLocaleString('ru-RU') + ' ₽'
const defaults = { brand: '', power: '', sort: '' }
const information = {
  'Доставка': 'Трактор можно забрать со склада или заказать перевозку на низкорамной платформе. Укажите модель и оставьте заявку, чтобы согласовать маршрут и стоимость с менеджером.',
  'О магазине': 'АгроТрак — учебный магазин сельхозтехники. Модели, характеристики и цены приведены для примера. Заявки остаются в локальной базе данных. Мы не принимаем оплату и не доставляем технику.',
}

function Picture({ item }) {
  return <div className={'tractor-photo photo-' + item.id} role="img" aria-label={item.brand + ' ' + item.model} />
}

function Specs({ item }) {
  return <div className="specs">
    <span><Gauge />{item.power} л. с.</span>
    <span><Settings2 />{item.engine.toLocaleString('ru')} л</span>
    <span><Fuel />Дизель</span>
  </div>
}

function Select({ label, value, change, children, sort }) {
  return <label className={sort ? 'sort-by' : 'filter-by'}>
    {sort && <ArrowUpDown />}
    <select aria-label={label} value={value} onChange={e => change(e.target.value)}>{children}</select>
    <ChevronDown />
  </label>
}

function Modal({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="shop-dialog" ref={ref} aria-label={title} onCancel={close}
    onClick={e => { if (e.target === ref.current) close() }}>
    <div>
      <div className="modal-top">
        <h2>{title}</h2><button aria-label="Закрыть" onClick={close}><X /></button>
      </div>
      {children}
    </div>
  </dialog>
}

function Order({ item, submitOrder, close }) {
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [order, setOrder] = useState(null)
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const phone = form.get('phone').trim()
    const name = form.get('name').trim()
    if (name.length < 2) return setError('Введите имя из двух или более символов.')
    if (!/^\+?[0-9 ()-]+$/.test(phone) || !/^\d{10,15}$/.test(phone.replace(/\D/g, ''))) {
      return setError('Проверьте номер телефона. В нём должно быть от 10 до 15 цифр.')
    }
    setPending(true)
    setError('')
    try {
      setOrder(await submitOrder({ tractor_id: item.id, name, phone, quantity: Number(quantity) }))
    } catch (e) {
      setError(e instanceof TypeError ? 'Нет связи с магазином.' : e.message)
    } finally {
      setPending(false)
    }
  }
  return <Modal title={item.brand + ' ' + item.model} close={close}>
    {order ? <div className="receipt" role="status">
      <Check /><h3>Заявка №{order.id} принята</h3>
      <p>{order.quantity} шт. на сумму {money(order.total)}</p>
      <p>Это учебная заявка. Она сохранена только на этом компьютере.</p>
      <button className="go" onClick={close}>Вернуться в каталог</button>
      <a href="#api"><CodeXml />Посмотреть запрос API</a>
    </div> : <>
      <Picture item={item} />
      <Specs item={item} />
      <p>{item.description}</p>
      <form onSubmit={submit}>
        <label>Имя<input name="name" required maxLength={80} placeholder="Анна" /></label>
        <label>Телефон<input type="tel" name="phone" required maxLength={25} placeholder="+7 000 000-00-00" /></label>
        <div className="total">
          <label>Количество<input type="number" value={quantity} onChange={e => setQuantity(e.target.value)} required min={1} max={99} /></label>
          <strong>{money(item.price * Number(quantity))}</strong>
        </div>
        <small>Учебная заявка без оплаты. Используйте вымышленные данные.</small>
        {error && <p role="alert">{error}</p>}
        <button className="go" disabled={pending}>{pending ? 'Отправка…' : 'Отправить заявку'}<ArrowRight /></button>
      </form>
    </>}
  </Modal>
}

export default function Shop({ request, submitOrder, hidden }) {
  const [items, setItems] = useState([])
  const [brands, setBrands] = useState([])
  const [filters, setFilters] = useState(defaults)
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState(() => JSON.parse(localStorage.getItem('agro-favorites') || '[]'))
  const [savedOnly, setSavedOnly] = useState(false)
  const [modal, setModal] = useState(null)
  const [menu, setMenu] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const update = patch => setFilters(prev => ({ ...prev, ...patch }))
  const visible = items.filter(item => (!savedOnly || favorites.includes(item.id)) &&
    (item.brand + ' ' + item.model).toLowerCase().includes(query.trim().toLowerCase()))

  useEffect(() => {
    if (hidden) {
      setModal(null)
      setMenu(false)
    }
  }, [hidden])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams()
    const [min, max] = filters.power.split('-')
    if (filters.brand) params.set('brand', filters.brand)
    if (min) params.set('min_power', min)
    if (max) params.set('max_power', max)
    if (filters.sort) params.set('sort', filters.sort)
    setLoading(true)
    setError('')
    request('/api/tractors' + (params.size ? '?' + params : ''))
      .then(data => {
        if (!active) return
        setItems(data)
        if (!params.size) setBrands([...new Set(data.map(item => item.brand))])
      })
      .catch(() => { if (active) setError('Не удалось загрузить каталог.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filters, retry])

  function toggle(id) {
    const next = favorites.includes(id) ? favorites.filter(n => n !== id) : [...favorites, id]
    setFavorites(next)
    localStorage.setItem('agro-favorites', JSON.stringify(next))
  }

  function reset() {
    setSavedOnly(false)
    setQuery('')
    setFilters(defaults)
  }

  function showCatalog(saved = false) {
    reset()
    setSavedOnly(saved)
    setMenu(false)
    document.getElementById('catalog').scrollIntoView({ behavior: 'smooth' })
  }

  async function details(id) {
    setModal('Загрузка…')
    try {
      const item = await request('/api/tractors/' + id)
      setModal(current => current === 'Загрузка…' ? item : current)
    } catch {
      setModal(current => current && 'Не удалось загрузить модель')
    }
  }

  return <div className="shop">
    <div className="shop-top">
      <div className="wrap">
        <a className="shop-logo" href="#top" id="top" onClick={reset}><img src="/logo.svg" alt="" />АгроТрак</a>
        <div className={'links' + (menu ? ' opened' : '')}>
          <button onClick={() => showCatalog()}>Каталог</button>
          {Object.keys(information).map(title => <button key={title} onClick={() => { setMenu(false); setModal(title) }}>{title}</button>)}
        </div>
        <button className="saved" aria-label="Избранное" onClick={() => showCatalog(true)}>
          <Heart /><span>Избранное</span>{favorites.length > 0 && <b>{favorites.length}</b>}
        </button>
        <a className="api-link" href="#api" title="Посмотреть запросы магазина"><CodeXml />API</a>
        <button className="mobile-menu" aria-label="Меню" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
      </div>
    </div>
    <div className="hero">
      <div className="wrap">
        <div className="kicker">Сельхозтехника</div>
        <h1>Тракторы для<br />вашего хозяйства</h1>
        <button onClick={() => showCatalog()}>Смотреть каталог <ArrowDown /></button>
      </div>
    </div>
    <div className="wrap catalog" id="catalog">
      <div className="catalog-top">
        <h2>{savedOnly ? 'Избранное' : 'Каталог тракторов'} <span>{visible.length}</span></h2>
        <Select sort label="Сортировка" value={filters.sort} change={sort => update({ sort })}>
          <option value="">По умолчанию</option><option value="price">Сначала дешевле</option>
          <option value="-price">Сначала дороже</option><option value="power">Сначала мощнее</option>
        </Select>
      </div>
      <div className="filters">
        <label className="find"><Search /><input type="search" aria-label="Поиск" placeholder="Поиск по марке или модели" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <Select label="Марка" value={filters.brand} change={brand => update({ brand })}>
          <option value="">Все марки</option>{brands.map(brand => <option key={brand}>{brand}</option>)}
        </Select>
        <Select label="Мощность" value={filters.power} change={power => update({ power })}>
          <option value="">Мощность</option><option value="0-99">До 100 л. с.</option>
          <option value="100-200">100–200 л. с.</option><option value="201">Более 200 л. с.</option>
        </Select>
        <button onClick={reset}><RotateCcw />Сбросить</button>
      </div>
      {loading ? <p className="notice">Загрузка каталога…</p> :
        error ? <div className="notice">{error}<button onClick={() => setRetry(retry + 1)}>Повторить</button></div> :
          !visible.length ? <div className="notice">{savedOnly && !favorites.length ? 'Нажмите на сердце в карточке, чтобы сохранить трактор.' : 'Нет моделей по вашему запросу.'}<button onClick={reset}>Показать весь каталог</button></div> :
            <div className="cards">{visible.map(item => {
              const saved = favorites.includes(item.id)
              return <article key={item.id}>
                <div className="card-top">
                  <span>В наличии</span>
                  <button aria-pressed={saved} aria-label={(saved ? 'Убрать из избранного ' : 'В избранное ') + item.model} onClick={() => toggle(item.id)}><Heart /></button>
                </div>
                <button className="product" onClick={() => details(item.id)}>
                  <Picture item={item} />
                  <strong>{item.brand} {item.model}</strong>
                </button>
                <Specs item={item} />
                <div className="card-bottom"><strong>{money(item.price)}</strong>
                  <button className="go" onClick={() => details(item.id)}>Купить<ArrowRight /></button>
                </div>
              </article>
            })}</div>}
      <footer>АгроТрак · Учебный магазин. Цены и характеристики приведены для примера.
        <a href="#api"><CodeXml />Запросы API</a>
      </footer>
    </div>
    {!hidden && modal && (typeof modal === 'string'
      ? <Modal title={modal} close={() => setModal(null)}><p>{information[modal]}</p></Modal>
      : <Order item={modal} submitOrder={submitOrder} close={() => setModal(null)} />)}
  </div>
}
