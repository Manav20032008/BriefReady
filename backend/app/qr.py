"""Pure-Python QR Code SVG generator (Byte mode, EC Level L, Versions 1-10).

Used to render scannable otpauth:// QR codes for Google Authenticator without
requiring external image/QR packages.
"""
from __future__ import annotations

# GF(256) tables with primitive polynomial 0x11D
_EXP = [0] * 512
_LOG = [0] * 256
_x = 1
for _i in range(255):
    _EXP[_i] = _x
    _LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _EXP[_i] = _EXP[_i - 255]

# (version): (total_codewords, ec_per_block, g1_blocks, g1_data, g2_blocks, g2_data, alignment_centers)
_VERSIONS: dict[int, tuple[int, int, int, int, int, int, tuple[int, ...]]] = {
    1: (26, 7, 1, 19, 0, 0, ()),
    2: (44, 10, 1, 34, 0, 0, (6, 18)),
    3: (70, 15, 1, 55, 0, 0, (6, 22)),
    4: (100, 20, 1, 80, 0, 0, (6, 26)),
    5: (134, 26, 1, 108, 0, 0, (6, 30)),
    6: (172, 18, 2, 68, 0, 0, (6, 34)),
    7: (196, 20, 2, 78, 0, 0, (6, 22, 38)),
    8: (242, 24, 2, 97, 0, 0, (6, 24, 42)),
    9: (292, 30, 2, 116, 0, 0, (6, 26, 46)),
    10: (346, 18, 2, 68, 2, 69, (6, 28, 50)),
}


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _EXP[_LOG[a] + _LOG[b]]


def _rs_gen_poly(degree: int) -> list[int]:
    g = [1]
    for i in range(degree):
        ng = [0] * (len(g) + 1)
        root = _EXP[i]
        for j, coef in enumerate(g):
            ng[j] ^= coef
            ng[j + 1] ^= _gf_mul(coef, root)
        g = ng
    return g


def _rs_encode(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_gen_poly(ec_len)
    res = list(data) + [0] * ec_len
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(1, len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def _pick_version(byte_len: int) -> int:
    for v in range(1, 11):
        _, _, g1b, g1d, g2b, g2d, _ = _VERSIONS[v]
        cap_bits = (g1b * g1d + g2b * g2d) * 8
        header_bits = 4 + (8 if v <= 9 else 16)
        if header_bits + byte_len * 8 <= cap_bits:
            return v
    raise ValueError("Payload too long for QR Versions 1-10")


def _encode_codewords(payload: bytes, version: int) -> list[int]:
    _, ec_len, g1b, g1d, g2b, g2d, _ = _VERSIONS[version]
    total_data = g1b * g1d + g2b * g2d
    bits: list[int] = []

    def push(val: int, width: int) -> None:
        for i in range(width - 1, -1, -1):
            bits.append((val >> i) & 1)

    push(0b0100, 4)  # Byte mode
    push(len(payload), 8 if version <= 9 else 16)
    for b in payload:
        push(b, 8)
    rem = total_data * 8 - len(bits)
    push(0, min(4, rem))
    while len(bits) % 8 != 0:
        bits.append(0)
    data_cw = [
        sum(bits[i + j] << (7 - j) for j in range(8))
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    idx = 0
    while len(data_cw) < total_data:
        data_cw.append(pad_bytes[idx % 2])
        idx += 1

    blocks: list[list[int]] = []
    ec_blocks: list[list[int]] = []
    pos = 0
    for count, size in ((g1b, g1d), (g2b, g2d)):
        for _ in range(count):
            blk = data_cw[pos : pos + size]
            pos += size
            blocks.append(blk)
            ec_blocks.append(_rs_encode(blk, ec_len))

    out: list[int] = []
    max_d = max(len(b) for b in blocks)
    for i in range(max_d):
        for b in blocks:
            if i < len(b):
                out.append(b[i])
    for i in range(ec_len):
        for eb in ec_blocks:
            out.append(eb[i])
    return out


def _build_matrix(payload: bytes) -> list[list[int]]:
    version = _pick_version(len(payload))
    size = 17 + 4 * version
    mat: list[list[int | None]] = [[None] * size for _ in range(size)]
    func: list[list[bool]] = [[False] * size for _ in range(size)]

    def set_fn(r: int, c: int, val: int) -> None:
        mat[r][c] = val
        func[r][c] = True

    def add_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < size and 0 <= c < size:
                    if dr in (-1, 7) or dc in (-1, 7):
                        set_fn(r, c, 0)
                    elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                        set_fn(r, c, 1)
                    else:
                        set_fn(r, c, 0)

    add_finder(0, 0)
    add_finder(0, size - 7)
    add_finder(size - 7, 0)

    # Alignment patterns
    centers = _VERSIONS[version][6]
    for r0 in centers:
        for c0 in centers:
            if (r0 == 6 and c0 == 6) or (r0 == 6 and c0 == size - 7) or (r0 == size - 7 and c0 == 6):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_fn(r0 + dr, c0 + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        bit = 1 if i % 2 == 0 else 0
        if not func[6][i]:
            set_fn(6, i, bit)
        if not func[i][6]:
            set_fn(i, 6, bit)

    # Dark module + reserve format areas
    set_fn(size - 8, 8, 1)
    for i in range(9):
        if not func[8][i]:
            func[8][i] = True
            mat[8][i] = 0
        if not func[i][8]:
            func[i][8] = True
            mat[i][8] = 0
    for i in range(8):
        func[8][size - 1 - i] = True
        mat[8][size - 1 - i] = 0
        if i < 7:
            func[size - 1 - i][8] = True
            mat[size - 1 - i][8] = 0

    # Reserve version info if version >= 7
    if version >= 7:
        # Compute 18-bit BCH version info
        v_bits = version << 12
        g = 0b1111100100101
        for sh in range(5, -1, -1):
            if v_bits & (1 << (sh + 12)):
                v_bits ^= g << sh
        ver_val = (version << 12) | v_bits
        for i in range(6):
            for j in range(3):
                bit = (ver_val >> (i * 3 + j)) & 1
                set_fn(i, size - 11 + j, bit)
                set_fn(size - 11 + j, i, bit)

    # Place codewords (zig-zag) with mask 0: (r + c) % 2 == 0
    cws = _encode_codewords(payload, version)
    data_bits = [(cw >> b) & 1 for cw in cws for b in range(7, -1, -1)]
    bi = 0
    col = size - 1
    up = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not func[r][c]:
                    bit = data_bits[bi] if bi < len(data_bits) else 0
                    bi += 1
                    mat[r][c] = bit ^ (1 if (r + c) % 2 == 0 else 0)
        col -= 2
        up = not up

    # Format info for EC Level L (01) + Mask 0 (000) -> 5-bit data = 0b01000
    # Precomputed BCH + XOR 0x5412 for (L, mask 0): 0b111011111000100 (0x77C4)
    fmt = 0b111011111000100
    coords1 = [(8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8), (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8)]
    coords2 = [(size - 1, 8), (size - 2, 8), (size - 3, 8), (size - 4, 8), (size - 5, 8), (size - 6, 8), (size - 7, 8), (8, size - 8), (8, size - 7), (8, size - 6), (8, size - 5), (8, size - 4), (8, size - 3), (8, size - 2), (8, size - 1)]
    for i in range(15):
        bit = (fmt >> (14 - i)) & 1
        r1, c1 = coords1[i]
        r2, c2 = coords2[i]
        mat[r1][c1] = bit
        mat[r2][c2] = bit

    return [[int(cell or 0) for cell in row] for row in mat]


def generate_qr_svg(data: str, module_px: int = 4, border: int = 3) -> str:
    """Return a crisp, scannable QR code as an inline SVG string."""
    mat = _build_matrix(data.encode("utf-8"))
    n = len(mat)
    dim = (n + border * 2) * module_px
    paths: list[str] = []
    for r in range(n):
        for c in range(n):
            if mat[r][c]:
                x = (c + border) * module_px
                y = (r + border) * module_px
                paths.append(f"M{x},{y}h{module_px}v{module_px}h-{module_px}z")
    d = "".join(paths)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" '
        f'width="{dim}" height="{dim}" shape-rendering="crispEdges" role="img" aria-label="Authenticator QR code">'
        f'<rect width="{dim}" height="{dim}" fill="#ffffff"/>'
        f'<path d="{d}" fill="#20233F"/>'
        f"</svg>"
    )


