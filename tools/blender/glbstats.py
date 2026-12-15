"""Triangle count and animation count of a .glb, read from its JSON (no decoding): the check for glb2blend.py's .blend."""
import json
import struct
import sys


def stats(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    acc = j.get("accessors", [])
    tris = 0
    for node in j.get("nodes", []):
        if "mesh" not in node:
            continue
        for p in j["meshes"][node["mesh"]]["primitives"]:
            if p.get("mode", 4) != 4:
                continue
            tris += (acc[p["indices"]]["count"] if "indices" in p else acc[p["attributes"]["POSITION"]]["count"]) // 3
    return {"tris": tris, "anims": len(j.get("animations", [])), "images": len(j.get("images", []))}


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(p, json.dumps(stats(p)))
