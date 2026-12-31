"""Rebuild the study's physical reading light, tea set and open book.
Run from the project with blender -b -t 4 -P scripts/build_study.py.
Blender Z is height. glTF converts it to Three.js Y on export.
"""
import bpy
import math
from pathlib import Path

pi = math.pi
sin, cos = math.sin, math.cos
target = Path(__file__).resolve().parents[1] / "frontend" / "assets" / "study-desk.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgba, metal=0, rough=.48):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgba, 1)
    m.metallic = metal
    m.roughness = rough
    return m


gold = material("Patinated brass", (.51,.267,.074), .86, .235)
trim = material("Burnished edges", (.88,.59,.29), .84, .18)
lamp = material("Fluted paper", (1,.73,.36))
cord = material("Silk cord", (.058,.031,.015))
glaze = material("Celadon", (.175,.39,.362), .03,.2)
ivory = material("Ivory", (.78,.71,.52), .03,.18)
tea = material("Jasmine tea", (.122,.03,.005), .14,.105)
paper = material("Pages", (.784,.688,.516), 0,.88)
leather = material("Bookbinding", (.085,.016,.008))
ribbon = material("Bookmark", (.281,.020,.008))


def surface(name, mat, vertices, faces, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = smooth
    return obj


def turn(name, mat, profile, x=0, y=0, steps=64, flutes=0):
    v,f=[],[]
    for j, (radius,z) in enumerate(profile):
        for i in range(steps):
            a = 2*pi*i/steps
            r = radius + (flutes if i%2 else 0)
            v.append((x+r*cos(a),y+r*sin(a),z))
            if j:
                a=(j-1)*steps+i
                b=(j-1)*steps+(i+1)%steps
                f.append((a,b,b+steps,a+steps))
    return surface(name,mat,v,f,not flutes)


def ring(x,y,z,r,thick,mat=trim):
    profile=[(r+thick*cos(i*pi/8),z+thick*sin(i*pi/8)) for i in range(17)]
    turn("Rim",mat,profile,x,y,48)


def wire(name, points, w, mat=gold):
    curve = bpy.data.curves.new(name,"CURVE")
    curve.dimensions='3D'
    curve.bevel_depth=w
    curve.bevel_resolution=3
    spline=curve.splines.new("POLY")
    spline.points.add(len(points)-1)
    for pt,coord in zip(spline.points,points):
        pt.co=(*coord,1)
    obj=bpy.data.objects.new(name,curve)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)


# A library lamp with a real open pleated shade. Its light source sits
# between two wire hoops rather than behind a billboard.
turn("Foot",gold,[(.001,.003),(.108,.003),(.112,.006),(.112,.012),(.108,.017),
    (.089,.019),(.085,.024),(.082,.032),(.078,.035),(.046,.038),(.042,.042),
    (.039,.05),(.031,.052),(.029,.059),(.026,.061),(.019,.071),(.017,.086),
    (.019,.093),(.021,.101),(.019,.108),(.011,.113),(.011,.363),
    (.022,.368),(.023,.387),(.031,.393),(.031,.412),(.001,.413)])
for z,r,w in [(.011,.112,.0015),(.034,.078,.002),(.067,.022,.0015),(.112,.014,.003),
              (.318,.012,.0025),(.367,.021,.003),(.4,.031,.002)]:
    ring(0,0,z,r,w)
turn("Ceramic inlay",glaze,[(.01,.118),(.016,.12),(.017,.135),(.016,.167),(.012,.22),(.011,.23)])
turn("Paper",lamp,[(.195,.337),(.191,.35),(.109,.549),(.104,.56)],steps=156,flutes=.007)
for z,r in [(.337,.199),(.56,.108)]:
    ring(0,0,z,r,.0045,cord)
    ring(0,0,z+.002,r+.003,.0015,trim)
for i in range(3):
    a=i*2*pi/3
    wire("Shade strut",[(0,0,.374),(.19*cos(a),.19*sin(a),.343)],.0018)
# The swinging pull and strain relief are in study-pull.glb.
wire("Cable",[(.09,.02,.01),(.145,.047,.004),(.195,.09,.004),(.283,.114,.004),
              (.329,.125,-.012),(.35,.126,-.45)],.0025,cord)

# Tea cup on a thrown saucer, with a separate reflective liquid surface.
x,y=.148,-.147
turn("Saucer",glaze,[(.001,.002),(.038,.002),(.065,.006),(.078,.012),(.077,.015),
     (.07,.014),(.053,.009),(.039,.008),(.001,.008)],x,y)
turn("Cup",ivory,[(.001,.008),(.027,.008),(.028,.016),(.036,.024),(.04,.035),
     (.042,.051),(.045,.095),(.0465,.101),(.0435,.102),(.042,.096),(.039,.05),
     (.035,.031),(.02,.018),(.001,.018)],x,y)
ring(x,y,.101,.0455,.0013)
ring(x,y,.088,.0445,.001,glaze)
turn("Infusion",tea,[(.044,.093),(.042,.091),(.001,.091)],x,y)
wire("Handle",[(x+.041+.029*sin(pi*i/24),y,.055+.027*cos(pi*i/24)) for i in range(25)],.0055,ivory)

# Bowed paper leaves and bookmark, in separate layers above the cover.
for s in (-1,1):
    for k in range(7):
        vs,fs=[],[]
        for j in range(2):
            for i in range(17):
                f=i/16
                u=s*f*(.145 if k else .154)
                v=(j-.5)*(.203 if k else .215)
                height=.004+.003*k+(.005+.0014*k)*sin(pi*f)+.001*f*sin(k*3.8)
                vs.append((.345+u*.97-v*.24,.017+u*.24+v*.97,height))
                if j and i:
                    face=(i-1,i,i+17,i+16)
                    fs.append(face if s>0 else face[::-1])
        surface("Folio",paper if k else leather,vs,fs)
wire("Bookmark",[(.345,.017,.026),(.38,-.104,.024),(.397,-.123,.005),
                 (.426,-.153,.003)],.003,ribbon)

# A pair of well-used round reading glasses, with the folded temples
# supporting the frame on the open page.
for s in (-1,1):
    cx=.337+s*.032
    ring(cx,.019,.047,.026,.00115)
    wire("Temple",[(cx+s*.026,.019,.047),(cx+s*.030,.017,.046),
        (cx+s*.032,-.012,.039),(cx+s*.027,-.047,.037),
        (cx+s*.022,-.057,.034)],.00115,trim)
wire("Bridge",[(.331,.017,.047),(.334,.014,.05),(.34,.014,.05),(.343,.017,.047)],.001,trim)

# A capped fountain pen with a turned brass ferrule and clip.
ink=material("Lacquer",(.006,.021,.018),.34,.22)
def pen(t):
    return (.245+t*.181,-.178+t*.983,.0055)
wire("Fountain pen",[pen(0),pen(.138)],.005,ink)
for a,b in [(0,.003),(.079,.082),(.097,.099),(.132,.138)]:
    wire("Ferrule",[pen(a),pen(b)],.00535,trim)
wire("Pen clip",[(pen(t)[0],pen(t)[1],z) for t,z in
                 [(.135,.01),(.126,.0123),(.099,.0123),(.094,.0106)]],.0012,trim)

# Turned pencil cup, linen journal and the first few sharpened pencils.
ceramic=material("Ink blue",(.013,.05,.071),.12,.28)
ochre=material("Ochre",(.41,.173,.026),.05,.42)
turn("Pot",ceramic,[(0,.002),(.042,.002),(.049,.013),(.042,.101),(.043,.109),
                     (.04,.111),(.037,.109),(.038,.017),(0,.017)],-.316,.019)
ring(-.316,.019,.109,.042,.0013)
for i in range(8):
    a=2.4*i
    length=.143+.039*sin(2.12*i)**2
    def pencil(y):
        return (-.316+(.005+y*.27)*cos(a),.019+(.004+y*.23)*sin(a),y)
    wire("Pencil",[pencil(.02),pencil(length)],.0037,[ink,ochre,leather,glaze][i%4])
    wire("Wood",[pencil(length),pencil(length+.006)],.0026,paper)
    wire("Lead",[pencil(length+.006),pencil(length+.01)],.0011,cord)
for j,mat in enumerate([leather,paper,leather,ceramic,paper,ceramic]):
    z=[.003,.014,.026,.03,.044,.058][j]
    h=.004 if mat!=paper else (.02 if j<3 else .026)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(-.537,-.104,z))
    journal=bpy.context.object
    journal.dimensions=(.196,.147,h) if mat==paper else (.21,.15,h)
    journal.rotation_euler.z=.1 if j<3 else -.13
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    journal.data.materials.append(mat)
    bevel=journal.modifiers.new("Rounded corners","BEVEL")
    bevel.width=.0018
    bevel.segments=3

bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active=bpy.context.scene.objects[0]
bpy.ops.object.convert(target='MESH')
# One draw per material. Keep the original normals at turned and pleated edges.
for mat in list(bpy.data.materials):
    bpy.ops.object.select_all(action="DESELECT")
    objects=[ob for ob in bpy.context.scene.objects if ob.active_material==mat]
    if not objects:
        continue
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    if len(objects)>1:
        bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=str(target),export_format="GLB",export_yup=True,export_cameras=False)

