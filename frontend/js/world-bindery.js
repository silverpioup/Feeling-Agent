import * as T from "three";
import {brushSeed} from "./world-atelier.js";

// Measured gutters, in pixels of study-imprints. There are no repeated
// rectangular rows; the binding, covers, endpapers and fore edge can all
// be seen when a volume is laid flat or leans away from a neighbour.
const ends=[0,112,222,329,437,546,650,749,857,962,1074,1191,1294,1392,1496,1597,1688,1778,1871,1965,2061];
const thread=[0xc4a587,0x466181,0x565237,0xb9966c,0x793130,0x262e42,0xc1996e,0x123d3c,0xbf7e39,0x658598,
  0x8c3327,0x202931,0x343842,0xc5af83,0x2f4028,0xc3a369,0x263556,0xd5b27d,0x701e16,0x392427].map(c=>new T.Color(c));

export function bindery(texture,mesh,board,levels,brass,wood,trim) {
  const atlas=texture("imprints"),rand=brushSeed(449834);
  atlas.anisotropy=8;
  const mat=new T.MeshStandardMaterial({color:0xfffcf8,map:atlas,vertexColors:true,roughness:.67});
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
      if(vMapUv.x>=0.&&vMapUv.x<=1.){
        vec3 cloth=texture2D(map,vMapUv).rgb;
        diffuseColor.rgb*=cloth;
      }else if(vMapUv.x>1.){
        float g=.014+fwidth(vMapUv.x)*120.;
        float page=sin(vMapUv.x*1387.+sin(vMapUv.x*29.));
        diffuseColor.rgb*=.96+.15*page/(1.+g*g*3.);
      }
    `);
  };
  const pos=[],nor=[],uvs=[],col=[],ids=[];
  const q=new T.Vector3(),n=new T.Vector3(),rot=new T.Quaternion(),center=new T.Vector3();
  const white=new T.Color(0xfffdf5),page=new T.Color(0xd6b78b),mark=new T.Color(0x9a3025);
  function pt(p,normal,ink,gain,u=-2,v=0) {
    q.set(...p).applyQuaternion(rot).add(center);
    n.set(...normal).applyQuaternion(rot).normalize();
    pos.push(q.x,q.y,q.z);nor.push(n.x,n.y,n.z);uvs.push(u,v);
    col.push(ink.r*gain,ink.g*gain,ink.b*gain);
    return pos.length/3-1;
  }
  const paper=new T.BoxGeometry();
  const {normal,position}=paper.attributes;
  function block(x,y,z,w,h,d,c,gain) {
    const start=pos.length/3;
    for(let i=0;i<position.count;i++){
      const u=position.getX(i),v=position.getY(i),t=position.getZ(i);
      const light=gain*(.73+.39*t+.095*v);
      pt([x+u*w,y+v*h,z+d*t],[normal.getX(i),normal.getY(i),normal.getZ(i)],c,light,c===page?4+u:-2,v);
    }
    for(const i of paper.index.array)ids.push(i+start);
  }
  // x and y specify the centre of the spine (rather than the box).
  function volume(x,y,z,w,h,d,idx,tilt=0,angle=0) {
    const sides=thread[idx],age=.68+rand()*.32;
    rot.setFromEuler(new T.Euler(0,angle,tilt,"YXZ"));center.set(x,y,z);
    block(0,0,-d*.5-.002,w-.0047,h-.005,d-.014,page,age);
    for(const s of [-1,1]) block(s*(w-.0022)*.5,0,-d*.5,.0023,h,d,sides,age);
    block(0,0,-.0041,w,h,.0082,sides,age);
    if(rand()>.892) block((rand()-.5)*w*.62,-.013,-d+.001,.0024,h,.009,mark,1.);
    const left=ends[idx]+1.71,right=ends[idx+1]-1.86;
    const zero=pos.length/3;
    for(let j=0;j<=4;j++)for(let i=0;i<=8;i++){
      const a=i/8,b=[0,.048,.38,.939,1.][j];
      const r=(a-.5)*1.659;
      const f=.53+.47*Math.sin(a*Math.PI)**.34;
      const t=age*f*(.81+.19*Math.sin(b*Math.PI)**.5);
      const hump=w*.176*Math.sin(a*Math.PI)+.00037;
      pt([w*(a-.5),(b-.5)*h,hump],[r,0,1],white,t,(left+(right-left)*a)/2061,.002+b*.996);
      if(i&&j){
        const k=zero+j*9+i;
        ids.push(k-10,k-9,k,k,k-1,k-10);
      }
    }
  }
  function pile(x,y,z,w,list) {
    for(let i=0;i<list.length;i++){
      const h=.026+.021*rand();
      volume(x+.024*(rand()-.5),y+h*.5,z+.01*rand(),h,w*(.86+.14*rand()),w*.616,list[i],Math.PI*.5,(rand()-.5)*.287);
      y+=h+.0006;
    }
    return y;
  }
  function row(x,end,y,z,library,tilt=0) {
    const hBase=.191+rand()*.042;
    let k=0;
    while(x<end-.012){
      const w=Math.min(end-x,.022+.024*rand());
      const h=hBase+.079*rand(),j=library[k%library.length];
      const theta=tilt&&end-x>.09&&end-x<.146?tilt:0;
      const W=Math.sin(Math.abs(theta))*h+Math.cos(theta)*w;
      const H=Math.cos(theta)*h+Math.sin(Math.abs(theta))*w;
      const line=z-.018*rand()+(rand()>.88?.023:0);
      const spine=w>.021?j:[7,12,2,5,11,18][k%6];
      volume(x+W*.5,y+H*.5,line,w,h,h*.646,spine,theta,(rand()-.5)*.041);
      x+=W+.0017;k++;
      if(theta)break;
    }
  }
  let craneShelf;
  const slots=[-3.114,-2.328,-1.588,-.835,-.16];
  for(let k=0;k<4;k++)for(let j=0;j<6;j++){
    const x=slots[k]+.002,y=levels[j]+.019,z=-1.928;
    const end=slots[k+1]-(k===3?.005:.063);
    if(k===3){
      if(j===2){
        row(x,x+.144,y,z,[2,0,14,13]);
        pile(-.286,y,z,.225,[12,10,7]);
      }else if(j===3) {
        row(x,x+.241,y,z,[9,16,10,8,11,12,7],.239);
        craneShelf=pile(-.467,y,-1.89,.216,[5,13,2,17]);
        row(-.343,end,y,z,[7,3,11,18,5]);
      }else if(j===4) {
        row(x,x+.187,y,z,[15,5,4,3,2]);
        row(-.447,end,y,z,[7,2,14,11,9,1,17,6],.322);
      }else if(j!==1)row(x,end,y,z,[4,2,16,7,3,5,15,12,10,8,9,1,6,0,11,18,13,19,14]);
      continue;
    }
    if(k===2&&j===2){
      row(x,x+.254,y,z,[7,5,8,9,10,19,11]);
      pile(-.989,y,z,.192,[18,4,11,3]);
      continue;
    }
    if(k===2&&j===4){
      pile(x+.134,y,z,.265,[9,5,13,6,3,7]);
      row(x+.286,end,y,z,[12,8,16,13,7,4,5,1,17,10,19,5],.32);
      continue;
    }
    if(k===2&&j===3){
      row(x,x+.342,y,z,[16,17,4,1,2,15,19,12,13,14],.26);
      row(end-.115,end,y,z,[6,4,11,9]);
      continue;
    }
    const house=[19,14,5,12,11,4,7,18,16,9,8,0,1,2,13,6,10,3,15,17];
    for(let g=19;g>0;g--){
      const a=Math.floor(rand()*(g+1));
      [house[a],house[g]]=[house[g],house[a]];
    }
    if((j+k*3)%3===1){
      pile(x+.139,y,z,.261,house.slice(0,4+(j%3)));
      row(x+.287,end,y,z,house.slice(4),.264);
    }else if((j+k)%3===2) {
      row(x,end-.289,y,z,house.slice(6),.21);
      pile(end-.144,y,z,.284,house.slice(0,4));
    }else row(x,end,y,z,house,.126);
  }
  for(const x of [-2.76,-2,-1.25,-.5]) {
    board(wood,x,.205,-1.93,.714,.3,.062);
    board(trim,x,.215,-1.895,.564,.186,.019);
    board(wood,x,.215,-1.877,.543,.172,.019);
    board(brass,x,.235,-1.85,.078,.019,.038);
  }
  paper.dispose();
  const g=new T.BufferGeometry();
  for(const [key,array,l] of [["position",pos,3],["normal",nor,3],["color",col,3],["uv",uvs,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(array,l));
  g.setIndex(ids);
  mesh(g,mat);
  return craneShelf;
}
