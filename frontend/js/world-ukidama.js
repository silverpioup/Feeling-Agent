import * as T from "three";
import { keepsakes } from "./world-keepsakes.js";

// A hand-blown net float, now tied at the path to the beach. The visible
// sky and the reflection in the glass sample the same clouds and sun.
export function netFloat(scene,hook,uniforms,atmosphere,grade) {
  const pivot=new T.Group(), globe=new T.Group();
  globe.name="SeaFloat";
  globe.position.y=-.126;
  pivot.position.copy(hook);
  pivot.add(globe);
  scene.add(pivot);
  const ray=new T.Raycaster();
  const vary="varying vec3 glassPoint, norm, twine;";
  const vertex=vary+`
    varying vec3 world;
    void main(){
      glassPoint=position;
      #ifdef USE_COLOR
        twine=color.rgb;
      #else
        twine=vec3(1.);
      #endif
      norm=mat3(modelMatrix)*normal;
      vec4 p=modelMatrix*vec4(position,1.);
      world=p.xyz;
      gl_Position=projectionMatrix*viewMatrix*p;
    }
  `;
  const ready=keepsakes("sunset-float",({Hemp,Ukidama})=>{
    Hemp.material.dispose();
    Ukidama.material.dispose();
    Hemp.receiveShadow=Ukidama.receiveShadow=false;
    Hemp.material=new T.ShaderMaterial({
      uniforms, vertexColors:true, vertexShader:vertex,fragmentShader:vary+`
        uniform sampler2D field;
        void main(){
          vec3 N=normalize(norm),p=glassPoint;
          float dust=texture2D(field,1.14*p.xy+.76*p.zy).r;
          float comb=sin(dot(p,vec3(503.,1183.,679.))+dust*2.6);
          float warm=pow(max(0.,dot(N,vec3(.21,.41,-.871))),.64);
          vec3 col=twine*(vec3(.151,.149,.23)*(.73+.29*N.y)
                   +vec3(.78,.488,.276)*warm+vec3(.062,.149,.172)*max(.0,dot(-N,p)*9.));
          col*=.81+.084*comb+.403*dust;
          ${grade}
        }`
    });
    Ukidama.material=new T.ShaderMaterial({
      uniforms, vertexShader:vertex,fragmentShader:atmosphere+vary+`
        vec3 meeting(vec3 d) {
          vec3 skyLight=radiance(normalize(vec3(d.x,abs(d.y)*.659,d.z)),.22);
          vec2 cut=d.xz/(.054+abs(d.y));
          float lace=texture2D(field,cut*.014+seaAir.w*.002).r;
          vec3 ground=mix(vec3(.021,.026,.067),vec3(.11,.14,.19),lace)
                     +vec3(.039,.093,.124)*lace;
          vec3 water=mix(ground,skyLight*vec3(.281,.368,.426),.373+.22*lace);
          return mix(water,skyLight,smoothstep(-.049,.031,d.y-.035*lace));
        }
        void main(){
          vec3 v=normalize(cameraPosition-world);
          vec3 n=normalize(norm);
          vec3 p=glassPoint/.091;
          float swirl=texture2D(field,.027*p.xy+.019*p.yz).g;
          vec3 lap=sin(17.9*p+1.41*p.zxy+swirl*.7);
          n=normalize(n+lap*.014+.004*cos(92.*p.yxz));
          float nv=clamp(dot(n,v),.0,1.);
          float fresnel=.102+.898*pow(1.-nv,3.12);
          vec3 r=reflect(-v,n);
          vec3 inside=refract(-v,n,.674);
          vec3 farWall=normalize(inside*1.76+n);
          vec3 viewThru=refract(inside,-farWall,1.483);
          if(length(viewThru)<.01)viewThru=inside;
          vec3 lake=meeting(normalize(mix(viewThru,-v,.33)));
          vec3 reflected=meeting(r);
          vec3 jade=pow(vec3(.051,.422,.457),vec3(1.22/(nv+.42)));
          vec3 pool=lake*jade*vec3(.74,.67,.76)+vec3(.005,.055,.073)*(.46+swirl*.6);
          float az=atan(p.x,p.z)*1.27324;
          float el=asin(clamp(p.y,-1.,1.))*1.15385;
          float rope=min(abs(fract(az+el)-.5),abs(fract(az-el)-.5));
          float caustic=pow(max(.0,dot(farWall,normalize(lightDir-vec3(.12,.32,0.)))),11.);
          pool+=vec3(.035,.136,.11)*caustic*nv;
          pool*=.43+.57*smoothstep(-.37,.43,-p.y+swirl*.249);
          pool*=.71+.29*smoothstep(.0,.22,rope);
          vec3 col=mix(pool,reflected,fresnel);
          col+=vec3(1.,.69,.36)*(.88*pow(max(.0,dot(r,lightDir)),53.)+
                                   4.6*pow(max(.0,dot(r,lightDir)),531.));
          // The dark strip of land separates the reflection of the
          // golden sky from the cooler wash below it. The glint of
          // the early evening sun slides around the thick rear wall.
          float lobe=dot(normalize(vec3(.39,.71,.61)),r);
          float ray=max(.0,dot(normalize(vec3(.43,.53,.729)),reflect(-v,farWall)));
          col+=vec3(.316,.113,.055)*smoothstep(.01,.19,r.y)*(1.-smoothstep(.19,.68,r.y));
          col+=vec3(1.52,1.33,.95)*pow(max(.0,lobe),292.);
          col+=vec3(.21,.512,.372)*pow(ray,58.);
          col*=.87+.13*swirl;
          ${grade}
        }
      `
    });
    globe.add(Hemp,Ukidama);
  });
  let hit=-13, left=1;
  return {
    ready,position:q=>globe.getWorldPosition(q),
    locate(camera,ndc,t,tap){
      ray.setFromCamera(ndc,camera);
      const intercept=ray.intersectObject(globe,true)[0];
      if(!intercept)return;
      if(tap){
        hit=t;
        left=intercept.point.x>hook.x?-1:1;
      }
      return {key:"float",label:"碰一碰玻璃浮球"};
    },
    update(t,air){
      const a=Math.max(0,t-hit);
      const turn=Math.exp(-1.12*a)*Math.sin(a*8.47)*left;
      const drift=.092*air.wind*Math.sin(3.31*t)+.071*air.gust*Math.sin(4.4*t);
      pivot.rotation.z=drift+.247*turn+.066*air.direction*air.gust;
      pivot.rotation.x=-.06+.084*Math.sin(2.36*t)*air.wind-.116*turn;
      globe.rotation.y=.129*Math.sin(1.77*t)+.469*Math.sin(5.9*a)*Math.exp(-.918*a);
    }
  };
}

