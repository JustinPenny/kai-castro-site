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
uniform vec2 uRes; uniform float uT;
float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return 0.6*noise(p)+0.3*noise(p*2.07)+0.1*noise(p*4.13); }
float fbm2(vec3 p){ return (0.6*noise(p)+0.3*noise(p*2.07))/0.9; }   // for the slow, broad layers: a third cheaper
void main(){
  vec2 p=(gl_FragCoord.xy-0.5*uRes)/uRes.x;              // 1 unit = device width; y up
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
  // atan jumps by 2pi on the left side of the toy (a whole number of ribbons,
  // so the pattern is seamless there) but fwidth sees the jump and blurred a
  // white line along it. The same phase measured from an angle whose jump is
  // on the right gives the true width there; take the smaller.
  float ph2=ph+(atan(-q.y,-q.x)-ang)*10.0/6.2831853;
  float aa=min(fwidth(ph),fwidth(ph2))*0.75;
  float a=(1.0-smoothstep(wid-aa,wid+aa,d))*step(0.001,wid);
  a*=smoothstep(0.85,1.25,r);                               // nothing near the vanishing point
  a*=0.5;                                                   // half opacity: a background layer
  vec3 ink=vec3(0.97,0.98,1.0);                             // white: the only white thing on the toy
  gl_FragColor=vec4(ink*a,a);
}`
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}'
// Canvas pixels per CSS pixel. Fixed rather than times the device's pixel
// ratio: on a 3x phone that was ~2.5x the pixels for edges you can't see at
// half opacity, and the GPU fell behind (jumpy flow).
const SCALE = 0.75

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
    const loop = (now: number) => {
      if (last) t += Math.min((now - last) / 1000, 1 / 30)
      last = now
      draw(t)
      frame = requestAnimationFrame(loop)
    }
    if (!still) frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
    }
  }, [])
  return <canvas ref={ref} className="ribbons" aria-hidden="true" />
}
