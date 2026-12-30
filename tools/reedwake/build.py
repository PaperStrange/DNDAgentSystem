"""Build with Blender 4.3 in background mode. See the asset README."""
import argparse
import hashlib
import json
from math import radians, sin, cos
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector as V

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from cast import EQUIPMENT, character
from movement import animate

PUBLIC = HERE.parents[1] / 'public' / 'assets' / 'campaign' / 'reedwake'


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start = 0
    scene.frame_end = 84
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 95
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = .2
    return scene


def studio(scene):
    scene.world = bpy.data.worlds.new('Dusk')
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes['Background']
    sky.inputs['Color'].default_value = (.18, .21, .36, 1)
    sky.inputs['Strength'].default_value = .67

    def light(name, pos, color, energy, size, toward=(0, 0, 1.05)):
        lamp = bpy.data.lights.new(name, 'AREA')
        lamp.shape = 'DISK'
        lamp.energy = energy
        lamp.size = size
        lamp.color = color
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (V(toward)-V(pos)).to_track_quat('-Z', 'Y').to_euler()

    light('Firelight', (.96, -1.92, 2.4), (1, .74, .49), 118, 1.52)
    light('Night sky', (-2.6, -.76, 1.5), (.45, .64, 1), 73, 1.95)
    light('Lantern', (-.71, 1.18, 1.94), (1, .49, .17), 168, 1.27)
    light('River', (1.3, .81, 1.27), (.53, .88, 1), 59, .82)
    light('Bounce', (0, -1, .22), (1, .51, .21), 12, 1)
    lens = bpy.data.cameras.new('Portrait')
    lens.type = 'ORTHO'
    scene.camera = bpy.data.objects.new('Portrait', lens)
    scene.collection.objects.link(scene.camera)


def photo(scene, path, target, width, height, scale, azimuth=-27, elevation=11, samples=80):
    camera = scene.camera
    a, e = radians(azimuth), radians(elevation)
    camera.location = V(target)+V((sin(a)*cos(e), -cos(a)*cos(e), sin(e)))*5
    camera.rotation_euler = (V(target)-camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.ortho_scale = scale
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.cycles.samples = samples
    scene.render.image_settings.file_format = 'WEBP' if path.suffix == '.webp' else 'PNG'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def export_model(path):
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', export_yup=True,
        export_copyright='The Lantern Road | Original cast, MIT',
        export_extras=True, export_texcoords=False, export_vertex_color='ACTIVE',
        export_animation_mode='ACTIONS', export_frame_range=False,
        export_force_sampling=False, export_anim_slide_to_zero=True,
        export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=False,
        export_rest_position_armature=True)
    raw = path.read_bytes()
    blob = json.loads(raw[20:20+struct.unpack_from('<I', raw, 12)[0]])
    triangles = sum(blob['accessors'][p['indices']]['count']//3
                    for mesh in blob['meshes'] for p in mesh['primitives'])
    names = [a['name'] for a in blob.get('animations', [])]
    print(f'Built {path.stem}: {len(raw)} bytes, {triangles} triangles, {len(blob["materials"])} materials, clips {names}')


def build(key, options):
    scene = reset()
    rig = character(key)
    animate(rig, key)
    if not options.portraits_only:
        export_model(options.out / f'{key}.glb')
    if not options.models_only:
        studio(scene)
        if key == 'wickling':
            target, scale = (0, -.02, .48), 1.08
        else:
            target, scale = (0, -.018, 1.145), .925
        photo(scene, options.out / f'{key}.webp', target, 384, 448, scale, samples=18 if options.proof else 80)
        if options.proof:
            h, size = (.44,1.13) if key == 'wickling' else (.77,1.88)
            photo(scene, options.out / f'{key}-full.png', (0, 0, h), 600, 600, size, -27, 12, 12)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, default=PUBLIC)
    parser.add_argument('--only', choices=EQUIPMENT, nargs='+', default=EQUIPMENT)
    parser.add_argument('--models-only', action='store_true')
    parser.add_argument('--portraits-only', action='store_true')
    parser.add_argument('--proof', action='store_true')
    options = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    options.out.mkdir(parents=True, exist_ok=True)
    for key in options.only:
        build(key, options)


if __name__ == '__main__':
    main()
