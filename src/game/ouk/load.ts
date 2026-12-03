import { useEffect, useState } from 'react'
import type { Rules } from '../variants'
import type { Ffish } from './core'
import { makeOukRules } from './rules'

/**
 * ffish (Fairy-Stockfish's rules, about 1 MB of wasm) loads only when an Ouk
 * game needs it. The build lists the chunk and the wasm in the service
 * worker's precache, so Ouk works offline once the site has loaded.
 */
let loading: Promise<Rules> | null = null

export function loadOukRules(): Promise<Rules> {
  if (!loading) {
    loading = Promise.all([import('ffish-es6'), import('ffish-es6/ffish.wasm?url')])
      .then(([mod, wasm]) => (mod.default as unknown as (o: object) => Promise<Ffish>)({ locateFile: () => wasm.default, print: () => {}, printErr: () => {} }))
      .then(makeOukRules)
    loading.catch(() => {
      loading = null
    })
  }
  return loading
}

export type OukRulesState = { status: 'idle' | 'loading' | 'failed'; rules: null } | { status: 'ready'; rules: Rules }

/** The Ouk rules once ffish has loaded (when `wanted`). */
export function useOukRules(wanted: boolean): OukRulesState {
  const [state, setState] = useState<OukRulesState>({ status: 'idle', rules: null })
  useEffect(() => {
    if (!wanted || state.status === 'ready') return
    let live = true
    setState({ status: 'loading', rules: null })
    loadOukRules()
      .then((rules) => live && setState({ status: 'ready', rules }))
      .catch(() => live && setState({ status: 'failed', rules: null }))
    return () => {
      live = false
    }
  }, [wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}
