# « Medieval Wooden Crane » by rautkrutant055 (CC BY 4.0, CREDITS.md) lightened for the Grand Conseil's yard:
# blender --background --disable-autoexec Crane01_texture.blend -P tools/meshy/grue.py -- <textures dir> <out.glb>
import bpy, bmesh, os
from mathutils import Vector
import sys
TEX=sys.argv[sys.argv.index('--')+1]  # the model's src/textures/
OUT=sys.argv[sys.argv.index('--')+2]  # public/models/grue-cathedrale.glb
files=os.listdir(TEX)
# textures: relink by name, only base colours kept (height/normal/metallic dropped), 512 px
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt=m.node_tree; bsdf=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    for n in list(nt.nodes):
        if n.type!='TEX_IMAGE' or not n.image: continue
        base=os.path.basename(n.image.filepath.replace('\\','/'))
        stem=base.rsplit('.',1)[0]
        if not any(k in stem for k in ('Base_Color','COL')):
            nt.nodes.remove(n); continue
        f=next((x for x in files if x.rsplit('.',1)[0]==stem), None)
        if not f: print('MISSING',base); continue
        img=bpy.data.images.load(TEX+f); img.scale(512,512)
        n.image=img
        for l in list(bsdf.inputs['Base Color'].links): nt.links.remove(l)
        nt.links.new(n.outputs['Color'], bsdf.inputs['Base Color'])
    for nm in ('Normal',):
        for l in list(bsdf.inputs[nm].links): nt.links.remove(l)
    for l in list(bsdf.inputs['Metallic'].links): nt.links.remove(l)
    bsdf.inputs['Metallic'].default_value = 0.6 if m.name=='Metal' else 0.0
    bsdf.inputs['Roughness'].default_value = 0.55 if m.name=='Metal' else 0.9
    for n in list(nt.nodes):
        if n.type in ('DISPLACEMENT','BUMP','NORMAL_MAP'): nt.nodes.remove(n)
# apply transforms
for o in bpy.data.objects:
    o.select_set(o.type=='MESH')
bpy.context.view_layer.objects.active=next(o for o in bpy.data.objects if o.type=='MESH')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
AX=Vector((2.34,0.19,2.14)); RW=2.25
def edit(o, kill):
    bm=bmesh.new(); bm.from_mesh(o.data)
    gone=[v for v in bm.verts if kill(v.co)]
    bmesh.ops.delete(bm, geom=gone, context='VERTS'); bm.to_mesh(o.data); bm.free()
# the hanging rope and the hook: ours instead
rope=bpy.data.objects['Low_poly_Rope.006']
edit(rope, lambda c: c.x < -4.15 and c.z < 10.85)
metal=bpy.data.objects['Cylinder.004_Cylinder.008']
edit(metal, lambda c: c.x < -4.6 and c.z < 6.5)
# the wheel: every loose part all of whose vertices are in its disc
def split_wheel(o):
    bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    seen=set(); take=[]
    for v in bm.verts:
        if v.index in seen: continue
        st=[v]; seen.add(v.index); part=[]
        while st:
            a=st.pop(); part.append(a)
            for e in a.link_edges:
                b=e.other_vert(a)
                if b.index not in seen: seen.add(b.index); st.append(b)
        if all(1.6<p.co.x<3.1 and ((p.co.y-AX.y)**2+(p.co.z-AX.z)**2)**0.5<RW for p in part): take+= [p.index for p in part]
    bm.free()
    return set(take)
wheels=[]
for name in ('Cylinder.005_Cylinder','Cylinder.004_Cylinder.008'):
    o=bpy.data.objects[name]
    idx=split_wheel(o)
    print(name,'wheel verts',len(idx))
    if not idx: continue
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    for v in o.data.vertices: v.select = v.index in idx
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    wheels+= [x for x in bpy.context.selected_objects if x is not o]
bpy.ops.object.select_all(action='DESELECT')
for w in wheels: w.select_set(True)
bpy.context.view_layer.objects.active=wheels[0]
bpy.ops.object.join()
wheel=bpy.context.view_layer.objects.active; wheel.name='wheel'
bpy.context.scene.cursor.location=AX
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
# lighter: collapse each to a budget
budget={'Low_poly_Rope.006':900,'Cylinder.004_Cylinder.008':1400,'Cylinder.005_Cylinder':1800,'Cube.004_Cube.061':1600,'wheel':2200}
for o in bpy.data.objects:
    if o.type!='MESH': continue
    tris=sum(len(p.vertices)-2 for p in o.data.polygons)
    r=min(1.0, budget.get(o.name,1500)/max(1,tris))
    if r<1:
        mod=o.modifiers.new('dec','DECIMATE'); mod.ratio=r
        bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='dec')
    print('OUT',o.name, sum(len(p.vertices)-2 for p in o.data.polygons),'tris')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True, export_image_format='JPEG', export_jpeg_quality=80, export_animations=False, export_materials='EXPORT')
