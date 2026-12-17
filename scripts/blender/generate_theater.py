"""Original procedural Terminal Detective library. Run with Blender --background --python."""
import argparse
import json
import math
from pathlib import Path
import sys

sys.dont_write_bytecode = True

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
from noir_cast import build_cast_member, pack_paint, paint_occlusion

ROOT = Path(__file__).resolve().parents[2]
args = argparse.ArgumentParser()
args.add_argument('--preview-dir', type=Path)
args.add_argument('--skip-render', action='store_true')
args.add_argument('--characters-only', action='store_true', help='Preserve scene GLBs and their manifest entries')
args.add_argument('--assets-dir', type=Path, help='Optional staging directory containing the existing library manifest and scene GLBs')
args.add_argument('--source-output', type=Path, required=True, help='New .blend path; existing sources are never overwritten')
opts = args.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
if not bpy.app.background:
    args.error('Run in a separate --background process; interactive Blender data is protected')
source_output = opts.source_output.resolve()
if source_output.suffix != '.blend' or source_output.exists():
    args.error('--source-output must be a NEW .blend file (existing editable sources are protected)')
if source_output == ROOT / 'art/theater/terminal-detective-library.blend':
    args.error('The original editable library is protected; choose a new source filename')
if not opts.skip_render and opts.preview_dir is None:
    args.error('--preview-dir must point to a session artifact directory, or use --skip-render')
OUT = opts.assets_dir.resolve() if opts.assets_dir else ROOT / 'public/assets/theater'
SOURCE = ROOT / 'art/theater'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
MAT = {}
CURRENT = None
PARTS = []
WALK_SPEED = 1.4
WALK_DURATION = 1.0
# Dense sampling keeps near-straight IK and the heel-contact seam smooth
# when glTF rotations are interpolated between rendered frames.
FPS = 240
STANCE = .56
ANKLE_Y = .145
HIP_Y = .96
KNEE_Y = .55
KNEE_FORWARD = .020
WALK_HIP_DROP = .090
# The pelvis rises over the weight-bearing portion of each step. A 4 cm
# mid-stance lift straightens the supporting leg through the IK solve while
# preserving the bend in the recovering (swing) leg.
WALK_HIP_RISE = .040
WALK_SWING_CLEARANCE = .088
# Distribute the walking lean across pelvis and chest so the coat silhouette
# advances with the shoulders, while the IK keeps the feet on their targets.
WALK_PELVIS_PITCH = math.radians(2)
WALK_CHEST_PITCH = math.radians(7)
WALK_HEAD_PITCH = math.radians(1.5)
DETECTIVE_ARM_LENGTH = 1.12
DETECTIVE_SLEEVE_WIDTH = 1.12
DETECTIVE_CHEST_PITCH = math.radians(13)
DETECTIVE_HEAD_PITCH = math.radians(8)


def sleeve_inset(y, role):
    # Move the arm chain and the tailoring together. The shoulder socket is
    # inside the sleeve crown, the elbow nearer the ribs than the wrist.
    base = {'detective':.028, 'witness':.052, 'scientist':.044, 'security':.029}[role]
    return base + .008*math.exp(-((y-1.12)/.11)**2) - .008*smoothstep((y-1.21)/.14)


def arm_point(point, role):
    x, y, z = point
    if x:
        x -= math.copysign(sleeve_inset(y, role), x)
    return x, 1.35+(y-1.35)*DETECTIVE_ARM_LENGTH if role == 'detective' else y, z


def glove_point(point, role):
    # Move the whole glove with the wrist; stretching fingers would also
    # change the carefully fitted hand-under-chin contact in Talk.
    x, y, z = point
    wrist_shift = (.923-1.35)*(DETECTIVE_ARM_LENGTH-1) if role == 'detective' else 0
    return (x-math.copysign(sleeve_inset(.923,role),x), y+wrist_shift, z)


def material(name, color, metallic=0.0, rough=0.75, glow=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metallic
    if glow:
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = glow
    MAT[name] = mat


for name, color, metal, rough, glow in [
    ('navy', (.027, .058, .099), .05, .82, 0),
    ('blue', (.068, .14, .205), .12, .7, 0),
    ('cream', (.72, .69, .57), 0, .88, 0),
    ('paper', (.92, .87, .69), 0, .88, 0),
    ('amber', (.95, .39, .055), .15, .45, .25),
    ('cyan', (.07, .66, .74), .1, .4, .6),
    ('screen', (.012, .075, .11), .15, .42, .2),
    ('light', (.18, .82, .88), 0, .5, 2),
    ('brass', (.38, .22, .085), .55, .4, 0),
    ('wood', (.20, .105, .065), 0, .85, 0),
    ('floor', (.037, .050, .073), .10, .72, 0),
    ('seam', (.022, .029, .042), 0, .95, 0),
    ('coat-noir', (.034, .042, .055), .02, .78, 0),
    ('wear', (.070, .081, .093), .15, .62, 0),
    ('white', (.87, .91, .87), 0, .7, 0),
    ('ink', (.016, .027, .042), 0, .9, 0),
    ('skin-warm', (.62, .34, .20), 0, .9, 0),
    ('skin-peach', (.84, .52, .36), 0, .9, 0),
    ('skin-olive', (.56, .40, .24), 0, .9, 0),
    ('skin-pale', (.77, .65, .52), 0, .9, 0),
    ('hair-dark', (.028, .019, .031), 0, .93, 0),
    ('hair-brown', (.16, .074, .033), 0, .9, 0),
    ('hair-silver', (.51, .61, .63), .05, .85, 0),
    ('lip', (.31, .105, .074), 0, .9, 0),
    ('plant', (.07, .23, .19), 0, .9, 0),
    ('wine', (.24, .054, .073), 0, .8, 0),
]:
    material(name, color, metal, rough, glow)


def xyz(p):
    # Author in the runtime's right-handed Y-up space. Blender is Z-up.
    return (p[0], -p[2], p[1])


def new_scene(name):
    global CURRENT, PARTS
    scene = bpy.data.scenes.new(name)
    bpy.context.window.scene = scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    CURRENT = bpy.data.collections.new(name + '_LIBRARY')
    scene.collection.children.link(CURRENT)
    PARTS = []
    return scene


def finish(obj, name, mat, bone=None, bevel=0):
    obj.name = name
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    CURRENT.objects.link(obj)
    obj.data.materials.append(MAT[mat])
    if obj.type == 'MESH':
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if bevel:
            mod = obj.modifiers.new('Crafted edges', 'BEVEL')
            mod.width = bevel
            mod.segments = 1
            bpy.ops.object.modifier_apply(modifier=mod.name)
        if bone:
            group = obj.vertex_groups.new(name=bone)
            group.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    PARTS.append(obj)
    return obj


def box(name, p, size, mat='navy', bevel=.025, bone=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(p))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    return finish(obj, name, mat, bone, bevel)


def ellipsoid(name, p, size, mat, bone=None, segments=16, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=xyz(p))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    finish(obj, name, mat, bone)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def rod(name, a, b, radius, mat='brass', bone=None, tip=None, vertices=12):
    av, bv = Vector(xyz(a)), Vector(xyz(b))
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=radius if tip is None else tip,
                                   depth=(bv-av).length, location=(av+bv)*.5)
    obj = bpy.context.object
    obj.rotation_euler = (bv-av).to_track_quat('Z', 'Y').to_euler()
    return finish(obj, name, mat, bone)


def panel(name, verts, faces, mat, bone=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([xyz(p) for p in verts], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    CURRENT.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    return finish(obj, name, mat, bone)


def text(name, label, p, size=.18, mat='cream'):
    bpy.ops.object.text_add(location=xyz(p))
    obj = bpy.context.object
    obj.data.body = label
    obj.data.size = size
    obj.data.extrude = .001
    obj.data.align_x = 'CENTER'
    obj.rotation_euler = (math.pi/2, 0, 0)
    finish(obj, name, mat)
    bpy.ops.object.convert(target='MESH')
    return obj


def join_meshes(name):
    bpy.ops.object.select_all(action='DESELECT')
    meshes = [o for o in PARTS if o.type == 'MESH']
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return obj


def collider(items, name, x, z, width, depth):
    items.append({'id': name, 'min': [round(x-width/2, 3), round(z-depth/2, 3)],
                  'max': [round(x+width/2, 3), round(z+depth/2, 3)]})


def monitor(x, y, z, label='TERMINAL'):
    box('Monitor plinth', (x, y+.03, z), (.5, .06, .28), 'blue')
    rod('Monitor neck', (x, y, z), (x, y+.34, z), .045)
    box('Monitor frame', (x, y+.52, z), (.91, .55, .12), 'navy', .045)
    box('Luminous display', (x, y+.52, z+.068), (.80, .43, .013), 'screen', .012)
    for j in range(4):
        box('Display trace', (x-.06+j*.03, y+.65-j*.08, z+.079), (.56-j*.08, .013, .008), 'cyan', .002)
    box('Status cursor', (x-.29, y+.65, z+.08), (.032, .028, .008), 'amber', .003)


def desk(x, z, kind='desk'):
    box(kind+' rounded top', (x, .84, z), (2.55, .13, 1.04), 'cream', .075)
    for side in (-1, 1):
        box(kind+' pedestal', (x+side*.87, .395, z), (.55, .79, .80), 'navy', .045)
        for j in range(3):
            box('Drawer face', (x+side*.87, .19+j*.23, z+.409), (.44, .19, .022), 'blue', .015)
            box('Drawer pull', (x+side*.87, .2+j*.23, z+.429), (.18, .025, .03), 'brass', .006)
    monitor(x-.30, .91, z-.15)
    box('Keyboard', (x-.3, .938, z+.26), (.64, .045, .23), 'blue', .02)
    for j in range(3):
        box('Keyboard rows', (x-.3, .965, z+.20+j*.058), (.54, .009, .022), 'cream', .001)
    rod('Ceramic cup', (x+.83, .91, z+.24), (x+.83, 1.07, z+.24), .075, 'amber', tip=.085)
    for i in range(3):
        obj = box('Case files', (x+.62, .925+i*.026, z-.18), (.37, .024, .42), 'paper', .005)
        obj.rotation_euler.z = .12*i


def plant(x, z, scale=1):
    rod('Planter', (x, 0, z), (x, .48*scale, z), .28*scale, 'cream', tip=.36*scale)
    for i in range(7):
        angle = i*2.399
        top = (x+math.sin(angle)*.36*scale, (.88+(i%3)*.16)*scale, z+math.cos(angle)*.28*scale)
        rod('Stem', (x, .4*scale, z), top, .017*scale, 'brass', vertices=6)
        leaf = ellipsoid('Sculptural leaf', top, (.14*scale, .32*scale, .07*scale), 'plant', segments=8, rings=4)
        leaf.rotation_euler.y = math.sin(angle)*.55


def evidence_marker(x,z,number=1,y=0):
    # Numbered survey markers identify stations, never unrevealed case answers.
    panel('Folded survey marker',[(x-.105,y+.012,z-.065),(x+.105,y+.012,z-.065),(x+.105,y+.215,z),(x-.105,y+.215,z),
                                 (x-.105,y+.012,z+.09),(x+.105,y+.012,z+.09)],
          [(0,1,2,3),(3,2,5,4),(0,4,5,1)],'amber')
    text('Survey station number',str(number),(x,y+.075,z+.071),.10,'ink')


def field_case(x,z,y=.97):
    box('Forensics case shell',(x,y+.105,z),(.52,.20,.35),'ink',.035)
    box('Forensics case lid',(x,y+.215,z),(.54,.035,.37),'navy',.012)
    for side in (-1,1):
        box('Case corner guard',(x+side*.244,y+.105,z+.168),(.026,.16,.024),'brass',.006)
        box('Case latch',(x+side*.155,y+.195,z+.185),(.045,.06,.016),'brass',.005)
    for dx in (-.085,.085):
        rod('Case handle riser',(x+dx,y+.12,z+.2),(x+dx,y+.12,z+.27),.014,'ink')
    rod('Case handle',(x-.085,y+.12,z+.27),(x+.085,y+.12,z+.27),.016,'ink')
    box('Case label',(x,y+.237,z),(.15,.005,.095),'paper',.003)


def evidence_envelope(x,z,y=.978,angle=0):
    envelope=box('Sealed evidence envelope',(x,y,z),(.33,.012,.245),'paper',.003)
    envelope.rotation_euler.z=angle
    box('Envelope red seal',(x,y+.009,z-.09),(.32,.004,.025),'wine',.001)
    box('Evidence custody label',(x+.025,y+.009,z+.026),(.20,.004,.10),'cream',.001)
    for row in range(3):
        box('Custody writing',(x+.025,y+.012,z+.01+row*.021),(.14-row*.017,.001,.003),'ink',0)


def investigation_board(x,y,z,width=2.7):
    box('Investigation board frame',(x,y,z),(width,1.55,.12),'wood',.025)
    box('Cork board surface',(x,y,z+.071),(width-.11,1.43,.025),'cream',.01)
    pins=[(-.88,.34),(-.05,.43),(.78,.21),(-.55,-.28),(.48,-.31)]
    for i,(dx,dy) in enumerate(pins):
        px,py=x+dx,y+dy
        box('Pinned case file',(px,py,z+.094),(.38,.37,.014),'paper',.002)
        box('Document photo',(px-.075,py+.04,z+.104),(.15,.17,.007),'blue',0)
        ellipsoid('Anonymous photo silhouette',(px-.075,py+.064,z+.11),(.035,.040,.005),'ink',segments=8,rings=4)
        box('Photo shoulders',(px-.075,py+.010,z+.110),(.085,.044,.004),'ink',.005)
        for row in range(4):
            box('File text rule',(px+.095,py+.065-row*.040,z+.106),(.12-row%2*.024,.009,.004),'wood',0)
        ellipsoid('Red board pin',(px,py+.155,z+.116),(.015,.015,.014),'wine',segments=8,rings=4)
    for a,b in [(0,1),(1,2),(0,3),(3,4),(4,2),(1,4)]:
        rod('Red investigation thread',(x+pins[a][0],y+pins[a][1]+.155,z+.129),
            (x+pins[b][0],y+pins[b][1]+.155,z+.129),.004,'wine',vertices=6)
    text('Board heading','CASE REVIEW / OPEN FILE',(x,y+.61,z+.100),.093,'ink')


def blind_window(x,z):
    box('Window outer frame',(x,2.03,z),(2.63,1.72,.12),'wood',.015)
    box('Night window glass',(x,2.03,z+.072),(2.48,1.57,.014),'screen',.002)
    for column in (-1,0,1):
        box('Distant city silhouette',(x+column*.65,1.84,z+.083),(.40,.65+abs(column)*.17,.009),'navy',0)
    for row in range(11):
        slat=box('Venetian blind slat',(x,1.31+row*.142,z+.112),(2.52,.062,.085),'navy',.004)
        slat.rotation_euler.x=.38
    for dx in (-.90,.90):
        rod('Blind suspension cord',(x+dx,1.28,z+.161),(x+dx,2.78,z+.161),.004,'brass',vertices=6)
    box('Deep window sill',(x,1.20,z+.13),(2.77,.07,.26),'wood',.012)


def barrier(x,z,length=1.0):
    for side in (-1,1):
        rod('Scene cordon base',(x+side*length/2,0,z),(x+side*length/2,.045,z),.13,'ink')
        rod('Scene cordon post',(x+side*length/2,.04,z),(x+side*length/2,.91,z),.022,'brass')
    box('Scene cordon tape',(x,.79,z),(length,.085,.012),'amber',.002)
    for step in range(max(1,int(length/.18))):
        stripe=box('Cordon dark stripe',(x-length/2+.08+step*.18,.79,z+.009),(.055,.083,.008),'ink',0)
        stripe.rotation_euler.y=.35


def evidence_table(x, z, scene_id):
    box('Evidence island', (x, .42, z), (1.7, .84, 1.0), 'blue', .07)
    box('Evidence stone', (x, .90, z), (1.92, .13, 1.17), 'cream', .06)
    box('Forensic inspection mat',(x, .978,z), (1.62,.018,.88),'navy',.008)
    # Scene-specific public props replace the repeated anonymous gold sphere.
    if scene_id=='datacenter':
        box('Damaged drive casing',(x-.16,1.012,z-.10),(.30,.045,.22),'ink',.008)
        box('Exposed drive board',(x-.16,1.041,z-.10),(.24,.009,.17),'blue',.003)
        for i in range(4):
            box('Board contact',(x-.245+i*.047,1.047,z-.035),(.025,.004,.034),'brass',0)
        evidence_envelope(x+.44,z-.18)
    elif scene_id=='laboratory':
        box('Sample slide rack',(x+.37,1.005,z-.12),(.31,.035,.23),'cream',.006)
        for i in range(3):
            box('Labelled glass slide',(x+.275+i*.087,1.03,z-.12),(.063,.009,.18),'blue',.002)
        evidence_envelope(x+.42,z+.24)
    elif scene_id=='lobby':
        box('Visitor log',(x-.25,1.007,z-.05),(.42,.045,.32),'wood',.008)
        box('Open visitor page',(x-.25,1.034,z-.05),(.38,.008,.28),'paper',.002)
        for i in range(4):
            box('Log writing',(x-.25,1.04,z-.12+i*.048),(.28,.002,.004),'ink',0)
        evidence_envelope(x+.36,z-.14)
    elif scene_id=='balcony':
        field_case(x-.34,z-.10)
        evidence_envelope(x+.34,z-.12)
    else:
        field_case(x-.35,z-.1)
        evidence_envelope(x+.36,z-.1)
    evidence_marker(x+.62,z+.26,1,y=.98)
    # A metric scale is a modelling detail, not a puzzle clue.
    box('Forensic metric scale',(x-.28,1.003,z+.30),(.62,.008,.065),'paper',.001)
    for i in range(13):
        box('Scale tick',(x-.565+i*.047,1.008,z+.30),(.008,.001,.04 if i%2 else .025),'ink',0)
    for dx in (-.55, .55):
        box('Island light', (x+dx, .74, z+.512), (.24, .025, .016), 'cyan', .003)


def room_shell(scene_id, colliders):
    box('Floor foundation', (0, -.11, 0), (12, .22, 10), 'floor', .015)
    for x in range(-5, 6, 2):
        box('Floor inlay x', (x, .001, 0), (.014, .002, 9.8), 'seam', 0)
    for z in range(-4, 5, 2):
        box('Floor inlay z', (0, .001, z), (11.8, .002, .014), 'seam', 0)
    if scene_id == 'balcony':
        for x in (-5.86, 5.86):
            box('Parapet', (x, .39, 0), (.28, .78, 10), 'navy')
            rod('Handrail', (x, 1.16, -4.85), (x, 1.16, 4.85), .045)
            collider(colliders, 'side-parapet-'+str(x), x, 0, .28, 10)
        for x in (-3.37, 3.37):
            box('Rear parapet', (x, .39, -4.86), (5.26, .78, .28), 'navy')
            rod('Rear rail', (x-2.53, 1.16, -4.86), (x+2.53, 1.16, -4.86), .045)
            collider(colliders, 'rear-parapet-'+str(x), x, -4.86, 5.26, .28)
        for x in [-5.1, -4.1, -3.1, -2.1, 2.1, 3.1, 4.1, 5.1]:
            rod('Rail upright', (x, .65, -4.86), (x, 1.16, -4.86), .032)
    else:
        for x in (-5.86, 5.86):
            box('Cutaway side wall', (x, .75, 0), (.28, 1.5, 10), 'navy')
            box('Side cap', (x, 1.51, 0), (.28, .07, 10), 'brass', .012)
            collider(colliders, 'side-wall-'+str(x), x, 0, .28, 10)
        for x in (-3.37, 3.37):
            box('Back wall', (x, 1.65, -4.86), (5.26, 3.3, .28), 'blue')
            box('Architectural accent band', (x, 2.75, -4.7), (5.05, .16, .08), 'brass' if scene_id in ('office','lobby') else 'navy')
            collider(colliders, 'rear-wall-'+str(x), x, -4.67, 5.26, .66)
        for x in (-5.66, -3.9, -2.2, 2.2, 3.9, 5.66):
            box('Wall pilaster', (x, 1.64, -4.66), (.11, 3.22, .12), 'navy', .012)
            box('Pilaster insert', (x, 2.08, -4.58), (.026, .64, .022), 'amber', .004)
    for x in (-.82, .82):
        box('Portal jamb', (x, 1.35, -4.84), (.12, 2.7, .3), 'cream')
        box('Portal strip', (x, 1.37, -4.672), (.035, 2.4, .012), 'light', .004)
        collider(colliders, 'portal-jamb-'+str(x), x, -4.84, .12, .3)
    box('Portal lintel', (0, 2.70, -4.84), (1.76, .16, .3), 'cream')
    text('Exit sign', 'ACCESS / 2157', (0, 2.91, -4.67), .11, 'cyan')
    for x in (-1.05, 1.05):
        for z in (-3.9, -2.9, -1.9):
            box('Wayfinding inset', (x, .003, z), (.045, .006, .33), 'cyan', .004)


def make_room(scene_id):
    scene = new_scene('Scene_'+scene_id)
    colliders = []
    room_shell(scene_id, colliders)
    layouts = {
        'office':((-3.1,-2.6),(3.75,-2.85)),
        'datacenter':((-3.65,-2.5),(3.1,-.7)),
        'lobby':((-2.7,-3.1),(3.3,-2.8)),
        'laboratory':((-3.2,-2.7),(3.2,-1.8)),
        'balcony':((-3.1,-2.75),(2.85,-2.9)),
    }
    (wx,wz),(ex,ez) = layouts[scene_id]
    desk(wx, wz, 'Investigation console')
    collider(colliders, 'workstation', wx, wz, 2.65, 1.14)
    evidence_table(ex, ez, scene_id)
    collider(colliders, 'evidence-island', ex, ez, 2.02, 1.27)
    # Small physical seams/wear are intentional close-up details, not another download.
    for i in range(9):
        x = -4.5 + (i*1.73)%9
        z = -3.8 + (i*2.11)%7.5
        box('Worn floor seam', (x,.004,z), (.08+(i%3)*.05,.003,.008), 'wear', 0)
    if scene_id == 'office':
        text('Room title', 'DETECTIVE BUREAU / 07', (-3.4, 2.85, -4.59), .17)
        investigation_board(3.5,1.98,-4.58,3.05)
        blind_window(-3.30,-4.56)
        for j in range(3):
            box('Bookcase shelf', (-5.12, .36+j*.63, .65), (.95, .08, 2.05), 'wood')
            for i in range(7):
                box('Archive volume', (-5.14, .6+j*.63, -.18+i*.26), (.51, .39+(i%2)*.08, .19), ['cream', 'blue', 'wine'][i%3], .008)
        collider(colliders, 'archive-shelf', -5.1, .65, 1.07, 2.15)
        box('Waiting sofa', (4.8, .43, .65), (1.25, .72, 2.4), 'navy', .16)
        box('Sofa back', (5.27, .85, .65), (.32, .82, 2.4), 'blue', .12)
        for z in (-.17, .63, 1.43):
            box('Sofa cushion', (4.61, .79, z), (.93, .19, .72), 'cream', .09)
        collider(colliders, 'waiting-sofa', 4.8, .65, 1.35, 2.5)
        rod('Desk lamp base',(wx-.82,.94,wz),(wx-.82,1.06,wz),.12,'brass')
        rod('Desk lamp stem',(wx-.82,1.05,wz),(wx-.67,1.55,wz),.028,'brass')
        rod('Desk lamp shade',(wx-.67,1.47,wz),(wx-.67,1.61,wz),.18,'amber',tip=.095)
        for i in range(3):
            box('Open case file',(wx+.62+i*.035,.926+i*.007,wz+.16),(.38,.006,.24),'paper',.004)
    elif scene_id == 'datacenter':
        text('Room title', 'NEON BLOOD / DATA VAULT', (-3.37, 2.85, -4.59), .15)
        for x in (-4.8, -3.48, 2.42, 3.74, 5.06):
            box('Server cabinet', (x, 1.15, -4.0), (1.06, 2.3, 1.1), 'navy', .05)
            for i in range(7):
                box('Rack unit', (x, .24+i*.28, -3.43), (.92, .21, .04), 'blue', .015)
                for k in range(5):
                    box('Rack vent', (x-.28+k*.12, .24+i*.28, -3.401), (.04, .08, .015), 'ink', .002)
                ellipsoid('Rack LED', (x+.36, .24+i*.28, -3.393), (.018, .018, .011), 'cyan' if i%3 else 'amber', segments=8, rings=4)
            box('Rack header', (x, 2.13, -3.43), (.82, .04, .025), 'cyan', .006)
            collider(colliders, 'server-'+str(x), x, -4, 1.16, 1.2)
        for x in (-5.05, 5.05):
            box('Cooling column', (x, .9, .85), (.9, 1.8, 1.15), 'cream', .075)
            for y in (.53, 1.2):
                rod('Cooling fan', (x, y, 1.405), (x, y, 1.46), .27, 'navy', vertices=20)
                for j in range(5):
                    angle = j*math.tau/5
                    rod('Fan spoke', (x, y, 1.47), (x+math.cos(angle)*.23, y+math.sin(angle)*.23, 1.47), .025, 'blue', vertices=6)
            collider(colliders, 'cooling-'+str(x), x, .85, 1, 1.3)
        # Public opening: EMP damage and scattered chips; no clue IDs or answer encoding.
        box('Damaged rack panel',(-3.48,1.06,-3.39),(.83,.24,.018),'ink',.015)
        for i in range(5):
            rod('EMP scorch',(-3.83+i*.12,.95,-3.37),(-3.79+i*.12,1.13,-3.37),.007,'wear',vertices=5)
        for i in range(6):
            chip = box('Scattered public chip',(ex-.5+i*.19,1.082,ez+math.sin(i*1.7)*.18),(.12,.014,.09),'brass' if i%2 else 'ink',.006)
            chip.rotation_euler.z = i*.57
        for x in (-3.0,3.0):
            box('Overhead cable tray',(x,3.05,-2.0),(.30,.10,4.4),'navy')
            for k in range(4):
                rod('Bundled cable',(x-.09+k*.06,3.01,-3.95),(x-.09+k*.06,3.01,.02),.013,'blue')
        box('Service panel',(-5.60,1.20,2.0),(.035,1.50,1.0),'blue',.015)
        barrier(-3.48,-3.29,.92)
        # This cordon sits in the existing server footprint.
        field_case(-4.85,2.42,y=0)
        collider(colliders,'forensics-transit-case',-4.85,2.42,.60,.50)
        for dx in (-.11,.11):
            rod('Portable worklight leg',(-4.68+dx,0,2.15),(-4.68,.62,2.15),.013,'ink')
        box('Portable worklight housing',(-4.68,.76,2.15),(.31,.24,.08),'ink',.015)
        box('Portable worklight face',(-4.68,.76,2.20),(.26,.18,.012),'paper',.004)
        collider(colliders,'portable-worklight',-4.68,2.15,.37,.28)

    elif scene_id == 'lobby':
        text('Room title', 'AUREOLE / SKY RESIDENCE', (-3.37, 2.85, -4.59), .15)
        for x in (-4.3, -2.9, 2.9, 4.3):
            box('Surveillance frame', (x, 1.98, -4.61), (1.17, .79, .12), 'navy')
            box('Surveillance feed', (x, 1.98, -4.535), (1.04, .64, .02), 'screen')
            for i in range(3):
                box('Camera feed building', (x-.32+i*.3, 1.89, -4.516), (.20, .25+i*.075, .012), 'blue', .004)
            box('Camera recording', (x+.4, 2.21, -4.51), (.04, .04, .01), 'amber', .008)
        for x in (-4.95, 4.95):
            box('Lounge seat', (x, .47, .62), (1.06, .5, 2.22), 'cream', .13)
            box('Lounge back', (x+(.38 if x>0 else -.38), .84, .62), (.29, .87, 2.22), 'blue', .11)
            for z in (-.38, 1.62):
                box('Lounge arm', (x, .76, z), (1.03, .19, .20), 'brass', .06)
            collider(colliders, 'lounge-'+str(x), x, .62, 1.16, 2.32)
        rod('Sculpture pedestal', (3.85, 0, 3.08), (3.85, .58, 3.08), .47, 'cream', vertices=20)
        for i in range(3):
            obj = ellipsoid('Abstract orbit', (3.85, .98+i*.29, 3.08), (.37-i*.06, .22, .16), 'brass')
            obj.rotation_euler.y = i*.7
        collider(colliders, 'orbit-sculpture', 3.85, 3.08, 1.05, 1.05)
        box('Lobby rug',(0,.006,.95),(3.4,.009,2.6),'wine',.02)
        for x in (-1.7,1.7):
            box('Rug edging',(x,.012,.95),(.035,.004,2.6),'brass',.005)
        # A pair of seized storage boxes makes the temporary search station legible.
        for i in range(2):
            box('Archive custody carton',(4.9,.18+i*.35,-2.57),(.62,.33,.47),'cream',.012)
            box('Carton seal',(4.9,.18+i*.35,-2.326),(.07,.31,.009),'wine',0)
            box('Carton label',(4.75,.20+i*.35,-2.32),(.18,.11,.01),'paper',.002)
        collider(colliders,'custody-cartons',4.9,-2.57,.72,.57)

    elif scene_id == 'laboratory':
        text('Room title', 'VOSS / PRIVATE RESEARCH', (-3.37, 2.85, -4.59), .15)
        for x in (-4.45, -2.85, 2.85, 4.45):
            box('Lab wall locker', (x, 1.98, -4.39), (1.4, 1.04, .57), 'cream')
            box('Locker inset', (x, 1.98, -4.092), (1.13, .81, .022), 'blue')
            box('Locker pull', (x+.4, 1.93, -4.06), (.03, .28, .025), 'brass', .004)
            collider(colliders, 'lab-locker-'+str(x), x, -4.39, 1.5, .67)
        for x in (-5.0, 5.0):
            box('Lab equipment base', (x, .47, .8), (1.04, .94, 1.83), 'blue', .07)
            box('Lab equipment top', (x, .98, .8), (1.13, .09, 1.94), 'paper')
            collider(colliders, 'lab-bench-'+str(x), x, .8, 1.23, 2.04)
            for j in range(3):
                z = .12+j*.6
                rod('Specimen foot', (x, 1.03, z), (x, 1.13, z), .21, 'navy')
                rod('Specimen capsule', (x, 1.13, z), (x, 1.55, z), .13, 'cyan', tip=.09, vertices=16)
                rod('Specimen cap', (x, 1.54, z), (x, 1.63, z), .14, 'brass')
                ellipsoid('Capsule glow', (x, 1.36, z+.118), (.053, .12, .025), 'light')
        rod('Microscope stand', (ex-.3,1.075,ez), (ex-.3,1.43,ez), .046, 'cream')
        rod('Microscope ocular', (ex-.3,1.43,ez), (ex-.1,1.54,ez+.1), .065, 'navy')
        box('Microscope stage', (ex-.3,1.16,ez+.15), (.25,.04,.25), 'navy')
        box('Suspended lab luminaire',(0,3.08,-1.8),(2.6,.12,.34),'navy',.025)
        box('Lab light diffuser',(0,3.011,-1.8),(2.35,.008,.27),'light',.008)
        for i in range(3):
            evidence_envelope(-5.0,.13+i*.51,y=1.04)
        box('Glove dispenser',(5.0,1.115,1.39),(.44,.17,.26),'paper',.014)
        box('Glove dispenser opening',(5.0,1.206,1.39),(.24,.012,.09),'ink',.025)

    else:
        text('Room title', 'AUREOLE / ROOF GARDEN', (-3.35, .52, -4.695), .15)
        for x in (-4.75, 4.75):
            for z in (.05, 2.45):
                box('Roof raised planter', (x, .32, z), (1.43, .64, 1.85), 'navy', .09)
                box('Roof soil', (x, .655, z), (1.22, .05, 1.64), 'wood')
                for k in range(3):
                    ellipsoid('Topiary', (x, .86, z-.49+k*.48), (.49, .30+(k%2)*.19, .34), 'plant', segments=12, rings=6)
                collider(colliders, 'roof-planter-'+str(x)+'-'+str(z), x, z, 1.55, 1.95)
        for x in (-3.0, 3.0):
            rod('Weather mast', (x, 0, -4.24), (x, 2.85, -4.24), .045, 'brass')
            ellipsoid('Weather lantern', (x, 2.55, -4.24), (.16, .27, .16), 'amber')
            collider(colliders, 'weather-mast-'+str(x), x, -4.24, .42, .42)
        for x in (-2.9, 2.9):
            box('Deck inlay', (x, .003, .4), (.07, .006, 7.3), 'brass', .006)
        for i in range(3):
            box('Wet deck sheen',(-2.2+i*2,.006,1.7-i*.8),(1.4,.006,.3+i*.07),'blue',.06)
        # A packed field station and survey light distinguish this from an indoor desk.
        barrier(4.05,-3.6,1.05)
        collider(colliders,'roof-cordon',4.05,-3.6,1.34,.30)
        field_case(-4.3,-2.38,y=0)
        collider(colliders,'roof-field-case',-4.3,-2.38,.64,.52)

    if scene_id != 'balcony':
        for x in (-4.8, 4.8):
            plant(x, 3.6, .95)
            collider(colliders, 'plant-'+str(x), x, 3.6, 1.25, 1.25)
    obj = join_meshes(scene_id+'_architecture')
    export(scene_id)
    return scene, obj, {
        'file': scene_id+'.glb', 'spawn': [0, 0, 3], 'colliders': colliders,
        'doors': [{'id': 'exit', 'position': [0, 0, -4.65], 'width': 1.6}],
        'hotspots': [{'id':'workstation','position':[wx,0,round(wz+1.05,3)],'radius':1.15,'focusPosition':[wx,1.34,wz]},
                     {'id':'evidence','position':[ex,0,round(ez+1.10,3)],'radius':1.15,'focusPosition':[ex,1.075,ez]}],
        'npcs': [{'role':'witness','position':[-1.8 if scene_id=='datacenter' else -2.1,0,.25],'rotationY':.25},
                 {'role':'security','position':[2.0,0,1.8 if scene_id=='datacenter' else 1.35],'rotationY':-.35},
                 {'role':'scientist','position':[1.35 if scene_id=='balcony' else 1.85 if scene_id in ('datacenter','laboratory') else 1.8,0,-2.25],'rotationY':-.25}],
    }


def export(name, armature=False):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in CURRENT.objects:
        if obj.type in {'MESH', 'ARMATURE'}:
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / (name+'.glb')), export_format='GLB', use_selection=True, use_active_scene=True,
        export_yup=True, export_animations=armature, export_animation_mode='ACTIVE_ACTIONS',
        export_nla_strips_merged_animation_name='Idle', export_skins=True,
        export_cameras=False, export_lights=False, export_materials='EXPORT',
        export_force_sampling=True, export_frame_range=False,
    )


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t*t*t*(10+t*(-15+6*t))


def septic_segment(start, end, start_velocity, end_velocity, t):
    """C3 stage easing for baked gait keys and skin-deformed sole motion."""
    t = max(0.0, min(1.0, t))
    t2, t3 = t*t, t*t*t
    t4 = t2*t2
    t5 = t3*t2
    t6 = t3*t3
    t7 = t3*t4
    h00 = 1 - 35*t4 + 84*t5 - 70*t6 + 20*t7
    h10 = t - 20*t4 + 45*t5 - 36*t6 + 10*t7
    h01 = 35*t4 - 84*t5 + 70*t6 - 20*t7
    h11 = -15*t4 + 39*t5 - 34*t6 + 10*t7
    return start*h00 + start_velocity*h10 + end*h01 + end_velocity*h11


def make_character(role):
    scene = new_scene('Character_'+role)
    build_cast_member(globals(),role)
    mesh = join_meshes(role+'_skinned_mesh')
    paint_occlusion(mesh)
    rig = make_rig(role, mesh)
    make_animations(rig)
    scene.frame_set(0)
    # NLA tracks deliberately preserve the public animation names across all four models.
    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=str(OUT/(role+'.glb')), export_format='GLB', use_selection=True, use_active_scene=True,
        export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_animations=True, export_animation_mode='NLA_TRACKS',
        export_skins=True, export_force_sampling=True, export_frame_range=False,
        export_cameras=False, export_lights=False)
    pack_paint(OUT/(role+'.glb'))
    return scene, mesh, rig


def make_rig(role, mesh):
    armature = bpy.data.armatures.new(role+'_skeleton')
    rig = bpy.data.objects.new(role+'_rig', armature)
    CURRENT.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    def bone(name, a, b, parent=None):
        item = armature.edit_bones.new(name)
        item.head, item.tail = xyz(a), xyz(b)
        if parent:
            item.parent = armature.edit_bones[parent]
        return item
    bone('Root',(0,0,0),(0,.15,0))
    bone('Hips',(0,.96,0),(0,1.08,0),'Root')
    bone('Spine',(0,1.05,0),(0,1.4,0),'Hips')
    # Retain the original Spine pivot and leg hierarchy. The upper torso,
    # shoulder girdle and neck now articulate independently above that base.
    bone('Chest',(0,1.20,0),(0,1.395,0),'Spine')
    bone('Neck',(0,1.375,0),(0,1.46,0),'Chest')
    bone('Head',(0,1.4,0),(0,1.73,0),'Neck')
    bone('Jaw',(0,1.55,.009),(0,1.492,.085),'Head')
    bone('Eyelids',(0,1.598,.088),(0,1.617,.088),'Head')
    if role == 'detective':
        # The dark upper lid keeps its thickness across the entire blink.
        bone('UpperLids',(0,1.604,.09),(0,1.615,.09),'Head')
    for side,suffix in [(-1,'L'),(1,'R')]:
        if role == 'detective':
            # The iris and its catchlight travel inside the closing aperture.
            # Upright controls use the same local axes on both sides.
            for label, x, y, z, parent in [
                ('Iris', .0325, 1.598, .086, 'Eyelids'),
                ('Brow', .034, 1.617, .091, 'Head'),
                ('LipCorner', .022, 1.528, .095, 'Head'),
            ]:
                bone(label+'.'+suffix,(side*x,y,z),(side*x,y+.009,z),parent)
        bone('Clavicle.'+suffix,(side*.035,1.36,0),arm_point((side*.24,1.35,0),role),'Chest')
        bone('UpperArm.'+suffix,arm_point((side*.24,1.35,0),role),arm_point((side*.308,1.11,.012),role),'Clavicle.'+suffix)
        bone('Forearm.'+suffix,arm_point((side*.308,1.11,.012),role),arm_point((side*.327,.923,.047),role),'UpperArm.'+suffix)
        if role == 'detective':
            bone('Elbow.'+suffix,arm_point((side*.308,1.11,.012),role),arm_point((side*.314,1.05,.023),role),'UpperArm.'+suffix)
        bone('Hand.'+suffix,glove_point((side*.327,.923,.047),role),glove_point((side*.332,.83,.06),role),'Forearm.'+suffix)
        if role == 'detective':
            # Upright local Z rotation closes the four fingers into the palm.
            x,y,z = glove_point((side*.327,.923,.047),role)
            bone('Fingers.'+suffix,(x,y-.074,z+.012),(x,y-.048,z+.012),'Hand.'+suffix)
        bone('Thigh.'+suffix,(side*.112,HIP_Y,0),(side*.112,KNEE_Y,KNEE_FORWARD),'Hips')
        shin = bone('Shin.'+suffix,(side*.112,KNEE_Y,KNEE_FORWARD),(side*.112,ANKLE_Y,0),'Thigh.'+suffix)
        shin.use_connect = True
        foot = bone('Foot.'+suffix,(side*.112,ANKLE_Y,0),(side*.112,.07,.17),'Shin.'+suffix)
        foot.use_connect = True
        bone('Coat.'+suffix,(side*.11,1.04,0),(side*.13,.65,0),'Hips')
        if role in ('detective','scientist'):
            bone('CoatTip.'+suffix,(side*.125,.835,0),(side*.14,.62,0),'Coat.'+suffix)
    if role == 'detective':
        bone('Scarf',(0,1.354,.153),(0,1.235,.151),'Chest')
    bpy.ops.object.mode_set(mode='OBJECT')

    # Redistribute the real joined surface, including procedural seams and
    # accessories, rather than exporting extra joints with no skin influence.
    # Existing leg, foot and elbow weights remain untouched.
    groups = {group.name:group for group in mesh.vertex_groups}
    new_names = ['Chest','Neck','Clavicle.L','Clavicle.R']
    if role in ('detective','scientist'): new_names += ['CoatTip.L','CoatTip.R']
    if role == 'detective': new_names.append('Scarf')
    for name in new_names:
        groups[name] = mesh.vertex_groups.new(name=name)
    group_names = {group.index:group.name for group in mesh.vertex_groups}
    amber_vertices = set()
    if role == 'detective':
        for polygon in mesh.data.polygons:
            if mesh.data.materials[polygon.material_index].name == 'amber':
                amber_vertices.update(polygon.vertices)
    for vertex in mesh.data.vertices:
        weights = {group_names[item.group]:item.weight for item in vertex.groups}
        original = dict(weights)
        point = mesh.matrix_world @ vertex.co
        x, height, forward = point.x, point.z, -point.y
        suffix = 'L' if x < 0 else 'R'
        if 'Spine' in weights:
            spine_weight = weights.pop('Spine')
            chest_share = smoothstep((height-1.14)/.20)
            shoulder_share = .85*smoothstep((abs(x)-.14)/.10)*smoothstep((height-1.27)/.10)
            weights['Spine'] = spine_weight*(1-chest_share)
            weights['Chest'] = spine_weight*chest_share*(1-shoulder_share)
            weights['Clavicle.'+suffix] = spine_weight*chest_share*shoulder_share
            if vertex.index in amber_vertices and abs(x)<.065 and forward>.12:
                # Keep the knot attached while the draped end can follow the
                # chest with a delayed flex, rather than moving as one slab.
                scarf_share = smoothstep((1.352-height)/.10)
                weights['Scarf'] = spine_weight*scarf_share
                for name in ('Spine','Chest','Clavicle.'+suffix):
                    weights[name] *= 1-scarf_share
        upper = 'UpperArm.'+suffix
        if upper in weights:
            shoulder_share = .24*smoothstep((height-1.28)/.10)
            amount = weights[upper]*shoulder_share
            weights[upper] -= amount
            weights['Clavicle.'+suffix] = weights.get('Clavicle.'+suffix,0)+amount
        if 'Head' in weights and height<1.47 and abs(x)<.075:
            neck_share = 1-smoothstep((height-1.39)/.08)
            amount = weights['Head']*neck_share
            weights['Head'] -= amount
            weights['Neck'] = amount
        coat = 'Coat.'+suffix
        if 'CoatTip.'+suffix in groups and coat in weights:
            tip_share = smoothstep((.88-height)/.17)
            amount = weights[coat]*tip_share
            weights[coat] -= amount
            weights['CoatTip.'+suffix] = amount
        # glTF's portable skin path uses four normalized influences. Any
        # negligible seam contribution is dropped before export, not by the
        # exporter independently on neighboring vertices.
        weights = dict(sorted(((name,weight) for name,weight in weights.items() if weight>1e-6),
                              key=lambda item:item[1],reverse=True)[:4])
        total = sum(weights.values())
        for name in original:
            groups[name].remove([vertex.index])
        for name,weight in weights.items():
            groups[name].add([vertex.index],weight/total,'REPLACE')
    mesh.parent = rig
    mod = mesh.modifiers.new('Original character skin', 'ARMATURE')
    mod.object = rig
    rig.show_in_front = True
    for item in rig.pose.bones:
        item.rotation_mode = 'XYZ'
    return rig


def walk_target(phase):
    stride = WALK_SPEED*WALK_DURATION
    if phase <= STANCE:
        return stride*(STANCE/2-phase), 0
    u = (phase-STANCE)/(1-STANCE)
    # Bend -> stride -> recovery are overlapping movements, not three stops.
    # Share non-zero tangents at the internal boundaries so the foot keeps
    # travelling forward as the knee loads and unfolds. Endpoint derivatives
    # match the planted foot; acceleration and jerk are zero at every join.
    start_z = -stride*STANCE/2
    end_z = stride*STANCE/2
    contact_velocity = -stride*(1-STANCE)
    if u <= .22:
        z = septic_segment(start_z, -.235, contact_velocity*.22, 1.15*.22, u/.22)
    elif u <= .72:
        z = septic_segment(-.235, .19, 1.15*.50, .75*.50, (u-.22)/.50)
    else:
        z = septic_segment(.19, end_z, .75*.28, contact_velocity*.28, (u-.72)/.28)

    # Clearance is a single envelope, independent of the support-leg pelvis
    # lift. Adding and clamping those two curves created a second vertical
    # acceleration and an abrupt plateau during the original knee bend.
    if u <= .22:
        lift = septic_segment(0, WALK_SWING_CLEARANCE, 0, 0, u/.22)
    elif u <= .36:
        lift = septic_segment(WALK_SWING_CLEARANCE, .078, 0, 0, (u-.22)/.14)
    elif u <= .55:
        lift = .078
    else:
        lift = septic_segment(.078, 0, 0, 0, (u-.55)/.45)
    return z, lift


def foot_pitch(phase):
    # Heel contact, flat mid-stance, toe-off, then a low relaxed recovery.
    if phase <= .10:
        return .16 * (1-smoothstep(phase/.10))
    if phase <= .40:
        return 0
    if phase <= STANCE:
        return -.21 * smoothstep((phase-.40)/(STANCE-.40))
    u = (phase-STANCE)/(1-STANCE)
    # Keep the toe-off roll through the initial knee-loading stage. This
    # prevents the lifted foot's contact edge from drifting backward while
    # the ankle is intentionally held close to its take-off position.
    if u <= .22:
        return -.21
    if u <= .55:
        return -.21 * (1-smoothstep((u-.22)/.33))
    return .16 * smoothstep((u-.55)/.45)


def stance_support_rise(phase, amplitude=WALK_HIP_RISE):
    """Return a smooth pelvis lift from the two alternating support legs."""
    def bump(cycle):
        # Hold the lift through the middle support window, then settle before
        # toe-off so the authored IK reach remains available for the next step.
        # A wider C3 rise absorbs the load over several frames instead of
        # making the pelvis snap upward as the other foot leaves the floor.
        rise_start = .08
        rise_end = .20
        plateau_end = .34
        support_end = .48
        if cycle <= rise_start:
            return 0.0
        if cycle <= rise_end:
            return septic_segment(0, 1, 0, 0, (cycle - rise_start) / (rise_end - rise_start))
        if cycle <= plateau_end:
            return 1.0
        if cycle > support_end:
            return 0.0
        return septic_segment(1, 0, 0, 0, (cycle - plateau_end) / (support_end - plateau_end))

    left = bump(phase % 1.0)
    right = bump((phase + .5) % 1.0)
    # An even-power norm is a smooth maximum that remains exactly zero when
    # both support curves are zero, avoiding a seam step at phase 0/1.
    return amplitude * (left**6 + right**6) ** (1/6)


def solve_leg(rig, side, suffix, phase):
    z, lift = walk_target(phase)
    pitch = foot_pitch(phase)
    roll = Matrix.Rotation(-pitch, 4, 'X')
    edge = -.0695 if pitch >= 0 else .1835
    contact = roll @ Vector(xyz((0,-ANKLE_Y,edge)))
    thigh, shin, foot = [rig.pose.bones[name+'.'+suffix] for name in ('Thigh','Shin','Foot')]
    hips = rig.pose.bones['Hips']
    hip = hips.matrix @ hips.bone.matrix_local.inverted() @ thigh.bone.head_local
    # The lowest heel/toe edge remains at its world-space plant while the boot rolls.
    ankle = Vector(xyz((side*.112,-contact.z+lift,z+edge+contact.y)))
    a, b = thigh.bone.length, shin.bone.length
    delta = ankle-hip
    distance = delta.length
    assert distance < a+b, f'Foot target outside authored two-bone reach: {suffix} phase={phase:.4f} distance={distance:.6f} reach={a+b:.6f}'
    direction = delta.normalized()
    forward = Vector(xyz((0,0,1)))
    pole = (forward-direction*forward.dot(direction)).normalized()
    projection = (a*a-b*b+distance*distance)/(2*distance)
    knee = hip+direction*projection+pole*math.sqrt(max(0,a*a-projection*projection))
    for bone, start, end in [(thigh,hip,knee),(shin,knee,ankle)]:
        rest = bone.bone.matrix_local.to_quaternion()
        rest_axis = bone.bone.tail_local-bone.bone.head_local
        rotation = rest_axis.rotation_difference(end-start) @ rest
        bone.matrix = Matrix.LocRotScale(start,rotation,Vector((1,1,1)))
        bpy.context.view_layer.update()
    foot.matrix = Matrix.LocRotScale(ankle,roll.to_quaternion() @ foot.bone.matrix_local.to_quaternion(),Vector((1,1,1)))
    bpy.context.view_layer.update()


def solve_thinking_arm(rig):
    """Keep the detective's right fingertips below the chin as the head moves."""
    p = rig.pose.bones
    upper, lower, hand = [p[name+'.R'] for name in ('UpperArm','Forearm','Hand')]
    spine, head = p['Spine'], p['Head']
    chest_transform = spine.matrix @ spine.bone.matrix_local.inverted()
    head_transform = head.matrix @ head.bone.matrix_local.inverted()
    shoulder = chest_transform @ upper.bone.head_local
    # The head mesh is already scaled to adult proportions. Aim the wrist so
    # the fingertips stop just below the chin. Keep the wrist in front of
    # the collar so the full sleeve cuff has space behind the hand.
    wrist = head_transform @ Vector(xyz((.054,1.386,.224)))
    delta = wrist-shoulder
    a, b, distance = upper.bone.length, lower.bone.length, delta.length
    assert abs(a-b) < distance < a+b, 'Thinking hand target must remain within arm reach'
    direction = delta.normalized()
    # A forward, slightly open elbow clears the chest and raised lapel while
    # keeping a comfortable bend throughout the lift and lower crossfades.
    pole = chest_transform.to_3x3() @ Vector(xyz((1.05,-1,1.15)))
    pole = (pole-direction*pole.dot(direction)).normalized()
    projection = (a*a-b*b+distance*distance)/(2*distance)
    elbow = shoulder+direction*projection+pole*math.sqrt(max(0,a*a-projection*projection))
    for bone,start,end in [(upper,shoulder,elbow),(lower,elbow,wrist)]:
        rest = bone.bone.matrix_local.to_quaternion()
        rest_axis = bone.bone.tail_local-bone.bone.head_local
        if bone == upper:
            rotation = rest_axis.rotation_difference(end-start) @ rest
        else:
            # Transport the upper arm's frame through the elbow hinge. Two
            # independent shortest rotations introduce an anatomical twist,
            # collapsing the sleeve even if shoulder/elbow/wrist positions fit.
            rest_upper = upper.bone.tail_local-upper.bone.head_local
            upper_deform = upper.matrix.to_quaternion() @ upper.bone.matrix_local.to_quaternion().inverted()
            lower_deform = (elbow-shoulder).rotation_difference(wrist-elbow) @ upper_deform @ rest_axis.rotation_difference(rest_upper)
            rotation = lower_deform @ rest
        bone.matrix = Matrix.LocRotScale(start,rotation,Vector((1,1,1)))
        bpy.context.view_layer.update()
    # Flex the wrist gently back toward the jaw instead of pressing the
    # enlarged cuff into the collar to make fingertip contact.
    finger_direction = head_transform.to_3x3() @ Vector(xyz((-.20,.88,-1.25)))
    rest_axis = hand.bone.tail_local-hand.bone.head_local
    rotation = rest_axis.rotation_difference(finger_direction) @ hand.bone.matrix_local.to_quaternion()
    hand.matrix = Matrix.LocRotScale(wrist,rotation,Vector((1,1,1)))
    bpy.context.view_layer.update()


def preserve_elbow_volume(rig):
    # glTF uses linear skinning. A half-bend joint retains elbow thickness
    # instead of averaging two opposing transforms until the sleeve pinches.
    bpy.context.view_layer.update()
    for suffix in ('L','R'):
        helper=rig.pose.bones.get('Elbow.'+suffix)
        if not helper: continue
        upper,lower=[rig.pose.bones[name+'.'+suffix] for name in ('UpperArm','Forearm')]
        upper_deform=upper.matrix.to_quaternion() @ upper.bone.matrix_local.to_quaternion().inverted()
        lower_deform=lower.matrix.to_quaternion() @ lower.bone.matrix_local.to_quaternion().inverted()
        rotation=upper_deform.slerp(lower_deform,.5) @ helper.bone.matrix_local.to_quaternion()
        helper.matrix=Matrix.LocRotScale(lower.matrix.translation,rotation,Vector((1,1,1)))
    bpy.context.view_layer.update()


def make_animations(rig):
    scene = bpy.context.scene
    role = rig.name.split('_')[0]
    chest_lean = DETECTIVE_CHEST_PITCH if role == 'detective' else WALK_CHEST_PITCH
    head_lean = DETECTIVE_HEAD_PITCH if role == 'detective' else WALK_HEAD_PITCH
    arm_swing = .38 if role == 'detective' else .23
    scene.render.fps = FPS
    rig.animation_data_create()
    rig.animation_data.use_nla = False
    leg_names = {name+'.'+suffix for name in ('Thigh','Shin','Foot') for suffix in ('L','R')}
    for name in leg_names:
        rig.pose.bones[name].rotation_mode = 'QUATERNION'
    for clip, duration in [('Idle',2),('Walk',WALK_DURATION),('Talk',2)]:
        action = bpy.data.actions.new(clip)
        rig.animation_data.action = action
        end = round(duration*FPS)
        for frame in range(end+1):
            phase = frame/end*math.tau
            for bone in rig.pose.bones:
                bone.location = (0,0,0)
                bone.rotation_euler = (0,0,0)
                bone.rotation_quaternion = (1,0,0,0)
            p = rig.pose.bones
            if clip == 'Walk':
                # Weight transfers toward the planted leg; the chest counters the pelvis.
                p['Hips'].location.x = -.021*math.sin(phase)
                p['Hips'].location.y = (
                    -WALK_HIP_DROP-.011*math.cos(phase*2)
                    + stance_support_rise(frame/end)
                )
                p['Hips'].rotation_euler.x = WALK_PELVIS_PITCH
                p['Hips'].rotation_euler.y = .055*math.sin(phase)
                p['Hips'].rotation_euler.z = .022*math.sin(phase+.35)
                bpy.context.view_layer.update()
                for side,suffix in [(-1,'L'),(1,'R')]:
                    cycle = (frame/end+(0 if suffix=='L' else .5)) % 1
                    solve_leg(rig,side,suffix,cycle)
                    z,_ = walk_target(cycle)
                    # The foot is furthest forward at contact (phase zero).
                    # Oppose it with the arm, then let elbow and wrist follow.
                    arm_phase = phase+(0 if suffix=='L' else math.pi)
                    arm = math.cos(arm_phase-.20)
                    p['UpperArm.'+suffix].rotation_euler.x = arm_swing*arm-.025
                    # These local axes are mirrored: negative on the right
                    # opens the swing corridor away from the coat and legs.
                    p['UpperArm.'+suffix].rotation_euler.z = side*(-.065 if role == 'detective' else .035)
                    p['Forearm.'+suffix].rotation_euler.x = -.19+.045*math.cos(arm_phase-.40)
                    p['Hand.'+suffix].rotation_euler.x = -.028*math.cos(arm_phase-.60)
                    p['Coat.'+suffix].rotation_euler.x = -z*.17+.018*math.sin(phase-.45)
                    p['Coat.'+suffix].rotation_euler.z = side*.012*math.sin(phase*2-.5)
                # Positive local X tilts this upright bone toward runtime +Z.
                # The detective bends farther from the chest to inspect the
                # path ahead. Head compensation keeps the gaze steady while
                # leaving a visible downward tilt instead of looking level.
                chest_pitch = chest_lean+.008*math.cos(phase*2-.3)
                p['Spine'].rotation_euler.x = chest_pitch
                p['Spine'].rotation_euler.y = -.040*math.sin(phase)
                p['Spine'].rotation_euler.z = -.016*math.sin(phase+.35)
                p['Head'].rotation_euler.y = -.015*math.sin(phase)
                p['Head'].rotation_euler.x = head_lean-WALK_PELVIS_PITCH-chest_pitch
            elif clip == 'Talk':
                p['UpperArm.L'].rotation_euler.x = -.038
                p['UpperArm.L'].rotation_euler.z = -.032
                p['Forearm.L'].rotation_euler.x = -.086
                p['Forearm.L'].rotation_euler.z = -.054
                p['Spine'].rotation_euler.y = .025*math.sin(phase-.25)
                if role == 'detective':
                    # Hold a listening/thinking pose throughout the loop;
                    # runtime crossfades handle the initial lift and release.
                    p['Head'].rotation_euler.x = .018+.010*math.sin(phase)
                    p['Head'].rotation_euler.y = .015*math.sin(phase)
                    bpy.context.view_layer.update()
                    solve_thinking_arm(rig)
                else:
                    p['Head'].rotation_euler.x = math.sin(phase)*.065
                    p['Head'].rotation_euler.y = math.sin(phase)*.06
                    gesture = {'witness':.70, 'security':.45, 'scientist':.85}[role]
                    p['UpperArm.R'].rotation_euler.z = (-.26-.07*math.sin(phase))*gesture
                    p['Forearm.R'].rotation_euler.x = (-.65-.15*math.sin(phase-.35))*gesture
                    p['Hand.R'].rotation_euler.y = .3*math.sin(phase)
                    p['Jaw'].rotation_euler.x = .065*(1-math.cos(phase*4))/2
            else:
                p['Spine'].rotation_euler.x = math.sin(phase)*.018
                attention = {'detective':.028, 'witness':.045, 'security':.065, 'scientist':.020}[rig.name.split('_')[0]]
                p['Head'].rotation_euler.y = math.sin(phase)*attention
                # A soft elbow and a slight inward wrist angle let the arms
                # rest beside the trunk. The two sides breathe out of phase.
                for side,suffix in [(-1,'L'),(1,'R')]:
                    wave=math.sin(phase+side*.3)
                    p['UpperArm.'+suffix].rotation_euler.z=side*(.038-.009*wave)
                    p['UpperArm.'+suffix].rotation_euler.x=.033+.013*side+.006*wave
                    p['Forearm.'+suffix].rotation_euler.z=side*(.072+.007*wave)
                    p['Forearm.'+suffix].rotation_euler.x=-.121+.024*side+.012*wave
                    p['Hand.'+suffix].rotation_euler.y=side*(.14+.018*wave)
                    p['Hand.'+suffix].rotation_euler.z=-side*.032
            # Keep the authored gaze in world space while real chest/neck
            # joints absorb the upper-body counterrotation. These additions
            # never change Hips or the planted leg targets, so the original
            # contact, pelvis rise and ankle IK remain exactly authoritative.
            bpy.context.view_layer.update()
            head_rotation = p['Head'].matrix.to_quaternion()
            if clip == 'Walk':
                p['Chest'].rotation_euler.x = .004*math.sin(phase*2-.55)
                p['Chest'].rotation_euler.y = -.018*math.sin(phase-.30)
                p['Chest'].rotation_euler.z = -.006*math.sin(phase+.12)
                p['Neck'].rotation_euler.x = -.003*math.sin(phase*2-.72)
                p['Neck'].rotation_euler.y = .011*math.sin(phase-.48)
                p['Neck'].rotation_euler.z = .004*math.sin(phase-.15)
                for side,suffix in [(-1,'L'),(1,'R')]:
                    arm_phase = phase+(0 if suffix=='L' else math.pi)
                    # Clavicles lead the upper arms; wrist and cloth lag the
                    # primary swing. Small amplitudes keep a relaxed shoulder
                    # line and the free arm outside the coat's sweep volume.
                    p['Clavicle.'+suffix].rotation_euler.x = .012*math.sin(arm_phase-.12)
                    p['Clavicle.'+suffix].rotation_euler.y = side*.009*math.cos(arm_phase-.28)
                    p['Clavicle.'+suffix].rotation_euler.z = side*.010*math.sin(arm_phase-.30)
                    p['Hand.'+suffix].rotation_euler.y = side*.016*math.sin(arm_phase-.72)
                    p['Hand.'+suffix].rotation_euler.z = side*.009*math.cos(arm_phase-.85)
                    tip = p.get('CoatTip.'+suffix)
                    if tip:
                        tip.rotation_euler.x = .024*math.sin(arm_phase-.78)
                        tip.rotation_euler.z = side*.012*math.sin(phase*2-.95)
                if role == 'detective':
                    p['Scarf'].rotation_euler.x = -.012+.030*math.sin(phase*2-.9)
                    p['Scarf'].rotation_euler.z = .035*math.sin(phase-.65)
            elif clip == 'Idle':
                # A quiet breathing wave spreads across the sternum and
                # shoulders; no added pelvis/head bob is introduced.
                p['Chest'].rotation_euler.x = .0035*math.sin(phase-.25)
                p['Neck'].rotation_euler.x = -.0025*math.sin(phase-.40)
                for side,suffix in [(-1,'L'),(1,'R')]:
                    p['Clavicle.'+suffix].rotation_euler.z = side*.004*math.sin(phase-.35)
            # Talking retains the proven shoulder, sleeve and hand-under-chin
            # pose: Chest and Clavicle are neutral throughout that clip.
            if clip != 'Talk':
                bpy.context.view_layer.update()
                p['Head'].matrix = Matrix.LocRotScale(p['Head'].matrix.translation,head_rotation,Vector((1,1,1)))
                bpy.context.view_layer.update()
            if clip != 'Walk':
                # Stand on the same planted soles with relaxed, nearly straight knees.
                # The bent bind pose gives the walking IK reach; it is not the idle pose.
                p['Hips'].location.y = 0
                bpy.context.view_layer.update()
                for side,suffix in [(-1,'L'),(1,'R')]:
                    solve_leg(rig,side,suffix,STANCE/2)
            # Quick close, slower opening. Keep the rest pose neutral and
            # the blink out of the distance-driven walk cycle.
            blink_time = {'detective':1.44,'security':.78,'witness':1.20,'scientist':1.66}[role]
            dt = frame/FPS - (blink_time if clip == 'Idle' else 1.88-blink_time)
            aperture = smoothstep(abs(dt)/(.056 if dt<0 else .102))
            p['Eyelids'].scale.y = 1. if clip == 'Walk' else .09+.91*aperture
            if role == 'detective':
                shut = 1-p['Eyelids'].scale.y
                p['UpperLids'].location.y = -.0083*shut
                p['Eyelids'].location.y = -.0021*shut
                p['Eyelids'].location.z = -.006*smoothstep((shut-.70)/.18)
            p['Eyelids'].keyframe_insert('scale',frame=frame,group='Eyelids')
            preserve_elbow_volume(rig)
            for bone in rig.pose.bones:
                bone.keyframe_insert('rotation_quaternion' if bone.name in leg_names else 'rotation_euler', frame=frame, group=bone.name)
                bone.keyframe_insert('location', frame=frame, group=bone.name)
        rig.animation_data.action = None
        track = rig.animation_data.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, action)
        strip.name = clip
        strip.mute = False
        track.mute = clip != 'Idle'
    rig.animation_data.use_nla = True
    scene.frame_start, scene.frame_end = 0,2*FPS


def lighting(scene):
    world = bpy.data.worlds.new(scene.name+'_world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.15,.21,.29,1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .55
    scene.world = world
    def area(name, p, target, energy, color, size):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy, data.color, data.shape, data.size = energy, color, 'DISK', size
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = xyz(p)
        obj.rotation_euler = (Vector(xyz(target))-obj.location).to_track_quat('-Z','Y').to_euler()
    area('Warm softbox', (0,7,5), (0,0,-1), 1800, (1,.82,.63), 7)
    area('Cyan rim', (-5,4,-2), (0,1,0), 1100, (.34,.78,1), 5)
    area('Cream fill', (5,5,3), (0,1,0), 1300, (1,.93,.82), 5)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'


def camera(scene, p, target, ortho):
    data = bpy.data.cameras.new('Preview camera')
    obj = bpy.data.objects.new('Preview camera', data)
    scene.collection.objects.link(obj)
    obj.location = xyz(p)
    obj.rotation_euler = (Vector(xyz(target))-obj.location).to_track_quat('-Z','Y').to_euler()
    data.type = 'ORTHO'
    data.ortho_scale = ortho
    scene.camera = obj


def instance_collection(scene, collection, name, offset=(0,0,0), scale=1):
    obj = bpy.data.objects.new(name, None)
    obj.instance_type = 'COLLECTION'
    obj.instance_collection = collection
    obj.location = xyz(offset)
    obj.scale = (scale,)*3
    scene.collection.objects.link(obj)
    return obj


def render_character_previews(characters):
    directory = opts.preview_dir
    directory.mkdir(parents=True, exist_ok=True)
    snapshots = []
    for phase in (0,.125,.25,.375):
        source, mesh, rig = characters['detective']
        bpy.context.window.scene = source
        for track in rig.animation_data.nla_tracks:
            track.mute = track.name != 'Walk'
        source.frame_set(round(phase*FPS))
        bpy.context.view_layer.update()
        evaluated = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        data = bpy.data.meshes.new_from_object(evaluated)
        snapshots.append((phase,data))
    for source,_,rig in characters.values():
        for track in rig.animation_data.nla_tracks:
            track.mute = track.name != 'Idle'
        source.frame_set(0)
    sheet = new_scene('Preview_Planted_Gait')
    for index,(phase,data) in enumerate(snapshots):
        obj = bpy.data.objects.new('Walk phase '+str(phase),data)
        sheet.collection.objects.link(obj)
        obj.location = xyz(((index-1.5)*1.1,0,0))
        text('Phase label',str(phase)+'s',((index-1.5)*1.1,-.16,.48),.10,'cream')
    box('Contact floor',(0,-.022,0),(5.2,.04,2.2),'floor',.005)
    for z in (-.4,0,.4):
        box('Ground reference',(0,-.0008,z),(5.1,.001,.008),'cyan',0)
    lighting(sheet)
    sheet.cycles.samples = 16
    camera(sheet,(5,2.5,8),(0,.82,0),5.5)
    sheet.render.resolution_x,sheet.render.resolution_y = 1400,700
    sheet.render.resolution_percentage = 100
    sheet.render.filepath = str(directory/'walk-contact-sheet.png')
    bpy.ops.render.render(write_still=True)
    # A close profile exposes knee/ankle continuity and foot clearance.
    for obj in list(sheet.objects):
        if obj.name.startswith('Walk phase '):
            obj.hide_render = obj.name != 'Walk phase 0.25'
    camera(sheet,(5,.95,.9),(.55,.86,0),2.05)
    sheet.render.resolution_x,sheet.render.resolution_y = 600,600
    sheet.render.filepath = str(directory/'walk-profile-mid-swing.png')
    bpy.ops.render.render(write_still=True)
    cast = new_scene('Preview_Character_Cast')
    for index,(role,(source,_,_)) in enumerate(characters.items()):
        x=(index-1.5)*1.05
        instance_collection(cast,source.collection.children[0],role,(x,0,0))
        text('Role label',role.upper(),(x,-.18,.45),.095,'cream')
    box('Cast floor',(0,-.022,0),(5.2,.04,2.2),'floor',.005)
    lighting(cast)
    cast.cycles.samples = 16
    camera(cast,(3,2.3,9),(0,.80,0),5.0)
    cast.render.resolution_x,cast.render.resolution_y = 1200,700
    cast.render.resolution_percentage = 100
    cast.render.filepath = str(directory/'character-cast.png')
    bpy.ops.render.render(write_still=True)


def render_previews(rooms, characters):
    directory = opts.preview_dir
    directory.mkdir(parents=True, exist_ok=True)
    scene = new_scene('Preview_Neon_Blood')
    instance_collection(scene, rooms['datacenter'][0].collection.children[0], 'Datacenter set')
    for role,p in [('detective',(0,0,1.3)),('witness',(-2.1,0,.25)),('security',(2.1,0,1.35)),('scientist',(2.1,0,-2.25))]:
        instance_collection(scene, characters[role][0].collection.children[0], role,p)
    lighting(scene)
    camera(scene,(11,11,16),(0,.65,-.35),16.3)
    scene.render.resolution_x,scene.render.resolution_y = 1500,1100
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(directory/'neon-blood-datacenter.png')
    bpy.ops.render.render(write_still=True)
    sheet = new_scene('Preview_Contact_Sheet')
    for i,(role,data) in enumerate(characters.items()):
        x = (i-1.5)*2.4
        instance_collection(sheet,data[0].collection.children[0],role,(x,.03,3.2),1.8)
        rod('Portrait plinth',(x,-.04,3.2),(x,0,3.2),.69,'blue',vertices=32)
        text('Character label',role.upper(),(x,-.30,3.73),.18,'cream')
    for i,(name,data) in enumerate(rooms.items()):
        x = (i-2)*2.43
        instance_collection(sheet,data[0].collection.children[0],name,(x,.05,-.60),.175)
        text('Room label',name.upper(),(x,-.24,.47),.14,'cyan')
    lighting(sheet)
    camera(sheet,(5.8,8.8,18),(0,.72,1.2),14.3)
    sheet.render.resolution_x,sheet.render.resolution_y = 1800,1200
    sheet.render.resolution_percentage = 100
    sheet.render.filepath = str(directory/'theater-contact-sheet.png')
    bpy.ops.render.render(write_still=True)


manifest = {
    'version':1,'units':'meters','upAxis':'Y','forwardAxis':'+Z',
    'coordinateConversion':{'authoring':'Blender Z-up','toBlender':'[x, -z, y]','gltf':'export_yup=True; runtime [x,y,z] in meters'},
    'spawn':[0,0,3], 'walkableBounds':{'min':[-5.5,-4.6],'max':[5.5,4.6]},
    'palette':'matte navy / warm cream / amber and cyan',
    'license':'Original procedural geometry and materials created for Terminal Detective; no third-party assets.',
    'scenes':{},'characters':{},
}
rooms={}
characters={}
if opts.characters_only:
    manifest = json.loads((OUT/'manifest.json').read_text())
else:
    for name in ['office','datacenter','lobby','laboratory','balcony']:
        print('BUILD ROOM',name,flush=True)
        rooms[name]=make_room(name)
        manifest['scenes'][name]=rooms[name][2]
for name in ['detective','witness','security','scientist']:
    print('BUILD CHARACTER',name,flush=True)
    characters[name]=make_character(name)
    manifest['characters'][name]={'file':name+'.glb','animations':['Idle','Walk','Talk'],
        'animationNotes':f'{FPS}fps exact loops: planted straight-leg Idle 2s, analytic two-bone IK Walk 1s at 1.4m/s, role-specific standing Talk 2s. Continuous face, sleeve and trouser surfaces with blended jaw/shoulder/elbow/knee/ankle weights, vented cloth, {len(characters[name][2].data.bones)} joints. Left stance [0,.56], right phase +.5. Heel-to-toe roll, continuous bend/stride/recovery with shared tangents, 8.8cm peak clearance, broad 4cm support-phase pelvis rise, lateral weight transfer, pelvis/chest counterrotation, opposite delayed arms and coat. Visible {15 if name == "detective" else 9}-degree forward torso lean shared by pelvis/chest, stabilized head, world-space planted-foot IK.',
        'locomotion':{'speed':WALK_SPEED,'duration':WALK_DURATION},
        'gait':{'stance':STANCE,'heelEnd':.10,'toeStart':.40,'swingLift':WALK_SWING_CLEARANCE,'pelvisRise':WALK_HIP_RISE},
        'forward':'+Z','feetY':0}
    if name == 'detective':
        manifest['characters'][name]['animationNotes'] += ' Arms lengthened 12% below the shoulder with 12% fuller sleeves and a 0.38-radian delayed walking swing; steady 8-degree downward gaze. Fitted crossbody strap and rear leather satchel preserve the arm swing. Talk holds a right-hand-under-chin thinking pose with head-following arm IK and room for the sleeve and scarf; runtime eases the arm in and out over 0.5s.'
    manifest['characters'][name]['animationNotes'] += ' Refined facial curves, layered hair, articulated fingers, shaped soles and a weighted eyelid blink in Idle and Talk. Weighted Chest, Neck and paired Clavicle joints share breathing and delayed walking counterrotation with stabilized gaze and wrist follow-through.'
    if name in ('detective', 'scientist'):
        manifest['characters'][name]['animationNotes'] += ' Paired weighted CoatTip joints add delayed hem flex.'
    if name == 'detective':
        manifest['characters'][name]['animationNotes'] += ' A separately weighted Scarf joint adds soft fabric follow-through.'
        manifest['characters'][name]['animationNotes'] += ' A separate upper lid rim and paired iris, brow, lip corner and finger controls support field gaze, expression and relaxed hand motion independently of the exported gait cycle.'
# Read actual exported data instead of estimating renderer budgets.
sys.path.insert(0,str(Path(__file__).parent))
from validate_assets import inspect_glb
for group in (('characters',) if opts.characters_only else ('scenes','characters')):
    for name,entry in manifest[group].items():
        info=inspect_glb(OUT/entry['file'])
        entry.update({k:info[k] for k in ('bytes','triangles','bounds','meshes','materials')})
        if group=='characters':
            entry['animations']=info['animations']
            entry['height']=round(info['bounds']['max'][1]-info['bounds']['min'][1],4)
manifest['totalBytes']=sum(item['bytes'] for group in ('scenes','characters') for item in manifest[group].values())
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
if not opts.skip_render:
    if opts.characters_only:
        render_character_previews(characters)
    else:
        render_previews(rooms,characters)
        render_character_previews(characters)
bpy.context.window.scene=characters['detective'][0] if opts.characters_only else rooms['office'][0]
source_output.parent.mkdir(parents=True,exist_ok=True)
if source_output.exists():
    raise FileExistsError('Refusing to overwrite source created during generation: '+str(source_output))
bpy.ops.wm.save_as_mainfile(filepath=str(source_output),compress=True)
print('THEATER GENERATION COMPLETE',manifest['totalBytes'],'bytes',flush=True)
