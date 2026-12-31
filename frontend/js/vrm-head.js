import * as T from "three";
import { fitting as hasFitting, ornament } from "./vrm-fittings.js";
import { coatedGlass, lensSurface } from "./vrm-optics.js";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";

const P=(...args)=>new T.Vector3(...args);
const PI=Math.PI, tau=2*PI;
const palette={
  cheng:[0x642b29,0x8c4937,0x321827],
  nuan:[0x521955,0x782566,0x351434],
  lin:[0x24314b,0x435572,0x13162c],
};

// Accessories use a head-local frame. The coordinates below are millimetres
// from the eye line, +x toward screen right and +z toward the camera.
export function styleHead(d) {
  const anchor=new T.Group();
  anchor.name="Portrait · hair and metalwork";
  anchor.position.y=d.eyeHeight;
  anchor.scale.setScalar(.001);
  anchor.updateMatrixWorld();
  const head=d.vrm.humanoid.getRawBoneNode("head");
  head.attach(anchor);
  const lin=d.persona==="lin", nuan=d.persona==="nuan";
  const brass=new T.MeshStandardMaterial({color:0xf8c074,metalness:.52,roughness:.29,emissive:0x301407});
  const shell=new T.MeshStandardMaterial({color:0xffead3,metalness:.13,roughness:.31,emissive:0x3a2b18});
  const enamel=new T.MeshStandardMaterial({color:nuan?0x9b274d:0x0d564f,roughness:.38,metalness:.14});
  const light={value:P(1,.56,.28)};
  const gunmetal=new T.MeshStandardMaterial({color:0x313345,metalness:.37,roughness:.32});
  const fringe=[];
  const batch=new Map(), pendants=[];
  const tint=palette[d.persona].map(n=>new T.Color(n));
  function put(geo,mat,at,rot) {
    if(!batch.has(mat)) batch.set(mat,[]);
    if(rot) geo.rotateZ(rot);
    if(at)geo.translate(...at);
    batch.get(mat).push(geo);
  }
  const bead=(m,x,y,z,r,h=r,depth=r,rot)=>put(new T.SphereGeometry(1,16,12).scale(r,h,depth),m,[x,y,z],rot);
  function thread(m,pts,width=.65,closed=false) {
    const spline=new T.CatmullRomCurve3(pts.map(a=>P(...a)),closed);
    put(new T.TubeGeometry(spline,Math.max(20,pts.length*(lin?8:3)),width,lin?12:8,closed),m);
  }
  // Elliptical sections with an ink edge and tapered ends. The narrow
  // glints rotate with each turn of the lock, including around the temples.
  function lock(pts,width,brightness=1,sway=.05,twist=0,braid=false){
    const path=new T.CatmullRomCurve3(pts.map(p=>P(...p)));
    const sides=12,count=braid?112:42, pos=[],uv=[],col=[],tri=[],join=[];
    const tangent=P(),axis=P(),depth=P(),point=P();
    for(let j=0;j<=count;j++){
      const t=j/count;
      const center=path.getPoint(t);
      path.getTangent(t,tangent);
      axis.crossVectors(tangent,P(0,.03,1)).normalize().applyAxisAngle(tangent,twist*(t-.35));
      depth.crossVectors(axis,tangent);
      const arc=Math.sin(t*PI), r=width*Math.pow(Math.max(arc,.001),braid?.4:.77)*(1.26-.55*t);
      for(let k=0;k<sides;k++){
        const theta=2*PI*k/sides;
        const side=Math.sin(theta);
        point.copy(center).addScaledVector(axis,r*side).addScaledVector(depth,r*(braid?.87:.44)*Math.cos(theta));
        // Sink the root below the base hair so its visible end grows
        // continuously out of the crown in profile.
        if(!braid) {
          const root=1.-T.MathUtils.smoothstep(t,.0,.31);
          point.z-=root*25; point.y-=root*7;
        }
        pos.push(...point.toArray());
        uv.push(side,t*t*sway);
        const pickup=braid ? T.MathUtils.smoothstep(t,.009,.182) : T.MathUtils.smoothstep(t,.31,.713);
        const bang=nuan && Math.abs(point.x)<56 && point.z>77;
        const pins=bang ? 1-T.MathUtils.smoothstep(point.y,28,45) : 1;
        join.push(pickup*pins);
        const c=tint[0].clone().lerp(tint[1],(lin?.13:.22)+.16*side+.26*t*t)
          .lerp(tint[2],Math.abs(side)>.9?.41:0).multiplyScalar(brightness);
        col.push(c.r,c.g,c.b);
        if(j){
          const a=(j-1)*sides+k,b=(j-1)*sides+(k+1)%sides;
          tri.push(a,b,a+sides,b,b+sides,a+sides);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setIndex(tri);
    g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
    g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    g.setAttribute("color",new T.Float32BufferAttribute(col,3));
    g.setAttribute("joined",new T.Float32BufferAttribute(join,1));
    g.computeVertexNormals();fringe.push(g);
  }
  function charm(m,x,y,z,len,star){
    const pivot=new T.Group();
    pivot.position.set(x,y,z);
    const thread=new T.Mesh(new T.CylinderGeometry(.29,.29,len,6).translate(0,-len/2,0),brass);
    pivot.add(thread);
    const drop=new T.Mesh(new T.SphereGeometry(1,16,16).scale(2.1,3.1,2.1),m);
    drop.position.y=-len; pivot.add(drop);
    if(star && hasFitting("EveningStar")){
      drop.position.y=-len+1.4;
      ornament(pivot,"EveningStar",[0,-len-10,1.3],.90,0,0,.059*Math.sign(x));
    }else if(star){
      const path=Array.from({length:10},(_,i)=>{
        const angle=i*PI/5,r=i%2?4:8;
        return P(Math.sin(angle)*r,Math.cos(angle)*r-len-10,0);
      });
      const shape=new T.CatmullRomCurve3(path,true,"catmullrom",.28);
      pivot.add(new T.Mesh(new T.TubeGeometry(shape,60,.67,8,true),brass));
    }
    anchor.add(pivot);
    pendants.push({pivot,v:0,angle:0});
  }
  if(!lin && !nuan) {
    // A partial plait pinned above one ear with a jasmine spray.
    const guide=new T.CatmullRomCurve3([[14,133,39],[44,114,79],[66,94,85],[78,69,87],[84,43,81],[89,25,72]].map(a=>P(...a)));
    for(let j=0;j<3;j++) {
      const braid=[];
      for(let i=0;i<=50;i++){
        const t=i/50,q=guide.getPoint(t),v=t*31+j*2*PI/3;
        braid.push([q.x+4*Math.cos(v),q.y+2*Math.cos(v),q.z+3.3*Math.sin(v)]);
      }
      lock(braid,4.29,.91+.2*j,0,.51,true);
    }
    // Loose scallops above the plait. Fine guard hairs break the contour.
    for(let k=0;k<8;k++){
      const thread=[];
      for(let i=0;i<=22;i++){
        const t=.064+i/26.4, q=guide.getPoint(t),v=t*31+k*PI*.4;
        thread.push([q.x+5.36*Math.cos(v),q.y+2.88*Math.cos(v),q.z+5.177*Math.sin(v)+1.62]);
      }
      lock(thread,.332,.86+.224*(k%4),.183,.56,true);
    }
    function flower(x,y,z,r,tilt) {
      if(hasFitting("Jasmine")){
        // The bloom in front faces out from the curve of the temple.
        ornament(anchor,"Jasmine",[x,y,z],r*.109,tilt,.084,x>85?.391:.193);
        return;
      }
      for(let i=0;i<5;i++){
        const a=i*PI*.4+tilt;
        bead(shell,x+Math.sin(a)*r*.54,y+Math.cos(a)*r*.54,z+.63*Math.sin(a),r*.32,r*.53,1.8,-a);
      }
      bead(brass,x,y,z+2.4,r*.31);
      bead(shell,x-.5,y+.4,z+4.2,.96);
    }
    if(hasFitting("JadeLeaf")){
      for(const [x,y,z,a,scale] of [[81,38,91,.47,1.073],[87,34,86,-.49,1.078],
        [90,30,85,-1.9,.968],[82,33,89,2.79,1.11],[83,38,86,-.051,1.19]]){
        ornament(anchor,"JadeLeaf",[x,y,z],scale,a,-.158,.061);
      }
    } else {
      for(const [x,y,rot] of [[77,49,.55],[92,42,-.51],[99,23,-1.17],[80,19,.33]])
        bead(enamel,x,y,84,4.5,11,2.1,rot);
    }
    flower(81,38,92.3,10.8,.14);
    flower(93,28.4,86.8,7.8,.83);
    thread(brass,[[68,47,99],[80,37,94],[91,26,88]],.95);
    charm(shell,89,26,85,31,false);
    charm(enamel,92,29,82,22,false);
    lock([[-11,117,57],[-36,87,91],[-54,57,105],[-49,34,109],[-33,18,113]],6.08,.94,.28,-.36);
    lock([[-10,112,41],[-18,92,85],[-37,52,115],[-32,27,112],[-18,13,115]],3.07,1.076,.29,-.34);
    lock([[2,127,64],[-18,97,92],[-16,62,119],[-6,28,124],[11,13,117]],7.4,1.19,.22,-.61);
    lock([[-16,116,54],[-36,88,91],[-46,51,113],[-44,32,109],[-28,21,112]],.91,1.41,.34,-.23);
    lock([[-27,123,56],[-56,91,96],[-69,45,97],[-60,21,101],[-45,18,102]],.79,1.33,.41,-.71);
    lock([[-24,122,41],[-14,98,94],[-18,56,116],[-13,19,122],[2,2,118]],1.46,.9,.35,-.61);
    lock([[12,122,49],[-1,102,101],[7,55,118],[31,22,110],[46,6,99]],4.6,.91,.31,-1);
    lock([[16,138,50],[36,97,106],[53,63,106],[49,25,103]],3.6,1.1,.16);
    lock([[-46,111,87],[-70,65,100],[-79,16,91],[-75,-27,93],[-86,-66,77]],4.1,1.19,.5);
    for(const s of [-1,1]){
      const flip=(pts)=>pts.map(([x,y,z])=>[s*x,y,z]);
      lock(flip([[69,75,70],[100,25,48],[103,-48,49],[91,-91,58],[62,-112,64]]),5.5,.92,.61,.78*s);
      lock(flip([[78,63,70],[88,12,74],[85,-41,79],[94,-81,66],[120,-88,58]]),4.4,1.12,.85,.67*s);
      lock(flip([[85,40,59],[106,-9,39],[111,-64,33],[97,-95,16]]),2.2,1.21,.9);
      lock(flip([[54,105,59],[83,81,91],[87,4,83],[77,-54,91],[57,-86,89]]),5.22,.94,.63,.92*s);
      for(let j=0;j<4;j++){
        lock(flip([[88,84,46],[99+j*1.96,13,62-j*4],[91+j*5.4,-43,71],[103+j*4.91,-81-j,58],[129-j*9,-73-5*j,42]]),
          .463+.284*j,.88+.213*j,.614+j*.044,.92*s);
      }
    }
    lock([[-12,131,20],[-41,143,32],[-63,133,53],[-85,97,52]],1.08,1.3,.24);
  } else if(lin) {
    const glaze=coatedGlass(light);
    // Lightweight browline frame, ending behind the sideburns. The optical
    // centre is slightly below the iris so the upper edge clears the lashes.
    for(const s of [-1,1]) {
      const flip=(list)=>list.map(([x,y,z])=>[s*x,y,z]);
      const upper=flip([[8,0,124],[11,12,123],[29,16.2,120],[58,16,114],[75,10,104],[75,-2,105]]);
      const lower=flip([[75,-2,105],[69,-17,111],[56,-24,116],[32,-25,121],[14,-19,124],[8,0,124]]);
      put(lensSurface(s,upper,lower),glaze);
      thread(gunmetal,upper,1.13);
      thread(brass,lower,.54);
      thread(gunmetal,flip([[74,5,106],[85,5,90],[91,4,41],[89,4,-9]]),1.15);
      bead(brass,76*s,5,105,2.21,1.48,1.37);
      bead(gunmetal,76*s,5,106.16,.76,.76,.36);
      bead(brass,76*s,5,106.49,.49,.49,.13);
      thread(brass,flip([[74,6,106.1],[73.9,8.45,105.4],[72.6,10.73,105.62]]),.359);
      thread(brass,flip([[9,-6,124],[10,-6,118],[12,-7,115]]),.64);
      bead(shell,12*s,-7,114.5,1.16,3.01,1.34);
      lock(flip([[55,110,62],[81,82,76],[99,33,53],[117,12,30]]),6,.88,.36,1.3);
      lock(flip([[69,96,45],[94,57,56],[99,1,49],[109,-22,34]]),5.7,1.13,.33,-1.26);
      lock(flip([[47,103,82],[65,71,98],[76,23,93],[67,-6,94]]),5.5,1,.29,-.53);
    }
    thread(gunmetal,[[-9,1,124],[0,5,126],[9,1,124]],1.02);
    thread(brass,[[-7,2,124],[0,5,126],[7,2,124]],.54);
    // The glasses keep their own profile below the side part.
    lock([[-22,97,62],[-19,132,23],[5,145,17],[33,129,47]],2.84,.91,.43,.74);
    lock([[-16,113,64],[1,84,108],[19,55,124],[38,41,113],[65,37,103]],8.71,.961,.35,-.71);
    lock([[-28,113,69],[-46,79,112],[-57,48,114],[-69,21,97],[-82,6,91]],8.6,1.09,.34,.71);
    lock([[-39,104,76],[-48,73,106],[-45,41,118],[-26,22,120],[-15,9,117]],3.28,1.31,.34,.86);
    lock([[14,121,67],[29,97,98],[25,56,124],[37,29,112],[56,24,109]],3.55,1.16,.42,-.16);
    for(let i=0;i<5;i++) {
      lock([[-34+i*5,116,59],[-9+i*3,83,113],[10+i*2,42,123],[33+i,23+i*3,121],[49+i*2,4+i*6,119]],
        .478+i*.111,.94+i*.092,.298,-1.06);
    }
    lock([[25,111,69],[7,146,33],[-24,151,0],[-56,135,5]],2.4,1.2,.21);
    lock([[-44,106,76],[-33,64,118],[-8,29,122],[15,7,108]],8,.93,.27,.65);
    lock([[7,126,62],[36,90,108],[47,47,114],[44,23,117]],5,1.27,.28);
    lock([[31,113,71],[49,79,99],[53,42,110],[68,22,101]],4.2,1,.39);
  } else {
    for(const s of [-1,1]){
      const flip=(list)=>list.map(([x,y,z])=>[s*x,y,z]);
      // The ties wrap the existing ponytail roots. Their ribbon loops
      // retain a hollow centre even when viewed side-on.
      bead(enamel,92*s,84,6,16,15,17);
      for(const n of [-1,1]){
        const tail=new T.PlaneGeometry(1,1,7,12);
        const p=tail.attributes.position;
        for(let i=0;i<p.count;i++){
          const a=tail.attributes.uv.getX(i)*2-1,v=tail.attributes.uv.getY(i);
          const fan=4+6*v, fold=.82*Math.sin(tau*a)+2.7*a*a;
          p.setXYZ(i,s*(99+31*v-1.9*a*a+3.8*Math.sin(v*3.14)),
            88+n*(3+13*v+a*fan),22+fold+5*Math.sin(v*4.1));
        }
        tail.computeVertexNormals();
        enamel.side=T.DoubleSide;
        put(tail,enamel);
        for(const side of [0,7]){
          const edge=[];
          for(let j=0;j<=12;j++) edge.push(P().fromBufferAttribute(p,8*j+side).toArray());
          thread(brass,edge,.54);
        }
      }
      bead(brass,s*101,88,29,8,8,5);
      bead(shell,s*101,89,33,4.9,4.9,3);
      charm(brass,s*116,91,31,26,true);
      lock(flip([[65,69,6],[110,71,-4],[138,4,21],[162,-36,24],[176,-33,29]]),6,1.03,.96,.74*s);
      lock(flip([[82,53,67],[89,23,80],[95,-20,79],[88,-52,80],[73,-65,90]]),3.2,1.17,.91,.66*s);
    }
    // A double-cut fringe, with short off-centre locks overlapping
    // the much straighter guide hairs of the original ponytail base.
    for(let i=0;i<=9;i++){
      const x=-46+10*i,depth=117-x*x*.0033;
      const edge=15.14+.0031*x*x+3.11*Math.cos(i*2.18);
      lock([[x*.371,117,41],[x*.635,84,82],[x,56,depth-9.3],[x+2,36,depth-2.8],[x+5,edge-1.8,depth]],
        4.2+2.18*Math.sin(i*31.91+2.),.95+.124*Math.cos(i*6.78),.22,.39*Math.sin(i*4.2));
      lock([[x*.421,119,48],[x*.71,81,94],[x+1.64,56,depth+1.92],[x+4.31,32,depth+3.74],[x+8.47,edge+1.1,depth]],
        .77,1.35,.28,.25);
    }
    for(const s of [-1,1]){
      const flip=(list)=>list.map(([x,y,z])=>[s*x,y,z]);
      lock(flip([[58,93,66],[78,45,61],[86,1,77],[88,-42,73],[99,-67,63]]),3.13,.92,.87,.6*s);
      lock(flip([[54,117,31],[78,66,71],[82,9,72],[77,-43,77],[63,-84,80]]),2.13,1.33,.71,-.44*s);
      lock(flip([[79,89,23],[112,96,23],[155,44,12],[158,-6,25],[192,-48,16],[205,-34,19]]),2.11,1.38,.95,-.39*s);
    }
    lock([[-10,132,36],[6,151,15],[31,148,14],[51,133,28]],1.8,.98,.34);
    lock([[-5,134,47],[-29,144,29],[-58,127,36]],1.1,1.03,.38);
  }
  const fittings=new T.Group();
  anchor.add(fittings);
  for(const [mat,parts] of batch){
    const obj=new T.Mesh(mergeGeometries(parts),mat);
    if (mat.transparent && !mat.depthWrite) obj.renderOrder=8;
    fittings.add(obj);
    parts.forEach(g=>g.dispose());
  }
  const breeze={value:P()}, lag={value:P()};
  const pigment=new T.ShaderMaterial({
    side:T.FrontSide,vertexColors:true,uniforms:{breeze,light,lag},
    transparent:true,depthWrite:true,
    vertexShader:`attribute float joined; varying float opacity;
      varying vec3 pigment,n;varying vec2 st;varying vec3 atHair;uniform vec3 breeze,lag;
      void main(){n=normalMatrix*normal;st=uv; pigment=color; opacity=joined;
      vec3 p=position;atHair=position;
      p.x+=uv.y*(breeze.x*12.+breeze.y*3.*sin(breeze.z*4.+position.y*.026));
      p.z+=uv.y*breeze.y*2.3*sin(breeze.z*4.7+position.x*.05);
      p+=uv.y*lag;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying float opacity; varying vec3 pigment,n;varying vec2 st;varying vec3 atHair;uniform vec3 light;
      void main(){if(opacity<.017)discard; vec3 N=normalize(n);float ink=smoothstep(.77,.96,abs(st.x));
        float key=dot(N,normalize(vec3(-.58,.62,.43)));
        vec3 c=pigment*(.53+.463*smoothstep(.041,.29,key)+.059*sin(st.x*35.));
        float gloss=atHair.y-71.+.00139*atHair.x*atHair.x+20.*N.y+2.*sin(atHair.x*.1);
        float tress=smoothstep(-1.,.8,sin(st.x*18.+atHair.x*.3));
        c+=pigment*(.089*sin(st.x*53.)+.39*(1.-smoothstep(1.3,6.,abs(gloss)))*(.5+tress));
        float fine=sin(st.x*73.+.46*sin(3.11*st.y));
        float tint=sin(st.x*17.311+st.y*4.222);
        c*=.912+.094*fine+.069*tint;
        c+=light*(pow(abs(N.x),5.)*.053+.091*exp(-.0091*gloss*gloss)*tress);
        c+=.051*vec3(.52,.287,.285)*smoothstep(.081,.314,st.y)*(1.+.29*fine);
        gl_FragColor=vec4(c*(1.-ink*.229),opacity*.973);}`
  });
  const veil=new T.Mesh(mergeGeometries(fringe),pigment);
  veil.renderOrder=2;
  anchor.add(veil);
  fringe.forEach(g=>g.dispose());
  // The hair pin, glasses and star are physical contact points in head
  // space. Capture the actual articulated index pad after skinning and feed
  // the residual to the shoulder-space wrist solver on the following frame.
  const at=P(),tip=P(),wrist=P(),joint=P(),goal=P();
  const detail=lin?{key:"rim",label:"推推眼镜",radius:12}
    :nuan?{key:"charm",label:"拨一拨星星坠子",radius:17}
    :{key:"jasmine",label:"扶一扶茉莉花簪",radius:19};
  // The screen-space hit follows the actual moving fixture through camera
  // changes, head turns and the pendulum, independent of model skin weights.
  const fitting=nuan?pendants[1].pivot:fittings;
  function target(stroke) {
    if(lin)at.set(-78,1.7,110.5);
    else if(nuan)at.set(2+4*stroke,-34,10);
    else at.set(83-3*stroke,33+6*stroke,101.2);
    return fitting.localToWorld(at);
  }
  function project(camera) {
    const center=target(0);
    const distance=-joint.copy(center).applyMatrix4(camera.matrixWorldInverse).z;
    center.project(camera);
    return {...detail, x:center.x, y:center.y, z:center.z,
      dy:detail.radius*.001*camera.projectionMatrix.elements[5]/Math.max(.01,distance)};
  }
  // Bring the curled index to the rim of the jaw. The head can nod
  // or speak while the elbow is planted, so track it in head space.
  function supportJaw(side,sign,dt) {
    const hand=d.life[side];
    if(hand.pose!=="jaw" || hand.amount<.86 || d.touch || d.breathSync){
      hand.jawGuide=null;
      return;
    }
    d.bones.get(side+"IndexDistal").node.getWorldPosition(tip);
    d.bones.get(side+"Hand").node.getWorldPosition(wrist);
    at.set(sign*(lin?28:25),lin?-90:nuan?-81:-85,lin?100:nuan?89:92);
    anchor.localToWorld(at);
    goal.copy(at).add(wrist).sub(tip);
    const arm=d.bones.get(side+"UpperArm").node;
    arm.parent.worldToLocal(goal);
    goal.sub(arm.position);
    goal.x*=sign*d.facing;
    goal.z=T.MathUtils.clamp(goal.z*d.facing,.1,.179);
    goal.y=T.MathUtils.clamp(goal.y,-.021,.043);
    const guide=hand.jawGuide??=d.arms[side].wrist.clone();
    guide.lerp(goal,1-Math.exp(-dt*17));
  }
  let lift=0;
  function interact(dt){
    if(d.life){
      supportJaw("left",1,dt);
      supportJaw("right",-1,dt);
    }
    const side=lin?"right":"left",h=d.life?.[side];
    const wanted=detail.key;
    let push=0;
    if(h?.pose===wanted && h.amount>.77 && !d.touch && (!d.motion || d.motion.gesture==="still") && !d.breathSync){
      const pad=d.bones.get(side+"IndexDistal").node;
      pad.getWorldPosition(tip);
      pad.parent.getWorldPosition(joint);
      tip.addScaledVector(joint.sub(tip),lin?-.648:-.573);
      d.bones.get(side+"Hand").node.getWorldPosition(wrist);
      target(h.stroke);
      const gap=at.distanceTo(tip);
      const arm=d.bones.get(side+"UpperArm").node;
      const guide=h.guide??={value:P()};
      if(guide.pose!==wanted){
        guide.pose=wanted;guide.value.copy(d.arms[side].wrist);
      }
      goal.copy(at).add(wrist).sub(tip);
      arm.parent.worldToLocal(goal);
      goal.sub(arm.position);
      goal.x*=(lin?-1:1)*d.facing;
      // The tip can still be turning up on the way in. Do not compensate
      // for that rotation by lifting the whole wrist above the fixture.
      goal.z=Math.max(nuan?.085:.118,goal.z*d.facing);
      goal.y=Math.min(lin?.134:nuan?.202:.18,goal.y);
      guide.value.lerp(goal,1-Math.exp(-dt*22));
      guide.error=gap;
      push=(1-T.MathUtils.smoothstep(gap,.009,.043))*h.stroke*h.amount;
    } else if(h?.guide)h.guide=null;
    lift+=(push-lift)*(1-Math.exp(-dt*24));
    if(lin){fittings.position.y=lift*4.85;fittings.rotation.x=.018*lift;}
    for(const p of pendants)if(p.pivot.position.x>0){
      p.v+=(nuan?46:34)*push*dt;
    }
  }
  let old=0, oldYaw=0, oldTilt=0, lagX=0, lagY=0;
  const hue={lamp:[1,.551,.264],rain:[.271,.547,.95],morning:[.981,.871,.492],sunset:[1.38,.521,.291]};
  function animate(dt){
    interact(dt);
    const a=d.air,force=(a?.draft||0)*(a?.direction||0);
    breeze.value.set(force,a?.draft||0,a?.phase||0);
    light.value.fromArray(hue[d.atmosphere]||hue.lamp);
    const {x:tilt,y:yaw,z:angle}=d.bones.get("head").node.rotation;
    if(dt>0) {
      const aimX=-(yaw-oldYaw)*.86-(angle-old)*.69;
      lagX+=(aimX*3.9-71.*lag.value.x*.01*dt-8.61*lagX*dt);
      lagY+=((tilt-oldTilt)*2.9-58.*lag.value.y*.01*dt-8.92*lagY*dt);
      lag.value.x=T.MathUtils.clamp(lag.value.x+lagX*dt*100,-6.7,6.7);
      lag.value.y=T.MathUtils.clamp(lag.value.y+lagY*dt*100,-4.2,4.2);
      lag.value.z=-lag.value.y*.68;
    }
    oldYaw=yaw;oldTilt=tilt;
    const accel=dt>0 ? T.MathUtils.clamp((angle-old)/dt,-3,3):0;
    old=angle;
    for(const p of pendants){
      const target=angle*.69+force*.19;
      p.v+=(92*(target-p.angle)-6.8*p.v+4.9*accel)*dt;
      p.angle=T.MathUtils.clamp(p.angle+p.v*dt,-.75,.75);
      p.pivot.rotation.z=p.angle;
    }
  }
  animate.project=project;
  return animate;
}
