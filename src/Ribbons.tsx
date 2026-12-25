import { useEffect, useRef } from 'react'

// The white ribbons painted on the tunnel walls, stretching toward the viewer
// and warping into one another (modelled on the Spotify visual). CSS can only
// move and resize finished shapes, not bend them, so this is a small WebGL
// shader drawn behind the flying pieces: ribbons radiating from the vanishing
// point around the same egg-shaped corridor (TUBE_* in App.tsx), each bent
// into curves and hooks by flowing noise. Two noise layers drift at different
// speeds, so the shapes morph as they flow. Drawn at reduced resolution (the
// shapes are smooth); without WebGL it simply isn't drawn, and with reduced
// motion it's drawn once and held still.
const FRAG = `#extension GL_OES_standard_derivatives : enable
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes; uniform float uT; uniform sampler2D uN;
// Value noise read from a small random texture (two layers per texel, see
// noiseTexture below): one filtered texture read instead of eight hashes,
// several times cheaper on a phone's GPU.
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  vec2 uv=i.xy+vec2(37.0,17.0)*i.z+f.xy;
  vec2 rg=texture2D(uN,(uv+0.5)/256.0).yx;
  return mix(rg.x,rg.y,f.z); }
float fbm(vec3 p){ return 0.6*noise(p)+0.3*noise(p*2.07)+0.1*noise(p*4.13); }
float fbm2(vec3 p){ return (0.6*noise(p)+0.3*noise(p*2.07))/0.9; }   // for the slow, broad layers: a third cheaper
void main(){
  vec2 p=(gl_FragCoord.xy-0.5*uRes+0.25)/uRes.x;   // 1 unit = device width; y up; +0.25: no pixel exactly on the centre lines, where atan misbehaves
  vec2 q=vec2(p.x/0.22, p.y/(p.y>0.0?0.31:0.224));        // the corridor's egg cross-section
  float r=length(q);
  float ang=atan(q.y,q.x);
  vec2 c=vec2(cos(ang),sin(ang));                          // round the wall, seamless
  float v=2.2/r + uT*0.22;                                 // depth along the corridor, flowing toward the viewer
  // two noise layers drifting at different speeds: the warp itself morphs as it flows
  float w1=fbm2(vec3(c*1.4, v*0.35));
  float w2=fbm(vec3(c*1.7+3.1, v*0.75 - uT*0.16));
  float ph=(ang*10.0 + (w1-0.5)*14.0 + (w2-0.5)*7.0)/6.2831853;   // radial ribbons, bent into hooks and S-curves
  float d=abs(fract(ph)-0.5);                               // distance from the ribbon's centre line
  float m=smoothstep(0.30,0.56,fbm2(vec3(c*1.3+7.0, v*0.22)));   // ribbons come in clusters...
  float wid=m*(0.07+0.17*w2);                           // thick and thin along each ribbon                                         // ...and taper to points where a cluster ends
  // Edge softness from how fast the phase changes per pixel, built from the
  // seamless parts (the angle via c, and the noise). fwidth(ph) itself sees
  // atan's 2pi jump on the left of the toy and drew a white line there.
  float aa=(10.0*length(vec2(fwidth(c.x),fwidth(c.y))) + 14.0*fwidth(w1) + 7.0*fwidth(w2))/6.2831853*0.75;
  float a=(1.0-smoothstep(wid-aa,wid+aa,d))*step(0.001,wid);
  a*=smoothstep(0.85,1.25,r);                               // nothing near the vanishing point
  a*=0.5;                                                   // half opacity: a background layer
  vec3 ink=vec3(0.97,0.98,1.0);                             // white: the only white thing on the toy
  gl_FragColor=vec4(ink*a,a);
}`
// 256x256 random values for noise(): red holds layer z+1, green layer z (the
// red value 37 across and 17 down), so one bilinear read gives both layers.
function noiseTexture(gl: WebGLRenderingContext) {
  const N = 256
  const red = new Uint8Array(N * N).map(() => Math.random() * 256)
  const px = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4
      px[k] = red[y * N + x]
      px[k + 1] = red[((y - 17) & 255) * N + ((x - 37) & 255)]
      px[k + 3] = 255
    }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
}
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}'
// Canvas pixels per CSS pixel. Fixed rather than times the device's pixel
// ratio: on a 3x phone that was ~2.5x the pixels for edges you can't see at
// half opacity, and the GPU fell behind (jumpy flow).
const SCALE = 0.75

// Temporary phone diagnostics (remove once the stutter is found): ?noribbons
// hides the ribbons; ?fps shows the ribbons' frame rate and slowest frame.
const DEBUG = new URLSearchParams(location.search)

export default function Ribbons() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const gl = cv?.getContext('webgl', { antialias: false, premultipliedAlpha: true })
    if (!cv || !gl) return
    gl.getExtension('OES_standard_derivatives')
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW) // one triangle covering the canvas
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const uRes = gl.getUniformLocation(prog, 'uRes')
    const uT = gl.getUniformLocation(prog, 'uT')
    noiseTexture(gl) // texture unit 0, which uN reads by default

    const draw = (t: number) => {
      gl.viewport(0, 0, cv.width, cv.height)
      gl.uniform2f(uRes, cv.width, cv.height)
      gl.uniform1f(uT, t)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const resize = () => {
      const w = Math.max(1, Math.round(cv.clientWidth * SCALE))
      const h = Math.max(1, Math.round(cv.clientHeight * SCALE))
      // Setting a canvas's size clears it, even to the same size (iOS fires
      // resizes as the address bar moves), so only when it really changes.
      if (w === cv.width && h === cv.height) return
      cv.width = w
      cv.height = h
      if (still) draw(0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(cv)
    resize()
    // The flow's own clock: advances by the frame time, but at most 1/30 s a
    // frame, so a dropped frame slows it for an instant instead of making it
    // jump ahead.
    let frame = 0
    let t = 0
    let last = 0
    const meter = DEBUG.has('fps') ? document.body.appendChild(document.createElement('div')) : null
    if (meter) meter.style.cssText = 'position:fixed;top:4px;left:4px;z-index:99;font:12px monospace;color:#fff;background:#000a;padding:2px 6px'
    let frames = 0
    let worst = 0
    let since = 0
    const loop = (now: number) => {
      if (last) t += Math.min((now - last) / 1000, 1 / 30)
      if (meter && last) {
        frames++
        worst = Math.max(worst, now - last)
        if (now - since >= 1000) {
          meter.textContent = `${frames} fps, slowest ${worst.toFixed(0)} ms`
          ;[frames, worst, since] = [0, 0, now]
        }
      }
      last = now
      draw(t)
      frame = requestAnimationFrame(loop)
    }
    if (!still) frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      meter?.remove()
    }
  }, [])
  if (DEBUG.has('noribbons')) return null
  return <canvas ref={ref} className="ribbons" aria-hidden="true" />
}
