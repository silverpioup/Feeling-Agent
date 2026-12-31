import * as T from "three";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";

// A small AM set from the counter of the night ferry. The dial lamp and the
// physical pointer work even when the listener has chosen silent ambience.
export function receiver(scene,wood) {
  const box=new T.Group();
  box.position.set(.499,.758,-1.159);
  box.rotation.y=-.174;
  scene.add(box);
  const at=new Map();
  const gloss=(color,specular=0x6d564b,shininess=38,extra={})=>
    new T.MeshPhongMaterial({color,specular,shininess,...extra});
  const oak=gloss(0x9a4e32,0x76401f,14,{map:wood,emissive:0x1b0b05});
  const rim=gloss(0xc5884a,0xffe2a4,45,{emissive:0x271305});
  const face=gloss(0xf4ddae,0xc2aa76,23,{emissive:0x251806});
  const cloth=gloss(0x593226,0x604839,5,{emissive:0x170b04});
  const bakelite=gloss(0x221519,0xe7cd9c,79);
  const red=new T.MeshBasicMaterial({color:0xff6627});
  const dial=new T.MeshBasicMaterial({color:new T.Color(.64,.219,.041)});
  const bulb=new T.MeshBasicMaterial({color:new T.Color(1.4,.471,.092)});
  function add(g,m,x,y,z,ax=0,ay=0,az=0) {
    g.rotateX(ax);g.rotateY(ay);g.rotateZ(az);g.translate(x,y,z);
    if(!at.has(m))at.set(m,[]);
    at.get(m).push(g.index?g.toNonIndexed():g);
  }
  function strip(m,x,y,z,w,h,d,ang=0){
    add(new T.BoxGeometry(w,h,d),m,x,y,z,0,0,ang);
  }
  function rounded(m,x,y,z,w,h,d,r,edge) {
    const p=new T.Shape(),a=.5*w-r,b=.5*h-r;
    p.moveTo(-a,-b-r);p.lineTo(a,-b-r);
    p.quadraticCurveTo(a+r,-b-r,a+r,-b);p.lineTo(a+r,b);
    p.quadraticCurveTo(a+r,b+r,a,b+r);p.lineTo(-a,b+r);
    p.quadraticCurveTo(-a-r,b+r,-a-r,b);p.lineTo(-a-r,-b);
    p.quadraticCurveTo(-a-r,-b-r,-a,-b-r);
    const g=new T.ExtrudeGeometry(p,{depth:d,bevelThickness:edge,bevelSize:edge,bevelSegments:3,curveSegments:6});
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*6,uv.getY(i)*6);
    add(g,m,x,y,z);
  }
  function coin(m,x,y,z,r,d) {
    add(new T.CylinderGeometry(r,r,d,48),m,x,y,z,Math.PI*.5);
  }
  function ring(m,x,y,z,r,d) {
    add(new T.TorusGeometry(r,d,6,48),m,x,y,z);
  }
  for(const k of [-1,1])strip(bakelite,k*.088,0,0,.024,.011,.075);
  rounded(oak,0,.081,-.042,.229,.134,.084,.014,.0081);
  rounded(rim,0,.081,.048,.215,.122,.004,.012,.0036);
  rounded(face,0,.081,.054,.205,.112,.002,.009,.003);
  // Fabric grille behind the brass guard, moulded band selector and handle.
  rounded(bakelite,-.042,.08,.058,.103,.093,.002,.012,.0014);
  rounded(cloth,-.042,.08,.061,.097,.088,.0005,.012,.001);
  for(let i=-19;i<=19;i++) {
    const x=i*.00245;
    strip(rim,x-.042,.08,.062,.00038,.088-.012*Math.pow(x/.047,8),.00046);
  }
  for(let i=-4;i<=4;i++)strip(face,-.042,.08+i*.00885,.0627,.099,.0031,.0031);
  coin(rim,-.042,.08,.066,.012,.004);
  coin(bakelite,-.042,.08,.068,.0102,.002);
  for(let i=-2;i<=2;i++)strip(face,-.042+i*.0026,.08,.0693,.00145,.012-Math.abs(i)*.0037,.00113);
  rounded(bakelite,.055,.106,.059,.076,.033,.002,.005,.002);
  rounded(dial,.055,.106,.062,.07,.027,.001,.0024,.001);
  for(let i=0;i<31;i++){
    const h=i%5?.0053:.0082;
    strip(cloth,.023+i*.002135,.115-h*.5,.0646,.00045,h,.00034);
    if(i%5===0)strip(bakelite,.023+i*.002135,.099,.0644,.002,.002,.0007);
  }
  strip(face,.055,.103,.064,.067,.00075,.00041);
  for(let i=0;i<2;i++) {
    const x=.035+i*.041;
    coin(bakelite,x,.056,.061,.017,.009);
    ring(rim,x,.056,.066,.015,.0015);
    coin(rim,x,.056,.072,.012,.015);
    ring(face,x,.056,.077,.011,.0015);
    coin(bakelite,x,.056,.081,.009,.002);
    strip(face,x+.002,.062,.082,.0013,.006,.001,-.25);
  }
  coin(bulb,.091,.079,.062,.003,.003);
  for(const k of [-1,1]){
    strip(rim,.064*k,.159,.001,.019,.008,.019);
    strip(bakelite,.064*k,.171,.001,.006,.024,.014);
    coin(rim,.064*k,.168,.01,.004,.003);
  }
  strip(cloth,0,.183,.001,.136,.009,.017);
  strip(rim,0,.184,.011,.134,.002,.001);
  for(const [m,gs] of at){
    const g=mergeGeometries(gs);
    gs.forEach(v=>v.dispose());
    box.add(new T.Mesh(g,m));
  }
  const needle=new T.Mesh(new T.BoxGeometry(.00155,.026,.0012),red);
  needle.position.set(.034,.106,.066);
  box.add(needle);
  const hit=new T.Raycaster();
  const stations=[.034,.062,.082,.042];
  let station=0, then=-12;
  return {
    locate(camera,ndc,t,tap) {
      hit.setFromCamera(ndc,camera);
      if(!hit.intersectObject(box,true).length)return;
      if(tap&&t-then>.72){then=t;station=(station+1)%stations.length;}
      return {key:"radio",label:"给窗台上的收音机调个台",station};
    },
    update(t) {
      const u=Math.max(0,t-then), v=1-Math.pow(1-Math.min(u/.65,1),3);
      needle.position.x=T.MathUtils.lerp(stations[(station+3)%4],stations[station],v);
      const pulse=Math.exp(-.83*u)*(.53+.47*Math.cos(18.*u));
      dial.color.setRGB(.54+pulse*1.06,.203+pulse*.43,.044+pulse*.062);
      bulb.color.setRGB(.754+2.45*pulse,.147+1.44*pulse,.026+.642*pulse);
    }
  };
}
