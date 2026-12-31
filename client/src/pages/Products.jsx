import { useState } from 'react'
import { api, useAction, usePoll } from '../api.js'
import { usd } from '../format.js'
import { ErrorLine, Loading, Note, Tag } from '../ui.jsx'

const SIZE = 900
// Ảnh được cắt vuông và nén ngay trong trình duyệt, nên máy chủ không phải xử lý ảnh.
async function readPhoto(file) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('This file is not a photo the browser can read.') })
  const side = Math.min(image.width, image.height)
  const canvas = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
  canvas.getContext('2d').drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const url = canvas.toDataURL('image/webp', quality)
    if (url.length < 400_000) return url
  }
  throw new Error('This photo is too large. Choose another one.')
}

function ProductForm({ product, onSaved, onCancel }) {
  const [form, setForm] = useState({
    name: product?.name ?? '', description: product?.description ?? '', price: product ? (product.price_usd_cents / 100).toFixed(2) : '',
    stock: String(product?.stock_quantity ?? ''), active: product ? !!product.active : true, image: undefined,
  })
  const { busy, error, run } = useAction()
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) })
  const photo = (e) => {
    const file = e.target.files[0]
    if (file) run('photo', async () => { const image = await readPhoto(file); setForm((f) => ({ ...f, image })) })
  }
  const submit = (e) => {
    e.preventDefault()
    run('save', async () => {
      await api(`/merchant/products${product ? `/${product.product_id}` : ''}`, {
        name: form.name, description: form.description, cents: Math.round(Number(form.price) * 100), stock: Number(form.stock), active: form.active, image: form.image,
      })
      onSaved()
    })
  }
  const shown = form.image ?? product?.image_url
  return (
    <form className="card focus" onSubmit={submit}>
      <h2>{product ? `Edit ${product.name}` : 'New product'}</h2>
      <label className="field">Name<input required minLength={2} maxLength={80} {...field('name')} /></label>
      <label className="field">Short description<input required minLength={2} maxLength={160} {...field('description')} /></label>
      <div className="pair">
        <label className="field">Price (USD)<input required type="number" min="1" max="100000" step="0.01" {...field('price')} /></label>
        <label className="field">In stock<input required type="number" min={product?.held ?? 0} max="9999" step="1" {...field('stock')} /></label>
      </div>
      <label className="field">Photo<input type="file" accept="image/*" required={!product && !form.image} onChange={photo} /></label>
      {shown && <img className="preview" src={shown} alt="" />}
      <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Show in the shop</label>
      <ErrorLine>{error}</ErrorLine>
      <div className="actions">
        <button className="blue grow" disabled={busy}>{busy === 'save' ? 'Saving…' : 'Save product'}</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
      </div>
      <p className="hint">A new price applies to new orders only. Existing orders keep the price and the rate they were created with.</p>
    </form>
  )
}

export function Products() {
  const { data, error, refresh } = usePoll('/merchant/products')
  const [editing, setEditing] = useState(null) // mã sản phẩm, hoặc 'new'
  if (!data) return <main className="page"><Loading error={error} retry={refresh} /></main>
  const product = data.find((p) => p.product_id === editing)
  const saved = () => { setEditing(null); refresh() }
  return (
    <main className="page">
      <div className="title"><h1>Products</h1><span className="aside">{error && 'Connection lost. '}{data.length} products</span>
        <button type="button" className="blue small" onClick={() => setEditing('new')}>Add product</button></div>
      <div className={editing ? 'cols-products' : ''}>
        <section className="card scroll"><table className="list">
          <thead><tr><th>Product</th><th>Price</th><th>In stock</th><th>Held for orders</th><th>Can be sold</th><th>Shop</th><th><span className="sr">Edit</span></th></tr></thead>
          <tbody>{data.map((p) => (
            <tr key={p.product_id} className={p.product_id === editing ? 'picked' : ''}>
              <td className="wrap"><div className="item small"><img src={p.image_url} alt="" /><span>{p.name}</span></div></td>
              <td>{usd(p.price_usd_cents)}</td><td>{p.stock_quantity}</td><td>{p.held}</td>
              <td>{p.available ? <b>{p.available}</b> : <Tag tone="red">Sold out</Tag>}</td>
              <td>{p.active ? <Tag tone="green">Shown</Tag> : <Tag tone="grey">Hidden</Tag>}</td>
              <td><button type="button" className="ghost small" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p.product_id)}>Edit</button></td>
            </tr>
          ))}</tbody>
        </table></section>
        {editing && <ProductForm key={editing} product={product} onSaved={saved} onCancel={() => setEditing(null)} />}
      </div>
      <Note>Items are held when an order is created, released when it expires, is underpaid or paid late, and leave the stock when the order is completed. Changes here last until the server restarts, like the orders themselves.</Note>
    </main>
  )
}
