"""Builds web/public/module2/satellite.glb, the satellite that flies over the hill on the page.

    python -m module2.satellite_model path/to/sculta.exe [--preview picture.png]

A simplified model of Sentinel-2, not an engineering copy. From published figures: the body
(3.4 x 1.8 x 2.35 m), one solar wing with three panels (about 7.1 m2) and three star trackers.
The places of the smaller parts are our own. Needs sculta 0.4.7 (github.com/wrong-nebula/sculta),
only to rebuild the file. X is the flight direction, Z points away from the Earth.
"""

import random
import subprocess
import sys
import tempfile
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "public" / "module2" / "satellite.glb"
L, W, H = 3.4, 1.8, 2.35                      # body in metres
PANEL_X, PANEL_Y = 1.5, 1.58                  # one of the three solar panels

GOLD = 'mat("foil", color=(0.95,0.62,0.2), metallic=0.9, roughness=0.34)'
DARK = 'mat("dark", color=(0.035,0.04,0.045), metallic=0.2, roughness=0.6)'
WHITE = 'mat("white", color=(0.9,0.92,0.9), metallic=0.0, roughness=0.5)'
STEEL = 'mat("steel", color=(0.62,0.66,0.68), metallic=0.85, roughness=0.35)'
CELL = 'mat("cell", color=(0.025,0.05,0.17), metallic=0.55, roughness=0.22)'
LENS = 'mat("lens", color=(0.1,0.55,0.38), metallic=0.3, roughness=0.08, emissive=(0.1,0.75,0.45))'


def foil(name, origin, along, up, normal, nu, nv, rnd, depth=0.045):
    """A crumpled sheet of insulation over one side of the body."""
    rows = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u, v = i / nu, j / nv
            edge = i in (0, nu) or j in (0, nv)
            if not edge:
                u, v = u + rnd.uniform(-.3, .3) / nu, v + rnd.uniform(-.3, .3) / nv
            d = 0 if edge else rnd.uniform(-.2, 1) * depth
            row.append("(" + ",".join(f"{origin[k] + along[k] * u + up[k] * v + normal[k] * d:.3f}" for k in range(3)) + ")")
        rows.append("[" + ",".join(row) + "]")
    return f"{name} = sheet([{','.join(rows)}], t=0.012) | {GOLD} | flat()"


def script():
    r = random.Random(2)
    x, y, z = L / 2, W / 2, H / 2
    out = [
        f"core = box({L - .06},{W - .06},{H - .06}) | {DARK}",
        foil("foil_front", (x, -y, -z), (0, W, 0), (0, 0, H), (1, 0, 0), 9, 11, r),
        foil("foil_back", (-x, y, -z), (0, -W, 0), (0, 0, H), (-1, 0, 0), 9, 11, r),
        foil("foil_near", (-x, -y, -z), (L, 0, 0), (0, 0, H), (0, -1, 0), 17, 11, r),
        foil("foil_far", (x, y, -z), (-L, 0, 0), (0, 0, H), (0, 1, 0), 17, 11, r),
        foil("foil_top", (-x, -y, z), (L, 0, 0), (0, W, 0), (0, 0, 1), 17, 9, r),
        # Earth side: a white deck, the opening of the camera, two antennas
        f"deck = box({L},{W},0.05, at=(0,0,{-z - .02})) | {WHITE}",
        f"camera = box(1.25,1.0,0.42, at=(0.65,0,{-z - .22})) | cut(box(1.05,0.8,0.5, at=(0.65,0,{-z - .3}))) | bevel(sharp,0.02) | {DARK}",
        f"lens = box(1.0,0.34,0.02, at=(0.65,0,{-z - .12})) | {LENS}",
        f"dish = cone(0.24,0.1,0.26, at=(-1.05,-0.4,{-z - .3})) | {WHITE} | smooth(40)",
        f"mast = cyl(0.045,0.5, at=(-1.2,0.45,{-z - .28})) | {STEEL} | smooth(40)",
        # Radiator on the shaded side, with its ribs
        f"radiator = box(1.5,0.05,1.5, at=(0.65,{-y - .07},0.12)) | {WHITE}",
        f"ribs = box(0.025,0.07,1.5) | array(6,(0.25,0,0)) | move({0.65 - .625},{-y - .1},0.12) | {STEEL}",
        # Edges of the frame
        f"rails_x = box({L + .06},0.05,0.05) | array(2,(0,{W},0)) | array(2,(0,0,{H})) | move(0,{-y},{-z}) | {STEEL}",
        f"rails_z = box(0.05,0.05,{H + .06}) | array(2,({L},0,0)) | array(2,(0,{W},0)) | move({-x},{-y},0) | {STEEL}",
        f"rails_y = box(0.05,{W + .06},0.05) | array(2,({L},0,0)) | array(2,(0,0,{H})) | move({-x},0,{-z}) | {STEEL}",
        # Two flat receivers on top
        f"gps = cyl(0.13,0.07) | array(2,(0.45,0,0)) | move(-1.35,-0.5,{z + .08}) | {WHITE} | smooth(40)",
    ]
    for i, (px, py, rx, ry) in enumerate([(0.35, -0.3, 28, 10), (0.75, 0.25, -26, 14), (1.15, -0.25, 12, 34)]):      # star trackers
        out.append(f"tracker_{i} = cone(0.11,0.2,0.5) | cut(cone(0.08,0.17,0.44, at=(0,0,0.05))) | move(0,0,0.25) | rot({rx},{ry},0) | move({px},{py},{z + .1}) | {DARK} | smooth(40)")
        out.append(f"tracker_foot_{i} = box(0.26,0.26,0.24, at=({px},{py},{z + .1})) | {STEEL}")
    # Solar wing: a hinge, two arms and three panels. It is one group so the page can tilt it.
    start = y + 0.95
    wing = [
        f"drive = cyl(0.13,0.3,axis=y, at=(0,{y + .12},0)) | {STEEL} | smooth(40)",
        f"arm_a = tube([(0,{y + .2},0),({-PANEL_X / 2 + .1},{start},0)], r=0.03) | {STEEL}",
        f"arm_b = tube([(0,{y + .2},0),({PANEL_X / 2 - .1},{start},0)], r=0.03) | {STEEL}",
        f"arm_c = box({PANEL_X},0.05,0.05, at=(0,{start},0)) | {STEEL}",
    ]
    cols, rows = 6, 7
    cx, cy = PANEL_X / cols, PANEL_Y / rows
    for k in range(3):
        mid = start + 0.06 + PANEL_Y / 2 + k * (PANEL_Y + 0.05)
        wing.append(f"panel_{k} = box({PANEL_X},{PANEL_Y},0.035, at=(0,{mid},0)) | {STEEL}")
        wing.append(f"cells_{k} = box({cx * .9:.4f},{cy * .9:.4f},0.012) | array({cols},({cx:.4f},0,0)) | array({rows},(0,{cy:.4f},0)) "
                    f"| move({-PANEL_X / 2 + cx / 2:.4f},{mid - PANEL_Y / 2 + cy / 2:.4f},0.022) | {CELL}")
        wing.append(f"back_{k} = box({PANEL_X - .08},{PANEL_Y - .08},0.01, at=(0,{mid},-0.022)) | {DARK}")
    names = ",".join(f'"{line.split(" = ")[0]}"' for line in wing)
    return "\n".join(out + wing + [f'group("wing", [{names}])']) + "\n"


def main():
    args = sys.argv[1:]
    if not args:
        raise SystemExit(__doc__)
    preview = args[args.index("--preview") + 1] if "--preview" in args else None
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "satellite.sculta"
        source.write_text(script(), encoding="utf-8")
        cmd = [args[0], "eval", "--scene", "--no-strict", "--out", str(OUT)]
        if preview:
            cmd += ["--render", preview, "--size", "900", "--view", "iso"]
        done = subprocess.run(cmd + [str(source)], capture_output=True, text=True)
    print((done.stdout + done.stderr)[-1500:])
    if done.returncode:
        raise SystemExit(done.returncode)
    print(f"{OUT} {OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
