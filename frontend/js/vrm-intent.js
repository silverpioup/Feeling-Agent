// In place on the standing rig. The local model specifies a purpose and a
// physical action, never bone rotations or a timecode. The actor supplies
// the weight transfer, where to look, and which hand is free at that moment.
const ease = u => u<=0 ? 0 : u>=1 ? 1 : u*u*(3-2*u);
const arc = (t,a,b,c,d) => ease((t-a)/(b-a))*ease((d-t)/(d-c));
const actor = {
  cheng: {delay:.116, breadth:.93, pitch:1.07, tilt:1.12, lead:-1, gaze:.86},
  lin:   {delay:.176, breadth:.75, pitch:.89, tilt:.72, lead:-1, gaze:1.12},
  nuan:  {delay:.078, breadth:1.1, pitch:1.12, tilt:1.02, lead:1, gaze:1.02}
};
const beats = {
  // hand task, initial eye target (relative to lead), head roll, inclination
  静候:     [null,0,0,0,.01],
  侧耳:     [null,.092,.029,.171,.094],
  颔首:     [null,0,-.127,-.045,.032],
  垂眸:     [null,.122,-.614,.037,.024],
  舒肩:     [null,0,-.13,-.038,-.056],
  眼亮:     [null,0,.18,.053,-.021],
  思量:     ["weighWord",.468,-.29,.044,-.029],
  托腮:     ["chinRest",-.394,.194,.104,.038],
  轻按心口: ["wait",.13,-.27,-.048,.025],
  摆手:     ["brushOff",.071,.02,-.077,-.026],
  掌心:     ["inviteWord",.24,-.372,.051,.028],
  对照:     ["balance",.407,-.35,.032,-.023],
  合掌:     ["gather",.066,-.339,.067,.022],
  小欢呼:   ["elated",.17,.15,.088,-.044],
  捻衣角:   ["seamRoll",.36,-.417,-.046,.03,"cheng"],
  拢发:     ["tuck",.242,.062,.083,.008,"cheng"],
  推镜:     ["nudge",-.241,.13,.055,.011,"lin"],
  理袖口:   ["sleeveCheck",-.216,-.487,-.03,.023,"lin"],
  打拍子:   ["tapNotes",.29,-.32,-.064,.023,"nuan"],
  抚星坠:   ["tinkle",.29,.097,.073,.011,"nuan"],
};
const goals=new Set(["道别","倾听","共情","澄清","出主意","分享","庆祝","查证","安静","修复","回想","梳理","缓一缓","邀放松","代拟"]);
// Remember only the action names, scoped to this rig. This also keeps
// "please stop adjusting your glasses" effective between turns.
const holds={
  推镜:["nudge"], 理袖口:["sleeveCheck","cuffs","warm"], 拢发:["tuck","sweep","twirl"],
  抚星坠:["tinkle"], 托腮:["pause","muse"], 捻衣角:["hem","button","warm"],
  轻按心口:["wait","lean","collar"], 合掌:["palms","lace"], 掌心:["turnPalm","share","answer","quiet","explain"]
};
const quiet=new Set(["颔首","垂眸","侧耳","静候","舒肩"]);
const merry=new Set(["眼亮","小欢呼","打拍子"]);
const search=new Set(["思量","对照","垂眸","静候","推镜","侧耳"]);
const guarded = d=> d.breathSync || d.touch || d.contact || d.namedFocus || d.presentation
  || d.life?.requested || d.life?.detail || d.motion && d.motion.gesture!=="still";

export function beginReception(d,attention,listen) {
  d.intent=null;
  d.intervened=false;
  const gentle=attention==="soft" || attention==="quiet";
  const n=d.phraseCount=(d.phraseCount||0)+1;
  const role=actor[d.persona] || actor.cheng;
  d.receipt={when:d.elapsed,attention,gentle,listen,side:role.lead*(n%3===0 ? -1 : 1),variant:n%4};
}

export function cancelIntent(d) {
  if(d.receipt || d.intent)d.intervened=true;
  d.intent=null;
  d.inflection=null;
  if(d.life?.direction){
    d.life.interrupted=!!d.life.name;
    d.life.direction=null;
  }
}

export function consider(d,plan) {
  if(!d.vrm || !plan || guarded(d) || d.intervened || d.quietCompany)return false;
  const avoid=Array.isArray(plan.avoid) ? plan.avoid : [];
  if(d.life && (Object.hasOwn(plan,"listen") || Object.hasOwn(plan,"avoid") || plan.type==="intent")){
    d.life.restHands=avoid.includes("轻按心口") && avoid.includes("托腮") && avoid.includes("合掌") && avoid.includes("掌心");
    d.life.skip=new Set(avoid.flatMap(key=>Object.hasOwn(holds,key)?holds[key]:[]));
    if(d.life.skip.has(d.life.scheduled))d.life.scheduled=null;
  }
  const goal=goals.has(plan.goal) ? plan.goal : "倾听";
  const listen=plan.listen || d.receipt?.listen || goal==="安静";
  const soft=!!(plan.care || d.receipt?.gentle || listen || goal==="修复" || goal==="缓一缓" || goal==="邀放松");
  let beat=plan.beat;
  if(typeof beat!=="string" || !Object.hasOwn(beats,beat)
      || beats[beat][5] && beats[beat][5]!==d.persona || avoid.includes(beat)
      || d.life?.skip?.has(beats[beat][0])
      || listen && !quiet.has(beat) || soft && merry.has(beat)
      || goal==="查证" && !search.has(beat))beat=soft?"静候":"垂眸";
  const old=d.intent;
  if(old && old.beat===beat && old.goal===goal && old.soft===soft)return true;
  const role=actor[d.persona] || actor.cheng;
  const [task,x,y,roll,lean]=beats[beat];
  const seen=d.beatTrail||[];
  const recent=seen.findLast(entry=>entry.beat===beat);
  const variation=recent ? (recent.variation+1)%3 : 0;
  let side=recent ? -recent.side : role.lead;
  if(beat==="推镜" || beat==="理袖口")side=-1;
  if(beat==="抚星坠")side=1;
  const reading=goal==="查证", remembering=goal==="回想";
  const open=goal==="澄清" || goal==="分享" || goal==="代拟";
  // Old gestures never restart on the second sentence. Repeated meanings
  // change the order of glances and the hold, including for a fixed hand.
  const softScale=soft?.79:1;
  const tempo=d.style.tempo*(soft?.83:1)*[1,.88,1.09][variation];
  const reduced=d.environment?.reduced;
  const noHands=reduced || d.life?.restHands;
  d.intent={goal,beat,soft,listen,side,variation,role,reading,remembering,open,
    task:noHands ? null : task, start:d.elapsed, answered:null, tempo,
    due:d.elapsed+(role.delay+(variation===1?.16:.071))/tempo,
    x,y,roll,lean, power:role.breadth*(reduced?.37:softScale)*[1,.93,.82][variation],
    hidden:!!(task && noHands),started:false};
  return true;
}

// The arrival of the spoken line is the cue to meet the listener's eyes.
// This clock is never used to open the jaw or anticipate a phoneme.
export function answer(d,cue) {
  if(!cue.intent || cue.contact || cue.look || cue.ornament || cue.silence
     || cue.lamp || cue.motion && cue.motion.gesture!=="still" || guarded(d)){
    cancelIntent(d);
    return;
  }
  if(!cue.index || !d.intent)consider(d,{...cue.intent,
    care:cue.intent.care||cue.care,listen:cue.intent.listen||cue.rest});
  const p=d.intent;
  if(!p)return;
  p.answered??=d.elapsed;
  // Expressive playing takes a back seat even if the answer changes
  // register after the model's initial decision.
  if((cue.care || cue.rest || ["心疼","歉意","担心","不平"].includes(cue.tone))
      && merry.has(p.beat)) cancelIntent(d);
}

export function updateIntent(d,dt){
  if(guarded(d)){
    if(d.intent || d.receipt)cancelIntent(d);
    return;
  }
  const p=d.intent, r=d.receipt;
  if((!p && !r) || d.intervened){d.inflection=null;return}
  const t=d.elapsed, elapsed=p?t-p.start:0;
  if(p && ((p.answered!==null && (!d.delivery || t>d.delivery.end+1.9) && !d.life?.direction)
    || elapsed>30)){d.intent=d.inflection=null;return}
  const role=actor[d.persona]||actor.cheng;
  const f=d.inflection??={x:0,y:0,lean:0,roll:0,nod:0,turn:0,shoulder:0,shift:0,
    close:0,brow:0,lip:0,flourish:0,concentrate:0,pressure:0};
  let x=0,y=0,lean=0,roll=0,nod=0,turn=0,shoulder=0,shift=0;
  let close=0,brow=0,lip=0,flourish=0,concentrate=0,pressure=0;
  if(r){
    const a=(t-r.when)*d.style.tempo;
    const pending=p?1-ease(elapsed/.38):1;
    const listen=!!(r.gentle||r.listen);
    const bright=r.attention==="bright" && !listen;
    const glance=arc(a,.11,.28,.41,.83);
    const intake=arc(a,.064,.38,.43,1.15);
    const hold=arc(a,.44,1.23,1.76,2.53);
    const long=arc(a,2.21,3.07,3.66,5.2);
    const direction=r.side;
    // A small shift back to eye contact first. Long evaluations may
    // include another glance, with no repeated nod or lip movement.
    x=pending*direction*(listen?.035*glance:.11*glance+.28*hold-.25*long);
    y=pending*((listen?-.158:bright?.073:-.043)*glance+
      (listen?-.144:r.variant%2?-.216:.115)*hold-.092*long);
    lean=pending*role.breadth*(bright?-.029:listen?.049:.025)*intake;
    roll=pending*direction*(.035*intake+.024*hold);
    nod=pending*(bright?-.048:listen?.056:.026)*intake;
    shoulder=pending*role.breadth*(.049*intake-.019*hold+.025*long);
    shift=pending*direction*(.22*hold+.11*long);
    close=pending*(listen?.147:.041)*glance;
    brow=pending*(bright?.36:.094)*intake;
    concentrate=pending*(listen?.096:.147)*hold;
    if(!r.listen && r.attention!=="quiet")pressure=pending*(.53*intake+.21*hold);
  }
  if(p){
    const a=elapsed*p.tempo;
    const age=p.answered===null?-1:(t-p.answered)*p.tempo;
    const k=p.power, b=p.beat;
    const side=p.side, quiet=b==="静候";
    const study=p.reading||p.remembering||p.goal==="梳理"||b==="托腮"||b==="思量";
    const low=b==="垂眸";
    const show=b==="对照";
    const lift=b==="眼亮"||b==="小欢呼";
    const early=study?.065:.036;
    const back=Math.min(a,Math.max(.24,age+.32));
    const spread=p.reading?1.28:p.remembering?.88:.58;
    const gaze=arc(a,early,.21,spread,spread+.58)*(1-ease((back-.31)/.56));
    const consider=arc(a,.09,.47,.72,1.31);
    const settle=arc(a,.21,.73,1.74,2.86);
    const finish=age>=0?arc(age,.01,.32,.5,1.53):0;
    const breath=arc(a,.12,.57,.71,1.8);
    const twice=p.variation===1 || d.persona==="nuan";
    const nodBeat=arc(a,.13,.49,.52,.93)+(twice ? .34*arc(a,.88,1.14,1.17,1.51) : 0);
    const accent=d.delivery?.stress||0;
    // From one palm to the other, or along a row whilst looking up a
    // detail. Both follow the cadence instead of an oscillating eye target.
    const scan=p.reading ? arc(a,.36,.61,.84,1.09)-.58*arc(a,1.23,1.45,1.73,2.19)
      +.33*arc(a,3.03,3.29,3.56,3.94) : 0;
    const pivot=show ? arc(a,.56,.86,1.09,1.62) : 0;
    x+=k*side*role.gaze*(p.x*gaze-.35*pivot-.37*scan);
    y+=k*(p.y*gaze-.21*pivot-.17*scan-(p.reading?.154*settle:0));
    lean+=k*(p.lean*settle+(p.open?.045:quiet?.012:.026)*finish+.023*accent);
    roll+=k*side*(p.roll*settle-.043*pivot+(p.open?.068:0)*finish);
    turn+=k*side*((quiet?.018:study?.105:.064)*consider-.093*pivot+.026*accent);
    shift+=k*side*(quiet?.18:show?.47:study?.41:.28)*(settle-.92*pivot);
    nod+=k*role.pitch*((b==="颔首"?.178*nodBeat:low?.091*consider:0)
      +(b==="托腮"?.054*settle:0)-(lift?.094*consider:0)
      +(b==="摆手"?.045*finish:0)+(p.soft?.023:0)*finish);
    if(b==="舒肩"){
      shoulder+=k*(.144*breath-.073*arc(a,.63,1.25,1.68,2.65));
      nod+=k*(.055*settle-.101*breath);
    } else shoulder+=k*((lift?.095:quiet?.014:.038)*breath+.022*accent);
    brow+=k*((lift?.61:p.open?.216:.061)*consider+.105*finish);
    close+=k*((low?.28:study?.121:.052)*consider+(b==="舒肩"?.42:b==="颔首"?.148:0)*nodBeat);
    concentrate+=k*(study?.287:p.soft?.086:.019)*consider;
    lip+=k*(lift?.31:0)*settle;
    flourish=k*(.61*finish+.57*accent);
    if(!p.listen && !quiet){
      const exhale=b==="舒肩";
      pressure+=k*(exhale?-.66*settle:low?.78*breath:b==="颔首"?.59*nodBeat:.51*consider-.36*finish);
    }
    p.visible=!p.hidden && (p.task ? d.life?.direction===p && !d.life.interrupted && d.life.amount>.61
      : a>.32 && a<1.61);
  }
  const scale=d.environment?.reduced?.53:1;
  const gazeSpeed=1-Math.exp(-dt*29), body=1-Math.exp(-dt*8.8);
  f.x+=(scale*x-f.x)*gazeSpeed;
  f.y+=(scale*y-f.y)*gazeSpeed;
  f.lean+=(scale*lean-f.lean)*body;
  f.roll+=(scale*role.tilt*roll-f.roll)*body;
  f.turn+=(scale*turn-f.turn)*body;
  f.shift+=(scale*shift-f.shift)*body;
  f.shoulder+=(scale*shoulder-f.shoulder)*body;
  f.nod+=(scale*nod-f.nod)*body;
  f.close=close*scale;
  f.brow=brow*scale;
  f.concentrate=concentrate*scale;
  f.lip=lip*scale;
  f.flourish=flourish*scale;
  f.pressure+=((d.life?.restHands ? 0 : scale*pressure)-f.pressure)*body;
}

export function intentFace(d,add){
  const f=d.inflection;
  if(!f||d.touch||d.contact||d.breathSync)return;
  add("BRW_SURPRISED",f.brow);
  add("EYE_SURPRISED",f.brow*.42);
  add("EYE_CLOSE",f.close);
  add("BRW_SORROW",f.concentrate);
  if(!d.intent?.soft && !d.delivery?.soft) {
    add("MTH_UP",f.lip*(1-d.mouthSmooth));
    add("EYE_FUN",f.lip*.89);
  }
}
