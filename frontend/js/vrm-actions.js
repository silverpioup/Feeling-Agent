// A phrase has two consecutive wrist targets and, optionally, a delayed
// counter-gesture for the other arm. Targets are local to the tapped side.
// The three columns are performed by Cheng, Nuan and Lin respectively.
// No left/right mirroring, speed changes or repeated taps count as new phrases.
const scores = {
  crown: [
    ["接住摸头", "nest", "rest", ["brush", "heart"], ["cheek", "guard", "guard"], ["ear", "collar"]],
    ["抬头回应", "lift", "smile", ["salute", "peace"], ["fan", "wave", "cheek"], ["brow", "fist"]],
    ["点头道谢", "bow", "joy", ["heart", "offer"], ["guard", "cup", "cup"], ["collar", "low"]],
  ],
  fringe: [
    ["拨开刘海", "turn", "soft", ["brow", "brush"], ["brush", "ear", "pinch"], ["temple", "ear"]],
    ["挡一下光", "squint", "wink", ["salute", "point"], ["brow", "fan", "brow"], ["brow", "stop"]],
    ["理好碎发", "dip", "shy", ["brush", "pinch"], ["temple", "cheek", "collar"], ["ear", "hem"]],
  ],
  temple: [
    ["想一想", "wonder", "think", ["temple", "index"], ["chin", "temple", "guard"], ["temple", "chin"]],
    ["侧头听", "listen", "soft", ["ear", "offer"], ["ear", "petal", "cup"], ["ear", "low"]],
    ["灵光一闪", "lift", "aha", ["chin", "sky"], ["pinch", "sky", "fan"], ["chin", "index"]],
  ],
  sideHair: [
    ["拢到耳后", "tilt", "soft", ["brush", "ear"], ["ear", "comb", "guard"], ["brush", "ear"]],
    ["顺下发梢", "dip", "rest", ["ear", "collar"], ["brush", "comb", "comb"], ["temple", "collar"]],
    ["跟着轻晃", "sway", "joy", ["comb", "peace"], ["comb", "fan", "ear"], ["ear", "side"]],
  ],
  hairTip: [
    ["捻住发梢", "look", "think", ["comb", "pinch"], ["comb", "pinch", "comb"], ["ear", "pinch"]],
    ["松手扬起", "unfold", "smile", ["pinch", "side"], ["pinch", "fan", "fan"], ["pinch", "low"]],
    ["抚平衣肩", "roll", "rest", ["collar", "comb"], ["ear", "collar", "comb"], ["pinch", "collar"]],
  ],
  brow: [
    ["扬眉求证", "wonder", "aha", ["brow", "index"], ["brow", "petal", "guard"], ["temple", "low"]],
    ["遮眼偷看", "peek", "wink", ["brow", "peace"], ["fan", "petal", "brow"], ["salute", "ear"]],
    ["揉开眉心", "nest", "rest", ["temple", "heart"], ["brow", "guard", "guard"], ["brow", "chin"]],
  ],
  eye: [
    ["眨眼会意", "tilt", "wink", ["temple", "peace"], ["cheek", "peace", "petal"], ["temple", "salute"]],
    ["凑近确认", "lean", "aha", ["index", "point"], ["fan", "cheek", "cheek"], ["chin", "stop"]],
    ["闭目一息", "dip", "rest", ["cheek", "heart"], ["petal", "cup", "cup"], ["brow", "collar"]],
  ],
  eyeCorner: [
    ["擦掉泪花", "nest", "shy", ["cheek", "pinch"], ["cheek", "pinch", "collar"], ["cheek", "collar"]],
    ["指指眼角", "listen", "smile", ["index", "temple"], ["temple", "peace", "cheek"], ["index", "temple"]],
    ["笑弯了眼", "laugh", "joy", ["cheek", "fan"], ["petal", "wave", "petal"], ["chin", "side"]],
  ],
  cheek: [
    ["托住脸颊", "nest", "shy", ["cheek", "chin"], ["cheek", "petal", "petal"], ["cheek", "chin"]],
    ["假装生气", "recoil", "puff", ["cheek", "index", "hip"], ["petal", "fist", "fist"], ["fist", "stop"]],
    ["回戳一下", "lean", "wink", ["cheek", "point"], ["pinch", "point", "cheek"], ["chin", "point"]],
  ],
  cheekbone: [
    ["手背贴脸", "tilt", "rest", ["guard", "cheek"], ["guard", "cheek", "cup"], ["collar", "cheek"]],
    ["侧过脸笑", "turn", "shy", ["temple", "wave"], ["fan", "chin", "guard"], ["cheek", "ear"]],
    ["框住笑脸", "sway", "joy", ["fan", "peace", "index"], ["fan", "petal", "petal"], ["salute", "index"]],
  ],
  lips: [
    ["稍等一下", "listen", "think", ["chin", "index"], ["chin", "pinch", "cup"], ["index", "chin"]],
    ["掩口轻笑", "laugh", "joy", ["guard", "fan"], ["chin", "fan", "guard"], ["collar", "chin"]],
    ["把话递来", "lean", "soft", ["chin", "offer"], ["petal", "offer", "cup"], ["chin", "low"]],
  ],
  chin: [
    ["托腮沉思", "wonder", "think", ["index", "chin"], ["guard", "chin", "cup"], ["fist", "chin"]],
    ["想通了", "yes", "aha", ["chin", "thumb"], ["chin", "index", "fan"], ["chin", "thumb"]],
    ["抬颏示意", "lift", "smile", ["chin", "side"], ["petal", "side", "guard"], ["chin", "salute"]],
  ],
  bridge: [
    ["扶正鼻梁", "squint", "think", ["index", "brow"], ["pinch", "brow", "guard"], ["pinch", "temple"]],
    ["歪头打量", "peek", "wink", ["brow", "side"], ["brow", "peace", "petal"], ["brow", "side"]],
    ["眯眼缓缓", "dip", "rest", ["brow", "guard"], ["temple", "cup", "cheek"], ["salute", "collar"]],
  ],
  nose: [
    ["缩头躲闪", "recoil", "puff", ["guard", "stop"], ["pinch", "guard", "guard"], ["stop", "collar"]],
    ["点到为止", "no", "wink", ["pinch", "index"], ["guard", "point", "fan"], ["stop", "index"]],
    ["忍不住笑", "laugh", "joy", ["guard", "thumb"], ["cheek", "fan", "pinch"], ["guard", "side"]],
  ],
  shoulder: [
    ["耸肩回头", "shrug", "aha", ["comb", "open"], ["guard", "open", "open"], ["collar", "side"]],
    ["松松肩膀", "roll", "soft", ["collar", "side"], ["comb", "side", "comb"], ["ear", "hip"]],
    ["交给我吧", "yes", "smile", ["heart", "thumb"], ["heart", "fist", "guard"], ["collar", "thumb"]],
  ],
  upperArm: [
    ["试试力气", "flex", "wink", ["fist", "cheer", "hip"], ["fist", "cheer", "cheer"], ["bump", "fist"]],
    ["侧身让路", "turn", "soft", ["stop", "side"], ["guard", "side", "heart"], ["stop", "low"]],
    ["挽起衣袖", "look", "think", ["low", "fist", "pinch"], ["hem", "guard", "pinch"], ["low", "fist"]],
  ],
  lowerArm: [
    ["弯臂招呼", "listen", "smile", ["side", "wave"], ["side", "fan", "wave"], ["low", "salute"]],
    ["摆臂松劲", "sway", "rest", ["fist", "hem"], ["guard", "hem", "side"], ["fist", "low"]],
    ["拉开架势", "flex", "aha", ["guard", "bump", "fist"], ["fist", "side", "fist"], ["fist", "bump"]],
  ],
  elbow: [
    ["肘尖一靠", "tilt", "soft", ["hip", "chin"], ["collar", "chin", "guard"], ["hip", "chin"]],
    ["稳住重心", "unfold", "rest", ["hip", "side", "low"], ["guard", "side", "side"], ["hip", "side"]],
    ["准备出发", "lean", "smile", ["hip", "point", "fist"], ["fist", "sky", "guard"], ["hip", "thumb"]],
  ],
  forearm: [
    ["翻手邀约", "turn", "soft", ["low", "offer"], ["low", "cup", "cup"], ["low", "open"]],
    ["隔空击掌", "lean", "joy", ["stop", "wave", "hip"], ["cup", "wave", "fan"], ["fist", "wave"]],
    ["挥手致意", "sway", "wink", ["side", "salute"], ["open", "fan", "fan"], ["side", "salute"]],
  ],
  cuff: [
    ["看一眼袖口", "look", "think", ["hem", "pinch"], ["hem", "pinch", "guard"], ["hem", "fist"]],
    ["掸掉绒毛", "roll", "soft", ["pinch", "low"], ["pinch", "open", "collar"], ["pinch", "side"]],
    ["袖口藏手", "nest", "shy", ["fist", "collar"], ["fan", "guard", "collar"], ["fist", "collar"]],
  ],
  wrist: [
    ["转腕放松", "roll", "rest", ["stop", "open"], ["fan", "open", "side"], ["stop", "open"]],
    ["时间到了", "yes", "aha", ["low", "index", "hip"], ["cup", "index", "guard"], ["low", "index"]],
    ["牵你过来", "lean", "soft", ["offer", "guard"], ["offer", "guard", "cup"], ["open", "fist"]],
  ],
  palm: [
    ["掌心相迎", "lean", "smile", ["guard", "highFive"], ["cup", "highFive", "guard"], ["open", "highFive"]],
    ["专属暗号", "yes", "joy", ["peace", "peace"], ["wave", "wave", "wave"], ["bump", "bump"]],
    ["收进心口", "bow", "soft", ["wave", "heart"], ["wave", "guard", "guard"], ["stop", "heart"]],
  ],
  thumb: [
    ["竖起拇指", "lift", "smile", ["fist", "thumb"], ["guard", "thumb", "cheek"], ["bump", "thumb"]],
    ["互相打气", "flex", "joy", ["thumb", "cheer"], ["thumb", "cheer", "thumb"], ["thumb", "bump"]],
    ["说好啦", "yes", "wink", ["thumb", "bump"], ["pinch", "thumb", "thumb"], ["thumb", "collar"]],
  ],
  fingers: [
    ["五指开花", "unfold", "joy", ["fist", "fan"], ["guard", "fan", "fan"], ["fist", "open"]],
    ["伸出两指", "tilt", "wink", ["index", "peace"], ["index", "peace", "peace"], ["fist", "peace"]],
    ["屈指招手", "listen", "soft", ["open", "curl"], ["fan", "curl", "cup"], ["low", "curl"]],
  ],
  fingertips: [
    ["指尖相碰", "lean", "shy", ["index", "point", "heart"], ["index", "point", "pinch"], ["pinch", "point"]],
    ["拉钩为约", "yes", "smile", ["pinch", "promise"], ["cup", "promise", "cheek"], ["fist", "promise"]],
    ["划向夜空", "wonder", "aha", ["point", "sky"], ["point", "sky", "open"], ["point", "index"]],
  ],
  collar: [
    ["整理领口", "dip", "think", ["pinch", "collar"], ["collar", "pinch", "collar"], ["collar", "pinch"]],
    ["裹紧外衣", "nest", "rest", ["collar", "heart"], ["collar", "guard", "guard"], ["pinch", "heart"]],
    ["抬手问候", "lift", "smile", ["collar", "salute"], ["guard", "wave", "cup"], ["collar", "salute"]],
  ],
  collarbone: [
    ["拍拍自己", "yes", "soft", ["guard", "heart"], ["guard", "heart", "low"], ["fist", "heart"]],
    ["深吸一口气", "unfold", "rest", ["heart", "open"], ["collar", "open", "open"], ["heart", "side"]],
    ["不好意思", "tilt", "shy", ["collar", "ear"], ["pinch", "cheek", "collar"], ["collar", "ear"]],
  ],
  chest: [
    ["收到心意", "bow", "soft", ["offer", "heart"], ["cup", "heart", "side"], ["low", "heart"]],
    ["认真保证", "yes", "smile", ["heart", "fist"], ["heart", "thumb", "cup"], ["heart", "bump"]],
    ["把温暖送回", "unfold", "joy", ["heart", "wave"], ["guard", "offer", "offer"], ["heart", "open"]],
  ],
  ribs: [
    ["侧过身去", "recoil", "aha", ["hip", "stop"], ["low", "guard", "fan"], ["low", "stop"]],
    ["笑得弯腰", "laugh", "joy", ["hip", "guard"], ["hem", "cheek", "guard"], ["hip", "collar"]],
    ["给个拥抱", "unfold", "soft", ["guard", "open", "open"], ["open", "cup", "cup"], ["guard", "open"]],
  ],
  waist: [
    ["扶腰站稳", "roll", "think", ["side", "hip"], ["side", "hem", "guard"], ["side", "hip"]],
    ["摆手谢绝", "no", "puff", ["hip", "index"], ["fist", "stop", "stop"], ["hip", "stop"]],
    ["请看这边", "turn", "smile", ["hip", "open"], ["hem", "open", "ear"], ["hip", "open"]],
  ],
  flank: [
    ["闪身避开", "peek", "wink", ["hem", "guard"], ["hem", "fan", "guard"], ["hem", "stop"]],
    ["左右平衡", "sway", "soft", ["low", "side", "side"], ["open", "side", "low"], ["low", "side"]],
    ["举臂伸展", "lift", "rest", ["side", "sky"], ["open", "sky", "open"], ["side", "index"]],
  ],
  hem: [
    ["抚平下摆", "look", "think", ["hip", "hem"], ["pinch", "hem", "hem"], ["fist", "hem"]],
    ["提起衣角", "bow", "shy", ["hem", "side"], ["hem", "side", "hem"], ["hem", "low"]],
    ["转身展示", "turn", "joy", ["hem", "open", "hip"], ["hem", "open", "open"], ["hem", "side"]],
  ],
  thigh: [
    ["抬膝试步", "march", "aha", ["hip", "fist", "guard"], ["hem", "fist", "side"], ["hip", "fist"]],
    ["收腿让位", "back", "soft", ["low", "open"], ["side", "cup", "hem"], ["open", "side"]],
    ["小步前探", "reach", "think", ["fist", "point"], ["guard", "low", "fan"], ["fist", "point"]],
  ],
  knee: [
    ["低头看膝盖", "fold", "aha", ["guard", "low"], ["fan", "low", "guard"], ["collar", "hem"]],
    ["屈膝致意", "curtsy", "shy", ["side", "heart"], ["side", "heart", "hem"], ["side", "heart"]],
    ["原地踏步", "march", "joy", ["fist", "sky", "hip"], ["fist", "wave", "guard"], ["fist", "side"]],
  ],
  shin: [
    ["伸腿一探", "reach", "smile", ["side", "low"], ["side", "low", "open"], ["hip", "low"]],
    ["脚下留意", "fold", "think", ["low", "stop"], ["guard", "stop", "side"], ["hem", "index"]],
    ["侧步绕过", "skate", "wink", ["guard", "side"], ["fan", "side", "open"], ["guard", "low"]],
  ],
  calf: [
    ["小腿后收", "back", "aha", ["hem", "fist"], ["low", "fist", "guard"], ["hem", "collar"]],
    ["轻轻拉伸", "reach", "rest", ["hip", "low"], ["hem", "low", "hem"], ["side", "low"]],
    ["脚跟上扬", "skip", "joy", ["side", "cheer"], ["side", "cheer", "peace"], ["side", "fist"]],
  ],
  ankle: [
    ["活动脚踝", "circle", "think", ["hem", "low"], ["low", "side", "hem"], ["open", "low"]],
    ["找回平衡", "skate", "aha", ["fist", "side", "stop"], ["fist", "open", "side"], ["stop", "side"]],
    ["轻轻落脚", "tap", "rest", ["side", "collar"], ["side", "guard", "guard"], ["side", "collar"]],
  ],
  instep: [
    ["绷起脚背", "pointToe", "smile", ["low", "point"], ["low", "point", "side"], ["hem", "point"]],
    ["收腿看看", "back", "think", ["open", "hip"], ["open", "hem", "guard"], ["low", "hip"]],
    ["踢出节拍", "march", "joy", ["guard", "cheer"], ["cup", "cheer", "fist"], ["fist", "thumb"]],
  ],
  toe: [
    ["脚尖点拍", "tap", "wink", ["index", "low"], ["index", "low", "side"], ["index", "low"]],
    ["踮脚够高", "skip", "aha", ["index", "sky"], ["fan", "sky", "fan"], ["index", "salute"]],
    ["脚尖画圈", "circle", "joy", ["point", "side"], ["point", "side", "cup"], ["point", "low"]],
  ],
  sole: [
    ["脚底怕痒", "skip", "joy", ["low", "guard"], ["low", "cheek", "fan"], ["low", "collar"]],
    ["抬脚检查", "fold", "think", ["open", "low"], ["side", "pinch", "low"], ["low", "pinch"]],
    ["站稳道谢", "curtsy", "soft", ["low", "heart"], ["low", "heart", "open"], ["open", "heart"]],
  ],
};


// On familiar contacts the intent of the gesture also changes. A tap near
// the eyes might be a private joke, a shy look or a moment of consideration.
const signatures = {
  cheng: {
    crown: [["捋发领情", "dip", "soft"], ["敬礼比耶", "lift", "wink"], ["欠身回礼", "bow", "smile"]],
    fringe: [["撩开额发", "turn", "aha"], ["眺望指路", "squint", "smile"], ["捻去碎发", "look", "think"]],
    sideHair: [["掖好短发", "tilt", "soft"], ["顺发拢领", "dip", "rest"], ["摆头比耶", "sway", "wink"]],
    eye: [["会意比耶", "tilt", "wink"], ["指向你", "lean", "aha"], ["闭眼会心", "dip", "rest"]],
    cheek: [["托腮等你", "listen", "shy"], ["叉腰抗议", "no", "puff"], ["回戳一下", "lean", "wink"]],
    shoulder: [["耸肩摊手", "shrug", "aha"], ["转肩伸臂", "roll", "soft"], ["拍胸保证", "yes", "smile"]],
    palm: [["迎上击掌", "lean", "aha"], ["胜利手势", "lift", "wink"], ["挥手致谢", "bow", "soft"]],
    chest: [["认真领情", "bow", "soft"], ["握拳保证", "yes", "smile"], ["抬手相送", "unfold", "joy"]],
    toe: [["指尖打拍", "tap", "wink"], ["踮脚指天", "skip", "aha"], ["划圈指路", "circle", "smile"]],
  },
  nuan: {
    crown: [["缩肩偷笑", "nest", "joy"], ["双手开花", "sway", "joy"], ["捧住心意", "unfold", "shy"]],
    fringe: [["摸摸发夹", "tilt", "shy"], ["双手遮光", "peek", "wink"], ["拢发贴脸", "nest", "rest"]],
    sideHair: [["拢住马尾", "sway", "shy"], ["理顺两侧", "nest", "soft"], ["发梢起舞", "laugh", "joy"]],
    eye: [["笑眼开花", "sway", "joy"], ["双手捧脸", "peek", "shy"], ["双掌接梦", "nest", "rest"]],
    cheek: [["花瓣托脸", "tilt", "joy"], ["小拳头抗议", "recoil", "puff"], ["指尖挠痒", "laugh", "wink"]],
    shoulder: [["摊开双手", "unfold", "soft"], ["轻摆衣袖", "sway", "joy"], ["双拳鼓劲", "flex", "joy"]],
    palm: [["抬袖击掌", "tilt", "smile"], ["双手挥舞", "sway", "joy"], ["双手珍藏", "nest", "shy"]],
    chest: [["抱住心意", "nest", "shy"], ["拇指鼓励", "lift", "joy"], ["递出暖意", "lean", "soft"]],
    toe: [["小步点拍", "pointToe", "joy"], ["伸手摘星", "skip", "joy"], ["裙摆小旋律", "skate", "wink"]],
  },
  lin: {
    crown: [["低头拢领", "look", "shy"], ["遮光握拳", "squint", "think"], ["颔首致意", "yes", "soft"]],
    fringe: [["顺到耳后", "dip", "rest"], ["抬手挡光", "recoil", "aha"], ["低头掸衣", "turn", "soft"]],
    sideHair: [["拂发倾听", "listen", "think"], ["扶稳衣领", "turn", "rest"], ["拂发侧身", "turn", "smile"]],
    eye: [["抬手应答", "yes", "soft"], ["抬掌稍等", "wonder", "think"], ["垂眼拢领", "turn", "shy"]],
    cheek: [["托腮琢磨", "wonder", "think"], ["抬手打住", "turn", "aha"], ["伸指回应", "yes", "smile"]],
    shoulder: [["侧身松肩", "turn", "think"], ["收手扶腰", "look", "rest"], ["颔首肯定", "dip", "soft"]],
    palm: [["慢半拍击掌", "turn", "soft"], ["默契碰拳", "yes", "smile"], ["收掌回应", "dip", "rest"]],
    chest: [["颔首收下", "dip", "rest"], ["握拳回应", "lean", "aha"], ["侧身让座", "turn", "soft"]],
    toe: [["垂手点地", "reach", "think"], ["抬手示意", "march", "smile"], ["低头探步", "circle", "soft"]],
  },
};

const library = new Map();
for (const [index, persona] of ["cheng", "nuan", "lin"].entries()) {
  const regions = new Map();
  for (const [region, variants] of Object.entries(scores)) {
    regions.set(region, variants.map((row, variation) => {
      const [name, body, face] = signatures[persona][region]?.[variation] || row;
      const [startPose, endPose, support = null] = row[index + 3];
      const length = ["bow", "wonder", "unfold", "curtsy", "circle", "sway"].includes(body)
        ? .34 : ["recoil", "squint", "peek", "yes"].includes(body) ? -.12 : 0;
      const duration = [1.94, 2.18, 2.35][index] + length;
      return Object.freeze({ id: [persona, region, variation].join("."), name, region, persona,
        variation, duration, body, face, startPose, endPose, support });
    }));
  }
  library.set(persona, { regions, all: Object.freeze([...regions.values()].flat()) });
}

export function actionsFor(persona) {
  return library.get(persona)?.all || [];
}

export function actionFor(persona, region, variation = 0) {
  return library.get(persona)?.regions.get(region)?.[variation] || null;
}

const smooth = n => n * n * (3 - 2 * n);
const fade = (t, a, b) => smooth(Math.max(0, Math.min(1, (t - a) / (b - a))));

const habits = {
  cheng: [
    { at: 6, length: 3.8, right: "hip", turn: .12, tilt: -.05, glance: .29 },
    { at: 17, length: 2.9, left: "brush", turn: .03, tilt: -.11, glance: -.42 },
  ],
  nuan: [
    { at: 5, length: 4.2, left: "guard", right: "guard", turn: -.08, tilt: .14, glance: .17 },
    { at: 15, length: 3.7, left: "comb", right: "hem", turn: .11, tilt: -.12, glance: -.55 },
  ],
  lin: [
    { at: 8, length: 4, right: "collar", turn: -.11, tilt: .06, glance: -.56 },
    { at: 19, length: 3.6, left: "hem", turn: .09, tilt: -.05, glance: -.43 },
  ],
};

export function sampleIdle(persona, time) {
  const t = time % (persona === "lin" ? 28 : persona === "nuan" ? 22 : 24);
  for (const habit of habits[persona] || []) {
    const p = (t - habit.at) / habit.length;
    if (p <= 0 || p >= 1) continue;
    const amount = fade(p, .065, .37) * fade(p, .98, .63);
    const gaze = fade(p, 0, .2) * fade(p, .73, .45);
    return { ...habit, amount, gaze };
  }
  return null;
}

// The first hit is led by the eyes. Cheng turns and commits immediately.
// Nuan's other sleeve follows a little late. Lin considers, then answers.
export function sampleArm(action, local, p, previous) {
  const { persona, startPose, endPose, support } = action;
  if (!local && !support) return null;
  const lin = persona === "lin", nuan = persona === "nuan";
  const t = p - (local ? 0 : nuan ? .073 : .045);
  const from = local ? startPose : support, to = local ? endPose : support;
  const mix = fade(t, lin ? .34 : .29, nuan ? .6 : .56);
  const amount = (previous + (1 - previous) * fade(t, lin ? .1 : .04, lin ? .34 : .29))
    * fade(t, local ? .96 : .91, lin ? .69 : .71);
  const flourish = fade(t, .16, .34) * fade(t, .89, .68);
  const reach = fade(t, .29, .55) * fade(t, .76, .6);
  const swing = Math.sin((t - .26) * Math.PI * (nuan ? 9 : lin ? 4 : 7)) * flourish;
  return { from, to, mix, amount, swing, reach };
}

// Radians in the contacted side's frame. Positive lean is forward,
// positive turn faces the contact, positive roll leans away. Each body
// response has a preparation, a weight transfer and a smaller follow-through.
export function sampleBody(action, p) {
  const a = fade(p, .04, .31), b = fade(p, .3, .62);
  const first = a * (1 - b);
  const swing = a * Math.sin((p - .12) * 2.45 * Math.PI);
  const double = a * Math.sin((p - .13) * 5 * Math.PI);
  let lean = 0, turn = 0, rock = 0, pitch = 0, yaw = 0, tilt = 0;
  let shrug = 0, dip = 0, gazeX = 0, gazeY = 0;
  switch (action.body) {
    case "nest":    tilt = -.19 * a; pitch = .09 * first; rock = -.052 * a; break;
    case "lift":    lean = -.082 * a; pitch = -.165 * first; gazeY = .53 * (1 - b); break;
    case "bow":     lean = .216 * (a - .56 * b); pitch = .18 * first; gazeY = -.53 * first; dip = .16 * a; break;
    case "turn":    turn = .21 * a; yaw = -.17 * b; gazeX = -.61 * b; break;
    case "squint":  lean = .114 * b; pitch = -.116 * first; yaw = -.135 * a; gazeY = .34 * a; break;
    case "dip":     pitch = .17 * first; lean = .064 * a; gazeY = -.56 * first; break;
    case "wonder":  tilt = .14 * a; yaw = -.14 * first; gazeX = -.86 * (1 - b); gazeY = .62 * (1 - b); break;
    case "listen":  turn = -.092 * a; lean = .1 * b; tilt = -.204 * a; gazeX = .25 * a; break;
    case "tilt":    tilt = -.145 * swing; rock = -.074 * a; yaw = .077 * b; break;
    case "sway":    rock = .13 * swing; tilt = -.085 * swing; yaw = .085 * a; break;
    case "look":    yaw = .13 * a; pitch = .13 * first; gazeY = -.78 * (1 - b); gazeX = .55 * first; break;
    case "unfold":  lean = .071 * first - .092 * b; shrug = .121 * first; pitch = -.071 * b; break;
    case "roll":    turn = .14 * swing; shrug = .19 * first; tilt = .13 * b; rock = .068 * a; break;
    case "peek":    yaw = -.149 * swing; tilt = .135 * a; rock = .083 * swing; gazeX = .7 * first; break;
    case "lean":    lean = .124 * a; pitch = -.09 * b; turn = -.12 * b; gazeY = -.28 * first; break;
    case "laugh":   lean = .153 * a; pitch = .118 * double; shrug = .125 * (a + .4 * double); break;
    case "recoil":  lean = -.132 * first; turn = -.136 * a; tilt = .117 * a; shrug = .13 * first; break;
    case "yes":     pitch = .115 * (a + .78 * double); lean = .056 * b; break;
    case "no":      yaw = .206 * double; rock = .068 * swing; pitch = -.057 * first; break;
    case "shrug":   shrug = .21 * first; tilt = .137 * swing; lean = -.056 * a; break;
    case "flex":    turn = -.156 * first; lean = -.072 * a; rock = .069 * b; shrug = .13 * b; break;
    default:        rock = -.082 * swing; lean = action.body === "curtsy" ? .169 * a : .03 * a;
                    dip = action.body === "curtsy" ? .26 * a : 0; gazeY = -.33 * first;
  }
  if (action.persona === "cheng") {
    // A small chin-up check, then eye contact.
    pitch -= .066 * b;
    yaw -= .055 * b;
    turn -= .055 * first;
  } else if (action.persona === "nuan") {
    tilt -= .066 * swing;
    lean += .058 * first;
    dip += .095 * first;
  } else {
    pitch += .078 * first;
    turn += .055 * a;
    gazeY -= .28 * (1 - b);
    yaw -= turn * .36;
  }
  return { lean, turn, rock, pitch, yaw, tilt, shrug, dip, gazeX, gazeY };
}

// A leg phrase changes the hip/knee trajectory and ankle articulation only
// on the free side. The standing leg and weight transfer stay in applyPose.
export function sampleStep(body, p) {
  const out = fade(p, .25, .52) * fade(p, .8, .62);
  const circle = (p - .29) * 4 * Math.PI;
  // hip flexion, knee bend, toe pitch, outward turn, abduction
  switch (body) {
    case "march":    return [.47 + .24 * out, .91, .08, 0, .11];
    case "back":     return [.17, .8 + .23 * out, .24, .1, .12];
    case "reach":    return [.41, .75 - .51 * out, -.09, 0, .13];
    case "fold":     return [.56, 1.1, .04, -.27 * out, .26];
    case "curtsy":   return [.29, .74, .16, .16, .18];
    case "skate":    return [.28, .69, .09, .13, .11 + .23 * out];
    case "skip":     return [.28, .79 + .32 * out, .23, .11, .25];
    case "circle":   return [.45, .88, .14 + .16 * Math.sin(circle), .16 * Math.cos(circle), .21];
    case "tap":      return [.24, .54 + .16 * Math.sin(circle * 1.8), .23, .04, .13];
    case "pointToe": return [.46, .69, .33 * out, .08, .17];
    default: return null;
  }
}
