// Small construction kit for the original village, boats and woodland.
// Unit geometry is shared across the whole scene. Large landscape batches
// store only per-instance transforms and colors, never one mesh per leaf.
export function sculpt(T, software,lowPower=false) {
  const geometries = new Map(), materials = new Map(), owned = new Set();
  const own = obj => { owned.add(obj); return obj; };
  function geometry(type, ...args) {
    if (software) {
      if (type === 'SphereGeometry') { args[1] = 6; args[2] = 4; }
      if (type === 'IcosahedronGeometry') args[1] = 0;
      if (type === 'CylinderGeometry') args[3] = 6;
      if (type === 'ConeGeometry') args[2] = 6;
      if (type === 'TorusGeometry') { args[2] = 3; args[3] = 8; }
    }
    const key = type + JSON.stringify(args);
    if (!geometries.has(key)) geometries.set(key, own(new T[type](...args)));
    return geometries.get(key);
  }
  function material(color, extra = {}) {
    if (color?.isMaterial) return color;
    const key = color + JSON.stringify(extra);
    if (!materials.has(key)) {
      const mat = software || lowPower ? new T.MeshLambertMaterial({ color, flatShading: true, ...extra }) :
        new T.MeshStandardMaterial({ color, roughness: .86, flatShading: true, ...extra });
      materials.set(key, own(mat));
    }
    return materials.get(key);
  }
  function bright(color) {
    const key = 'light' + color;
    if (!materials.has(key)) materials.set(key, own(new T.MeshBasicMaterial({color, toneMapped: false})));
    return materials.get(key);
  }
  function part(parent, geo, mat, x, y, z, scale) {
    const object = new T.Mesh(geo, mat);
    object.position.set(x, y, z);
    if (scale) object.scale.set(...scale);
    object.castShadow = !mat.transparent && !mat.isMeshBasicMaterial;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  const mesh = (p, type, args, color, x, y, z, scale, extra) =>
    part(p, geometry(type, ...args), material(color, extra), x, y, z, scale);
  const box = (p, c, x, y, z, w, h, d, extra) => mesh(p, 'BoxGeometry', [], c, x, y, z, [w,h,d], extra);
  const sphere = (p, c, x, y, z, r, scale) => mesh(p, 'SphereGeometry', [1,10,7], c, x, y, z, (scale || [1,1,1]).map(s => s*r));
  const cylinder = (p, c, x, y, z, t, b, h, n = 8) => mesh(p, 'CylinderGeometry', [t / b,1,1,n], c, x, y, z, [b,h,b]);
  const cone = (p, c, x, y, z, r, h) => mesh(p, 'ConeGeometry', [1,1,8], c, x, y, z, [r,h,r]);
  const stone = (p, c, x, y, z, w, h, d) => mesh(p, 'DodecahedronGeometry', [1,0], c, x, y, z, [w,h,d]);
  const group = (parent, x=0, y=0, z=0) => {
    const obj = new T.Group(); parent.add(obj); obj.position.set(x,y,z); return obj;
  };
  const up = new T.Vector3(0,1,0);
  function strut(parent, color, a, b, radius, end = radius, n = 7) {
    const delta = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const length = delta.length();
    const [x,y,z] = a.map((v,i) => (v + b[i]) / 2);
    const bar = cylinder(parent,color,x,y,z,end,radius,length,n);
    bar.quaternion.setFromUnitVectors(up,delta.normalize());
    return bar;
  }
  const blobs = new Map();
  function texture(kind) {
    if (blobs.has(kind)) return blobs.get(kind);
    const width = 64, data = new Uint8Array(width * width * 4);
    for (let i = 0; i < width * width; i++) {
      const d = Math.hypot((i % width + .5) / 32 - 1, (Math.floor(i / width) + .5) / 32 - 1);
      const v = Math.max(0,1 - d);
      data.set([255,255,255,Math.round(255 * (kind === 'glow' ? v ** 3.2 : v ** 1.4))], 4 * i);
    }
    const tex = own(new T.DataTexture(data,width,width));
    tex.magFilter = tex.minFilter = T.LinearFilter;
    tex.needsUpdate = true;
    blobs.set(kind,tex);
    return tex;
  }
  function halo(parent, x, y, z, size, color = '#ff952d', opacity = .86) {
    if (software) return null;
    const key = 'halo' + color + opacity;
    if (!materials.has(key)) materials.set(key,own(new T.SpriteMaterial({
      map: texture('glow'), color, opacity, transparent:true, depthWrite:false,
      blending:T.AdditiveBlending, toneMapped:false, fog:false,
    })));
    const sprite = new T.Sprite(materials.get(key));
    sprite.position.set(x,y,z); sprite.scale.setScalar(size);
    sprite.renderOrder = 5;
    sprite.raycast = () => {};
    parent.add(sprite); return sprite;
  }
  function shadow(parent,x,z,width,depth,opacity=.82) {
    if (software) return;
    const key = 'shadow' + opacity;
    if (!materials.has(key)) materials.set(key,own(new T.MeshBasicMaterial({
      map: texture('shade'), color:'#16102a', opacity, depthWrite:false, transparent:true,
    })));
    const shade = part(parent,geometry('PlaneGeometry'),materials.get(key),x,.023,z,[width,depth,1]);
    shade.rotation.x = -Math.PI / 2;
    shade.raycast = () => {};
    return shade;
  }

  const shapes = {
    rock: ['DodecahedronGeometry',1,0],
    crown: ['IcosahedronGeometry',1,0],
    reed: ['ConeGeometry',1,1,3],
    pine: ['ConeGeometry',1,1,7],
    post: ['CylinderGeometry',.78,1,1,6],
    box: ['BoxGeometry'],
    flower: ['OctahedronGeometry',1,0],
  };
  function batch(parent, { cast = true, receive = true, unlit = false } = {}) {
    const bins = new Map();
    const matrix = new T.Matrix4(), pos = new T.Vector3(), scale = new T.Vector3(), rotation = new T.Euler();
    const tint = new T.Color(), quat = new T.Quaternion();
    function stamp(shape, c, x,y,z, w,h,d, rx=0,ry=0,rz=0) {
      if (software) {
        const obj = part(parent,geometry(...shapes[shape]),unlit ? bright(c) : material(c),x,y,z,[w,h,d]);
        obj.rotation.set(rx,ry,rz);
        return;
      }
      let bin = bins.get(shape);
      if (!bin) { bin = { matrices: [], colors: [] }; bins.set(shape,bin); }
      pos.set(x,y,z); scale.set(w,h,d);
      quat.setFromEuler(rotation.set(rx,ry,rz));
      matrix.compose(pos,quat,scale).toArray(bin.matrices,bin.matrices.length);
      tint.set(c).toArray(bin.colors,bin.colors.length);
    }
    function flush() {
      for (const [shape,bin] of bins) {
        const count = bin.colors.length / 3;
        const batch = own(new T.InstancedMesh(geometry(...shapes[shape]),unlit ? bright('#ffffff') : material('#ffffff'),count));
        batch.instanceMatrix.array.set(bin.matrices);
        batch.instanceColor = new T.InstancedBufferAttribute(new Float32Array(bin.colors),3);
        batch.castShadow = cast; batch.receiveShadow = receive;
        parent.add(batch);
      }
      bins.clear();
    }
    return { stamp, flush };
  }
  // Flatten fixed groups of individually designed props. The parent remains
  // independently selectable or animatable, with transforms in local space.
  function pack(parent) {
    if (software) return;
    const bins = new Map();
    parent.updateWorldMatrix(true,true);
    const inverse = parent.matrixWorld.clone().invert(), matrix = new T.Matrix4();
    parent.traverse(obj => {
      if (!obj.isMesh || obj.isInstancedMesh || obj.material.transparent || obj.userData.dynamic) return;
      const key = obj.geometry.uuid + obj.material.uuid;
      if (!bins.has(key)) bins.set(key,[]);
      bins.get(key).push(obj);
    });
    for (const list of bins.values()) {
      if (list.length < 2) continue;
      const first = list[0];
      const batch = own(new T.InstancedMesh(first.geometry,first.material,list.length));
      batch.castShadow = first.castShadow; batch.receiveShadow = first.receiveShadow;
      list.forEach((obj,index) => {
        batch.setMatrixAt(index,matrix.multiplyMatrices(inverse,obj.matrixWorld));
        obj.removeFromParent();
      });
      parent.add(batch);
    }
  }
  function dispose() {
    for (const obj of owned) obj.dispose?.();
    owned.clear(); materials.clear(); geometries.clear(); blobs.clear();
  }
  return { THREE:T, software, lowPower, own, geometry, material, bright, part, mesh, box, sphere, cylinder, cone, stone, group, strut, halo, shadow, texture, batch, pack, dispose };
}

export function randomStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
