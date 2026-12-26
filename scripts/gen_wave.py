# Generates the waveform CSS for .deco-wave in src/App.css: the tracks, the
# band rules and the beat keyframes. Paste its whole output over the waveform
# block in App.css (from "An audio waveform" down to the Bezel section).
# Each track has one envelope (a two-minute dance track: intro, build, drop,
# breakdown, build, drop, outro, with random spikes and dips) drawn with a
# jagged, sawtooth edge. The swells that roll up it hit on a 128 bpm beat,
# a different strength each beat (accents on the one, random hits, offbeat
# ticks). Seeded, so it always prints the same CSS.
# Usage: python3 scripts/gen_wave.py
import random, urllib.parse
SECTIONS = [('intro', 8, .32, .40), ('build', 8, .35, .72), ('drop', 16, .9, .9),
            ('break', 8, .18, .26), ('build', 6, .3, .8), ('drop', 16, .95, .9), ('outro', 6, .5, .15)]
def envelope(seed):
    r = random.Random(seed)
    env = []
    for name, bars, a0, a1 in SECTIONS:
        n = bars * 4  # one sample per beat at ~125 bpm: about two minutes
        for i in range(n):
            v = (a0 + (a1 - a0) * i / max(1, n - 1)) * (1.0 if i % 4 == 0 else 0.88) * r.uniform(0.8, 1.0)
            if name == 'break': v *= r.uniform(0.45, 1.25)
            if r.random() < 0.035: v = min(1.0, v * r.uniform(1.35, 1.8))  # spikes
            if r.random() < 0.025: v *= r.uniform(0.2, 0.45)                # dips
            env.append(v)
    return env
def teeth(env, seed):
    # Sawtooth edge: every other sample cut back, by a random amount, on each side.
    r = random.Random(seed)
    up = [v * (r.uniform(0.85, 1.0) if i % 2 == 0 else r.uniform(0.45, 0.75)) for i, v in enumerate(env)]
    dn = [v * (r.uniform(0.85, 1.0) if i % 2 == 1 else r.uniform(0.45, 0.75)) for i, v in enumerate(env)]
    return up, dn
def uri(up, dn):
    n = len(up); dy = 120.0 / (n - 1)
    w = lambda v: min(9.6, v * 9.4) + 0.3  # 0.3: the thin centre line
    left = [f"{10 - w(v):.1f} {i * dy:.1f}" for i, v in enumerate(up)]
    right = [f"{10 + w(v):.1f} {i * dy:.1f}" for i, v in reversed(list(enumerate(dn)))]
    # The black gradient (--black-fill, at 135deg) drawn inside the SVG, so
    # the band is a plain image, not a CSS mask (see App.css).
    s = ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 120' preserveAspectRatio='none' fill='url(#f)'>"
         "<defs><linearGradient id='f' gradientUnits='userSpaceOnUse' x1='0' y1='0' x2='70' y2='70'>"
         "<stop stop-color='#3b4154'/><stop offset='.5' stop-color='#171b26'/><stop offset='1' stop-color='#06080e'/></linearGradient></defs>"
         f"<path d='M{'L'.join(left + right)}Z'/></svg>")
    return 'data:image/svg+xml,' + urllib.parse.quote(s, safe="/:=' ,.-")
import math
BANDS = 10          # .deco-wave > span count; App.tsx renders the same number
BPM = 128
BEATS = 16          # one loop: four bars
STEPS = 6           # keyframes per beat
TRAVEL = 0.5        # beats for a hit to roll from the near end to the far end
BASE = 0.7          # resting width; a hit adds up to 1.4 on top (2.1x at the biggest)
def hits(seed):
    r = random.Random(seed)
    out = []
    for b in range(BEATS):
        a = r.uniform(0.3, 1.0)                    # every hit a different size
        if b % 4 == 0: a *= 1.3                    # accent on the one
        if r.random() < 0.25: a *= r.uniform(1.3, 1.6)    # random big hit
        if r.random() < 0.15: a *= r.uniform(0.25, 0.45)  # random quiet one
        out.append((b, min(a, 1.4)))
        if r.random() < 0.45: out.append((b + 0.5, r.uniform(0.1, 0.3)))   # offbeat tick
    return out
def level(t, hs):
    # Sum of hits: a fast rise, then a quick decay (in beats), wrapping round the loop.
    v = 0.0
    for b, a in hs:
        x = (t - b) % BEATS
        rise = 1 / STEPS  # the peak lands on a keyframe, so every hit shows at full size
        v += a * (x / rise if x < rise else math.exp(-(x - rise) * 5))
    return v
hs = hits(5)
loop = BEATS * 60 / BPM
css = [f"""/* An audio waveform lying along the wall like the dashes: a whole two-minute
   dance track (scripts/gen_wave.py prints this block), time running along the
   corridor, solid black, riding with its piece. It plays like the Spotify
   visual it's modelled on: on a {BPM} bpm beat, each hit swells the waveform
   and rolls up it from the near end to the far end, a different strength
   every beat. The waveform is cut into {BANDS} bands along its length (spans
   from App.tsx), each showing its own slice of the track, each with the same
   hits a step later than the band below. The timing is baked into each
   band's keyframes (no differing delays) and all share one {BEATS}-beat loop,
   so it stays on the GPU. App.tsx gives each piece a track via --wa. */
.sky {{
"""]
for k, seed in enumerate((11, 47), 1):
    css.append(f'  --wave-{k}: url("{uri(*teeth(envelope(seed), seed * 3))}");\n')
css.append(f"""}}
.deco.deco-wave {{
  aspect-ratio: 20 / 120;
}}
.deco-wave > span {{
  --h: calc(var(--s) * 6); /* the piece's height (20:120) */
  position: absolute;
  left: 0;
  width: 100%;
  top: calc(var(--h) * var(--i) / {BANDS});
  height: calc(var(--h) / {BANDS} + 1px); /* + 1px: no hairline between bands */
  /* The track (an image with the black gradient drawn in, like the music
     symbols) spans the whole piece; each band shows its own slice of it. */
  background: var(--wa, var(--wave-1)) 0 calc(var(--h) * var(--i) / -{BANDS}) / var(--s) var(--h) no-repeat;
  animation: wave-0 {loop:g}s linear infinite;
}}
""")
n = BEATS * STEPS
for i in range(BANDS):
    lag = (BANDS - 1 - i) / (BANDS - 1) * TRAVEL   # the near end (last band) moves first
    rows = [f"  {100 * k / n:.4g}% {{ scale: {BASE + level(k / STEPS - lag, hs):.2f} 1; }}" for k in range(n + 1)]
    css.append(f".deco-wave > :nth-child({i + 1}) {{ --i: {i}; animation-name: wave-{i}; }}\n@keyframes wave-{i} {{\n" + "\n".join(rows) + "\n}\n")
print("".join(css), end="")
