import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { AnimationMixer, Box3, Vector3 } from '../../public/vendor/three/three.module.js';
import { GLTFLoader } from '../../public/vendor/three/addons/loaders/GLTFLoader.js';
import { clone } from '../../public/vendor/three/addons/utils/SkeletonUtils.js';

const kit = new URL('../../public/assets/campaign/reedwake/',import.meta.url);
const equipment = {
  fighter:['chain-mail','greatsword'], rogue:['leather','shortsword','dagger','shortbow'],
  cleric:['chain-shirt','mace','shield','holy-symbol'], oru:['watch-cap','ferryman-lantern'],
  tavi:['pot','ladle'], wickling:['reed-snap'],
};
test('six original characters fit the lazy model budget and support independent animation mixers', async () => {
  let bytes=0;
  for (const [key,gear] of Object.entries(equipment)) {
    const raw=await readFile(new URL(key+'.glb',kit));
    const portrait=await readFile(new URL(key+'.webp',kit));
    bytes+=raw.byteLength+portrait.byteLength;
    assert.equal(portrait.subarray(8,12).toString(),'WEBP');
    assert.equal(portrait.subarray(12,16).toString(),'VP8X');
    assert.equal(portrait.readUIntLE(24,3)+1,384);
    assert.equal(portrait.readUIntLE(27,3)+1,448);
    const asset=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
    assert.deepEqual(asset.animations.map(a=>a.name).sort(),['cast','cheer','down','hit','idle','strike','talk','walk']);
    const first=clone(asset.scene), second=clone(asset.scene), mixer=new AnimationMixer(first);
    let figure,skin,copy;
    first.traverse(node=>{if(node.userData.equipment)figure=node;if(node.isSkinnedMesh)skin=node;});
    second.traverse(node=>{if(node.isSkinnedMesh)copy=node;});
    assert.deepEqual(figure.userData.equipment,gear);
    assert.ok(skin && copy);
    assert.notEqual(skin.skeleton.bones[0],copy.skeleton.bones[0]);
    const original=copy.skeleton.bones.map(b=>b.matrix.toArray());
    for(const clip of asset.animations) {
      assert.ok(clip.duration>0 && clip.tracks.length>1);
      const action=mixer.clipAction(clip).play();
      mixer.update(clip.duration*.5); first.updateMatrixWorld(true);
      const size=new Box3().setFromObject(first,true).getSize(new Vector3());
      assert.ok(size.toArray().every(n=>Number.isFinite(n)&&n>0&&n<4),key+' '+clip.name);
      if(clip.name==='idle')assert.ok(size.y>(key==='wickling'?.6:1.2)&&size.y<1.9,key);
      action.stop();
    }
    assert.deepEqual(copy.skeleton.bones.map(b=>b.matrix.toArray()),original);
    mixer.uncacheRoot(first);
  }
  assert.ok(bytes<5*1024*1024,'lazy models and portraits must fit the 5 MiB budget');
});
test('locally served Three modules retain the pinned package checksums',async()=>{
  const dir=new URL('../../public/vendor/three/',import.meta.url);
  const meta=JSON.parse(await readFile(new URL('provenance.json',dir)));
  for(const [file,sum] of Object.entries(meta.files)) {
    const data=await readFile(new URL(file,dir));
    assert.equal(createHash('sha256').update(data).digest('hex'),sum,file);
  }
});
