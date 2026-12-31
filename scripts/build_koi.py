"""One rig-neutral koi for the moving water pass in Morning.

Blender millimetre grid, +X points from the tail towards the mouth, +Y is up.
The first cover is a red and white carp. Two variations are shaded in the lake.
"""
from math import sin, cos, pi, exp
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from atelier_mesh import V, X, Y, Z, Part, begin, export, mix, path, rgb, smooth

begin()
fish=Part("Nishiki",.289,.072)
white=rgb("FCF4DB")
orange=rgb("FF5A22")
ink=rgb("241A24")
edge=rgb("FFA953")

sections=path([
    (-306,13,12),(-264,16,20),(-208,26,32),(-134,46,53),(-52,63,78),
    (33,75,97),(102,82,102),(165,79,93),(208,72,79),(253,62,61),
    (298,46,40),(322,29,25),(334,14,11)],4)

def body(i,j,a):
    x,w,h=sections[i]
    y=h*sin(a)+11.*exp(-((x-67.)/186.)**2)-15.*smooth((x-224.)/100.)
    z=w*cos(a)*(1.-.112*sin(a))
    # Unequal islands spanning the back and gill plates.
    spot=sin(x*.034+.51*cos(z*.095))+sin(x*.012-1.4+z*.021)+.27*sin(z*.074+x*.065)
    red=smooth((spot-.02)*1.8)
    if x>195:
        red=1.-smooth((((x-241)*.021)**2+(z*.017)**2-.77)*2.72)
    tint=mix(white,orange,red)*(.7+.252*sin(a)+.113*cos(a)**2)
    return V((x,y,z)),tint
fish.rings(36,len(sections)-1,body,caps=[(V((-310,0,0)),white*.62),
                                        (V((336,-15.,0)),white)])
for side in (-1,1):
    def mirror(pts):
        return [(x,y,z*side) for x,y,z in pts]
    eye=V((263,17.,53.2*side))
    fish.ball(eye,(13.6,14.9,9.34),edge,18,11)
    fish.ball(eye+Z*(side*5.67),(9.46,9.1,5.81),ink,16)
    fish.ball(eye+V((3.5,3.91,side*10.78)),(2.29,2.28,1.39),white,10,6)
    fish.wire(mirror([(188,65,34),(174,34,71),(167,4,79),(169,-29,74),(195,-49,50)]),
              2.1,rgb("D48C6D"),7)
    fish.wire(mirror([(323,-18,23),(332,-20,29),(325,-29,36),(296,-42,35),(279,-46,35)]),
              lambda u:2.46-1.61*u,white,7)
fish.hoop((332,-17.,.0),Z*15.9,Y*8.6,3.6,rgb("EEA075"),22)
fish.ball((334,-17.,0.),(2.8,7.3,15.4),rgb("A05A44"),14,8)


def membrane(start,along,cross,normal,radius,base,tip):
    """A tapering fan with finite thickness and radiating pleats."""
    o=V(start)
    def sample(u,a):
        margin=max(0,sin(u*pi))**.592
        width=margin*(.53+.884*u)
        v=width*cos(a)
        ridges=cos(14.*v-3.*u)
        p=o+along*u+cross*(radius*v)+normal*(
            (5.4-2.84*u)*margin*sin(a)+1.23*width*ridges+6.73*u*u)
        return p,mix(base,tip,u)*(.921+.091*ridges+.041*sin(a))
    fish.rings(16,13,lambda j,k,a:sample((j+1)/15,a),caps=[sample(0,0),sample(1,0)])


for s in (-1,1):
    membrane((-228,2*s,.4*s),V((-217.,97.*s,1.39*s)),Y*s,Z*s,36.6,orange,white)
    membrane((161,-14,58*s),V((-136,-26.,105.*s)),V((.563,0,.826*s)),Y,42.2,edge,white)
    membrane((-81,-32,23*s),V((-107,-31.,51.*s)),V((.323,0,.916*s)),Y,23.3,orange,white)
membrane((106,83.,0.),V((-296.,-24.,0.)),Y,Z,43.3,edge,white)
membrane((-128,-37.,0.),V((-108.,-14.,0.)),Y,Z,24.3,edge,white)
export("Nishiki","morning-nishiki.glb",{})

