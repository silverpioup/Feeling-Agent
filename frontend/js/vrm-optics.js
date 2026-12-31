import * as T from "three";

// In head-local millimetres. Fit the two actual rim curves. A fan of
// triangles to a single apex makes a lens behave like a cut gemstone.
export function lensSurface(side, upper, lower) {
  const corners = controls => new T.CatmullRomCurve3(controls.map(p=>new T.Vector3(...p)));
  const brow = corners(upper), cheek = corners(lower);
  const ring = [...brow.getPoints(48).slice(0,-1), ...cheek.getPoints(48).slice(0,-1)];
  const vert = [], st = [], edge = [], tris = [];
  // An aspheric crown lets the reflected window slide in a continuous
  // arc across both halves of the glass when the wearer tilts his head.
  const depth = (x,y) => 125.2 - .00352*x*x - .00276*(y+1)**2 - .102*y;
  const cx = side*40, cy = -4.4;
  function push(x,y,z,r) {
    vert.push(x,y,z);
    st.push((x-cx)/33,(y-cy)/21);
    edge.push(r);
  }
  push(cx,cy,depth(cx,cy)+1.2,0);
  const n = ring.length, rings=15;
  for (let j=1;j<=rings;j++) {
    const r=j/rings;
    for (let i=0;i<n;i++) {
      const p=ring[i];
      const x = cx+(p.x-cx)*r, y = cy+(p.y-cy)*r;
      const z = depth(x,y) + 1.2*(1-r*r) + r**4*(p.z-.29-depth(p.x,p.y));
      push(x,y,z,r);
      const a=1+(j-1)*n+i, b=1+(j-1)*n+(i+1)%n;
      if (j===1) tris.push(0,a,b);
      else tris.push(a-n,a,b, a-n,b,b-n);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vert,3));
  g.setAttribute("uv", new T.Float32BufferAttribute(st,2));
  g.setAttribute("radius", new T.Float32BufferAttribute(edge,1));
  g.setIndex(tris);
  g.computeVertexNormals();
  return g;
}

// A faint cool anti-reflective coating. Luminous edges follow the actual
// curved perimeter. Reflections are limited inside the field of the pupils.
export function coatedGlass(light) {
  return new T.ShaderMaterial({
    uniforms:{light}, side:T.DoubleSide, depthWrite:false, transparent:true, forceSinglePass:true,
    vertexShader:`
      attribute float radius;
      varying vec3 localNormal, viewPoint;
      varying vec2 lens;
      varying float r;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        viewPoint=p.xyz;
        localNormal=normalMatrix*normal;
        lens=uv;
        r=radius;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 localNormal,viewPoint;
      varying vec2 lens;
      varying float r;
      uniform vec3 light;
      float stripe(float d,float width) {
        float aa=max(.0004,fwidth(d));
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      void main() {
        vec3 N=normalize(localNormal), I=normalize(viewPoint);
        vec3 ray=reflect(I,N);
        float fresnel=pow(1.-abs(dot(I,N)),3.);
        float high=smoothstep(-.42,.98,lens.y);
        float corner=smoothstep(.31,.93,r);
        float edge=stripe(r-.966,.013);
        // Two narrow muntins and the diffused light at the head of the window.
        float x=ray.x-.58*ray.y;
        float frame=.67*stripe(x+.413,.026)+stripe(x+.352,.008);
        frame+=.61*stripe(x-.354,.038)+.86*stripe(x-.429,.008);
        float pane=smoothstep(.063,.38,ray.y+.11*ray.x);
        float arc=stripe(ray.y+.075*ray.x-.187,.008);
        float coating=(.264*frame+.076*pane+.118*arc)*(.361+.64*high)*(.489+.681*corner);
        float alpha=.019+.029*high+.039*corner+.087*fresnel+coating+.129*edge;
        vec3 sky=mix(vec3(.348,.617,.918),light,.243);
        vec3 reflection=mix(sky*.57,vec3(.934,1.03,1.12),smoothstep(.019,.083,coating));
        reflection+=edge*(light*.82+vec3(.19,.24,.31));
        gl_FragColor=vec4(reflection,clamp(alpha,0.,.398));
      }`
  });
}

