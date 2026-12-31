import * as T from "three";
import {mergeGeometries} from "/vendor/BufferGeometryUtils.js";
import {brushSeed} from "./world-atelier.js";

const vec=(x,y,z)=>new T.Vector3(x,y,z);
const material=(color,options)=>new T.MeshStandardMaterial({color,...options});

// The study belongs to a field naturalist. The printed camellia, coast
// negatives, paper crane and the old twin lens reflex reappear on the desk.
export function ephemera({mesh,board,surface,wood,trim,brass,linen,weave,print,photo,pileY}) {
  const random=brushSeed(419);
  const tea=material(0xf3d4ac,{roughness:.61});
  const ink=material(0x171418,{roughness:.51});
  const hide=material(0x42271f,{roughness:.68,map:linen});
  const alloy=material(0xd9c4a5,{roughness:.23,metalness:.85});
  const glass=material(0x102534,{roughness:.068,metalness:.36,envMapIntensity:2.12});
  const aqua=material(0x235961,{roughness:.21});
  const printMat=material(0xfffadb,{map:print,roughness:.84});
  const silver=material(0xfffdf1,{map:photo,roughness:.26,emissive:0x7e654e,emissiveMap:photo});
  const rust=material(0xc45124,{roughness:.57,side:T.DoubleSide});
  const batches=new Map();
  function put(g,m,x,y,z,rx=0,ry=0,rz=0){
    g.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x,y,z);
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(g);
  }
  function tube(points,rad,m) {
    const way=new T.CatmullRomCurve3(points.map(a=>vec(...a)));
    put(new T.TubeGeometry(way,26,rad,6),m,0,0,0);
  }
  function printFace(x,y,z,w,h,mat,start,width,rx=0,ry=0) {
    const g=new T.PlaneGeometry(w,h),uv=g.attributes.uv;
    for(let k=0;k<uv.count;k++)uv.setX(k,start+uv.getX(k)*width);
    put(g,mat,x,y,z,rx,ry);
  }
  function frame(x,y,z,w,h,m,u,l,side) {
    const a=side?.162:-.09;
    const lay=(mat,y0,w0,h0,d,t)=>board(mat,x+t*Math.sin(a),y+y0,z+t*Math.cos(a),w0,h0,d,a);
    lay(wood,h*.5,w,h,.025,0);
    lay(brass,h*.5,w-.012,h-.012,.006,.013);
    lay(trim,h*.5,w-.017,h-.017,.005,.016);
    lay(tea,h*.5,w-.028,h-.028,.003,.018);
    printFace(x+.021*Math.sin(a),y+h*.525,z+.021*Math.cos(a),w-.041,h-.049,m,u,l,0,a);
  }
  frame(-1.209,1.131,-2.018,.218,.172,silver,.139,.52,true);
  frame(-1.109,1.494,-2.031,.183,.256,printMat,.009,.475,false);
  frame(-1.137,surface,-1.232,.257,.193,silver,.419,.477,true);

  function camera(x,y,z) {
    const ring=(Y,R,W,D,M)=>put(new T.CylinderGeometry(R,R,W,32),M,x,y+Y,z+D,Math.PI*.5);
    const box=(W,H,D,Y,Z,M)=>board(M,x,y+Y,z+Z,W,H,D);
    box(.111,.177,.096,.091,0,hide);
    box(.116,.006,.107,.004,0,alloy);
    box(.114,.009,.112,.182,0,ink);
    box(.083,.038,.077,.203,-.003,ink);
    box(.09,.006,.08,.224,-.003,alloy);
    box(.093,.139,.025,.089,.048,alloy);
    box(.089,.132,.014,.089,.058,ink);
    box(.066,.014,.013,.17,.056,alloy);
    box(.062,.009,.004,.17,.063,ink);
    for(let j=-3;j<=3;j++) board(alloy,x+j*.005,y+.17,z+.066,.002,.004,.002);
    for(const Y of [.056,.122]){
      ring(Y,.033,.013,.069,alloy);ring(Y,.031,.017,.076,ink);
      ring(Y,.028,.009,.087,alloy);ring(Y,.026,.01,.091,ink);
      ring(Y,.022,.006,.094,glass);
      const g=new T.SphereGeometry(.022,24,18);
      put(g.scale(1,1,.24),glass,x,y+Y,z+.096);
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8;
        put(new T.BoxGeometry(.0016,j%4?.002:.004,.001),j%4?alloy:brass,x+.024*Math.cos(a),y+Y+.024*Math.sin(a),z+.096,0,0,a-Math.PI*.5);
      }
    }
    for(const s of [-1,1]){
      put(new T.CylinderGeometry(.016,.016,.021,24),alloy,x+.063*s,y+.138,z,0,0,Math.PI*.5);
      put(new T.CylinderGeometry(.013,.013,.006,24),ink,x+.074*s,y+.138,z,0,0,Math.PI*.5);
      put(new T.CylinderGeometry(.006,.006,.014,24),brass,x+.042*s,y+.029,z+.071,Math.PI*.5);
      tube([[x+.061*s,y+.115,z],[x+.085*s,y+.05,z+.036],[x+.09*s,y+.006,z+.064],[x+.035*s,y+.004,z+.082]],.004,hide);
    }
  }
  camera(-.55,1.892,-2.017);
  // Hand-folded crane with a broad valley crease on each wing.
  function crane(x,y,z,s) {
    const pos=[],uv=[];
    function triangle(...pts){
      for(const p of pts){pos.push(x+p[0]*s,y+p[1]*s,z+p[2]*s);uv.push(p[0],p[1]);}
    }
    const a=[-.43,0,0],b=[.49,0,0],j=[0,.64,0];
    for(const sign of [-1,1]){
      const l=[-.34,.28,.273*sign],r=[.28,.28,.273*sign],m=[-.02,.27,.62*sign],e=[-.063,.79,1.21*sign];
      triangle(a,b,r);triangle(a,r,l);triangle(a,l,j);triangle(j,l,r);triangle(r,b,j);
      triangle(l,m,r);triangle(l,m,e);triangle(m,r,e);
    }
    triangle(a,[-.13,.23,0],[-.688,.926,-.028]);
    triangle([-.688,.926,-.028],[-.92,.806,0],[-.48,.76,0]);
    triangle(b,[.18,.31,0],[.976,.886,0]);
    const g=new T.BufferGeometry();
    g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();
    mesh(g,rust);
  }
  crane(-.46,pileY,-1.976,.105);
  // Small, overlapping photographic prints. Leave space for the hand
  // between the pen pot and the lamp itself.
  for(const [i,x,z,w,a] of [[0,-.687,-.731,.168,.24],[1,-.642,-.71,.127,-.173]]){
    const y=surface+.0014+i*.0013;
    board(tea,x,y,z,w,.00095,w*.75,a);
    printFace(x,y+.00067,z,w-.017,w*.75-.017,i?silver:printMat,i?.2:.07,i?.46:.84,-Math.PI*.5,a);
  }
  // A fluted dish, a pair of mandarins and a glossy green leaf.
  const X=-.884,Z=-.664;
  const lathe=(profile,m,x=X,z=Z)=>put(new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),48),m,x,surface,z);
  lathe([[0,.001],[.048,.001],[.069,.007],[.082,.018],[.078,.019],[.067,.012],[.038,.007],[0,.007]],aqua);
  put(new T.TorusGeometry(.079,.0015,7,56),brass,X,surface+.0189,Z,Math.PI*.5);
  const peel=material(0xf79221,{roughness:.45,bumpMap:linen,bumpScale:.00048});
  const leaf=material(0x3c662c,{roughness:.42});
  for(const [dx,dz,r] of [[-.034,-.009,.034],[.034,.001,.037]]){
    const t=surface+.009+r*.83;
    const orange=new T.SphereGeometry(r,38,29);
    const p=orange.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i);
      const h=Math.hypot(x,z);
      p.setY(i,p.getY(i)*(.825-.123*Math.exp(-h*h*9215))+.00041*random());
    }
    orange.computeVertexNormals();
    put(orange,peel,X+dx,t,Z+dz);
    put(new T.CylinderGeometry(.002,.003,.009,9),leaf,X+dx,t+r*.742,Z+dz);
    put(new T.SphereGeometry(.018,14,6).scale(1,.12,.48),leaf,X+dx-.013,t+r*.832,Z+dz,-.67,.53,-.16);
  }
  // A small blue and gold inkwell with a ribbed cap.
  const X0=-.639,Z0=-.987;
  lathe([[.006,.002],[.036,.004],[.039,.031],[.033,.043],[.017,.049],[.016,.058]],glass,X0,Z0);
  lathe([[.018,.051],[.021,.054],[.02,.068],[.001,.069]],alloy,X0,Z0);
  for(let i=0;i<29;i++){
    const a=i*Math.PI*2/29;
    put(new T.CylinderGeometry(.00121,.00133,.013,6),brass,X0+.021*Math.sin(a),surface+.061,Z0+.021*Math.cos(a));
  }
  // A folded linen mat with a narrow dyed selvedge.
  const mat=material(0xffdfb1,{map:linen,normalMap:weave,roughness:.949,side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 p=abs(fract(vMapUv)-.5);
      float b=max(p.y,p.x);
      float line=1.-smoothstep(.006,.011,abs(b-.451));
      float seam=1.-smoothstep(.002,.008,abs(b-.427));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.046,.283,.28),max(line,seam));
    `);
  };
  const fabric=new T.PlaneGeometry(.208,.19,26,25);
  const {uv,position}=fabric.attributes;
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),v=uv.getY(i);
    position.setZ(i,.00106+.00063*Math.sin(29*u+v)*Math.sin(48*v+u*.9));
  }
  fabric.computeVertexNormals();
  mesh(fabric.rotateX(-Math.PI*.5).rotateY(-.176),mat,-.327,surface,-.765);
  for(const [m,list] of batches) {
    const g=mergeGeometries(list);
    mesh(g,m);
    list.forEach(i=>i.dispose());
  }
}
