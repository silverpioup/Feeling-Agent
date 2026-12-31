"""Four physical objects to find in the rooms. Blender 4.3+, dimensions in mm.

    blender --background --factory-startup --python scripts/build_room_pieces.py
"""
from pathlib import Path
import sys
from math import sin,cos,pi,exp,sqrt
sys.path.insert(0,str(Path(__file__).resolve().parent))
from atelier_mesh import begin,export,Part,V,X,Y,Z,TAU,rgb,mix,clamp,path


HONEY=rgb("EAA646")
EDGE=rgb("FFDA93")
GOLD=rgb("D4803B")
BRASS=rgb("965027")
PATINA=rgb("472E30")
LINEN=rgb("FFF7E8")
JADE=rgb("16695F")
SEA=rgb("399692")
INDIGO=rgb("2B4259")
INK=rgb("412233")
RED=rgb("BB2824")
ROSE=rgb("FF7362")


def radial(a):
    return X*sin(a)+Z*cos(a)


def library():
    # Two spun-brass channels clamp the actual pleats. The cord is separate
    # because it has to swing below the channel when the shade is tapped.
    p=Part("Scallop",.367,.52)
    p.turning((0,0,0),[
        (-1.,192,BRASS),(-1.55,198,BRASS),(-.37,201,HONEY),(1,201,EDGE),
        (2,200,GOLD),(3.8,200,BRASS),(5,200,HONEY),(5.9,199,EDGE),
        (6.4,192,HONEY),(-1.,192,BRASS)
    ],n=144)
    p.turning((0,0,0),[(219.,102.,BRASS),(219.,109.,HONEY),(220.,109.7,EDGE),
        (222.,109.,HONEY),(223.,108.,GOLD),(224.,108.,EDGE),(225.,107.,HONEY),
        (225.,101.,BRASS),(219.,102.,BRASS)],n=100)
    festoon=[]
    for k in range(18):
        a=TAU*k/18.
        center=radial(a)*199.
        p.ball(center-1.2*Y,3.3,GOLD,9,6)
        p.ball(center-4.8*Y,2.2,EDGE,9,5)
        p.ball(center-8.9*Y,(2.9,4.41,2.9),JADE,10,6)
        frieze=[radial(a+TAU*j/(18*12))*198.-Y*(1.+13.*sin(pi*j/12)**.82) for j in range(13)]
        festoon.extend(frieze[:-1])
    p.rope(festoon,1.02,HONEY,n=6,closed=True,up=Y)
    # Three steel ribs concealed under the pleats. Fold their ends into
    # the channels, leaving clearance for the shade and its light.
    for k in range(3):
        d=radial(.34+k*TAU/3.)
        p.rope([d*195.+Y*2.,d*178.+Y*9.,d*91.+Y*216.,d*104.+Y*222.],
               1.43,BRASS,n=8)
    # Socket and strain relief. The element surrounds the pull pivot in
    # object space so the chain never begins in midair.
    o=V((-57,0,139))
    p.rope([Y*37, o+Y*20,o*1.302+Y*4.72],2.55,BRASS,n=9)
    p.rope([o+Y*20,o+Y*2],2.49,BRASS,n=8)
    p.turning(o,[(0.,4.,BRASS),(1,5.9,HONEY),(2.9,6,GOLD),(4.8,4.7,BRASS),
                 (11.,4.7,BRASS),(12.5,5.,EDGE),(14.,4.2,HONEY)],n=16)
    pull=Part("JadePull",.281,.36)
    pull.rope([(0,1,0),(0,-123,0)],.89,BRASS,8)
    for i in range(22):
        pull.ball((0.,-3.-5.42*i,0),1.975,HONEY,9,5)
    fluting=lambda a:.72*sin(10*a)
    pull.turning((0,-139.,0.),[(-32,1.1,GOLD),(-30.,3.82,EDGE),(-28,4.9,HONEY),
        (-27,4.9,BRASS),(-26.,6.,GOLD),(-25.,7.54,EDGE),(-24.,8.21,HONEY),
        (-22.,9.47,JADE*.52),(-18,12.47,JADE,fluting),(-10,13.21,SEA,fluting),
        (-3,11.43,JADE,fluting),(1.,9.18,JADE),(5.,6.95,JADE*.58),
        (6.,7.86,HONEY),(7.7,7.28,EDGE),(9.,5.9,BRASS),(12.,4.3,GOLD),
        (13.,4.6,EDGE),(15.,3.3,HONEY),(18.,2.,BRASS)],n=50)
    pull.hoop((0,-152,0),X*13.52,Z*13.52,.92,HONEY,36)
    pull.ball((0,-154.,13.3),(2.81,2.81,1.22),EDGE)
    pull.ball((0,-172.,0.),3.55,HONEY,14,8)


def ame():
    # A stuffed handkerchief. The two sides of a folded layer run continuously
    # around its hem. Small asymmetries in the stuffing catch the paper light.
    head=Part("Teru",.843,0.)
    def surface(v,a):
        c=cos(v)
        neck=clamp(-v+.244)
        crinkle=(.16*sin(8*a+v)+.47*cos(11*a+.2*v)+.31*sin(6*a-v))
        r=c*(34.3+crinkle*neck*2.2+.53*cos(3*a+.96)*c)
        p=V((sin(a)*r,33.14*sin(v)-.56*c*cos(2*a),cos(a)*r+.66*c))
        shadow=smoothstep(-1.43,-.71,v)
        return p,mix(rgb("AE7461"),LINEN,shadow)*(.968+.078*crinkle*neck)
    head.rings(64,28,lambda j,k,a:surface(pi*((j+1)/30-.5),a),
               caps=[surface(-.5*pi,0),surface(.5*pi,0)])
    head.ball((0,32.,0.),(4.35,3.,4.11),LINEN*.74)
    head.hoop((0,36.7,0.),X*3.1,Y*4.83,1.,BRASS,18,6)
    head.rope([(0,37.,0),(.2,42,0.)],1.26,HONEY,n=7)
    for s in [-1,1]:
        # Stitched charcoal eyes. A raised running stitch along the smile,
        # two embroidered cheek marks and slight variation in thread width.
        head.ball((s*11.77,.74+s*.53,32.87),(2.21,3.22,1.41),INK,14,9,.034*s)
        head.ball((s*11.31,1.93+s*.53,34.09),(.62,.74,.41),LINEN,9,6)
        for k in range(3):
            a=s*(.429+.054*k)
            pts=[]
            for j in range(4):
                p,c=surface(-.118-.082*j/3,a-.019*j/3)
                pts.append(p+radial(a)*.31)
            head.rope(pts,.49,ROSE,6)
    smile=[]
    for k in range(15):
        t=k/7.-1
        p,_=surface(-.327+.112*t*t+.013*t,.222*t)
        smile.append(p+Z*.58)
    head.rope(smile,lambda u:.54+.274*sin(pi*u),INK,7)

    tie=Part("Kumihimo",.42,.19)
    for i in range(3):
        tie.hoop((0,-30.2-i*2.87,.4),X*(16.2-.446*i),Z*16.,2.23,RED if i!=1 else ROSE,34,9)
    tie.ball((8,-32,14),5.,RED)
    tie.ball((8,-32,17.),(3.33,3.4,2.4),HONEY)
    for k in [-1,1]:
        ctr=[(8.+k,-32,15.),(10+11*k,-27.7,20.2),(10+14*k,-31.,21.6),
             (11+12*k,-34.6,20.),(8.+k,-32,16.4)]
        tie.wire(ctr,1.71,RED,n=8,subdiv=4)
        ctr=[(8+.236*k,-32,16.9),(11+7*k,-38,21.7),(15+13*k,-40.9,20.7),
             (14+12*k,-46.4-3*k,20.3)]
        tie.wire(ctr,1.43,RED,7)
        tie.ball(ctr[-1],1.96,EDGE)
    bell=Part("SmallSuzu",.263,.58)
    bell.hoop((.02,-3.65,0),X*2.93,Y*4.3,.974,GOLD,18)
    bell.turning((0,-14.5,0),[(-7.9,1.97,BRASS),(-6.9,4.,GOLD),(-3.88,6.72,HONEY),
        (-1.94,7.63,HONEY),(-1.42,7.4,BRASS),(-1.13,8.,EDGE),(-.21,8.,HONEY),
        (.29,7.43,BRASS),(3.11,6.71,HONEY),(5.88,4.42,EDGE),(7.,2.1,HONEY)],n=24)
    bell.ball((0,-18.72,6.36),(1.46,1.28,.55),PATINA,9,6)

    skirt=Part("RainCape",.805,0.)
    def pleats(u,a,side):
        t=a+.13*u+.033*sin(3.*a+u*4.)
        folds=.152*cos(t*8.)+.054*sin(5*t-.6)+.026*sin(17*t-.4*u)
        r=(13.5+40.4*u**1.156)*(1.+folds)+side*.685
        x=r*sin(a)+u*u*3.5
        z=r*cos(a)+2.93*sin(3*u)-1.2*u
        y=-29.-(85.7+4.3*sin(3*a)+4.11*cos(5.*a)+2.1*sin(a))*u
        y+=u*u*5.*(1.-cos(4.*a))
        light=clamp(.39+.58*smoothstep(0.,.383,u)+folds*.422)
        c=LINEN
        if .916<u<.935:
            c=rgb("7497B9")
        if .953<u<.978:
            c=rgb("305373")
        return V((x,y,z)),c*light*(1 if side==1 else .74)
    us=[0,.046,.092,.151,.206,.275,.357,.441,.524,.63,.721,.81,.89,.915,.918,.931,.934,.95,.955,.976,.98,.993,1.]
    pts=[(u,1) for u in us]+[(u,-1) for u in us[::-1]]
    skirt.rings(84,len(pts),lambda j,k,a:pleats(pts[j][0],a,pts[j][1]),loop=True)
    for k in range(12):
        a=k*TAU/12+.077
        p,_=pleats(.839,a,1)
        skirt.ball(p+radial(a)*.43,1.42,GOLD,8,5)


def smoothstep(a,b,x):
    u=clamp((x-a)/(b-a))
    return u*u*(3.-2.*u)


def furin():
    bell=Part("Aozora",.09,0.)
    # Crown, flared lip, rounded return and a slightly different inner
    # profile, as in a thin glass vessel free-blown on the pipe.
    outside=[(68.,5.),(67.6,11.5),(65.,21.),(58.8,36.),(48.,50.),
             (34.,62.),(17.,69.),(-2.,72.),(-14.,70.4),(-29.,65.6),
             (-41.,58.1),(-46.,54.2),(-51.,52.84),(-52.4,54.2),(-54.1,54.5)]
    contour=[(p.x,p.y) for p in path([(y,r,0.) for y,r in outside[:13]],3)]
    contour+=outside[13:]+[(-55.21,53.1),(-55.61,51.71),(-54.9,50.63)]
    inner=[(y-1.9*smoothstep(-40,60,y),r-1.99+smoothstep(43.,68.,y)) for y,r in contour[:-5][::-1]]
    contour+=inner
    def curve(j,k,a):
        y,r=contour[j]
        s=sin(a*2+.65*y/72.)+.34*sin(a*4.-.061*y)
        q=radial(a)*(r+.239*s*(r/72.))+Y*(y+.26*cos(3.*a)*r/72.)
        return q,SEA
    bell.rings(72,len(contour)-1,curve,caps=[(Y*68.19,SEA),(Y*66.18,SEA)])

    cap=Part("LotusClasp",.3,.46)
    flute=lambda a:1.66*cos(10*a)
    cap.turning((0,0,0),[(64.,13.,BRASS),(64.66,18.5,GOLD,flute),(66.,18.8,HONEY,flute),
        (68.,16.1,BRASS,flute),(70.,12.45,HONEY),(70.4,11.3,GOLD),(71.6,11.3,HONEY),
        (73.,8.8,BRASS),(77.,6.05,GOLD),(78.2,5.5,HONEY)],n=50)
    cap.hoop((0.,82.,.0),X*7.3,Y*8.97,1.55,GOLD,n=22)
    cap.hoop((0,68.9,0),X*14.4,Z*14.4,.67,HONEY,32)
    cap.ball((0,92.4,0.),(3.46,4.65,3.62),RED)
    cap.ball((0,98.5,0.),(2.85,3.71,2.78),EDGE)
    cap.turning((0,-53.97,0),[(-.7,53.9,JADE),(-.14,55.2,INDIGO),(.79,55.3,INDIGO),
        (1.06,54.8,SEA),(1.13,53.74,LINEN),(-.7,53.9,JADE)],n=72)
    for k in range(9):
        a=k*TAU/9+.198
        p=radial(a)*14.1+Y*68.2
        cap.ball(p,1.54,EDGE,9,6)

    clapper=Part("Goldfish",.315,.387)
    clapper.ball((0,0,0),(15.5,10.6,9.8),GOLD,28,16,-.08)
    clapper.hoop((0,12.,0.),X*3.53,Y*4.16,1.42,HONEY,16,7)
    clapper.hoop((0,-11.7,.11),X*3.38,Y*3.91,1.18,BRASS,16,7)
    for j in (-1,1):
        fin=path([(-12,.41*j,0),(-18,6*j,0),(-26,10*j,0),(-23,3*j,0),(-20,.19*j,0)],3,True)
        clapper.plate(fin,[(.91,-2.32,RED),(1.,.26,GOLD),(.84,2.13,HONEY),(.42,2.71,GOLD)])
        clapper.ball((9.1,2.,7.76*j),(2.41,2.49,1.21),EDGE,14)
        clapper.ball((9.71,2.19,8.57*j),(1.42,1.42,.8),INK)
        clapper.ball((-4.,-.16,j*9.09),(6.,2.36,.9),EDGE,15,6,.56)
        clapper.ball((-3.7,-.83,j*9.27),(5.82,1.4,1.),ROSE,13,6,.34)
        clapper.wire([(8.,-7.,4.3*j),(5.,-3.7,8.62*j),(3.7,2.,9.36*j),(6.,7.8,4.*j)],
                     .514,HONEY,6,4)
    clapper.ball((-3.,10.2,0.),(7.2,2.46,1.6),HONEY,16,6,-.144)
    clapper.ball((14.5,-.9,0.),(1.52,1.23,2.86),ROSE)


def beach():
    glass=Part("Ukidama",.184,0.)
    R=91.
    def sphere(j,k,a):
        v=pi*((j+1)/40.-.5)
        d=R+.41*sin(a*4.-v)*cos(v)+1.63*sin(2*v)
        return (radial(a)*cos(v)+Y*sin(v))*d,SEA
    glass.rings(72,38,sphere,caps=[(-Y*R,INDIGO),(Y*R,SEA)])
    glass.turning((0,0,0),[(85.,17.,JADE),(87.,19.38,SEA),(89.,19.61,SEA),
         (92.31,18.9,JADE),(94.49,15.61,JADE),(93.,11.4,SEA),(93.31,7.,JADE)],n=28)
    net=Part("Hemp",.9,.0)
    rope=rgb("BB8154")
    # Diamond mesh, knotted with an alternating over / under pattern. The
    # radius is evaluated on the globe to avoid chords passing through it.
    N=8
    step=TAU/N
    for side in [-1,1]:
        for i in range(N):
            def plait(u):
                a=step*(i+side*(3*u))
                v=1.30-2.6*u
                p=radial(a)*cos(v)+Y*sin(v)
                r=R+4.23+side*(2.45*cos(6*pi*u))+.78*cos(a*4.)
                return p*r
            net.rope([plait(k/60) for k in range(61)],2.56,
                     lambda t:rope*(.73+.34*cos(16.*pi*t)**2+.18*t),7)
            if side<0:continue
            for j in range(1,6):
                u=j/6.
                a=step*(i+3*u)
                v=1.30-2.6*u
                tang=radial(a+pi/2)
                n=radial(a)*cos(v)+Y*sin(v)
                c=n*(R+6.78)
                net.hoop(c,tang*4.92,n*4.42,1.82,rope,10,5)
                net.ball(c-n*1.6,4.52,rope*.64,8,5)
    # Pair of hand-bound eyes at the ends of the net.
    for s in [-1,1]:
        for j in range(3):
            net.hoop((0,s*(91.6+j*3.52),0),X*(26.1-j*.79),Z*(26.1-j*.79),
                     3.2,rope*(.74+j*.136),n=28,m=7)
    net.wire([(-19.4,96.,-.62),(-12.,107.,-.51),(-9.,119.,.19),
              (-4.,129.,.7),(6.51,128.,1.19),(8.3,114.,.23),(17.,97.,-.43)],4.33,rope,8)
    for i in range(4):
        r=11.-.69*i
        net.hoop((0,102.1+i*3.07,0),X*r,Z*7.3,2.47,RED if i<3 else EDGE,20)
    for s in [-1,1]:
        net.wire([(24.*s,-97.,0.),(18.*s,-99.,.65*s),(6.*s,-101.,.31*s),
                  (2.*s,-103.,-.71*s)],3.25,rope,7)
        net.wire([(24.*s,97.,.3),(17.*s,100.,.76*s),(11.1*s,104.,.18*s)],3.48,rope,7)
    net.wire([(-6.,-98.,0.),(-5.,-105.,-.6),(2.,-111.,.33),(7.,-97.,.1)],4.02,rope,8)


if __name__=="__main__":
    begin()
    library()
    ame()
    furin()
    beach()
    # Space out the four complete assemblies only for the .blend study.
    kits={"study-pull.glb":["Scallop","JadePull"],
          "rain-teru.glb":["Teru","Kumihimo","RainCape","SmallSuzu"],
          "morning-furin.glb":["Aozora","LotusClasp","Goldfish"],
          "sunset-float.glb":["Ukidama","Hemp"]}
    placements={
        "Scallop":(-370,0,0),"JadePull":(-427,0,139),
        "Teru":(-58,0,0),"Kumihimo":(-58,0,0),"RainCape":(-58,0,0),
        "SmallSuzu":(-50,-32,20),"Aozora":(116,0,0),"LotusClasp":(116,0,0),
        "Goldfish":(116,-54,0),"Ukidama":(365.,5.,0),"Hemp":(365.,5.,0)}
    export("LivingObjects",kits,placements)

