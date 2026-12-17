"""Compact character finishing, applied before head scaling and mesh joining.

Call ``add_character_detail(role, globals())`` from generate_theater.py. Helpers
use the generator's Y-up coordinates, materials and owned PARTS collection.
No assets are imported, exported or written by this module.
"""
import math

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def _remove(api, obj):
    api['PARTS'].remove(obj)
    bpy.data.objects.remove(obj, do_unlink=True)


def _matching(api, prefix):
    return [obj for obj in api['PARTS'] if obj.type == 'MESH' and obj.name.startswith(prefix)]


def _tube(api, name, points, radius, material, bone, sides=5, closed=False):
    """One continuous tapered seam, avoiding a bead at every path segment."""
    points = [Vector(point) for point in points]
    vertices, faces = [], []
    for index, point in enumerate(points):
        previous = points[(index - 1) % len(points)] if closed or index else point
        following = points[(index + 1) % len(points)] if closed or index < len(points)-1 else point
        tangent = (following - previous).normalized()
        reference = Vector((0, 0, 1)) if abs(tangent.z) < .9 else Vector((1, 0, 0))
        normal = tangent.cross(reference).normalized()
        binormal = tangent.cross(normal).normalized()
        taper = 1 if closed else min(1, .35 + index*.65, .35 + (len(points)-1-index)*.65)
        for side in range(sides):
            angle = side*math.tau/sides
            vertices.append(tuple(point + radius*taper*(normal*math.cos(angle) + binormal*math.sin(angle))))
    for row in range(len(points) if closed else len(points)-1):
        following = (row+1) % len(points)
        for side in range(sides):
            faces.append((row*sides+side, row*sides+(side+1)%sides,
                          following*sides+(side+1)%sides, following*sides+side))
    if not closed:
        faces.extend((tuple(reversed(range(sides))), tuple((len(points)-1)*sides+i for i in range(sides))))
    obj = api['panel'](name, vertices, faces, material, bone)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def _smooth_face(api):
    for obj in _matching(api, 'Continuous sculpted face'):
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        subdivision = obj.modifiers.new('Sculpted cheek and jaw refinement', 'SUBSURF')
        subdivision.levels = 1
        bpy.ops.object.modifier_apply(modifier=subdivision.name)
        # Keep the smoother contour, not a fourfold increase in every face.
        reduce = obj.modifiers.new('Compact facial topology', 'DECIMATE')
        reduce.ratio = .55
        bpy.ops.object.modifier_apply(modifier=reduce.name)
        for face in obj.data.polygons:
            face.use_smooth = True


def _swept_lock(api, name, control_points, width, depth, material, samples=12, scalp=None):
    """A flattened, tapered lock following a curved parting, not a round pod."""
    controls = [Vector(point) for point in control_points]
    vertices, faces, points = [], [], []
    sides = 8
    center = Vector((0,1.57,-.012))
    for row in range(samples):
        u = row/(samples-1)
        v = 1-u
        point = controls[0]*v**3 + controls[1]*(3*v*v*u) + controls[2]*(3*v*u*u) + controls[3]*u**3
        if scalp is not None:
            radial = (point-center).normalized()
            hit, _, _, _ = scalp.ray_cast(center,radial,1)
            if hit is None:
                hit, _, _, _ = scalp.find_nearest(point)
            # The inner half of each broad lock remains inside the actual
            # scalp, including at the roots and at the thinning temple tips.
            if hit is not None:
                point = hit-(hit-center).normalized()*.0022
        points.append(point)
    for row,point in enumerate(points):
        u = row/(samples-1)
        v = 1-u
        if scalp is None:
            tangent = ((controls[1]-controls[0])*(3*v*v)
                       + (controls[2]-controls[1])*(6*v*u)
                       + (controls[3]-controls[2])*(3*u*u)).normalized()
        else:
            tangent = (points[min(row+1,samples-1)]-points[max(row-1,0)]).normalized()
        # Follow the scalp normal so a lock curves from the forehead into a
        # temple without twisting its broad face toward the camera.
        normal = point-center
        normal -= tangent*normal.dot(tangent)
        normal.normalize()
        lateral = tangent.cross(normal).normalized()
        taper = (.45+.70*math.sin(math.pi*u))*v**.65+.018
        for side in range(sides):
            angle = side*math.tau/sides
            vertex = point + lateral*(width*taper*math.cos(angle)) + normal*(depth*taper*math.sin(angle))
            vertices.append(tuple(vertex))
    for row in range(samples-1):
        for side in range(sides):
            faces.append((row*sides+side,row*sides+(side+1)%sides,
                          (row+1)*sides+(side+1)%sides,(row+1)*sides+side))
    faces.extend((tuple(reversed(range(sides))),tuple((samples-1)*sides+i for i in range(sides))))
    obj = api['panel'](name,vertices,faces,material,'Head')
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def _hairstyle(role, api, hair):
    # Keep each role's existing scalp, detective hat, witness bun/clasp and
    # scientist glasses. Replace only the repeated fringe primitives.
    for obj in _matching(api, 'Swept hair lock'):
        _remove(api,obj)
    scalp = None
    if role == 'detective':
        locks = [
            ([(-.095,1.726,.073),(-.046,1.714,.114),(.051,1.665,.135),(.123,1.651,.074)],.025,.010),
            ([(-.103,1.720,.069),(-.055,1.695,.113),(.010,1.652,.134),(.082,1.638,.096)],.020,.0085),
            ([(-.110,1.717,.055),(-.074,1.676,.103),(-.033,1.651,.127),(.020,1.641,.119)],.017,.007),
            ([(-.105,1.713,.063),(-.132,1.701,.055),(-.143,1.675,.020),(-.143,1.642,.009)],.015,.006),
        ]
    elif role == 'witness':
        # A broad swept part leads toward the existing asymmetric pinned bun.
        locks = [
            ([(-.120,1.700,.075),(-.052,1.746,.110),(.055,1.713,.133),(.128,1.658,.071)],.026,.009),
            ([(-.128,1.690,.062),(-.049,1.714,.117),(.059,1.669,.125),(.126,1.640,.068)],.020,.007),
            ([(-.120,1.686,.050),(-.145,1.668,.020),(-.153,1.623,-.002),(-.142,1.607,-.015)],.012,.006),
        ]
    elif role == 'security':
        # Short, close-set waves keep the uniformed silhouette neat and leave
        # both brows and the headset clearly visible.
        locks = [
            ([(.095,1.714,.075),(.065,1.738,.095),(-.015,1.711,.127),(-.080,1.674,.107)],.018,.007),
            ([(.105,1.700,.069),(.054,1.718,.100),(-.005,1.685,.129),(-.063,1.657,.113)],.014,.006),
            ([(.110,1.692,.046),(.081,1.685,.089),(.057,1.663,.109),(.015,1.646,.118)],.012,.006),
        ]
    else:
        # Silver hair sweeps back from the glasses, with tapered temple wisps
        # replacing the two large spherical side tufts.
        for obj in _matching(api,'Silver side tuft'):
            _remove(api,obj)
        cap = _matching(api,'Sculpted hair cap')[0]
        # Work in the generator's Y-up coordinates, after each object's
        # transform, so the swept silver masses follow the real hair cap.
        cap_vertices = [cap.matrix_world @ vertex.co for vertex in cap.data.vertices]
        scalp = BVHTree.FromPolygons([Vector((point.x,point.z,-point.y)) for point in cap_vertices],
                                    [tuple(face.vertices) for face in cap.data.polygons])
        locks = [
            ([(.085,1.700,.092),(.041,1.763,.050),(-.035,1.770,-.035),(-.093,1.716,-.095)],.028,.011),
            ([(.030,1.681,.118),(-.006,1.735,.087),(-.069,1.751,.010),(-.122,1.704,-.055)],.025,.010),
            ([(-.040,1.673,.115),(-.075,1.713,.083),(-.121,1.728,.007),(-.141,1.686,-.054)],.022,.009),
        ]
        for side in (-1,1):
            locks.extend([
                ([(side*.118,1.720,-.025),(side*.165,1.719,-.045),
                  (side*.185,1.670,-.060),(side*.170,1.620,-.080)],.026,.011),
                ([(side*.130,1.700,.015),(side*.180,1.680,.025),
                  (side*.190,1.640,-.005),(side*.170,1.600,-.025)],.022,.010),
            ])
    for index,(points,width,depth) in enumerate(locks):
        _swept_lock(api,role+' tapered swept lock '+str(index+1),points,width,depth,hair,scalp=scalp)


def _face_detail(role, api, skin, hair):
    _smooth_face(api)
    for prefix in ('Expressive eyebrow', 'Upper eyelid', 'Lower eyelid', 'Mouth line', 'Cheek plane'):
        for obj in _matching(api, prefix):
            _remove(api, obj)
    for side in (-1, 1):
        # A tapered arch follows the eye socket instead of a rectangular bar.
        brow = []
        for index in range(10):
            u = index/9
            x = side*(.025 + .060*u)
            y = 1.618 + .008*math.sin(math.pi*u) + (.003 if role == 'security' else -.002)*u
            brow.append((x, y, .113 - .018*u))
        _tube(api, 'Sculpted curved brow', brow, .0042, hair, 'Head', sides=6)
        for upper in (True, False):
            points = []
            for index in range(11):
                u = index/10
                x = side*(.029 + .052*u)
                y = 1.594 + (1 if upper else -1)*.010*math.sin(math.pi*u)
                points.append((x, y, .113 - .012*u + .0005*math.sin(math.pi*u)))
            _tube(api, 'Sculpted upper eyelid' if upper else 'Sculpted lower eyelid',
                  points, .0027 if upper else .0019, skin, 'Head')
        # Helix and antihelix remain inside the existing ear silhouette.
        points = []
        for index in range(14):
            angle = -.55 + index/13*math.pi*1.65
            points.append((side*(.145+.009*math.sin(angle)),
                           1.565+.029*math.cos(angle), .006+.005*math.sin(angle)))
        _tube(api, 'Ear helix contour', points, .0024, skin, 'Head')
        _tube(api, 'Ear inner fold', [(side*.147,1.580,.011),(side*.150,1.572,.012),
                                     (side*.148,1.559,.012),(side*.143,1.553,.010)],
              .0018, skin, 'Head')
        api['ellipsoid']('Subtle nostril', (side*.012,1.541,.132),
                         (.0033,.0015,.0015), 'lip', 'Head', segments=8, rings=4)
    mouth, upper, lower = [], [], []
    for index in range(15):
        u = index/7-1
        width = .032*u
        edge = abs(u)
        mouth.append((width, 1.511+.002*edge, .105-.007*edge))
        upper.append((width, 1.512+.004*(1-edge)+.0015*math.sin(abs(u)*math.pi*2), .1055-.007*edge))
        lower.append((width*.92, 1.511-.004*math.sin(math.pi*(u+1)/2), .106-.008*edge))
    _tube(api, 'Soft mouth separation', mouth, .0012, 'lip', 'Jaw')
    _tube(api, 'Upper lip volume', upper, .0017, skin, 'Jaw')
    _tube(api, 'Lower lip volume', lower, .0020, skin, 'Jaw')


def _anatomical_hands(role, api, skin):
    glove = 'ink' if role in ('detective', 'security') else 'cream' if role == 'scientist' else skin
    for side, suffix in [(-1, 'L'), (1, 'R')]:
        originals = _matching(api, 'Hand '+suffix)
        if not originals:
            continue
        original = originals[0]
        # Every new palm/finger vertex is confined to the original convex
        # glove surface. This preserves the thinking pose and swing corridor.
        tree = BVHTree.FromPolygons([vertex.co.copy() for vertex in original.data.vertices],
                                   [tuple(face.vertices) for face in original.data.polygons])
        original_matrix = original.matrix_world.copy()
        to_original = original_matrix.inverted()
        pieces = []
        hand_bone = 'Hand.'+suffix
        point = api['glove_point']
        pieces.append(api['ellipsoid']('Anatomical palm '+suffix,
                      point((side*.332,.880,.054),role), (.037,.051,.025), glove, hand_bone))
        # Four distinct rounded fingers share a broad palm; unequal lengths
        # and shallow gaps read clearly without individual finger bones.
        for finger, (offset, height, length) in enumerate([
                (-.023,.839,.026),(-.0075,.831,.030),(.008,.833,.029),(.023,.843,.024)]):
            obj = api['ellipsoid']('Rounded finger '+suffix+' '+str(finger+1),
                  point((side*(.332+offset),height,.057),role),
                  (.0102,length,.022), glove, hand_bone, segments=10, rings=6)
            pieces.append(obj)
        for obj in pieces:
            inverse = obj.matrix_world.inverted()
            for vertex in obj.data.vertices:
                local = to_original @ obj.matrix_world @ vertex.co
                distance = local.length
                if distance < 1e-8:
                    continue
                hit, _, _, _ = tree.ray_cast(Vector((0,0,0)), local.normalized(), 1)
                if hit is not None and distance > hit.length*.998:
                    local *= hit.length*.998/distance
                    vertex.co = inverse @ original_matrix @ local
        _remove(api, original)
    # The former parallel rods looked painted onto a mitten. The finger
    # geometry now supplies its own grooves and rounded knuckles.
    for obj in _matching(api, 'Finger seam'):
        _remove(api, obj)


def _detective_storm_flap(api, coat):
    """A closed cloth layer fitted and weighted to the actual shoulder surface."""
    sources = _matching(api, 'Tailored torso') + _matching(api, 'Continuous tailored sleeve')
    vertices, triangles, weights = [], [], []
    for source in sources:
        source.data.calc_loop_triangles()
        group_names = {group.index: group.name for group in source.vertex_groups}
        offset = len(vertices)
        for vertex in source.data.vertices:
            point = source.matrix_world @ vertex.co
            vertices.append(Vector((point.x, point.z, -point.y)))
            weights.append({group_names[item.group]: item.weight for item in vertex.groups})
        triangles.extend(tuple(offset + index for index in triangle.vertices)
                         for triangle in source.data.loop_triangles)
    surface = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    rows = (0, .055, .135, .25, .40, .56, .72, .87, 1)
    columns = 19
    outer, inner, skin = [], [], []
    for t in rows:
        for column in range(columns):
            u = column/(columns-1)*2-1
            # The neckline curves up between the shoulder caps; the hem
            # falls below the shoulder blades and rises away from the arms.
            top = 1.414 - .039*abs(u)**1.4
            bottom = 1.253 + .112*abs(u)**1.8
            x = u*(.205 + .007*t)
            height = top + (bottom-top)*t
            hit, _, triangle_index, _ = surface.ray_cast(Vector((x, height, -.5)), Vector((0, 0, 1)), 1)
            if hit is None:
                raise ValueError('Storm flap must stay on the existing shoulder surface')
            a, b, c = [vertices[index] for index in triangles[triangle_index]]
            ab, ac, relative = b-a, c-a, hit-a
            aa, bb, cc = ab.dot(ab), ab.dot(ac), ac.dot(ac)
            denominator = aa*cc-bb*bb
            v = (cc*relative.dot(ab)-bb*relative.dot(ac))/denominator
            w = (aa*relative.dot(ac)-bb*relative.dot(ab))/denominator
            blended = {}
            for index, amount in zip(triangles[triangle_index], (1-v-w, v, w)):
                for name, weight in weights[index].items():
                    blended[name] = blended.get(name, 0) + max(0, amount)*weight
            total = sum(blended.values())
            skin.append({name: value/total for name, value in blended.items() if value > 1e-7})
            # Sewn-in upper/side edges sit close to the source. The lower
            # welt lifts by only a centimetre, making the second silhouette
            # legible without a floating slab or coplanar underside.
            lift = .0085 + .007*t**1.6*(1-.62*u*u)
            outer.append((hit.x, hit.y, hit.z-lift))
            inner.append((hit.x, hit.y, hit.z-lift+.0045))
    count = len(outer)
    faces = []
    for row in range(len(rows)-1):
        for column in range(columns-1):
            a = row*columns+column
            # Y-up back faces point towards -Z; the panel helper preserves
            # orientation when converting to Blender's Z-up coordinates.
            faces.append((a, a+1, a+columns+1, a+columns))
            faces.append((a+count, a+columns+count, a+columns+1+count, a+1+count))
    surface_faces = len(faces)
    boundary = (list(range(columns))
                + [row*columns+columns-1 for row in range(1, len(rows))]
                + list(range(count-2, count-columns-1, -1))
                + [row*columns for row in range(len(rows)-2, 0, -1)])
    for a, b in zip(boundary, boundary[1:]+boundary[:1]):
        faces.append((a, a+count, b+count, b))
    obj = api['panel']('Fitted double-layer storm flap', outer+inner, faces, coat)
    for face in list(obj.data.polygons)[:surface_faces]:
        face.use_smooth = True
    names = sorted({name for values in skin for name in values})
    groups = {name: obj.vertex_groups.new(name=name) for name in names}
    for index, values in enumerate(skin):
        for name, weight in values.items():
            groups[name].add([index, index+count], weight, 'REPLACE')
    # The geometric shoulder edge replaces rods which previously sat above
    # the sleeve cap; no decoration remains buried between the cloth layers.
    for obj in _matching(api, 'Shoulder seam'):
        _remove(api, obj)


def _cloth_detail(role, api, coat):
    # Small sculpted valleys catch light across the back without adding
    # floating trim to the arm's swept volume.
    for obj in _matching(api, 'Tailored torso'):
        inverse = obj.matrix_world.inverted()
        for vertex in obj.data.vertices:
            point = obj.matrix_world @ vertex.co
            height, back = point.z, point.y
            if back <= .02:
                continue
            envelope = max(0, math.sin(math.pi*max(0,min(1,(height-1.04)/.33))))
            valley = math.exp(-((abs(point.x)-.080)/.025)**2)
            point.y -= .0022*envelope*valley
            vertex.co = inverse @ point
    for obj in _matching(api, 'Storm flap seam'):
        _remove(api, obj)
    if role == 'detective':
        _detective_storm_flap(api, coat)
    # Curved yoke and centre back seam follow the existing coat surface.
    if role != 'security':
        width = {'detective':1,'witness':.93,'scientist':.96}[role]
        depth = {'detective':1,'witness':.90,'scientist':.95}[role]
        if role != 'detective':
            points = []
            for index in range(17):
                x = (index/16*2-1)*.177*width
                points.append((x, 1.352-.014*(x/(.177*width))**2,
                               -.003-.124*depth*math.sqrt(max(0,1-(x/(.231*width))**2))-.001))
            _tube(api, 'Tailored back yoke seam', points, .0015, 'navy' if role != 'scientist' else 'cream', 'Spine')
        centre_seam = [(0,1.23,-.128*depth),(0,1.16,-.124*depth),(0,1.09,-.119*depth),(0,1.04,-.117*depth)]
        if role != 'detective':
            centre_seam[:0] = [(0,1.339,-.130*depth),(0,1.29,-.132*depth)]
        _tube(api, 'Centre back tailoring seam', centre_seam,
              .0011, 'navy' if role != 'scientist' else 'cream', 'Spine')
    if role in ('detective', 'scientist'):
        hem = .60 if role == 'detective' else .69
        for side, suffix in [(-1,'L'),(1,'R')]:
            # The seam sits at the back vent, away from the moving hands.
            points = [(side*.028,1.00,-.165),(side*.031,.91,-.188),
                      (side*.034,.83,-.204),(side*.036,hem+.012,-.216)]
            obj = _tube(api, 'Coat back vent seam '+suffix, points, .0012,
                        'wear' if role == 'detective' else 'cream', 'Coat.'+suffix)
            hips = obj.vertex_groups.new(name='Hips')
            tail = obj.vertex_groups['Coat.'+suffix]
            for vertex in obj.data.vertices:
                height = (obj.matrix_world @ vertex.co).z
                weight = api['smoothstep']((1.06-height)/.20)
                tail.add([vertex.index],weight,'REPLACE')
                if weight < 1:
                    hips.add([vertex.index],1-weight,'REPLACE')
            # Shallow pleats sculpt the existing panels rather than adding
            # stiff strips which could intersect the recovering thigh.
            for skirt in _matching(api, 'Continuous vented coat '+suffix):
                inverse = skirt.matrix_world.inverted()
                for vertex in skirt.data.vertices:
                    point = skirt.matrix_world @ vertex.co
                    if point.y > .06 and point.z < .94:
                        fold = .0025*math.exp(-((abs(point.x)-.13)/.045)**2)
                        point.y -= fold
                        vertex.co = inverse @ point


def _boot_detail(api):
    for side, suffix in [(-1,'L'),(1,'R')]:
        bone = 'Foot.'+suffix
        # All additions sit above the original sole and inside its X/Z
        # footprint, so rolling heel/toe contacts stay unchanged.
        for lateral in (-1,1):
            _tube(api, 'Leather boot quarter seam '+suffix,
                  [(side*.112+lateral*.049,.167,.001),
                   (side*.112+lateral*.052,.126,.031),
                   (side*.112+lateral*.063,.090,.083),
                   (side*.112+lateral*.061,.058,.122)],
                  .0014, 'wear', bone)
        _tube(api, 'Boot toe cap seam '+suffix,
              [(side*.112-.056,.075,.112),(side*.112-.036,.091,.128),
               (side*.112,.096,.133),(side*.112+.036,.091,.128),
               (side*.112+.056,.075,.112)], .0014, 'wear', bone)
        # Raised sidewall blocks imply tread without lowering the contact
        # plane or adding underside geometry that would invalidate foot IK.
        for lateral in (-1,1):
            for index in range(4):
                api['box']('Boot sidewall tread '+suffix,
                    (side*.112+lateral*.068,.017,-.028+index*.052),
                    (.004,.010,.022),'ink',.001,bone)


def _detective_detail(api):
    # A flatter book with a visible paper fore-edge reads as a field notebook
    # instead of a solid block. All new pieces stay within its former bounds.
    for obj in _matching(api, 'Leather notebook'):
        for vertex in obj.data.vertices:
            vertex.co.y *= .70
    api['box']('Notebook page fore-edge',(.160,1.055,-.170),(.003,.148,.034),'paper',.001,'Hips')
    _tube(api, 'Notebook cover seam',[(.057,.983,-.193),(.153,.983,-.193),
              (.153,1.127,-.193),(.057,1.127,-.193)], .0012,'wear','Hips',closed=True)


def add_character_detail(role, api):
    """Refine one existing character; invoke once before refine_head_proportions."""
    skin = {'detective':'skin-warm','witness':'skin-peach','security':'skin-olive','scientist':'skin-pale'}[role]
    coat = {'detective':'coat-noir','witness':'wine','security':'blue','scientist':'paper'}[role]
    hair = 'hair-brown' if role == 'security' else 'hair-silver' if role == 'scientist' else 'hair-dark'
    _hairstyle(role, api, hair)
    _face_detail(role, api, skin, hair)
    _anatomical_hands(role, api, skin)
    _cloth_detail(role, api, coat)
    _boot_detail(api)
    if role == 'detective':
        _detective_detail(api)
