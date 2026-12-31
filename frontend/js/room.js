import { actionsFor } from "./vrm-actions.js";
import { motionPreference } from "./world.js";
import { REGIONS, REGION_NAMES, REGION_GROUPS } from "./vrm-pick.js";
import { drawControls, drawIcon, labelButton } from "./icons.js";

const $ = selector => document.querySelector(selector);
const places = {
  lamp: ["暖灯书房", "钟摆、翻书声，窗边有只橘猫"],
  rain: ["雨夜窗边", "雨点敲窗，收音机可以调台"],
  sunset: ["黄昏海边", "潮声、海鸟，在浅水处打水漂"],
  morning: ["清晨湖畔", "檐下风铃响，远处有鸟鸣"],
};
const frames = { portrait: ["近景", "half"], half: ["半身", "full"], full: ["全身", "close"], close: ["面部特写", "portrait"] };
const chapters = {
  "脸和头发": ["crown", "hair", "eye", "cheek", "nose"],
  "手和手臂": ["shoulder", "forearm", "hand"],
  "上身": ["chest", "waist"],
  "腿和脚": ["knee", "foot"],
};

export function showPlace(scene) {
  $("#placeBtn span").textContent = places[scene][0];
  drawIcon($("#placeBtn i"), scene);
  const hint = $("#placeBtn").dataset.ambientMotion === "still" ? "环境已静止，可在场景菜单恢复动态" : "选择场景和环境动态";
  labelButton($("#placeBtn"), places[scene].join("，") + "。" + hint);
  document.querySelectorAll(".scene-btn").forEach(btn => {
    btn.setAttribute("aria-pressed", btn.dataset.scene === scene);
  });
  document.querySelectorAll(".cat").forEach(img => img.src = "/assets/cat-" + scene + ".webp");
}
export function syncAudioButton(enabled) {
  const button = $("#ambienceBtn");
  button.setAttribute("aria-pressed", enabled);
  labelButton(button, enabled ? "关闭环境音" : "打开环境音");
}
export function syncVoiceButton(enabled) {
  const button = $("#soundToggle");
  drawIcon(button.firstElementChild, enabled ? "volume" : "mute");
  button.setAttribute("aria-pressed", enabled);
  labelButton(button, enabled ? "关闭语音回应" : "打开语音回应");
}
export function setupRoom(state, setScene, toast) {
  drawControls();
  const canvas=$("#vrmCanvas"), quality=$("#qualityBtn"), snapshot=$("#stillBtn");
  canvas.addEventListener("resolutionchange",()=>{
    const hd=canvas.dataset.quality==="4k";
    quality.setAttribute("aria-pressed",hd);
    labelButton(quality,hd?"切换为流畅画质":"开启 4K 超清渲染");
    quality.querySelector("span").textContent=hd?"4K 超清":"流畅";
    $("#resolution").textContent=canvas.width+" × "+canvas.height;
  });
  quality.onclick=()=>state.vrm?.setUHD(!state.vrm.uhd);
  const modes = document.querySelectorAll(".scene-motion button");
  const showMode = mode => {
    modes.forEach(b => b.setAttribute("aria-pressed", b.dataset.motion === mode));
    $("#placeBtn").dataset.ambientMotion = mode;
    showPlace(state.scene);
  };
  showMode(motionPreference());
  modes.forEach(button => button.onclick = () => {
    const mode = button.dataset.motion;
    if (state.vrm) state.vrm.environment.motion = mode;
    try { localStorage.setItem("feeling-motion",mode); } catch {}
    showMode(mode);
  });
  snapshot.onclick=async()=>{
    snapshot.disabled=true;
    try {
      const image=await state.vrm.captureUHD();
      const link=document.createElement("a");
      link.href=URL.createObjectURL(image);
      link.download="Feeling-"+state.scene+"-"+Date.now()+".png";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),15000);
      openScenes(false);
    } catch { toast("暂时无法保存，请等画面载入完成后重试"); }
    finally { snapshot.disabled=false; }
  };
  const place = $("#placeBtn"), sceneBar = $("#sceneBar");
  const book = $("#actionBook"), actionBtn = $("#actionBtn");
  const expand = $("#expandBtn"), desk = $(".desk-pane");
  const openScenes = open => {
    sceneBar.hidden = !open;
    place.setAttribute("aria-expanded", open);
  };
  function setFrame(name) {
    state.framing = name;
    state.vrm?.setFraming(name);
    state.player?.setPerspective(state.scene,name);
    labelButton($("#framingBtn"), frames[name][0] + "，切换为" + frames[frames[name][1]][0]);
  }
  state.setRoomFrame=setFrame;
  const handButtons=$("#handInvites").querySelectorAll("button");
  const handHint=({kind,phase,title})=>{
    const who=state.persona.name;
    const message=phase==="met" ? ({five:"击掌",fist:"碰拳",hold:"牵着手",hug:"抱一会儿"})[kind] : phase==="ready" ? title : "";
    const status=$("#emotionLabel");
    if(message)status.dataset.hand=message;
    else delete status.dataset.hand;
    for(const b of handButtons)b.setAttribute("aria-pressed",String(b.dataset.pair===kind));
    if(book.hidden)return;
    $("#actionIntro").textContent=phase==="met" ? {five:"啪，击到了。",fist:"碰到了。",hold:"手心慢慢合上了，松开就好。",hug:"慢慢抱一会儿，松开就好。"}[kind] :
      kind ? `${title}，也可以按空格键。` :
      `${who}有 ${REGIONS.length} 个可互动部位、${actionsFor(state.personaId).length} 个动作。选上面的一项，等对方伸手再轻触回应。`;
  };
  $("#vrmCanvas").addEventListener("handchange",e=>handHint(e.detail));
  for(const b of handButtons){
    b.onclick=()=>{
      if(!state.vrm?.invite(b.dataset.pair))toast("等这次回应结束再试试。");
    };
    b.onkeydown=e=>{
      if(e.code!=="Space" || state.vrm?.contact?.kind!==b.dataset.pair)return;
      e.preventDefault();
      if(!e.repeat)state.vrm.meetKey(true);
    };
    b.onkeyup=b.onblur=()=>state.vrm?.meetKey(false);
  }
  const fillBook = () => {
    const all = actionsFor(state.personaId);
    const group = $("#actionFilter [aria-pressed=true]")?.textContent;
    const visible = chapters[group].flatMap(zone => REGION_GROUPS[zone]);
    const c=state.vrm?.contact;
    handHint({kind:c?.kind,phase:state.vrm?.invitePhase,title:c?.motion.title});
    const list = $("#actionList");
    list.replaceChildren();
    for (const region of visible) {
      const row = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = REGION_NAMES[region];
      row.append(title);
      for (const action of all.filter(a => a.region === region)) {
        const play = document.createElement("button");
        play.textContent = action.name;
        play.type = "button";
        play.dataset.action = action.id;
        play.onclick = () => {
          const part = state.vrm?.preview(action);
          if (!part) return;
          if (part === "leg" || part === "arm") setFrame("full");
          else if (part === "torso") setFrame("half");
          else setFrame("portrait");
        };
        row.append(play);
      }
      list.append(row);
    }
    list.scrollTop = 0;
  };
  function setBook(open) {
    if(open)state.concert?.stop();
    openScenes(false);
    book.hidden = !open;
    actionBtn.setAttribute("aria-expanded", open);
    desk.inert = open;
    if (open) {
      if (document.body.classList.contains("expanded")) setExpanded(false);
      fillBook();
      $("#closeBook").focus();
    } else actionBtn.focus();
  }
  const focusChat = $("#focusChat");
  function showChat(visible) {
    focusChat.setAttribute("aria-expanded", visible);
    labelButton(focusChat, visible ? "收起对话" : "展开对话");
    document.body.classList.toggle("quiet-view", !visible);
    if (visible) {
      const messages = $("#messages");
      messages.scrollTop = messages.scrollHeight;
    }
  }
  focusChat.onclick = () => showChat(document.body.classList.contains("quiet-view"));
  function setExpanded(on) {
    if (on === document.body.classList.contains("expanded")) return;
    if (on && !book.hidden) setBook(false);
    if (on && $("#chatView").hidden) $("#tabChat").click();
    document.body.classList.toggle("expanded", on);
    expand.setAttribute("aria-pressed", on);
    drawIcon(expand.firstElementChild, on ? "collapse" : "expand");
    labelButton(expand, on ? "返回分栏" : "进入沉浸对话");
    desk.inert = !book.hidden;
    showChat(true);
    if (!on && focusChat === document.activeElement) expand.focus();
  }
  expand.onclick = () => setExpanded(!document.body.classList.contains("expanded"));
  $("#framingBtn").onclick = () => {
    setFrame(frames[state.framing][1]);
    toast(frames[state.framing][0] + "镜头");
  };
  $("#closeBook").onclick = () => setBook(false);
  actionBtn.onclick = () => setBook(book.hidden);
  for (const label of Object.keys(chapters)) {
    const tab = document.createElement("button");
    tab.textContent = label;
    tab.type = "button";
    tab.setAttribute("aria-pressed", label === "脸和头发");
    tab.onclick = () => {
      for (const t of tab.parentElement.children) t.setAttribute("aria-pressed", t === tab);
      fillBook();
    };
    $("#actionFilter").append(tab);
  }
  $("#vrmCanvas").addEventListener("avatarready", () => { if (!book.hidden) fillBook(); });
  let timer;
  $("#vrmCanvas").addEventListener("reaction", ({detail: action}) => {
    const label = $("#emotionLabel");
    label.dataset.reaction = REGION_NAMES[action.region] + " · " + action.name;
    const active = $("#actionList .playing");
    if (active) active.classList.remove("playing");
    const btn = $("#actionList [data-action='" + action.id + "']");
    btn?.classList.add("playing");
    clearTimeout(timer);
    timer = setTimeout(() => {
      delete label.dataset.reaction;
      btn?.classList.remove("playing");
    }, action.duration * 1000);
  });

  for (const [id, [name, sound]] of Object.entries(places)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "scene-btn";
    btn.dataset.scene = id;
    btn.title=({lamp:"点一点窗边打盹的麦芽",rain:"点一下收音机，换个频道",
      morning:"轻触风铃的纸签",sunset:"点一下近岸的海水"})[id];
    btn.innerHTML = `<img src="/assets/${id}.webp" alt="" /><span>${name}<small>${sound}</small></span>`;
    btn.onclick = () => {
      setScene(id);
      localStorage.setItem("feeling-scene-" + state.personaId, id);
      openScenes(false);
      place.focus();
    };
    $(".scene-list").append(btn);
  }
  const slider = $("#volume");
  slider.value = localStorage.getItem("feeling-volume") ?? 65;
  state.ambience.setVolume(slider.valueAsNumber / 100);
  slider.oninput = () => {
    localStorage.setItem("feeling-volume", slider.value);
    state.ambience.setVolume(slider.valueAsNumber / 100);
    if (!state.ambience.enabled && slider.valueAsNumber) syncAudioButton(state.ambience.toggle(true));
  };
  $("#ambienceBtn").onclick = () => {
    if (slider.valueAsNumber === 0 && !state.ambience.enabled) { slider.value = 65; slider.oninput(); }
    else syncAudioButton(state.ambience.toggle());
  };
  place.onclick = () => {
    openScenes(sceneBar.hidden);
    if (!sceneBar.hidden) $(".scene-btn[aria-pressed=true]").focus();
  };
  document.addEventListener("pointerdown", e => {
    if (!sceneBar.contains(e.target) && !place.contains(e.target)) openScenes(false);
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (!$("#settingsDrawer").inert) $("#drawerClose").click();
    else if (!sceneBar.hidden) { openScenes(false); place.focus(); }
    else if (!book.hidden) setBook(false);
    else setExpanded(false);
  });
}
