import { useEffect, useRef } from 'react'

/** Modal built on the native <dialog>: focus trap, Esc handling and backdrop come for free. */
export default function Dialog({ title, children, onClose, labelledBy = 'dialog-title' }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '') // very old browsers / jsdom
    return () => { if (typeof el.close === 'function') el.close() }
  }, [])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby={labelledBy}
      onCancel={(e) => { e.preventDefault(); onClose() }}>
      <h2 id={labelledBy}>{title}</h2>
      {children}
    </dialog>
  )
}
