import { campaignMedia } from './media.mjs';
import { committedSteps, stepSeconds } from './moments.mjs';
import { traveler } from './travelers.mjs';

const code = actor => actor.art || actor.definitionId || actor.presetId || actor.classId || 'fighter';
const model = actor => {
  if (actor.kind === 'player' && ['fighter', 'rogue', 'cleric'].includes(code(actor))) return code(actor);
  if (actor.id === 'p0-keeper') return 'oru';
  if (actor.id === 'p0-cook') return 'tavi';
  if (actor.definitionId === 'wickling') return 'wickling';
};
const shortest = angle => Math.atan2(Math.sin(angle),Math.cos(angle));
const deck = (rows, p) => rows[p.y]?.[p.x] === '=' ? .074 : .016;

// A parsed rig is cached once per active renderer. Each copy needs its own
// skeleton and mixer. Disposing a party member leaves its siblings usable.
function modelLibrary(T, invalidate) {
  const library = new Map(), loaded = new Set(), failed = new Set();
  const abort = new AbortController();
  let imports;
  function release(scene, original) {
    scene.traverse(obj => {
      obj.skeleton?.dispose();
      if (original && obj.isMesh) {
        obj.geometry.dispose();
        for (const m of [obj.material].flat()) {
          for (const value of Object.values(m)) if (value?.isTexture) value.dispose();
          m.dispose();
        }
      }
    });
  }
  async function load(name) {
    imports ??= Promise.all([import('../../vendor/three/addons/loaders/GLTFLoader.js'), import('../../vendor/three/addons/utils/SkeletonUtils.js')]);
    try {
      const [response, [{ GLTFLoader }, { clone }]] = await Promise.all([
        fetch(campaignMedia('/assets/campaign/reedwake/' + name + '.glb'), { signal: abort.signal }), imports,
      ]);
      if (!response.ok) throw new Error('Unavailable miniature');
      const { scene, animations } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
      if (abort.signal.aborted) { release(scene,true); return null; }
      scene.traverse(obj => {
        if (!obj.isMesh) return;
        obj.castShadow = obj.receiveShadow = true;
        obj.frustumCulled = false;
        // A soft bounce under the hoods and a narrow sunset rim keep the
        // colored miniatures readable against the blue bank from above.
        for (const material of [obj.material].flat()) {
          if (material.name !== 'Pigment') continue;
          material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',`
              float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)),0.0,1.0), 3.5);
              outgoingLight += diffuseColor.rgb * vec3(.215, .194, .18)
                + vec3(.31, .142, .046) * rim * max(0.0, normal.y+.28);
              #include <opaque_fragment>
            `);
          };
        }
      });
      loaded.add(scene);
      return { scene, clone, animations };
    } catch {
      if (!abort.signal.aborted) failed.add(name);
      return null;
    } finally { invalidate(); }
  }
  function dress(actor, name) {
    if (!library.has(name)) library.set(name,load(name));
    library.get(name).then(asset => {
      if (!asset || !actor.alive || abort.signal.aborted) return;
      const figure = asset.clone(asset.scene);
      actor.group.remove(actor.figure);
      actor.group.add(figure);
      actor.figure = figure;
      actor.mixer = new T.AnimationMixer(figure);
      actor.clips = new Map(asset.animations.map(clip => [clip.name,clip]));
      actor.playing = '';
      actor.rigged = true;
      invalidate();
    });
  }
  function undress(actor) {
    actor.alive = false;
    actor.mixer?.stopAllAction();
    actor.mixer?.uncacheRoot(actor.figure);
    if (actor.rigged) release(actor.figure,false);
    actor.group.removeFromParent();
  }
  return {
    dress, undress, diagnostics: () => ({ loaded: loaded.size, missing: [...failed] }),
    dispose() { abort.abort(); for (const scene of loaded) release(scene,true); loaded.clear(); library.clear(); },
  };
}

export function createCast(kit, root, lightModels, invalidate) {
  const { THREE:T, software, group, shadow, halo, bright, sphere } = kit;
  const library = modelLibrary(T, invalidate);
  const members = new Map();
  const localPoint = new T.Vector3();
  const halfTurn = Math.PI;
  let cinematic = false, rows, currentMember = null;

  function add(data, position) {
    const mount = group(root,position.x+.5,deck(rows,position),position.y+.5);
    const carving = traveler(kit,mount,data);
    const figure = carving?.figure || (data.kind === 'monster' ? lightModels.creature(mount,code(data)) : lightModels.human(mount,code(data),data.kind === 'npc'));
    figure.scale.setScalar(data.kind === 'monster' ? 1 : 1.19);
    const actor = {
      group:mount, data, figure, carving, rigged:false, alive:true, model:model(data), time:0,
      queue:[], position, pose:'', duration:0, face:0, action:null, playing:'', traveling:false,
    };
    if (!software && actor.model) library.dress(actor,actor.model);
    shadow(mount,0,0,1.33,.86);
    if (actor.model === 'wickling') {
      actor.spark = halo(mount,0,.69,0,1.42,'#ff6f18',.88);
    } else if (data.kind === 'player') {
      const ember = actor.ember = group(mount,.36,.56,.18);
      sphere(ember,bright('#fff2ad'),0,0,0,.057);
      halo(ember,0,0,0,1.02,'#ff8c1e',.91);
    }
    return actor;
  }
  function sync(game, opts, events, reset, reduced) {
    cinematic = (opts.stage || 'play') !== 'play';
    currentMember = opts.memberId;
    rows = game.map.rows;
    const cast = cinematic ? game.actors.filter(a => a.kind === 'player').slice(0,5) :
      [...game.npcs.map(n => ({...n,kind:'npc'})),...game.actors];
    const camp = game.map.camp?.position || game.map.camp;
    const alive = new Set();
    let partySlot = 0;
    for (const data of cast) {
      if (!data.position || !data.id) continue;
      alive.add(data.id);
      let position = data.position;
      let face = data.kind === 'monster' ? -1 : -.19;
      if (cinematic) {
        const offsets = cast.length <= 3 ? [[-1.13,-.09,.79],[.05,-1.06,-.07],[1.18,-.06,-.89]] :
          [[-1.5,-.03,.82],[-.65,-1.25,.23],[.68,-1.28,-.27],[1.55,-.16,-.92],[1.29,1.14,-1.28]];
        const [dx,dz,angle] = cast.length === 1 ? [-.87,-.44,.46] :
          cast.length === 2 ? (partySlot ? [1,-.44,-.69] : [-1,-.44,.66]) : offsets[partySlot];
        position = { x:camp.x+dx, y:camp.y+dz };
        face = angle;
        partySlot++;
      }
      let actor = members.get(data.id);
      if (actor && (code(actor.data) !== code(data) || actor.data.kind !== data.kind)) {
        library.undress(actor); actor = null;
      }
      if (!actor) {
        actor = add(data,position); members.set(data.id,actor);
        actor.face = face; actor.group.rotation.y = face;
      }
      actor.group.userData.cell = { ...data.position };
      actor.group.userData.entityId = data.id;
      const from = actor.position;
      const moved = from.x !== position.x || from.y !== position.y;
      if (reset || reduced || cinematic) {
        actor.queue = []; actor.step = null; actor.duration = 0;
        actor.group.position.set(position.x+.5,deck(rows,position),position.y+.5);
        if (reset || cinematic) actor.face = actor.group.rotation.y = face;
      } else if (moved) {
        const steps = committedSteps(events,data.id,from,position,rows);
        if (steps.length && actor.queue.length + steps.length <= 12) actor.queue.push(...steps);
        else {
          // A reconnect, teleport or incomplete path must never cut a corner.
          actor.queue = []; actor.step = null;
          actor.group.position.set(position.x+.5,deck(rows,position),position.y+.5);
        }
      }
      actor.position = position;
      if (data.kind === 'monster' && data.dead && !actor.data.dead) actor.extinguish = .72;
      if (reset || reduced || !data.dead) actor.extinguish = 0;
      actor.data = data;
      if (actor.ember) actor.ember.visible = !!game.supplies?.shared_ember && data.id === (game.me?.id || cast.find(a => a.kind==='player')?.id);
      if (actor.spark) actor.spark.visible = !data.dead;
    }
    for (const [id, actor] of members) if (!alive.has(id)) { library.undress(actor); members.delete(id); }
    if (!reset && !reduced && !cinematic) for (const {key,args} of events) {
      const actor = members.get(key === 'story.choice' ? args.targetId : args?.id);
      if (!actor) continue;
      let pose;
      if (['rules.attack','rules.attack-roll'].includes(key)) pose = 'strike';
      else if (key === 'rules.damage' && args.amount > 0) pose = 'hit';
      else if (['rules.spell-cast','rules.heal'].includes(key)) pose = 'cast';
      else if (key === 'story.choice') pose = args.choiceId === 'shared-oil' ? 'cheer' : 'talk';
      if (!pose) continue;
      actor.pose = pose;
      actor.duration = pose === 'hit' ? .42 : pose === 'talk' || pose === 'cheer' ? 1.55 : .82;
      actor.playing = '';
      const other = members.get(key === 'story.choice' ? (game.me?.id || currentMember) : args?.targetId);
      if (other) actor.face = Math.atan2(other.position.x-actor.position.x,other.position.y-actor.position.y);
    }
  }
  function animate(actor, pose, delta, reduced) {
    if (actor.carving) {
      actor.playing = pose;
      actor.carving.animate(pose,actor.time,Math.max(0,actor.duration),reduced);
      return;
    }
    if (!actor.rigged || !actor.clips.size) {
      actor.figure.position.y = !reduced && pose !== 'down' ? Math.sin(actor.time * (pose === 'walk' ? 18 : 3)) * .018 : 0;
      actor.figure.rotation.z = pose === 'down' ? halfTurn * .48 : 0;
      return;
    }
    const clip = actor.clips.get(pose) || actor.clips.get('idle');
    if (!clip) return;
    if (actor.playing !== pose) {
      const next = actor.mixer.clipAction(clip);
      const loops = pose === 'idle' || pose === 'walk';
      next.reset().setLoop(loops ? T.LoopRepeat : T.LoopOnce,loops ? Infinity : 1);
      next.clampWhenFinished = !loops;
      if (actor.action && actor.action !== next) {
        if (!reduced) { actor.action.fadeOut(.085); next.fadeIn(.085); }
        else actor.action.stop();
      }
      if (pose === 'idle') next.time = (actor.data.id.length * .133 + actor.position.x * .127) % clip.duration;
      if (pose === 'walk') next.setDuration(stepSeconds * 2.4);
      next.play(); actor.playing = pose; actor.action = next;
    }
    if (reduced) {
      actor.action.stopFading();
      actor.action.setEffectiveWeight(1);
      actor.action.time = pose === 'down' ? clip.duration : 0;
    }
    actor.mixer.update(reduced ? 0 : delta);
  }
  function tick(dt, reduced) {
    for (const actor of members.values()) {
      actor.time += dt;
      if (reduced) {
        actor.queue = []; actor.step = null; actor.duration = 0;
        const p = actor.position;
        actor.group.position.set(p.x+.5,deck(rows,p),p.y+.5);
      }
      let delta = dt;
      while (delta > 0 && (actor.step || actor.queue.length)) {
        if (!actor.step) {
          const to = actor.queue.shift();
          const end = new T.Vector3(to.x+.5,deck(rows,to),to.y+.5);
          const start = actor.group.position.clone();
          actor.step = { start, end, elapsed:0 };
          actor.face = Math.atan2(end.x-start.x,end.z-start.z);
        }
        const step = actor.step;
        const part = Math.min(stepSeconds-step.elapsed,delta);
        step.elapsed += part; delta -= part;
        actor.group.position.lerpVectors(step.start,step.end,step.elapsed/stepSeconds);
        if (step.elapsed >= stepSeconds) actor.step = null;
      }
      actor.traveling = !!(actor.step || actor.queue.length);
      const pose = actor.data.dead || actor.data.downed ? 'down' : actor.traveling ? 'walk' : actor.duration > 0 ? actor.pose : 'idle';
      if (!actor.traveling) actor.duration -= dt;
      actor.group.rotation.y += shortest(actor.face - actor.group.rotation.y) * (reduced ? 1 : 1-Math.exp(-dt*19));
      animate(actor,pose,dt,reduced);
      if (actor.data.kind === 'monster') {
        actor.extinguish = reduced ? 0 : Math.max(0,(actor.extinguish || 0)-dt);
        // Let the defeated miniature settle, then clear the walkable tile.
        actor.group.visible = !actor.data.dead || actor.extinguish>0;
        if (actor.data.dead) actor.group.scale.setScalar(Math.min(1,actor.extinguish*3.2));
        else actor.group.scale.setScalar(1);
      }
      if (actor.ember?.visible) actor.ember.position.y = .62 + (reduced ? 0 : Math.sin(actor.time * 3) * .08);
    }
  }
  function heads() {
    return [...members.values()].map(a => ({
      id:a.data.id, kind:a.data.kind, down:a.data.downed || a.data.dead,
      x:a.group.position.x, z:a.group.position.z, height:a.data.kind === 'monster' ? .93 : 1.5,
    }));
  }
  function positions() {
    return [...members.values()].filter(a => a.data.kind !== 'npc').map(actor => ({
      id:actor.data.id, hp:actor.data.hp, maxHp:actor.data.maxHp, position:{...actor.data.position}, model:actor.model || actor.carving?.design,
      rigged:actor.rigged, animation:actor.playing, moving:actor.traveling,
      renderedPosition:{x:actor.group.position.x-.5,y:actor.group.position.z-.5},
    }));
  }
  return {
    sync, tick, heads, positions,
    targets:() => [...members.values()].filter(actor=>!actor.data.dead).map(a=>a.group),
    diagnostics:() => ({
      ...library.diagnostics(),
      travelers:[...members.values()].filter(a=>a.carving && a.group.visible).map(a=>({
        id:a.data.id, design:a.carving.design, animation:a.playing,
      })),
    }),
    dispose(){ for (const actor of members.values()) library.undress(actor); members.clear(); library.dispose(); },
  };
}
