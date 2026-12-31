import { drawIcon, labelButton } from "./icons.js";
import { createUnwind } from "./unwind.js";

const $=s=>document.querySelector(s);
const titles={sing:"唱给我听",dance:"陪我跳支舞",both:"边唱边跳",release:"松松肩"};
const album={
  cheng:["窗台","轻钢琴","小步回旋，像晚风一样轻"],
  lin:["旧天线","电钢琴与刷鼓","慢摇摆，换一换重心"],
  nuan:["晴天口袋","木琴与切分鼓点","跟着节拍，左右踏步"]
};
const bpm={cheng:72,lin:80,nuan:104};
const framing={sing:"portrait",dance:"full",both:"full",release:"half"};
const base="/assets/songs/";
const unit=n=>Math.min(1,Math.max(0,n));
const ease=n=>(n=unit(n),n*n*(3-2*n));
const clock=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");

export function setupConcert(state,{interrupt,toast}) {
  const dialog=$("#concertMenu"),hud=$("#nowPlaying"),openBtn=$("#restBtn");
  const vol=$("#musicVolume"),muteBtn=$("#musicMute"),pauseBtn=$("#musicPause");
  const progress=$(".song-progress span"), verse=$("#verse"), name=$("#pieceName");
  const saved=localStorage.getItem("feeling-music-volume");
  if(saved!==null && Number.isFinite(+saved))vol.value=saved;
  let ctx=null, playing=null, memory=null, serial=0, muted=false, lastVol=+vol.value||65;
  const loaded=new Map();

  function resource(key) {
    if(!loaded.has(key)){
      const file=fetch(base+key).then(async r=>{
        if(!r.ok)throw Error("missing "+key);
        return key.endsWith(".json") ? r.json() : ctx.decodeAudioData(await r.arrayBuffer());
      });
      loaded.set(key,file);
      file.catch(()=>loaded.delete(key));
    }
    return loaded.get(key);
  }
  function describe(){
    const role=state.personaId, [song,kind,steps]=album[role];
    $("#concertBy").textContent=(state.persona?.name||"伙伴")+"  ·  《"+song+"》";
    $("#songInfo").textContent=kind+"伴奏，原创中文短歌";
    $("#danceInfo").textContent=steps;
    for(const item of dialog.querySelectorAll(".pieceLength"))item.textContent=Math.round(40*60/bpm[role])+" 秒";
    const still=state.vrm.environment.motion==="still" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    $("#concertMenu [data-play=release] small").textContent=still?"慢慢舒展，无需跟上节奏":"按住画面空白处聚光，松开让它散去";
    $("#quietNote").textContent=+vol.value===0?"当前音乐静音。调高音量就能听见。":"松肩不播放音乐。随时可以暂停，按 Esc 结束。";
  }
  function open(){
    if(!album[state.personaId])return;
    describe();
    dialog.showModal();
  }
  function close(){if(dialog.open)dialog.close()}
  function updateSound(){
    const silent=muted||+vol.value===0;
    labelButton(muteBtn,silent?"开启音乐":"音乐静音");
    drawIcon(muteBtn.firstElementChild,silent?"mute":"volume");
    muteBtn.setAttribute("aria-pressed",String(silent));
    const s=playing;
    if(!s?.bus)return;
    const now=ctx.currentTime;
    s.bus.gain.cancelScheduledValues(now);
    s.bus.gain.setTargetAtTime(silent?0:Math.pow(+vol.value/100,1.28)*.96,now,.021);
  }
  function markPause(paused){
    labelButton(pauseBtn,paused?"继续":"暂停");
    drawIcon(pauseBtn.firstElementChild,paused?"resume":"pause");
    pauseBtn.setAttribute("aria-pressed",String(paused));
  }
  function stop(){
    const s=playing;
    if(!s)return;
    serial++;
    playing=null;
    if(s.nodes){
      const now=ctx.currentTime;
      s.bus.gain.cancelScheduledValues(now);
      s.bus.gain.setTargetAtTime(0,now,.009);
      for(const node of s.nodes) {
        try{node.stop(now+.047)}catch{}
      }
      setTimeout(()=>{for(const n of s.nodes)n.disconnect();s.bus.disconnect()},100);
    }
    const d=state.vrm;
    s.light?.dispose();
    if(s.started && d.persona===s.role){
      if(s.stamp>.32)memory={owner:s.role,piece:s.mode,heardAt:performance.now()};
      d.setDance(null);
      d.setSpeaking(false);d.setMouthEnergy(0);
      d.setEmotion("warm",.34,"warm");
      if(state.framing===s.view)state.setRoomFrame(s.savedView);
    }
    if(s.asrPaused && state.autoMode && state.asr.mode==="off" && !state.asr.closed && !document.hidden)
      state.asr.setMode("auto");
    if(!state.speaking)state.ambience.setDucking(false);
    delete document.body.dataset.performance;
    hud.hidden=true;
    if(hud.contains(document.activeElement))openBtn.focus({preventScroll:true});
    progress.style.transform="scaleX(0)";
    openBtn.setAttribute("aria-expanded","false");
    for(const btn of dialog.querySelectorAll("[data-play]"))btn.setAttribute("aria-pressed","false");
  }
  function beginSound(s,offset){
    s.nodes=[];
    s.bus=ctx.createGain();
    s.bus.gain.value=0;
    s.bus.connect(ctx.destination);
    updateSound();
    s.start=ctx.currentTime+.065-offset;
    s.resumeAt=ctx.currentTime+.065;
    for(const [buffer,weight] of s.tracks) {
      const source=ctx.createBufferSource(), amp=ctx.createGain();
      amp.gain.value=weight;source.buffer=buffer;
      source.connect(amp).connect(s.bus);
      source.start(s.resumeAt,offset);
      s.nodes.push(source);
    }
    state.ambience.setDucking(true);
  }
  function playhead(s){
    if(s.paused)return s.offset;
    if(!s.tracks)return (performance.now()-s.origin)/1000;
    const stamp=ctx.getOutputTimestamp?.();
    const audible=stamp?.contextTime>0 && performance.now()-stamp.performanceTime<140 ?
      stamp.contextTime:ctx.currentTime-Math.min(.2,ctx.outputLatency||.017);
    return Math.max(0,audible-s.start);
  }
  function pause(){
    const s=playing;
    if(!s?.started)return;
    if(s.paused){
      if(s.tracks){
        void ctx.resume();
        beginSound(s,s.offset);
      }else s.origin=performance.now()-s.offset*1000;
      s.paused=false;
    }else{
      s.offset=playhead(s);s.paused=true;
      if(s.nodes){
        const bus=s.bus,nodes=s.nodes,now=ctx.currentTime;
        bus.gain.cancelScheduledValues(now);bus.gain.setTargetAtTime(0,now,.008);
        for(const n of nodes)n.stop(now+.038);
        setTimeout(()=>{for(const n of nodes)n.disconnect();bus.disconnect()},90);
        s.nodes=s.bus=null;
      }
      state.vrm.setMouthEnergy(0);
      state.ambience.setDucking(false);
    }
    markPause(s.paused);
  }

  async function start(mode,{silent=false,owner}={}){
    if(!Object.hasOwn(framing,mode) || owner&&owner!==state.personaId)return;
    const d=state.vrm,role=state.personaId;
    if(!d?.vrm || d.persona!==role || !$("#stageLoader").classList.contains("hidden")){
      toast("等伙伴入座后再试一下。");return;
    }
    if(state.asr?.mode==="push" && state.asr.active){toast("请先结束这段语音输入。");return}
    stop();close();interrupt();
    state.activeBreathingStop?.();
    if(!$("#actionBook").hidden)$("#closeBook").click();
    const id=++serial;
    const s=playing={id,mode,role,offset:0,rate:mode==="release"?64:bpm[role],
        view:framing[mode],savedView:state.framing,beats:mode==="release"?32:40,
        vocal:mode==="sing" || mode==="both",stamp:0,line:-9,syllable:-1};
    s.duration=60*s.beats/s.rate;
    muted=silent;
    markPause(false);pauseBtn.disabled=true;muteBtn.hidden=mode==="release" || silent;
    hud.hidden=false;
    openBtn.setAttribute("aria-expanded","true");
    name.textContent=mode==="release"?"一起松松肩":album[role][0]+" · "+state.persona.name;
    $("#pieceTime").textContent=clock(s.duration);
    verse.textContent=mode==="release"?"找个舒服的姿势":"正在准备音乐…";
    document.body.dataset.performance=mode;
    for(const btn of dialog.querySelectorAll("[data-play]"))btn.setAttribute("aria-pressed",String(btn.dataset.play===mode));
    try{
      if(mode!=="release" && !silent){
        ctx??=new AudioContext({latencyHint:"interactive"});
        if(ctx.state!=="running") {
          const resumed=ctx.resume();
          await Promise.race([resumed,new Promise(r=>setTimeout(r,1400))]);
          if(id!==serial)return;
          if(ctx.state!=="running"){stop();toast("点一下「松口气」就能播放。");return}
        }
        const [scores,band,top,lip]=await Promise.all([resource("score.json"),resource(role+"-band.flac"),
          resource(role+(s.vocal?"-voice.flac":"-lead.flac")),s.vocal?resource(role+"-lips.json"):null]);
        if(id!==serial)return;
        s.score=scores[role];s.lip=lip;
        s.tracks=[[band,s.vocal?.75:.96],[top,s.vocal?1.13:1]];
        // The microphone cannot mistake the companion's music for a new message.
        if(state.autoMode && state.asr.mode==="auto"){
          state.asr.setMode("off");s.asrPaused=true;
        }
      }
      if(id!==serial || state.personaId!==role || d.persona!==role){if(id===serial)stop();return}
      d.resetMotion();d.setEmotion("warm",role==="nuan"?.58:.37,"warm");
      state.setRoomFrame(s.view);
      if(s.tracks)beginSound(s,0);
      if(s.vocal)d.setSpeaking(true);
      s.light=createUnwind(d);
      s.origin=performance.now();s.started=true;pauseBtn.disabled=false;
      updateSound();tick();
    }catch(err){
      if(id!==serial)return;
      stop();
      console.error("Concert",err.name);
      toast("这次没能播放，请检查本机音乐文件，也可以试试松肩。");
    }
  }
  function display(s,beat,clockS){
    const line=Math.floor((beat-4)/8),at=beat-4-8*line;
    const left=Math.ceil(s.duration-clockS);
    if(s.seconds!==left){$("#pieceTime").textContent=clock(left);s.seconds=left}
    if(s.mode==="release"){
      const phase=beat%8, key=phase<3?0:phase<4?1:2;
      const round=Math.floor(beat/8),part=round*3+key;
      if(part!==s.part){
        s.part=part;
        verse.textContent=[
          "坐舒服，慢慢抬肩","停一小会儿","让肩膀落下",
          "轻轻展开双手","手指自然伸开","松开手心",
          "再舒展一点","不必用力","肩膀慢慢放松",
          "最后一次，跟着自己来","慢一点","好，歇一会儿"
        ][part] || "歇一会儿";
      }
    }else if(!s.vocal || line<0 || line>3){
      if(s.line!==line){
        verse.textContent=beat<4?"听听前奏":beat>=36?"让余音慢慢落下":album[s.role][2];
        s.line=line;
      }
    }else{
      const words=s.score.words[line], r=s.score.rhythms[line];
      const pos=Math.min(r.length-1,r.filter(x=>x<=at+.045).length);
      if(s.syllable!==pos || line!==s.line){
        const chars=[...words];let len=0,n=0;
        while(len<chars.length && n<pos)if(chars[len++]!=="，")n++;
        const sung=document.createElement("strong"),next=document.createElement("em");
        sung.textContent=chars.slice(0,len).join("");next.textContent=chars.slice(len).join("");
        verse.replaceChildren(sung,next);s.line=line;s.syllable=pos;
      }
    }
    progress.style.transform="scaleX("+unit(clockS/s.duration)+")";
  }
  function tick(){
    const s=playing;if(!s?.started || s.paused)return;
    const d=state.vrm;
    if(!d || d.persona!==s.role){stop();return}
    const t=playhead(s);
    if(t>=s.duration){stop();return}
    const beat=t*s.rate/60;
    const note=s.lip?.[Math.max(0,Math.floor((t+.022)/.04))];
    const energy=note?.[0]??(.3+.58*Math.pow(.5+.5*Math.cos(beat*Math.PI*2),4));
    if(s.vocal)d.setMouthEnergy(energy,note?.slice(2),note?.[1]||0);
    const frame={mode:s.mode,beat,beats:s.beats,bpm:s.rate,persona:s.role,energy,
      level:ease(beat/1.33)*ease((s.beats-beat)/1.84)};
    d.setDance(frame);
    s.light?.update(frame,Math.min(.06,Math.max(0,t-s.stamp)));
    s.stamp=t;
    display(s,beat,t);
  }
  function action(parent,mode,options={}){
    const btn=document.createElement("button");btn.type="button";btn.className="activity-link";
    const icon=document.createElement("i");icon.dataset.icon="music";drawIcon(icon,"music");
    btn.append(icon,mode==="menu"?"选一种方式松口气":mode==="release"?"一起松松肩":titles[mode]+" · "+album[options.owner]?.[0]);
    btn.onclick=()=>mode==="menu"||options.owner!==state.personaId?open():start(mode,options);
    parent.append(btn);
  }
  vol.oninput=()=>{muted=false;localStorage.setItem("feeling-music-volume",vol.value);if(+vol.value)lastVol=+vol.value;updateSound();describe()};
  muteBtn.onclick=()=>{if(!+vol.value){vol.value=String(lastVol);vol.oninput()}else{muted=!muted;updateSound()}};
  pauseBtn.onclick=pause;
  $("#musicStop").onclick=stop;
  $("#restClose").onclick=close;
  openBtn.onclick=open;
  for(const b of dialog.querySelectorAll("[data-play]"))b.onclick=()=>start(b.dataset.play);
  document.addEventListener("keydown",e=>{
    if(e.key!=="Escape")return;
    if(dialog.open || $("#adultDialog")?.open){e.stopPropagation();return}
    if(playing && $("#settingsDrawer").inert && $("#sceneBar").hidden){
      e.preventDefault();e.stopPropagation();stop();
    }
  },true);
  document.addEventListener("visibilitychange",()=>{if(document.hidden && playing?.started && !playing.paused)pause()});
  window.addEventListener("pagehide",()=>{stop();ctx?.close();ctx=null;loaded.clear()});
  function command(text){
    if(!playing?.started)return false;
    const cmd=text.trim().replace(/[，,。?？!！ ]/g,"");
    if(/^(?:请|先)?暂停(?:一下|音乐|吧)?$/.test(cmd)){
      if(!playing.paused)pause();
      return true;
    }
    if(/^(?:继续|继续播放|继续唱|接着唱|继续跳|接着跳)(?:吧|啦)?$/.test(cmd)){
      if(playing.paused)pause();
      return true;
    }
    return false;
  }
  function recent(){
    if(!memory || performance.now()-memory.heardAt>120000 || memory.owner!==state.personaId)return {};
    return {piece:memory.piece,owner:memory.owner};
  }
  return {start,stop,open,action,tick,command,recent,forget:()=>{memory=null},get active(){return !!playing},get current(){return playing}};
}
