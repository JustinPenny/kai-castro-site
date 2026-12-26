"""Render the sky's white ribbons over the toy's shell into a seamless 30 s,
60 fps loop for SkyVideo.tsx. The shader is in ribbons-render.html; it
repeats exactly every 30 s, so the video has no seam. Needs Python
playwright (with Chromium), opencv-python and ffmpeg (libx264, libx265,
libsvtav1). Takes about 10 minutes.

  python3 scripts/render_ribbons.py scripts/ribbons-shell.png src/assets/ribbons

ribbons-shell.png is a 720x874 screenshot of the shell alone (viewport
720x874, every child of .device but .shell hidden); retake it if the
shell's look changes. Writes ribbons.av1.mp4, ribbons.hevc.mp4,
ribbons.h264.mp4 and ribbons-poster.jpg.
"""
import asyncio, base64, os, subprocess, sys
import cv2, numpy as np
from playwright.async_api import async_playwright

W, H, L, FPS, CHUNK = 720, 874, 30, 60, 12
HERE = os.path.dirname(os.path.abspath(__file__))
INK = np.array([255, 250, 247], np.float32)  # BGR of the shader's ink (0.97, 0.98, 1.0)

async def render(bg_path, out):
    bg = cv2.resize(cv2.imread(bg_path), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32)
    master = os.path.join(out, 'master.mkv')
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}',
                           '-r', str(FPS), '-i', '-', '-c:v', 'ffv1', master], stdin=subprocess.PIPE)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page()
        await pg.goto(f'file://{HERE}/ribbons-render.html?w={W}&h={H}&L={L}')
        await pg.wait_for_function('window.ready')
        n = L * FPS
        for f0 in range(0, n, CHUNK):
            k = min(CHUNK, n - f0)
            a = np.frombuffer(base64.b64decode(await pg.evaluate(f'frames({f0 / FPS}, {1 / FPS}, {k})')), np.uint8).reshape(k, H, W)
            for g in a:
                al = (g.astype(np.float32) / 255)[..., None]
                ff.stdin.write((bg + (INK - bg) * al + 0.5).astype(np.uint8).tobytes())
            if f0 % 300 == 0: print(f'{f0}/{n}', flush=True)
        await b.close()
    ff.stdin.close(); ff.wait()
    return master

def encode(master, out):
    common = ['-an', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
    jobs = {
        'ribbons.av1.mp4': ['-c:v', 'libsvtav1', '-crf', '30', '-preset', '6', '-g', '120'],
        'ribbons.hevc.mp4': ['-c:v', 'libx265', '-crf', '23', '-preset', 'medium', '-tag:v', 'hvc1', '-x265-params', 'log-level=error:keyint=120'],
        'ribbons.h264.mp4': ['-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-profile:v', 'high', '-g', '120'],
    }
    for name, args in jobs.items():
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', master, *args, *common, os.path.join(out, name)], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', master, '-frames:v', '1', '-q:v', '4', os.path.join(out, 'ribbons-poster.jpg')], check=True)

if __name__ == '__main__':
    bg, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    m = asyncio.run(render(bg, out))
    encode(m, out)
    if not os.environ.get('KEEP_MASTER'): os.remove(m)
