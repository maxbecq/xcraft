import zlib, struct, numpy as np
def save(path, a, flip=True):
    """a: (H, W, 3) floats 0-1 (sRGB) ; flip: Blender's row 0 is the bottom"""
    a = np.clip(np.asarray(a, np.float32), 0, 1); a = a[::-1] if flip else a
    if a.ndim == 2: a = np.repeat(a[..., None], 3, 2)
    b = (a[..., :3] * 255 + 0.5).astype(np.uint8); h, w = b.shape[:2]
    raw = b"".join(b"\0" + b[y].tobytes() for y in range(h))
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw, 6)) + ch(b"IEND", b""))
