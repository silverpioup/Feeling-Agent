"""Small modelling tools for the clothing and room studies (Blender Python).

Author on a front-facing grid in millimetres. Stored geometry uses metres.
Cross sections have single vertices at each seam and real edge thickness.
"""
from functools import lru_cache
from math import cos, sin, pi, sqrt, exp, atan2
from pathlib import Path
import json

import bpy
import bmesh
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[1]
TAU = 2*pi
Z = V((0,0,1))
Y = V((0,1,0))
X = V((1,0,0))
PARTS = []


def begin():
    assert bpy.app.background
    bpy.ops.wm.read_factory_settings(use_empty=True)
    PARTS.clear()
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.preferences.filepaths.save_version = 0


def clamp(u):
    return min(1.,max(0.,u))


def smooth(u):
    u = clamp(u)
    return u*u*(3-2*u)


def mix(a,b,t):
    return V(a).lerp(V(b),clamp(t))


@lru_cache(None)
def rgb(col):
    c=col.lstrip('#')
    value=[int(c[i:i+2],16)/255. for i in (0,2,4)]
    return V([x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in value])


def axis(a):
    return V((cos(a),sin(a),0.))


def path(points, n=5, closed=False):
    points=list(map(V,points))
    total=len(points)
    get=lambda i:points[i%total if closed else min(total-1,max(0,i))]
    result=[]
    for i in range(total if closed else total-1):
        a,b,c,d=[get(i+j) for j in (-1,0,1,2)]
        for k in range(n):
            u=k/n
            result.append((2*b+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u**3)*.5)
    if not closed:
        result.append(points[-1])
    return result


class Part:
    def __init__(self, name, rough=.43, metal=.12):
        self.name=name
        self.rough=rough
        self.metal=metal
        self.v=[]
        self.faces=[]
        self.colors=[]
        PARTS.append(self)

    def point(self,p,c):
        self.v.append((p[0]*.001,-p[2]*.001,p[1]*.001))
        self.colors.append((*[clamp(channel) for channel in c],1.))
        return len(self.v)-1

    def rings(self,segments,steps,at,loop=False,caps=None):
        start=len(self.v)
        for j in range(steps if loop else steps+1):
            for k in range(segments):
                p,c=at(j,k,k*TAU/segments)
                self.point(p,c)
        for j in range(steps):
            first=start+j*segments
            last=start+((j+1)%steps if loop else j+1)*segments
            for k in range(segments):
                l=(k+1)%segments
                self.faces.append((first+k,first+l,last+l,last+k))
        if caps is not None and not loop:
            for j,q in enumerate(caps):
                x=self.point(*q)
                si=start+j*segments*steps
                for k in range(segments):
                    a,b=si+k,si+(1+k)%segments
                    self.faces.append((x,a,b) if j else (x,b,a))

    def ball(self,center,r,c,n=12,m=8,rotation=0):
        o=V(center)
        a,b=axis(rotation),axis(rotation+pi/2)
        rx,ry,rz=(r,r,r) if isinstance(r,(float,int)) else r
        def at(j,k,u):
            v=pi*((j+1)/m-.5)
            normal=(a*cos(u)*rx+b*sin(u)*ry)*cos(v)+Z*rz*sin(v)
            return o+normal,c*(.90+.096*sin(v)+.052*cos(v)*sin(u))
        self.rings(n,m-2,at,caps=[(o-Z*rz,c*.81),(o+Z*rz,c)])

    def rope(self,points,r,c,n=7,closed=False,up=Z):
        points=[V(p) for p in points]
        size=len(points)
        dirs=[]
        a=up
        for i,p in enumerate(points):
            t=(points[(i+1)%size if closed else min(i+1,size-1)]-
               points[(i-1)%size if closed else max(i-1,0)]).normalized()
            if not t.length:
                raise ValueError((self.name,i,"tangent"))
            ax=a-t*a.dot(t)
            if ax.length<.00001:
                ax=t.orthogonal()
            a=ax.normalized()
            dirs.append((a,t.cross(a)))
        def at(j,k,u):
            a,b=dirs[j]
            rad=r(j/(size-1)) if callable(r) else r
            color=c(j/(size-1)) if callable(c) else c
            v=a*cos(u)+b*sin(u)
            return points[j]+v*rad,color*(.938+.088*v.z+.087*v.y)
        end=None if closed else [(points[i],c(j) if callable(c) else c) for j,i in enumerate((0,-1))]
        self.rings(n,size if closed else size-1,at,loop=closed,caps=end)

    def wire(self,controls,r,c,n=7,subdiv=5,closed=False):
        self.rope(path(controls,subdiv,closed),r,c,n,closed)

    def hoop(self,center,a,b,r,c,n=32,m=8):
        a,b=V(a),V(b)
        points=[V(center)+a*cos(TAU*i/n)+b*sin(TAU*i/n) for i in range(n)]
        self.rope(points,r,c,m,True,a.cross(b).normalized())

    def turning(self,base,layers,n=48,horizontal=False):
        # Each adjacent pair of radial sections is joined with an unbroken
        # loop. A repeated first row closes an open-centred return.
        o=V(base)
        axis=Z if horizontal else Y
        a=X
        b=axis.cross(a)
        loop=layers[0][:2]==layers[-1][:2]
        def at(j,k,u):
            y,r,c,*fluting=layers[j]
            if fluting:
                r+=fluting[0](u)
            return o+axis*y+(a*cos(u)+b*sin(u))*r,c
        caps=None if loop else [(o+axis*layers[j][0],layers[j][2]) for j in [0,-1]]
        self.rings(n,len(layers)-1,at,loop=loop,caps=caps)

    def plate(self,points,levels,full=True):
        # points is a closed control polygon. Cross sections are x/y scale,
        # depth, tint. Hollow rings include a return profile on the inside.
        p=[V(q) for q in points]
        o=sum(p,V((0,0,0)))/len(p)
        def at(j,k,u):
            scale,z,tint=levels[j]
            return o+(p[k]-o)*scale+Z*z,tint
        caps=[(o+Z*levels[j][1],levels[j][2]) for j in [0,-1]] if full else None
        self.rings(len(p),len(levels)-1 if full else len(levels),at,loop=not full,caps=caps)

    def finish(self):
        data=bpy.data.meshes.new(self.name)
        data.from_pydata(self.v,[],self.faces)
        data.update()
        if data.validate(verbose=False):
            raise RuntimeError("Mesh required repairs: "+self.name)
        layer=data.color_attributes.new(name="Colour",type="BYTE_COLOR",domain="POINT")
        for attr,c in zip(layer.data,self.colors):
            attr.color=c
        data.color_attributes.active_color=layer
        bm=bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        if not all(edge.is_manifold for edge in bm.edges):
            raise ValueError("Open ring in "+self.name)
        bad=[f.index for f in bm.faces if f.calc_area()<1e-15]
        if bad:
            raise ValueError((self.name,"Degenerate section",bad[:8]))
        bm.to_mesh(data)
        bm.free()
        for p in data.polygons:
            p.use_smooth=True
        material=bpy.data.materials.new(self.name+"_Lustre")
        material.diffuse_color=(1,1,1,1)
        material.roughness=self.rough
        material.metallic=self.metal
        data.materials.append(material)
        ob=bpy.data.objects.new(self.name,data)
        bpy.context.collection.objects.link(ob)
        return ob


def export(label,filename,placements):
    root=ROOT/"outputs"/"atelier"
    root.mkdir(exist_ok=True, parents=True)
    assets = ROOT/"frontend"/"assets"
    out={}
    details={}
    for p in PARTS:
        obj=p.finish()
        out[p.name]=obj
        details[p.name]=sum(len(f)-2 for f in p.faces)
    # Export object-local coordinates before spacing them out for study.
    kits = filename if isinstance(filename,dict) else {filename: tuple(out)}
    if sorted(name for names in kits.values() for name in names) != sorted(out):
        raise ValueError("Every object needs exactly one kit.")
    for file,items in kits.items():
        bpy.ops.object.select_all(action="DESELECT")
        for item in items:
            out[item].select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(assets/file),export_format='GLB',export_vertex_color='ACTIVE',
                                  export_yup=True,export_texcoords=False,export_animations=False,use_selection=True)
    bpy.ops.object.select_all(action="DESELECT")
    for name,subject in out.items():
        x,y,z=placements.get(name,(0,0,0))
        subject.location=(x*.001,-z*.001,y*.001)
        # The GLB uses vertex colours directly. Bind the same layer explicitly
        # in the editable study so Material Preview and Cycles see it as well.
        material=subject.data.materials[0]
        metal,rough=material.metallic,material.roughness
        material.use_nodes=True
        tree=material.node_tree
        node=tree.nodes.new("ShaderNodeVertexColor")
        node.layer_name="Colour"
        node.location=(-540,170)
        surface=tree.nodes.get("Principled BSDF")
        surface.inputs["Metallic"].default_value=metal
        surface.inputs["Roughness"].default_value=rough
        tree.links.new(node.outputs["Color"],surface.inputs["Base Color"])
    bpy.context.scene.display.shading.color_type='VERTEX'
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.shading.color_type='VERTEX'
            view.clip_start=.0001
            view.region_3d.view_distance=max(.14,max(ob.dimensions.length+ob.location.length for ob in out.values())*2.35)
    saved=root/(label+".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(saved),copy=True,compress=True)
    print("@@JSON@@"+json.dumps(dict(ok=True,triangles=details,saved=str(saved),glb=[str(assets/f) for f in kits])))

