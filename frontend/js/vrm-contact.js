// Screen gestures are invitations. A high five or fist bump never lands
// by itself. A held hand follows press/release, with a safety timeout.
const motions = {
  five: { title:"碰一下掌心", lift:.54, wait:5.6, leave:.68 },
  fist: { title:"碰一下拳头", lift:.61, wait:5.6, leave:.76 },
  hold: { title:"按住手心，松开后放手", lift:.97, wait:7.4, leave:1.15 },
  hug:  { title:"按住手臂，回应这个拥抱", lift:.94, wait:6.2, leave:1.18 },
};
const bound=x=>Math.min(1,Math.max(0,x));
const ease=x=>(x=bound(x),x*x*(3-2*x));
const profile={
  cheng:{pace:1, lean:.055, tilt:.045, give:.85},
  nuan:{pace:.85, lean:.074, tilt:-.066, give:1.14},
  lin:{pace:1.15, lean:.03, tilt:.019, give:.72},
};

export function offer(d,kind) {
  if(!Object.hasOwn(motions,kind) || d.touch || d.breathSync || !d.vrm)return;
  const motion=motions[kind], style=profile[d.persona]||profile.cheng;
  const gentle=kind==="hug" || kind==="hold";
  const side=Math.abs(d.camYaw)>.25 ? (d.camYaw>0?"left":"right") : d.style.side;
  d.contact={ kind, motion, style, side, gentle, start:d.elapsed, lift:motion.lift*style.pace,
    met:null, pointer:null, leave:motion.wait, release:motion.leave,
    recoil:0, grip:0, amount:0, lean:0, tilt:0, eyes:0, look:0, joy:0, room:0,
  };
  if(d.life)d.life.requested=false;
  d.motion=null;
  d.namedFocus=null;
}

export function meetLabel(d,hit) {
  const c=d.contact;
  if(!c || !hit || c.pointer!==null || c.met!==null || c.amount<.69 || d.elapsed-c.start>c.leave)return "";
  if(c.kind==="hug")return hit.part==="arm" || hit.zone==="shoulder" || hit.zone==="chest" ? c.motion.title:"";
  return hit.side===c.side && hit.zone==="hand" ? c.motion.title:"";
}

export function pressHand(d,hit,id) {
  if(!meetLabel(d,hit))return false;
  const c=d.contact;
  c.met=d.elapsed-c.start;
  c.pointer=id;
  c.leave=c.met+(c.gentle ? 18 : .51);
  d.lastContact={at:performance.now(),key:c.kind,persona:d.persona,place:d.atmosphere,t:d.elapsed};
  if(!c.gentle) d.audioRoom?.meet?.(c.kind,d.pointerNdc.x);
  return true;
}

export function freeHand(d,id) {
  const c=d.contact;
  if(c && c.pointer===id) {
    c.pointer=null;
    if(c.gentle) c.leave=Math.max(c.met+.74,Math.min(c.leave,d.elapsed-c.start+.12));
  }
}

export function updateContact(d) {
  const c=d.contact;
  if(!c)return;
  if(d.listening || d.thinking || d.breathSync || d.touch){d.contact=null;return;}
  const t=d.elapsed-c.start;
  if(t>c.leave+c.release){d.contact=null;return;}
  const {kind,style}=c;
  const reduced=d.environment?.reduced;
  const strength=reduced?.52:1;
  const hit=c.met===null ? -1 : t-c.met;
  const raise=ease((t-.07)/c.lift);
  const withdraw=1-ease((t-c.leave)/c.release);
  const beat=(begin,up,last,down)=>ease((hit-begin)/up)*(1-ease((hit-last)/down));
  const catchHand=beat(0,.077,.083,.317);
  c.recoil=c.gentle ? 0 : catchHand*strength;
  c.grip=c.gentle ? ease(hit/(kind==="hug"?.65:.36))*withdraw : 0;
  c.amount=raise*withdraw;
  // A little glance from the proffered hand back to the interlocutor.
  c.look=(c.side==="left"?1:-1)*(.57*ease(t/.19)*(1-ease((t-.43)/.57))+.33*beat(0,.12,.24,.39))*strength;
  c.eyes=(c.gentle ? c.grip*(.086+.82*(1-ease((hit-(kind==='hug'?1.79:.93))/.86)))
    : .52*beat(0,.081,.09,.173))*strength;
  c.joy=(c.gentle?.22*c.grip:.96*beat(.057,.235,.46,.57))*style.give;
  c.lean=(c.amount*style.lean+.074*c.grip-.058*c.recoil)*strength;
  c.tilt=c.amount*(style.tilt+(kind==="hug"?.076*c.grip:0))*strength;
  // Keep a hand in view even when the gesture began in a face close-up.
  c.room=ease(t/.45)*(1-ease((t-c.leave-c.release*.58)/(.42*c.release)));
}

export function reach(c,side,t) {
  if(!c || (side!==c.side && c.kind!=="hug"))return null;
  const lead=side===c.side;
  const delay=lead?0:.139*c.style.pace;
  const amount=lead ? c.amount : ease((t-c.start-.07-delay)/c.lift)*(1-ease((t-c.start-c.leave)/c.release));
  const stretch=c.kind==="hug" ? Math.min(1,.22+.32*ease((t-c.start-1.19)/.87)+.46*c.grip) : c.grip;
  const ripple=Math.sin(t*1.68+delay+.21);
  const digit=c.kind==="five"?"highFive":c.kind==="fist"?"bump":c.kind==="hug"?"drape":"cup";
  return {pose:c.kind==="fist"?"knock":c.kind,amount,reach:stretch-c.recoil,swing:.72*ripple+(lead?-.19:.273),
    digits:{from:digit,to:c.kind==="hold"?"curl":c.kind==="hug"?"cup":digit,
      mix:c.gentle?c.grip:1,reach:c.grip,swing:.078*ripple,amount}};
}

