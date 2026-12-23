import { fitBubbleText } from '../components/BehaviorBubble.jsx'

// Width of a label in its own font, for text that has no CSS overflow (SVG). Canvas measurement
// where there is one; without it (tests, SSR) wide scripts count 1 em and everything else 0.62 em.
export function textMeasure(fontSize, fontFamily, weight = 400) {
  let ctx = null
  const estimate = (s) => [...s].reduce((w, ch) => w + (ch.codePointAt(0) > 0x2e7f ? 1 : 0.62) * fontSize, 0)
  return (s) => {
    if (typeof document === 'undefined') return estimate(s)
    if (ctx === null) {
      ctx = document.createElement('canvas').getContext('2d') || false
      if (ctx) ctx.font = `${weight} ${fontSize}px ${fontFamily}`
    }
    return ctx ? ctx.measureText(s).width : estimate(s)
  }
}

export const fitText = (text, maxWidth, measure) => fitBubbleText(String(text ?? ''), maxWidth, measure)
