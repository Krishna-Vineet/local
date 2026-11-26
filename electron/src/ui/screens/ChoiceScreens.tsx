import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BoothEvent, BoothSession, BoothTemplate, Orientation } from '../types'
import { ScreenShell } from '../components/ScreenShell'
import { BackButton, NextButton, Pill, PrimaryButton } from '../components/Controls'
import { Icon } from '../components/Icon'
import { TemplateCanvas } from '../components/TemplateCanvas'
import { sound } from '../services/sound'
import { templatePrice } from '../utils/pricing'

interface TimedProps {
  secondsLeft: number
}

export function StartScreen({ event, onStart }: { event: BoothEvent; onStart: () => void }) {
  return (
    <ScreenShell screen="start" className="start-screen">
      <button className="start-touch" onClick={() => { sound.click(); onStart() }}>
        <div className="start-art">
          <div className="start-photo photo-one"/><div className="start-photo photo-two"/><div className="start-photo photo-three"/>
          <div className="start-heart"><Icon name="heart" size={38}/></div>
        </div>
        <div className="start-event">
          <span className="eyebrow">WELCOME TO</span>
          <h1>{event.name}</h1>
          <div className="event-meta"><span>{event.clientName}</span><i/> <span>{event.location}</span></div>
          {event.branding.tagline && <blockquote>“{event.branding.tagline}”</blockquote>}
        </div>
        <div className="touch-prompt"><span>Touch anywhere to begin</span><Icon name="arrow-right"/></div>
      </button>
    </ScreenShell>
  )
}

export function OrientationScreen({ value, onChange, onNext, onBack, secondsLeft }: {
  value: Orientation | null
  onChange: (value: Orientation) => void
  onNext: () => void
  onBack: () => void
} & TimedProps) {
  const [transitioning, setTransitioning] = useState(false)
  const handleNext = () => {
    if (!value || transitioning) return
    setTransitioning(true)
    sound.click()
    window.setTimeout(() => onNext(), 300)
  }
  return (
    <ScreenShell screen="orientation" secondsLeft={transitioning ? undefined : secondsLeft} title="How should your print look?" subtitle="Choose the direction that fits your moment best.">
      <div className={`orientation-grid ${transitioning ? 'is-transitioning' : ''}`}>
        {(['portrait', 'landscape'] as Orientation[]).map((orientation) => {
          const selected = value === orientation
          return (
            <button key={orientation} className={`orientation-card ${selected ? 'is-selected' : ''}`} disabled={transitioning} onClick={() => { sound.select(); onChange(orientation) }}>
              <div className={`paper-shape paper-shape--${orientation}`}><span/><span/><small>HAPPYPIX</small></div>
              <div><h2>{orientation === 'portrait' ? 'Vertical' : 'Horizontal'}</h2><p>{orientation === 'portrait' ? 'Portraits, reels & classic strips' : 'Wide moments, groups & grids'}</p></div>
              <span className="select-check"><Icon name="check"/></span>
            </button>
          )
        })}
        {transitioning && <div className="transition-overlay"><span><span className="loader" style={{ width: 16, height: 16, borderWidth: 2 }}/> Loading templates…</span></div>}
      </div>
      <div className="screen-actions"><BackButton onClick={onBack} disabled={transitioning}/><NextButton onClick={handleNext} disabled={!value || transitioning}>See templates</NextButton></div>
    </ScreenShell>
  )
}

export function TemplateScreen({ event, session, onSelect, onNext, onBack, secondsLeft }: {
  event: BoothEvent
  session: BoothSession
  onSelect: (template: BoothTemplate) => void
  onNext: () => void
  onBack: () => void
} & TimedProps) {
  const available = useMemo(() => event.templates.filter((item) => item.active && item.layout.orientation === session.orientation), [event.templates, session.orientation])
  const sizes = useMemo(() => [...new Set(available.map((item) => item.layout.printSize))], [available])
  const counts = useMemo(() => [...new Set(available.map((item) => item.layout.slots))].sort((a, b) => a - b), [available])
  const [size, setSize] = useState<string>('all')
  const [count, setCount] = useState<number | 'all'>('all')
  const [transitioning, setTransitioning] = useState(false)
  const carouselRef = useRef<HTMLDivElement>(null)
  const [scrollState, setScrollState] = useState({ left: false, right: false })
  const filtered = useMemo(
    () => available.filter((item) => (size === 'all' || item.layout.printSize === size) && (count === 'all' || item.layout.slots === count)),
    [available, size, count],
  )

  const updateScrollState = useCallback(() => {
    const element = carouselRef.current
    if (!element) return
    const maxScroll = element.scrollWidth - element.clientWidth
    setScrollState({
      left: element.scrollLeft > 2,
      right: maxScroll > 2 && element.scrollLeft < maxScroll - 2,
    })
  }, [])

  // The carousel must be the *only* horizontally scrollable element: if its
  // width leaks into the parent, the Continue button is pushed past the edge
  // of the kiosk screen. Keep the arrows in sync with its real scroll range.
  useEffect(() => {
    const element = carouselRef.current
    if (!element) return
    element.scrollTo({ left: 0 })
    updateScrollState()
    element.addEventListener('scroll', updateScrollState, { passive: true })
    window.addEventListener('resize', updateScrollState)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateScrollState)
    observer?.observe(element)
    return () => {
      element.removeEventListener('scroll', updateScrollState)
      window.removeEventListener('resize', updateScrollState)
      observer?.disconnect()
    }
  }, [filtered, updateScrollState])

  // Kiosk visitors often only have a mouse wheel (or a vertical swipe on a
  // touchscreen). Translate it into horizontal scrolling inside the carousel.
  useEffect(() => {
    const element = carouselRef.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (element.scrollWidth <= element.clientWidth) return
      const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX
      if (!delta) return
      event.preventDefault()
      element.scrollLeft += delta
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  const scrollCarousel = (direction: -1 | 1) => {
    const element = carouselRef.current
    if (!element) return
    const card = element.querySelector<HTMLElement>('.template-card')
    const step = card ? card.getBoundingClientRect().width + 20 : element.clientWidth * 0.8
    element.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  const handleNext = () => {
    if (!session.template || transitioning) return
    setTransitioning(true)
    sound.click()
    window.setTimeout(() => onNext(), 300)
  }

  return (
    <ScreenShell screen="templates" secondsLeft={transitioning ? undefined : secondsLeft} title="Pick your favourite look" subtitle="Filter by final print size and number of photos, then choose one design.">
      <div className="template-filters">
        <div><span>Print size</span><button className={size === 'all' ? 'active' : ''} onClick={() => setSize('all')} disabled={transitioning}>All</button>{sizes.map((item) => <button key={item} className={size === item ? 'active' : ''} onClick={() => setSize(item)} disabled={transitioning}>{item}</button>)}</div>
        <div><span>Photos</span><button className={count === 'all' ? 'active' : ''} onClick={() => setCount('all')} disabled={transitioning}>All</button>{counts.map((item) => <button key={item} className={count === item ? 'active' : ''} onClick={() => setCount(item)} disabled={transitioning}>{item}</button>)}</div>
      </div>
      <div className="template-carousel-wrap">
        <div ref={carouselRef} className={`template-carousel ${transitioning ? 'is-transitioning' : ''}`}>
          {filtered.map((item) => {
            const selected = session.template?.id === item.id
            const isLandscape = item.layout.orientation === 'landscape'
            const price = templatePrice(item as any, event as any)
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={transitioning ? -1 : 0}
                className={`template-card ${selected ? 'is-selected' : ''} ${isLandscape ? 'is-landscape' : ''} ${transitioning ? 'is-disabled' : ''}`}
                onClick={() => { if (transitioning) return; sound.select(); onSelect(item) }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { if (transitioning) return; sound.select(); onSelect(item) } }}
              >
                <div className="template-card-preview"><TemplateCanvas template={item}/>{selected && <span className="selected-badge"><Icon name="check"/>Selected</span>}</div>
                <div className="template-card-copy"><div><h2>{item.name}</h2><p>{item.layout.label} · {item.category}</p></div><Pill tone="pink">{price === 0 ? 'Free' : `₹${price}`}</Pill></div>
              </div>
            )
          })}
          {filtered.length === 0 && <div className="empty-filter"><Icon name="image" size={38}/><h3>No templates in this combination</h3><p>Try another print size or photo count.</p></div>}
          {transitioning && <div className="transition-overlay"><span><span className="loader" style={{ width: 16, height: 16, borderWidth: 2 }}/> Preparing next step…</span></div>}
        </div>
        {scrollState.left && !transitioning && (
          <button type="button" className="carousel-nav carousel-nav--left" aria-label="Previous templates" onClick={() => scrollCarousel(-1)}>
            <Icon name="arrow-left" size={20}/>
          </button>
        )}
        {scrollState.right && !transitioning && (
          <button type="button" className="carousel-nav carousel-nav--right" aria-label="More templates" onClick={() => scrollCarousel(1)}>
            <Icon name="arrow-right" size={20}/>
          </button>
        )}
      </div>
      <div className="screen-actions"><BackButton onClick={onBack} disabled={transitioning}/><NextButton onClick={handleNext} disabled={!session.template || transitioning}>Choose this template</NextButton></div>
    </ScreenShell>
  )
}

export function PrintCountScreen({ event, session, maximumPrints, onUpdate, onNext, onBack, secondsLeft }: {
  event: BoothEvent
  session: BoothSession
  maximumPrints: number
  onUpdate: (value: { prints?: number; digitalCopy?: boolean }) => void
  onNext: () => void
  onBack: () => void
} & TimedProps) {
  const [transitioning, setTransitioning] = useState(false)
  if (!session.template) return null
  const unit = templatePrice(session.template as any, event as any)
  const choices = [1, 2, 4, 6, 8, 10].filter((item) => item <= maximumPrints)
  const handleNext = () => {
    if (transitioning) return
    setTransitioning(true)
    sound.click()
    window.setTimeout(() => onNext(), 320)
  }
  return (
    <ScreenShell screen="prints" secondsLeft={transitioning ? undefined : secondsLeft} title="Almost ready" subtitle="Choose how many copies you want. Every copy uses the selected event price.">
      <div className={`print-details-grid ${transitioning ? 'is-transitioning' : ''}`}>
        <section className="print-option-panel">
          <span className="section-kicker">NUMBER OF PRINTS</span>
          <div className="count-options">{choices.map((item) => <button key={item} className={session.prints === item ? 'active' : ''} onClick={() => { sound.select(); onUpdate({ prints: item }) }}>{item}</button>)}</div>
          {event.digitalCopy && <div className="digital-choice"><div className="digital-icon"><Icon name="copy"/></div><div><h3>Add digital copies?</h3><p>Show a download QR after printing.</p></div><div className="yes-no"><button className={session.digitalCopy ? 'active' : ''} onClick={() => onUpdate({ digitalCopy: true })}>Yes</button><button className={!session.digitalCopy ? 'active no' : ''} onClick={() => onUpdate({ digitalCopy: false })}>No</button></div></div>}
        </section>
        <section className="order-preview-card">
          <TemplateCanvas template={session.template}/>
          <div className="order-preview-copy"><span>{session.template.name}</span><small>{session.template.layout.label}</small></div>
          <div className="price-math"><span>{session.prints} × {unit === 0 ? 'Free' : `₹${unit}`}</span><strong>{session.prints * unit === 0 ? 'Free' : `₹${session.prints * unit}`}</strong></div>
          <p>Final discount, if any, is calculated securely on the next screen.</p>
        </section>
        {transitioning && <div className="transition-overlay"><span><span className="loader" style={{ width: 16, height: 16, borderWidth: 2 }}/> Checking price…</span></div>}
      </div>
      <div className="screen-actions"><BackButton onClick={onBack} disabled={transitioning}/><PrimaryButton onClick={handleNext} disabled={transitioning}>Continue to payment<Icon name="arrow-right"/></PrimaryButton></div>
    </ScreenShell>
  )
}
