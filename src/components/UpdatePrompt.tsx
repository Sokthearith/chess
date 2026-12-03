import { useState } from 'react'
import { applyUpdate, useUpdateReady } from '../pwa'

/** A bar above the nav when a new version of the site has downloaded. */
export function UpdatePrompt() {
  const ready = useUpdateReady()
  const [later, setLater] = useState(false)
  if (!ready || later) return null
  return (
    <div className="notice" role="status">
      <div className="container notice__row">
        <p>
          <span className="mono mono--sm notice__label">New version —</span> Oukplay has been updated. Reload to use it; a game in progress is safe to finish first.
        </p>
        <div className="play__controls">
          <button type="button" className="btn btn--sm notice__ok" onClick={applyUpdate}>
            Reload
          </button>
          <button type="button" className="btn btn--sm btn--quiet notice__later" onClick={() => setLater(true)}>
            Later
          </button>
        </div>
      </div>
    </div>
  )
}
