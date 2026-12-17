"""Render the exported character GLBs for reproducible silhouette/detail QA."""
import argparse
from pathlib import Path
import sys

import bpy
from mathutils import Vector

args = argparse.ArgumentParser()
args.add_argument('--assets-dir', type=Path, required=True)
args.add_argument('--before-dir', type=Path)
args.add_argument('--output-dir', type=Path, required=True)
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1:])
if not bpy.app.background:
    args.error('Use a separate --background process')
opts.output_dir.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.fps = 60
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
world = bpy.data.worlds.new('Review studio')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.10, .13, .18, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = .45
scene.world = world


def point(runtime):
    return Vector((runtime[0], -runtime[2], runtime[1]))


def area(name, position, power, color, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.color, data.shape, data.size = power, color, 'DISK', size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = point(position)
    obj.rotation_euler = (point((0, 1, 0)) - obj.location).to_track_quat('-Z', 'Y').to_euler()


area('Soft warm key', (3, 5, 5), 850, (1, .85, .72), 4)
area('Cool edge', (-3, 3, -2), 950, (.60, .78, 1), 3)
area('Front fill', (-3, 2, 4), 500, (.83, .91, 1), 4)
bpy.ops.mesh.primitive_plane_add(size=200)
floor = bpy.context.object
mat = bpy.data.materials.new('Studio charcoal')
mat.diffuse_color = (.028, .039, .057, 1)
floor.data.materials.append(mat)
floor.location.z = -.001
bpy.ops.object.camera_add()
camera = bpy.context.object
scene.camera = camera
camera.data.type = 'ORTHO'


def load(directory, x):
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(directory.resolve() / 'detective.glb'))
    objects = set(bpy.data.objects) - existing
    roots = [obj for obj in objects if obj.parent not in objects]
    for obj in roots:
        obj.location.x += x
    rigs = [obj for obj in objects if obj.type == 'ARMATURE']
    for rig in rigs:
        rig.animation_data.action = None
        for track in rig.animation_data.nla_tracks:
            track.mute = not any('Idle' in strip.name for strip in track.strips)
    return objects, rigs


def render(filename, position, target, width, resolution=(1400, 1000)):
    camera.location = point(position)
    camera.rotation_euler = (point(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.ortho_scale = width
    scene.render.resolution_x, scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(opts.output_dir.resolve() / filename)
    bpy.ops.render.render(write_still=True)


before = load(opts.before_dir, -.62) if opts.before_dir else None
current = load(opts.assets_dir, .62 if before else 0)
scene.frame_set(0)
render('character-comparison.png', (2.9, 2.0, 7), (0, .90, 0), 2.85)
if before:
    for obj in before[0]:
        obj.hide_render = True
center = .62 if before else 0
render('detective-detail.png', (center + 2.3, 1.8, 7), (center, 1.29, 0), 1.20, (1100, 1100))
render('detective-back.png', (center - 2.6, 2.2, -6), (center, .95, 0), 2.10, (900, 1100))
for rig in current[1]:
    for track in rig.animation_data.nla_tracks:
        track.mute = not any('Walk' in strip.name for strip in track.strips)
scene.frame_set(15)
render('detective-walk.png', (center + 4, 1.6, 6), (center, .9, 0), 2.2, (1000, 1000))
print('Character review renders complete', flush=True)
