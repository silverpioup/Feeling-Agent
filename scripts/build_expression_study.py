"""Sculpt four additive correctives on the project's VRM topology.

Run in background Blender with --factory-startup --background --python
scripts/build_expression_study.py. This writes a working .blend study and
derived offsets, never a modified VRM. The study uses +X for the character's
left, +Z up and -Y towards the viewer. Deformation distances are millimetres.
"""
import hashlib
import json
from pathlib import Path
import struct

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "outputs" / "atelier"
OUTPUT.mkdir(exist_ok=True, parents=True)
CAST = {
    # Pupil plane, lip contact and centreline. The three binds are different.
    "cheng": (1408.5, 1352.3, .02),
    "lin": (1602.85, 1540.15, .51),
    "nuan": (1371.86, 1320.5, .046),
}
KEYS = ("Rest", "Attend", "Delight", "Articulate")


def read_actor(actor):
    blob = (ROOT / "frontend" / "vrm" / f"{actor}.vrm").read_bytes()
    assert blob[:4] == b"glTF"
    size, = struct.unpack_from("<I", blob, 12)
    table = json.loads(blob[20:size+20])

    def read(idx):
        spec = table["accessors"][idx]
        view = table["bufferViews"][spec["bufferView"]]
        start = 28 + size + view.get("byteOffset", 0) + spec.get("byteOffset", 0)
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2", 5121: "u1"}[spec["componentType"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[spec["type"]]
        width = np.dtype(dtype).itemsize
        return np.ndarray((spec["count"], n), dtype=dtype, buffer=blob, offset=start,
                          strides=(view.get("byteStride", n*width), width)).copy()

    mesh = next(item for item in table["meshes"] if item["name"].startswith("Face."))
    groups, triangles = {}, []
    ref = mesh["primitives"][0]
    base = read(ref["attributes"]["POSITION"])
    uv = read(ref["attributes"]["TEXCOORD_0"])
    for part in mesh["primitives"]:
        assert part["attributes"]["POSITION"] == ref["attributes"]["POSITION"]
        idx = read(part["indices"]).reshape(-1,3)
        triangles.extend(idx.tolist())
        material = table["materials"][part["material"]]["name"]
        label = material.split("_00_")[-2]
        group = groups.setdefault(label, np.zeros(len(base), dtype=bool))
        group[idx.ravel()] = True
    targets = {s.split("_Fcl_")[-1].upper(): read(t["POSITION"])
               for s,t in zip(ref["extras"]["targetNames"], ref["targets"])}
    return base, triangles, uv, groups, targets


def ease(a,b,x):
    u = np.clip((x-a)/(b-a), 0., 1.)
    return u*u*(3-2*u)


def bloom(v):
    return np.exp(-v*v)


def sculpt(actor, basis, uv, group, keys):
    lin, nuan = actor == "lin", actor == "nuan"
    pupils, lips, center = CAST[actor]
    x,y,z = (basis*1000).T
    x = x-center
    w, h, line = np.abs(x), y-pupils, y-lips
    clear = group["Face"] | group["EyeWhite"] | group["FaceEyeline"] | group["FaceEyelash"]
    side = (1.-ease(71,90,w))*ease(5,24,w)
    front = ease(32,72,-z)
    lids = clear * side * bloom((h+2)/25) * front
    nose = group["Face"] * front * bloom(w/10) * bloom((line-22)/12)
    inner = bloom((w-21)/18)
    outer = bloom((w-58)/15)
    pad = group["Face"] * bloom((w-45)/22)*bloom((h+25)/19)*front
    brows = group["FaceBrow"] * front
    chin = group["Face"] * front * ease(7,32,-line)*bloom(w/35)
    hinged = (group["FaceMouth"] | group["Face"]) * front * bloom(line/10)
    corner = hinged * ease(1,14,w) * (1.-ease(15,29,w))
    asymmetric = 1.+np.sign(x)*(-.123 if lin else .09 if nuan else -.055)
    rest, attend, delight, voice = [np.zeros_like(basis) for _ in KEYS]

    # Lift the inner canthus without translating the irises. The gaze and
    # both corneal highlights remain attached to the original eye bones.
    rest[:,1] = (lids*(.54*inner-.89*outer) * (1.85 if nuan else 1.25 if lin else .84)
                 - brows*(2.33 if not lin else 1.73)+.68*chin+.19*corner*asymmetric)
    rest[:,2] = -.66*pad + .84*nose
    rest[:,0] = x*(.014*chin+.006*pad)
    # Concern comes from the oblique shape between brow and cheek.
    # Work across the full orbit, preserving the wetline at the upper lid.
    attend[:,1] = (lids*(2.23*inner - 2.65*outer - .51*ease(0,12,h))
                   + brows*(inner*3.14-outer*2.37) + pad*.39+.54*corner)
    attend[:,2] = -.7*pad-.36*brows
    attend[:,0] = -.029*x*brows*inner
    # Use the actual smile target to find each character's lower lid.
    # A slight upper cheek raise remains present over open vowels.
    eye_joy = keys["EYE_JOY"]
    delight[:,1] = (np.maximum(eye_joy[:,1]*1000.,0.)*clear*.084 + 1.09*pad +
                    corner*1.24*asymmetric-.68*lids*outer+.86*brows)
    delight[:,2] = -1.49*pad+.51*corner
    delight[:,0] = .056*x*corner + .012*x*pad

    # Split the tongue by geometry rather than using a single atlas quarter.
    # Its paired shells have separate UVs and must move by the same amount.
    oral = group["FaceMouth"]
    tongue = oral & (uv[:,0]>.5) & (uv[:,1]<.5)
    upper = oral & (uv[:,0]<.5) & (uv[:,1]<.25)
    tip = tongue*ease(63 if lin else 54,95 if lin else 87,-z)
    # Preserve contacts where the back of the tongue meets the floor.
    voice[:,1] = tip*(1.36 if lin else 5.04)*(.68+.32*bloom(w/9.))
    voice[:,2] = -tip*(.98 if lin else .64)
    crown = upper*ease(.035,.098,uv[:,1])*(1.-ease(.158,.21,uv[:,1]))
    voice[:,1] -= crown*(.53 if lin else 1.42)*(1.-ease(4.,12.,w))
    voice[:,2] += crown*(.91+.82*ease(5,12,w))

    return {name: val*.001 for name,val in zip(KEYS, (rest, attend, delight, voice))}


def blender(v):
    return (v[:,(0,2,1)] * (-1,1,1)).astype(np.float32)


def object_for(actor, base, indices, groups, keys, shapes):
    name = "Portrait_" + actor
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(blender(base).tolist(), [], indices)
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.location.x = (list(CAST).index(actor)-1)*.295
    for group, mask in groups.items():
        obj.vertex_groups.new(name=group).add(np.flatnonzero(mask).tolist(),1.0,'REPLACE')
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj.shape_key_add(name="Basis",from_mix=False)
    fields = {}
    for name, delta in {**keys, **shapes}.items():
        if np.max(np.abs(delta)) < 1e-7 or name.startswith("EYEEXTRA"):
            continue
        key = obj.shape_key_add(name=name,from_mix=False)
        key.data.foreach_set("co",blender(base+delta).ravel())
        if name in KEYS:
            xyz = np.empty(base.size,np.float32)
            key.data.foreach_get("co", xyz)
            # The same orthogonal change of basis also converts back to glTF.
            fields[name] = blender(xyz.reshape(-1,3))-base
            assert np.max(np.abs(fields[name]-delta)) < 2.e-7
    return obj, fields


def build():
    # This script runs only in a fresh headless project.
    assert bpy.app.background
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    widths = {}
    for actor in CAST:
        base, indices, uv, groups, keys = read_actor(actor)
        shapes = sculpt(actor,base,uv,groups,keys)
        obj, fields = object_for(actor,base,indices,groups,keys,shapes)
        # Runtime deltas use signed micrometres. Hash the ordered source
        # positions so a replacement model can never receive a wrong index.
        content = bytearray(b"FE02" + struct.pack("<I",len(base)))
        content += hashlib.sha256(base.astype("<f4").tobytes()).digest()
        stats = {}
        for key in KEYS:
            move = fields[key]
            quantized = np.round(move*1e6).astype("<i2")
            assert np.all(np.isfinite(move)) and np.max(np.abs(quantized*1.e-6-move))<5.1e-7
            content += quantized.tobytes()
            stats[key] = [int(np.count_nonzero(np.any(quantized,1))),
                          round(float(np.linalg.norm(move,axis=1).max())*1000.,3)]
        path = ROOT/"frontend"/"assets"/f"acting-{actor}.bin"
        path.write_bytes(content)
        widths[actor] = stats
    path = OUTPUT/"Expressions.blend"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(path), copy=True, compress=True)
    print("@@JSON@@" + json.dumps(dict(ok=True, fields=widths, saved=str(path))))


if __name__ == "__main__":
    build()

