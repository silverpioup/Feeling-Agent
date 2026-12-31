// Visemes spend most of the morph budget while a line is voiced. The
// zygomatic and brow corrections below come AFTER those targets, so a
// compassionate "ah" cannot turn into a smile when the jaw opens.
// Four continuous channels: lip corner lift, inner brow, malar pad and jaw.
const affect={
  neutral:[-.068,.08,.03], warm:[.21,.069,.23], happy:[1.,.166,.968],
  sad:[-.573,.967,.049], worry:[-.523,.816,.1], angry:[-.48,-.97,.067],
  blush:[.381,.54,.47], surprise:[.09,.323,.061], tired:[-.37,.49,-.079],
};
const phrase={
  "心疼":[-.092,.17,.05], "倾听":[-.052,.064,.074], "歉意":[-.201,.19,.0],
  "轻声":[-.035,.134,.031], "担心":[-.239,.064,.023], "认真":[-.082,-.138,.045],
  "不平":[-.204,-.19,.072], "释然":[.159,.131,.21], "打趣":[.326,-.012,.17],
  "招呼":[.21,.048,.083], "高兴":[.241,.13,.162], "好奇":[.079,.218,.112],
};
export function facialMotion(d,dt) {
  const m=d.muscle;
  if(!m)return;
  const p=d.delivery, lin=d.persona==="lin",nuan=d.persona==="nuan";
  const [smile,brow,pad]=affect[d.expression]||affect.neutral;
  const slope=phrase[p?.tone];
  const low=d.quietCompany || d.steadyUntil>d.elapsed || d.receipt?.gentle || d.delivery?.soft || ["sad","angry","worry","tired"].includes(d.expression);
  const rest=d.sight?.smile || 0;
  const close=d.faceWeights.EYE_CLOSE||0;
  const corner=(d.intensity*(lin?.97:nuan?1.1:1.)+.047);
  const attack=dt===0?1:1-Math.exp(-dt*(low?10.31:8.16));
  const answered=d.motion?.face ? .08 : d.touch ? .11 : 1;
  const line=Number.isFinite(p?.end)?1-Math.max(0,Math.min(1,(d.elapsed-p.end-.24)/1.47)):p?1:0;
  const voiceToLip=d.mouthSmooth*(low?-.183:.132);
  const cheer=(d.faceWeights.MTH_JOY||0)*.49;
  const grin=!low&&d.expression!=="neutral" ? rest*(nuan?.341:.183) : 0;
  const delighted = !low && d.expression==="surprise" && p?.delight ? p.delight*corner : 0;
  const warmth=low ? 0 : p?.smile || 0;
  const lift=.806*delighted+.91*warmth+smile*corner+voiceToLip+grin+cheer+(slope?.[0]||0)*line;
  const inner=(brow*corner+(slope?.[1]||0)*line)*(1-.6*close);
  const cheeks=.714*delighted+.8*warmth+pad*corner+grin+(slope?.[2]||0)*line;
  const jaw=d.mouthSmooth*(1-.64*(d.viseme?.[1]||0));
  m.x+=(Math.max(-.817,Math.min(.953,lift))*answered-m.x)*attack;
  m.y+=(inner*answered-m.y)*attack;
  m.z+=(cheeks*answered-m.z)*(1-Math.exp(-dt*6.18));
  m.w+=(jaw-m.w)*(1-Math.exp(-dt*21.32));
}

export const movingFeatures=`
  // All face islands use the same bind-space distances, including the
  // inside of the cheeks and the split eyelash seams.
  float ht=position.y-eyeHeight;
  float x=abs(position.x);
  float front=smoothstep(.033,.082,-position.z);
  float h=ht+.0599+.00625*isLin-.00375*isNuan;
  float lips=(1.-smoothstep(.009,.023,abs(h)))*front;
  float corner=smoothstep(.002,.0169+.002*isLin,x)*(1.-smoothstep(.019,.037,x));
  float middle=(1.-smoothstep(.0,.012,x))*.13;
  float asymmetry=1.+sign(position.x)*(.063-.19*isLin+.082*isNuan);
  float arc=(corner*asymmetry-middle)*muscle.x;
  transformed.y+=lips*arc*mix(.00426,.00305,smoothstep(-.16,.73,muscle.x));
  transformed.x+=position.x*corner*lips*.061*max(0.,muscle.x);
  transformed.z+=lips*corner*.00156*abs(muscle.x);
  float jaw=smoothstep(.069,.104,-ht)*(1.-smoothstep(.061,.091,x));
  transformed.y-=jaw*.0038*muscle.w*front;
  transformed.z+=jaw*.00137*muscle.w*front;
  float brow=smoothstep(-.004,.017,ht)*(1.-smoothstep(.034,.065,ht));
  float line=(1.-smoothstep(.016,.064,x))-.19;
  transformed.y+=.0081*front*brow*muscle.y*line;
  float pad=exp(-pow(abs((x-.046)*45.),2.)-pow(abs((ht+.027)*61.),2.));
  transformed.y+=.00191*pad*muscle.z*front;
  transformed.z-=.00109*pad*muscle.z*front;
`;


// Upper and lower dental shells share an atlas quadrant. Keep the top
// incisors below the upper lip on broad vowels, recess lower teeth behind
// the rolled lower lip. The rear edge stays fixed at the palate.
export const dentalArch=`
  if(uv.x<.49 && uv.y<.5) {
    float upper=1.-step(.25,uv.y);
    float frontTeeth=1.-smoothstep(.006,.019,abs(position.x));
    float bare=max(smoothstep(.04,.74,muscle.x),smoothstep(.1,.64,muscle.w));
    float tip=smoothstep(.02,.082,uv.y)*(1.-smoothstep(.163,.236,uv.y));
    float cusp=1.-smoothstep(.0001,.0054,abs(position.x));
    transformed.y-=upper*tip*frontTeeth*(.00016+.00137*bare-.00019*cusp);
    transformed.z-=upper*frontTeeth*.00032;
    transformed.z+=(1.-upper)*frontTeeth*.00109;
    transformed.y-=(1.-upper)*frontTeeth*.00143;
  }
`;

