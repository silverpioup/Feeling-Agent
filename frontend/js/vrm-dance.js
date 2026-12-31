// In-place, audio-clocked choreography. A phrase is four counts of pickup,
// eight-count variations, then four counts to gather the hands and settle.
// The player owns time. No advancing animation timers while the audio stalls.
import { Vector3, Quaternion, Euler } from "three";

const TAU=Math.PI*2;
const unit=x=>Math.max(0,Math.min(1,x));
const smooth=x=>(x=unit(x), x*x*(3-2*x));
const sway=(x,a,b)=>smooth((x-a)/(b-a));
const crest=(t,a,b,c,d)=>sway(t,a,b)*(1-sway(t,c,d));
const loop=(v,k)=>(v%k+k)%k;
const mix=(a,b,u)=>a+(b-a)*u;
const names=["left","right"];
const roles={
  cheng:{start:-1,trail:.156,lean:.032,turn:.211,sway:.087,nod:.024,spring:.009},
  lin:{start:1,trail:.116,lean:.061,turn:.251,sway:.043,nod:.051,spring:.015},
  nuan:{start:1,trail:.08,lean:.041,turn:.196,sway:.104,nod:.063,spring:.031},
};

// Shoulder-space control points in metres, then finger direction, back of
// hand, digit shape. Coordinates mirror with the working arm. Each path
// travels outside the jacket; palms rotate separately from the elbows.
const points={
  rest:    [.106,-.366,.178,.32,-.93,.32,.86,.24,.24,"drape"],
  low:     [.264,-.276,.16,.69,-.66,.41,.14,.99,.08,"calm"],
  sweep:   [.367,-.116,.14,.89,-.33,.33,.14,.99,.08,"calm"],
  wide:    [.399,.011,.109,.97,.14,.288,.08,.8,-.57,"fan"],
  lift:    [.321,.19,.143,.7,.64,.36,.12,.53,-.92,"fan"],
  overhead:[.204,.309,.127,.26,.92,.3,.07,.17,-1,"fan"],
  reach:   [.136,.319,.129,-.09,1,.1,.13,-.04,-1,"point"],
  arc:     [.08,.318,.143,-.359,.923,.17,.1,.27,-.96,"soft"],
  float:   [.218,.013,.323,.591,.205,.832,.065,-.796,-.616,"cup"],
  offer:   [.105,-.104,.306,-.1,.13,1,.14,-.96,.29,"soft"],
  cradle:  [.011,-.17,.238,-.28,.21,.88,.1,-.94,.29,"cup"],
  bloom:   [.122,.095,.224,.13,.96,.348,.27,.12,-1,"fan"],
  star:    [.157,.167,.206,.094,.998,.13,.18,.07,-1,"peace"],
  up:      [.151,.123,.196,.139,.98,.08,.36,.14,-.91,"point"],
  close:   [-.061,-.073,.201,-.943,.412,-.2,.29,.194,.92,"flat"],
  promise: [-.017,-.027,.204,-.481,.865,-.111,.55,.248,.89,"poised"],
  wrap:    [-.046,-.172,.226,-.961,.191,-.22,.23,.23,.973,"ribbon"],
  brush:   [.071,-.123,.239,-.56,.566,.46,.68,.14,.17,"ribbon"],
  fist:    [.07,-.037,.197,-.125,.921,.479,.88,-.03,-.58,"curl"],
  accent:  [.153,.108,.129,.062,1,.17,.57,-.05,-.87,"fist"],
  punch:   [.238,.279,.147,.36,.895,.28,.4,.26,-.871,"fist"],
  purr:    [.028,.016,.179,-.06,.987,-.18,.93,.36,.44,"poised"],
  listen:  [.047,.051,.134,.12,1,-.16,.89,.02,.54,"cup"],
  dial:    [.036,-.066,.281,-.143,.418,.912,.68,.64,-.18,"pinch"],
  spring:  [.055,-.025,.245,.05,.621,.77,.064,-.835,.61,"fan"],
  release: [.038,-.219,.23,-.128,-.363,.923,.06,.88,.39,"soft"],
  pocket:  [.015,-.304,.143,-.479,-.747,.23,.47,.09,.842,"ribbon"],
  glow:    [.101,.058,.186,.178,.889,.18,.339,.187,-.945,"fan"],
  mark:    [.102,-.073,.29,-.207,.69,.72,.83,.31,.08,"point"],
  strike:  [.132,-.249,.27,.34,-.51,.85,.37,.923,.34,"poised"],
  tap:     [.106,-.187,.311,.17,-.251,.87,.195,.98,.12,"flat"],
  elbow:   [.049,-.238,.163,-.62,-.31,.62,.39,.49,.78,"curl"],
  edge:    [.183,-.061,.272,.38,.198,.846,.16,.933,.077,"point"],
};

// Blocked key poses. Each pair of rows describes both arms of ONE dancer.
// Handedness is fixed throughout each phrase. The second half answers the
// first and carries its outgoing pose into the following variation.
const phrases={
  // Cheng: gather, fan, paint a high curve, send it back in an open palm.
  cheng:[
    [[0,"cradle"],[1.1,"close"],[2.7,"bloom"],[4.2,"lift"],[5.8,"wide"],[7,"low"],[8,"cradle"]],
    [[0,"cradle"],[1.9,"low"],[3.5,"offer"],[4.75,"close"],[6.5,"float"],[8,"cradle"]],

    [[0,"cradle"],[1.42,"float"],[2.9,"wide"],[4.27,"sweep"],[5.74,"low"],[7,"close"],[8,"cradle"]],
    [[0,"cradle"],[1.21,"promise"],[2.6,"bloom"],[3.9,"overhead"],[5.44,"arc"],[6.8,"bloom"],[8,"cradle"]],

    [[0,"cradle"],[1.3,"low"],[2.4,"sweep"],[3.41,"lift"],[4.67,"arc"],[5.83,"overhead"],[7,"float"],[8,"cradle"]],
    [[0,"cradle"],[1.37,"close"],[2.56,"offer"],[4.07,"sweep"],[5.37,"wide"],[6.67,"float"],[8,"cradle"]],

    [[0,"cradle"],[1.33,"close"],[2.45,"bloom"],[3.72,"wide"],[5.34,"lift"],[6.62,"offer"],[8,"cradle"]],
    [[0,"cradle"],[1.03,"offer"],[2.27,"float"],[3.97,"wide"],[5.16,"lift"],[6.22,"bloom"],[8,"cradle"]],
  ],
  // Lin: offbeat conductor's flicks, level changes and diagonals.
  lin:[
    [[0,"elbow"],[.91,"fist"],[1.67,"mark"],[2.39,"tap"],[3.52,"edge"],[4.21,"tap"],[5.2,"fist"],[6.75,"low"],[8,"elbow"]],
    [[0,"elbow"],[1.57,"low"],[3.32,"elbow"],[4.21,"brush"],[5.27,"mark"],[6.33,"edge"],[7.12,"tap"],[8,"elbow"]],

    [[0,"elbow"],[1.41,"brush"],[2.42,"mark"],[3.5,"up"],[4.37,"accent"],[5.46,"fist"],[6.73,"strike"],[8,"elbow"]],
    [[0,"elbow"],[.97,"fist"],[1.74,"tap"],[2.51,"strike"],[3.55,"low"],[4.88,"sweep"],[6.47,"low"],[8,"elbow"]],

    [[0,"elbow"],[1.16,"low"],[2.24,"sweep"],[3.33,"strike"],[4.27,"tap"],[5.51,"fist"],[6.42,"mark"],[7.27,"tap"],[8,"elbow"]],
    [[0,"elbow"],[1.4,"edge"],[2.35,"tap"],[3.41,"up"],[4.28,"accent"],[5.5,"up"],[6.59,"brush"],[8,"elbow"]],

    [[0,"elbow"],[1,"fist"],[2.16,"mark"],[3.41,"edge"],[4.5,"sweep"],[5.74,"wide"],[6.63,"sweep"],[8,"elbow"]],
    [[0,"elbow"],[1.44,"low"],[2.43,"tap"],[3.07,"brush"],[4.28,"edge"],[5.61,"wide"],[7.11,"low"],[8,"elbow"]],
  ],
  // Nuan: double hits, snare rolls, overhead accents and answering hands.
  nuan:[
    [[0,"fist"],[.93,"accent"],[1.83,"punch"],[2.75,"accent"],[3.82,"punch"],[5.08,"bloom"],[6.19,"fist"],[7.18,"strike"],[8,"fist"]],
    [[0,"fist"],[.89,"strike"],[1.8,"fist"],[2.84,"strike"],[3.77,"elbow"],[4.91,"fist"],[5.84,"punch"],[7.22,"accent"],[8,"fist"]],

    [[0,"fist"],[.94,"strike"],[1.88,"fist"],[2.68,"tap"],[3.54,"mark"],[4.04,"tap"],[4.88,"bloom"],[6.33,"wide"],[7.19,"bloom"],[8,"fist"]],
    [[0,"fist"],[.95,"accent"],[1.81,"strike"],[2.84,"fist"],[3.27,"tap"],[4.28,"mark"],[5.41,"bloom"],[6.37,"wide"],[7.28,"star"],[8,"fist"]],

    [[0,"fist"],[1.21,"bloom"],[2.38,"star"],[3.38,"bloom"],[4.32,"fist"],[5.28,"up"],[6.44,"reach"],[7.24,"bloom"],[8,"fist"]],
    [[0,"fist"],[1.4,"tap"],[2.31,"fist"],[3.53,"star"],[4.42,"bloom"],[5.57,"overhead"],[6.31,"lift"],[7.27,"bloom"],[8,"fist"]],

    [[0,"fist"],[1.04,"accent"],[2.38,"punch"],[3.13,"accent"],[4.07,"strike"],[5.1,"bloom"],[6.43,"overhead"],[7.27,"accent"],[8,"fist"]],
    [[0,"fist"],[1.12,"strike"],[2.04,"fist"],[3.29,"punch"],[4.57,"accent"],[5.18,"bloom"],[6.37,"overhead"],[7.34,"star"],[8,"fist"]],
  ]
};

// Quiet hands accompany the voice. These never cover the mouth. The release
// solo rolls the shoulders, turns the palms up, stretches, then opens outward.
// Small sung gestures follow the score's lyric stresses. Rest in the
// same pose between verses to preserve the arc across each eight-count cut.
const sing={
  // Window, sleeping cat, putting something down, opening blossom.
  cheng:[
    [[0,"wrap"],[1.57,"promise"],[2.56,"glow"],[4.42,"offer"],[6.45,"close"],[8,"wrap"]],
    [[0,"cradle"],[2.01,"brush"],[3.21,"offer"],[5.62,"release"],[8,"cradle"]],
    [[0,"wrap"],[1.57,"close"],[2.52,"wrap"],[3.93,"promise"],[5.43,"purr"],[6.1,"promise"],[6.8,"purr"],[8,"wrap"]],
    [[0,"cradle"],[1.9,"brush"],[3.25,"cradle"],[5.51,"purr"],[6.26,"brush"],[8,"cradle"]],
    [[0,"wrap"],[1.76,"close"],[3.11,"close"],[4.21,"offer"],[6.3,"release"],[8,"wrap"]],
    [[0,"cradle"],[1.5,"brush"],[3,"cradle"],[4.64,"offer"],[6.72,"release"],[8,"cradle"]],
    [[0,"wrap"],[1.61,"close"],[2.78,"promise"],[4.24,"fist"],[6.01,"spring"],[6.61,"spring"],[8,"wrap"]],
    [[0,"cradle"],[1.86,"offer"],[3.83,"fist"],[5.57,"spring"],[6.46,"spring"],[8,"cradle"]],
  ],
  // Raindrops, a reflection, the radio dial, the final note at the ear.
  lin:[
    [[0,"wrap"],[.96,"mark"],[1.51,"tap"],[2.18,"mark"],[2.75,"tap"],[4.92,"up"],[6.41,"brush"],[8,"wrap"]],
    [[0,"elbow"],[2.55,"cradle"],[4.21,"brush"],[5.7,"cradle"],[8,"elbow"]],
    [[0,"wrap"],[1.81,"spring"],[2.57,"offer"],[4.07,"tap"],[5.25,"release"],[6.42,"tap"],[8,"wrap"]],
    [[0,"elbow"],[2.2,"brush"],[3.79,"offer"],[5.44,"release"],[8,"elbow"]],
    [[0,"wrap"],[1.21,"brush"],[2.22,"fist"],[3.47,"dial"],[4.42,"dial"],[5.21,"mark"],[6.51,"dial"],[8,"wrap"]],
    [[0,"elbow"],[1.52,"cradle"],[3.48,"brush"],[5.31,"release"],[8,"elbow"]],
    [[0,"wrap"],[1.54,"close"],[3.07,"brush"],[4.65,"listen"],[6.32,"listen"],[8,"wrap"]],
    [[0,"elbow"],[1.76,"brush"],[3.65,"cradle"],[5.66,"offer"],[8,"elbow"]],
  ],
  // Cloud puff, departing wave, sunshine in the pocket, tiny victory.
  nuan:[
    [[0,"fist"],[1.51,"spring"],[2.57,"glow"],[3.77,"brush"],[4.71,"fist"],[5.43,"brush"],[6.26,"spring"],[8,"fist"]],
    [[0,"cradle"],[1.66,"brush"],[2.4,"offer"],[3.92,"brush"],[4.56,"fist"],[5.76,"spring"],[6.53,"spring"],[8,"cradle"]],
    [[0,"fist"],[1.54,"tap"],[2.45,"glow"],[3.56,"bloom"],[4.47,"glow"],[5.38,"bloom"],[6.58,"offer"],[8,"fist"]],
    [[0,"cradle"],[1.74,"offer"],[2.81,"brush"],[4.4,"tap"],[5.33,"brush"],[6.51,"offer"],[8,"cradle"]],
    [[0,"fist"],[1.37,"promise"],[2.16,"glow"],[3.42,"fist"],[4.57,"brush"],[5.93,"pocket"],[6.67,"pocket"],[8,"fist"]],
    [[0,"cradle"],[1.76,"offer"],[2.43,"spring"],[3.67,"brush"],[5.23,"fist"],[6.45,"brush"],[8,"cradle"]],
    [[0,"fist"],[1.74,"brush"],[3.31,"offer"],[4.86,"fist"],[5.86,"star"],[6.5,"star"],[8,"fist"]],
    [[0,"cradle"],[1.29,"tap"],[2.51,"brush"],[3.54,"tap"],[4.6,"fist"],[6.2,"purr"],[8,"cradle"]],
  ],
};
const pickup={
  cheng:[[0,"wrap"],[2.27,"close"],[4,"wrap"]],
  lin:[[0,"wrap"],[2.7,"brush"],[4,"wrap"]],
  nuan:[[0,"fist"],[1.82,"offer"],[4,"fist"]],
};
const pickupSupport={
  cheng:[[0,"cradle"],[2.4,"brush"],[4,"cradle"]],
  lin:[[0,"elbow"],[1.66,"cradle"],[4,"elbow"]],
  nuan:[[0,"cradle"],[2.1,"brush"],[4,"cradle"]],
};
const stretch=[
  [[0,"low"],[3,"brush"],[4,"brush"],[6.2,"rest"],[8,"low"]],
  [[0,"low"],[1.4,"offer"],[3.3,"float"],[4,"float"],[5.7,"sweep"],[8,"low"]],
  [[0,"low"],[1.6,"sweep"],[3.36,"lift"],[4,"lift"],[5.6,"sweep"],[8,"low"]],
  [[0,"low"],[1.53,"float"],[3,"offer"],[4,"offer"],[6.15,"close"],[8,"wrap"]],
  [[0,"low"],[1.53,"float"],[3,"offer"],[4,"offer"],[6.15,"brush"],[8,"cradle"]],
];
const openers={
  cheng:[[0,"wrap"],[1.6,"close"],[2.76,"offer"],[4,"cradle"]],
  lin:[[0,"elbow"],[1.8,"brush"],[3.18,"mark"],[4,"elbow"]],
  nuan:[[0,"elbow"],[1.88,"fist"],[2.83,"bloom"],[4,"fist"]],
};
const answerPickup={
  cheng:[[0,"cradle"],[1.19,"brush"],[2.72,"float"],[4,"cradle"]],
  lin:[[0,"elbow"],[1.77,"low"],[2.91,"tap"],[4,"elbow"]],
  nuan:[[0,"fist"],[1.44,"accent"],[2.73,"fist"],[4,"fist"]],
};
const closers={
  cheng:[[0,"cradle"],[1.1,"offer"],[2.45,"close"],[4,"wrap"]],
  lin:[[0,"elbow"],[.9,"fist"],[1.9,"mark"],[3,"brush"],[4,"elbow"]],
  nuan:[[0,"fist"],[1.24,"star"],[2.12,"bloom"],[3,"fist"],[4,"elbow"]],
};
const returning={
  cheng:[[0,"cradle"],[1.23,"float"],[2.71,"cradle"],[4,"cradle"]],
  lin:[[0,"elbow"],[1.75,"low"],[3,"tap"],[4,"elbow"]],
  nuan:[[0,"fist"],[1,"accent"],[2.19,"punch"],[3.1,"fist"],[4,"elbow"]],
};

const limit=(x,max)=>Math.max(-max,Math.min(max,x));
// Centripetal pickup on a curved path. Limit the Hermite tangent to keep
// a quick wrist flick between two poses from overshooting into the face.
function spline(keys, i, f, j){
  const start=keys[i], end=keys[i+1];
  const before=keys[Math.max(i-1,0)], after=keys[Math.min(i+2,keys.length-1)];
  const a=points[start[1]][j], b=points[end[1]][j];
  const span=end[0]-start[0];
  const ma=start===before || before[1]===start[1] ? 0 :
    limit(.86*span*(b-points[before[1]][j])/(end[0]-before[0]),.155);
  const mb=end===after || end[1]===after[1] ? 0 :
    limit(.86*span*(points[after[1]][j]-a)/(after[0]-start[0]),.155);
  return mix(a,b,smooth(f))+f*(1-f)*((1-f)*ma-f*mb);
}

function arm(r,prefix,lead,phase,bar) {
  const id=r.id, side=lead?0:1;
  let keys,t;
  if(r.release){
    keys=stretch[bar===3 && !lead ? 4:bar];
    t=phase;
  } else if(r.singing) {
    const verse=r.beat-4;
    if(verse<0 || verse>=r.beats-8){
      keys=(lead?pickup:pickupSupport)[id];
      t=verse<0 ? r.beat : r.beat-(r.beats-4);
    }else{
      keys=sing[id][Math.floor(verse/8)%4*2+side];
      t=verse%8;
    }
  } else if(r.beat<4){
    keys=(lead?openers:answerPickup)[id];
    t=r.beat;
  } else if(r.beat>r.beats-4){
    keys=(lead?closers:returning)[id];
    t=r.beat-(r.beats-4);
  } else {
    keys=phrases[id][(bar*2)+side];
    t=phase;
  }
  // Ease the second wrist a fraction of a beat behind the lead.
  const end=keys.at(-1)[0], drag=(lead?.047:r.role.trail);
  t=Math.max(0,Math.min(end,t-drag*crest(t,0,.65,end-.65,end)));
  let i=0;
  while(i+2<keys.length&&keys[i+1][0]<t)i++;
  const u=unit((t-keys[i][0])/(keys[i+1][0]-keys[i][0]));
  const a=points[keys[i][1]], b=points[keys[i+1][1]];
  const track=r[prefix];
  const beat=r.beat,cs=Math.cos(TAU*beat-.32*side),x=spline(keys,i,u,0);
  const wave=Math.sin(TAU*(beat/2+.21*side));
  const k=(r.release?.34:r.singing?.48:1)*r.vigor;
  // Leave the throat and centre line clear on an inward reach.
  track.x=x+.006*k*wave;
  if(r.release)track.x-=Math.max(0,x-.13)*(id==="lin"?.413:.323);
  if(r.singing && id==="lin")track.x-=Math.max(0,x-.02)*.638;
  if(r.singing && id==="nuan" && !lead && r.beat>32)track.x+=.035*crest(r.beat,32,33.61,34.54,35.86);
  if(r.singing && id==="cheng" && !lead)track.x+=.034;
  track.y=spline(keys,i,u,1)-.011*cs*k;
  track.z=spline(keys,i,u,2)+.024*Math.sin(u*Math.PI)**2+.008*k*wave;
  if(r.singing && id==="cheng" && !lead)track.z+=.034;
  track.a=a;track.b=b;
  track.mix=smooth(u);
  track.from=a[9];track.to=b[9];
  if(r.singing && id==="lin" && keys[i][1]==="dial")track.x+=.017*Math.sin(TAU*beat);
  if(r.singing && id==="cheng" && keys[i][1]==="purr")track.x+=.013*Math.cos(TAU*beat);
  track.amount=r.w;
  track.swing=.58*wave*k;
  track.reach=.43*cs*k;
  track.flourish=k*wave;
}

function newScore(d,s){
  const id=d.persona, role=roles[id];
  const hand=()=>({music:true});
  return {id,role,mode:s.mode,release:s.mode==="release",singing:s.mode==="sing",
    dance:s.mode==="dance"||s.mode==="both",rig:d.arms,left:hand(),right:hand(),
    mix:0,drive:0,pitch:0,stride:d.environment?.reduced?.44:1,w:0,beat:0,beats:40,level:0,energy:0,x:0,z:0,sink:0,
    up:0,shoulder:0,lean:0,roll:0,turn:0,yaw:0,nod:0,glance:0,
    breathe:0,smile:0,joy:0,shut:0,legs:names.map(side=>measureLeg(d,side))};
}

export function setDance(d,s){
  if(!s || !d.vrm || !roles[d.persona] || !Number.isFinite(s.beat) ||
      !["sing","dance","both","release"].includes(s.mode)){
    if(d.dance)d.dance.end=true;
    return;
  }
  let r=d.dance;
  if(!r || r.mode!==s.mode || r.rig!==d.arms || r.end)r=d.dance=newScore(d,s);
  r.beats=Math.max(8,Math.min(256,Number(s.beats)||40));
  r.beat=Math.max(0,Math.min(r.beats,s.beat));
  r.level=unit(Number(s.level)||0);
  r.energy=unit(Number(s.energy)||0);
}

export function musicBody(d,dt){
  const r=d.dance;
  if(!r)return;
  if(!d.liveStarted || d.arms!==r.rig){d.dance=null;return}
  const busy=d.touch || d.breathSync || d.contact || d.motion && d.motion.gesture!=="still" || d.receipt || d.delivery || d.intent || d.thinking;
  const beat=r.beat;
  const target=busy || r.end ? 0 : 1;
  if(!dt)r.mix=target;
  else r.mix=unit(r.mix+(target?dt*1.73:-dt*(busy?4.3:2.23)));
  if(!r.mix && r.end){d.dance=null;return}
  // A frame of dropped audio does not reset the choreography.
  r.drive+=(.72*r.energy+.28*r.level-r.drive)*(dt?1-Math.exp(-dt*12):1);
  const register={cheng:319,lin:175,nuan:376}[d.persona];
  const pitch=d.hz?limit(Math.log2(d.hz/register),.6):0;
  r.pitch+=(pitch-r.pitch)*(1-Math.exp(-dt*8));
  r.vigor=(.805+.277*r.drive)*(d.environment?.reduced?.41:1);
  const power=r.dance?1:r.singing?.58:.47;
  const base=beat-(r.dance?4:0);
  const phrase=Math.max(0,Math.floor(base/8))%4;
  const phase=loop(base,8);
  const role=r.role,k=r.vigor;
  const nuan=r.id==="nuan",lin=r.id==="lin";
  const w=r.w=smooth(r.mix)*crest(beat,0,r.release?1.34:1.05,r.beats-1.25,r.beats);
  const sweep=Math.sin(Math.PI*.5*beat), wave=Math.sin(Math.PI*.5*beat-.26);
  const hit=Math.cos(TAU*(beat-.061));
  const exhale=crest(phase,0,3.3,4,7.87);
  const rest=crest(phase,4.45,6.18,6.34,7.42);
  const pulseY=crest(beat,2.36,4,r.beats-4,r.beats-1.45);
  const lift=nuan?.054:lin?.028:.033;
  r.breathe=r.release?exhale:.5+.5*Math.sin(TAU*(beat/8-.05));
  r.shoulder=w*(r.release?.182*exhale-.044*rest:power*k*(lift*(.5-1.07*hit)+.02*wave));
  r.turn=w*k*(role.turn*wave*power+role.start*.022*hit*power);
  r.roll=w*k*(r.release?-.036*sweep:role.sway*Math.sin(Math.PI*.5*beat-.64)*power);
  r.yaw=w*k*(r.release?.054*sweep:.125*power*Math.sin(Math.PI*.5*beat+.21));
  r.glance=w*k*(r.release?.17*wave:.32*power*Math.sin(Math.PI*.5*beat+.8));
  r.up=w*(r.release?-.179*rest+.142*exhale:k*power*(.146*Math.sin(TAU*beat*.25-.11)-.079*hit));
  r.lean=w*k*(r.release?.039*rest-.043*exhale:power*(.011+role.lean*hit));
  r.nod=w*k*(r.release?.105*rest-.054*exhale:power*(role.nod*hit-.022*wave));
  r.smile=w*(lin?.195:nuan?.44:.314)*(r.release?.58:1);
  r.shut=w*(r.release?.661*rest:.295*crest(phase,5.96,6.47,6.73,7.22));
  r.joy=w*(r.release?.028:pulseY*crest(phase,1.18,1.96,2.28,3.5)*(nuan?.381:lin?.115:.201));
  arm(r,"left",role.start>0,phase,phrase);
  arm(r,"right",role.start<0,phase,phrase);
  // The shoulder blade follows the higher wrist while the chin leads it.
  const diagonal=limit((r.left.y-r.right.y)*1.78,1);
  r.roll+=w*diagonal*.047;
  r.turn+=w*diagonal*.064;
  r.yaw+=w*diagonal*.107;
  r.glance+=w*diagonal*.22;
  r.up+=w*diagonal**2*.19;
  if(r.singing || r.mode==="both"){
    const verse=beat-4, line=Math.floor(verse/8), word=loop(verse,8);
    const stress=crest(word,1.27,2.03,2.41,3.12);
    const close=crest(word,5.49,5.93,6.31,7.14);
    r.nod-=w*(.085*r.pitch+.026*stress);
    r.smile+=w*(.12*stress+.138*r.drive+.084*close);
    if(r.singing && line>=0 && line<4){
      if(lin){
        r.up-=w*(line===1?.387*close:line===2?.383*stress:0);
        r.shut+=w*(line===3?.51*close:0);
      }else if(nuan){
        r.roll+=w*(line===3?.165*close:-.041*stress);
        r.joy+=w*(line===3?.532*close:.116*stress);
      }else{
        r.shut+=w*(line===1?.45*stress:line===2?.58*close:0);
        r.up-=w*(line===2?.39*close:0);
        r.joy+=w*(line===3?.27*close:0);
      }
    }
  }
  step(r,phase,phrase,pulseY,hit);
}

// Both feet start and finish each four-count figure on the same two marks.
// [side travel, leading toe depth, trailing toe depth, arch height, collect]
// A pent-up little heel lift, a side close and a diagonal tap change the
// silhouette without moving either planted shoe through the floor.
const steps={
  cheng:[[.163,.025,.09,.047,.83],[.129,-.048,.184,.066,.72],[.17,.116,-.066,.069,.67],[.186,.012,.048,.055,.88]],
  lin:[[.135,-.076,.17,.054,.74],[.077,.169,-.089,.067,.64],[.137,.077,.133,.075,.77],[.142,-.06,.132,.071,.81]],
  nuan:[[.157,.072,.141,.074,.76],[.093,.161,.021,.112,.61],[.138,-.06,.201,.108,.76],[.182,.017,.086,.089,.76]],
};
function step(r,phase,bar,pulseY,hit){
  const q=phase%4;
  const first=phase<4?1:-1;
  const [width,front,back,height,travel]=steps[r.id][bar];
  const sign=first*r.role.start;
  // The visible beat weight may change with a syllable. Foot marks
  // must not: sample the stride once when entering the score.
  const strength=r.stride*pulseY;
  const e=strength*r.w;
  const action=q=>sway(q,0,.75)*(1-sway(q,2.94,3.88));
  const transfer=sway(q,.48,1.27)*(1-sway(q,2.26,3.24));
  const settle=sway(q,3.17,4);
  const body=sign*((-.054+transfer*(width+.082))+.108*settle);
  const dance=r.dance;
  const onstage=r.beat>=4&&r.beat<r.beats-4;
  const offset=onstage?body:r.role.start*(-.054);
  const swayX=Math.sin(Math.PI*.5*r.beat);
  r.x=dance?e*offset : r.singing?r.w*r.vigor*.028*swayX:.007*r.w*swayX;
  r.z=dance?e*(front*.52*transfer+.013*Math.sin(TAU*q)):-.012*r.w;
  r.sink=dance?e*(.008+r.role.spring*(.89+.85*hit)+.008*Math.abs(swayX)) : r.w*.004*(1-r.breathe);
  r.hipYaw=dance?e*(.133*swayX+.067*sign*transfer):.014*swayX*r.w;
  for(const l of r.legs) {
    const lead=l.sign===sign;
    const gain=onstage&&dance?strength:0;
    const glide=lead?action(q):crest(q,1.18,1.94,2.073,2.91);
    const a=lead?sway(q,0,.75):sway(q,1.18,1.94);
    const b=lead?sway(q,2.94,3.88):sway(q,2.073,2.91);
    const arch=4*(a*(1-a)+b*(1-b));
    l.wanted.copy(l.rest);
    l.wanted.x+=l.facing*gain*sign*(lead?width:width*travel)*glide;
    l.wanted.z+=l.facing*gain*(lead?front:back)*glide;
    l.wanted.y+=gain*arch*height*(lead?.72:1);
    l.pitch=arch*gain*((a<1 && front>.1)?-.106:.168);
    l.yaw=l.sign*(.095+.195*glide*gain);
    l.inFlight=arch*gain>.0001;
  }
}

function measureLeg(d,prefix){
  const sign=prefix==="left"?1:-1;
  const bone=name=>d.bones.get(prefix+name).node;
  const hip=bone("UpperLeg"), knee=bone("LowerLeg"), foot=bone("Foot");
  const up=knee.position.clone(), low=foot.position.clone();
  const rest=d.restHips.clone().add(hip.position);
  const a=up.length(), b=low.length();
  // Ground height derived from the actual normalized bind, not a universal
  // shoe offset. Flat soles face slightly out when standing.
  rest.y+=up.y+low.y+.0008;
  rest.z+=up.z+low.z;
  rest.x-=sign*d.facing*.007;
  return {prefix,sign,facing:d.facing,hip,knee,foot,a,b,up:up.normalize(),low:low.normalize(),
    rest,wanted:rest.clone(),socket:new Vector3()};
}

const legAim=new Vector3(),pole=new Vector3(),thigh=new Vector3(),shin=new Vector3();
const absUp=new Quaternion(), absLow=new Quaternion(), joint=new Quaternion();
const ankle=new Quaternion(), yaw=new Quaternion(), direction=new Vector3();
const angles=new Euler();
const Y = new Vector3(0,1,0);
function aimBone(out, bind, target, twist){
  out.setFromUnitVectors(direction.copy(bind).applyQuaternion(twist),target).multiply(twist);
}

// Closed-form two-link solve in the normalized hip-parent frame. The knee
// bends in the toe plane, the ankle cancels the shin's tilt, and the whole
// pelvis yields vertically when the far shoe would otherwise slide.
export function lockFeet(d,r,hip){
  const w=r.w;
  if(!w)return;
  const f=d.facing, origin=d.restHips;
  hip.position.x=mix(hip.position.x,origin.x+f*r.x,w);
  hip.position.z=mix(hip.position.z,origin.z+f*r.z,w);
  let y=origin.y-r.sink;
  for(const l of r.legs) {
    const p=l.socket.copy(l.hip.position).applyQuaternion(hip.quaternion);
    const dx=l.wanted.x-hip.position.x-p.x,dz=l.wanted.z-hip.position.z-p.z;
    const radius=l.a+l.b-.0014;
    const reachable=l.wanted.y-p.y+Math.sqrt(Math.max(0,radius*radius-dx*dx-dz*dz));
    y=Math.min(y,reachable);
  }
  hip.position.y=mix(hip.position.y,y,w);
  for(const l of r.legs) {
    legAim.copy(l.wanted).sub(hip.position).sub(l.socket);
    const dist=Math.max(.2,legAim.length());
    legAim.normalize();
    const along=(l.a*l.a-l.b*l.b+dist*dist)/(2*dist);
    const bend=Math.sqrt(Math.max(0,l.a*l.a-along*along));
    yaw.setFromAxisAngle(Y,l.yaw);
    pole.set(0,0,f).applyQuaternion(yaw);
    pole.addScaledVector(legAim,-pole.dot(legAim)).normalize();
    thigh.copy(legAim).multiplyScalar(along).addScaledVector(pole,bend);
    shin.copy(legAim).multiplyScalar(dist).sub(thigh).normalize();
    aimBone(absUp,l.up,thigh.normalize(),yaw);
    aimBone(absLow,l.low,shin,yaw);
    ankle.setFromEuler(angles.set(l.pitch*f,l.yaw,0,"YXZ"));
    l.hip.quaternion.slerp(joint.copy(hip.quaternion).invert().multiply(absUp),w);
    l.knee.quaternion.slerp(joint.copy(absUp).invert().multiply(absLow),w);
    l.foot.quaternion.slerp(joint.copy(absLow).invert().multiply(ankle),w);
  }
}
