"""Small curled ginger cat. Run blender -b -t 4 -P scripts/build_sleeper.py.
Sculpt in metres with open surfaces, indexed rings and colour attributes.
The exported rest positions double as animation coordinates in world-nook.
"""
from pathlib import Path
from math import cos,sin,pi,exp,tanh,sqrt
from random import Random

import bpy
from mathutils import Vector as V

bpy.ops.wm.read_factory_settings(use_empty=True)
DEST=Path(__file__).resolve().parents[1]/"frontend"/"assets"/"study-sleeper.glb"
rand=Random(82459).random
tau=2*pi
cream=(.95,.817,.568)
snow=(.957,.895,.749)
ginger=(.833,.35,.087)
russet=(.382,.093,.025)
pink=(.813,.273,.195)
umber=(.048,.014,.009)
buffers={}


def smooth(t):
    a=min(1,max(0,t))
    return a*a*(3-2*a)


def mix(a,b,t):
    return tuple(x*(1-t)+y*t for x,y in zip(a,b))


def ink(c,t):
    return tuple(x*t for x in c)


def begin(name):
    global part,verts,faces,colors
    part=name
    verts,faces,colors=buffers.setdefault(name,([],[],[]))


def point(p,c):
    x,y,z=p
    verts.append((x,-z,y))
    colors.append((*c,1))
    return len(verts)-1


def patch(u,v,fn,reverse=False):
    prev=[]
    for j in range(v+1):
        row=[]
        for i in range(u+1):
            k=point(*fn(i/u,j/v))
            row.append(k)
            if i and j:
                face=[prev[i-1],prev[i],row[-1],row[-2]]
                faces.append(face[::-1] if reverse else face)
        prev=row


def spline(pts,t):
    z=min(.999999,max(0,t))*(len(pts)-1)
    j=int(z)
    u=z-j
    a,b,c,d=(V(pts[i]) for i in (max(0,j-1),j,j+1,min(j+2,len(pts)-1)))
    return (2*b+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u**3)*.5


def pipe(pts,radius,hue,steps=14,sides=7,up=(0,1,0)):
    for j in range(steps+1):
        t=j/steps
        p=spline(pts,t)
        f=(spline(pts,t+.001)-spline(pts,t-.001)).normalized()
        i=f.cross(V(up)).normalized()
        k=f.cross(i).normalized()
        rx,rh=radius(t) if callable(radius) else (radius,radius)
        row=[]
        for n in range(sides):
            a=n*tau/sides
            color=hue(t,a) if callable(hue) else hue
            row.append(point(p+cos(a)*rx*i+sin(a)*rh*k,color))
        if j:
            for n in range(sides):
                faces.append([prev[n-1],prev[n],row[n],row[n-1]])
        else:
            faces.append(row[::-1])
        prev=row
    faces.append(row)


def oval(center,scale,color,n=24,m=18,transform=None):
    def skin(u,v):
        a,b=u*tau,(v-.5)*(pi-.0001)
        p=V((cos(a)*cos(b),sin(b),sin(a)*cos(b)))
        coords=[x+r*t for x,r,t in zip(center,scale,p)]
        return (transform(*coords) if transform else coords), color(*p) if callable(color) else color
    patch(n,m,skin,True)


def spot(x,w,p=2):
    return exp(-abs(x/w)**p)


def haunch(u,v):
    a,b=u*tau,(v-.5)*(pi-.00001)
    x=.035+.197*cos(a)*cos(b)
    z=-.018+.157*sin(a)*cos(b)
    y=.094+.116*sin(b)+.012*cos(a)*cos(b)
    y=.009+.008*tanh((y-.009)/.011) if y<.009 else y
    # Flank curves around the curled front legs.
    z-=.033*spot(x+.029,.112)
    stripe=(x+.041*sin(z*17.-1.3)+.016*cos(y*22.))*99
    depth=.36+.54*smooth((y-.05)/.12)
    dark=smooth((sin(stripe+.18*sin(stripe*2.4))-.36)*1.85)*depth
    c=mix(ginger,russet,dark*.8)
    c=mix(c,cream,smooth((.092-y-.076*x)/.109))
    c=ink(c,.58+.42*smooth((y-.013)/.108))
    return (x,y,z),c

begin("Flank")
patch(108,87,haunch,True)
oval((.149,.083,.013),(.091,.087,.129),
     lambda x,y,z:mix(ink(ginger,.85),russet,.49*max(0,sin(11*y+z*3+.7*x))),56,58)
# Two tucked forearms and three individually rounded toes per paw.
begin("Socks")
for k in range(2):
    x=-.137+k*.084
    z=.113+.017*k
    y=.042-.011*k
    pipe([(x+.034,.068,z-.11),(x+.021,y+.016,z-.05),(x,y,z),(x-.012,y,z+.032)],
         lambda t:(.035-.006*t,.034-.014*t),
         lambda t,a:mix(ginger,snow,smooth((t-.17)*2.45)),24,22)
    oval((x-.007,y-.003,z+.022),(.036,.021,.036),snow)
    for i in range(3):
        oval((x-.029+i*.019,y-.003,z+.039-.004*abs(i-1)),(.012,.017,.022),ink(snow,.93+.04*(1-abs(i-1))),16,12)

begin("Sleepy")
H=V((-.112,.105,.068))
tilt=-.137
pitch=.156
yaw=-.128


def head(x,y,z):
    # Pitch the face gently into the forelegs before rotating toward the lamp.
    X=x*cos(tilt)-y*sin(tilt)
    Y=(x*sin(tilt)+y*cos(tilt))*cos(pitch)-z*sin(pitch)
    Z=z*cos(pitch)+(x*sin(tilt)+y*cos(tilt))*sin(pitch)
    return H+V((X*cos(yaw)+Z*sin(yaw),Y,-X*sin(yaw)+Z*cos(yaw)))


def front(x,y):
    a=x/.098
    b=y/.082
    width=1+.114*spot(b+.215,.368)
    return .084*sqrt(max(.00001,1.-(a/width)**2-b*b))+.006*spot(a,.331)*spot(b+.27,.43)


def skull(u,v):
    a,b=u*tau,(v-.5)*(pi-.000001)
    y=sin(b)
    x=cos(a)*cos(b)*(1+.114*spot(y+.215,.368))
    z=sin(a)*cos(b)
    lift=.006*spot(x,.331)*spot(y+.27,.43)*smooth(z*5)
    # Parted ginger tabby markings, white blaze and whisker pads.
    curve=abs(x)+.033*sin(8*y+7*x)
    blaze=smooth((.128+.046*cos(4.49*y)-curve)*39)*smooth((.495-y)*2.1)*smooth((z-.06)*5)
    bib=smooth((-y-.19+.055*sin(8*x))*8)*smooth((z-.14)*3)
    stripe=spot(curve-.293-.066*sin(3.93*y),.055)+spot(curve-.16,.042)+spot(curve-.571,.073)
    stripe*=smooth((y-.251+.16*abs(x))*3.17)
    cheek=(spot(y+.061+.3*abs(x)-.351,.057)+spot(y+.219+.284*abs(x)-.345,.063))*smooth((abs(x)-.601)*4.)
    base=mix(ginger,russet,min(.92,(stripe+cheek)*.862))
    c=mix(base,snow,max(blaze,bib))
    c=ink(c,.71+.29*smooth((y+.82)*1.3))
    return head(x*.098,y*.082,z*.084+lift),c


patch(116,84,skull,True)
for side in (-1,1):
    # Blunt triangular ear with a pale rolled helix and inset pink cartilage.
    def cup(u,v):
        a=u*tau
        w=.046*(1-v)**.81+.00039
        x=side*(.058+.046*v+w*cos(a))
        z=.0005+.004*v+.68*w*sin(a)
        y=.039+.079*v-.013*cos(a)*(1.-v)
        inside=smooth((sin(a)-.54)*4)*smooth((v-.063)*6)*smooth((.973-v)*8)
        z-=.694*w*inside
        c=mix(ginger,mix(snow,pink,inside),smooth((sin(a)-.33)*5))
        c=ink(c,.712+.256*v+.13*sin(a))
        return head(x,y,z),c
    begin("EarL" if side<0 else "EarR")
    patch(54,24,cup,side==1)
    for j in range(22):
        x=side*(.04+.05*rand())
        p=head(x,.05+rand()*.009,.006+rand()*.012)
        pipe([p,p+V((-side*.003,.006,.005)),p+V((side*(.004-rand()*.017),.008+rand()*.018,.006))],
             lambda t:(.0017*(1.-t)+.00006,.0018*(1.-t)+.00006),ink(cream,.67+rand()*.3),4,4,(0,0,1))
    begin("Sleepy")
    oval((side*.015,-.024,.077),(.021,.015,.016),snow,28,20,head)
    for j in range(3):
        oval((side*(.021+(j%2)*.005),-.022-.005*(j//2),.091-(j%2)*.0018),
             (.00084,.00082,.00071),russet,8,7,head)
    def eyelid(t,rise=0,depth=0):
        x=side*(.016+.044*t)
        y=.003-.0086*sin(t*2.92)+t*.006+rise
        return head(x,y,front(x,y)+depth)
    pipe([eyelid(j/7,-.0021,.00067) for j in range(8)],lambda t:(.0021*sin(t*pi)+.00004,)*2,
         cream,18,7)
    pipe([eyelid(j/8,0,.0011) for j in range(9)],lambda t:(.00234*sin(t*pi)**.63+.00013,)*2,
         umber,24,8)
    for j in range(2):
        pipe([eyelid(.79+j*.051,.004,.00072),eyelid(.87,.0048,.00072),eyelid(.949,.0088,.00062)],
             lambda t:(.00092*(1-t)+.00012,)*2,russet,6,6)
    pipe([head(0,-.024,.091),head(side*.003,-.031,.091),head(side*.012,-.034,.089),head(side*.019,-.031,.09)],
         lambda t:(.00079+.00033*sin(t*pi),)*2,umber,14,6,(0,0,1))
    for j in range(6):
        start=head(side*(.023+rand()*.006),-.018-j*.0025,.09)
        m=.097*side*(.69+.37*rand())
        pipe([start,start+V((.28*m,.010-.003*j,.014)),start+V((.61*m,.012-.006*j,.014)),
              start+V((m,.008-.008*j,.006))],lambda t:(.00068*(1-t)+.00007,)*2,cream,12,4)
oval((.004,-.035,.063),(.036,.023,.016),snow,29,22,head)
oval((0,-.016,.093),(.0093,.0054,.0054),pink,24,14,head)
oval((0,-.017,.0948),(.0078,.0042,.0037),ink(umber,2.69),20,10,head)
oval((-.001,-.0156,.0984),(.0027,.0011,.00063),cream,12,8,head)

begin("Plume")
def tail(t,a):
    stripe=smooth((sin(t*41.+.333*cos(a))-.09)*2.4)
    c=mix(ginger,russet,.722*stripe)
    return mix(c,cream,smooth((t-.776)*9))


def taper(t):
    d=.032*(.83+.238*sin(t*pi))*sqrt(max(.0002,1-smooth((t-.867)/.133)**2))
    return d,d*.91


pipe([(.154,.057,-.103),(.207,.051,-.048),(.226,.053,.057),
      (.192,.043,.128),(.131,.035,.159),(.042,.034,.182),(-.026,.033,.185),
      (-.122,.031,.182)],taper,tail,161,22)

coat=bpy.data.materials.new("Hand painted coat")
coat.diffuse_color=(1,1,1,1)
coat.roughness=.84
for name,(v,f,c) in buffers.items():
    data=bpy.data.meshes.new(name)
    data.from_pydata(v,[],f)
    data.update()
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(coat)
    for poly in data.polygons:
        poly.use_smooth=True
    layer=data.color_attributes.new(name="Color",type="BYTE_COLOR",domain="POINT")
    for attr,rgba in zip(layer.data,c):
        attr.color=rgba
    data.color_attributes.active_color=layer

bpy.ops.export_scene.gltf(filepath=str(DEST),export_format='GLB',export_vertex_color='ACTIVE',
                          export_yup=True,export_texcoords=False,export_animations=False)

