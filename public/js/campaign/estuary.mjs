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
uniform float district;
uniform vec3 landing;
uniform vec3 lantern;
uniform vec3 ferry;
${noise}
float lightTrail(vec3 lamp, float wave) {
  vec2 view = normalize(cameraPosition.xz - lamp.xz);
  vec2 v = world.xz - lamp.xz;
  float along = dot(v,view), across = dot(v,vec2(view.y,-view.x));
  return exp(-abs(across + wave*.61)*3.7 - abs(along)*.68)*smoothstep(-.3,.26,along)*lamp.y;
}
float wake(vec3 boat, float wave) {
  vec2 from = (world.xz - boat.xz) * vec2(1.,.59);
  float r = length(from) + wave * .086;
  float crease = sin(r*22.-clock*2.);
  return smoothstep(.86,.99,crease)*smoothstep(.32,.69,r)*(1.-smoothstep(.73,1.56,r))*min(boat.y,1.);
}
void main() {
  vec2 p = world.xz;
  vec3 eye = normalize(cameraPosition-world);
  float t = clock * .29;
  float swell = field(p*1.7-vec2(0.,t))-.5;
  vec2 ripples = vec2(p.x*1.68 + .1*sin(p.y*3.+t*2.), p.y*5.8 - t + swell*.74);
  float lines = field(ripples*1.73)*.69 + field(ripples*3.61+vec2(0.,t*2.))*.31;
  float w = lines-.5;
  float glint = smoothstep(.65,.83,lines);
  float depth = .68*field(p*.87+vec2(0.,t*.24)) + .32*lines;
  vec3 c = mix(vec3(.009,.024,.066),vec3(.032,.112,.184),depth);
  c += vec3(.014,.03,.058)*smoothstep(.53,.61,lines);
  vec3 reflected = reflect(-eye,normalize(vec3(.21*w,1.,.27*(lines-.5))));
  float southwest = max(0.,dot(reflected,sun));
  float rim = pow(1. - max(.0,eye.y),2.);
  c = mix(c,vec3(.174,.14,.268),rim*.72);
  c += vec3(.45,.111,.07)*pow(southwest,9.)*(.21+glint);
  c += vec3(1.,.53,.24)*pow(southwest,77.)*(.16+glint*2.3);
  c += vec3(.19,.28,.36)*smoothstep(.74,.83,lines)*(.22+depth);
  if (lantern.y > 0.) {
    float light = lightTrail(landing,w)+lightTrail(lantern,w)+lightTrail(ferry,w);
    light += lightTrail(vec3(8.85,.92,9.06),w)+lightTrail(vec3(12.66,.98,4.67),w);
    c += light * vec3(1.12,.38,.076)*(.07+smoothstep(.48,.73,lines)*1.85);
    c += vec3(.079,.129,.154)*(wake(lantern,w)+wake(ferry,w))*(.28+lines);
  }
  if (district == 1.) {
    c *= vec3(.78,1.42,.77);
    float lights = lightTrail(vec3(6.82,.84,9.09),w)+lightTrail(vec3(17.31,.84,9.06),w)
      +lightTrail(vec3(11.,.86,4.66),w)+lightTrail(vec3(11.99,.86,12.31),w);
    c += lights * vec3(.99,.53,.13)*(.17+glint*2.81);
  } else if(district == 2.) {
    vec2 well = vec2(p.x<12.5 ? 11.:14., p.y<8.5 ? 6.:11.);
    float d = length(p-well) + .087*w;
    c += vec3(.068,.65,.95)*exp(-2.*d)*(.87+.49*cos(d*21.-clock*2.46));
  }
  c = mix(c,vec3(.124,.126,.254),smoothstep(20.,65.,distance(cameraPosition,world))*.79);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// The terraces hang above a cloud deck. The fragments use the same world
// coordinates as the cliffs, so turning the board preserves the valley.
const valley = `
varying vec3 world;
uniform float clock;
${noise}
void main(){
  vec2 p = world.xz * .192 + vec2(clock*.017,.005*clock);
  float n = field(p)+.47*field(p*2.63)+.21*field(p*5.61);
  vec3 night = vec3(.022,.016,.074);
  vec3 cloud = mix(vec3(.051,.073,.21),vec3(.31,.263,.54),smoothstep(.69,1.322,n));
  vec2 light = world.xz*1.54;
  float speck = step(.906,hash(floor(light))) * (1.-smoothstep(.032,.159,distance(fract(light),vec2(.5))));
  night += speck * vec3(1.48,.76,.27);
  gl_FragColor = vec4(mix(night,cloud,smoothstep(.395,1.009,n)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function estuary(kit, parent, level, episode) {
  const { THREE:T, own, part, geometry, software } = kit;
  if (software) return { tick() {} };
  const district = episode==='walking-orchard'?1:episode==='rain-clockhouse'?2:0;
  const terrace=episode==='sky-seed-vigil';
  const uniforms = { district:{value:district}, clock:{value:0}, landing:{value:new T.Vector3()}, lantern:{value:new T.Vector3()}, ferry:{value:new T.Vector3()} };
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
    vertexShader, fragmentShader:terrace?valley:water, uniforms,
  })),10,terrace?-4.86:level,6);
  river.rotation.x = -Math.PI/2;
  river.castShadow = river.receiveShadow = false;
  river.renderOrder = 90;
  return {
    tick(camera,time,landing,skiff,ferry) {
      dome.position.copy(camera.position);
      uniforms.clock.value = time;
      if (landing) uniforms.landing.value.copy(landing);
      if (skiff) uniforms.lantern.value.copy(skiff);
      if (ferry) uniforms.ferry.value.copy(ferry);
    },
  };
}
