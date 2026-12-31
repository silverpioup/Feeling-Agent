import { lockFeet } from "./vrm-dance.js";
import { reach as reachHand } from "./vrm-contact.js";
import { Euler, Quaternion, Vector3 } from "three";
import { poseArm } from "./vrm-arms.js";
import { updateLife } from "./vrm-idle.js";
import { sampleArm, sampleBody, sampleIdle, sampleStep } from "./vrm-actions.js";

// All authored rotations use a +Z facing avatar, +X on the avatar's left.
// Convert once at the bone boundary for the bundled VRM 0.x (-Z) rigs.
const RAD = Math.PI / 180;
const fingers = ["Index", "Middle", "Ring", "Little"];
const clamp = (v, max = 1) => Math.max(-max, Math.min(max, v));
const smooth = n => n * n * (3 - 2 * n);
const ramp = (t, start, end) => smooth(Math.max(0, Math.min(1, (t - start) / (end - start))));
const approach = (a, b, dt, rate) => dt === 0 ? b : a + clamp(b - a, dt * rate);
const rotation = new Euler(), targetQ = new Quaternion();
const ankle = new Vector3();

// MCP flexion for index through little finger, then fan and thumb opposition.
// Interpolate each digit through a phrase, independently of the arm IK.
const hands = {
  fan:     [.06, .07, .09, .12, .97, .02],
  calm:    [.15, .24, .32, .39, .24, .06],
  flat:    [.08, .09, .11, .13, .07, .12],
  cup:     [.23, .28, .35, .41, .42, .13],
  curl:    [.64, .76, .84, .95, .27, .32],
  fist:    [1.1, 1.15, 1.18, 1.23, .02, 1],
  point:   [.05, 1.12, 1.16, 1.21, .1, .89],
  thumb:   [1.1, 1.13, 1.18, 1.21, .01, -.52],
  pinch:   [.64, .44, .53, .66, .09, .58],
  drape:   [.17, .23, .31, .35, .09, .13],
  ribbon:  [.26, .36, .46, .52, .21, .24],
  seam:    [.2, .3, .36, .43, .07, .16],
  stroke:  [.08, .11, .12, .21, .06, .12],
  poised:  [.09, .34, .55, .65, .2, .34],
  pad:     [.119, .608, .862, .937, .129, .475],
  adjust:  [.109, .493, .678, .929, .389, .468],
  flick:   [.167, .663, .807, .927, .522, .86],
  tucked:  [.41, .61, .73, .86, .09, .44],
  soft:    [.095, .14, .2, .29, .46, .06],
  peace:   [.04, .06, 1.15, 1.2, .6, .96],
  promise: [1.1, 1.17, 1.2, .09, .19, .96],
};
const shapes = {
  wave: hands.fan, fan: hands.fan, highFive: hands.fan, petal: hands.fan, stop: hands.fan,
  peace: hands.peace, promise: hands.promise, thumb: hands.thumb,
  index: hands.point, sky: hands.point, point: hands.point, temple: hands.point,
  salute: hands.flat, heart: hands.flat, brush: hands.flat, brow: hands.flat, hip: hands.flat,
  fist: hands.fist, cheer: hands.fist, bump: hands.fist, chin: hands.curl,
  guard: hands.curl, collar: hands.curl, ear: hands.cup, curl: hands.curl,
  drape: hands.drape, cup: hands.cup, pinch: hands.pinch, comb: hands.pinch, hem: hands.pinch,
};
const mix = (a, b, k) => a + (b - a) * k;

const quietShapes = {
  lapel:hands.seam, lay:hands.drape, hollow:hands.calm, chord:hands.seam,
  hookSleeve:[.162,.096,.231,.26,.36,.07], lowerSleeve:hands.tucked,
  zipHold:hands.seam, coin:hands.drape, swing:hands.calm,
  seam:hands.seam, pledge:hands.stroke, cradle:hands.drape, foldTop:hands.drape,
  rail:hands.drape, hook:hands.seam, drop:hands.ribbon, loose:hands.tucked,
  rim:hands.adjust, jasmine:hands.pad, charm:hands.flick,
  nest:hands.ribbon, support:hands.calm, cable:hands.seam, ribbon:hands.seam,
  stroke:hands.stroke, knuckle:hands.poised, fistRest:hands.tucked,
  weigh:hands.soft, twirl:hands.poised,
  placket: hands.cup, cord: hands.pinch, strand: hands.stroke, pocket: hands.drape,
  edge: hands.cup, ponder: hands.tucked, over: hands.drape, under: hands.calm,
  laceBase: hands.cup, laceTop: hands.cup, palm: hands.flat, cuff: hands.cup,
  sleeve: hands.calm, present: hands.cup, invite: hands.calm,
  knit:hands.seam, jaw:[.37,.722,.993,1.08,.192,.42],scale:hands.soft,gather:hands.flat,
  demur:hands.soft,beat:hands.poised,punchUp:hands.curl,
};

const claspGrip={lay:[.347,.344,.393,.414,.09,.13],hollow:[.15,.24,.32,.39,.24,.34]};

function poseDigits(rotate, prefix, s, track, t, talk, h, dt) {
  const a = shapes[track.from] || hands[track.from] || hands.calm;
  const b = shapes[track.to] || hands[track.to] || hands.calm;
  const { amount, swing, reach } = track;
  const value = i => mix(a[i], b[i], track.mix);
  const rest = .265 + .044 * Math.sin(t * 1.4 + s) + .134 * talk + (h?.curl || 0);
  const quiet = h?.amount || 0;
  const grip = quietShapes[h?.pose] || hands.calm;
  const home = (h?.clasp && claspGrip[h.home]) || quietShapes[h?.home] || hands.calm;
  const dock = h?.dock || 0;
  const press = quiet && ["edge","knit","cuff","laceTop","placket","twirl"].includes(h.pose) ? h.stroke : 0;
  const catchPin = quiet && ["placket","twirl","knit"].includes(h.pose) ? h.press : 0;
  const spread = mix(mix(mix(0,home[4],dock)+(h?.fan || 0)*.72,
    grip[4] + (h?.pursuit || 0)*.23, quiet), value(4), amount);
  const closeThumb = mix(home[5]+(h?.thumb||0)*.39, mix(grip[5]+.111*press,.58,catchPin), quiet);
  const tuck = mix(mix(h?.thumb||0,closeThumb,dock), value(5), amount);
  // Finger joints have different masses. Close the little finger first,
  // let the index lead an opening, and delay terminal joints a few frames.
  const lag = (j,goal,close,release) => {
    if(!h) return goal;
    const angles=h.flex ??= [];
    const v=angles[j];
    return angles[j]=v===undefined || dt===0 ? goal :
      v+(goal-v)*(1-Math.exp(-dt*(goal>v?close:release)));
  };
  // The thumb's bind pose already splays out by 47 degrees. Oppose its
  // metacarpal before curling its two phalanges over the other digits.
  const opposer=lag(12,tuck,17,24), pad=lag(13,tuck,13,21), tip=lag(14,tuck,11,15);
  // With the arm fully down the thumb falls away from the palm. Oppose
  // it as the hand turns inwards, leaving the palm free to receive a tap.
  const lift=Math.max(dock,quiet,amount);
  const free=rest*(1-lift);
  rotate(prefix+"ThumbMetacarpal", .26*free+lift*(.081+.47*opposer),
    s*(.22*free+lift*(.35+.31*opposer-.189*spread)), -s*(.34*free+mix(.2,.078+.461*opposer,lift)));
  rotate(prefix+"ThumbProximal", .12*free+lift*(.083+.05*pad),
    s*(.22*free+lift*(.15+.411*pad)), -s*(.45*free+lift*(.062+.341*pad)));
  rotate(prefix+"ThumbDistal", 0, s*(.17*free+lift*(.116+.221*tip)),
    -s*(.34*free+lift*(.04+.179*tip)));
  fingers.forEach((finger, i) => {
    const ripple = track.music ? ((track.flourish*.061+.043)*(.61+.15*i)) : track.to === "curl" ? .24 * swing * track.mix
      : track.to === "wave" || track.to === "fan" ? .09 * (1 + Math.sin(swing * 2 - i * .62))
      : track.to === "pinch" && i === 0 ? .18 * reach : 0;
    // A soft sequential closing of the digits, little finger leading.
    const wave = h ? h.ripple - .074 * (3 - i) : -1;
    const flex = ramp(wave, 0, .34) * ramp(wave, .81, .41);
    const relaxed = rest * (.74 + .131 * i) + flex * (.092 + .035 * i);
    const live=(relaxed-.24)*.86+flex*(i===0 ? .131:.02);
    const held = home[i]+mix(live, .039+.029*i, .823*(h?.braced || 0))
      + (h?.reflex||0)*(.047+.038*i);
    // Different fingertips arrive on each drummer's downstroke, while
    // the fingers over an open palm uncurl from index to little finger.
    const accent = h?.pose==="beat" ? h.stroke*(i<2?-.073+.026*i:.172)
      : h?.pose==="scale" ? (.23-.267*h.stroke)*(1+i*.07)
      : h?.pose==="punchUp" ? h.stroke*.218
      : h?.pose==="jaw" && !i ? .119*h.stroke : 0;
    const active = mix(grip[i]+accent+press*(.19-.031*i),hands.pinch[i],catchPin);
    const bend = mix(mix(mix(relaxed,held,dock),
      active+.067*flex+.045*(h?.pursuit||0)*(i-1.5),quiet), value(i)+ripple, amount);
    const peace = mix(a === hands.peace ? 1 : 0, b === hands.peace ? 1 : 0, track.mix);
    const fan = (i-1.4)*(.013+.109*spread)*(1-.7*ramp(bend,.52,1.12))
      + (i===0 ? -.13 : i===1 ? .19 : 0)*peace*amount;
    const curl=Math.max(-.015,bend), squeeze=ramp(curl,.08,.89);
    const base = lag(3*i, curl*(.86+.13*squeeze), 20+i*3.8, 29-i*3.1);
    const middle = lag(3*i+1, Math.min(1.55,curl*(1.57-.29*squeeze)), 21+i*3, 21-i*2.2);
    const end = lag(3*i+2, middle*(.45+.115*squeeze)+.016*i, 17+i*1.2, 16-i*1.32);
    // Cup the ulnar edge of the palm as the ring and little fingers close.
    rotate(prefix+finger+"Proximal", (1.4-i)*.081*squeeze, s*fan, -s*base);
    rotate(prefix+finger+"Intermediate", 0, 0, -s*middle);
    rotate(prefix+finger+"Distal", 0, 0, -s*end);
  });
}

// Read the ankle relative to the rig's root, so camera movement and any
// positioning of the whole model do not count as slippage.
function anklePosition(foot, hip, point) {
  return hip.parent.worldToLocal(foot.getWorldPosition(point));
}

export function envelope(phase) {
  return smooth(Math.max(0, Math.min(1, phase * 4, (1 - phase) * 3)));
}

export function touchEnvelope(phase, carry = 0) {
  return (carry + (1 - carry) * ramp(phase, 0, .082)) * ramp(phase, 1, .61);
}

function offsetLimit(name) {
  if (/Eye|Toes/.test(name)) return 12;
  if (/Leg|Foot|hips|spine|chest|Chest/.test(name)) return 18;
  if (/head|neck|Shoulder/.test(name)) return 30;
  if (/Arm/.test(name)) return 90;
  return 48;
}

export function bindBones(vrm) {
  const bones = new Map();
  for (const [name, { node }] of Object.entries(vrm.humanoid.normalizedHumanBones)) {
    bones.set(name, { node, limit: offsetLimit(name) });
  }
  return bones;
}

export function applyPose(d, dt, touch, touchPhase, weight, phase) {
  const t = d.elapsed;
  const { gesture, side, joints } = d.motion || {};
  const facing = d.facing;
  const blend = dt === 0 ? 1 : 1 - Math.exp(-dt * (d.touch ? 19 : 13));
  function rotate(name, x, y, z, order = "XYZ") {
    const bone = d.bones.get(name);
    if (!bone) return;
    const { node, limit } = bone;
    const offsets = joints?.[name];
    if (offsets) {
      const scale = RAD * weight;
      x += clamp(offsets[0], limit) * scale;
      y += clamp(offsets[1], limit) * scale;
      z += clamp(offsets[2], limit) * scale;
    }
    targetQ.setFromEuler(rotation.set(x * facing, y, z * facing, order));
    node.quaternion.slerp(targetQ, blend);
  }

  const { amplitude, tempo, tilt } = d.style;
  const mood = d.emotion;
  const strength = d.intensity;
  const subdued = ["sad", "hurt", "tired"].includes(mood) ? strength : 0;
  const bright = ["happy", "surprise"].includes(mood) ? strength : 0;
  const life = d.liveStarted ? updateLife(d, dt) : null;
  const focus = life?.attention ?? Number(d.listening);
  const notice=d.receipt;
  const now=d.elapsed-(notice?.when??-8);
  const inf=d.inflection;
  const music=d.dance?.w>0 ? d.dance:null;
  const dip=!inf && notice && !d.touch && !d.breathSync ?
    ramp(now,.085,.35)*ramp(now,1.16,.37)*(notice.gentle?.086:.039) : 0;
  const think = inf ? 0 : life?.thought ?? Number(d.thinking);
  const speaking = life?.speech ?? Number(d.speaking);
  // A newly loaded rig shares the room clock. Never initialize its bind pose
  // part way through a pre-live gesture left on that clock by the last rig.
  const habit = dt > 0 && !life && !d.touch && !d.breathSync && !focus && !think && !speaking && (!gesture || gesture === "still")
    ? sampleIdle(d.persona, t) : null;
  const beat = speaking * (.28 + d.mouthSmooth * .72);
  const breath = d.breathSync ? d.breathSync.level - .5 : Math.sin(t * tempo * 1.39) * .5;
  const inhale = breath * (d.breathSync ? .09 : .034);
  const lin = d.persona === "lin", nuan = d.persona === "nuan";
  const settle = (life?.weight || 0)+(inf?.shift || 0);
  const wind = life && d.air ? (d.air.draft ?? d.air.wind ?? 0) * (d.air.direction ?? 0) : 0;
  const sway = .022 * settle - .012 * wind + (lin ? -.016 + .012 * Math.sin(t * .41)
    : nuan ? .026 * Math.sin(t * .76) + .011 * Math.sin(t * 1.46 + 1.1)
    : .017 + .018 * Math.sin(t * .65) + .006 * Math.sin(t * 1.07 + 1.7));
  const action = name => gesture === name ? weight : 0;
  const hit = name => d.touch?.part === name ? touch : 0;
  const hitSide = d.touch?.side === "left" ? 1 : -1;
  const { zone, repeat = 0, action: phrase } = d.touch || {};
  const p = touchPhase;
  const accent = amplitude * (1 + .095 * repeat) * (1 - .23 * subdued);
  const body = phrase ? sampleBody(phrase, p) : null;
  const cue = key => body ? body[key] * touch * accent : 0;
  const flinch = touch * ramp(p, .27, .065) * accent;
  const follow = ramp(p, .058, .31) * touch * accent;
  const bounce = Math.sin((p - .09) * Math.PI * (nuan ? 5 : 4)) * follow;
  const shoulder = zone === "shoulder" ? follow : 0;
  const waist = zone === "waist" ? follow : 0;
  const nose = zone === "nose" ? follow : 0;
  const pat = hit("head") ? follow : 0;
  const cheek = hit("face") && zone !== "nose" ? follow : 0;
  const wave = action("wave");
  const scale = d.motion?.conversationalScale ?? 1;
  const bow = scale * action("bow") + (!phrase && zone === "chest" ? follow * (.49 + .1 * bounce) : 0);
  const cheer = action("cheer");
  const pulse = Math.sin(phase * Math.PI * 2);
  const leg = hit("leg");
  const requested = action("step") > leg ? (side === "left" ? 1 : -1) : hitSide;
  const loadTarget = action("step") + leg * ramp(p, 0, .23);
  const liftTarget = action("step") + leg * ramp(p, .115, .378) * ramp(p, .86, .57) *
    Math.min(1.15, accent * (zone === "foot" ? 1 : .84));
  // Lower a raised leg before transferring weight to it on a rapid side switch.
  const stance = d.step;
  if (!dt || Math.abs(stance.lift) < .05) stance.foot = zone === "foot";
  stance.lift = approach(stance.lift, requested * liftTarget, dt, 4.8);
  const transfer = requested * stance.lift < 0 ? 0 : requested * loadTarget;
  stance.load = approach(stance.load, transfer, dt, 4);
  const loaded = Math.abs(stance.load), lift = Math.abs(stance.lift);
  const liftSide = Math.sign(stance.lift) || requested;
  const foot = stance.foot;
  const conversational = 1 - touch;
  const line = d.delivery;
  const emphasis = line ? line.stress : beat * Math.sin(t * (lin ? 3.7 : nuan ? 4.1 : 5.2)) * conversational;
  const lean = (music?.lean||0) + (inf?.lean||0) + (d.contact?.lean || 0) + (lin ? .047 : nuan ? .103 : .078) * focus + .055 * subdued + bow * .34 + .012 * beat
    - .037*(d.focusBeat?.vertical||0) + cue("lean") + (line?.lean || 0) + (lin ? -.027 : nuan ? .018 : -.011) + (lin ? .01 : .033) * emphasis
    - .096 * flinch + .056 * pat + .07 * leg - .061 * waist + .035 * nose;
  const response=d.focusBeat;
  // Profile visibility depends on the cut of each fringe. Leave an eye
  // visible under the bob and the two long side locks while looking away.
  const company=(lin?.88:nuan?.31:.22)*(response?.together||0);
  const address=(d.contact?.amount||0)*d.camYaw*.611;
  const turn = (music?.turn||0) + (inf?.turn||0) + address + .202*company + .123*(response?.x||0) + .129*(response?.directed||0) + (side === "left" ? 1 : -1) * (wave * .1 + action("open") * .07)
    + (lin ? .113 : nuan ? -.054 : -.089) * conversational + .052 * emphasis
    + (habit ? habit.turn * habit.amount : 0)
    + (life ? life.turn * life.amount + .04 * settle : 0)
    + hitSide * (cue("turn") + hit("arm") * .104 + .095 * leg + .064 * cheek + .15 * shoulder - .142 * waist);

  if(d.contact)d.contact.aim=clamp(d.camYaw-turn,.49);

  // Counter-rotate both legs under the pelvis to keep the supporting foot planted.
  const hipRoll = sway * .45 - .008 * settle + stance.load * .061 + hitSide * (.034 * waist - .018 * cheek);
  const knee = .059 + .026 * breath + .13 * bow + .13 * cheer * (1 - pulse)
    + .113 * flinch + .077 * waist + .055 * loaded + cue("dip");
  const hip = d.bones.get("hips").node;
  const support = loaded > .01 && !joints ? d.bones.get(liftSide > 0 ? "rightFoot" : "leftFoot").node : null;
  if (support && stance.support !== support) {
    stance.anchor = anklePosition(support, hip, new Vector3());
  }
  stance.support = support;
  const shift = sway * .42 + .014 * settle - stance.load * (lin ? .062 : .053)
    - hitSide * (.022 * waist + .012 * shoulder - .009 * pat);
  const sink = .78 * (1 - Math.cos(knee / 2)) - .004 * loaded;
  hip.position.y += (d.restHips.y - sink - hip.position.y) * blend;
  hip.position.x += (d.restHips.x + facing * shift - hip.position.x) * blend;
  hip.position.z += (d.restHips.z - hip.position.z) * blend;
  rotate("hips", 0, music?.hipYaw||0, hipRoll+(music?.roll||0)*.317);
  const rock = (music?.roll||0)*.79 + hitSide * (.096 * waist - .052 * pat + .046 * flinch - .036 * cheek + cue("rock"));
  rotate("spine", lean * .39, turn * .38, sway * .5 - hipRoll * .52 + .37 * rock);
  rotate("chest", lean * .37 - inhale * .6, turn * .4 + .023 * Math.sin(t * .36), sway * .5 + .44 * rock);
  rotate("upperChest", lean * .24 - inhale * .4, turn * .22, .19 * rock);

  // If a new contact interrupts a lifted foot, lower it along its last
  // trajectory. Swapping to the default knee bend mid-air kicks it forward.
  if (lift < .05 || !dt) stance.pattern = null;
  if (leg && phrase && requested === liftSide && liftTarget > .025) {
    const next = sampleStep(phrase.body, p);
    if (next && stance.pattern) {
      for (let i = 0; i < next.length; i++) next[i] = approach(stance.pattern[i], next[i], dt, 2.8);
    }
    stance.pattern = next;
  }
  const footwork = stance.pattern;
  for (const s of [1, -1]) {
    const prefix = s === 1 ? "left" : "right";
    const local = d.touch?.side === prefix;
    const step = s === liftSide ? lift : 0;
    const toe = cheer * .07 + step * (footwork?.[2] ?? (foot ? .21 + .11 * Math.sin(p * 5 * Math.PI) : .075));
    const flex = step * (footwork?.[1] ?? (foot ? .83 : .89));
    const thigh = step * (footwork?.[0] ?? (foot ? .31 : .598));
    const counter = shift / (lin ? .845 : nuan ? .73 : .77);
    rotate(prefix + "UpperLeg", -knee / 2 - thigh, s * (.07 + .11 * step),
      s * (.035 + (footwork?.[4] ?? .102) * step) - hipRoll - counter);
    rotate(prefix + "LowerLeg", knee + flex, 0, 0);
    rotate(prefix + "Foot", -knee / 2 + toe - .37 * (flex - thigh),
      s * (.04 + (footwork?.[3] || 0) * step), -s * .035 + counter);
    rotate(prefix + "Toes", -toe - .006 * breath, 0, 0);

    // The eyes lead, then the shoulder, elbow, wrist and fingertips follow.
    const main = side === prefix;
    let pose = main || gesture === "open" || gesture === "cheer" ? gesture : null;
    if (!["wave", "heart", "open", "cheer"].includes(pose)) pose = null;
    let response;
    if (phrase) {
      response = local ? phrase.startPose : phrase.support;
    } else if (local) {
      if (zone === "hand") response = lin && repeat ? "bump" : "wave";
      if (zone === "forearm") response = "wave";
      if (zone === "hair") response = lin ? "collar" : "hair";
      if (zone === "crown") response = lin ? "collar" : nuan ? "guard" : "heart";
      if (zone === "cheek") response = lin ? "collar" : "cheek";
      if (zone === "eye" && repeat) response = "cheek";
      if (zone === "nose" && !lin) response = "guard";
      if (zone === "chest") response = "heart";
      if (zone === "waist") response = "open";
    } else if (zone === "shoulder") response = "heart";
    else if (nuan && zone === "hand" && repeat) response = "wave";
    else if (nuan && (zone === "crown" || zone === "nose")) response = "guard";
    else if (zone === "waist" && !lin) response = "guard";
    // Keep speaking and greeting with an unaffected arm. Don't restart an
    // arm from rest if a second tap reaches it halfway through a wave.
    const previous = d.touch?.[prefix];
    const initial = response && previous?.pose === response ? previous.amount : 0;
    const reacting = response && p < (phrase ? .96 : .91);
    let track = phrase && reacting ? sampleArm(phrase, local, p, previous?.amount || 0) : null;
    let amount = pose ? envelope(phase) * (response ? ramp(p, phrase ? .96 : .91, 1) : 1) : 0;
    if (reacting) {
      pose = track ? track.mix < .5 ? track.from : track.to : response;
      amount = track ? track.amount : (initial + (1 - initial) * ramp(p, .06, lin ? .39 : .32)) * ramp(p, .91, .60);
    } else if (habit?.[prefix]) {
      pose = habit[prefix];
      amount = habit.amount;
    } else if (!life && !pose && !d.touch && !gesture) {
      // While listening or thinking, give each character a habitual posture.
      // Speaking uses one short beat in a longer phrase, with rests in between.
      const lead = d.style.side === prefix;
      if (think && lead) {
        pose = lin ? "chin" : nuan ? "collar" : "temple";
        amount = .97;
      } else if (focus && (nuan || lead)) {
        pose = lin ? "low" : nuan ? "cup" : "heart";
        amount = lin ? .27 : nuan ? .84 : .89;
      } else if (speaking && (nuan || lead)) {
        const cycle = (t * tempo + (lead ? 0 : -.24)) % (lin ? 5.8 : 4.4);
        pose = lin ? "low" : nuan ? "cup" : "offer";
        amount = ramp(cycle, .15, .78) * ramp(cycle, 2.4, 1.54) * (.62 + .27 * beat);
      }
    }
    const contact=reachHand(d.contact,prefix,t);
    if(contact) {
      pose=contact.pose;
      amount=contact.amount;
    }
    if(music && !contact && !reacting && !pose && !track){
      track=music[prefix];
      amount=music.w;
    }
    const timing = reacting ? p : phase;
    const flourish = ramp(timing, .16, .35) * ramp(timing, .87, .65);
    const sweep = (timing - .24) * 2 * Math.PI * d.style.waves / .61 + (reacting && !local ? .74 : 0);
    const meet = reacting && zone === "hand";
    const victory = meet && repeat && d.persona === "cheng";
    const press = ramp(timing, .21, .39) * ramp(timing, .60, .42);
    const swing = contact ? contact.swing : track ? track.swing : Math.sin(sweep) * flourish * (lin ? .64 : nuan ? 1.08 : .87)
      * (victory ? .22 : meet && !repeat ? 1 - .94 * press : 1);
    const reach = contact ? contact.reach : track ? track.reach : meet ? (pose === "bump" ? press : repeat ? .55 : 1.9 * press)
      : reacting ? .39 * bounce : gesture ? pulse : emphasis;
    const balance = Math.min(1, (.82 - .18 * s * liftSide) * lift + (local ? .35 * shoulder : 0));
    const talk = (1 - amount) * beat * amplitude * (.43 + .38 * Math.sin(t * tempo * 2 + s * 1.5))
      * (lin ? .51 : nuan ? .86 : s < 0 ? 1 : .59);
    const h = life?.[prefix];
    const shoulderLift = h ? (.037*h.lift+.032*h.amount+.093*h.sway-s*settle*.021
      +.034*h.pursuit-.019*h.anticipate)* (1 - amount) : 0;
    const shrug = (music?.shoulder||0) + (inf?.shoulder||0) + inhale + shoulderLift + talk * .065 + amount * .077 + flinch * (local ? .134 : .055)
      + (local ? shoulder * (.235 + .047 * bounce) : 0) + cue("shrug") * (local ? 1 : .48);
    rotate(prefix + "Shoulder", 0, -s * (.04 + .07 * amount + .07 * shoulder + .81 * shoulderLift), s * shrug);
    poseArm(d, prefix, rotate, pose, amount, swing, reach, talk, balance, dt, track, h);
    const hand = victory ? "peace" : pose;
    poseDigits(rotate, prefix, s, contact?.digits || track || { from: hand, to: hand, mix: 1, amount, swing, reach }, t, talk, h, dt);
  }
  if(music && !support && !joints)lockFeet(d,music,hip);
  if (support) {
    // Correct the final millimetres left by each rig's different proportions
    // after knee flexion. Ease off the anchor as the free foot lands.
    const slip = anklePosition(support, hip, ankle).sub(stance.anchor).clampLength(0, .026);
    hip.position.addScaledVector(slip, -ramp(loaded, 0, .45));
  }

  const glance = touch * ramp(p, .68, .26);
  const gazeX = (music?.glance||0) + (inf?.x||0) + (d.contact?.look || 0) + mix((d.sight?.px ?? d.pointerNdc.x) * (.78-.44*speaking),lin ? -.54 : .59,think) * (1 - .65 * touch)
    + (response?.x||0) + (life ? life.glanceX * life.glance : 0) + (line?.x || 0)
    + hitSide * (glance * (nose ? 0 : .43) + cue("gazeX")) + .694 * d.camYaw;
  const gazeY = (music?.up||0) + (inf?.y||0) + mix((d.sight?.py ?? d.pointerNdc.y)*.7-.34*subdued, lin ? -.44 : .42,think) * (1 - .7 * touch)
    + (response?.y||0) + (life ? life.glanceY * life.glance : 0) + (line?.y || 0)
    + (habit ? habit.glance * habit.gaze : 0)
    - .49 * leg - .15 * shoulder + cue("gazeY");
  const lowered = d.delivery?.soft ? .058 : .1;
  const pitch = (music?.nod||0) + (inf?.nod||0) + .032*(d.contact?.grip||0) + dip + .021 * Math.sin(t * .68) + lowered * subdued - .06 * bright
    + focus * (.025 + .014 * Math.sin(t * (lin ? 1.4 : 2.2)) + (life?.nod||0)*.133) + beat * .061 - .064 * think
    + cue("pitch") + .069 * emphasis - .046*(line?.lift||0) + (lin ? .042 : nuan ? .012 : -.028)
    + .23 * scale * action("nod") * (.56 + .44 * Math.sin(phase * Math.PI * 3))
    + .16 * bow + pat * (.152 + .058 * bounce) + leg * .297 - .107 * flinch
    + .112 * nose + .058 * bounce - .11 * gazeY - .13*(response?.vertical||0);
  const yaw = (music?.yaw||0) + .26*address + .187*company + (lin?.253:nuan?.208:.139)*(response?.directed||0) + .032 * Math.sin(t * .47) + .198 * gazeX + .107*d.camYaw*conversational + .25 * action("shake") * Math.sin(phase * Math.PI * 4)
    + hitSide * (.102 * cheek + .183 * leg + .185 * shoulder - .12 * waist + .066 * pat + cue("yaw"))
    - (lin ? .096 : nuan ? -.045 : -.068) * conversational;
  const roll = (music?.roll||0) + (inf?.roll||0) + (d.contact?.tilt||0) + (response?.tilt||0) + .023 * Math.sin(t * .36) + tilt + .11 * think + .066 * wave
    + (life ? life.tilt * life.amount - settle * .029 + .022 * wind : 0)
    + (habit ? habit.tilt * habit.amount : 0)
    + (line?.tilt || 0) + (d.expression === "blush" ? .12 * strength : 0)
    + hitSide * cue("tilt") + (nuan ? -.073 : lin ? .029 : -.025) * focus + (nuan ? .059 : -.022) * emphasis
    + hitSide * (.081 * flinch - .185 * pat - .13 * cheek - .08 * shoulder + .08 * waist - .05 * hit("arm"));
  rotate("neck", pitch * .34, yaw * .36, roll * .34);
  rotate("head", pitch * .66, yaw * .64, roll * .66);
  const eyePitch=-.17*(gazeY+(response?.eyesY||0)-(response?.y||0)+(d.sight?.y||0))+.055*hit("leg");
  const eyeYaw=.253*(gazeX+(response?.eyesX||0)-(response?.x||0)+(d.sight?.x||0))
    -.41*(turn-address)-.023*d.camYaw+.187*(response?.directed||0)+.122*company;
  // Ease into the optical limits of these shallow anime eye sockets. At
  // oblique angles the far iris would otherwise rotate under the eyelid.
  const irisRange=lin?.188:nuan?.189:.196;
  // Lin stands at a slight angle, with his head already turned back.
  // Leave that part of the counter-turn to the neck. A small difference
  // in optical axis keeps the two pupils centred in the narrower lids.
  const neutralYaw=eyeYaw+(lin?.036*conversational:0);
  for (const eye of ["leftEye", "rightEye"]) {
    const axis=lin?(eye==="leftEye"?.035:-.035):0;
    rotate(eye,.155*Math.tanh(eyePitch/.149),irisRange*Math.tanh((neutralYaw+axis)/irisRange),0);
  }
}
