import { MathUtils, Euler, Matrix4, Quaternion, Vector3 } from "three";

// Solve in the shoulder frame, with X pointing out, Y up and Z forward.
// The elbow pole selects the plane of flexion, independent of palm roll.
const X = new Vector3(1, 0, 0);
const wrist = new Vector3(), pole = new Vector3(), upper = new Vector3(), lower = new Vector3();
const fingers = new Vector3(), back = new Vector3(), normal = new Vector3(), cross = new Vector3();
const basis = new Matrix4(), rest = new Quaternion(), goal = new Quaternion();
const upperQ = new Quaternion(), lowerQ = new Quaternion(), handQ = new Quaternion();
const local = new Quaternion(), angles = new Euler();
const startWrist = new Vector3(), startPole = new Vector3(), startPalm = new Quaternion();
const travelPalm = new Quaternion(), dockWrist = new Vector3(), dockPole = new Vector3();
const dockPalm = new Quaternion(), originWrist = new Vector3(), originPole = new Vector3();
const tipDirection = new Vector3(), limitQ = new Quaternion(), neutralQ = new Quaternion();

function frame(out, x, y) {
  cross.crossVectors(x, y).normalize();
  y.crossVectors(cross, x).normalize();
  return out.setFromRotationMatrix(basis.makeBasis(x, y, cross));
}

// The oversized VRoid jackets extend 36 / 78 mm past the wrist. Gather
// only the end of each sleeve, preserving the trim and UVs. Keep the cuff
// attached to the forearm when the hand turns over or bends at the wrist.
function fitCuffs(mesh) {
  if (!mesh.isSkinnedMesh) return;
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!/_Tops_\d+_CLOTH/.test(mat.name)) return;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  for (const side of ["L", "R"]) {
    const hand = bones.findIndex(b => b.name === "J_Bip_" + side + "_Hand");
    const arm = bones.findIndex(b => b.name === "J_Bip_" + side + "_LowerArm");
    if (hand < 0 || arm < 0) continue;
    const pivot = new Vector3().setFromMatrixPosition(boneInverses[hand].clone().invert());
    const sign = Math.sign(pivot.x);
    let length = 0;
    for (let i = 0; i < position.count; i++) {
      length = Math.max(length, sign * (position.getX(i) - pivot.x));
    }
    if (length < .003 || length > .09) continue;
    const gather = length - .0048;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const a = sign * (x - pivot.x);
      if (a < -.166) continue;
      const t = Math.min(1, (a + .166) / (length + .124));
      const k = t * t * (3 - 2 * t);
      const pinch=(length<.018?.136:.225)*k;
      position.setXYZ(i, x - sign * gather * k,
        position.getY(i) * (1 - pinch) + pivot.y * pinch,
        position.getZ(i) * (1 - pinch) + pivot.z * pinch);
      if (a > -.052) {
        const hinge=(a+.052)/(length+.052);
        const handShare=.217*hinge*hinge;
        skinIndex.setXYZW(i, arm, hand, 0, 0);
        skinWeight.setXYZW(i, 1-handShare, handShare, 0, 0);
      }
    }
  }
  mesh.geometry.computeVertexNormals();
}

export function measureArms(d) {
  d.vrm.scene.traverse(fitCuffs);
  const arms = {};
  for (const side of ["left", "right"]) {
    const sign = side === "left" ? 1 : -1;
    const link = name => {
      const v = d.bones.get(side + name).node.position.clone();
      v.x *= sign * d.facing;
      v.z *= d.facing;
      return { length: v.length(), align: new Quaternion().setFromUnitVectors(v.normalize(), X) };
    };
    arms[side] = {
      upper: link("LowerArm"), lower: link("Hand"),
      wrist: new Vector3(), pole: new Vector3(), palm: new Quaternion(),
      pose: null, amount: 0,
    };
  }
  return arms;
}

// Each target specifies wrist displacement from the upper arm, elbow pole,
// fingertip direction and back of the hand. Distances are in metres.
function target(name, lin, swing, reach) {
  const shoulder = lin ? .046 : 0;
  switch (name) {
    // Small differences in shoulder breadth and forearm length matter at
    // arm's reach. Negative reach is the recoil of actual palm contact.
    case "five":
      wrist.set(.12+shoulder*.18+.006*swing,.018+.009*swing-.034*reach,.329+shoulder*1.36+.073*reach);
      pole.set(.75,-1,-.21);
      fingers.set(-.072+.069*swing,1,.25+.28*reach);
      back.set(.04,.15,-1);
      break;
    case "knock":
      wrist.set(.031-shoulder*.15,-.036+.009*swing,.362+shoulder*1.31+.059*reach);
      pole.set(.45,-1,-.12);
      fingers.set(-.19,.123,1);
      back.set(.61,1,-.04);
      break;
    case "hold":
      wrist.set(-.012+shoulder*.08,-.073+.011*swing+.028*reach,.311+shoulder*1.52-.025*reach);
      pole.set(.62,-1,-.12);
      fingers.set(-.31,.24+.21*reach,1);
      back.set(.13,-1,.27);
      break;
    case "hug":
      wrist.set(.254-.199*reach+shoulder*.52,-.090+.093*reach+.023*swing,.229+shoulder*1.31+.122*reach);
      pole.set(.84,-.64,-.25);
      fingers.set(-.067-.371*reach,.204+.13*swing,1);
      back.set(1,-.25,.39);
      break;
    case "highFive":
      wrist.set(.099 - .054 * reach, .085 + .019 * reach, .243 + .119 * reach);
      pole.set(.86, -1, -.1);
      fingers.set(-.088, 1, .18);
      back.set(.06, .12, -1);
      break;
    case "peace":
      wrist.set(.116 - shoulder, .088 + .014 * swing, .21);
      pole.set(.72, -1, -.1);
      fingers.set(-.26 + .16 * swing, 1, .07);
      back.set(.2, 0, -1);
      break;
    case "wave":
      wrist.set(.171 + .045 * swing, (lin ? .062 : .096) + .018 * reach, .19 + .061 * reach);
      pole.set(.93, -1, -.17);
      fingers.set(-.1 + .43 * swing, 1, .1);
      back.set(.08, .06, -1);
      break;
    case "bump":
      wrist.set(.082, -.048 + .031 * reach, .335 + .067 * reach);
      pole.set(.37, -1, .03);
      fingers.set(-.13, .11, 1);
      back.set(.19, .98, .07);
      break;
    case "index":
    case "fist":
    case "thumb":
    case "promise":
      wrist.set(.093 + .017 * swing, .006 + .06 * reach, name === "promise" ? .33 : .226);
      pole.set(.55, -1, -.16);
      fingers.set(-.17 + .12 * swing, 1, .12);
      back.set(.72, .14, -.86);
      if (name === "thumb") {
        wrist.z += .084 * reach;
        fingers.set(-.62, .26, .97);
        back.set(.86, -.1, .44);
      }
      if (name === "fist") wrist.y -= .094;
      if (name === "promise") back.set(.35, -.07, 1);
      break;
    case "point":
      wrist.set(.032 - .05 * reach, .001 + .02 * swing, .313 + .068 * reach);
      pole.set(.35, -1, -.025);
      fingers.set(-.22, .18, 1);
      back.set(.81, .4, .05);
      break;
    case "sky":
      wrist.set(.19 + .039 * swing, .214 + .069 * reach, .166);
      pole.set(.97, -.79, -.25);
      fingers.set(.32, 1, .077);
      back.set(.6, 0, -.71);
      break;
    case "fan":
      wrist.set(.071 - shoulder + .023 * swing, .058 + .047 * reach, .2);
      pole.set(.34, -1, -.1);
      fingers.set(-.51 + .26 * swing, 1, -.12);
      back.set(.3, .3, 1);
      break;
    case "stop":
      wrist.set(.134, -.072 + .024 * reach, .302 + .052 * reach);
      pole.set(.46, -1, .02);
      fingers.set(.04 + .14 * swing, .92, .41);
      back.set(.08, .06, -1);
      break;
    case "offer":
    case "cup":
    case "curl":
      wrist.set(name === "cup" ? -.01 - shoulder : .061, -.141 + .032 * swing,
        name === "cup" ? .239 : .279 + .082 * reach);
      pole.set(.41, -1, -.16);
      fingers.set(name === "cup" ? -.3 : -.12, .33 + .14 * reach, 1);
      back.set(.16, -1, .06);
      break;
    case "heart":
      wrist.set(-.067 - shoulder, -.062 + .012 * reach, .185);
      pole.set(.46, -1, .18);
      fingers.set(-1, .42, -.23);
      back.set(-.07, .14, 1);
      break;
    case "collar":
      wrist.set(-.043 - shoulder, -.057, .164);
      pole.set(.15, -1, .12);
      fingers.set(-.7, .86, -.14);
      back.set(.45, .05, 1);
      break;
    case "cheek":
      wrist.set(.036 - shoulder, .006 + .013 * reach, .129);
      pole.set(.41, -1, .15);
      fingers.set(-.19, 1, -.245);
      back.set(.75, .08, .84);
      break;
    case "hair":
    case "brush":
      wrist.set(.089 - shoulder, .094 + .026 * reach, .128);
      pole.set(.84, -.94, .2);
      fingers.set(-.56, 1, -.27);
      back.set(1, .26, .57);
      break;
    case "ear":
      wrist.set((lin ? .113 : .097) - shoulder, .059 + .021 * swing, .11);
      pole.set(.91, -.94, -.02);
      fingers.set(-.17, 1, -.32);
      back.set(1, .21, .35);
      break;
    case "comb":
      wrist.set(.087 - shoulder, .026 - .061 * reach, .109);
      pole.set(.61, -1, .07);
      fingers.set(-.43, .93, -.31);
      back.set(.87, .11, .4);
      break;
    case "temple":
    case "brow":
    case "salute":
      wrist.set((name === "brow" ? .056 : .094) - shoulder, .135 + .024 * reach, .151);
      pole.set(1, -.66, -.15);
      fingers.set(-.88, name === "salute" ? .67 : .51, -.24);
      back.set(.45, .22, .96);
      if (name === "salute") wrist.x += .038 * reach;
      break;
    case "chin":
      wrist.set(-.026 - shoulder, .029 + .012 * swing, .152);
      pole.set(.18, -1, .03);
      fingers.set(-.55, .85, -.19);
      back.set(.63, .3, 1);
      break;
    case "petal":
      wrist.set(.014 - shoulder, .028 + .012 * swing, .151);
      pole.set(.31, -1, .12);
      fingers.set(.42, .97, -.26);
      back.set(.47, .17, 1);
      break;
    case "pinch":
      wrist.set(.004 - shoulder, -.04 + .015 * swing, .182 + .03 * reach);
      pole.set(.3, -1, .03);
      fingers.set(-.42, 1, -.09);
      back.set(.7, .28, .97);
      break;
    case "guard":
      wrist.set(.033, -.047 + .037 * reach, .226);
      pole.set(.41, -1, .1);
      fingers.set(-.26, 1, .24);
      back.set(1, .31, .11);
      break;
    case "cheer":
      wrist.set(.245, .152 + .066 * reach, .171);
      pole.set(.88, -1, -.21);
      fingers.set(-.1, 1, .03);
      back.set(.36, 0, -1);
      break;
    case "open":
      wrist.set(.222, -.16 + .035 * reach, .3);
      pole.set(.58, -1, -.2);
      fingers.set(.38, .28, 1);
      back.set(.41, -1, .08);
      break;
    case "low":
    case "side":
      wrist.set(name === "side" ? .32 : .143, name === "side" ? -.121 + .061 * reach : -.223,
        name === "side" ? .144 : .238 + .047 * reach);
      pole.set(.42, -.77, -.63);
      fingers.set(name === "side" ? 1 : .21, -.24 + .24 * swing, .74);
      back.set(-.1, 1, .05);
      break;
    case "hem":
    case "hip":
      wrist.set(.074, (name === "hip" ? -.207 : -.319) + .023 * reach, .114);
      pole.set(.98, -.35, -.7);
      fingers.set(name === "hip" ? -.72 : -.23, -.76, .24);
      back.set(.74, .02, .92);
      break;
    default: throw new Error("Unknown VRM arm target: " + name);
  }
  frame(goal, fingers.normalize(), back);
}

// Shoulder-space rest destinations. In a paired gesture the inner hand
// stays near the coat and the outer hand travels around the cuff.
function quietTarget(d, h, s, pose=h.pose, home=false) {
  const lin = d.persona === "lin", wide = d.persona === "nuan";
  const shoulder = lin ? .127 : .082;
  const free=1-(h.clasp?.875:.805)*(h.braced||0);
  const k = home ? .5+h.lift*.44*free : h.stroke, play = h.bend*free;
  const air = .012 * (d.air?.draft || 0) * (d.air?.direction || 0);
  const depth = wide ? .216 : lin ? .201 : .19;
  pole.set(.55, -1, .15);
  back.set(.63, .08, 1);
  switch (pose) {
    case "lapel":
      // Relax the elbow against the side. The thumb catches the inner
      // edge of the cardigan, fingers lying on the outer ribbing.
      wrist.set(.052-shoulder+.009*k,-.23+.036*k,.138+.006*k);
      fingers.set(-.63,.47+.23*play,-.198);
      back.set(.42,.321,1);
      pole.set(.158,-.91,.34);
      break;
    case "lay":
    case "hollow": {
      // A low, loose clasp. Both hands move up with the same breath.
      // Offset the lower palm in depth to leave room for the fingertips.
      const lead=pose==="lay", breath=.009*Math.cos(d.elapsed*1.73);
      // Bring the lead elbow forward so the fingers can fold over
      // the lower palm without twisting the wrist past its flexion limit.
      const nested=h.clasp;
      wrist.set((lead?.047:.064)-shoulder+.005*k,
        (lead?(nested?-.149:-.157):(nested?-.224:-.216))+breath,
        (lead?(nested?.21:.211):(nested?.16:.169))+(wide?.018:0));
      fingers.set(-1,lead?-.569:(nested?.127:.267),lead?-.42:-.089);
      back.set(.27,lead?.83:-.64,.94);
      pole.set(.18,-1,nested && lead?.862:.027);
      break;
    }
    case "hookSleeve":
    case "lowerSleeve": {
      // Lin rests his forward hand over the opposite sleeve. The two
      // forearms breathe together. Only the hand on top rolls independently.
      const top=pose==="hookSleeve";
      const breath=.008*Math.sin(d.elapsed*1.37)+.012*d.life.attention;
      wrist.set((top ? .032 : -.032)-shoulder+.0035*k,
        (top ? -.178 : -.271)+breath,top ? .229 : .163);
      fingers.set(-1,top ? -.289-.09*k : .079,top ? -.698 : -.35);
      back.set(.08,top ? .365 : -.384,top ? .88 : .79);
      pole.set(top ? .42 : .33,-1,top ? .768 : .358);
      break;
    }
    case "zipHold":
      wrist.set(.069-shoulder+.026*k,-.174+.043*k,.151+.019*k);
      fingers.set(-.87,.34-.115*play,-.26);
      back.set(.57,.33,.89);
      pole.set(.242,-1,-.143);
      break;
    case "coin":
      wrist.set(.045+.011*k,-.273+.021*k,.074+.018*k);
      fingers.set(-.526,-.882,-.37);
      back.set(.94,-.32,.96);
      pole.set(.28,-.71,-.75);
      break;
    case "chord":
      wrist.set(.069-shoulder+.014*k,-.162+.021*k,.156+.005*k);
      fingers.set(-.825,.634-.091*k,-.244);
      back.set(.32,.148,1.);
      pole.set(.291,-.903,.18);
      break;
    case "swing":
      wrist.set((wide?.155:.104)+.036*k,-.339+.014*k,.09+.071*k);
      fingers.set(-.49,-.82,-.16);
      back.set(.61,.14,.954);
      pole.set(.54,-.69,-.862);
      break;
    case "seam":
    case "pledge":
      // Hold the edge of the knit with finger and thumb. Elbow is weighted
      // down, fingertips resting on the sternum rather than pointing at it.
      wrist.set(.03-shoulder, (pose==="seam" ? -.158 : -.117)+.031*k,
        (wide ? .179 : lin ? .158 : .161)+.003*k);
      fingers.set(-.73,.65+.22*play,-.1);
      back.set(.37,.11,1);
      pole.set(.43,-1,.31);
      break;
    case "cradle":
      wrist.set(-.039-shoulder,-.248-.012*k,.159+.004*k);
      fingers.set(-1,.17+.18*play,-.11);
      back.set(.09,-.54,.93);
      pole.set(.32,-1,.31);
      break;
    case "foldTop":
      wrist.set(.058-shoulder, -.183+.01*k, .228);
      fingers.set(-1,-.56,-.21);
      back.set(-.12,.61,1);
      pole.set(.35,-1,.17);
      break;
    case "ribbon":
      wrist.set(.126-shoulder, -.115+.036*k, .139);
      fingers.set(-.37,.86,-.29);
      back.set(.46,.25,1);
      pole.set(.42,-.97,.26);
      break;
    case "nest":
    case "support": {
      const top=pose==="nest";
      wrist.set((top ? .068 : .073)-shoulder,(top ? -.138 : -.203)+.019*k,depth+(top?.034:-.028));
      fingers.set(-1,top ? -.42+.17*play : .421+.22*play,top?-.149:.023);
      back.set(.13,top?.49:-.43,1);
      pole.set(.34,-1,top ? -.12:-.32);
      break;
    }
    case "hook":
      wrist.set(.039+.009*k,-.281+.022*k,.106+.005*k);
      fingers.set(-.69,-.75,-.16);
      back.set(.36,-.09,1);
      pole.set(.28,-1,-.25);
      break;
    case "cable":
      wrist.set(.056-shoulder, -.17+.032*k, .15);
      fingers.set(-.41,1,-.25);
      back.set(.53,.14,1);
      pole.set(.36,-1,.36);
      break;
    case "rail":
      wrist.set(.046-shoulder,-.218+.022*k,.181);
      fingers.set(-1,.16,-.25);
      back.set(.03,.82,1);
      pole.set(.34,-1,.22);
      break;
    case "drop":
    case "loose":
      wrist.set((wide ? .115 : .063)+.019*k,(lin ? -.472 : -.426)+.029*k,.065+.052*k);
      fingers.set(-.091,-1,.17);
      back.set(1,.04,.56);
      pole.set(.33,-.39,-1);
      break;
    case "jaw":
      // The knuckles point toward the jaw. Leave clearance for the
      // forthcoming chin dip and small local variations in head shape.
      wrist.set((lin?.087:.058)-shoulder+.008*k, .001+.012*k,lin?.139:.137);
      if(h.jawGuide)wrist.lerp(h.jawGuide,MathUtils.smoothstep(h.amount,.92,.999));
      fingers.set(-.44-.12*k,1,-.183);
      pole.set(.25,-1,.32);
      back.set(.4,.17,1);
      break;
    case "scale":
      // Two thoughts weighed in the hands. Each palm rotates with the
      // lift. The forearm lags the preceding change in the eyes.
      wrist.set((wide?.184:lin?.19:.138)-shoulder+.038*k, -.172+.096*k, depth+.046+.051*k);
      fingers.set(-.25-.16*k,.09+.327*k,1);
      back.set(.16+.28*k,-1,.02);
      pole.set(.41+.113*k,-1,-.214);
      break;
    case "gather":
      // Leave room for the pads. Lin's longer fingers need a wider base.
      wrist.set((lin?.081:wide?.067:.064)-shoulder-.011*k+(h.gatherOffset||0),
        -.114+.058*k, depth+.047);
      fingers.set(-.189+.054*k,1,.13);
      back.set(1,.11,.025);
      pole.set(.271,-1,.133);
      break;
    case "punchUp":
      wrist.set((wide?.178:lin?.171:.135)-shoulder+.034*k,
        (wide?-.091:lin?-.133:-.078)+(wide?.155:lin?.088:.112)*k,depth+.048-.042*k);
      fingers.set(-.28,1,.19-.09*k);
      back.set(.743,.16,1);
      pole.set(.55,-1,.008);
      break;
    case "beat":
      wrist.set(.172-shoulder+.011*k,-.117-.054*k,.239+.034*k);
      fingers.set(-.49,-.087-.35*k,.95);
      back.set(.14,1,.265);
      pole.set(.74,-1,-.22);
      break;
    case "demur":
      wrist.set(.165-shoulder+.053*k,-.077+.011*k,.211);
      fingers.set(-.048+.38*k,.94,.337);
      back.set(.26,.18,-1);
      pole.set(.68,-1,-.064);
      break;
    case "weigh":
      wrist.set(.112-shoulder+.041*k,-.184+.061*k, .218+.048*k);
      fingers.set(-.59-.24*k,.32+.15*k,.71);
      back.set(.84-.47*k,-.75,.34);
      pole.set(.47,-1,-.3);
      break;
    case "knuckle":
    case "fistRest": {
      const top=pose==="knuckle";
      wrist.set((top?.06:.08)-shoulder, (top?-.10:-.173)+.017*k, depth+(top?.048:-.006));
      fingers.set(-.83,top ? -.63+.14*k:.48,-.11);
      back.set(.15,top?.52:-.41,1);
      pole.set(.43,-1,-.29);
      break;
    }
    case "twirl":
      wrist.set(.176-shoulder-.023*k,.028+.037*k,.138+.025*k);
      fingers.set(-.47-.27*k,.81,-.21);
      back.set(.97-.38*k,.31,.68);
      pole.set(.57,-1,-.13);
      break;
    case "stroke":
      wrist.set(.017-shoulder-.062*k,-.145-.024*k,depth+.072);
      fingers.set(-1,-.3-.07*k,-.4);
      back.set(.04,.79,1);
      pole.set(.51,-1,-.15);
      break;
    case "placket":
      wrist.set(.039 - shoulder, (lin ? -.105 : -.153) - k * .032, (lin ? .191 : .166) + .008 * k);
      pole.set(.45,-1,.32);
      fingers.set(-.63, .86, -.19);
      break;
    case "cord":
      wrist.set(.069 - shoulder, -.095 - k * .044, .164 + .019 * k);
      pole.set(.37,-1,.36);
      fingers.set(-.51, .74, -.28);
      break;
    case "rim":
    case "jasmine":
    case "charm": {
      const lens=pose==="rim", star=pose==="charm";
      wrist.set(lens?.086:star?.128:.116,lens?.102:star?.166:.144,
        lens?.168:star?.126:.157);
      // Bring the index pad to the fixture from the outside. The other three
      // fingers curl toward the palm without crossing the eyes or the fringe.
      if(lens) {
        pole.set(.684,-1,-.575);
        fingers.set(-.535,.396,-.58);
        back.set(.995,-.57,.72);
      } else if(star) {
        pole.set(1.316,-1,.415);
        fingers.set(-1.35,.605,-.58);
        back.set(1.54,-.028,.72);
      } else {
        pole.set(.997,-1,.2);
        fingers.set(-.846,.325,-.58);
        back.set(1.526,-.339,.72);
      }
      break;
    }
    case "strand":
      wrist.set(.156 - shoulder + k * .009 - s * air, .103 - .059 * k, .126 - k * .019);
      fingers.set(-.57 + k * .14, 1, -.52);
      pole.set(.9, -1, .34);
      back.set(1, .2, .57);
      break;
    case "knit":
      // Pinch the hanging front edge near the lower buttons, visible
      // even when the bottom of the cardigan falls below the portrait.
      wrist.set(.075-shoulder-.014*k,-.184+.033*k,.157+.023*k);
      pole.set(.47,-1,.02);
      fingers.set(-.657,.59,-.21);
      back.set(.37,.18,1);
      break;
    case "edge":
      wrist.set(.073 + k * .016, -.272 - .049 * k, .132 + .031 * k);
      fingers.set(-.49, -.97, -.12);
      pole.set(.76, -.45, -.85);
      break;
    case "pocket":
      wrist.set(.092 + .02 * play, -.23, .116);
      fingers.set(-.71, -.81, -.12);
      pole.set(.94, -.37, -.63);
      break;
    case "ponder":
      wrist.set(.078 - shoulder + .014 * k, .008 + .013 * k, .158);
      fingers.set(-.72 + .11 * k, .86, -.28);
      pole.set(.38, -1, .19);
      break;
    case "over":
    case "under": {
      const top = pose === "over";
      wrist.set(-shoulder + (top ? -.022 - .021 * k : -.032),
        top ? -.116 - k * .016 : -.228, depth + (top ? .064 : -.009));
      fingers.set(-1, top ? -.52 : .18, top ? -.46 : -.19);
      pole.set(.9, -.94, .12);
      back.set(-.05, .41, 1);
      break;
    }
    case "laceTop":
    case "laceBase": {
      const top = pose === "laceTop";
      wrist.set(.084 - shoulder - (top ? .01 * k : 0), top ? -.204 : -.231,
        depth + (top ? .047 : -.007));
      fingers.set(-1, top ? -.25 + .14 * k : .15, top ? -.27 : -.08);
      back.set(.1, top ? .55 : -.29, 1);
      pole.set(.68, -.97, .09);
      break;
    }
    case "palm":
      wrist.set(.067 - shoulder - .002 * k, -.09 + k * .031, depth+.008*s);
      fingers.set(-.26, 1, .12);
      pole.set(.42, -1, .17);
      back.set(1, .2, .12);
      break;
    case "cuff":
      wrist.set(.041 - shoulder - k * .032, -.127 - .018 * k, depth + .087);
      fingers.set(-.95, -.48, -.37);
      back.set(.09, .89, 1);
      pole.set(.81, -.96, .09);
      break;
    case "sleeve":
      wrist.set(.008 - shoulder, -.221, depth + .007);
      fingers.set(-1, -.19, -.08);
      back.set(.07, 1, .12);
      pole.set(.87, -.94, .08);
      break;
    case "invite":
    case "present": {
      const open = pose === "present";
      const beat = .28 * d.mouthSmooth + k;
      wrist.set((open ? .069 : .017) + .052 * k,
        (open ? -.113 : -.18) + .047 * beat, .264 + .052 * beat);
      fingers.set(open ? -.18 : -.52, .21 + beat * .12, 1);
      back.set(open ? .25 : .81, -.92, .1);
      pole.set(.53, -1, -.18);
      break;
    }
  }
  // Maintain a small amount of give instead of locking a held IK target.
  wrist.y += .014 * play + .004 * Math.sin(d.elapsed * 2.13);
  wrist.x += .025 * h.sway*free;
  if (home) {
    // Small motion travels past the elbow after an exhale or a change in
    // balance. The upper hand follows the ribcage, the lower follows gravity.
    const time=d.elapsed*d.style.tempo;
    wrist.x += free*(.046*h.sway - s*.006*d.life.weight);
    wrist.y += .013*h.lift*free + .004*Math.cos(time*1.28+s*.37);
    wrist.z += .005*Math.sin(time*1.39-.61) + .019*h.roll*free;
    fingers.y+=.23*play;
    back.x+=.33*h.roll*free;
    pole.x+=free*(.102*h.lift-.08*s*d.life.weight);
    if(h.reflex){
      const press=h.reflex;
      wrist.y+=press*(wide?.024:lin?.011:.015);
      wrist.x+=press*(lin?-.022:wide?.023:-.009);
      wrist.z+=press*(lin?.004:wide?.021:.012);
      pole.z+=press*(wide?.14:.064);
      back.x+=press*(lin?.13:.083);
    }
  }
  if(!home && (pose==="rim" || pose==="jasmine" || pose==="charm")){
    // The solved contact slides with the head. Ease into the target from
    // outside the face and peel away before lowering the elbow.
    const k=MathUtils.smoothstep(h.amount,.917,.999);
    if(h.guide && h.guide.pose===pose)wrist.lerp(h.guide.value,k);
    wrist.z+=.014*(1.-k);
    back.y+=h.stroke*.028;
  }
  fingers.x += .17 * play;
  back.y += h.roll * .19*free;
  frame(goal, fingers.normalize(), back);
}

function boundFlexion(limit) {
  tipDirection.copy(X).applyQuaternion(handQ);
  if (X.angleTo(tipDirection) > limit) {
    limitQ.setFromUnitVectors(tipDirection,X).rotateTowards(neutralQ,limit);
    handQ.premultiply(limitQ);
  }
}

export function poseArm(d, side, rotate, pose, amount, swing, reach, talk, balance, dt, track, h) {
  const s = side === "left" ? 1 : -1;
  const links = d.arms[side];
  const a = links.upper.length, b = links.lower.length, span = a + b;
  const quiet = h?.amount > 0 && !amount && !track;
  const u = quiet ? h.amount : amount;
  const clock = d.elapsed * d.style.tempo + s;
  const lift = h ? h.lift * .7 + h.enter * (d.style.side === side ? .41 : .12) : 0;
  const outward = (d.persona === "nuan" ? .24 : .218) + .018 * Math.sin(clock) + .21 * balance + .046 * talk + (h?.sway || 0);
  const forward = .213 + .013 * Math.cos(clock) + .44 * talk + .09 * balance + .184 * lift;
  const down = Math.sqrt(Math.max(.05, (.99 - .095 * talk - .083 * Math.max(0, lift)) ** 2 - outward ** 2 - forward ** 2));
  originWrist.set(outward,-down,forward).multiplyScalar(span);
  originPole.set(.11+.238*lift,0,-1);
  const dock = h?.dock || 0;
  if(dock>0){
    quietTarget(d,h,s,h.home,true);
    dockWrist.copy(wrist);
    dockPole.copy(pole);
    dockPalm.copy(goal);
    const k=4*dock*(1-dock);
    originWrist.lerp(dockWrist,dock);
    originPole.lerp(dockPole,dock);
    originWrist.z+=.075*k;
    originWrist.x+=.025*k;
  }
  if (quiet) quietTarget(d, h, s);
  else if (track?.music) {
    // A continuous shoulder-space path drives both links. Blend palm
    // orientations on the sphere separately from the reaching wrist.
    const {a,b}=track;
    const scale=span/.46;
    wrist.set(track.x,track.y,track.z).multiplyScalar(scale);
    const raise=MathUtils.smoothstep(track.y,-.23,.165);
    pole.set(.54+.27*raise,-.55-.35*raise,-.8+.55*raise);
    frame(startPalm,fingers.fromArray(a,3).normalize(),back.fromArray(a,6));
    frame(goal,fingers.fromArray(b,3).normalize(),back.fromArray(b,6));
    goal.slerp(startPalm,1-track.mix);
  } else if (track) {
    // Blend the two authored targets in shoulder space *before* solving.
    // Lerp of solved arm rotations takes short cuts through sleeves and chins.
    target(track.from, d.style.longArms, swing, reach);
    startWrist.copy(wrist);
    startPole.copy(pole);
    startPalm.copy(goal);
    target(track.to, d.style.longArms, swing, reach);
    wrist.lerp(startWrist, 1 - track.mix);
    pole.lerp(startPole, 1 - track.mix);
    goal.slerp(startPalm, 1 - track.mix);
    wrist.z += .04 * Math.sin(track.mix * Math.PI);
  } else if (pose) target(pose, d.style.longArms, swing, reach);
  else { wrist.set(0, 0, 0); pole.set(0, 0, 0); }
  if(d.contact && ["five","hold","knock","hug"].includes(pose)) {
    // The raised palm faces the other person even if they moved to
    // one side. Keep its depth and its distance from the shoulder.
    const aim=s*d.contact.aim*(pose==="hug"?.73:.86);
    const toward=local.setFromEuler(angles.set(0,aim,0));
    wrist.applyQuaternion(toward);
    pole.applyQuaternion(toward);
    goal.premultiply(toward);
  }
  if (pose === "wave") wrist.x += Math.max(0, s * d.camYaw) * .14;

  // Bring the wrist forward around clothes on the way up and back.
  const arc = 4 * u * (1 - u);
  const travel=Math.min(1,wrist.distanceTo(originWrist)/.42);
  wrist.lerp(originWrist,1-u);
  // A hand starting near the heart needs much less clearance than one
  // coming up from the hip. The return arc follows a slightly lower path.
  const path = 1-dock*(1-travel);
  wrist.z += .112 * arc * path;
  wrist.x += .039 * arc * path;
  // Unfold outside the cuffs, then approach from opposite sides so
  // neither set of fingertips crosses the centre on the way up.
  if(quiet && h.pose==="gather")wrist.x+=.098*arc;
  // Unfold the lower hand before bringing it up past its resting partner.
  // The lateral detour peaks early so a raised index can still land exactly.
  if (quiet && (h.home==="cradle"||h.home==="lowerSleeve") && !d.life.duet) {
    wrist.x+=.098*Math.pow(arc, .71)*(1.-u);
  }
  const arcLead=quiet ? h.pursuit : 0;
  pole.lerp(originPole,1-Math.max(0,Math.min(1,u+.13*arcLead)));
  if(h && !amount) {
    wrist.x+=.013*h.anticipate+.018*arcLead*travel;
    wrist.y+=.013*arcLead*travel-.008*h.anticipate;
    wrist.z+=.014*h.anticipate;
  }
  // Interruptions can change the goal by a whole arm length in one frame.
  // Limit travel before solving, so the two links keep their measured lengths.
  if (dt > 0) {
    const travel = links.wrist.distanceTo(wrist);
    const speed = 2.05 * d.style.tempo;
    if (travel > speed * dt) wrist.lerp(links.wrist, 1 - speed * dt / travel);
    const change = links.pole.distanceTo(pole);
    if (change > 7 * dt) pole.lerp(links.pole, 1 - 7 * dt / change);
  }
  links.wrist.copy(wrist);
  links.pole.copy(pole);
  links.pose = pose === "peace" || pose === "highFive" ? "wave" : pose;
  links.amount = amount;
  const dist = Math.min(span - .001, wrist.length());
  wrist.normalize();
  const along = (a * a - b * b + dist * dist) / (2 * dist);
  pole.addScaledVector(wrist, -pole.dot(wrist)).normalize();
  upper.copy(wrist).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
  lower.copy(wrist).multiplyScalar(dist).sub(upper).normalize();
  upper.normalize();
  normal.crossVectors(lower, upper).normalize();
  frame(upperQ, upper, normal).multiply(links.upper.align);
  frame(lowerQ, lower, normal).multiply(links.lower.align);

  rest.setFromEuler(angles.set(.1 + .17 * talk + (h?.roll || 0),
    -.037 + (h?.bend || 0), .03 + .06 * balance - .128 * lift));
  handQ.copy(rest);
  if (dock>0 || u>0) {
    // Blend world-space palm orientations before making them relative to
    // the forearm. Chained actions no longer snap back to the wrist bind.
    travelPalm.copy(lowerQ).multiply(rest);
    if (dock>0) travelPalm.slerp(dockPalm,dock*dock*(3-2*dock));
    const lag=Math.max(0,Math.min(1,u-.078*arcLead));
    if (u>0) travelPalm.slerp(goal,lag*lag*(3-2*lag));
    handQ.copy(lowerQ).invert().multiply(travelPalm);
    if(track?.music) boundFlexion(.969);
    else if (quiet || (dock>0 && u<1)) {
      boundFlexion(quiet ? .708 : .736+u*.54);
    }
  }
  if (dt > 0) handQ.copy(links.palm.rotateTowards(handQ, dt * (quiet ? 6.2 : 10)));
  // Two valid poses with opposite palm rolls can have an invalid slerp
  // midpoint. Keep that midpoint on the flexion cone as well.
  if (h && !track && !amount) boundFlexion(.806);
  links.palm.copy(handQ);
  function write(name, q) {
    angles.setFromQuaternion(q);
    rotate(side + name, angles.x, s * angles.y, s * angles.z);
  }
  write("UpperArm", upperQ);
  write("LowerArm", local.copy(upperQ).invert().multiply(lowerQ));
  write("Hand", handQ);
}
