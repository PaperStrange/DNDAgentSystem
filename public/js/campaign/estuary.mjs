// Twilight sky and moving river share a sun direction and cloud field. The
// surface is a full plane below the modeled bank, visible only through water
// cells and outside the crossing. No image or tracked camera background.
const noise = `
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float field(vec2 p) {
  vec2 cells = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(cells),hash(cells+vec2(1.,0.)),f.x),
             mix(hash(cells+vec2(0.,1.)),hash(cells+vec2(1.)),f.x),f.y);
}
const vec3 sun = vec3(.493, .119, -.862);
`;

const sky = `
varying vec3 world;
uniform float clock;
${noise}
void main() {
  vec3 d = normalize(world - cameraPosition);
  float elevation = max(0.,d.y);
  float dst = length(d - sun);
  vec3 west = mix(vec3(.43,.21,.36),vec3(1.,.48,.24),exp(-dst*3.));
  vec3 c = mix(west,vec3(.098,.088,.235),smoothstep(.025,.43,elevation));
  c = mix(c,vec3(.013,.02,.091),smoothstep(.34,.8,elevation));
  vec2 p = d.xz * 2.4 / (.16 + elevation) + vec2(clock*.005,0.);
  float clouds = field(p) + .55*field(p*2.38) + .24*field(p*5.46);
  c = mix(c,mix(vec3(.126,.109,.241),vec3(1.,.321,.146),exp(-dst*4.5)*.91),
     smoothstep(.89,1.055,clouds) * .81);
  c += vec3(.92,.26,.095)*smoothstep(.91,.99,clouds)*(1.-smoothstep(.98,1.05,clouds))*exp(-dst*4.8);
  c += exp(-dst*12.)*vec3(1.74,.406,.12);
  c += (1.-smoothstep(.033,.036,dst))*vec3(4.,2.48,1.165);
  vec2 star = d.xz / (.01+elevation) * 80.;
  c += vec3(.65,.78,1.) * smoothstep(.19,.5,elevation) * step(.991,hash(floor(star))) *
     (1.-smoothstep(.025,.16,distance(fract(star),vec2(.5))));
  gl_FragColor = vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const water = `
varying vec3 world;
uniform float clock;
uniform vec3 landing;
uniform vec3 lantern;
${noise}
float lightTrail(vec3 lamp, float wave) {
  vec2 view = normalize(cameraPosition.xz - lamp.xz);
  vec2 v = world.xz - lamp.xz;
  float along = dot(v,view), across = dot(v,vec2(view.y,-view.x));
  return exp(-abs(across + wave*.45)*4.15 - abs(along)*.57)*smoothstep(-.17,.2,along)*lamp.y;
}
void main() {
  vec2 p = world.xz;
  vec3 eye = normalize(cameraPosition-world);
  float t = clock * .29;
  vec2 ripples = vec2(p.x+sin(p.y*4.+t*2.)*.06, p.y*7.6 - t);
  float lines = field(ripples*2.4) * .7 + field(ripples*4.1+vec2(0.,t*2.))*.3;
  float w = field(vec2(p.x*3.+t,p.y*10.6-t))-.48;
  float glint = smoothstep(.61,.82,lines);
  float depth = .5 * field(p*.62+vec2(0.,t*.24)) + .5*lines;
  vec3 c = mix(vec3(.008,.038,.094),vec3(.046,.218,.238),depth);
  c += vec3(.012,.039,.076) * glint;
  vec3 reflected = reflect(-eye,normalize(vec3(.21*w,1.,.27*(lines-.5))));
  float southwest = max(0.,dot(reflected,sun));
  float rim = pow(1. - max(.0,eye.y),2.);
  c = mix(c,vec3(.174,.14,.268),rim*.72);
  c += vec3(.55,.17,.09)*pow(southwest,9.)*(.21+glint);
  c += vec3(1.,.53,.24)*pow(southwest,77.)*(.16+glint*2.3);
  c += vec3(.19,.28,.36)*smoothstep(.748,.84,lines)*(.27+depth);
  c += (lightTrail(landing,w)+lightTrail(lantern,w))*vec3(1.1,.425,.085)*(.3+glint*2.);
  c = mix(c,vec3(.124,.126,.254),smoothstep(20.,65.,distance(cameraPosition,world))*.79);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function estuary(kit, parent, level) {
  const { THREE:T, own, part, geometry, software } = kit;
  if (software) return { tick() {} };
  const uniforms = { clock:{value:0}, landing:{value:new T.Vector3()}, lantern:{value:new T.Vector3()} };
  const vertexShader = `varying vec3 world;
    void main(){
      vec4 p = modelMatrix * vec4(position,1.);
      world = p.xyz;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`;
  const dome = part(parent,geometry('SphereGeometry',132,32,18),own(new T.ShaderMaterial({
    vertexShader, fragmentShader:sky, uniforms, side:T.BackSide, depthWrite:false,
  })),0,0,0);
  dome.castShadow = dome.receiveShadow = false;
  dome.frustumCulled = false;
  dome.renderOrder = 100;
  const river = part(parent,geometry('PlaneGeometry',162,162),own(new T.ShaderMaterial({
    vertexShader, fragmentShader:water, uniforms,
  })),10,level,6);
  river.rotation.x = -Math.PI/2;
  river.castShadow = river.receiveShadow = false;
  river.renderOrder = 90;
  return {
    tick(camera,time,landing,ferry) {
      dome.position.copy(camera.position);
      uniforms.clock.value = time;
      if (landing) uniforms.landing.value.copy(landing);
      if (ferry) uniforms.lantern.value.copy(ferry);
    },
  };
}
