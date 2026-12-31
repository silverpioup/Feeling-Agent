// Small actions are scheduled in simulation time. The eyes find the target
// first. The supporting hand can settle before the working hand arrives,
// and stays in place until the working hand has cleared it.
import { Vector3 } from "three";
const joint=new Vector3(), tip=new Vector3();
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const random = (a, b) => a + Math.random() * (b - a);
const choose = list => list[Math.floor(Math.random() * list.length)];
// Quintic pickup/release keeps the hand's acceleration continuous where a
// pose becomes a hold. Shorter strokes use a quicker attack and a soft settle.
const pickup = x => x<=0 ? 0 : x>=1 ? 1 : x*x*x*(10+x*(6*x-15));
const beat = (t,start,peak,end) => ease((t-start)/(peak-start))*ease((end-t)/(end-peak));
const settles = {
  // Lead hand and supporting hand have different working heights. A hand
  // can change where it rests while it is away tending to a lock or sleeve.
  cheng: [["lay","hollow"],["lapel","drop"],["foldTop","cradle"],["seam","drop"],["lay","drop"]],
  lin:   [["hookSleeve","lowerSleeve"],["cable","loose"],["zipHold","lowerSleeve"],["rail","loose"],["zipHold","loose"]],
  nuan:  [["chord","drop"],["nest","support"],["ribbon","support"],["lay","hollow"],["chord","swing"]],
};
const idle = {
  cheng: ["pin", "button", "tuck", "rest", "fold", "hem", "sweep","turnPalm","warm"],
  nuan: ["tinkle", "lace", "tuck", "sweep", "palms", "hem", "cuffs","knuckle","twirl"],
  lin: ["nudge", "zip", "cuffs", "fold", "rest", "hem", "pause","sleeveCheck","turnPalm"],
};
// Lead, support, duration, glance X/Y, turn, tilt. Mirrored with the lead.
const score = {
  pin:    ["jasmine",null,3.54,.19,.23,-.047,.078],
  nudge:  ["rim",null,2.89,.153,-.281,.064,.039],
  tinkle: ["charm",null,3.34,.28,.11,-.048,.084],
  button: ["placket", "edge", 3.5, .14, -.68, -.08, -.058],
  zip:    ["cord", "edge", 4.1, -.12, -.53, .075, .043],
  hem:    ["edge", null, 3.3, .42, -.44, .086, -.062],
  tuck:   ["strand", null, 3.8, -.26, -.14, -.109, .122],
  sweep:  ["strand", "edge", 4.3, -.38, .17, -.142, .089],
  rest:   ["pocket", null, 5.7, -.49, .1, -.141, -.075],
  pause:  ["ponder", null, 4.2, -.58, .24, -.105, -.046],
  fold:   ["over", "under", 6.2, .2, -.34, .104, .042],
  lace:   ["laceTop", "laceBase", 5.5, .1, -.53, .048, .117],
  palms:  ["palm", "palm", 4.6, .18, -.31, .04, -.13],
  cuffs:  ["cuff", "sleeve", 4.9, -.34, -.69, -.064, -.062],
  lean:   ["placket", null, 4.2, 0, 0, -.048, .104],
  attend: ["under", null, 5.3, 0, 0, .08, -.068],
  collar: ["cord",null,4.94,0,0,.079,-.033],
  muse:   ["ponder", null, 4.7, 0, 0, -.059, -.058],
  explain:["present", null, 2.6, 0, 0, .111, .051],
  share:  ["present", "invite", 2.9, 0, 0, -.059, -.068],
  quiet:  ["invite", null, 3.1, 0, 0, .071, -.024],
  turnPalm:["weigh",null,3.3,.38,-.65,.07,.084],
  warm: ["stroke","sleeve",4.5,.2,-.58,-.087,.07],
  knuckle: ["knuckle","fistRest",4,.11,-.34,.043,-.118],
  twirl: ["twirl",null,3.2,-.34,.013,-.115,.082],
  sleeveCheck:["stroke","sleeve",4.2,.18,-.51,.13,-.048],
  answer:["weigh",null,2.9,0,0,-.051,.076],
  wait:["pledge",null,3.75,0,0,.04,-.094],
  // Hand targets for conversational gestures. Eye and trunk timing is
  // solved against the arrival of the first word in vrm-intent.
  chinRest:["jaw",null,3.51,0,0,0,0],
  weighWord:["weigh",null,2.73,0,0,0,0],
  brushOff:["demur",null,2.38,0,0,0,0],
  inviteWord:["invite",null,2.96,0,0,0,0],
  balance:["scale","scale",3.19,0,0,0,0],
  gather:["gather","gather",2.93,0,0,0,0],
  elated:["punchUp",null,2.28,0,0,0,0],
  seamRoll:["knit",null,3.18,0,0,0,0],
  tapNotes:["beat","beat",3.18,0,0,0,0],
};

const speech = {
  cheng:{speak:["explain","answer","wait"],think:["muse","lean"],listen:["lean","wait"],hold:["warm","lean"]},
  nuan:{speak:["share","wait","answer"],think:["lean","knuckle"],listen:["palms","wait"],hold:["knuckle","wait"]},
  lin:{speak:["quiet","answer"],think:["muse","collar"],listen:["collar","lean"],hold:["sleeveCheck","collar"]},
};

function hand() {
  return { next: 0, seed: random(0, 6.28), lift: 0, target: 0, sway: 0, bend: 0,
    roll: 0, curl: 0, fan: 0, thumb: 0, stroke: 0, pose: null, amount: 0 };
}

function begin(life, d, mode) {
  const id = d.persona, lin = id === "lin";
  let name;
  const plan=mode==="intent" ? d.intent : null;
  if(plan) {
    name=plan.task;
    plan.started=true;
    life.direction=plan;
    life.detail=false;
    if(name===life.scheduled)life.scheduled=null;
  } else if (mode !== "idle") {
    const pool = speech[id][mode];
    const available=pool.filter(k=>!life.skip?.has(k));
    const planned=mode==="speak" && d.delivery?.pose;
    if(planned && !life.skip?.has(planned))name=planned;
    else if(available.length)name=available.length===1?available[0]:choose(available.filter(k=>k!==life.lastPhrase));
    else {life.next=d.elapsed+3;return}
    life.lastPhrase = name;
  }
  else {
    const pool = idle[id] || idle.cheng;
    // More likely to tend a loose strand in a crosswind.
    const breezy = !lin && d.air?.draft > .27 && d.air.gust > .53 && Math.random() < .52;
    const hair=["sweep","tuck","twirl"];
    const recentHair = hair.includes(life.last);
    life.detail=!!life.requested;
    if(life.requested)life.scheduled=life.first;
    life.requested=false;
    const available=pool.filter(key=>!life.skip?.has(key));
    if(!available.length && !life.scheduled){life.next=d.elapsed+3;return}
    const recent=life.recent??=[];
    const fresh=available.filter(key=>!recent.includes(key) && !(recentHair && hair.includes(key)));
    const fallback=available.filter(key=>key!==life.last);
    name=life.scheduled || (breezy && fresh.includes("sweep") && !recentHair
      ? "sweep" : choose(fresh.length?fresh:fallback.length?fallback:available));
    life.scheduled=null;
    life.last = name;
  }
  if(plan || mode==="idle"){
    life.recent??=[];
    life.recent.push(name==="seamRoll"?"hem":name==="weighWord"?"turnPalm":name);
    if(life.recent.length>4)life.recent.shift();
  }
  const [lead, support, seconds, x, y, turn, tilt] = score[name];
  // Lin turns the fingers of one hand over to explain, Cheng follows
  // with the second hand, and Nuan opens out through both elbows.
  let supportPose=support;
  if(plan && name==="inviteWord" && !plan.soft && !lin){
    supportPose=id==="nuan"?"present":plan.variation!==1?"weigh":null;
  }
  if(plan && name==="elated" && id==="nuan")supportPose="punchUp";
  let sign = plan ? plan.side : (d.style.side === "left" ? 1 : -1) * (Math.random() < .3 ? -1 : 1);
  if(lead==="jasmine")sign=1;
  if(lead==="rim")sign=-1;
  // Keep the same hand on top when folding or releasing the arms.
  if(["charm","over","laceTop","knuckle","cuff","stroke"].includes(lead))
    sign=d.style.side==="left" ? 1:-1;
  // Use the hand already nearest a fastener, leaving the lower support in
  // place. Asking the other hand to do it crosses both wrists at the zipper.
  if(!supportPose && ["placket","pledge","under","ponder","cord","knit"].includes(lead)){
    const high=["hookSleeve","seam","cable","nest","foldTop","ribbon","rail","lapel","zipHold","chord"];
    if(high.includes(life.left.home)) sign=1;
    else if(high.includes(life.right.home)) sign=-1;
  }
  const side = sign > 0 ? life.left : life.right;
  const other = sign > 0 ? life.right : life.left;
  side.pose = lead;
  other.pose = supportPose;
  life.name = name;
  life.lead = side;
  life.duet = ["fold", "lace", "cuffs","warm","sleeveCheck","knuckle"].includes(name);
  life.changeRest = plan ? !!(supportPose && !plan.soft && name!=="gather")
    : mode === "idle" && (life.duet || Math.random()<.58);
  life.accent = plan ? .74+.26*plan.power : random(.84,1.04);
  life.heavy = lin || name==="fold" || name==="rest";
  life.length = plan ? seconds / plan.tempo : seconds * random(.92, 1.18) / d.style.tempo;
  // An unhurried movement of the hands after a difficult exchange.
  // Stay present, without turning away to look for something to do.
  if (mode === "hold") life.length *= 1.27;
  life.start = d.elapsed;
  life.glanceX = mode === "idle" ? sign * x : 0;
  life.glanceY = mode === "idle" ? y : 0;
  const scale = plan ? 0 : mode === "hold" ? .39 : 1;
  life.turn = scale * sign * turn;
  life.tilt = scale * sign * tilt;
}

function animateHand(h, life, d, s, dt, p) {
  const t = d.elapsed, lead = life.lead === h;
  const late = life.duet ? (lead ? .079 : 0) : lead ? 0
    : life.name==="balance" ? .122 : life.name==="gather" ? .029 : .048;
  const first = life.duet && lead ? .076 : 0;
  const up = pickup((p - .024 - late)/(life.heavy ? .267 : .24));
  const down = pickup((1 - first - p)/(life.heavy ? .29 : .268));
  const active = h.pose ? up*down : 0;
  h.lead = lead;
  h.pursuit = h.pose ? (4*up*(1-up) - 4*down*(1-down))*life.release : 0;
  h.anticipate = h.pose ? ease((p-late)/.048)*ease((.125+late-p)/.077)*life.release : 0;
  h.amount = active * life.release;
  const q = p - (lead ? 0 : .061);
  h.clasp=d.persona==="cheng" && life.right.home==="lay" && life.left.home==="hollow";
  h.braced=h.clasp || (life.right.home==="hookSleeve" && life.left.home==="lowerSleeve")
    ? 1-ease((life.amount-.018)/.32) : 0;
  // The hand gathering a strand sweeps once, then lets go. A loose seam
  // takes two short plucks. The palm lingers for the listener's reply.
  const stroke = h.pose==="rim" ? beat(q,.32,.48,.73)
    : h.pose==="charm" ? beat(q,.319,.432,.572)+.51*beat(q,.56,.617,.73)
    : h.pose==="jasmine" ? beat(q,.311,.47,.681)
    : h.pose==="strand" || h.pose==="twirl"
    ? pickup((q-.294)/.267)*ease((.864-q)/.218)
    : ["cuff","cord","placket","stroke"].includes(h.pose)
      ? .91*beat(q,.299,.43,.551)+.58*beat(q,.502,.598,.734)
      : .86*beat(q,.256,.474,.794);
  h.stroke = stroke * (life.accent || 1);
  const plan=life.direction;
  if(plan){
    const emphasis=d.inflection?.flourish || 0;
    if(h.pose==="demur"){
      const sway=beat(p,.18,.361,.526)-.72*beat(p,.39,.551,.723);
      h.stroke=sway*plan.power;
    } else if(h.pose==="scale"){
      const nudge=lead ? beat(p,.18,.34,.53) : beat(p,.43,.593,.826);
      h.stroke=nudge*life.accent+emphasis*.18;
    } else if(h.pose==="punchUp"){
      h.stroke=beat(q,.16,.369,.612)+.49*beat(q,.44,.622,.775)+.21*emphasis;
    } else if(h.pose==="beat"){
      const k=p-(lead?0:.108);
      h.stroke=beat(k,.24,.306,.411)+.81*beat(k,.443,.49,.578)+.62*beat(k,.609,.673,.773)+.14*emphasis;
    } else if(h.pose==="gather"){
      h.stroke=beat(p,.24,.411,.733);
    } else if(["invite","present","weigh","pledge"].includes(h.pose)){
      h.stroke=Math.min(1,h.stroke*.89+emphasis*.29);
    }
  }
  // Cuffs, finger lengths and a changing palm roll make a fixed wrist
  // separation unreliable. Use the preceding frame's middle fingertip
  // in chest space to land the pads on opposite sides of the midline.
  if(h.pose==="gather" && h.amount>.965){
    const finger=(s===1?"left":"right")+"Middle";
    d.bones.get(finger+"Distal").node.getWorldPosition(tip);
    d.bones.get(finger+"Intermediate").node.getWorldPosition(joint);
    tip.lerp(joint,-.68);
    const x=d.bones.get("upperChest").node.worldToLocal(tip).x*d.facing*s;
    const error=Math.max(p<.39 ? 0:-.012,Math.min(.012,.0065-x));
    h.gatherOffset=Math.max(-.02,Math.min(.02,(h.gatherOffset||0)+4*dt*error));
  } else h.gatherOffset=h.pose==="gather" ? (h.gatherOffset||0)*Math.exp(-18*dt) : 0;
  h.press = beat(q,.247,.347,.696);
  const tempo = d.style.tempo, intensity = d.style.amplitude;
  const enter = h.enter = ease((t-life.loaded)/.94);
  const primary = d.style.side === (s>0 ? "left" : "right");
  // Leave a little distance between the first shoulder pickup and the
  // supporting hand joining it. Neither hand returns to a T-pose between beats.
  h.dock = pickup((t-life.loaded-(primary ? .18 : .39))/(primary ? 1.08 : 1.32));
  const clock = t * tempo + h.seed;
  if (t >= h.next) {
    h.target = random(-.3, 1) * intensity;
    h.next = t + random(1.1, 3.55) / tempo;
    h.started = t;
    h.span = random(.69, 1.66) / tempo;
    h.rate = random(1.6, 3.8) * tempo;
  }
  h.lift += (enter*h.target - h.lift) * (1 - Math.exp(-dt * h.rate));
  const progress = (t - h.started) / h.span;
  const pulse = ease(progress * 2.45) * ease((1 - progress) * 2.38);
  h.sway = intensity * (.055 * Math.sin(clock * 1.21) + .042 * h.lift + .021 * Math.sin(clock * 2.1));
  h.bend = intensity * (.068 * Math.sin(clock * 1.16 + s) + pulse * .128);
  h.roll = intensity * (.118 * Math.cos(clock * 1.37) + .23 * h.lift + .12 * pulse);
  h.fan = intensity * (.14 * (1 - pulse) + .097 * Math.cos(clock * 1.95));
  h.thumb = .13 * Math.cos(clock * 1.82) + .293 * pulse;
  h.curl = .052 * h.lift + .142 * pulse + .048 * Math.sin(clock * 1.67)
    + (d.persona === "lin" ? .085 : d.persona === "nuan" ? -.026 : 0);
  h.sway*=enter;
  h.bend*=enter;
  h.roll*=enter;
  h.thumb*=enter;
  h.curl*=enter;
  h.fan*=enter;
  // Reflexes travel to the outer fingers last. Cheng lightly squeezes
  // the knit, Lin keeps a hand over his cuff, Nuan frees her wrist.
  const reflex=d.inflection?.pressure || 0;
  h.reflex=reflex*(primary?1:.38)*enter;
  h.ripple = progress;
}

// Use fresh clocks on avatar changes. A tap, breathing exercise, or authored
// gesture takes priority. Never resume a half-finished self-touch afterwards.
export function updateLife(d, dt) {
  let h = d.life;
  const t = d.elapsed;
  if (!h || h.rig !== d.arms || t < h.time) {
    h = d.life = { rig: d.arms, loaded: t, next: t + random(1.15, 2.4), name: null, time: t,
      first:idle[d.persona]?.[0], scheduled:idle[d.persona]?.[0],
      mode: "idle", release: 1, fade:1, attention:0, speech:0, thought:0,
      weight: 0, nextWeight: t, shift: 0, turn: 0, tilt: 0,
      glanceX: 0, glanceY: 0, left: hand(), right: hand(), nod:0, nextNod:0 };
    const old=d.habits?.get(d.persona);
    if(old){
      h.recent=old.recent.slice();
      h.last=h.recent.at(-1);
      h.skip=old.skip;
      h.restHands=old.restHands;
      h.scheduled=null;
    }
    const primary = d.style.side, other = primary==="right" ? "left":"right";
    [h[primary].home,h[other].home] = settles[d.persona][0];
  }
  h.time = t;
  const pause=d.quietCompany || d.steadyUntil>d.elapsed || !!(d.receipt?.gentle||d.receipt?.listen);
  const mode = d.dance || d.touch || d.contact || d.breathSync || d.presentation || (d.motion && d.motion.gesture !== "still") ? "busy"
    : h.requested || (h.detail && h.name) ? "idle"
    : d.intent || d.receipt ? "intent"
    : d.speaking ? "speak" : d.thinking ? "think" : d.listening ? "listen" : pause ? "hold" : "idle";
  if (h.mode !== mode) {
    h.mode = mode;
    h.interrupted = !!h.name && !(mode==="idle" && h.detail && !h.requested);
    h.next = h.requested ? t : mode === "hold" ? t + random(6.5,11.5) : t + (mode === "idle" ? random(1.4, 2.9) : random(.14, .38));
    h.nextNod = t + random(.53,1.57);
    h.nodStart = -10;
  }
  if(h.direction && h.direction!==d.intent)h.interrupted=!!h.name;
  const soften=1-Math.exp(-dt*8);
  h.attention += ((d.listening?1:pause?.66:0)-h.attention)*soften;
  h.speech += (Number(d.speaking)-h.speech)*soften;
  h.thought += (Number(d.thinking)-h.thought)*soften;
  if(h.interrupted){
    h.fade=Math.max(0,h.fade-dt*(mode==="busy" ? 4.2 : mode==="intent" ? 3.5 : 2.3));
    h.release=ease(h.fade);
  }
  if (h.name && (t >= h.start + h.length || !h.release)) {
    if (!h.interrupted) h.next = mode === "hold" ? t + random(8,13) : t + (mode === "speak" ? random(.8, 2.2) : random(1.4, 3.7)) / d.style.tempo;
    h.detail=false;
    h.direction=null;
    h.name = h.left.pose = h.right.pose = null;
    h.interrupted = false;
    h.fade = h.release = 1;
  }
  const settled = mode === "hold" && !d.quietCompany && !d.receipt && !d.delivery;
  const canStart = settled || (!pause && !d.delivery?.calm);
  if (!h.name && mode==="intent") {
    const plan=d.intent;
    if(plan?.task && !plan.started && t>=plan.due)begin(h,d,mode);
  } else if (!h.name && mode !== "busy" && (h.requested || (!h.restHands && canStart && t >= h.next))) begin(h,d,mode);
  const p = h.name ? (t - h.start) / h.length : 0;
  if (h.changeRest && p>.43 && !h.interrupted) {
    const primary = h[d.style.side], support = h[d.style.side==="left"?"right":"left"];
    const options = settles[d.persona].filter(([a,b])=>
      (primary.pose || primary.home===a) && (support.pose || support.home===b)
      && (primary.home!==a || support.home!==b));
    // Only move the home of a hand that is fully engaged. This avoids a
    // sudden switch of the off arm when only one hand is raised.
    if(options.length) [primary.home,support.home]=choose(options);
    h.changeRest=false;
  }
  h.amount = ease(p / .28) * ease((1 - p) / .31) * h.release;
  h.glance = ease(p / .104) * ease((.63 - p) / .25) * h.release;
  const voice=mode==="listen" && d.cadence && t-d.cadence.time<.24 ? d.cadence : null;
  if (voice && voice.at>0 && h.nodStart!==voice.at) {
    h.nodStart=voice.at;
    h.twice=voice.double;
    h.power=voice.power;
    h.nextNod=t+2.5;
  } else if (!voice && mode==="listen" && t>h.nextNod){
    h.power=.76;
    h.nodStart=t;
    h.nextNod=t+random(2.7,5.7);
    h.twice=Math.random() < .42;
  }
  const nodTime=(t-h.nodStart)*d.style.tempo;
  h.nod=mode==="listen" ? (h.power||.73)*(beat(nodTime,0,.244,.609)+
    (h.twice ? .42*beat(nodTime,.5,.688,.945):0)) : 0;
  if (t >= h.nextWeight) {
    h.shift = (h.weight > 0 ? -1 : 1) * random(.34, 1);
    h.nextWeight = t + random(3, 7.4) / d.style.tempo;
  }
  h.weight += ((mode === "busy" ? 0 : h.shift) - h.weight) *
    (1 - Math.exp(-dt * (mode === "busy" ? 4 : 1.38)));
  animateHand(h.left, h, d, 1, dt, p);
  animateHand(h.right, h, d, -1, dt, p);
  return h;
}
