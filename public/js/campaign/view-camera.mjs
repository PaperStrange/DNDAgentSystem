// Coordinates exposed to the interface use a cell's upper left corner.
// Camera centers in world space include the half-cell offset.
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const valid = p => Number.isFinite(p?.x) && Number.isFinite(p.y);
const point = p => ({ x:p.x + .5, y:p.y + .5 });
const interactive = stage => !stage || stage === 'play';
export function viewCamera(T, canvas, invalidate, callbacks) {
  const overhead = new T.OrthographicCamera(-1,1,1,-1,.1,175);
  const close = new T.PerspectiveCamera(36,1,.1,175);
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0,1,0),0);
  const normal = new T.Vector3(), direction = new T.Vector3(), temp = new T.Vector3();
  let camera = overhead, width = 640, height = 480, view = 12, pitch = .71;
  let game, options, zoom = 72, center = {x:0,y:0}, azimuth = -.39, overview = false;
  let pointer = null, dragged = false, pinch = null;
  const touches = new Map();
  const state = () => ({ left:center.x, top:center.y, diorama:true, azimuth, zoom, overview });
  const play = () => interactive(options?.stage);
  function announce() {
    if (play()) { options.onCamera?.(state()); options.onScroll?.(state()); }
    invalidate();
  }
  function aim() {
    if (!game) return;
    const { map } = game;
    const aspect = width / height;
    if (!play()) {
      camera = close;
      const wide = width >= 860;
      const camp = map.camp?.position || map.camp || map.exit;
      const cx = camp.x + .5, cz = camp.y + .5;
      // Keep all three faces above the action sheet on a phone. This is an
      // off-axis projection, so no part of the miniature is stretched.
      const space = (game.actors?.length >= 4 ? 5.4 : 4.55);
      const span = Math.max(space * (wide ? 1.54 : 1.08), aspect * 3.62);
      const distance = span / (2 * aspect * Math.tan(Math.PI/10));
      const yaw = -.33, angle = .235;
      close.position.set(cx + Math.sin(yaw)*Math.cos(angle)*distance, .68 + Math.sin(angle)*distance, cz + Math.cos(yaw)*Math.cos(angle)*distance);
      close.lookAt(cx,.68,cz);
      close.aspect = aspect;
      close.setViewOffset(width,height,wide ? -width*.15 : 0,wide ? 0 : height*.21,width,height);
    } else {
      camera = overhead;
      // Zoom in to meet the miniatures closer to eye level. Keep the
      // tactical projection and exact ground picking throughout the orbit.
      const closeUp = clamp((zoom-72)/40,0,1);
      pitch = overview ? .85 : .713-.204*closeUp*closeUp;
      normal.set(Math.sin(azimuth),0,Math.cos(azimuth));
      direction.set(normal.z,0,-normal.x);
      const cx = overview ? map.width/2 : clamp(center.x,0,map.width);
      const cz = overview ? map.height/2 : clamp(center.y,0,map.height);
      center = {x:cx, y:cz};
      const spanX = Math.abs(direction.x)*map.width + Math.abs(direction.z)*map.height;
      const spanY = (Math.abs(normal.x)*map.width + Math.abs(normal.z)*map.height) * Math.sin(pitch);
      const extra = options.stage ? 1.31 : 1.06;
      view = overview ? Math.max((spanY + 2.4)*extra, (spanX+1.2)*extra/aspect) :
        Math.max(3.6, Math.min(height / zoom, 26, 35/aspect));
      overhead.position.set(cx+normal.x*22*Math.cos(pitch),22*Math.sin(pitch),cz+normal.z*22*Math.cos(pitch));
      overhead.lookAt(cx,0,cz);
      overhead.left = -view*aspect/2; overhead.right = view*aspect/2;
      overhead.top = view/2; overhead.bottom = -view/2;
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function follow(p) {
    const target = p || game.actors?.find(a => a.memberId === options.memberId)?.position || game.me?.position || options.selection;
    if (valid(target)) center = point(target);
    else center = { x:game.map.width/2, y:game.map.height/2 };
    aim();
  }
  function home() {
    follow();
    if (!overview && game.phase === 'exploration' && options.stage === 'play' &&
        center.x <= 4.5 && center.y >= 10 && game.objectives.every(o => !o.complete)) {
      if(game.episode.id==='crossing-light') {
        center.x += Math.min(4.55,width / zoom * .23);
        center.y -= Math.min(1.95,height / zoom * .13);
      } else {
        // The orchard starts in two rows. Look across them so the selection
        // and both front faces remain distinct. Frame in screen directions
        // so the party stays above the dock even on a narrow phone.
        if(game.episode.id==='walking-orchard')azimuth=-.63;
        const across=Math.min(3.45,view*width/height*.17), behind=Math.min(3.4,view*.26);
        center.x+=across*Math.cos(azimuth)-behind*Math.sin(azimuth);
        center.y-=across*Math.sin(azimuth)+behind*Math.cos(azimuth);
      }
      aim();
    }
  }
  function setup(next, opts, changed = false) {
    const transition = interactive(opts.stage) !== play(), before = game;
    const swapped = !game || transition || changed;
    const resize = options?.zoom !== opts.zoom || options?.overview !== opts.overview;
    game = next; options = opts;
    if (swapped || resize) {
      zoom = clamp(opts.zoom || 72,32,112); overview = !!opts.overview;
    }
    if (swapped) {
      const scroll = opts.scroll;
      if (scroll?.diorama && Number.isFinite(scroll.left) && Number.isFinite(scroll.top)) {
        center = { x:scroll.left, y:scroll.top };
        azimuth = scroll.azimuth ?? azimuth;
        aim();
      } else {
        azimuth = -.39;
        home();
      }
    } else if (play() && before?.me && next.me && !overview) {
      // Keep a manually panned camera. Follow a move only when it would put
      // the controlled actor underneath the interface or off screen.
      const me = next.me.position, prior = before.me.position;
      if (me && prior && (me.x !== prior.x || me.y !== prior.y)) {
        const projected = project(me);
        if (projected.x < 72 || projected.x > width - 80 || projected.y < 120 || projected.y > height*.74) follow(me);
      }
    }
    aim();
  }
  function project(p, y = .025) {
    if (!valid(p)) return null;
    const v = temp.set(p.x+.5,y,p.y+.5).project(camera);
    return { x:(v.x+1)*width/2, y:(1-v.y)*height/2, depth:v.z };
  }
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera({x:(event.clientX-rect.left)/rect.width*2-1,y:1-(event.clientY-rect.top)/rect.height*2},camera);
    for (const hit of ray.intersectObjects(callbacks.targets(),true)) {
      let root = hit.object;
      while (root && !valid(root.userData.cell)) root = root.parent;
      if (root) return {...root.userData.cell};
    }
    const ground = ray.ray.intersectPlane(plane,temp);
    return ground && callbacks.cell(ground);
  }
  function rotate(amount) { azimuth += amount; aim(); announce(); }
  function setZoom(value) {
    if (!Number.isFinite(value)) return;
    zoom = clamp(value,32,112);
    if (overview) { overview = false; follow(); }
    aim(); announce();
  }
  function setOverview(value) {
    overview = !!value;
    if (!overview) follow();
    aim(); announce();
  }
  function pinchWidth() {
    const [a,b] = touches.values();
    return b ? Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)) : 1;
  }
  function down(e) {
    if (!play() || !game || e.button !== 0) return;
    touches.set(e.pointerId,{ x:e.clientX,y:e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    if (touches.size >= 2) { pinch = { width:pinchWidth(), zoom }; dragged = true; return; }
    pointer = { x:e.clientX,y:e.clientY,center:{...center},azimuth };
    dragged = false;
  }
  function move(e) {
    if (!play() || !touches.has(e.pointerId) || !pointer) return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pinch) {
      if (touches.size === 2) setZoom(pinch.zoom*pinchWidth()/pinch.width);
      return;
    }
    const dx=e.clientX-pointer.x, dy=e.clientY-pointer.y;
    if (!dragged && Math.hypot(dx,dy) < 7) return;
    dragged = true;
    if (e.shiftKey) azimuth = pointer.azimuth-dx*.006;
    else if (!overview) {
      const scale=view/height;
      center={ x:pointer.center.x-scale*(dx*direction.x+dy*normal.x/Math.sin(pitch)),
        y:pointer.center.y-scale*(dx*direction.z+dy*normal.z/Math.sin(pitch)) };
    }
    aim(); announce();
  }
  function up(e) {
    touches.delete(e.pointerId);
    if (!touches.size) { pointer = null; pinch = null; }
    if (e.type === 'pointercancel') dragged = true;
  }
  function click(e) {
    if (dragged || !play() || !game) return;
    const marker = !overview && callbacks.marker?.(e);
    const p = marker ? {...marker.position} : pick(e);
    if (!p) return;
    callbacks.select(p);
    options.onSelection?.(p);
    options.onTile?.(p,marker ? {pointer:true,entityId:marker.id} : {pointer:true});
  }
  function keydown(e) {
    if (!play() || !game || e.altKey || e.ctrlKey || e.metaKey) return;
    const cursor = callbacks.cursor();
    const delta = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[e.key];
    if (delta) {
      e.preventDefault();
      const p = {x:clamp(cursor.x+delta[0],0,game.map.width-1),y:clamp(cursor.y+delta[1],0,game.map.height-1)};
      callbacks.select(p); options.onSelection?.(p);
      const pixel = project(p);
      if (!overview && (pixel.x < 72 || pixel.x > width-72 || pixel.y < 120 || pixel.y > height*.72)) { follow(p); announce(); }
    } else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); options.onTile?.({...cursor}); }
    else if (['q','e'].includes(e.key.toLowerCase())) { e.preventDefault(); rotate((e.key.toLowerCase()==='q'?-1:1)*Math.PI/12); }
  }
  function wheel(e) {
    if (!play() || !game || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); setZoom(zoom*(e.deltaY>0?.91:1.1));
  }
  const handlers = {pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,click,keydown,wheel};
  for (const [type,handler] of Object.entries(handlers)) canvas.addEventListener(type,handler,{passive:false});
  return {
    setup, state, project, rotate, setZoom, setOverview,
    resize(w,h) { width=w; height=h; aim(); },
    center(p) { if (game) { follow(p); announce(); } },
    dispose() { for (const [type,handler] of Object.entries(handlers)) canvas.removeEventListener(type,handler); },
    get active(){ return camera; },
    get overview(){ return overview; },
  };
}
