import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LearnHud } from '../../components/LearnHud'
import { useBadgeWatcher } from '../../learn/badges'
import { dueCards, useReview } from '../../learn/review'

/**
 * Eight tabs, down from ten (DESIGN.md §19): Middlegame is the puzzle themes,
 * so it lights the Puzzles tab, and Badges sits under Overview, one click away
 * on the hub and the HUD. Both routes still work.
 */
const TABS: { to: string; label: string; end?: boolean; also?: string[] }[] = [
  { to: '/learn', label: 'Overview', end: true, also: ['/learn/badges'] },
  { to: '/learn/roadmap', label: 'Roadmap' },
  { to: '/learn/lessons', label: 'Lessons' },
  { to: '/learn/review', label: 'Review' },
  { to: '/learn/puzzles', label: 'Puzzles', also: ['/learn/middlegame'] },
  { to: '/learn/arcade', label: 'Arcade' },
  { to: '/learn/openings', label: 'Openings' },
  { to: '/learn/endgames', label: 'Endgames' },
]

/** The learning section's own bar, under the site nav on every learn page. It scrolls sideways on phones. */
export function LearnTabs() {
  useBadgeWatcher()
  const due = dueCards(useReview()).length
  const { pathname } = useLocation()
  // On a phone the strip scrolls sideways: bring the current tab into view so you can see where you are.
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = row.current
    const on = strip?.querySelector<HTMLElement>('[aria-current="page"], .active')
    if (!strip || !on || strip.scrollWidth <= strip.clientWidth) return
    const a = on.getBoundingClientRect()
    const b = strip.getBoundingClientRect()
    strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2
  }, [pathname])
  return (
    <nav className="learn-tabs" aria-label="Learn">
      <div className="container learn-tabs__wrap">
      <div className="learn-tabs__row" ref={row}>
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => `learn-tabs__tab${!isActive && t.also?.some((p) => pathname.startsWith(p)) ? ' active' : ''}`}
            aria-current={t.also?.some((p) => pathname.startsWith(p)) ? 'page' : undefined}
          >
            {t.label}
            {t.to === '/learn/review' && due ? <span className="learn-tabs__count"> · {due}</span> : null}
          </NavLink>
        ))}
      </div>
      <LearnHud />
      </div>
    </nav>
  )
}
