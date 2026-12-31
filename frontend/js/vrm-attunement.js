// A short glance at the same thing, followed by a look back. Only the
// world simulation may provide a target. No camera or face tracking.
import { Vector3 } from "three";

const clamp=(v,a=-1,b=1)=>Math.max(a,Math.min(b,v));
const ramp=x=>(x=clamp(x,0,1),x*x*(3-2*x));
const profile={
  cheng:{delay:.146,stay:1.42,tilt:-.071,smile:.61,hold:15,pause:.238,nod:.81},
  nuan:{delay:.092,stay:1.04,tilt:.114,smile:.93,hold:12,pause:.182,nod:.97},
  lin:{delay:.232,stay:1.75,tilt:.038,smile:.32,hold:19,pause:.29,nod:.69},
};
const target=new Vector3();

function makeState(d) {
  return {place:d.atmosphere,rig:d.arms,next:d.elapsed+3.2,lastTime:d.elapsed,
    name:"",event:"",start:-100,hold:1.4,tx:0,ty:0,x:0,y:0,
    eyesX:0,eyesY:0,vertical:0,directed:0,together:0,tilt:0,joy:0,wonder:0,close:0,peek:0};
}

// Receive only the speech/pause boundary in 20ms quanta. No recording or
// inference about a user's feelings. Avoid nodding at every hesitation.
export function listenBeat(d,voiced) {
  if(!d.listening || d.speaking || d.thinking || d.breathSync || d.touch)return;
  const voice=d.cadence??={time:0,since:0,gap:0,talk:0,next:0,at:-10};
  voice.time=d.elapsed;
  voice.since+=.02;
  if(voiced){
    if(voice.gap>.52)voice.talk=0;
    voice.gap=0;
    voice.talk+=.02;
    return;
  }
  voice.gap+=.02;
  const style=profile[d.persona]||profile.cheng;
  if(voice.talk>.59 && voice.gap>=style.pause && voice.since>voice.next) {
    voice.at=d.elapsed;
    voice.power=style.nod*clamp(.61+voice.talk*.21,.72,1.15);
    voice.double=d.persona==="nuan" && voice.talk>1.7;
    voice.next=voice.since+(d.persona==="lin"?3.36:2.26);
    voice.talk=0;
  }
}

export function attune(d,dt){
  if(!d.liveStarted)return;
  const t=d.elapsed,env=d.environment,c=env?.active;
  const style=profile[d.persona]||profile.cheng;
  let f=d.focusBeat;
  if(!f || f.place!==d.atmosphere || f.rig!==d.arms || f.lastTime>t)f=d.focusBeat=makeState(d);
  f.lastTime=t;
  const quiet=!!d.receipt || d.quietCompany || d.steadyUntil>d.elapsed || !!d.delivery || ["tired","angry","worry","sad"].includes(d.expression);
  const busy=d.dance || d.motion || d.contact || d.touch || d.breathSync || d.speaking || d.listening || d.thinking || quiet;
  // When a spoken line names an actual detail, the eyes find that object
  // before the chin turns. Keep tracking it through speech and camera motion.
  const line=d.namedFocus;
  // Let the nod finish and let a newly selected room come into focus.
  // Start timing the look only once its real target can be seen.
  const showing=line && d.presentation?.line===line;
  const beside=line?.quiet && d.quietCompany && line.place===f.place;
  if(beside && c?.place===f.place && !env.previous && !line.ready && t-line.when>=.92)line.ready=t;
  // A companion looking out of the window gives their attention back
  // before another, quieter glance. A touch or a new turn cancels the look.
  if(beside && line.ready && t-line.ready>line.hold+1.5 && t>=line.again
      && !env.reduced && !d.listening && !d.touch && !d.breathSync) {
    line.ready=t;line.again=0;
  }
  if(beside && line.ready && !line.again){
    line.hold=(line.hold ? 3.2 : 6.25)+Math.random()*1.44;
    line.again=t+line.hold+style.hold*.76+Math.random()*6.8;
  }
  const mentioned=line && line.place===f.place && c?.place===f.place &&
    !d.touch && !d.breathSync && !d.receipt && !d.listening && !d.thinking &&
    (beside ? line.ready && t-line.ready<line.hold+1.1
      : !line.quiet && !d.quietCompany && (!d.delivery?.soft || showing) && t-line.when<(showing ? 4.64 : style.stay+1.23)) &&
    c.controller?.subject?.(line.name,target,env.visualTime,env.air);
  const directed=mentioned && target.project(d.camera).z<1;
  const tap=d.sharedFocus;
  const fresh=tap?.place===f.place && tap?.persona===d.persona && t-tap.when<.31 && f.last!==tap.when;
  const witness=!directed && !env.reduced && c?.place===f.place && c.controller?.notice?.(target,env.visualTime,env.air);
  const state=env.reduced?.48:1;
  const preferred=!busy && t>f.next && !env.previous && Math.abs(d.camYaw)<.56 &&
    !d.life?.name && t-(d.lastPointerMove??-10)>1.1;
  if(fresh)f.last=tap.when;
  // The room never competes with an incoming line or a tap on the avatar.
  if(directed){
    f.name=line.name;
    f.start=(beside ? line.ready : line.when)+style.delay*.62;
    f.hold=beside ? line.hold : showing ? 3.41 : style.stay+.18;
    f.tx=clamp(target.x*(beside ? 2.3 : 1.74));
    // The camera can tilt down over the companion's shoulder. Fish are
    // always below the gallery, even if they are high in that composition.
    f.ty=line.name==="carp"?-.419:line.name==="tower"?.37:clamp(target.y-.42);
    f.tapped=true;
    f.next=t+style.hold;
  }else if(busy){
    f.name="";
    f.next=Math.max(f.next,t+3.3);
  }else if(fresh){
    f.name=tap.key;
    f.start=t+style.delay*.51;
    f.tx=clamp(tap.x*1.43);
    f.ty=clamp(tap.y-.426);
    f.hold=tap.key==="pebble"?1.964:style.stay;
    f.tapped=true;
    f.next=t+style.hold;
  }else if(witness && (preferred || (!f.tapped && witness===f.name))) {
    target.project(d.camera);
    // If the object has left the current view there is no reason to turn.
    if(Math.abs(target.x)<1.09 && Math.abs(target.y)<1.07 && target.z<1 &&
        (Math.abs(target.x)>.26 || witness==="lightning")){
      if(preferred && (witness!==f.event || t-f.start>style.hold+3)){
        f.name=witness;
        f.start=t+style.delay;
        f.hold=witness==="lightning"?.78:style.stay;
        f.next=t+style.hold;
        f.tapped=false;
      }
      if(f.name===witness){
        f.tx=clamp(target.x*1.29);
        f.ty=clamp(target.y-.371+(witness==="lightning"?.156:0));
      }
    }
  }
  f.event=witness;
  const a=t-f.start;
  const pulse=(s,up,w,down)=>ramp((a-s)/up)*(1-ramp((a-w)/down));
  const weight=f.name ? state : 0;
  const eye=pulse(0,.086,f.hold-.26,.184)*weight;
  const head=pulse(.082,beside?.76:.35,f.hold-.127,beside?.98:.491)*weight;
  const twitch=f.name==="lightning";
  const notice=weight*pulse(.023,.217,.497,.39);
  const back=weight*pulse(f.hold-.213,.451,f.hold+.375,.697);
  const warm=!beside && !twitch && ["pebble","bell","radio","cat","teru","float","lamp"].includes(f.name);
  const look=1-Math.exp(-dt*18),ease=1-Math.exp(-dt*9);
  const strength=f.tapped?1:.76;
  f.peek+=(eye-f.peek)*look;
  f.directed+=((directed ? head*f.tx:0)-f.directed)*ease;
  f.together+=((directed && beside ? head*f.tx:0)-f.together)*(1-Math.exp(-dt*4.38));
  f.vertical+=((directed ? head*f.ty:0)-f.vertical)*ease;
  f.x+=(head*f.tx*strength-f.x)*ease;
  f.y+=(head*f.ty*strength-f.y)*ease;
  f.eyesX+=(eye*f.tx*strength*.823-f.eyesX)*look;
  f.eyesY+=(eye*f.ty*strength*(directed?.566:.86)-f.eyesY)*look;
  f.tilt+=(style.tilt*(head-.53*back)-f.tilt)*ease;
  f.joy+=((warm?1:.31)*style.smile*back-f.joy)*ease;
  f.wonder+=(notice-f.wonder)*ease;
  f.close+=((twitch?.68*notice:.16*back)-f.close)*look;
  if(a>f.hold+1.45)f.name="";
  if(d.life && f.name && (directed || !busy) && !d.life.name)d.life.next=Math.max(d.life.next,f.start+f.hold+.59);
}
