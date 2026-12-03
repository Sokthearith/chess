import { useCallback, useSyncExternalStore } from 'react'
import { addDays, dayKey } from './game'

/**
 * The review queue (DESIGN.md §18): positions you missed come back after
 * 1, 3, 7, 16 and 35 days (Leitner boxes). Right moves a card up a box, a slip
 * sends it back to the first, and passing the last box retires it. Kept in
 * this browser only, like the rest of Learn.
 */
export interface ReviewCard {
  /** The position: a `PlanStep.ref` (`<lessonId>:<index>` or `pz:<puzzleId>`). */
  ref: string
  /** The lesson it was missed in. */
  lessonId: string
  /** 0..4, an index into INTERVALS. */
  box: number
  /** Day it is due, `YYYY-MM-DD`. */
  due: string
}

export const INTERVALS = [1, 3, 7, 16, 35]
const KEY = 'oukplay.review.v1'

const EMPTY: ReviewCard[] = []
let cards: ReviewCard[] = read()
const listeners = new Set<() => void>()

function read(): ReviewCard[] {
  try {
    const raw = localStorage.getItem(KEY)
    const v = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(v) ? (v as ReviewCard[]).filter((c) => typeof c?.ref === 'string' && typeof c?.due === 'string') : []
  } catch {
    return []
  }
}

function write(next: ReviewCard[]) {
  cards = next
  try {
    localStorage.setItem(KEY, JSON.stringify(cards))
  } catch {
    /* private mode: the queue lasts for this visit */
  }
  for (const l of listeners) l()
}

export const getReviewSnapshot = () => cards

/** A position was missed (a hint, a slip, or shown): due tomorrow, back in the first box. */
export function addCard(ref: string, lessonId: string, today = dayKey()) {
  const due = addDays(today, INTERVALS[0])
  write([...cards.filter((c) => c.ref !== ref), { ref, lessonId, box: 0, due }])
}

/** The answer to a review: up a box (or retired), or back to the first box. */
export function grade(ref: string, right: boolean, today = dayKey()) {
  const card = cards.find((c) => c.ref === ref)
  if (!card) return
  const rest = cards.filter((c) => c.ref !== ref)
  if (!right) return write([...rest, { ...card, box: 0, due: addDays(today, INTERVALS[0]) }])
  const box = card.box + 1
  if (box >= INTERVALS.length) return write(rest)
  write([...rest, { ...card, box, due: addDays(today, INTERVALS[box]) }])
}

/** Cards due today or earlier, oldest first. */
export const dueCards = (all: ReviewCard[], today = dayKey()) => all.filter((c) => c.due <= today).sort((a, b) => a.due.localeCompare(b.due) || a.ref.localeCompare(b.ref))

/** Drop a card whose position no longer exists (a lesson was rewritten). */
export function removeCard(ref: string) {
  if (cards.some((c) => c.ref === ref)) write(cards.filter((c) => c.ref !== ref))
}

export function clearReview() {
  write([])
}

export function useReview(): ReviewCard[] {
  return useSyncExternalStore(
    useCallback((l: () => void) => {
      listeners.add(l)
      return () => listeners.delete(l)
    }, []),
    () => cards,
    () => EMPTY,
  )
}
