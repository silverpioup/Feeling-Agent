/** Feeling Agent v4 — Full 3D Anime Sanctuary + Interactive Companion Agent.
 *
 *  - 3 distinct high-detail VRoid 3D anime characters via Three.js + @pixiv/three-vrm
 *  - Real Agent capabilities: inline breathing ritual (synced 1:1 with 3D avatar),
 *    thought-unpacking cards, 5-4-3-2-1 sensory grounding, room atmosphere & ambient
 *    soundscapes, editable companion memory, mood curve, and proactive check-ins
 *  - Local Qwen3-TTS / SenseVoice or the selected cloud audio services
 */
import { setupRoom, showPlace, syncVoiceButton } from "./js/room.js";
import { VRMDriver } from "/js/vrm-driver.js";
import { AmbienceEngine } from "/js/ambience.js";
import { StreamPlayer } from "/js/audio-player.js";
import { AsrClient } from "/js/asr.js";
import { ChatSocket } from "/js/ws.js";
import { setupConcert } from "./js/concert.js";
import { bindReading } from "/js/reading.js";

const $ = (sel) => document.querySelector(sel);

const el = {
  canvas: $("#vrmCanvas"),
  loader: $("#stageLoader"),
  loaderText: $("#stageLoaderText"),
  switcher: $("#companionSwitcher"),
  companionName: $("#companionName"),
  companionTagline: $("#companionTagline"),
  emotionLabel: $("#emotionLabel"),
  status: $("#status"),
  messages: $("#messages"),
  input: $("#messageInput"),
  composer: $("#composer"),
  sendButton: $("#sendButton"),
  stop: $("#stopTurn"),
  voiceButton: $("#voiceButton"),
  soundToggle: $("#soundToggle"),
  clearButton: $("#clearButton"),
  settingsButton: $("#settingsButton"),
  tabChat: $("#tabChat"),
  tabNotebook: $("#tabNotebook"),
  chatView: $("#chatView"),
  notebookView: $("#notebookView"),
};

const EMOTION_TEXT = {
  calm: "安静地听着",
  warm: "温柔地陪着你",
  sad: "陪你一起难过",
  angry: "替你感到不平",
  anxious: "陪你慢慢稳下来",
  hurt: "心疼你的委屈",
  happy: "真心替你开心",
  tired: "陪你歇一会儿",
  surprise: "认真听着呢",
};

const EMOTION_COLOR = {
  happy: "#d9b166",
  warm: "#d99b66",
  calm: "#8da9c4",
  anxious: "#a992c7",
  sad: "#7292b8",
  hurt: "#c98490",
  angry: "#d97a72",
  tired: "#8a8580",
};

const state = {
  sessionId: localStorage.getItem("feeling-session") || "",
  personaId: localStorage.getItem("feeling-persona") || "cheng",
  scene: localStorage.getItem("feeling-scene") || "lamp",
  framing: "portrait",
  persona: null,
  config: null,
  voiceEnabled: localStorage.getItem("feeling-voice") !== "0",
  autoMode: localStorage.getItem("feeling-automode") === "1",
  turnActive: false,
  speaking: false,
  vrm: null,
  ambience: new AmbienceEngine(),
  player: new StreamPlayer(),
  cues: [],
  readUntil: 0,
  socket: null,
  asr: null,
  currentStreamNode: null,
  turn: null,
  turnId: 0,
  typingTimer: null,
  activeBreathingStop: null,
};

/* ---------------------------------------------------------------- helpers */

function esc(text) {
  const d = document.createElement("div");
  d.textContent = text ?? "";
  return d.innerHTML;
}

function toast(text) {
  let node = $(".toast");
  if (!node) {
    node = document.createElement("div");
    node.className = "toast";
    document.body.append(node);
  }
  node.textContent = text;
  node.classList.add("show");
  clearTimeout(node._timer);
  node._timer = setTimeout(() => node.classList.remove("show"), 3200);
}

function setStatus(label) {
  el.status.textContent = ["正在这里陪你", "在听你说"].includes(label) ? "" : label;
}

function scrollMessages() {
  el.messages.classList.remove("other-speaker");
  if (el.messages.children.length > 1) el.messages.querySelector(".greeting")?.classList.remove("greeting");
  el.messages.scrollTop = el.messages.scrollHeight;
}

// A check-in becomes a regular chat turn as soon as the conversation starts.
function greet(text) {
  if (el.messages.children.length && !el.messages.querySelector(".greeting")) return;
  const greeting = text || state.persona?.greeting || "我在听。";
  const [first, ...rest] = greeting.split("\n");
  const item = document.createElement("article");
  item.className = "message assistant greeting";
  item.dataset.persona = state.personaId;
  const title = rest.length ? first : "你回来了。";
  item.innerHTML = `<img class="cat" alt="" src="/assets/cat-${state.scene}.webp">
    <h2>${esc(title)}</h2><p><span>${rest.length ? esc(first) : ""}</span>${esc(rest.length ? rest.join("\n") : first)}</p>`;
  el.messages.replaceChildren(item);
}

function addMessage(role, text, action = null, crisis = false) {
  const node = document.createElement("article");
  node.className = `message ${role}`;
  const actionHtml = action
    ? `<div class="action-note ${crisis ? "crisis" : ""}">${crisis ? "现在可以做：" : "如果你愿意，可以试试："}${esc(action)}</div>`
    : "";
  node.innerHTML = `<p>${esc(text)}</p>${actionHtml}`;
  node.dataset.persona = state.personaId;
  el.messages.append(node);
  scrollMessages();
  return node;
}

/* ---------------------------------------------------------------- 3D VRM Stage */

function initVRM() {
  state.vrm = new VRMDriver(el.canvas);
  state.concert=setupConcert(state,{interrupt,toast});
  state.vrm.audioRoom = state.ambience;
  state.vrm.onSettle = () => {
    if (!state.speaking && !state.turnActive) showEmotion("calm");
  };
  el.canvas.addEventListener("worlderror", () => toast("场景载入失败，请重新选择场景"));
  state.vrm.setAtmosphere(state.scene);

  const lipLoop = () => {
    if (!state.vrm || state.vrm.disposed) return;
    if(state.concert?.active){
      state.concert.tick();
    } else if (state.player.playing) {
      const frame = state.player.sample(cue => act(cue, true));
      state.vrm.setMouthEnergy(frame?.energy || 0, frame?.shape, frame?.hz);
    } else if (state.cues.length && state.vrm.vrm && state.vrm.persona===state.personaId && performance.now() >= state.readUntil) {
      const next = state.cues.shift();
      state.readUntil = performance.now() + next.read_ms;
      act(next, false);
    } else if (!state.speaking) {
      state.vrm.setMouthEnergy(0);
    }
    requestAnimationFrame(lipLoop);
  };
  requestAnimationFrame(lipLoop);
}

async function loadPersonaAvatar(persona) {
  if (!state.vrm || !persona?.avatar?.url) return;
  const request = state.avatarRequest = Symbol();
  state.vrm.resetMotion();
  setEmotion("warm", .55);
  el.loader.classList.remove("hidden");
  el.loaderText.textContent = `正在唤醒「${persona.name}」的 3D 形象…`;
  try {
    const loaded = await state.vrm.load(
      persona.avatar.url,
      {
        persona: persona.id,
        cameraOffsetY: persona.avatar.cameraOffsetY ?? 0,
        cameraDistance: persona.avatar.cameraDistance ?? 1.36,
      },
      (ratio) => {
        if (ratio > 0 && ratio < 1) {
          el.loaderText.textContent = `正在载入「${persona.name}」3D 模型 ${Math.round(ratio * 100)}%`;
        }
      }
    );
    if (!loaded) return;
    if (!state.vrm.environment.active) await state.vrm.worldReady;
    if (request !== state.avatarRequest) return;
    state.vrm.setFraming(state.framing);
    el.canvas.dispatchEvent(new Event("avatarready"));
    // The user can send during an initial shader build. Rejoin the live
    // audio position rather than making the previous rig speak for them.
    const turn=state.turn;
    if(turn && state.speaking)state.vrm.setSpeaking(true);
    if(turn?.receipt && turn.played<0)state.vrm.receive(turn.receipt.attention,turn.receipt.listen);
    if(turn?.plan && turn.played<0)state.vrm.consider(turn.plan);
    if(turn?.heldCue) {
      const [cue,audible]=turn.heldCue;
      delete turn.heldCue;
      act(cue,audible);
    }
    if (!state.vrm.returning && !state.turnActive && !state.speaking && !turn && !state.cues.length) state.vrm.perform({ gesture: persona.id === "lin" ? "nod" : persona.id === "nuan" ? "cheer" : "wave" });
  } catch (err) {
    if (request !== state.avatarRequest) return;
    state.currentVrmUrl = null;
    console.error("[vrm] failed to load model:", err);
    toast(`3D 模型加载失败：${err.message}`);
  } finally {
    if (request === state.avatarRequest) el.loader.classList.add("hidden");
  }
}

function showEmotion(emotion) {
  el.emotionLabel.textContent = emotion === "warm" || emotion === "calm"
    ? ({ cheng: "在听你说", lin: "安静地听着", nuan: "陪着你呢" }[state.personaId] || "我在听")
    : EMOTION_TEXT[emotion] || EMOTION_TEXT.calm;
}

function setEmotion(emotion = "warm", intensity = 0.55, expression) {
  showEmotion(emotion);
  state.vrm?.setEmotion(emotion, intensity, expression);
}

function act(cue, audible) {
  if(state.turn && (!state.vrm?.vrm || state.vrm.persona!==state.personaId)){
    state.turn.heldCue=[cue,audible];
    return;
  }
  showEmotion(cue.emotion);
  state.vrm?.deliver(cue, audible);
  if (state.turn) state.turn.played = cue.index;
}

function clearCues() {
  state.cues.length = 0;
  state.readUntil = 0;
}

function setScene(scene) {
  if (!["lamp", "rain", "sunset", "morning"].includes(scene)) scene = "lamp";
  state.scene = scene;
  localStorage.setItem("feeling-scene", scene);
  document.body.dataset.scene = scene;
  state.vrm?.setAtmosphere(scene);
  state.ambience.setScene(scene);
  state.player.setPerspective(scene, state.framing);
  showPlace(scene);
}

/* ---------------------------------------------------------------- Personas */

function renderCompanionSwitcher() {
  const list = state.config?.personas || [];
  el.switcher.innerHTML = "";
  for (const p of list) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `companion-tab ${p.id === state.personaId ? "active" : ""}`;
    btn.setAttribute("aria-pressed", p.id === state.personaId);
    btn.setAttribute("aria-label", p.name);
    btn.title = p.name + "，" + p.tagline;
    const portrait = document.createElement("img");
    portrait.alt = "";
    portrait.src = "/assets/" + encodeURIComponent(p.id) + ".webp";
    portrait.onerror = () => btn.textContent = p.name;
    btn.append(portrait);
    btn.addEventListener("click", () => switchPersona(p.id));
    el.switcher.append(btn);
  }
}

async function switchPersona(personaId) {
  if (personaId === state.personaId) return;
  interrupt();
  clearCues();
  state.activeBreathingStop?.();
  delete el.emotionLabel.dataset.reaction;
  state.concert?.forget();
  state.personaId = personaId;
  localStorage.setItem("feeling-persona", personaId);
  state.socket?.setPersona(personaId);
  state.socket?.send({ type: "set_persona", persona: personaId });
  renderCompanionSwitcher();
  const persona = state.config?.personas?.find((p) => p.id === personaId);
  if (persona) {
    await applyPersona(persona, false);
  }
}

async function applyPersona(persona, silent = false) {
  state.persona = persona;
  updateVoiceChoices(persona);
  const lastSpeaker = el.messages.querySelector(".message:last-of-type")?.dataset.persona;
  el.messages.classList.toggle("other-speaker", !!lastSpeaker && lastSpeaker !== persona.id);
  el.companionName.textContent = persona.name || "澄";
  el.companionTagline.textContent = persona.tagline || "";
  document.title = `${persona.name || "澄"} · Feeling`;
  if (!silent || !el.messages.children.length) greet(persona.greeting);
  if (!silent && persona.default_scene) {
    setScene(localStorage.getItem("feeling-scene-" + persona.id) || persona.default_scene);
  }
  if (persona.avatar?.url && state.currentVrmUrl !== persona.avatar.url) {
    state.currentVrmUrl = persona.avatar.url;
    await loadPersonaAvatar(persona);
  }
}

/* ---------------------------------------------------------------- Interactive Agent Widgets */

function renderAgentWidget(widget) {
  if (!widget || !widget.kind) return;
  switch (widget.kind) {
    case "breathing":
      renderBreathingWidget(widget);
      break;
    case "thought_card":
      renderThoughtCardWidget(widget.card);
      break;
    case "grounding":
      renderGroundingWidget(widget);
      break;
    case "atmosphere":
      setScene(widget.scene);
      if(!widget.quiet)renderStrip("空间氛围", widget.reason || `已切换为「${widget.label}」`);
      break;
    case "memory_saved":
      if(widget.key?.startsWith("约定·")) renderStrip("约好了", `你说「${widget.key.slice(3)}」，我们就${widget.value}。`);
      else renderStrip("已记进手账", `${widget.key}：${widget.value}`);
      break;
    case "journal_saved":
      renderStrip("心情手账", `已为你记下此刻的感受`);
      break;
    default:
      break;
  }
  scrollMessages();
}

function renderStrip(tag, text) {
  const div = document.createElement("div");
  div.className = "agent-strip";
  div.innerHTML = `<strong>${esc(tag)}</strong><span>${esc(text)}</span>`;
  el.messages.append(div);
}

function renderBreathingWidget(cfg) {
  if (state.activeBreathingStop) state.activeBreathingStop();

  const patterns = {
    "4-7-8": [
      { phase: "inhale", label: "轻轻吸气", secs: 4 },
      { phase: "hold", label: "安稳停住", secs: 7 },
      { phase: "exhale", label: "缓缓呼出", secs: 8 },
    ],
    box: [
      { phase: "inhale", label: "吸气", secs: 4 },
      { phase: "hold", label: "停顿", secs: 4 },
      { phase: "exhale", label: "呼气", secs: 4 },
      { phase: "hold", label: "停顿", secs: 4 },
    ],
    sigh: [
      { phase: "inhale", label: "深吸一口气", secs: 4 },
      { phase: "exhale", label: "像叹气一样长长呼出", secs: 6 },
    ],
  };
  const steps = patterns[cfg.pattern] || patterns["4-7-8"];
  const totalCycles = cfg.cycles || 3;

  const box = document.createElement("div");
  box.className = "agent-widget";
  box.innerHTML = `
    <div class="widget-head">
      <div>
        <div class="widget-tag">跟着我一起呼吸</div>
        <h4 class="widget-title">${esc(cfg.pattern || "4-7-8")} 慢呼吸陪伴</h4>
        <p class="widget-sub">${esc(cfg.reason || "跟着我的节奏，一起把紧绷的肩膀松下来。")}</p>
      </div>
    </div>
    <div class="breath-body">
      <div class="breath-orb-wrap">
        <div class="breath-orb"></div>
        <span class="breath-count">准备</span>
      </div>
      <div class="breath-info">
        <div class="breath-phase">点击开始，我会陪你同步呼吸</div>
        <div class="breath-progress">共 ${totalCycles} 轮</div>
        <button type="button" class="widget-btn primary breath-toggle">开始呼吸</button>
      </div>
    </div>
  `;
  el.messages.append(box);

  const orb = box.querySelector(".breath-orb");
  const countEl = box.querySelector(".breath-count");
  const phaseEl = box.querySelector(".breath-phase");
  const progEl = box.querySelector(".breath-progress");
  const btn = box.querySelector(".breath-toggle");

  let running = false;
  let rafId = null;

  const stop = (finished = false) => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    state.vrm?.setBreathingSync(null);
    orb.style.transform = "scale(1)";
    btn.textContent = finished ? "再来一轮" : "开始呼吸";
    if (finished) {
      countEl.textContent = "完成";
      phaseEl.textContent = "很好，肩膀有没有松下来一点？";
      setEmotion("warm", 0.6);
    }
  };

  state.activeBreathingStop = () => stop(false);

  const start = () => {
    state.concert?.stop();
    running = true;
    btn.textContent = "暂停";
    setEmotion("calm", 0.5);
    let cycle = 1;
    let stepIdx = 0;
    let stepStart = performance.now();

    const frame = (now) => {
      if (!running) return;
      const step = steps[stepIdx];
      const elapsed = (now - stepStart) / 1000;
      if (elapsed >= step.secs) {
        stepIdx += 1;
        if (stepIdx >= steps.length) {
          stepIdx = 0;
          cycle += 1;
          if (cycle > totalCycles) {
            stop(true);
            return;
          }
        }
        stepStart = now;
        rafId = requestAnimationFrame(frame);
        return;
      }
      const p = elapsed / step.secs;
      const remain = Math.ceil(step.secs - elapsed);
      const level = step.phase === "inhale" ? p : step.phase === "exhale" ? (1 - p) : 1.0;

      orb.style.transform = `scale(${0.78 + level * 0.62})`;
      countEl.textContent = String(remain);
      phaseEl.textContent = step.label;
      progEl.textContent = `第 ${cycle} / ${totalCycles} 轮`;

      // Drive the 3D anime character's chest & shoulders 1:1 with the breathing ring!
      state.vrm?.setBreathingSync({ phase: step.phase, level });
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
  };

  btn.addEventListener("click", () => {
    if (running) stop(false);
    else start();
  });
}

function renderThoughtCardWidget(card) {
  if (!card) return;
  const box = document.createElement("div");
  box.className = "agent-widget";
  box.innerHTML = `
    <div class="widget-head">
      <div>
        <div class="widget-tag">已记入手账</div>
        <h4 class="widget-title">帮你把心里打结的部分轻轻理开</h4>
      </div>
    </div>
    <div class="unpack-grid">
      <div class="unpack-row"><label>正在压着你的事</label><div>${esc(card.situation)}</div></div>
      ${card.hurt ? `<div class="unpack-row"><label>真正戳痛你的点</label><div>${esc(card.hurt)}</div></div>` : ""}
      ${card.reframe ? `<div class="unpack-row"><label>温柔而清醒的视角</label><div>${esc(card.reframe)}</div></div>` : ""}
      ${card.let_go ? `<div class="unpack-row"><label>今晚可以先放下的重担</label><div>${esc(card.let_go)}</div></div>` : ""}
    </div>
  `;
  el.messages.append(box);
}

function renderGroundingWidget(cfg) {
  const items = [
    "看看四周，找 5 件此刻映入眼帘的小物件",
    "伸手触摸 4 种不同的触感（衣服、桌面、杯壁、头发）",
    "静下来听 3 种周围细微的声音",
    "轻轻闻 2 种空气里或手边的气味",
    "做 1 次慢吞咽或喝一小口温水，感受自己安稳地在这里",
  ];
  const box = document.createElement("div");
  box.className = "agent-widget";
  box.innerHTML = `
    <div class="widget-head">
      <div>
        <div class="widget-tag">感官练习</div>
        <h4 class="widget-title">5-4-3-2-1 回到此刻</h4>
        <p class="widget-sub">${esc(cfg.reason || "思绪太乱时，我们慢慢把注意力拉回此刻的身体和房间。")}</p>
      </div>
    </div>
    <div class="grounding-list">
      ${items.map((txt) => `<label class="grounding-item"><input type="checkbox" /><span>${esc(txt)}</span></label>`).join("")}
    </div>
  `;
  box.querySelectorAll("input").forEach((cb) => {
    cb.addEventListener("change", () => {
      cb.closest(".grounding-item").classList.toggle("done", cb.checked);
      const allDone = [...box.querySelectorAll("input")].every((c) => c.checked);
      if (allDone) {
        setEmotion("warm", 0.65);
        toast("做得很好，你已经稳稳回到此刻了");
      }
    });
  });
  el.messages.append(box);
}

/* ---------------------------------------------------------------- Voice Fallback */

let availableVoices = [];
function refreshVoices() { availableVoices = speechSynthesis?.getVoices?.() || []; }
refreshVoices();
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = refreshVoices;

function selectChineseVoice() {
  const zh = availableVoices.filter((v) => /^zh/i.test(v.lang));
  const preferred = [/Xiaoxiao/i, /Xiaoyi/i, /Yunxi/i, /Yaoyao/i, /Tingting/i, /Chinese/i];
  const score = (v) => {
    const idx = preferred.findIndex((re) => re.test(v.name));
    return idx < 0 ? 99 : idx;
  };
  return zh.sort((a, b) => score(a) - score(b))[0] || availableVoices[0];
}

function setSpeaking(active) {
  state.speaking = active;
  state.vrm?.setSpeaking(active && state.vrm.persona===state.personaId);
  state.ambience.setDucking(active);
  document.body.classList.toggle("speaking", active);
}

function browserSpeak(text) {
  if (state.config?.local || !state.voiceEnabled || !window.speechSynthesis || !text) return;
  stopVoice();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN";
  u.voice = selectChineseVoice() || null;
  u.rate = ({ lin: .87, cheng: .99, nuan: 1.03 })[state.personaId] ?? .94;
  setSpeaking(true);
  // Gentle synthetic mouth pulse during browser fallback
  clearInterval(window.__fallbackLip);
  window.__fallbackLip = setInterval(() => {
    if (state.speaking) state.vrm?.setMouthEnergy(0.25 + Math.random() * 0.45);
  }, 95);
  state.utterance = u;
  u.onend = u.onerror = () => {
    if (state.utterance !== u) return;
    state.utterance = null;
    if (!state.turnActive) state.turn = null;
    syncSend();
    clearInterval(window.__fallbackLip);
    setSpeaking(false);
    setStatus("正在这里陪你");
  };
  setStatus("正在轻声回应");
  speechSynthesis.speak(u);
}

function stopVoice() {
  state.utterance = null;
  clearInterval(window.__audioDrain);
  window.speechSynthesis?.cancel();
  clearInterval(window.__fallbackLip);
  state.player.stop();
  setSpeaking(false);
}

/* ---------------------------------------------------------------- Turn Flow */

function beginAssistantNode() {
  const node = document.createElement("article");
  node.className = "message assistant";
  node.dataset.persona = state.personaId;
  node.innerHTML = '<p><span class="stream-text"></span><span class="stream-cursor"></span></p>';
  el.messages.append(node);
  scrollMessages();
  state.currentStreamNode = node;
  return node.querySelector(".stream-text");
}

function finalizeAssistantNode(action, crisis = false) {
  const node = state.currentStreamNode;
  state.currentStreamNode = null;
  if (!node) return;
  if(!node.querySelector(".stream-text")?.textContent && !action && !node.querySelector(".sources,.lookup-offer,.activity-link")) {
    node.remove();
    return;
  }
  node.querySelector(".stream-cursor")?.remove();
  if(!node.querySelector(".stream-text")?.textContent)node.querySelector("p")?.remove();
  if (action) {
    const card = document.createElement("div");
    card.className = `action-note ${crisis ? "crisis" : ""}`;
    card.textContent = crisis ? `现在可以做：${action}` : `如果你愿意，可以试试：${action}`;
    node.append(card);
  }
  scrollMessages();
}

// A sound check is one cancellable turn, without writing chat bubbles,
// switching on automatic replies, or passing through the text generator.
function updateVoiceChoices(persona) {
  const row=$("#voiceSelectRow"), select=$("#voiceSelect");
  const options=state.config?.voice_options?.[persona.id];
  row.hidden=!state.config?.tts_enabled || !options;
  if(row.hidden)return;
  const selected=localStorage.getItem("feeling-voice-"+persona.id);
  $("#voiceOwner").textContent=persona.name+"的音色";
  select.replaceChildren(...Object.entries(options).map(([speaker,description])=>
    new Option(description,speaker,false,speaker===selected)));
  select.onchange=()=>{
    if(state.turn?.preview)interrupt();
    localStorage.setItem("feeling-voice-"+persona.id,select.value);
    if(state.speaking || state.turnActive)toast("下次回应会用这个声音。");
  };
  previewUI();
}

function chosenVoice() {
  return state.config.local ? $("#voiceSelect")?.value : undefined;
}

function previewUI() {
  if(!state.config?.local || !state.config.tts_enabled)return;
  const group=$("#voiceSamples");
  group.hidden=false;
  const active=state.turn?.preview ? state.turn.situation : "";
  const busy=!active && !!(state.turn || state.speaking || state.turnActive || state.asr?.mode==="push");
  const name=state.persona?.name||"伙伴";
  for(const btn of group.querySelectorAll("[data-audition]")){
    const here=btn.dataset.audition===active;
    btn.disabled=busy;
    btn.setAttribute("aria-pressed",String(here));
    btn.setAttribute("aria-label",(here?"停止试听":"试听")+name+"的"+btn.textContent+"语气");
  }
  const note=active ? (state.speaking?"再点一次停止，也可以直接换一段。":"正在准备声音，再点一次可取消。")
    : busy?"对话结束后可以试听。":"点选一段试听，不会写入对话。";
  if($("#voiceDetail").textContent!==note)$("#voiceDetail").textContent=note;
}

function previewVoice(event) {
  state.concert?.stop();
  const situation=event.currentTarget.dataset.audition;
  if(state.turn?.preview) {
    const stop=state.turn.situation===situation;
    interrupt();
    if(stop)return;
  }
  if(!state.config?.local || state.turn || state.turnActive || state.speaking)return;
  if(!state.player.ensureContext())return toast("浏览器未能播放本机语音。");
  if(!state.socket?.send({type:"voice_sample", situation, voice_id:chosenVoice()}))
    return toast("正在连接本机服务，请稍后再试。");
  clearCues();
  state.vrm?.resetMotion();
  state.turnId++;
  state.turn={preview:true,situation,score:[],played:-1,text:"",audioScheduled:false};
  previewUI();
}

function syncSend() {
  const busy = !!(state.turn || state.turnActive || state.speaking);
  el.stop.hidden = !busy || !!el.input.value.trim();
  el.sendButton.hidden = !el.stop.hidden;
  el.sendButton.disabled = false;
}

function interrupt() {
  state.concert?.stop();
  clearCues();
  if (!state.turn && !state.speaking && !state.turnActive) return;
  state.socket?.send({ type: "interrupt" });
  state.turnActive = false;
  state.turn = null;
  el.sendButton.disabled = false;
  stopVoice();
  previewUI();
  state.vrm?.resetMotion();
  syncSend();
  finalizeAssistantNode(null);
  setStatus("在听你说");
}

async function send(text, lookup) {
  text = (text || "").trim();
  if (!text) return;
  switchDeskTab("chat");
  if(state.concert?.active){
    if(state.concert.command(text)){el.input.value="";resizeInput();return}
    state.concert.stop();
    if(/^(?:请|可以|先|好了|好啦|行了|够了|，|,|嗯)*(?:停|停下|停一停|停止|暂停|到这里|结束|不要唱了|别唱了|别跳了|不跳了|不唱了)(?:吧|啦|了|一下|就好|音乐|唱歌|跳舞|表演|[！。!，, ])*$/.test(text)){
      el.input.value="";resizeInput();return;
    }
  }
  if (state.turn || state.speaking) interrupt();
  clearCues();
  if (state.voiceEnabled) state.player.ensureContext();
  clearTimeout(state.typingTimer);
  state.turnActive = true;
  if(!lookup)el.input.value = "";
  syncSend();
  resizeInput();
  addMessage("user", text);
  setStatus("正在认真听你说…");
  state.vrm?.resetMotion();
  state.vrm?.setThinking(true);

  const streamText = beginAssistantNode();
  state.turn = {
    streamText,
    action: null,
    crisis: false,
    audioScheduled: false,
    gotMeta: false,
    score: [],
    played: -1,
    text: "",
  };

  const sent = state.socket?.send({ type: "user_text", text, scene:state.scene, want_audio: state.voiceEnabled, voice_id:chosenVoice(),
    adult:state.config.local && state.adult===true,
    adult_fresh:state.config.local && state.adult===true && state.adultFresh===true,
    lookup: state.config.local ? lookup : undefined,
    suggest_lookup: state.reading?.enabled(),
    moment: state.config.local ? {...state.vrm?.dialogueContext?.(),...state.concert?.recent()} : undefined });
  if (sent) {
    if(state.adult)state.adultFresh=false;
    state.turnId++;
    syncSend();
  } else {
    streamText.textContent = "我还在，但后端服务暂时断开了，请稍等重连后再试一次。";
    state.turnActive = false;
    el.sendButton.disabled = false;
    finalizeAssistantNode(null);
    state.turn = null;
    state.vrm?.resetMotion();
    setStatus("等待服务连接");
    syncSend();
  }
}

function handleSocketMessage(msg) {
  // Each accepted text turn or voice sample increments the socket's turn counter. Ignore
  // late audio, expressions and cancellation acknowledgments for older turns.
  if (typeof msg.turn === "number" && msg.turn !== state.turnId) return;
  const turn = state.turn;
  if(msg.type==="adult_off"){
    if(state.adult){setAdult(false);toast("已关闭成人话题。")}
    return;
  }
  if (!turn && ["activity","receive", "intent", "recall", "checking", "lookup_offer", "sources", "invitation", "meta", "reply_delta", "header", "chunk", "end", "performance", "audio_error"].includes(msg.type)) return;
  switch (msg.type) {
    case "receive":
      turn.receipt=msg;
      if(state.vrm?.persona===state.personaId)state.vrm.receive(msg.attention,msg.listen);
      showEmotion("calm");
      break;
    case "intent":
      turn.plan=msg;
      if(state.vrm?.persona===state.personaId)state.vrm.consider(msg);
      break;
    case "recall":
      setStatus("在回想刚才聊过的事…");
      break;
    case "checking":
      turn.plan={goal:"查证",beat:"垂眸"};
      if(state.vrm?.persona===state.personaId)state.vrm.consider(turn.plan);
      setStatus("正在查资料…");
      break;
    case "lookup_offer":
      state.vrm?.finishConsideration?.();
      if(state.currentStreamNode)state.reading?.offer(state.currentStreamNode,msg);
      break;
    case "sources":
      if(msg.error)state.vrm?.finishConsideration?.();
      else setStatus("正在读资料…");
      if(state.currentStreamNode)state.reading?.sources(state.currentStreamNode,msg);
      scrollMessages();
      break;
    case "activity":
      state.vrm?.finishConsideration?.();
      if(state.currentStreamNode)state.concert.action(state.currentStreamNode,msg.mode,msg);
      if(msg.mode!=="menu")turn.activity=msg;
      break;
    case "invitation":
      if(msg.name==="unwind" && state.currentStreamNode)state.concert.action(state.currentStreamNode,"menu");
      if(msg.name==="breathe" && state.currentStreamNode){
        const btn=document.createElement("button");
        btn.className="breath-option";
        btn.textContent="一起慢呼吸";
        btn.onclick=()=>{interrupt();btn.remove();$("#ritualBreath").click()};
        state.currentStreamNode.append(btn);
      }
      break;
    case "meta":
      state.vrm?.setThinking(false);
      if (turn && !turn.gotMeta) {
        turn.gotMeta = true;
        turn.action = msg.action;
        turn.crisis = msg.crisis;
        if (!msg.scored) {
          setEmotion(msg.emotion || "warm", msg.intensity ?? .55, msg.expression);
          state.vrm?.perform(msg.crisis ? { gesture: "nod" } : msg.motion);
        } else {
          // Receive the news with the eyes. Save the reply gesture for playback.
          setEmotion(msg.emotion, Math.min(.28, msg.intensity), msg.expression);
        }
        setStatus(turn.crisis ? "此刻最重要的是你的安全" : "正在回应你");
      }
      break;
    case "performance":
      turn.score.push(msg.cue);
      if (!msg.audible || !state.voiceEnabled || turn.audioFailed) state.cues.push(msg.cue);
      break;
    case "reply_delta":
      if (turn) {
        turn.text += msg.text || "";
        turn.streamText.textContent = turn.text;
        scrollMessages();
      }
      break;
    case "tool": {
      const labels = {
        start_breathing: "正在准备呼吸引导…",
        unpack_thought: "正在帮你整理思绪卡…",
        start_grounding: "正在准备感官着陆练习…",
        set_atmosphere: "正在调整房间氛围…",
        remember_fact: "正在记下这件事…",
        journal_add: "正在写入心情手账…",
        recall: "正在回忆你们聊过的事…",
      };
      setStatus(labels[msg.name] || "正在陪伴处理…");
      break;
    }
    case "widget":
      renderAgentWidget(msg.widget);
      break;
    case "reply_end":
      if (turn) {
        state.turnActive = false;
        el.sendButton.disabled = false;
        finalizeAssistantNode(turn.action, turn.crisis);
        if (!turn.audioScheduled) setStatus("正在这里陪你");
        if (!state.voiceEnabled || msg.audible === false || turn.audioFailed) state.turn = null;
        if(turn.activity)void state.concert.start(turn.activity.mode,turn.activity);
      }
      break;
    case "header": {
      if (turn) turn.audioScheduled = true;
      if (!state.voiceEnabled && !turn.preview || turn.audioFailed) break;
      const ok = state.player.start(msg.sample_rate || 24000);
      if (!ok) {
        if (turn.preview) {
          interrupt();
          toast("浏览器未能播放本机语音。");
        } else if (state.config.local) {
          turn.audioFailed = true;
          state.cues.push(...turn.score);
        } else if (!state.player.playing) browserSpeak(turn.text);
        break;
      }
      setSpeaking(true);
      previewUI();
      setStatus(turn.preview?"正在试听":"正在轻声回应");
      break;
    }
    case "chunk": {
      const bin = atob(msg.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      state.player.feed(bytes, msg.energy || [], msg);
      break;
    }
    case "end":
      if (!state.player.playing) {
        if (!state.turnActive) state.turn = null;
        break;
      }
      clearInterval(window.__audioDrain);
      window.__audioDrain = setInterval(() => {
        if (state.player.ended || !state.speaking) {
          clearInterval(window.__audioDrain);
          window.__audioDrain = null;
          setSpeaking(false);
          state.player.stop();
          setStatus("正在这里陪你");
          state.turn = null;
          syncSend();
          previewUI();
        }
      }, 120);
      break;
    case "audio_error":
      if (turn?.preview) {
        interrupt();
        toast("这次没能试听，请检查本机语音状态。");
        break;
      }
      if (state.player.playing) stopVoice();
      if (state.config.local) {
        turn.audioFailed = true;
        if (state.voiceEnabled) {
          toast(msg.message || "本地语音暂时不可用，已保留文字。");
          state.cues.push(...turn.score.filter(cue => cue.index > turn.played));
        }
        if (!state.turnActive) state.turn = null;
        break;
      }
      if (turn && !turn.audioScheduled) {
        browserSpeak(turn.text);
      }
      break;
    case "interrupted":
      if (!turn && !state.speaking) break;
      state.vrm?.resetMotion();
      stopVoice();
      state.turnActive = false;
      el.sendButton.disabled = false;
      state.turn = null;
      finalizeAssistantNode(null);
      setStatus("在听你说");
      break;
    case "error":
      interrupt();
      toast(msg.message || "出了点小问题");
      break;
    default:
      break;
  }
}

/* ---------------------------------------------------------------- Notebook (Insights) */

function switchDeskTab(tab) {
  const isChat = tab === "chat";
  el.tabChat.classList.toggle("active", isChat);
  el.tabNotebook.classList.toggle("active", !isChat);
  el.tabChat.setAttribute("aria-selected", isChat);
  el.tabNotebook.setAttribute("aria-selected", !isChat);
  el.chatView.hidden = !isChat;
  el.notebookView.hidden = isChat;
  if (!isChat) loadNotebook();
}

async function loadNotebook() {
  try {
    const res = await fetch(`/api/insights?session_id=${encodeURIComponent(state.sessionId)}`);
    const data = await res.json();
    renderMoodChart(data.mood_timeline || []);
    renderFacts(data.facts || []);
    renderThoughtCards(data.thought_cards || []);
    renderJournal(data.journal || []);
  } catch (err) {
    console.warn("[notebook] failed:", err);
  }
}

function renderMoodChart(points) {
  const wrap = $("#moodChart");
  if (!points.length) {
    wrap.innerHTML = '<p class="empty-note">聊过几轮后，这里会温柔地勾勒出你近期的情绪起伏轨迹。</p>';
    return;
  }
  const w = 420;
  const h = 84;
  const pad = 12;
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => {
    const x = pad + i * step;
    // Map valence roughly: happy/warm high, calm mid, sad/hurt/anxious/angry lower
    const valMap = { happy: 0.9, warm: 0.78, calm: 0.56, tired: 0.36, anxious: 0.28, hurt: 0.24, sad: 0.18, angry: 0.22 };
    const v = valMap[p.emotion] ?? 0.5;
    const y = pad + (1 - v) * (h - pad * 2);
    return { x, y, color: EMOTION_COLOR[p.emotion] || "#8da9c4", emotion: p.emotion, snippet: p.snippet };
  });
  const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const dots = coords.map((c, index) => `<g role="button" tabindex="0" aria-label="第 ${index + 1} 条对话">
    <circle cx="${c.x}" cy="${c.y}" r="13" fill="transparent"/>
    <circle cx="${c.x}" cy="${c.y}" r="5" fill="${c.color}" />
  </g>`).join("");
  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="84" aria-label="情绪温度曲线">
      <line x1="${pad}" y1="${h / 2}" x2="${w - pad}" y2="${h / 2}" stroke="var(--border)" stroke-dasharray="3 4" />
      <path d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />
      ${dots}
    </svg>
    <div class="mood-legend" aria-live="polite">最近 ${points.length} 次对话</div>
  `;
  const dotsUI = wrap.querySelectorAll("g");
  dotsUI.forEach((dot, i) => {
    const reveal = () => {
      for (const item of dotsUI) item.classList.toggle("selected", item === dot);
      wrap.querySelector(".mood-legend").textContent = coords[i].snippet || coords[i].emotion;
    };
    dot.onclick = dot.onpointerenter = dot.onfocus = reveal;
    dot.onkeydown = e => {
      if (["Enter", " "].includes(e.key)) { e.preventDefault(); reveal(); }
    };
  });
}

function renderFacts(facts) {
  const list = $("#factList");
  if (!facts.length) {
    list.innerHTML = state.config.local ? '<p class="empty-note">你可以在下方留一张卡片，也可以在聊天时说「记住，以后叫我阿棠」。</p>' : '<p class="empty-note">还没有记录。你在聊天中提到的重要的人、压力或喜好，会记在这里。</p>';
    return;
  }
  list.innerHTML = "";
  for (const f of facts) {
    const chip = document.createElement("div");
    chip.className = "fact-chip";
    chip.innerHTML = `<strong>${esc(f.key)}</strong><span>${esc(f.value)}</span><button class="fact-del" type="button" title="删除" aria-label="删除${esc(f.key)}">×</button>`;
    chip.querySelector(".fact-del").addEventListener("click", async () => {
      await fetch(`/api/memory/facts?session_id=${encodeURIComponent(state.sessionId)}&key=${encodeURIComponent(f.key)}`, { method: "DELETE" });
      loadNotebook();
    });
    list.append(chip);
  }
}

function renderThoughtCards(cards) {
  const list = $("#thoughtCardList");
  if (!cards.length) {
    list.innerHTML = '<p class="empty-note">在对话中选择「理思绪」，一起梳理遇到的事。</p>';
    return;
  }
  list.innerHTML = cards.map((c) => {
    const when = new Date(c.created_at * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    return `
      <div class="saved-card">
        <div><strong>${esc(c.situation)}</strong></div>
        ${c.hurt ? `<div>委屈点：${esc(c.hurt)}</div>` : ""}
        ${c.reframe ? `<div>温柔视角：${esc(c.reframe)}</div>` : ""}
        ${c.let_go ? `<div>先放下的：${esc(c.let_go)}</div>` : ""}
        <div class="meta">${when}</div>
      </div>`;
  }).join("");
}

function renderJournal(entries) {
  const list = $("#journalList");
  if (!entries.length) {
    list.innerHTML = '<p class="empty-note">还没有心情手账。聊天时说“帮我记下今天的心情”即可自动归档。</p>';
    return;
  }
  list.innerHTML = entries.slice().reverse().map((e) => {
    const when = new Date(e.created_at * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    return `<div class="saved-card"><div>${esc(e.text)}</div><div class="meta">${when} · ${esc(EMOTION_TEXT[e.emotion] || e.emotion)}</div></div>`;
  }).join("");
}

/* ---------------------------------------------------------------- Controls & Settings */

function resizeInput() {
  el.input.style.height = "auto";
  el.input.style.height = Math.min(el.input.scrollHeight, 120) + "px";
}

function setAdult(on) {
  state.adult=on===true;
  state.adultFresh=true;
  document.body.toggleAttribute("data-adult",state.adult);
  $("#adultToggle").checked=state.adult;
  $("#ageConfirm").checked=false;
  $("#adultEnable").disabled=true;
  el.settingsButton.setAttribute("aria-label",state.adult?"设置，成人话题已开启":"设置");
}

function setupAdult(){
  const sheet=$("#adultDialog"), toggle=$("#adultToggle"),confirm=$("#ageConfirm");
  $("#adultSettings").hidden=false;
  setAdult(false);
  toggle.onchange=()=>{
    if(!toggle.checked){
      if(state.adult && (state.turn || state.speaking))interrupt();
      setAdult(false);toast("已关闭成人话题。");return;
    }
    setAdult(false);
    sheet.showModal();confirm.focus();
  };
  confirm.onchange=()=>$("#adultEnable").disabled=!confirm.checked;
  $("#adultCancel").onclick=()=>sheet.close();
  $("#adultEnable").onclick=()=>{
    if(!confirm.checked || !sheet.open)return;
    setAdult(true);sheet.close();toast("成人话题已开启，仅本页有效。");
  };
  sheet.onclose=()=>{confirm.checked=false;$("#adultEnable").disabled=true;toggle.focus({preventScroll:true})};
  window.addEventListener("pageshow",e=>{if(e.persisted)setAdult(false)});
}
function bindUI() {
  el.stop.onclick = interrupt;
  el.tabChat.addEventListener("click", () => switchDeskTab("chat"));
  el.tabNotebook.addEventListener("click", () => switchDeskTab("notebook"));

  el.composer.addEventListener("submit", (e) => {
    e.preventDefault();
    if(el.input.value.trim())send(el.input.value);
  });
  el.input.addEventListener("input", () => {
    resizeInput();
    syncSend();
    // No unfinished text is sent. After idle release, warm up while typing.
    if(state.config?.local && !state.turn && performance.now()-(state.lastWarm||0)>60000) {
      state.socket?.send({type:"warm",voice:state.voiceEnabled});
      state.lastWarm=performance.now();
    }
    if (state.vrm && !state.speaking && !state.turnActive && !state.concert?.active) {
      state.vrm.setListening(el.input.value.trim().length > 0);
      clearTimeout(state.typingTimer);
      state.typingTimer = setTimeout(() => state.vrm?.setListening(false), 3000);
    }
  });
  el.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      el.composer.requestSubmit();
    }
  });

  // Direct Companion Agent Ritual Buttons
  $("#ritualBreath").addEventListener("click", () => {
    switchDeskTab("chat");
    renderBreathingWidget({ pattern: "4-7-8", cycles: 3, reason: "什么都先别想，跟着我和屏幕上的节奏慢慢呼气。" });
    scrollMessages();
  });
  $("#ritualUnpack").addEventListener("click", () => {
    send("我现在心里一团乱麻，很委屈也很累，能帮我把思绪理清一下吗？");
  });
  $("#ritualGround").addEventListener("click", () => {
    switchDeskTab("chat");
    state.concert?.stop();
    renderGroundingWidget({ reason: "思绪太满的时候，我们一点点把注意力带回此刻的身体和房间。" });
    scrollMessages();
  });
  $("#ritualListen").addEventListener("click", () => {
    send("我现在不想听大道理，只想找人安安静静说会儿话。");
  });

  // Sound toggle
  const syncSoundUI = () => {
    syncVoiceButton(state.voiceEnabled);
    $("#voiceToggle").checked = state.voiceEnabled;
  };
  const changeSpeech = () => {
    if (!state.voiceEnabled) {
      state.concert?.stop();
      if(state.turn?.preview)interrupt();
      stopVoice();
      const turn = state.turn;
      if (turn && !turn.audioFailed) {
        if(state.config?.local)state.socket?.send({type:"mute_turn",turn:state.turnId});
        clearCues();
        state.cues.push(...turn.score.filter(cue => cue.index > turn.played));
        turn.audioFailed = true;
        if(!state.turnActive)state.turn=null;
        setStatus("在听你说");
      }
    } else {
      state.player.ensureContext();
      if (state.config?.local) state.socket?.send({type:"warm", voice:true});
    }
    syncSend();
    localStorage.setItem("feeling-voice", state.voiceEnabled ? "1" : "0");
    syncSoundUI();
  };
  syncSoundUI();
  el.soundToggle.addEventListener("click", () => {
    state.voiceEnabled = !state.voiceEnabled;
    changeSpeech();
  });
  $("#voiceToggle").addEventListener("change", (e) => {
    state.voiceEnabled = e.target.checked;
    changeSpeech();
  });

  el.clearButton.addEventListener("click", () => {
    interrupt();
    if(state.config?.local)state.socket?.send({type:"forget_lookup"});
    state.concert?.forget();
    el.messages.innerHTML = "";
    state.activeBreathingStop?.();
    switchDeskTab("chat");
    greet();
    setEmotion("warm", 0.55);
  });

  // Manual fact addition in Notebook
  $("#factForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = $("#factKey").value.trim();
    const value = $("#factValue").value.trim();
    if (!key || !value) return;
    await fetch("/api/memory/facts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: state.sessionId, key, value }),
    });
    $("#factKey").value = "";
    $("#factValue").value = "";
    loadNotebook();
    toast("已记进陪伴手账");
  });

  // Settings Drawer
  document.querySelectorAll("[data-audition]").forEach(btn=>btn.addEventListener("click",previewVoice));
  let pollTimer;
  const drawer = $("#settingsDrawer");
  const backdrop = $("#drawerBackdrop");
  const closeDrawer = () => {
    clearInterval(pollTimer);
    drawer.inert = true;
    $(".sanctuary").inert = false;
    el.settingsButton.focus();
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
    backdrop.hidden = true;
  };
  el.settingsButton.addEventListener("click", () => {
    $(".sanctuary").inert = true;
    drawer.inert = false;
    drawer.classList.add("open");
    $("#drawerClose").focus();
    drawer.setAttribute("aria-hidden", "false");
    backdrop.hidden = false;
    $("#autoBargeToggle").checked = state.autoMode;
    previewUI();
    renderStatus();
    if(state.config?.local) {
      clearInterval(pollTimer);
      pollTimer=setInterval(()=>{
        if(drawer.inert || document.hidden)return;
        previewUI();
        renderStatus();
      },1450);
    }
  });
  $("#drawerClose").addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);

  $("#exportButton").addEventListener("click", async () => {
    const res = await fetch("/api/export");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `feeling-agent-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("#wipeButton").addEventListener("click", async () => {
    if (!confirm("确定清空全部对话、记忆卡片与手账数据？此操作不可恢复。")) return;
    await fetch("/api/memory/clear", { method: "POST" });
    localStorage.removeItem("feeling-session");
    location.reload();
  });
}

let statusPending=false, statusKey="";
async function renderStatus() {
  if(statusPending)return;
  statusPending=true;
  const list = $("#statusList");
  try {
    const res = await fetch("/api/health",{cache:"no-store",signal:AbortSignal.timeout(4500)});
    if(!res.ok)throw Error("health");
    const health = await res.json();
    const key=JSON.stringify(health);
    if(statusKey===key)return;
    statusKey=key;
    list.replaceChildren();
    const device=$("#runtimeInfo");
    device.hidden=!health.local;
    if(health.local){
      const gpu=health.providers?.find(p=>p.provider==="local")?.device?.trim();
      const missing=health.providers?.some(p=>p.state==="missing") || health.tts?.tts==="missing" || health.asr==="missing";
      const failed=health.providers?.some(p=>p.state==="failed") || health.tts?.tts==="failed";
      const hint=missing ? "本机模型还不完整，安装完成后这里会自动更新。"
        : failed ? "载入失败，请检查可用显存和本机模型文件后重试。"
        : "闲置后会释放显存，下次说话时自动载入。";
      device.textContent=(gpu ? gpu.replace(/^NVIDIA /,"")+" · " : "")+hint;
    }
    const items = [];
    const labels = {idle:"待命", loading:"正在载入", ready:"就绪", missing:"缺少文件",
      failed:"未启动", disabled:"已关闭"};
    for (const p of health.providers || []) {
      if (p.provider === "local") {
        items.push(["对话 · " + labels[p.state], p.ready || p.state === "idle", p.model]);
        continue;
      }
      const label = p.provider === "gemini" ? "Gemini 云端大模型"
        : p.provider === "openai" ? "OpenAI 兼容模型" : "内置演示模式";
      items.push([label, p.ready, p.model || p.error || "未配置"]);
    }
    if (health.tts) {
      if(health.local) items.push(["合成 · " + labels[health.tts.tts],
        ["ready","idle"].includes(health.tts.tts), health.tts.model || "本地语音"]);
      else items.push([
        "Fish Audio 情感语音",
        health.tts.tts === "ready",
        health.tts.tts === "ready" ? health.tts.model : (health.tts.error || "未配置"),
      ]);
    }
    items.push([health.local ? "识别 · " + (health.asr_enabled ? labels[health.asr] : "已关闭") : "语音输入",
      Boolean(state.asr?.supported) && !["failed","missing"].includes(health.asr), state.asr?.engineName || "不可用"]);
    for (const [name, ok, detail] of items) {
      const row = document.createElement("div");
      row.className = `status-item ${ok ? "ok" : "warn"}`;
      row.innerHTML = `<span><i class="status-dot"></i>${esc(name)}</span><em>${esc(detail || "")}</em>`;
      list.append(row);
    }
  } catch (err) {
    statusKey="";
    $("#runtimeInfo").hidden=true;
    list.textContent = "无法连接后端服务";
  } finally {
    statusPending=false;
  }
}

function setupAsr() {
  let startedWhileSpeaking = false;
  let lastSpoken = "";
  state.asr = new AsrClient({
    local: state.config.local,
    talking: () => state.speaking,
    stopped: () => {
      state.autoMode = false;
      $("#asrAutoToggle").checked = $("#autoBargeToggle").checked = false;
      localStorage.setItem("feeling-automode","0");
    },
    onBeat: voiced => state.vrm?.hearFrame(voiced),
    onVad: (speech) => {
      clearTimeout(state.typingTimer);
      el.voiceButton.classList.toggle("listening", speech);
      if (speech && state.asr?.mode === "auto" && (state.turn || state.turnActive || state.speaking)) {
        startedWhileSpeaking = true;
        lastSpoken = state.turn?.text || "";
        interrupt();
      }
      if (state.vrm && !state.speaking) state.vrm.setListening(speech);
    },
    onPartial: (text) => {
      el.input.value = text;
      resizeInput();
    },
    onFinal: (text) => {
      el.voiceButton.classList.remove("listening");
      const normalize = value => value.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
      const wasEcho = startedWhileSpeaking && (!state.config.local ||
        (normalize(text).length > 3 && normalize(lastSpoken).includes(normalize(text))));
      startedWhileSpeaking = false;
      if (!text || wasEcho) return;
      if (state.asr?.mode === "auto" && !wasEcho && !state.turnActive && !state.speaking) {
        send(text);
      } else {
        el.input.value = text;
        resizeInput();
        el.input.focus();
      }
    },
    onError: (msg) => toast(msg),
  });

  if (!state.config.asr_enabled || !state.asr.supported) {
    el.voiceButton.hidden = true;
    $("#autoBargeToggle").disabled = true;
    return;
  }
  let pressAt = 0;
  el.voiceButton.addEventListener("pointerdown", e => {
    if (state.asr.mode === "auto" || !e.isPrimary || e.button !== 0) return;
    el.voiceButton.setPointerCapture(e.pointerId);
    if (state.asr.active) {
      pressAt = 0;
      state.asr.setPressed(false);
      return;
    }
    pressAt = Date.now();
    if (state.turn || state.speaking || state.turnActive || state.concert?.active) interrupt();
    state.asr.setPressed(true);
  });
  el.voiceButton.addEventListener("click", e => {
    if (e.detail === 0 && state.asr.mode !== "auto") {
      if(!state.asr.active && (state.turn || state.speaking || state.concert?.active))interrupt();
      state.asr.setPressed(!state.asr.active);
    }
  });
  el.voiceButton.addEventListener("pointerup", e => {
    if (!e.isPrimary || !pressAt) return;
    if (Date.now() - pressAt >= 280) state.asr.setPressed(false);
    pressAt = 0;
  });
  el.voiceButton.addEventListener("pointercancel", () => {
    pressAt = 0;
    state.asr.setPressed(false);
  });

  const setAuto = (on) => {
    if(on)state.concert?.stop();
    state.autoMode = on;
    localStorage.setItem("feeling-automode", on ? "1" : "0");
    $("#asrAutoToggle").checked = on;
    $("#autoBargeToggle").checked = on;
    if (on && state.config.local) {
      state.player.ensureContext();
      state.socket?.send({type:"warm",voice:state.voiceEnabled,listen:true});
    }
    state.asr?.setMode(on ? "auto" : "off");
  };
  $("#asrAutoToggle").checked = state.autoMode;
  $("#asrAutoToggle").addEventListener("change", (e) => setAuto(e.target.checked));
  $("#autoBargeToggle").addEventListener("change", (e) => setAuto(e.target.checked));
  $("#asrModeRow").hidden = false;
  if (state.autoMode) setAuto(true);
  window.addEventListener("pagehide", () => state.asr?.dispose(), {once:true});
}

/* ---------------------------------------------------------------- Boot */

async function boot() {
  setupRoom(state, setScene, toast);
  setScene(state.scene);
  initVRM();
  bindUI();

  try {
    const cfgRes = await fetch("/api/config");
    state.config = await cfgRes.json();
    if (state.config.local) {
      setupAdult();
      state.reading=bindReading(send);
      $("#factsIntro").textContent = "说「记住，以后我说靠岸，就陪我看海，别说话」可以留一条约定。单独说「靠岸」就能用，删掉卡片即可取消。";
      $("#voiceLabel").textContent = "本机语音回应";
      $("#voiceDetail").textContent = "分别记住每位伙伴的音色。试听不写入聊天记录。";
      $("#runtimeTitle").textContent = "本机运行状态";
      $("#privacyHint").textContent = "对话、语音合成和识别都在本机处理。录音仅用于转写，文字记录保存在这台电脑上。";
    }
    setupAsr();
  } catch (err) {
    toast("后端服务未连接");
    return;
  }

  const persona = state.config?.personas?.find((p) => p.id === state.personaId)
    || state.config?.personas?.[0];
  if (persona) {
    state.personaId = persona.id;
    renderCompanionSwitcher();
    // Do not serialize the dialogue and synthesis cold start behind
    // avatar decoding and shader compilation. It is safe to greet while
    // loading, and active turns suppress the introductory animation.
    void applyPersona(persona, true);
  }

  // Connect WebSocket
  state.socket = new ChatSocket(state.sessionId, state.personaId);
  state.socket.onDisconnected = () => {
    interrupt();
    state.turnId = 0;
  };
  state.socket.on("hello", async (msg) => {
    if (state.config.local) state.socket.send({type:"warm", voice:state.voiceEnabled, listen:state.autoMode});
    if(state.sessionId!==msg.session_id) state.vrm?.clearObservations?.();
    state.sessionId = msg.session_id;
    localStorage.setItem("feeling-session", state.sessionId);
    // Load proactive time- & memory-aware check-in greeting
    if (!el.messages.children.length || el.messages.querySelector(".greeting")) {
      try {
        const current = state.personaId;
        const res = await fetch(`/api/checkin?session_id=${encodeURIComponent(state.sessionId)}&persona=${encodeURIComponent(state.personaId)}`);
        const ci = await res.json();
        if (state.personaId !== current || !el.messages.querySelector(".greeting")) return;
        greet(ci.greeting);
        if (!state.turnActive && !state.turnId) setEmotion(ci.emotion || "warm", 0.55);
      } catch (e) {
        greet();
      }
    }
  });
  state.socket.on("persona_changed", (msg) => {
    if (msg.persona?.id === state.personaId) applyPersona({ ...(state.persona || {}), ...msg.persona }, true);
  });
  for (const type of ["activity","adult_off","receive", "intent", "recall", "checking", "lookup_offer", "sources", "invitation", "meta", "performance", "reply_delta", "reply_end", "tool", "widget", "header", "chunk", "end",
                      "audio_error", "interrupted", "error"]) {
    state.socket.on(type, msg=>{handleSocketMessage(msg);if(type!=="chunk")syncSend()});
  }
  state.socket.connect();
}

boot();
