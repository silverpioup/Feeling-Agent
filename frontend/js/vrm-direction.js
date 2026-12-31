// A line has an onset (eyes), a hold (brow and body) and a release. The
// response reacts to the stress in the recorded speech rather than an LFO.
const intent = {
  // gaze x, gaze y, inclination, head tilt, hand pose, emphasis
  "倾听": [0, .014, .049, -.024, "wait", .39],
  "心疼": [-.096, -.225, .071, -.07, "wait", .24],
  "担心": [.044, -.098, .072, .027, "attend", .35],
  "轻声": [0, -.087, .04, .05, "attend", .19],
  "安慰": [.021, -.064, .055, -.051, "wait", .31],
  "认真": [-.18, .048, -.012, -.025, "explain", .68],
  "好奇": [.096, .084, .044, .125, "answer", .59],
  "坚定": [.018, .018, .048, -.019, "answer", .83],
  "不平": [.056, .088, .03, -.047, "answer", .66],
  "歉意": [-.172, -.32, .06, .047, "wait", .25],
  "释然": [.141, -.11, -.037, -.052, "quiet", .38],
  "会心": [0, -.046, .019, .055, "quiet", .57],
  "打趣": [-.216, .071, -.044, .094, "share", .73],
  "惊喜": [0, .152, -.044, -.099, "share", .85],
  "高兴": [.086, .088, .023, .091, "share", .89],
  "招呼": [.05, 0, .02, .026, "quiet", .57],
};
const ease = n => (n = Math.min(1,Math.max(n,0)), n*n*(3-2*n));

export function directLine(d, cue, audible) {
  if (!d.vrm) return;
  const lin = d.persona==="lin", nuan=d.persona==="nuan";
  const traits = intent[cue.tone] || intent["倾听"];
  const previous = d.delivery;
  const soft = ["心疼","担心","轻声","歉意","不平"].includes(cue.tone) || cue.rest || cue.care;
  d.setEmotion(cue.emotion, cue.intensity, cue.expression);
  d.delivery = {
    tone:cue.tone, index:cue.index, start:d.elapsed, traits, audible,
    end:audible ? Infinity : d.elapsed + cue.read_ms * .001,
    side:lin ? -1 : 1, amount: lin ? .68 : nuan ? 1.05 : .93, soft,
    level:cue.intensity, calm:!!cue.rest, pose:traits[4],
    // The smile on the second half of “really? … you got it” should
    // settle slowly. Only carry it within the same upbeat turn.
    afterJoy: !!(cue.index && !soft && ["惊喜","高兴"].includes(previous?.tone)),
    smile:0,
    x:previous?.x || 0, y:previous?.y || 0, tilt:previous?.tilt || 0,
    lean:previous?.lean || 0, blink:0, stress:0, breath:0, envelope:0,
    lastPulse:-10, lastVoice:d.elapsed, pulseAt:-10,
    register:previous?.register || 0, contour:previous?.contour || 0, lift:0,
  };
  if(cue.ornament && !d.touch && !d.breathSync)d.requestDetail();
  else if (!d.touch && !d.breathSync && cue.motion && !d.life?.detail && !d.life?.requested) {
    const active = cue.motion.gesture !== "still";
    // Do not jerk the hand away if the next soft phrase overlaps its release.
    if (active || !d.motion || d.motion.gesture === "still") {
      // Pin amplitude to this gesture. The next line can start before
      // the hands and spine finish returning to their resting position.
      const close = d.framing === "close";
      const scale = cue.motion.gesture === "bow" && cue.tone === "歉意"
        ? (close ? .255 : d.framing === "portrait" ? .46 : .63)
        : cue.motion.gesture === "nod" && soft ? (close ? .49 : .63) : 1;
      d.perform({...cue.motion, conversationalScale: scale});
    }
  }
  if (cue.index && d.blinkTimer > .76 && ["释然","心疼","会心","歉意"].includes(cue.tone)) {
    d.blinkTimer = lin ? .12 : .048;
  }
}

export function updateDelivery(d,dt) {
  const p=d.delivery;
  if (!p) return;
  const age=d.elapsed-p.start;
  // The eyebrows lead the intake of breath. By the next syllable the
  // surprise has become a smile. The jaw must be free between syllables.
  if (p.tone === "惊喜") {
    p.delight = ease((age - .117) / (d.persona === "lin" ? .622 : .461));
  }
  if (p.tone==="会心" && !p.soft && d.expression==="warm") {
    const lin=d.persona==="lin";
    const linger=p.afterJoy ? .52*(1-ease((age-.13)/1.69)) : 0;
    const settle=1-ease((d.elapsed-p.end-.31)/1.46);
    // Lin's slightly late, one-sided smile reads through the glasses.
    const arrive=ease((age-(lin?.11:.02))/(lin?.47:.33));
    p.smile=Math.max(linger,(lin?.38:.22)*arrive)*settle;
  } else p.smile=0;
  const loudness=p.audible ? d.mouthEnergy : .48*ease(age*4);
  if (p.audible && !d.speaking && age>.18) p.end=Math.min(p.end,d.elapsed);
  if (loudness>.14) p.lastVoice=d.elapsed;
  const after=Math.max(0,d.elapsed-p.end);
  const local=1-ease((after-.24)/1.78);
  const decay=1-ease((after-.45)/(p.soft ? 5.5 : 3.7));
  const presence=local*(d.touch || d.breathSync ? 0 : 1)*p.amount;
  if (after>0 && !d.touch) d.intensity = p.level*(.11+.89*decay);
  if (after>6) {
    d.delivery=null;
    d.setEmotion(p.soft?"calm":"warm",p.soft?.36:.33, p.soft?"neutral":"warm");
    d.onSettle?.();
    return;
  }
  const [gx,gy,lean,tilt,,scale]=p.traits;
  // Follow changes within each speaker's register. The slow baseline
  // adapts to the voice, the head follows the phrase across several syllables.
  // Reject octave errors. Low notes never change the emotional intention.
  let pitch=0;
  if(p.audible && d.hz && loudness>.115) {
    const note=12*Math.log2(d.hz);
    if(!p.register)p.register=note;
    const distance=note-p.register;
    if(Math.abs(distance)<10.3) {
      p.register += distance*(1-Math.exp(-dt*.86));
      pitch=Math.max(-1,Math.min(1,distance/5.3));
    } else {
      p.register+=Math.sign(distance)*dt*3.24;
    }
  }
  p.contour+=(pitch-p.contour)*(1-Math.exp(-dt*(pitch?9.3:5.8)));
  p.lift=presence*p.contour*(p.soft?.53:.92);
  const beat=loudness-p.envelope;
  p.envelope += beat*(1-Math.exp(-dt*6.3));
  if (beat>.23 && d.elapsed-p.lastPulse>.53 && age>.075) {
    p.lastPulse=d.elapsed;
    p.pulseAt=d.elapsed+.043;
    p.amplitude=Math.min(1,beat*1.56);
  }
  const t=d.elapsed-p.pulseAt;
  const pulse=ease(t/.128)*(1-ease((t-.13)/.28));
  p.stress=presence*scale*pulse*(p.amplitude||0);
  const glance=ease(age/.09)*(1-ease((age-.22)/.62));
  const hold=ease(age/.41)*(1-.22*ease((d.elapsed-p.lastVoice-.36)/.5));
  const eye=1-Math.exp(-dt*29), shoulder=1-Math.exp(-dt*5.5);
  p.x+=(gx*presence*glance*p.side-p.x)*eye;
  p.y+=(gy*presence*glance-p.y)*eye;
  p.tilt+=(tilt*presence*hold*p.side-p.tilt)*shoulder;
  p.lean+=(lean*presence*hold-p.lean)*shoulder;
  p.breath=presence*ease((d.elapsed-p.lastVoice-.18)/.37);
}

export function lineFace(d, add) {
  const p=d.delivery;
  if(!p || d.touch || d.breathSync) return;
  const pulse=p.stress;
  const rise=Math.max(0,p.lift), fall=Math.max(0,-p.lift);
  add("BRW_SURPRISED",pulse*.27+rise*.197);
  add("EYE_SURPRISED",rise*.074);
  add("EYE_CLOSE",fall*.097);
  if (p.soft) add("BRW_SORROW",.113*fall);
  add("EYE_CLOSE",p.breath*.067);
  if (p.soft) {
    const regret=p.tone==="歉意", sympathetic=p.tone==="心疼";
    const age=d.elapsed-p.start, easeOut=1-ease((d.elapsed-p.end-.14)/2.25);
    const weight=easeOut*ease(age/.26);
    add("BRW_SORROW",(.114+(regret?.133:sympathetic?.083:0))*p.amount*weight);
    add("MTH_DOWN",(d.persona==="lin"?.235:.09)*(1-d.mouthSmooth)*weight);
    add("EYE_CLOSE", (regret?.173:sympathetic?.065:.029)*weight*(1-ease((age-.56)/.48)));
  }
  if (p.tone==="惊喜" && d.expression === "surprise" && !p.soft) {
    const smile = (p.delight || 0) * d.intensity;
    add("MTH_UP", .795 * smile);
    add("EYE_FUN", .564 * smile);
    add("BRW_JOY", .76 * smile);
    add("EYE_JOY", (d.persona === "nuan" ? .298 : .157) * smile);
  }
  if (p.smile && !d.quietCompany && !(d.steadyUntil>d.elapsed) && !d.receipt?.gentle) {
    add("MTH_UP", .51*p.smile);
    add("EYE_FUN", .54*p.smile);
    add("BRW_JOY", .43*p.smile);
    add("EYE_JOY", .16*p.smile);
  }
  if (p.tone==="好奇") add("BRW_SURPRISED",.08+.095*pulse);
  if (p.tone==="打趣") add(d.persona==="lin"?"EYE_FUN_L":"EYE_FUN_R", .08+.26*pulse);
  if (p.tone==="释然") add("EYE_CLOSE",.36 * ease((.57-Math.abs(d.elapsed-p.start-.41))/.48));
  if (p.tone==="坚定") add("BRW_ANGRY",.12+.09*pulse);
}
