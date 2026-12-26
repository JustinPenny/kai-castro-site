import { useEffect, useRef } from 'react'
import av1 from './assets/ribbons/ribbons.av1.mp4'
import hevc from './assets/ribbons/ribbons.hevc.mp4'
import h264 from './assets/ribbons/ribbons.h264.mp4'
import poster from './assets/ribbons/ribbons-poster.jpg'

// The white ribbons warping along the tunnel walls, over the toy's shell: a
// pre-rendered 30 s loop that repeats with no seam (scripts/render_ribbons.py
// makes it from a shader). A live shader stuttered on phones; a video plays
// on the phone's video chip at a steady 60fps. The shell is baked in behind
// the ribbons, so re-render if the shell's look changes. Browsers take the
// first format they can play: AV1 (Chrome, Firefox, newer iPhones), HEVC
// (other iPhones, Safari), then H.264. Without autoplay (Low Power Mode on an
// iPhone, or reduced motion) the poster frame stays.
// Temporary phone diagnostics: ?noribbons hides it; ?fps shows the page's
// frame rate and slowest frame.
const DEBUG = new URLSearchParams(location.search)

export default function SkyVideo() {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    v.muted = true // as a property, or iOS won't autoplay it
    v.play().catch(() => {}) // refused: the poster stays
  }, [])
  useEffect(() => {
    if (!DEBUG.has('fps')) return
    const meter = document.body.appendChild(document.createElement('div'))
    meter.style.cssText = 'position:fixed;top:4px;left:4px;z-index:99;font:12px monospace;color:#fff;background:#000a;padding:2px 6px'
    let [frame, last, since, frames, worst] = [0, 0, 0, 0, 0]
    const loop = (now: number) => {
      if (last) {
        frames++
        worst = Math.max(worst, now - last)
        if (now - since >= 1000) {
          meter.textContent = `${frames} fps, slowest ${worst.toFixed(0)} ms`
          ;[frames, worst, since] = [0, 0, now]
        }
      }
      last = now
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      meter.remove()
    }
  }, [])
  if (DEBUG.has('noribbons')) return null
  return (
    <video ref={ref} className="ribbons" muted loop playsInline preload="auto" poster={poster} aria-hidden="true">
      <source src={av1} type='video/mp4; codecs="av01.0.08M.08"' />
      <source src={hevc} type='video/mp4; codecs="hvc1.1.6.L120.90"' />
      <source src={h264} type='video/mp4; codecs="avc1.640020"' />
    </video>
  )
}
