import { Vector3, MathUtils } from "three";

const {clamp,lerp,smootherstep}=MathUtils;
const scratch=new Vector3(),aim=new Vector3();

// Only an explicit invitation to show a place can move the camera. Ordinary
// pointing, conversation and spontaneous glances never start a camera move.
export function present(d) {
  const line=d.namedFocus,e=d.environment,c=e.active;
  if(!line?.tour || e.reduced || d.quietCompany || d.contact || d.framing==="full" ||
     c?.place!==line.place || e.previous || d.camera.aspect<.42)return;
  const target=new Vector3();
  if(!c.controller.subject?.(line.name,target,e.visualTime,e.air))return;
  // Do not chase a passing ship that may be gone by the time the words play.
  if(["boat","train","launch"].includes(line.name))return;
  // Commit to one side of the porch post for the entire look. A moving
  // fish must not make the lens jump to the other side of the post.
  let outside=false;
  if(line.name==="carp") {
    c.controller.subject("carp",scratch,e.visualTime+3.16);
    outside=scratch.x/Math.abs(scratch.z)<-.339;
  }
  d.presentation={line,controller:c.controller,start:d.elapsed,target,outside,
    side:target.x<0?-1:1,weight:0};
}

export function releaseView(d) {
  const p=d.presentation;
  if(p && p.end===undefined){
    p.end=d.elapsed;
    p.out=p.weight;
    if(p.line===d.namedFocus)d.namedFocus=null;
  }
}

export function compose(d,dt,yaw,axial,lift) {
  const p=d.presentation,e=d.environment;
  if(!p)return;
  const {line,controller,target,start}=p;
  const actor=d.camera;
  if(e.active?.controller!==controller || e.reduced) {
    e.viewFocus=null;
    d.presentation=null;
    return;
  }
  if(d.touch || d.contact || d.listening || d.thinking || d.receipt || d.breathSync ||
      d.namedFocus!==line || line.place!==d.atmosphere)releaseView(d);
  const age=d.elapsed-start;
  p.weight=p.end===undefined
    ? smootherstep(age,.31,1.959)*(1-smootherstep(age,4.67,6.59))
    : p.out*(1-smootherstep(d.elapsed-p.end,0,.62));
  if(age>=6.59 || (p.end!==undefined&&p.weight<=.00001)){
    e.viewFocus=null;
    d.presentation=null;
    return;
  }
  const w=p.weight;
  if(!w)return;
  if(controller.subject(line.name,scratch,e.visualTime,e.air))
    target.lerp(scratch,1-Math.exp(-dt*4.1));

  // In camera space the projected separation is
  // r sin(theta + yaw) / (axial + r cos(theta + yaw)). Invert it to
  // frame both the subject and the companion, even on a narrow display.
  const tangent=Math.tan(actor.fov*Math.PI/360);
  const span=tangent*actor.aspect;
  // Low objects do not need a low camera. Use a modest downward tilt
  // from closer to eye level, with extra height to see over the lake rail.
  const carp=line.name==="carp",tower=line.name==="tower";
  const reach=clamp(Math.hypot(target.x,target.z),.25,90);
  const end=clamp(.767+.411/actor.aspect,1.045,1.49)+(d.persona==="nuan"?.045:0);
  const offset=clamp((target.y-d.eyeHeight)/reach,-.55,.33);
  const y=lerp(d.camLookY,d.eyeHeight+(tower?.061:carp?-.012:-.048+.119*offset),w);
  const radius=lerp(axial,end,w);
  const a=p.side*Math.atan(clamp(1.17*span,.237,.499));
  const viewAngle=Math.asin(clamp(end*Math.sin(a)/reach,-.71,.71))+a-Math.atan2(target.x,-target.z);
  // The gap between the rain window rail and ivy is seen near the centre.
  let stop=tower?.008:clamp(viewAngle,-.321,.321);
  if(carp){
    const z=Math.cos(stop)*end;
    const portion=clamp((z+1.47)/(z-target.z),.01,.72);
    // Project the sightline through the cross-section of the veranda.
    // Allow for the post, its vine, and the width of the fish.
    const gate=p.outside?-1.031:-.512;
    const x=(gate-portion*target.x)/(1.-portion);
    const turn=Math.asin(clamp(x/end,-.428,.428));
    stop=p.outside?Math.min(stop,turn):Math.max(stop,turn);
  }
  const orbit=lerp(yaw,stop,w);
  const elevation=lerp(lift,carp?.518:tower?-.108:.082,w);
  actor.position.set(radius*Math.sin(orbit),y+.05+elevation,radius*Math.cos(orbit));
  actor.lookAt(0,y,0);
  actor.updateMatrixWorld();
  scratch.copy(target).project(actor);
  const lowRight=line.name==="radio" || line.name==="cat";
  const h=lowRight?clamp(.445*scratch.x,-.511,.511):clamp(.351*scratch.x,-.417,.417);
  const v=clamp(.17*scratch.y,lowRight?-.085:-.027,.126);
  aim.set(w*h*span,w*v*tangent,-1).applyQuaternion(actor.quaternion).add(actor.position);
  actor.lookAt(aim);
  actor.updateMatrixWorld();
  const range=-scratch.copy(target).applyMatrix4(actor.matrixWorldInverse).z;
  e.viewFocus=p;
  p.distance=range;
}

