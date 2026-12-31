import { facialMotion } from "./vrm-correctives.js";
import { updateActing } from "./vrm-performance.js";
import { intentFace } from "./vrm-intent.js";
import { lineFace } from "./vrm-direction.js";
// VRoid 0.x stores names on individual primitives. Indices differ even between
// models exported by the same tool. Bind by name once and write after vrm.update.
export function bindFace(gltf) {
  const channels = new Map();
  gltf.scene.traverse(mesh => {
    const weights = mesh.morphTargetInfluences;
    if (!weights) return;
    const ref = gltf.parser.associations.get(mesh);
    const def = gltf.parser.json.meshes[ref?.meshes];
    const names = def?.primitives[ref?.primitives]?.extras?.targetNames ?? def?.extras?.targetNames;
    if (!names) return;
    names.forEach((name, i) => {
      const key = name.endsWith("_EyeExtra_On") ? "EYE_EXTRA" : name.split("_Fcl_").pop().toUpperCase();
      if (!channels.has(key)) channels.set(key, []);
      channels.get(key).push({ weights, i });
    });
  });
  return channels;
}

// The supplied models have no cheek-color morph. Compute a soft mask in
// bind space so the tint stays on the skinned face under turns and expressions.
export function bindBlush(vrm, eyeY) {
  const amount = { value: 0, side: { value: 0 } };
  const materials = new Set();
  vrm.scene.traverse(obj => {
    if (!obj.isMesh) return;
    for (const mat of [obj.material].flat()) {
      if (!mat.isOutline && /Face_\d+_SKIN/i.test(mat.name)) materials.add(mat);
    }
  });
  for (const mat of materials) {
    const key = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => key() + ",cheeks";
    const before = mat.onBeforeCompile;
    mat.onBeforeCompile = function(shader, renderer) {
      before.call(this, shader, renderer);
      shader.uniforms.cheekTint = amount;
      shader.uniforms.cheekSide = amount.side;
      shader.uniforms.cheekY = { value: eyeY - .025 };
      shader.vertexShader = "varying vec3 restFace;\n" + shader.vertexShader.replace(
        /void main\s*\(\s*\)\s*\{/, "$&\n restFace = position;"
      );
      shader.fragmentShader = "varying vec3 restFace; uniform float cheekTint, cheekSide, cheekY;\n" +
        shader.fragmentShader.replace(/postCorrection\(\);(?=\s*}\s*$)/, `
          vec2 delta = vec2(abs(restFace.x) - .046, restFace.y - cheekY) / vec2(.028, .014);
          float blush = cheekTint * exp(-dot(delta, delta)) * smoothstep(.01,.06,-restFace.z);
          blush *= 1. - .68 * max(0., -sign(restFace.x) * cheekSide);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1., .105, .12), .46 * blush);
          postCorrection();`);
    };
  }
  return amount;
}

const clamp = n => Math.max(0, Math.min(1, n));
const expressions = {
  neutral: { MTH_NATURAL: .4, MTH_NEUTRAL: .4 },
  happy: { BRW_JOY: .61, EYE_JOY: .254, EYE_FUN: .239, MTH_JOY: .274, MTH_UP: .452 },
  warm: { BRW_FUN: .436, EYE_FUN: .433, MTH_FUN: .232, MTH_UP: .436 },
  sad: { BRW_SORROW: .781, EYE_SORROW: .688, EYE_CLOSE: .084, MTH_SORROW: .041, MTH_DOWN: .185 },
  angry: { BRW_ANGRY: 1, EYE_ANGRY: .84, MTH_ANGRY: .86 },
  worry: { BRW_SORROW: .78, EYE_SORROW: .377, EYE_SURPRISED: .25, MTH_DOWN: .28, MTH_O: .052 },
  blush: { BRW_SORROW: .6, EYE_JOY: .5, MTH_UP: .82, MTH_FUN: .22 },
  surprise: { BRW_SURPRISED: .98, EYE_SURPRISED: .96, MTH_SURPRISED: .9 },
  tired: { BRW_SORROW: .56, EYE_CLOSE: .53, MTH_DOWN: .36, MTH_A: .1 },
};

// A short reflex leads the expression. Keep the smile for a beat after the
// eyelids reopen, with a longer, warmer response on Nuan and a dry one on Lin.
const reactions = {
  cheng: { brow: .83, smile: .82, joy: .13, hold: .32, tint: .76 },
  nuan:  { brow: .57, smile: 1,   joy: .43, hold: .42, tint: .9 },
  lin:   { brow: .44, smile: .56, joy: .04, hold: .25, tint: .48 },
};

function rise(from, to, t) {
  const x = clamp((t - from) / (to - from));
  return x * x * (3 - 2 * x);
}

// The short tactile reflex is independent of the later expression. A wink,
// a thoughtful pause and a laugh can all begin with the same eye contact.
function phraseFace(d, add, touch, phase, smile, style) {
  const { action, side, zone, part } = d.touch;
  const cheek = part === "face", head = part === "head";
  const localLid = side === "left" ? "EYE_CLOSE_L" : "EYE_CLOSE_R";
  const reflex = touch * (1 - rise(.1, .27, phase));
  const active = touch * rise(.12, .32, phase);
  const end = rise(.36, .67, phase);
  const lin = action.persona === "lin", nuan = action.persona === "nuan";
  if (cheek || head) {
    add(head ? "EYE_JOY" : zone === "nose" ? "EYE_CLOSE" : localLid, reflex);
    if (zone === "nose") add("MTH_O", .37 * reflex);
  } else {
    add("EYE_SURPRISED", .48 * reflex);
    add("MTH_O", .21 * reflex);
  }
  add("BRW_SURPRISED", style.brow * reflex * .78);
  let tint = cheek || head ? style.tint : 0;
  switch (action.face) {
    case "wink":
      add(localLid, active * (1 - rise(.46, .66, phase)));
      add("BRW_FUN", smile * .78);
      add("MTH_UP", smile * .94);
      add("EYE_FUN", end * smile * .48);
      break;
    case "rest":
      add("EYE_CLOSE", active * (lin ? .68 : .94) * (1 - end));
      add("BRW_JOY", .46 * smile);
      add("MTH_FUN", .69 * smile);
      add("EYE_FUN", .41 * end * smile);
      break;
    case "joy":
      add("EYE_JOY", smile * (nuan ? .94 : .71) * (1 - .42 * end));
      add("BRW_JOY", .86 * smile);
      add("MTH_JOY", smile * (nuan ? .7 : .49) * (1 - end));
      add("MTH_FUN", smile * (.27 + .37 * end));
      tint = Math.max(tint, .44);
      break;
    case "shy":
      add("BRW_SORROW", .64 * active * (1 - end));
      add("EYE_JOY", .76 * active * (1 - end));
      add("EYE_FUN", .4 * end * smile);
      add("MTH_UP", .88 * smile);
      tint = lin ? .62 : 1;
      break;
    case "puff":
      add("BRW_ANGRY", .71 * active * (1 - end));
      add("EYE_ANGRY", .43 * active * (1 - end));
      add("MTH_U", .64 * active * (1 - end));
      add("MTH_FUN", .93 * smile * end);
      add("EYE_FUN", .53 * smile * end);
      break;
    case "think":
      add("BRW_SORROW", .5 * active);
      add("EYE_CLOSE", .21 * active);
      add("MTH_U", .28 * active * (1 - end));
      add("MTH_UP", .78 * smile * end);
      break;
    case "aha":
      add("BRW_SURPRISED", .8 * active * (1 - end));
      add("EYE_SURPRISED", .67 * active * (1 - end));
      add("MTH_O", .46 * active * (1 - end));
      add("MTH_UP", .9 * end * smile);
      break;
    case "smile":
    case "soft":
      add("BRW_FUN", .62 * smile);
      add("EYE_FUN", smile * (nuan ? .85 : .61));
      add("MTH_UP", .65 * smile);
      add("MTH_FUN", smile * (action.face === "soft" ? .23 : .49));
      if (action.face === "soft") add("EYE_JOY", .32 * active * (1 - end));
      break;
  }
  if (d.blinkTimer >= 0 && (reflex > .02 || (action.face === "wink" && end < 1))) {
    d.blinkTimer = Math.max(.62, d.blinkTimer);
  }
  return active * tint;
}

function touchFace(d, face, add, touch, phase) {
  const { part, side, zone, repeat = 0 } = d.touch;
  const style = reactions[d.persona] || reactions.cheng;
  const head = part === "head";
  const cheek = part === "face";
  const nose = zone === "nose";
  const gentle = head || part === "torso";
  const reflex = 1 - rise(.11, .36, phase);
  const soften = rise(.07, .32, phase);
  const hold = style.hold + .04 * repeat;
  const subdued = ["sad", "hurt", "tired", "anxious"].includes(d.emotion) ? d.intensity : 0;
  const smile = touch * (gentle || cheek ? 1 : .84) * (1 - .48 * subdued)
    * (.16 + .84 * soften) * Math.min(1, style.smile + .08 * repeat);

  // Let the Agent's mood show through body gestures, but leave the eyelids
  // their full range for a wink. Audio gets its own reserved budget below.
  for (const name in face) {
    const override = name.startsWith("EYE_") || name.startsWith("ALL_") ? 1 : .88;
    face[name] *= 1 - touch * override * (head || cheek ? 1 : .74);
  }
  if (d.touch.action) return phraseFace(d, add, touch, phase, smile, style);
  if (head || cheek) {
    const release = nose ? .18 : zone === "eye" ? .22 : hold + (head ? .1 : 0);
    const shut = touch * (1 - rise(release, release + .19, phase));
    const lid = head ? "EYE_JOY" : nose ? "EYE_CLOSE" : side === "left" ? "EYE_CLOSE_L" : "EYE_CLOSE_R";
    add(lid, shut);
    add("EYE_FUN", (touch - shut) * style.smile * .53);
    if (nose) add("MTH_O", .43 * reflex * touch);
    // Avoid turning a one-sided wink into a random bilateral blink.
    if (d.blinkTimer >= 0 && shut > .02) d.blinkTimer = Math.max(1.1, d.blinkTimer);
  } else {
    const startle = zone === "shoulder" || zone === "foot" ? .8 : gentle ? .2 : .46;
    add("EYE_SURPRISED", startle * reflex * touch);
    add("MTH_O", startle * .5 * reflex * touch);
    add("EYE_FUN", smile * (zone === "hand" ? .83 : .54));
  }
  add("BRW_SURPRISED", style.brow * (gentle ? .32 : 1) * reflex * touch);
  add(gentle ? "BRW_JOY" : "BRW_FUN", .65 * smile);
  const laugh = style.joy * (zone === "hand" || cheek ? 1 : .52)
    * (1 - rise(.39, .65, phase));
  add("MTH_JOY", smile * laugh);
  add(gentle ? "MTH_FUN" : "MTH_UP", smile * (1 - laugh));
  return (head || cheek) ? touch * rise(.01, .26, phase) * Math.min(1, style.tint + .07 * repeat) : 0;
}

// Fixations have separate intervals and settling times. The eyes move quickly,
// while the return of the lids, mouth and brows trails the glance.
export function updateAttention(d,dt) {
  if(!d.liveStarted) return;
  const s = d.sight ??= { x:0,y:0,px:0,py:0,tx:0,ty:0,next:0,beat:0,until:0,tension:0,focus:0 };
  const t=d.elapsed, active=d.touch || d.motion || d.breathSync;
  if(t>=s.next){
    const glance = !s.away && Math.random() < (d.listening ? .08 : .26);
    const r = glance ? .108 : .038;
    s.away = glance;
    s.tx = (Math.random()-.5)*2*r;
    s.ty = (Math.random()-.56)*1.65*r;
    s.next = t + (.32 + Math.random()*(glance ? .55 : 1.38))/d.style.tempo;
  }
  const quiet = d.environment.reduced ? .45 : 1;
  const amount = active ? 0 : quiet*(1-.75*(d.life?.glance || 0));
  // Look back at the viewer when the pointer is parked off to the side.
  const track = (1-rise(.46,1.8,t-(d.lastPointerMove??-10))) * (d.listening ? .29 : 1);
  const settle = 1-Math.exp(-dt*(track>.5 ? 13 : 5));
  // Shared attention is short-lived. Speech and a fresh touch take priority.
  const share=d.focusBeat?.peek||0;
  s.px+=((1-share)*d.pointerNdc.x*track-s.px)*settle;
  s.py+=((1-share)*d.pointerNdc.y*track-s.py)*settle;
  const k = 1-Math.exp(-dt*39);
  s.x += (s.tx*amount-s.x)*k;
  s.y += (s.ty*amount-s.y)*k;
  const state = d.listening ? "listen" : d.thinking ? "think" : d.speaking ? "talk" : "rest";
  if(t>s.until || s.state!==state) {
    s.state = state;
    s.beat = t;
    // Reactions come in phrases. Let the gaze settle before the smile,
    // and ease off the brows while the mouth is still moving.
    const chance = Math.random();
    s.phrase = state === "think" ? "consider"
      : state === "listen" ? (chance < .54 ? "consider" : "answer")
      : chance < .23 ? "wonder" : chance < (d.persona==="lin"?.54:.34) ? "settle" : "answer";
    s.side = Math.random()>.5 ? "L" : "R";
    s.duration = (.9+Math.random()*1.6)/d.style.tempo;
    s.until = t+s.duration+Math.random()*2.65;
    s.tension = (.47+Math.random()*.53)*(state==="listen" ? 1 : .84);
  }
  const q=(t-s.beat)/s.duration;
  s.smile=rise(.11,.39,q)*(1-rise(.58,1.16,q))*s.tension*quiet;
  s.focus=rise(0,.24,q)*(1-rise(.37,1,q))*s.tension*quiet;
}

function subduedFace(d) {
  return d.quietCompany || d.steadyUntil>d.elapsed || d.receipt?.gentle || d.intent?.soft || d.delivery?.soft || ["tired","sad","angry","worry"].includes(d.expression);
}

function restingFace(d,add){
  const s=d.sight;
  if(!s || d.touch || d.breathSync || d.motion?.face) return;
  const lin=d.persona==="lin", nuan=d.persona==="nuan";
  const low=subduedFace(d);
  const breath=.5+.5*Math.sin(d.elapsed*d.style.tempo*1.39);
  const glance=d.life?.glance || 0, effort=d.life?.amount || 0;
  const down=glance*Math.max(0,-(d.life?.glanceY || 0));
  add("EYE_CLOSE",.027*(1-breath) + .31*down + .039*effort);
  add("BRW_SURPRISED",(.075+.12*Number(d.listening))*s.focus+.06*glance);
  add(low || d.thinking ? "BRW_SORROW" : "BRW_FUN",.081*breath+.085*effort);
  if(d.focusBeat && !low && !d.motion && !d.speaking && !d.listening && !d.thinking) {
    const {joy,wonder,close}=d.focusBeat;
    add("BRW_SURPRISED",wonder*.38);
    add("EYE_SURPRISED",wonder*.18);
    add("EYE_CLOSE",close);
    add("MTH_UP",joy*.4);
    add("EYE_FUN",joy*.28);
    add("MTH_JOY",joy*(nuan?.28:lin?.073:.14));
  }
  if (!low && !d.motion && !d.speaking && !d.thinking && !d.listening) {
    const beat=s.smile*(1-.82*glance), lead=s.focus;
    if (s.phrase==="answer") {
      add("EYE_JOY_"+s.side,beat*(lin?.044:.105));
      add("EYE_FUN",beat*.133);
      add("BRW_JOY",lead*.24);
      add("MTH_FUN",beat*(nuan?.19:lin?.06:.116));
      add("MTH_UP",.117*beat);
    } else if (s.phrase==="wonder") {
      add("EYE_SURPRISED",.182*lead);
      add("BRW_SURPRISED",.34*lead);
      add("MTH_O",beat*(lin?.066:.133));
    } else {
      add("EYE_CLOSE",.124*beat);
      add("BRW_SORROW",.175*lead);
      add("MTH_NATURAL",.24*beat);
    }
  }
  if (d.listening && s.phrase==="consider") {
    add("BRW_SORROW",.29*s.focus);
    add("MTH_DOWN",.14*s.smile);
    add("EYE_CLOSE",.11*s.smile);
  }
  if(!low && !d.thinking) {
    const smile = s.focus*(1-glance)*(lin ? .54 : nuan ? 1.12 : .87);
    add("EYE_FUN",.14*smile);
    add("MTH_UP",.22*smile);
    add("MTH_FUN",.046*(1-breath));
  }
  if(!d.speaking) {
    if(!low) add("MTH_UP",.046*breath);
    add("MTH_U", down*.017);
    if(!low) add(lin?"MTH_CLOSE":"MTH_NEUTRAL",lin?.19:.112);
  }
}

export function applyFace(driver, dt, touch, phase, motionWeight) {
  const d = driver;
  const face = { ...expressions[d.expression] };
  for (const name in face) face[name] *= d.intensity;
  // Neutral rests and voiceless stops need a closed mouth, even over
  // a bright expression. Leave the brows and cheeks independently active.
  if (d.delivery && !d.touch && !d.breathSync) {
    const release = d.delivery.delight || 0;
    if (d.expression === "surprise") {
      face.MTH_SURPRISED *= .528 * (1 - release);
      face.EYE_SURPRISED *= .722 * (1 - .879 * release);
      face.BRW_SURPRISED *= .921 * (1 - .814 * release);
    }
    if (d.delivery.audible && face.MTH_JOY) {
      face.MTH_UP = (face.MTH_UP || 0) + .61 * face.MTH_JOY;
      face.MTH_JOY *= .14;
    }
  }
  const add = (key, amount) => { face[key] = (face[key] || 0) + amount; };
  restingFace(d,add);
  lineFace(d,add);
  intentFace(d,add);
  if(d.dance && !d.touch && !d.receipt && !d.contact && !d.breathSync) {
    const r=d.dance;
    add("MTH_UP",r.smile);
    add("EYE_CLOSE",r.shut);
    add("EYE_JOY",r.joy);
    add("EYE_FUN",.41*r.smile);
    add("BRW_JOY",.69*r.joy+.37*r.smile);
    add("BRW_SURPRISED",r.w*r.drive*.131);
  }
  if(d.contact) {
    const c=d.contact;
    add("EYE_CLOSE",c.eyes);
    add("BRW_SORROW",c.gentle?.218*c.grip:0);
    if(!subduedFace(d)) {
      add("MTH_UP",.51*c.joy);
      add("EYE_FUN",.289*c.joy);
      add("BRW_JOY",.4*c.joy);
    }
  }
  const calm = d.breathSync;
  if (calm) {
    add("EYE_CLOSE", calm.phase === "exhale" ? .68 * (1 - calm.level) : .12);
    add("MTH_UP", .18);
  }
  const lin = d.persona === "lin", nuan = d.persona === "nuan";
  if (d.expression==="warm" && !subduedFace(d) && !d.speaking && !d.touch){
    if(lin) add("MTH_UP",.116);
    if(nuan) add("MTH_UP",.068);
    add("EYE_FUN",lin?.096:.105);
  }
  if (d.receipt && !d.touch && !d.speaking) {
    const soft=d.receipt.gentle;
    add("BRW_SORROW",soft?.253:.036);
    add("EYE_CLOSE",soft?.093:.018);
    if(d.receipt.attention==="bright")add("BRW_SURPRISED",.39);
  }
  if (d.listening) {
    add("MTH_UP", subduedFace(d) ? .009 : .134);
    if (subduedFace(d)) add("BRW_SORROW", .158);
    else if (lin) add("BRW_SORROW", .29);
    else if (nuan) add("EYE_FUN", .32);
    else add("BRW_SURPRISED", .29);
  }
  if (d.thinking && !d.inflection) {
    add("BRW_SORROW", lin ? .39 : .26);
    add("EYE_CLOSE", lin ? .23 : .07);
    add("MTH_U", nuan ? .26 : .13);
  }
  if (d.speaking) {
    if (subduedFace(d)) add("BRW_SORROW",.138*d.mouthSmooth);
    else if (lin && d.delivery?.smile) add("BRW_FUN", .13*d.mouthSmooth);
    else add(lin ? "BRW_SORROW" : nuan ? "BRW_JOY" : "BRW_SURPRISED", .28 * d.mouthSmooth);
  }
  if (d.motion?.gesture === "cheer") add("EYE_JOY", motionWeight * .4);
  // A requested wink needs the full eyelid range even over an existing smile.
  // Fade the authored region only, preserving the Agent's other facial cues.
  const overrides = d.motion?.face;
  if (overrides) {
    const regions = new Set(Object.keys(overrides).filter(key => d.channels.has(key))
      .map(key => key.split("_")[0]));
    for (const key in face) {
      if (regions.has(key.split("_")[0])) face[key] *= 1 - motionWeight;
    }
    for (const [key, value] of Object.entries(overrides)) add(key, value * motionWeight);
  }
  const cheekTouch = d.touch ? touchFace(d, face, add, touch, phase) : 0;

  d.blinkTimer -= dt;
  // Rapid close, brief contact and a slower opening. Shorter second blink.
  const span = d.doubleBlink ? .171 : lin ? .248 : nuan ? .198 : .221;
  if (d.blinkTimer < -span) {
    d.doubleBlink = !d.doubleBlink && Math.random() < .14;
    d.blinkTimer = d.doubleBlink ? .13 : (2.04 + Math.random() * 3.85)/d.style.tempo;
  }
  const lid = -d.blinkTimer/span;
  const blink = rise(0,.315,lid)*(1-rise(.399,1,lid));
  d.mouthSmooth += (d.mouthEnergy - d.mouthSmooth) *
    (1 - Math.exp(-dt * (d.mouthEnergy > d.mouthSmooth ? 33 : d.mouthEnergy < .06 ? 27 : 18)));
  const v = Math.max(0,Math.min(1,d.mouthSmooth));
  d.vowelPhase += dt * (9 + 5 * v);
  const p = d.vowelPhase;
  const vowels = {
    MTH_A: .48 + .3 * Math.sin(p),
    MTH_I: .32 * Math.max(0, Math.cos(p * 1.15)),
    MTH_U: .39 * Math.max(0, -Math.sin(p * .65)),
    MTH_E: .28 * Math.max(0, Math.sin(p * .9 + 2.6)),
    MTH_O: .53 * Math.max(0, Math.sin(p * .72 + 1.4)),
  };
  if (d.viseme) {
    const shape = d.mouthShape ||= [...d.viseme];
    const gains = [.873, .84, .898, .827, .894];
    const smoothing = 1 - Math.exp(-dt * 29);
    Object.keys(vowels).forEach((key, i) => {
      shape[i] += (d.viseme[i] - shape[i]) * smoothing;
      vowels[key] = gains[i] * shape[i];
    });
  } else {
    d.mouthShape = null;
  }
  const total = Math.max(1, Object.values(vowels).reduce((a, b) => a + b));
  const smooth = 1 - Math.exp(-dt * (d.touch ? 22 : 8));
  const blush = d.expression === "blush" ? d.intensity : 0;
  const flushing = d.sight?.phrase==="answer" && !d.motion && !d.touch && ["happy","warm"].includes(d.expression)
    ? d.sight.smile * (lin ? .071 : .164) : 0;
  const tint = Math.max(blush, cheekTouch, flushing);
  d.blush.value += (tint - d.blush.value) * (1 - Math.exp(-dt * (tint > d.blush.value ? 13 : 5)));
  // VRM 0.x stores the avatar's left cheek at negative X in bind space.
  const local = d.touch?.part === "face" && d.touch.zone !== "nose";
  const side = local && cheekTouch > blush ? (d.touch.side === "left" ? -1 : 1) : 0;
  d.blush.side.value += (side - d.blush.side.value) * smooth;
  const groups = { EYE: 0, MTH: 0, BRW: 0, ALL: 0 };
  for (const key of d.channels.keys()) {
    const previous = d.faceWeights[key] || 0;
    const weight = previous + (clamp(face[key] || 0) - previous) * smooth;
    d.faceWeights[key] = weight;
    const group = key.split("_")[0];
    if (group in groups && key !== "EYE_CLOSE_R" && key !== "EYE_CLOSE_L") groups[group] += weight;
  }
  facialMotion(d,dt);
  groups.EYE += Math.max(d.faceWeights.EYE_CLOSE_R ?? 0, d.faceWeights.EYE_CLOSE_L ?? 0);
  // Reserve eyelid travel for blinks and mouth travel for the current audio frame.
  for (const [key, binds] of d.channels) {
    const group = key.split("_")[0];
    let weight = d.faceWeights[key] / Math.max(1, groups[group] || 0);
    if (["EYE", "MTH", "BRW"].includes(group)) weight *= 1 - clamp(groups.ALL);
    if (group === "EYE") weight = weight * (1 - blink) + (key === "EYE_CLOSE" ? blink : 0);
    if (group === "MTH") weight = weight * (1 - v) + v * (vowels[key] || 0) / total;
    if (group === "ALL") weight *= (1 - v) * (1 - blink);
    for (const { weights, i } of binds) weights[i] = weight;
  }
  updateActing(d,dt,blink);
}
