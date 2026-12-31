"""Real-scale jewellery and parka hardware with matching anchors.

Run with blender --background --factory-startup --python scripts/build_fittings.py
"""
from pathlib import Path
import sys
from math import sin,cos,pi,exp
sys.path.insert(0,str(Path(__file__).resolve().parent))
from atelier_mesh import begin,export,Part,V,X,Y,Z,TAU,rgb,mix,path,axis,clamp

BRASS=rgb("EDAD47")
HONEY=rgb("FFDC94")
DARK=rgb("65422D")
IVORY=rgb("FFF3D6")
SILVER=rgb("B1C4D0")
EDGE=rgb("F1F6F6")
INK=rgb("2B3A4B")
JADE=rgb("227169")


def bloom():
    part=Part("Jasmine",.36,.11)
    # Fold each silk petal about its midrib. Double rows overlap in
    # pinwheel order. The rim remains curved when seen from the side.
    for row,n in enumerate([6,5]):
        scale=1 if row==0 else .644
        for i in range(n):
            rot=i*TAU/n-.25+row*.39
            R,T=axis(rot),axis(rot+pi/2)
            width=(3.36+.237*sin(2.*rot))*scale
            length=(10.75+.85*cos(rot*3.))*scale
            def sample(u,a):
                margin=sin(u*pi)**.61
                fan=margin*(.68+.43*u)
                x=cos(a)*width*fan
                y=u*length+.71*scale
                fold=(x*.314+.574*x*x/width+.94*(u-.34)**2+.32*sin(u*6.74))
                z=(.9+1.41*row+(2.08+.48*cos(3.*rot))*u+.76*row*u
                   +fold+.39*sin(a)*(margin**.61))
                p=R*y+T*(x+.96*u*u)+Z*z
                c=mix(rgb("EDAC66"),rgb("FFF9E9"),min(1,u*1.61))
                c*=.91+.11*sin(a)+.075*cos(2*a)+.052*u
                return p,c
            part.rings(12,10,lambda j,k,a:sample((j+1)/12,a),
                       caps=[sample(0,0),sample(1,0)])
    part.ball((0,0,1.4),(4.16,4.16,1.97),DARK,18)
    part.hoop((0,0,3.88),X*3.18,Y*3.18,.397,BRASS,27)
    for j in range(9):
        w=axis(j*TAU/9+.36)
        top=w*2.4+Z*(5.04+.31*sin(j*5.7))
        part.rope([w*.93+Z*2.43,w*1.77+Z*4.49,top],.209,BRASS,6)
        part.ball(top,.684,BRASS if j%2 else HONEY,9,5)
    part.ball((0,0,4.53),(1.94,1.94,1.59),HONEY,16,10)
    part.ball((-.45,.41,5.03),(1.11,1.12,1.03),IVORY)
    return part


def leaf():
    part=Part("JadeLeaf",.34,.25)
    def face(u,a):
        v=sin(u*pi)**.83
        x=cos(a)*4.54*v*(1.22-.52*u)
        p=V((x+.97*u*u,u*22.4,.093*x+.081*x*x+1.62*sin(u*3.4)+sin(a)*.655*v))
        c=mix(rgb("123C46"),rgb("429989"),.3+u*.47+.147*cos(a))*(.91+.17*sin(a))
        return p,c
    part.rings(12,10,lambda j,k,a:face((j+1)/12,a),caps=[face(0,0),face(1,0)])
    mid=[face(.012+i/16,pi/2)[0] for i in range(16)]
    part.rope(mid,lambda f:.256-.13*f,HONEY,6)
    for i in range(1,4):
        for k in (-1,1):
            line=[face(.17*i+.12*j/6+.008*k,pi/2+k*(.075+j*.184))[0] for j in range(7)]
            part.rope(line,.119,JADE*1.38,5)
    return part


def rounded(corners,sub=3):
    # A circular fillet at each corner, with straight sides between turns.
    v=[V((x,y,0)) for x,y,_ in corners]
    outline=[]
    for i,q in enumerate(v):
        r=corners[i][2]
        a=q+(v[i-1]-q).normalized()*r
        b=q+(v[(i+1)%len(v)]-q).normalized()*r
        for j in range(sub+1):
            f=j/sub
            outline.append(a*(1-f)**2+q*2*f*(1-f)+b*f*f)
    return outline


def slider():
    part=Part("Traveller",.279,.54)
    top=rounded([(-6.8,6,1.6),(6.8,6,1.6),(7.64,3.17,1.2),
                 (5.43,-8.63,2.),(-5.43,-8.63,2.),(-7.64,3.17,1.2)])
    part.plate(top,[(.87,-2,INK),(.98,-1,INK),(1,1,SILVER*.59),(.98,2.1,SILVER),
                    (.91,2.74,EDGE),(.81,2.91,SILVER)])
    part.plate(top,[(.76,2.79,INK),(.68,3.,INK)])
    # Raised saddle and articulated, hollow pull. Taper the return
    # profile rather than painting a slot into a plate.
    for side in (-1,1):
        x=side*3.7
        part.wire([(x,2.95,1.4),(x,2.9,4.66),(x,1.52,6.04),
                   (x,-3.91,6.04),(x,-5.92,4.38),(x,-6.22,1.3)],1.06,SILVER,9,3)
        part.ball((x,1.,6.12),(.944,1.42,.4),EDGE)
    part.rope([(-5.41,-3.24,5.49),(5.41,-3.24,5.49)],1.21,HONEY,12)
    part.ball((0.,3.2,3.1),(.94,.98,.44),BRASS)
    # A cool cast nickel rim around a warm enamelled inset.
    ring=rounded([(-3.81,-2.88,1.25),(3.81,-2.88,1.28),(6.26,-19.76,2.21),
                  (5.61,-29.44,2.92),(-5.61,-29.44,2.92),(-6.26,-19.76,2.21)],5)
    start=len(part.v)
    part.plate(ring,[(.82,5.59,SILVER*.55),(.965,5.59,INK),(1.,6.28,SILVER),
                     (.966,7.67,EDGE),(.91,7.92,SILVER),(.69,7.92,SILVER*.8),
                     (.597,7.61,INK),(.581,6.08,INK),(.67,5.59,SILVER*.62)],False)
    part.rope([(-4.72,-18.62,6.96),(4.72,-18.62,6.96)],1.1,SILVER,10)
    tab=rounded([(-3.6,-19.6,.79),(3.6,-19.6,.79),(3.32,-31.6,.91),(-3.32,-31.6,.91)])
    part.plate(tab,[(1.,6.02,DARK),(1.,7.3,DARK),(.91,7.9,BRASS)])
    for k in (-1,1):
        for i in range(3):
            x=k*2.23
            part.rope([(x,-21.-i*3,7.84),(x,-22.6-i*3,7.89)],.209,IVORY,6)
    part.ball((0,-24.85,7.88),(1.41,1.41,.358),INK)
    part.ball((0,-24.85,8.03),(1.18,1.18,.43),HONEY)
    for i in range(start,len(part.v)):
        x,z,y=part.v[i]
        part.v[i]=(x-(y+.00324)*.092,z+(y+.00324)*.174,y)
    return part


def astral():
    part=Part("EveningStar",.249,.43)
    mul=[(10.31 if i%2==0 else 5.06) for i in range(10)]
    points=rounded([(r*sin(i*pi/5),r*cos(i*pi/5),.75 if i%2 else 1.28)
                    for i,r in enumerate(mul)],4)
    part.plate(points,[(.96,-1.41,DARK),(1.,-.93,BRASS),(1.,.83,BRASS*.61),
                       (.91,1.49,HONEY),(.77,1.49,BRASS),(.73,1.19,DARK)])
    part.plate(points,[(.691,1.204,DARK),(.65,1.33,rgb("862343")),(.371,1.99,rgb("F68378"))])
    part.hoop((0.,0.,2.06),X*2.73,Y*2.73,.415,HONEY,18)
    part.ball((0.,0.,2.19),(2.3,2.3,1.27),rgb("FFF2C1"),12,6)
    part.hoop((0,9.51,-.06),X*1.53,Y*2.34,.516,BRASS,18)
    part.hoop((0,12.64,-.06),Z*1.48,Y*2.31,.487,HONEY,18)
    return part


def boxwood():
    piece=Part("Boxwood",.41,.16)
    # Four sectors meet along the grain. Connect the counterbores on
    # both faces through a single wall so all four holes are open.
    outer=6.81
    quarters=12
    edge=[X*(outer*i/6) for i in range(6)]
    edge+=[axis(i*pi/(2*quarters))*outer for i in range(quarters)]
    edge+=[Y*(outer*(6-i)/6) for i in range(6)]
    pale=rgb("D99755")
    heart=rgb("84422A")
    knots={}
    def unique(p,c):
        key=tuple(round(v,4) for v in p)
        if key not in knots:
            knots[key]=piece.point(p,c)
        return knots[key]
    def grain(p):
        x,y=p.x,p.y
        line=1.74*x+.25*y-.38*cos(y*.37+x*.51)
        return mix(heart,pale,.68+.21*sin(line)+.087*sin(line*3.))
    def bridge(aa,bb):
        for j in range(len(aa)):
            piece.faces.append((aa[j-1],aa[j],bb[j],bb[j-1]))
    for i in range(4):
        A=axis(i*pi/2)
        B=axis((i+1)*pi/2)
        center=(A+B)*2.46
        last=None
        for z,r,f,brightness in [
            (3.87,1.71,1,.86),(3.99,1.71,.51,1.),(3.95,1.63,0,1.2),
            (3.66,1.34,0,.69),(3.41,1.236,0,.48),(-1.12,1.26,0,.28),
            (-1.51,1.52,0,.65),(-1.64,1.79,0,.68),(-1.64,1.79,1,.48)]:
            ring=[]
            for pt in edge:
                q=A*pt.x+B*pt.y
                p=(center+(q-center).normalized()*r).lerp(q,f)+Z*z
                ring.append(unique(p,grain(p)*brightness))
            if last:bridge(last,ring)
            last=ring
    last=None
    for r,z,c in [
        (outer,3.87,None),(7.28,4.02,heart),(7.57,4.61,DARK),
        (7.92,5.08,BRASS),(8.62,5.26,HONEY),(9.21,5.09,BRASS),
        (9.66,4.94,None),(10.05,4.53,None),(10.36,3.91,None),
        (10.54,2.89,None),(10.42,1.43,heart),(10.51,.62,heart),
        (10.16,-.66,heart),(9.55,-1.46,DARK),(8.71,-1.64,DARK),(outer,-1.64,None)]:
        ring=[]
        for j in range(4*quarters):
            p=axis(j*TAU/(4*quarters))*r+Z*z
            ring.append(unique(p,c if c is not None else grain(p)))
        if last:bridge(last,ring)
        last=ring
    # Ivory cotton is drawn through the holes in two diagonal passes.
    # Lift the return over the first stitch by a strand diameter.
    for side,h in ((1,4.58),(-1,5.72)):
        u=X+Y*side
        anchors=[u*-2.46-Z*2.65,u*-2.46+Z*2.8,u*-2.14+Z*4.38,
                 u*-1.42+Z*h,Z*(h+.16),u*1.42+Z*h,
                 u*2.14+Z*4.38,u*2.46+Z*2.8,u*2.46-Z*2.65]
        piece.wire(anchors,.533,IVORY,8,4)
    return piece


begin()
boxwood()
bloom()
leaf()
slider()
astral()
export("PersonalFittings","personal-fittings.glb",{
    "Jasmine":(-44,0,0),"JadeLeaf":(-22,-11,0),"Traveller":(2,4,0),"EveningStar":(30,0,0),
    "Boxwood":(58,0,0),
})
