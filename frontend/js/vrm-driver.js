import { setDance, musicBody } from "./vrm-dance.js";
import { present, releaseView, compose } from "./vrm-view.js";
import { offer, meetLabel, pressHand, freeHand, updateContact } from "./vrm-contact.js";
import { beginReception, consider, answer, updateIntent, cancelIntent } from "./vrm-intent.js";
import { attune, listenBeat } from "./vrm-attunement.js";
import { styleHead } from "./vrm-head.js";
import { directLine, updateDelivery } from "./vrm-direction.js";
import { dressAvatar } from "./vrm-costume.js";
import { shapeFacialPlanes } from "./vrm-silhouette.js";
import { bindDraft, refineAvatar } from "./vrm-detail.js";
/** VRM rendering, interaction and animation layers for the companion stage. */
import { applyPose, bindBones, envelope, touchEnvelope } from "./vrm-pose.js";
import { pickAvatar, REGION_GROUPS, REGION_NAMES } from "./vrm-pick.js";
import { actionFor } from "./vrm-actions.js";
import { measureArms } from "./vrm-arms.js";
import { updateAttention, applyFace, bindFace, bindBlush } from "./vrm-face.js";
import * as THREE from "three";
import { Environment } from "./world.js";
import { bindPortrait } from "./world-portrait.js";
import { openFittings } from "./vrm-fittings.js";
import { actingFields } from "./vrm-performance.js";
import { GLTFLoader } from "/vendor/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils } from "/vendor/three-vrm.module.min.js";

const SCENE_LIGHTS = {
  lamp: {
    keyColor: 0xffe4c4, keyIntensity: 1.55,
    fillColor: 0xc9a992, fillIntensity: 0.72,
    rimColor: 0xffc688, rimIntensity: 1.05,
    hemiSky: 0xffe9d2, hemiGround: 0x2a1d17, hemiIntensity: 0.75,
    particleColor: 0xf4c892,
  },
  rain: {
    keyColor: 0xdde9f7, keyIntensity: 1.38,
    fillColor: 0xffcb9f, fillIntensity: 0.54,
    rimColor: 0xa6c8e8, rimIntensity: 1.0,
    hemiSky: 0xd0e2f5, hemiGround: 0x1a222c, hemiIntensity: 0.72,
    particleColor: 0xb5d0ea,
  },
  sunset: {
    keyColor: 0xffd5bd, keyIntensity: 1.52,
    fillColor: 0xc9939e, fillIntensity: 0.72,
    rimColor: 0xffad87, rimIntensity: 1.12,
    hemiSky: 0xffdec9, hemiGround: 0x2e1c20, hemiIntensity: 0.78,
    particleColor: 0xf6b99c,
  },
  morning: {
    keyColor: 0xfffaf2, keyIntensity: 1.62,
    fillColor: 0xdce6ef, fillIntensity: 0.85,
    rimColor: 0xfff0d6, rimIntensity: 0.9,
    hemiSky: 0xffffff, hemiGround: 0xb8a898, hemiIntensity: 0.92,
    particleColor: 0xe6c8a0,
  },
};

const STYLES = {
  cheng: { amplitude: 1, tempo: 1, tilt: -.015, side: "right", waves: 2, tint: "#ffd3a3" },
  nuan: { amplitude: 1.18, tempo: 1.08, tilt: .048, side: "left", waves: 2.5, tint: "#ffb4cd" },
  lin: { longArms: true, amplitude: .76, tempo: .86, tilt: -.035, side: "right", waves: 1.35, tint: "#addbff" },
};
const TOUCH_SECONDS = {
  crown: 1.62, hair: 1.68, eye: 1.05, nose: 1.16, cheek: 1.49,
  shoulder: 1.32, forearm: 1.73, hand: 1.94, chest: 1.7, waist: 1.24,
  knee: 1.58, foot: 1.72,
};
const DEFAULT_GESTURE = {
  cheng: { calm: "nod", warm: "open", sad: "heart", hurt: "heart", angry: "shake",
    anxious: "nod", happy: "cheer", tired: "bow", surprise: "open" },
  lin: { calm: "still", warm: "nod", sad: "bow", hurt: "nod", angry: "shake",
    anxious: "still", happy: "open", tired: "nod", surprise: "nod" },
  nuan: { calm: "open", warm: "heart", sad: "heart", hurt: "heart", angry: "open",
    anxious: "heart", happy: "cheer", tired: "heart", surprise: "wave" },
};
const DEFAULT_EXPRESSION = { calm: "neutral", anxious: "worry", hurt: "blush" };

export class VRMDriver {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.vrm = null;
    this.loader = null;
    this.waitingCast = new Map();
    this.habits = new Map();

    this.lights = {};
    this.particles = null;
    this.clock = new THREE.Clock();
    this.rafId = null;
    this.disposed = false;

    // Camera framing & subtle interactive orbit
    this.framing = "portrait";
    this.headY = 1.42;
    this.baseDist = 1.32;
    this.camYaw = 0;
    this.camYawTarget = 0;
    this.pitch = this.pitchTarget = this.parallax = this.elevation = 0;
    this.camDist = 1.32;
    this.camDistTarget = 1.32;
    this.camLookY = 1.32;
    this.camLookYTarget = 1.32;
    this.pointerNdc = { x: 0, y: 0 };
    this.ray = new THREE.Raycaster();
    this.style = STYLES.cheng;
    this.nextVariation = new Map();
    this.atmosphere = "lamp";

    // Character live state
    this.emotion = "warm";
    this.intensity = 0.55;
    this.speaking = false;
    this.thinking = false;
    this.listening = false;
    this.breathSync = null; // { phase: "inhale"|"hold"|"exhale", level: 0..1 }

    this.expression = "warm";
    this.motion = null;
    this.touch = null;
    // Lip sync
    this.mouthEnergy = 0;
    this.mouthSmooth = 0;
    this.vowelPhase = 0;

    // Blink
    this.blinkTimer = 2.4;
    this.elapsed = 0;

    this._initScene();
    this._bindInteraction();
    this._startLoop();
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: false, // The full-screen lens resolves linear edges before the display transform.
      powerPreference: "high-performance",
    });
    const saved = localStorage.getItem("feeling-resolution");
    this.uhd = saved ? saved === "4k" : !matchMedia("(pointer:coarse) and (max-width:900px)").matches;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, .055, 1000);
    this.environment = new Environment(this.renderer);
    this.camera.position.set(0, 1.38, 1.35);

    // 3-point soft anime studio lighting
    this.lights.hemi = new THREE.HemisphereLight(0xffe9d2, 0x2a1d17, 0.78);
    this.scene.add(this.lights.hemi);

    this.lights.key = new THREE.DirectionalLight(0xffe4c4, 1.55);
    this.lights.key.position.set(-1.6, 1.7, 2.4);
    this.scene.add(this.lights.key);

    this.lights.fill = new THREE.DirectionalLight(0xc9a992, 0.72);
    this.lights.fill.position.set(1.8, .5, 1.6);
    this.scene.add(this.lights.fill);

    this.lights.rim = new THREE.DirectionalLight(0xffc688, 1.05);
    this.lights.rim.position.set(1.2, 1.5, -2.0);
    this.scene.add(this.lights.rim);

    // Subtle floating dust / window-light motes
    this._initParticles();
    this._initShadows();

    this.loader = new GLTFLoader();
    this.loader.register((parser) => new VRMLoaderPlugin(parser));

    this._resize();
    this._resizeObserver = new ResizeObserver(() => this._resize());
    if (this.canvas.parentElement) {
      this._resizeObserver.observe(this.canvas.parentElement);
    }
  }

  _initShadows() {
    // Soft contact beneath each shoe, following the live foot and fading on lift.
    const geometry = new THREE.PlaneGeometry(.47, .58);
    this.shadows = ["left", "right"].map(side => {
      const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { strength: { value: 0 } },
        vertexShader: `varying vec2 st;
          void main(){ st = 2. * uv - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `varying vec2 st; uniform float strength;
          void main(){ float r = dot(st, st);
            gl_FragColor = vec4(.003, .0017, .001, strength * (.52 * exp(-5.*r) + .48 * exp(-19.*r)));
          }`,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      this.scene.add(mesh);
      return { mesh, side };
    });
  }

  _updateShadows() {
    for (const { side, mesh } of this.shadows) {
      mesh.visible = this.camLookY < 1.24;
      if (!mesh.visible) continue;
      this.bones.get(side + "Toes").node.getWorldPosition(mesh.position);
      const clearance = mesh.position.y - (this.persona === "cheng" ? .038 : .059);
      mesh.material.uniforms.strength.value = THREE.MathUtils.clamp(1 - clearance * 6, .16, 1);
      mesh.position.y = .002;
      mesh.position.z -= .044;
    }
  }

  _initParticles() {
    const count = 24;
    const positions = new Float32Array(count * 3);
    this._particleSeeds = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 3.2;
      positions[i * 3 + 1] = 0.4 + Math.random() * 1.9;
      positions[i * 3 + 2] = -1.8 + Math.random() * 2.0;
      this._particleSeeds.push({
        speed: 0.03 + Math.random() * 0.05,
        phase: Math.random() * Math.PI * 2,
        amp: 0.08 + Math.random() * 0.14,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf4c892,
      size: 0.012,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.particles = new THREE.Points(geo, mat);
    this.scene.add(this.particles);
  }

  _bindInteraction() {
    const canvas = this.canvas;
    const events = new AbortController();
    this.events = events;
    const on = (name, fn) => canvas.addEventListener(name, fn, { signal: events.signal });
    let down = null;
    const clearHint = () => {
      clearTimeout(this.hoverTimer);
      delete canvas.dataset.region;
      delete canvas.dataset.prop;
      canvas.removeAttribute("title");
    };
    const ornamentAt = () => {
      if (!this.headwear || this.breathSync) return;
      const item=this.headwear.project(this.camera);
      if(item.z<0 || item.z>=1) return;
      const h=canvas.clientHeight, w=canvas.clientWidth;
      if(Math.hypot((item.x-this.pointerNdc.x)*w,(item.y-this.pointerNdc.y)*h) <=
        Math.max(12, h*item.dy)) return item;
    };
    const propAt = tap => {
      const world=this.environment;
      if(world.motion==="still" && world.active?.place==="sunset")return;
      return world.active?.controller?.locate?.(this.camera,this.pointerNdc,world.visualTime,tap);
    };
    // Skinning every mesh on every mousemove is expensive. Only resolve
    // the target after the mouse settles. Always re-pick on actual contact.
    const hover = () => {
      if (!this.vrm || this.disposed || down) return;
      const ornament=ornamentAt();
      if(ornament) {
        canvas.dataset.prop=ornament.key;
        canvas.title=ornament.label;
        return;
      }
      const hit = this._pick();
      if (!hit) {
        const item=propAt(false);
        if(item){canvas.dataset.prop=item.key;canvas.title=item.label;}
        return;
      }
      canvas.dataset.region = hit.region;
      canvas.title = meetLabel(this,hit) || REGION_NAMES[hit.region] + "，点击互动，拖动转向";
    };
    const locate = e => {
      this.lastPointerMove = this.elapsed;
      const r = canvas.getBoundingClientRect();
      this.pointerNdc.x = THREE.MathUtils.clamp((e.clientX - r.left) * 2 / r.width - 1, -1, 1);
      this.pointerNdc.y = THREE.MathUtils.clamp(1 - (e.clientY - r.top) * 2 / r.height, -1, 1);
    };
    on("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0) return;
      clearHint();
      locate(e);
      canvas.setPointerCapture(e.pointerId);
      const met=this.contact && pressHand(this,this._pick(),e.pointerId);
      if(met)this._flash(e.offsetX,e.offsetY);
      down = { met, id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.camYawTarget, pitch: this.pitchTarget,
        avatar: this.vrm, drag: false };
    });
    on("pointermove", e => {
      if (!e.isPrimary) return;
      locate(e);
      if (!down && e.pointerType === "mouse") {
        clearHint();
        this.hoverTimer = setTimeout(hover, 180);
      }
      if (down?.id !== e.pointerId || down.met) return;
      const dx = e.clientX - down.x;
      if (Math.hypot(dx, e.clientY - down.y) > 6) down.drag = true;
      if (down.drag) {
        releaseView(this);
        this.camYawTarget = THREE.MathUtils.clamp(down.yaw - dx * .0045, -.7, .7);
        this.pitchTarget = THREE.MathUtils.clamp(down.pitch + (e.clientY - down.y) * .0019, -.15, .19);
      }
    });
    on("pointerup", e => {
      if (down?.id !== e.pointerId) return;
      if(down.met) {freeHand(this,e.pointerId);down=null;return;}
      const tap = down.avatar === this.vrm && !down.drag && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 6;
      down = null;
      if (!tap || !this.vrm) return;
      locate(e);
      const ornament=ornamentAt();
      if(ornament && this.requestDetail()) {
        this.lastContact={at:performance.now(),key:ornament.key,t:this.elapsed,persona:this.persona,place:this.atmosphere};
        this._flash(e.offsetX,e.offsetY);
        return;
      }
      // A second click can land on empty space after the hand has moved.
      // Reuse the original contact only within the normal double-tap slop.
      const last = this.touch;
      const sameTap = last && this.elapsed - last.start < .36 &&
        Math.hypot(e.clientX - last.clientX, e.clientY - last.clientY) <= 6;
      const hit = sameTap ? { part: last.part, side: last.side, zone: last.zone, region: last.region } : this._pick();
      if (!hit) {
        const item=propAt(true);
        if(item) {
          this.lastContact={at:performance.now(),key:item.key,t:this.elapsed,persona:this.persona,place:this.atmosphere};
          this.sharedFocus={key:item.key,persona:this.persona,when:this.elapsed,place:this.atmosphere,x:this.pointerNdc.x,y:this.pointerNdc.y};
          if(["lamp","float","teru"].includes(item.key))this.audioRoom?.keepsake?.(item,this.pointerNdc.x);
          if(item.key==="pebble")this.audioRoom?.skip?.(item.delays,this.pointerNdc.x,this.environment.reduced?.38:1);
          if(item.key==="cat")this.audioRoom?.purr?.();
          if(item.key==="bell")this.audioRoom?.ring?.();
          if(item.key==="radio")this.audioRoom?.tune?.(item.station);
        }
        return;
      }
      this.lastContact={at:performance.now(),key:hit.zone,t:this.elapsed,persona:this.persona,place:this.atmosphere};
      this._react({ ...hit, clientX: e.clientX, clientY: e.clientY });
      this._flash(e.offsetX, e.offsetY);
    });
    on("pointerleave", () => { clearHint(); this.pointerNdc = { x: 0, y: 0 }; });
    const release=e=>{
      freeHand(this,e.pointerId);
      if (down?.id===e.pointerId)down=null;
    };
    on("lostpointercapture",release);
    on("pointercancel",release);
    // A double tap still resets the orbit, without swallowing the second reaction.
    on("dblclick", () => { this.camYawTarget = this.pitchTarget = 0; });
  }

  clearObservations() {
    this.lastContact = this.glanceAt = this.handAction = this.seenIntent = null;
    this.beatTrail=[];
  }

  // Only record motion that has actually reached the screen. Scheduled
  // gestures can be interrupted before the character moves. No images,
  // pointer coordinates or guesses about the viewer are involved.
  noteMotion() {
    const f=this.focusBeat, h=this.life, c=this.contact;
    const valid = this.liveStarted && this.environment.active?.place===this.atmosphere
      && !this.environment.previous && !document.hidden;
    if (!valid) return;
    const remember=(field,key)=>{
      if (this[field]?.key!==key) this[field]={key};
      this[field].at=performance.now();
    };
    if (f?.name && f.peek>.45 && !this.touch && !c) remember("glanceAt", f.name);
    if (c?.amount>.83) remember("handAction", c.met===null ? "offer_"+c.kind : "met_"+c.kind);
    else if(this.intent?.visible && !this.touch && !this.breathSync) {
      const p=this.intent;
      if(!p.recorded) {
        p.recorded=true;
        this.beatTrail??=[];
        this.beatTrail.push({beat:p.beat,side:p.side,variation:p.variation});
        if(this.beatTrail.length>5)this.beatTrail.shift();
      }
      if (p.beat!=="静候")remember("handAction","beat_"+p.beat);
      if(this.seenIntent?.beat!==p.beat || this.seenIntent?.goal!==p.goal){
        this.seenIntent={beat:p.beat,goal:p.goal};
      }
      this.seenIntent.at=performance.now();
    } else if (!this.touch && !this.breathSync && !this.thinking && !this.listening) {
      const m=this.motion;
      if(m && m.gesture!=="still"){
        const part=(this.elapsed-m.start)/m.duration;
        if(part>.27 && part<.76)remember("handAction","acted_"+m.gesture);
      }else if(h?.name && !h.direction && !h.interrupted && h.amount>.67)remember("handAction", h.name);
    }
  }

  // Transient room observations are cleared on a change of room or cast.
  dialogueContext() {
    const c=this.lastContact, e=this.environment;
    const now=performance.now();
    const recent=(item,seconds)=>item && now-item.at<seconds*1000 ? item.key : "";
    const fresh=c&&c.persona===this.persona&&c.place===this.atmosphere&&this.elapsed-c.t<19 &&
      (c.at===undefined || now-c.at<19000);
    const touch=fresh ? (c.key==="forearm"?"arm":c.key) : "";
    let passing=e.active?.controller?.event?.() || "";
    if(this.atmosphere==="rain"&&e.air.flash>.14)passing="lightning";
    else if(this.atmosphere==="morning"&&e.air.gust>.725)passing="gust";
    const lamp=this.atmosphere==="lamp" && e.active?.place==="lamp" && !e.previous
      ? (e.active.controller.dimmed?"dim":"bright") : undefined;
    const seen=this.seenIntent;
    const last=seen && now-seen.at<16000 ? {goal:seen.goal,beat:seen.beat} : {};
    return {...last,touch, passing, lamp, gaze:recent(this.glanceAt,16), movement:recent(this.handAction,12),
      ambience:!!this.audioRoom?.enabled};
  }

  requestDetail() {
    if(!this.life || this.breathSync) return false;
    cancelIntent(this);
    this.touch=this.motion=this.contact=null;
    this.quietCompany=false;
    const h=this.life;
    if(h.name===h.first && !h.interrupted && this.elapsed-h.start<h.length*.62) {
      h.detail=true;
    } else {
      if(h.name)h.interrupted=true;
      h.requested=true;
      h.next=this.elapsed;
    }
    this.blinkTimer=Math.min(this.blinkTimer,.172);
    return true;
  }

  _react(hit) {
    cancelIntent(this);
    this.contact=null;
    if(this.life)this.life.requested=false;
    this.quietCompany=false;
    const prev = this.touch;
    const central = ["nose", "crown", "chest"].includes(hit.zone);
    const repeated = prev && prev.zone === hit.zone && prev.region === hit.region && (central || prev.side === hit.side) &&
      this.elapsed - prev.start < Math.min(.94, prev.duration * .8);
    const repeat = repeated ? Math.min(2, prev.repeat + 1) : 0;
    const variation = hit.variation ?? this.nextVariation.get(hit.region) ?? 0;
    const action = actionFor(this.persona, hit.region, variation);
    if (action) this.nextVariation.set(hit.region, (variation + 1) % 3);
    const duration = action?.duration ?? (TOUCH_SECONDS[hit.zone] || 1.5) * (1 + repeat * .055) / this.style.tempo;
    // Re-tapping a raised hand continues the gesture without dropping it.
    const carry = repeated ? touchEnvelope((this.elapsed - prev.start) / prev.duration, prev.carry) : 0;
    const { left, right } = this.arms;
    this.touch = { ...hit, action, variation, side: repeated ? prev.side : hit.side, start: this.elapsed, duration, repeat, carry,
      left: { pose: left.pose, amount: left.amount },
      right: { pose: right.pose, amount: right.amount } };
    if (action) this.canvas.dispatchEvent(new CustomEvent("reaction", { detail: action }));
  }

  invite(kind) {
    if(!this.vrm || this.listening || this.thinking || this.breathSync || this.speaking)return false;
    this.touch=null;
    offer(this,kind);
    return this.contact?.kind===kind;
  }

  meetKey(pressed) {
    const c=this.contact;
    if(!c)return false;
    if(!pressed) {freeHand(this,"keyboard");return true;}
    return pressHand(this,{part:"arm",zone:"hand",side:c.side},"keyboard");
  }

  preview(action) {
    if (!this.vrm || this.persona !== action?.persona) return;
    const { region, variation } = action;
    const zone = Object.keys(REGION_GROUPS).find(key => REGION_GROUPS[key].includes(region));
    const part = { crown: "head", hair: "head", cheek: "face", nose: "face", eye: "face",
      chest: "torso", waist: "torso", foot: "leg", knee: "leg" }[zone] || "arm";
    this._react({ region, variation, zone, part, side: this.style.side });
    return part;
  }

  _flash(x, y) {
    const ring = document.createElement("span");
    ring.className = "touch-ring";
    ring.setAttribute("aria-hidden", "true");
    ring.style.left = x + "px";
    ring.style.top = y + "px";
    ring.style.setProperty("--touch-color", this.style.tint);
    const size = this.touch?.part === "face" ? 24 : 32;
    const scale = THREE.MathUtils.clamp(this.canvas.clientHeight / (this.camDist * 360), .65, 1);
    ring.style.setProperty("--diameter", Math.round(size * scale * (1 + .13 * (this.touch?.repeat||0))) + "px");
    ring.dataset.part = this.touch?.part || (this.contact?"arm":"head");
    this.canvas.parentElement.append(ring);
    ring.onanimationend = e => { if (!e.pseudoElement) ring.remove(); };
    ring.onanimationcancel = ring.onanimationend;
  }

  _pick() {
    return pickAvatar(this);
  }

  _resize() {
    const parent = this.canvas.parentElement;
    if (!parent || !this.renderer || !this.camera) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    const maxSize = Math.min(this.renderer.capabilities.maxTextureSize, 8192);
    // UHD is an eight-megapixel budget at any pane shape. At 16:9 it is
    // exactly 3840 by 2160, including on a 1x 1080p monitor.
    const density = this.uhd ? Math.max(1,Math.sqrt(3840*2160/(w*h)))
      : Math.min(Math.max(1,devicePixelRatio),Math.sqrt(1920*1080/(w*h)));
    const scale = Math.min(density, maxSize / Math.max(w,h));
    this.renderer.setSize(Math.round(w*scale), Math.round(h*scale), false);
    this.environment.presentationScale=scale/Math.max(devicePixelRatio,.66);
    this.canvas.dataset.quality = this.uhd ? "4k" : "native";
    this.canvas.dispatchEvent(new Event("resolutionchange"));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._updateCameraTargets();
  }

  setUHD(enabled) {
    this.uhd = enabled;
    localStorage.setItem("feeling-resolution", enabled ? "4k" : "native");
    this._resize();
  }

  captureUHD() {
    const world = this.environment;
    if (!world.active || !this.vrm) throw Error("not ready");
    const camera = this.camera.clone();
    camera.aspect=16/9;
    camera.updateProjectionMatrix();
    const size = this.renderer.getSize(new THREE.Vector2());
    const draw = (lens,index=1) => world.render(lens, this.scene, 0, this.camDist,index);
    const blend = world.uniforms.blend.value;
    try {
      this.renderer.setSize(3840,2160,false);
      world.uniforms.blend.value = 1;
      const points = [[-.375,-.125],[.125,-.375],[.375,.125],[-.125,.375]];
      for(const [i,[x,y]] of points.entries()){
        camera.setViewOffset(3840,2160,x,y,3840,2160);
        draw(camera,i+1);
      }
      return new Promise((resolve,reject)=>this.canvas.toBlob(
        file=>file ? resolve(file) : reject(Error("PNG encoding failed")), "image/png"));
    } finally {
      world.uniforms.blend.value = world.previous ? blend : 1;
      this.renderer.setSize(size.x,size.y,false);
      draw(this.camera);
    }
  }

  setAtmosphere(sceneName = "lamp") {
    if (this.atmosphere!==sceneName) {
      releaseView(this);
      this.clearObservations();
    }
    this.atmosphere = sceneName;
    if (sceneName !== this.environment.requested) this.worldReady = this.environment.set(sceneName);
    const cfg = SCENE_LIGHTS[sceneName] || SCENE_LIGHTS.lamp;
    this.lights.key.color.setHex(cfg.keyColor);
    this.lights.key.intensity = cfg.keyIntensity;
    this.lights.fill.color.setHex(cfg.fillColor);
    this.lights.fill.intensity = cfg.fillIntensity;
    this.lights.rim.color.setHex(cfg.rimColor);
    this.lights.rim.intensity = cfg.rimIntensity;
    this.lights.hemi.color.setHex(cfg.hemiSky);
    this.lights.hemi.groundColor.setHex(cfg.hemiGround);
    this.lights.hemi.intensity = cfg.hemiIntensity;
    this.lights.key.position.x = sceneName === "rain" ? 1.65 : -1.6;
    this.lights.fill.position.x = -this.lights.key.position.x;
    this.lights.rim.position.x = sceneName === "lamp" ? -1.3 : 1.3;
    this._lightMaterials();
    if (this.particles) {
      this.particles.visible = sceneName === "lamp" || sceneName === "morning";
      this.particles.material.color.setHex(cfg.particleColor);
    }
  }

  _lightMaterials() {
    // MToon Fresnel accent follows the current room and the animated normals.
    for (const mat of this.vrm?.materials || []) {
      if (mat.isOutline || !mat.parametricRimColorFactor) continue;
      const hair = /hair/i.test(mat.name);
      const skin = /skin/i.test(mat.name);
      if (!hair && !skin && /face|eye/i.test(mat.name)) continue;
      mat.parametricRimColorFactor.copy(this.lights.rim.color)
        .multiplyScalar(hair ? .29 : skin ? .11 : .16);
      mat.parametricRimFresnelPowerFactor = hair ? 4 : 3;
      mat.parametricRimLiftFactor = .02;
      mat.rimLightingMixFactor = .35;
      if (mat.map) mat.map.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    }
  }

  setFraming(mode = "portrait") {
    releaseView(this);
    this.framing = ["half", "full", "close"].includes(mode) ? mode : "portrait";
    this.canvas.parentElement.dataset.framing = this.framing;
    this._updateCameraTargets();
  }

  _updateCameraTargets() {
    const full = this.framing === "full";
    const half = this.framing === "half";
    const top = this.headY + (this.style === STYLES.nuan ? .25 : .21);
    const height = full ? top + .15 : this.baseDist * (half ? .82 : this.style.longArms ? .58 : .49);
    const bar = this.canvas.parentElement.querySelector(".stage-top");
    const player=this.canvas.parentElement.querySelector("#nowPlaying");
    // Portrait phones have the lyrics above the dancer. Measure this
    // reserved strip only on framing/resize, never during animation.
    this.scoreInset=full && player && !player.hidden && player.offsetTop<this.canvas.clientHeight*.35
      ? THREE.MathUtils.clamp((player.offsetHeight+player.offsetTop+7)/this.canvas.clientHeight,0,.29):0;
    const inset = bar ? (bar.offsetHeight + bar.offsetTop + 8) / this.canvas.clientHeight : .1;
    const padding = THREE.MathUtils.clamp(inset, .115, .26);
    const minWidth = full ? 1.28 : half ? .98 : this.persona === "nuan" ? .811 : this.style.longArms ? .824 : .694;
    // A very tall phone otherwise turns even the close-up into a full-body shot.
    // Leave room for the shoulders and let the outer sleeves cross the frame.
    const tall = 1 - THREE.MathUtils.smoothstep(this.camera.aspect,.44,.84);
    const width = full ? minWidth : THREE.MathUtils.lerp(minWidth,half ? .756 : .528,tall);
    const close = this.framing === "close";
    const span = close ? Math.max(.393, .315 / this.camera.aspect)
      : Math.max(height / (1 - padding), width / this.camera.aspect);
    this.camDistTarget = span / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.camLookYTarget = close ? this.eyeHeight - .016 + .18*padding*span : full ? top - height / 2 + span * padding / 2
      : top - span * (.5 - padding);
  }

  // Keep at most the two other fitted rigs. Only rig-owned values survive
  // the swap. A new speaker must not inherit gaze, contacts or dialogue.
  _retire() {
    if(!this.vrm)return;
    this.scene.remove(this.vrm.scene);
    if(Object.hasOwn(STYLES,this.persona)) {
      // Retain variation, never a partially completed arm movement.
      this.habits.set(this.persona,{
        recent:this.life?.recent?.slice(-4) || [],
        skip:this.life?.skip,
        restHands:this.life?.restHands,
        clicks:this.nextVariation,
      });
    }
    if(this.environment.keepWarm && this.rigKey) {
      const rig={};
      for(const key of ["vrm","acting","detail","draft","bones","restHips","facing","arms",
          "channels","eyeHeight","headwear","clothes","blush","muscle","updatePortrait",
          "headY","baseDist","persona","style","rigKey"])rig[key]=this[key];
      this.waitingCast.set(this.rigKey,rig);
      if(this.waitingCast.size>2) {
        const [key,old]=this.waitingCast.entries().next().value;
        this.waitingCast.delete(key);
        VRMUtils.deepDispose(old.vrm.scene);
      }
    } else VRMUtils.deepDispose(this.vrm.scene);
    this.vrm=null;
  }

  _enterRig(rig) {
    this.waitingCast.delete(rig.rigKey);
    this._retire();
    Object.assign(this,rig);
    this.liveStarted=false;
    this.sight=this.life=this.namedFocus=this.sharedFocus=this.focusBeat=this.cadence=null;
    this.clearObservations();
    const old=this.habits.get(this.persona);
    this.returning=!!old;
    this.nextVariation=old?.clicks || new Map();
    this.dance=null;
    this.resetMotion();
    this.step={load:0,lift:0,foot:false};
    this.faceWeights={};
    this._lightMaterials();
    this.scene.add(rig.vrm.scene);
    this.camYaw=this.camYawTarget=this.pitch=this.pitchTarget=0;
    this._updateCameraTargets();
    this.camDist=this.camDistTarget;
    this.camLookY=this.camLookYTarget;
    this._animate(0);
    this.vrm.springBoneManager?.reset?.();
  }

  async load(vrmUrl, options = {}, onProgress = null) {
    const loadId = (this._loadId = (this._loadId || 0) + 1);
    const key = JSON.stringify([vrmUrl,options.persona,options.cameraOffsetY,options.cameraDistance]);
    const fit = this.waitingCast.get(key);
    if(fit && !this.disposed) {
      this._enterRig(fit);
      return true;
    }
    const source = new Promise((resolve, reject) => {
      this.loader.load(
        vrmUrl,
        resolve,
        (ev) => {
          if (loadId === this._loadId && onProgress && ev.total) onProgress(ev.loaded / ev.total);
        },
        reject
      );
    });
    const [gltf,acting] = await Promise.all([source,actingFields(options.persona,source),openFittings()]);
    if (this.disposed || loadId !== this._loadId) {
      VRMUtils.deepDispose(gltf.scene);
      return false;
    }

    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error("Invalid VRM file");

    // Rotate VRM 0.x models cleanly to face +Z toward camera
    VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
    });

    // Fit the incoming rig off stage. Let the displayed actor keep
    // breathing and the composer keep accepting input between mesh batches.
    const obsolete=()=>this.disposed || loadId!==this._loadId;
    let slice=performance.now();
    const pause=async()=>{
      if (performance.now()-slice<10)return;
      if(globalThis.scheduler?.yield)await scheduler.yield();
      else await new Promise(r=>setTimeout(r,0));
      slice=performance.now();
      if(obsolete())throw new Error("Superseded avatar");
    };
    const rig=Object.create(this);
    try {
      rig.rigKey=key;
      rig.vrm=vrm;
      rig.acting=acting;
      rig.persona=options.persona||"cheng";
      rig.style=STYLES[rig.persona]||STYLES.cheng;
      rig.detail=await refineAvatar(vrm,rig.persona,pause);
      rig.draft=bindDraft(vrm);
      if(vrm.lookAt)vrm.lookAt.autoUpdate=false;
      rig.bones=bindBones(vrm);
      rig.restHips=rig.bones.get("hips").node.position.clone();
      rig.facing=Math.sign(rig.bones.get("leftLowerArm").node.position.x)||1;
      rig.arms=measureArms(rig);
      rig.channels=bindFace(gltf);
      vrm.scene.updateMatrixWorld(true);
      const headPos=new THREE.Vector3(0,1.44,0);
      vrm.humanoid?.getNormalizedBoneNode("head")?.getWorldPosition(headPos);
      rig.eyeHeight=rig.bones.get("leftEye").node.getWorldPosition(new THREE.Vector3()).y;
      shapeFacialPlanes(rig);
      await pause();
      rig.headwear=styleHead(rig);
      await pause();
      rig.clothes=dressAvatar(rig);
      rig.blush=bindBlush(vrm,rig.eyeHeight);
      rig.muscle=new THREE.Vector4(0,0,0,0);
      rig.updatePortrait=bindPortrait(vrm,this.environment.portrait,rig.persona,rig.eyeHeight,rig.muscle);
      rig.headY=headPos.y+(options.cameraOffsetY||0);
      rig.baseDist=options.cameraDistance||1.36;
      rig._lightMaterials();
      await pause();
      // Submit the material variants against the actual portrait lights
      // before the rig's first visible draw, including the outline passes.
      await this.environment.prepare(vrm.scene,true,this.scene);
      if(obsolete()){VRMUtils.deepDispose(vrm.scene);return false}
      const maps=new Set();
      vrm.scene.traverse(mesh=>{
        if(!mesh.material)return;
        for(const mat of [mesh.material].flat())
          for(const tex of Object.values(mat))
            if(tex?.isTexture && tex.image && !tex.isRenderTargetTexture)maps.add(tex);
      });
      for(const tex of maps){
        this.renderer.initTexture(tex);
        await pause();
      }
    } catch(e) {
      VRMUtils.deepDispose(vrm.scene);
      if(obsolete())return false;
      throw e;
    }
    if(obsolete()){VRMUtils.deepDispose(vrm.scene);return false}
    this._enterRig(rig);
    return true;
  }

  setEmotion(emotion = "warm", intensity = .55, expression) {
    this.delivery = null;
    this.emotion = emotion;
    this.intensity = THREE.MathUtils.clamp(intensity, 0, 1);
    this.expression = expression || DEFAULT_EXPRESSION[emotion] || emotion;
  }

  perform(motion = {}) {
    motion ??= {};
    const gesture = motion.gesture || DEFAULT_GESTURE[this.persona]?.[this.emotion] || "nod";
    this.motion = {
      ...motion, gesture, start: this.elapsed, side: motion.side || this.style.side,
      duration: motion.duration ?? (gesture === "wave" ? 2.2 : 1.85) / this.style.tempo,
    };
  }

  // Acknowledge the submitted words while the local decoder prepares a
  // reply. Lips and large gestures must still wait for the audio clock.
  receive(attention,listen) {
    releaseView(this);
    const gentle=attention==="soft" || attention==="quiet";
    this.contact=null;
    beginReception(this,attention,listen);
    if(gentle || listen)this.setThinking(false);
    if(attention==="soft")this.setEmotion("calm",.39,"worry");
    else if(attention==="bright")this.setEmotion("warm",.43,"warm");
    else this.setEmotion("calm",.41,"neutral");
    if(gentle && this.blinkTimer>.45)this.blinkTimer=.218;
  }

  consider(plan) {
    return consider(this,plan);
  }

  // A search suggestion waits for consent. Let an ongoing hand gesture
  // settle instead of cutting it off or running the query on a timer.
  finishConsideration() {
    this.setThinking(false);
    this.receipt=null;
    if(this.intent)this.intent.answered??=this.elapsed;
    this.steadyUntil=Math.max(this.steadyUntil||0,this.elapsed+6);
  }

  deliver(cue, audible) {
    answer(this,cue);
    this.receipt=null;
    this.quietCompany=!!cue.silence;
    // A small pause in a difficult conversation is not an invitation
    // to return to playful idle beats. Release the hold on a new topic.
    this.steadyUntil=cue.care ? this.elapsed+36 : 0;
    const env=this.environment;
    if(cue.lamp && this.atmosphere==="lamp" && env.active?.place==="lamp" &&
        env.active.controller.setLight?.(cue.lamp,env.visualTime)){
      this.audioRoom?.keepsake?.({key:"lamp",dimmed:cue.lamp==="dim"},-.48);
    }
    if(cue.look?.place===this.atmosphere && !this.touch && !this.breathSync) {
      this.namedFocus={name:cue.look.name,place:cue.look.place,when:this.elapsed,quiet:this.quietCompany,tour:!!cue.look.tour};
      if(this.namedFocus.tour)present(this);
    }
    directLine(this, cue, audible);
    if(cue.contact)offer(this,cue.contact);
  }

  resetMotion() {
    this.setDance(null);
    cancelIntent(this);
    this.intervened=false;
    releaseView(this);
    if(this.life)this.life.requested=false;
    this.motion = this.touch = this.contact = null;
    this.canvas.parentElement?.querySelectorAll(".touch-ring").forEach(el => el.remove());
    this.mouthSmooth = 0;
    this.muscle?.set(0,0,0,0);
    this.focusBeat = this.cadence = this.namedFocus = this.sharedFocus = this.receipt = null;
    this.quietCompany=false;
    this.steadyUntil=0;
    this.delivery = this.viseme = this.mouthShape = null;
    this.thinking = this.listening = false;
    this.setSpeaking(false);
  }

  setSpeaking(on) {
    this.speaking = Boolean(on);
    if (!on) {
      this.mouthEnergy = this.hz = 0;
      this.viseme = null;
    }
  }

  setThinking(on) {
    this.thinking = Boolean(on);
  }

  setListening(on) {
    if(!on || !this.listening)this.cadence=null;
    this.listening = Boolean(on);
  }

  hearFrame(active) {
    listenBeat(this,active);
  }

  setMouthEnergy(energy, shape = null, hz=0) {
    this.hz=this.speaking && hz>=68 && hz<485 ? hz:0;
    this.mouthEnergy = this.speaking ? Math.max(0, Math.min(1, energy || 0)) : 0;
    this.viseme = this.speaking && shape?.length === 5 ? shape : null;
  }

  setDance(score) {
    setDance(this,score);
  }

  setBreathingSync(sync) {
    // sync = null OR { phase: "inhale"|"hold"|"exhale", level: 0..1 }
    this.breathSync = sync;
  }

  _animate(dt) {
    const progress = layer => layer ? (this.elapsed - layer.start) / layer.duration : 0;
    const phase = progress(this.motion);
    const tap = progress(this.touch);
    if (phase >= 1) this.motion = null;
    if (tap >= 1) this.touch = null;
    const touch = this.touch ? touchEnvelope(tap, this.touch.carry) : 0;
    const weight = envelope(phase) * (1 - touch);
    updateDelivery(this, dt);
    updateContact(this);
    updateIntent(this,dt);
    const c=this.contact;
    const phaseName=!c?"":c.met!==null?"met":c.amount>=.69?"ready":"starting";
    if(this.invitePhase!==phaseName || this.inviteKind!==c?.kind) {
      this.invitePhase=phaseName;
      this.inviteKind=c?.kind;
      this.canvas.dispatchEvent(new CustomEvent("handchange",{detail:{
        kind:c?.kind,phase:phaseName,title:c?.motion.title,
      }}));
    }
    attune(this, dt);
    updateAttention(this, dt);
    musicBody(this,dt);
    applyPose(this, dt, touch, tap, weight, phase);
    this.draft(this.air,dt);
    this.vrm.update(dt);
    this.clothes?.(dt);
    this.headwear(dt);
    applyFace(this, dt, touch, tap, weight);
  }

  /* ---------------------------------------------------------------- animation loop */

  _startLoop() {
    let lastFrame = -Infinity;
    const tick = now => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      // Avoid rendering several nearly identical high-resolution views
      // per 60 Hz interval on gaming displays. The clock includes skipped time.
      if (now - lastFrame < 12) return;
      lastFrame = now;
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      const world = this.environment;
      const sound = this.audioRoom;
      const sync = sound?.current && sound.scene === world.active?.place && sound.ctx.state === "running"
        ? sound.worldTime() : undefined;
      world.advance(dt,sync);
      this.air = world.air;
      if (!world.reduced) this._updateParticles(dt);
      this._updateCamera(dt);
      if (this.vrm) {
        this.liveStarted = true;
        this._animate(dt);
        this._updateShadows();
      }
      this.updatePortrait?.(this.atmosphere, world.visualTime, this.camYaw, world.weather, this.air, this.faceWeights);
      this.lights.rim.intensity = SCENE_LIGHTS[this.atmosphere].rimIntensity + .35 * world.weather;
      world.render(this.camera, this.scene, dt, this.camDist);
      if(this.vrm) this.noteMotion();
      if (sound) {
        sound.phase = world.time;
        sound.setView(this.camYaw + this.parallax);
        if(world.active?.place===sound.scene) sound.setWeather(world.air);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _updateParticles(dt) {
    if (!this.particles) return;
    const pos = this.particles.geometry.attributes.position;
    for (let i = 0; i < this._particleSeeds.length; i++) {
      const s = this._particleSeeds[i];
      let y = pos.getY(i) + s.speed * dt;
      if (y > 2.35) y = 0.4;
      const x = pos.getX(i) + Math.sin(this.elapsed * 0.4 + s.phase) * 0.0004;
      pos.setXYZ(i, x, y, pos.getZ(i));
    }
    pos.needsUpdate = true;
  }

  _updateCamera(dt) {
    const k = Math.min(1, dt * 4.5);
    this.camYaw += (this.camYawTarget - this.camYaw) * k;
    const room=this.contact?.room||0;
    const width=this.contact?.kind==="hug" ? (this.persona==="lin"?.834:.702)+Math.abs(this.camYaw)*.144 :
      this.contact?.kind==="five" ? .559 : .468;
    const reach=Math.min(2.1,.396 + width / (.683*this.camera.aspect));
    const distance=Math.max(1.07,reach);
    const back=Math.max(0,distance-this.camDistTarget)*room;
    const lookY=this.framing==="close" ? .121*room : 0;
    // Zoom for the widest reach once per phrase, never on each beat.
    // Keep high fingertips, both sleeves and planted feet in the shot.
    const r=this.dance, full=this.framing==="full",half=this.framing==="half";
    const coverage=r && !this.touch && !this.contact ? r.w : 0;
    const spread=full && r?.dance ? .09 : half && r?.release ? .14 :
      r?.singing && this.framing==="portrait" ? (this.persona==="lin"?.066:.035) : 0;
    const reachWidth=full ? (this.persona==="lin"?2.05:1.88) : half?1.43:this.persona==="lin"?.9:.82;
    const fit=Math.min(this.camDistTarget*1.48,reachWidth/(.686*this.camera.aspect));
    const topBar=full && r?.dance && this.scoreInset>.091;
    const ceiling=this.persona==="lin"?1.976:this.persona==="nuan"?1.793:1.864;
    const span=topBar ? ceiling/(1-this.scoreInset-.051) : 0;
    const space=spread ? coverage*Math.max(this.camDistTarget*spread,fit-this.camDistTarget,
      span/.686-this.camDistTarget) : 0;
    const centre=spread>=.09 ? coverage*(full?Math.max(.061,span*.449-this.camLookYTarget):.043):0;
    this.camDist += (this.camDistTarget+back+space - this.camDist) * k;
    this.camLookY += (this.camLookYTarget-lookY+centre - this.camLookY) * k;

    // A few centimetres of eye movement reveal the depth of the room.
    // Stop following the cursor while the user is reading or touching the avatar.
    const quiet = this.environment.reduced || this.dance || this.listening || this.speaking || this.thinking || this.touch || this.contact;
    const follow = quiet ? 0 : 1 - Math.exp(-dt * 2.3);
    this.parallax += (this.pointerNdc.x * .036 - this.parallax) * follow;
    this.elevation += (this.pointerNdc.y * .025 - this.elevation) * follow;
    this.pitch += (this.pitchTarget - this.pitch) * k;
    const yaw = this.camYaw + this.parallax;
    const radius = Math.cos(this.pitch) * this.camDist;
    const lift = Math.sin(this.pitch) * this.camDist + this.elevation;
    this.camera.position.set(Math.sin(yaw) * radius, this.camLookY + .05 + lift, Math.cos(yaw) * radius);
    this.camera.lookAt(0, this.camLookY, 0);
    compose(this,dt,yaw,radius,lift);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this.events.abort();
    this.environment.dispose();
    for(const {vrm} of this.waitingCast.values())VRMUtils.deepDispose(vrm.scene);
    this.waitingCast.clear();
    this.habits.clear();
    clearTimeout(this.hoverTimer);
    this.resetMotion();
    this.particles.geometry.dispose();
    this.particles.material.dispose();
    this.shadows[0].mesh.geometry.dispose();
    for (const { mesh } of this.shadows) mesh.material.dispose();
    if (this.vrm) {
      this.scene.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
