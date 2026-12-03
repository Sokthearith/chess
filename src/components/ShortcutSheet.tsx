import { useEffect, useId, useRef } from 'react'

/**
 * A "Keys" button and the sheet it opens: every keyboard shortcut on the
 * page, in one ruled list (DESIGN.md §19). The ? key opens it too. A native
 * <dialog>, so focus stays inside and Escape closes it.
 */
export function ShortcutSheet({ keys }: { keys: [string, string][] }) {
  const ref = useRef<HTMLDialogElement>(null)
  const headId = useId()
  const open = () => ref.current?.showModal()
  const close = () => ref.current?.close()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return
      e.preventDefault()
      if (ref.current?.open) close()
      else open()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button type="button" className="btn btn--quiet btn--sm keysheet__open" onClick={open} aria-haspopup="dialog" title="Keyboard shortcuts (?)">
        Keys
      </button>
      <dialog
        ref={ref}
        className="keysheet"
        aria-labelledby={headId}
        onClick={(e) => {
          // A click on the backdrop (the dialog element itself, outside its content) closes it.
          if (e.target === ref.current) close()
        }}
      >
        <div className="keysheet__head">
          <h2 id={headId}>Keys</h2>
          <button type="button" className="btn btn--quiet btn--sm" onClick={close}>
            Close
          </button>
        </div>
        <dl className="keysheet__list">
          {keys.map(([k, what]) => (
            <div key={k} className="keysheet__row">
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </dialog>
    </>
  )
}
