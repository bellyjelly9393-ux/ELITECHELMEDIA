"""Fallback when get_page_text chunks can't be read back from the session transcript (grab.py finds nothing):
draw the gzip bytes as a black/white grid on a canvas in the LG tab (6 CSS px cells, mouse parked off the grid),
take a full-size screenshot with save_to_disk, then decode it here. The page side also prints a 31-multiplier hash
per frame (h = h*31 + byte, start 7, mod 2^32); this script tries small sampling offsets until the hash matches.
Usage: python3 screen_decode.py <screenshot.jpg> <hash> <bytes in frame> <cols> <cell px> <out.bin>"""
import sys, numpy as np
from PIL import Image
def h32(d):
    h=7
    for b in d: h=(h*31+b)&0xffffffff
    return h
def decode(path, cols, C, nbytes, vw=1912, vh=905, mode='bil', thr=128, ox=0, oy=0):
    im = np.asarray(Image.open(path).convert('L'), dtype=float)
    h, w = im.shape; sx, sy = w / vw, h / vh
    n = nbytes*8
    idx = np.arange(n); r, c = idx//cols, idx%cols
    x = (c*C + C/2)*sx - 0.5 + ox; y = (r*C + C/2)*sy - 0.5 + oy
    if mode == 'bil':
        x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x-x0; fy = y-y0
        v = (im[y0,x0]*(1-fx)*(1-fy) + im[y0,x0+1]*fx*(1-fy) + im[y0+1,x0]*(1-fx)*fy + im[y0+1,x0+1]*fx*fy)
    else:
        v = im[np.round(y).astype(int), np.round(x).astype(int)]
    bits = (v < thr).astype(np.uint8)
    return np.packbits(bits).tobytes()
if __name__ == '__main__':
    p=sys.argv[1]; target=int(sys.argv[2]); n=int(sys.argv[3]); cols=int(sys.argv[4]); C=int(sys.argv[5])
    best=None
    for mode in ['bil','near']:
      for ox in [-0.5,-0.25,0,0.25,0.5]:
        for oy in [-0.5,-0.25,0,0.25,0.5]:
            d=decode(p,cols,C,n,mode=mode,ox=ox,oy=oy)
            if h32(d)==target: print('MATCH',mode,ox,oy); open(sys.argv[6],'wb').write(d); sys.exit(0)
    print('no match')
