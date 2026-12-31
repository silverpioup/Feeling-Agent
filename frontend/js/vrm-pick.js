import { Vector2, Vector3, Triangle, Line3 } from "three";

// Keep the original interaction zones as motion families. A region identifies
// the contact within a family; mirrored contacts use the separate side field.
const contacts = {
  crown: { crown: "头顶", fringe: "刘海", temple: "额角" },
  hair: { sideHair: "鬓发", hairTip: "发梢" },
  eye: { brow: "眉弓", eye: "眼睛", eyeCorner: "眼角" },
  cheek: { cheek: "脸颊", cheekbone: "颧骨", lips: "嘴角", chin: "下巴" },
  nose: { bridge: "鼻梁", nose: "鼻尖" },
  shoulder: { shoulder: "肩头", upperArm: "上臂" },
  forearm: { lowerArm: "肘上", elbow: "手肘", forearm: "前臂", cuff: "袖口" },
  hand: { wrist: "手腕", palm: "手掌", thumb: "拇指", fingers: "手指", fingertips: "指尖" },
  chest: { collar: "衣领", collarbone: "锁骨", chest: "胸前", ribs: "肋侧" },
  waist: { waist: "腰间", flank: "侧腰", hem: "衣摆" },
  knee: { thigh: "大腿", knee: "膝盖", shin: "胫骨", calf: "小腿" },
  foot: { ankle: "脚踝", instep: "脚背", toe: "鞋尖", sole: "鞋底" },
};
export const REGION_NAMES = Object.freeze(Object.assign({}, ...Object.values(contacts)));
export const REGIONS = Object.freeze(Object.keys(REGION_NAMES));
export const REGION_GROUPS = Object.freeze(Object.fromEntries(
  Object.entries(contacts).map(([zone, names]) => [zone, Object.freeze(Object.keys(names))])
));
const zones = Object.fromEntries(Object.entries(REGION_GROUPS).flatMap(
  ([zone, regions]) => regions.map(region => [region, zone])
));
const hit = (part, side, region) => ({ part, side, zone: zones[region], region });

// VRoid hair cards can span an entire eye even where the strands are cut
// away. Read only the touched texel, and only on an intersected triangle.
let pixel;
function visibleAt(material, uv, indices, bary) {
  const map = material.map;
  if (!uv || !map?.image || !(material.alphaTest || material.transparent)) return true;
  if (!pixel) {
    const sampler = document.createElement("canvas");
    sampler.width = sampler.height = 1;
    pixel = sampler.getContext("2d", { willReadFrequently: true });
  }
  if (!pixel) return true;
  const coord = new Vector2();
  for (const [i, index] of indices.entries()) {
    coord.x += uv.getX(index) * bary.getComponent(i);
    coord.y += uv.getY(index) * bary.getComponent(i);
  }
  map.transformUv(coord);
  const { width, height } = map.image;
  const x = Math.min(width - 1, Math.floor(coord.x * width));
  const y = Math.min(height - 1, Math.floor(coord.y * height));
  pixel.globalCompositeOperation = "copy";
  pixel.drawImage(map.image, x, y, 1, 1, 0, 0, 1, 1);
  return pixel.getImageData(0, 0, 1, 1).data[3] / 255 >= (material.alphaTest || .15);
}

// VRoid's indexed meshes render the same triangles again for outlines. Reuse
// deformed vertices within each primitive, never across picks or poses.
const vertices = [];
const stamps = [];
let stamp = 0;

function surfaces(scene, ray) {
  const result = {};
  const point = new Vector3();
  scene.traverseVisible(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!material.visible || material.opacity === 0) return;
    const kind = /hair/i.test(mesh.name) ? "hair" : /face/i.test(mesh.name) ? "face" : "body";
    const { index, attributes } = mesh.geometry;
    const ids = mesh.geometry.userData.touchIndex || index?.array;
    const count = ids ? ids.length : attributes.position.count;
    const vertex = i => {
      if (stamps[i] !== stamp) {
        const v = vertices[i] ??= new Vector3();
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
        stamps[i] = stamp;
      }
      return vertices[i];
    };
    stamp++;
    for (let i = 0; i < count; i += 3) {
      const ia = ids ? ids[i] : i;
      const ib = ids ? ids[i + 1] : i + 1;
      const ic = ids ? ids[i + 2] : i + 2;
      const a = vertex(ia), b = vertex(ib), c = vertex(ic);
      if (!ray.intersectTriangle(a, b, c, false, point)) continue;
      const distance = point.distanceTo(ray.origin);
      if (result[kind]?.distance <= distance) continue;
      const indices = [ia, ib, ic];
      const bary = Triangle.getBarycoord(point, a, b, c, new Vector3());
      if (!visibleAt(material, attributes.uv, indices, bary)) continue;
      result[kind] = { mesh, distance, point: point.clone(), indices, bary };
    }
  });
  return result;
}

// Sum skin influences at the actual contact point. This separates overlapping
// sleeves and fingers from the chest, including crossed-arm gestures.
function limbs({ mesh, indices, bary }, rig) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const weights = {
    leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0,
    thumb: 0, digits: 0, tips: 0, hand: 0, upperArm: 0,
  };
  for (const [i, index] of indices.entries()) {
    for (let j = 0; j < 4; j++) {
      const weight = skinWeight.getComponent(index, j) * bary.getComponent(i);
      if (!weight) continue;
      let bone = mesh.skeleton.bones[skinIndex.getComponent(index, j)];
      // Secondary cloth bones inherit their closest humanoid joint.
      while (bone && !rig.has(bone)) bone = bone.parent;
      const joint = rig.get(bone);
      if (!joint || !/^(left|right)/.test(joint)) continue;
      const side = joint.startsWith("left") ? "left" : "right";
      if (/Leg|Foot|Toes/.test(joint)) weights[side + "Leg"] += weight;
      else if (!joint.endsWith("Eye")) {
        weights[side + "Arm"] += weight;
        if (/Shoulder|UpperArm/.test(joint)) weights.upperArm += weight;
        else if (joint.endsWith("Hand")) weights.hand += weight;
        else if (joint.includes("Thumb")) weights.thumb += weight;
        else if (/Index|Middle|Ring|Little/.test(joint)) {
          weights.digits += weight;
          if (joint.endsWith("Distal")) weights.tips += weight;
        }
      }
    }
  }
  return weights;
}

export function pickAvatar(d) {
  if (!d.vrm) return null;
  d.ray.setFromCamera(d.pointerNdc, d.camera);
  const { face, hair, body } = surfaces(d.vrm.scene, d.ray.ray);
  if (!face && !hair && !body) return null;
  const node = name => d.bones.get(name).node;
  const pos = name => node(name).getWorldPosition(new Vector3());
  const localSide = (name, point) =>
    node(name).worldToLocal(point.clone()).x * d.facing >= 0 ? "left" : "right";

  if (!body || body.distance > Math.min(face?.distance ?? Infinity, hair?.distance ?? Infinity)) {
    // Small face decals and fine bangs overlap. Measure from the eye line in
    // the posed head frame, so tilt and camera orbit cannot swap sides.
    const skin = face && (!hair || face.distance < hair.distance + .005);
    const point = skin ? face.point : hair.point;
    const side = localSide("head", point);
    const eye = node("head").worldToLocal(pos("leftEye"));
    const p = node("head").worldToLocal(point.clone());
    const y = p.y - eye.y, x = Math.abs(p.x);
    // A breeze can open a gap over the ear. Keep the side lock target
    // continuous across that gap instead of mapping the ear to the cheek.
    const atEar = x > .078 && y > -.042 && y < .024;
    if (!skin || atEar || y > .038) {
      if (y > .06) return hit("head", side, "crown");
      if (y > .007) return hit("head", side, x > .062 ? "temple" : "fringe");
      // Lin's side locks end at the ears, Nuan's extend to the waist.
      const end = d.persona === "lin" ? -.03 : d.persona === "nuan" ? -.39 : -.06;
      // A ray can travel through a gap between two locks and hit the
      // back of the bob. Resolve the visible tip at temple depth. Otherwise
      // a low camera makes the same point switch to the upper side lock.
      let strandY=y;
      if(!skin && p.z*d.facing < .045 && y>-.14 && x<.133) {
        const origin=node("head").worldToLocal(d.ray.ray.origin.clone());
        const t=(.073*d.facing-p.z)/(origin.z-p.z);
        if(t>0 && t<1)strandY+=(origin.y-p.y)*t;
      }
      return hit("head", side, strandY < end ? "hairTip" : "sideHair");
    }
    const eyeHit = [face.mesh.material].flat().some(m => /eye/i.test(m.name))
      || (x > .013 && x < .073 && y > -.019 && y < .024);
    if (eyeHit) return hit("face", side, y > .006 ? "brow" : x > .045 ? "eyeCorner" : "eye");
    if (x < .013 && y > -.048) return hit("face", side, y > -.024 ? "bridge" : "nose");
    if (y < -.074) return hit("face", side, "chin");
    if (x < .025 && y < -.048) return hit("face", side, "lips");
    return hit("face", side, y > -.037 ? "cheekbone" : "cheek");
  }

  const rig = new Map();
  for (const name of d.bones.keys()) rig.set(d.vrm.humanoid.getRawBoneNode(name), name);
  const w = limbs(body, rig);
  const point = body.point;
  const along = (start, end) => new Line3(pos(start), pos(end)).closestPointToPointParameter(point, false);
  if (Math.max(w.leftArm, w.rightArm) > .37) {
    const side = w.leftArm > w.rightArm ? "left" : "right";
    const wrist = along(side + "LowerArm", side + "Hand");
    const upper = along(side + "UpperArm", side + "LowerArm");
    const arm = region => hit("arm", side, region);
    // Skinning follows curled fingers and the back of a waving hand, where
    // projecting the forearm axis alone would put the palm inside the sleeve.
    // The fleshy pad of the palm can be rigged mostly to the thumb. Start
    // the thumb at its first knuckle, even when seen edge-on or folded.
    if (w.thumb > .62 && along(side + "ThumbProximal", side + "ThumbDistal") > 0) return arm("thumb");
    if (w.tips > .28) return arm("fingertips");
    if (w.digits > .34) return arm("fingers");
    // A jacket yoke may have more weight on the chest than on the arm.
    // Compare the arm's own contributions to keep its shoulder out of the
    // elbow region as the bent forearm turns back towards the shoulder.
    if (w.upperArm > .5 * (w.leftArm + w.rightArm)) {
      if (upper < .22) return arm("shoulder");
      if (upper < .48) return arm("upperArm");
      return arm(upper < .82 ? "lowerArm" : "elbow");
    }
    if (w.hand + w.digits + w.thumb > .52 || wrist > 1) return arm("palm");
    if (wrist > .8) return arm("wrist");
    if (wrist > .56) return arm("cuff");
    return arm(wrist > .18 ? "forearm" : "elbow");
  }
  // Jacket yokes are mostly weighted to the chest, even over the shoulder.
  // Use the outer collarbone as the boundary for this narrow transition.
  const nearSide = localSide("upperChest", point);
  const shoulder = pos(nearSide + "UpperArm");
  if (w[nearSide + "Arm"] > .04 && point.distanceTo(shoulder) < .118) {
    const chest = node("upperChest");
    if (Math.abs(chest.worldToLocal(point.clone()).x) > .87 * Math.abs(chest.worldToLocal(shoulder).x)) {
      return hit("arm", nearSide, "shoulder");
    }
  }
  if (w.leftLeg + w.rightLeg > .5 || node("hips").worldToLocal(point.clone()).y < -.05) {
    const side = Math.abs(w.leftLeg - w.rightLeg) > .1
      ? (w.leftLeg > w.rightLeg ? "left" : "right") : localSide("hips", point);
    const ankle = along(side + "LowerLeg", side + "Foot");
    const leg = region => hit("leg", side, region);
    if (ankle <= .81) {
      if (along(side + "UpperLeg", side + "LowerLeg") < .8) return leg("thigh");
      if (ankle < .17) return leg("knee");
      return leg(ankle < .47 ? "shin" : "calf");
    }
    // Work in the posed shoe, scaled by the rig's ankle-to-toe dimensions.
    const foot = node(side + "Foot");
    const p = foot.worldToLocal(point.clone());
    const toe = foot.worldToLocal(pos(side + "Toes"));
    // From above the front wall of the shoe masks the underside. Include
    // the rim below the toe joint, and start the toe box just behind it.
    if (p.y < 1.05 * toe.y) return leg("sole");
    if (p.z / toe.z > .86) return leg("toe");
    return leg(p.y > .12 * toe.y ? "ankle" : "instep");
  }
  const height = along("spine", "upperChest");
  if (height > .25) {
    const top = along("upperChest", "neck");
    if (top > .57) return hit("torso", nearSide, "collar");
    if (top > .05) return hit("torso", nearSide, "collarbone");
    return hit("torso", nearSide, height > .65 ? "chest" : "ribs");
  }
  const hips = node("hips").worldToLocal(point.clone());
  const waist = hips.y < .033 ? "hem" : Math.abs(hips.x) > .062 ? "flank" : "waist";
  return hit("torso", localSide("hips", point), waist);
}
