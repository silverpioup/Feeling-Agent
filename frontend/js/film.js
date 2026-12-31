import * as T from "three";

// The scene and VRM write to one linear colour/depth buffer. Gather scattered
// light at three radii before printing the frame through a single lens.
const vertexShader = `
varying vec2 st;
void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const reduce = `
varying vec2 st;
uniform vec2 stride;
uniform sampler2D image;
uniform bool threshold;
vec3 sampleLight(vec2 offset) {
  vec3 c = max(vec3(0.),texture2D(image, st+stride*offset).rgb);
  if(!threshold) return c;
  float v = max(c.r,max(c.g,c.b));
  return c * smoothstep(.38,1.9,v) / (1.+.065*v);
}
void main(){
  vec3 c = vec3(0.);
  for(int j=-1;j<=1;++j) for(int i=-1;i<=1;++i) {
    vec2 s = vec2(float(i),float(j));
    c += sampleLight(s) * (2.-abs(s.x))*(2.-abs(s.y));
  }
  gl_FragColor=vec4(c*.0625,1.);
}`;

export class Diffusion {
  constructor(type, frame) {
    this.targets = [4,12,36].map(factor=>{
      const rt=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false});
      return {rt,factor};
    });
    this.params = {image:{value:null},stride:{value:new T.Vector2()},threshold:{value:true}};
    this.quad = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      vertexShader, fragmentShader:reduce, uniforms:this.params, depthWrite:false,depthTest:false,
    }));
    this.quad.frustumCulled=false;
    this.targets.forEach(({rt},i)=>{frame["glow"+i]={value:rt.texture};});
  }
  draw(renderer, screen, source) {
    let from=source;
    for(const {rt,factor} of this.targets) {
      rt.setSize(Math.max(2,Math.round(source.width/factor)), Math.max(2,Math.round(source.height/factor)));
      this.params.image.value=from.texture;
      this.params.stride.value.set(.41/rt.width,.41/rt.height);
      this.params.threshold.value=from===source;
      renderer.setRenderTarget(rt);
      renderer.render(this.quad,screen);
      from=rt;
    }
  }
  dispose(){
    for(const {rt} of this.targets) rt.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

export const lens = `
uniform sampler2D glow0,glow1,glow2;
uniform vec3 shadowTint, balance;
uniform float haze;
uniform mat4 clipToWorld;

float luma(vec3 v) { return dot(v,vec3(.2126,.7152,.0722)); }
float noise(vec2 p) { return fract(52.982*fract(dot(p,vec2(.06711056,.00583715)))); }

// Opposing depth differences cancel on flat walls and sloped floors.
// Exclude discontinuities outside a small neighbourhood in metres.
float contact(float z) {
  if(z>7.) return 1.;
  float sum = 0.;
  float seed = .32;
  vec2 d = vec2(cos(seed),sin(seed));
  for(int i=0;i<6;i++){
    float k = .003 + .0038*float(i*i);
    vec2 off = d * pixel / pixel.y * (k/z);
    vec2 dz = z - vec2(distanceAt(st+off),distanceAt(st-off));
    vec2 horizon = dz / sqrt(dz*dz + k*k*.41);
    horizon *= 1.-smoothstep(.047,.19,abs(dz));
    sum += clamp(horizon.x+horizon.y-.16,0.,1.);
    d = mat2(.36236,.93204,-.93204,.36236)*d;
  }
  return 1. - sum * .057;
}
// A browser compositor can take just one bilinear texture fetch for a
// screen pixel covering up to 7 x 7 samples. Integrate the portrait over
// that footprint in linear light to retain thin hair, lashes and stitching.
// The native UHD print uses its own jittered resolve instead.
vec3 desktopPixel(vec3 base){
  vec2 dx=pixel*min(8.,printScale);
  if(printScale<4.18){
    vec2 v=vec2(.278,.168)*dx, w=vec2(-.168,.278)*dx;
    vec3 sides=textureLod(radiance,st+v,0.).rgb+textureLod(radiance,st-v,0.).rgb+
               textureLod(radiance,st+w,0.).rgb+textureLod(radiance,st-w,0.).rgb;
    return mix(base,sides*.25,smoothstep(1.11,3.52,printScale)*.85+.075);
  }
  vec3 average=vec3(0.);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 pos=vec2(float(i),float(j));
    vec2 offset=mat2(.314,.084,-.084,.314)*pos;
    average+=textureLod(radiance,st+offset*dx,0.).rgb*(1.-.14*dot(pos,pos));
  }
  return average/7.32;
}
// Subpixel edge resolve on the in-focus plane. Work in linear light.
vec3 resolveEdge(vec3 base){
  vec3 left=textureLod(radiance,st-vec2(pixel.x,0.),0.).rgb;
  vec3 right=textureLod(radiance,st+vec2(pixel.x,0.),0.).rgb;
  vec3 up=textureLod(radiance,st+vec2(0.,pixel.y),0.).rgb;
  vec3 down=textureLod(radiance,st-vec2(0.,pixel.y),0.).rgb;
  vec2 g=vec2(luma(right-left),luma(up-down));
  float edge=length(g);
  if(edge < max(.017,.12*luma(base))) return base;
  vec2 tangent=vec2(-g.y,g.x)/edge*pixel;
  vec3 q=(textureLod(radiance,st+.71*tangent,0.).rgb + textureLod(radiance,st-.71*tangent,0.).rgb)*.5;
  return mix(base, q, .64);
}
vec3 expose(vec3 c) {
  vec3 a = texture2D(glow0,st).rgb;
  vec3 b = texture2D(glow1,st).rgb;
  vec3 broad = texture2D(glow2,st).rgb;
  c += haze*(.029*a + .053*b + .086*broad*vec3(1.09,1.,.96));
  float l = max(0.,luma(c));
  c *= mix(shadowTint,balance,smoothstep(.015,.39,l));
  c = mix(c,vec3(l),.055+.16*smoothstep(1.35,5.,l));
  float radius=dot(st-.5,st-.5);
  return max(vec3(0.),c*(1.-.38*radius));
}
`;
