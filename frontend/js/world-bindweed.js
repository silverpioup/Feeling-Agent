import {brushSeed,ink,mix} from "./world-atelier.js";

// Hama-hirugao grows through the sea oats. A common pivot and bend coordinate
// for each living stem keeps its five fused petals attached in a crosswind.
export function bindweed(point) {
  const random=brushSeed(19258);
  function shoot(x,y,z,scale) {
    const tilt=random()*1.82-.91;
    const drift=.085*(random()-.5), q=Math.cos(tilt), r=Math.sin(tilt);
    const pos=(a,b,c)=>[x+a*q+c*r,y+b,z+c*q-a*r];
    const bend=.51*y;
    const emit=(p,c,b=bend)=>point(p,c,x,b);
    const stem=t=>pos(-drift*(1.-t)+.023*Math.sin(Math.PI*t),(t-1)*(y+.07),-.085*(1.-t));
    const root=[.013,.021,.011], leaf=[.055,.103,.032],edge=[.253,.221,.033];
    function petiole(a,b,c,d) {
      const p=stem(a),v=stem(b), w=.0031;
      const front=m=>[m[0]+w,m[1],m[2]];
      for(const [k,f,t] of [[p,c,a],[front(p),c,a],[v,d,b],[v,d,b],[front(p),c,a],[front(v),d,b]])emit(k,f,bend*t*t);
    }
    for(let j=0;j<15;j++)petiole(j/15,(j+1)/15,ink(leaf,.49),leaf);
    for(let k=0;k<5;k++){
      const t=.18+.14*k, start=stem(t), side=k%2?1:-1;
      const d=side*scale*(.067+.061*random()), angle=.56+random()*.76;
      const tip=[start[0]+d*Math.cos(angle),start[1]+.037,start[2]+d*Math.sin(angle)];
      const mid=mix(start,tip,.48);
      mid[1]+=.018;
      const ramp=ink(leaf,.5+random());
      let last;
      for(let j=0;j<=14;j++){
        const a=Math.PI*j/7;
        const p=mix(start,tip,.36+.53*Math.cos(a)+.11*Math.cos(a*2));
        const u=.33*d*Math.sin(a);
        p[0]-=u*Math.sin(angle);p[2]+=u*Math.cos(angle);p[1]+=u*.46;
        const light=mix(ramp,edge,.31*Math.max(0.,Math.sin(a+1.1)));
        if(j){emit(last,ramp,bend*t*t);emit(p,light,bend*t*t);emit(mid,k>2?leaf:root,bend*t*t);}
        last=p;
      }
    }
    const phase=random()*6.28, tip=.37+.29*random();
    const blush=mix([.68,.171,.31],[.361,.111,.285],random());
    const bright=[1.31,.901,.62], heart=[.34,.116,.066];
    function cup(f,a) {
      const ridge=Math.cos(phase+5*a);
      const rad=scale*(.008+.041*f**1.71)*(.96+.08*ridge);
      const h=scale*(.014+.044*f+.005*ridge*f-.005*Math.sin(12*a)*f**6);
      const dx=rad*Math.cos(a), dy=rad*Math.sin(a);
      const p=pos(dx,h*tip+dy*.82,h*.82-dy*tip);
      const streak=(.5+.5*ridge)**3;
      let color=mix(heart,blush,Math.min(1.,f*2.34));
      color=mix(color,bright,.15+.43*streak+.28*Math.max(0.,Math.sin(a))*f+.087*Math.sin(25*a));
      return [p,ink(color,.67+.66*f)];
    }
    for(let j=0;j<25;j++)for(let i=1;i<=4;i++){
      const a=2*Math.PI*j/25,b=2*Math.PI*(j+1)/25;
      const l=cup((i-1)/4,a),m=cup(i/4,a),n=cup(i/4,b),p=cup((i-1)/4,b);
      for(const pt of [l,m,n,n,p,l])emit(...pt);
    }
    const center=pos(0,.037*tip,.037*.82);
    for(let i=0;i<5;i++){
      const a=i*2*Math.PI/5,b=a+.76;
      for(const t of [a,b])emit(pos(.008*Math.cos(t),.014*tip+.007*Math.sin(t),.012-.006*Math.sin(t)),heart);
      emit(center,[1.36,.726,.099]);
    }
  }
  for(const [x,z,n,h] of [[-1.32,-1.25,15,.54],[-1.11,-1.26,6,.37],[1.42,-1.43,13,.62],[1.115,-1.52,5,.396],
    [-2.34,-1.18,9,.631],[2.29,-1.311,13,.625],[2.781,-.897,7,.49]]){
    for(let j=0;j<n;j++){
      const t=1.9*(random()-.5);
      shoot(x+t*.272,h*(.67+.375*random()-.25*t*t),z+.16*(random()-.5),.74+random()*.34);
    }
  }
}
