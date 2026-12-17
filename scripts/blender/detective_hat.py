"""A compact sculpted felt fedora in the generator's Y-up coordinates."""
import math


def _smooth_panel(api, name, vertices, faces, material):
    obj = api['panel'](name, vertices, faces, material, 'Head')
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def _ring_faces(rows, segments, reverse=False, closed=False):
    faces = []
    for row in range(rows if closed else rows-1):
        following = (row+1) % rows
        for index in range(segments):
            a = row*segments+index
            b = row*segments+(index+1) % segments
            c = following*segments+(index+1) % segments
            d = following*segments+index
            faces.append((a,d,c,b) if reverse else (a,b,c,d))
    return faces


def _crown_point(angle, height, radius_x, radius_z, pinch=0, offset=0):
    # Two front dents leave a central ridge; they fade into the straight
    # lower crown so the grosgrain band does not pinch or float.
    wrapped = math.atan2(math.sin(angle),math.cos(angle))
    dents = sum(math.exp(-((wrapped-side*.57)/.25)**2) for side in (-1,1))
    inset = .022*pinch*dents
    return (math.sin(angle)*(radius_x-inset+offset),height,
            math.cos(angle)*(radius_z-inset+offset)-.006)


def add_detective_hat(api):
    """Author all felt, brim edge and band geometry with the existing API."""
    segments = 48
    angles = [index*math.tau/segments for index in range(segments)]

    # A thin continuous annulus, including its underside, keeps the brim
    # joined to the crown. Its front drops while the outer sides turn up.
    vertices = []
    for amount, underside in ((0,False),(.45,False),(.82,False),(1,False),
                               (1,True),(0,True)):
        for angle in angles:
            front, side = math.cos(angle),math.sin(angle)
            radius_x = .144+(.219-.144)*amount
            radius_z = .131+(.186-.131)*amount
            shape = .022*side**2-.018*max(0,front)**2+.006*max(0,-front)**2
            height = 1.741+shape*amount**1.45-(.005 if underside else 0)
            vertices.append((side*radius_x,height,front*radius_z-.006))
    _smooth_panel(api,'Sculpted fedora swept brim',vertices,
                  _ring_faces(6,segments,reverse=True,closed=True),'coat-noir')

    # The crown grows above the band before tapering into the pinched front
    # and a lengthwise top valley. The valley changes the silhouette even at
    # the gameplay camera's elevated view, without separate crease strips.
    rings = [(1.740,.145,.130,0),(1.758,.145,.130,0),
             (1.782,.140,.128,.20),(1.815,.134,.122,.85),
             (1.844,.127,.116,1),(1.861,.120,.109,.65)]
    vertices = []
    for row,(height,radius_x,radius_z,pinch) in enumerate(rings):
        for angle in angles:
            depression = .014*abs(math.cos(angle))**8 if row == len(rings)-1 else 0
            vertices.append(_crown_point(angle,height-depression,radius_x,radius_z,pinch))
    for scale in (.82,.46):
        for angle in angles:
            x,y,z = _crown_point(angle,1.859,.120*scale,.109*scale,.65*scale)
            y -= .026*math.exp(-(x/.044)**2)
            vertices.append((x,y,z))
    faces = _ring_faces(8,segments)
    faces.append(tuple(reversed(range(segments))))
    center = len(vertices)
    vertices.append((0,1.831,-.006))
    for index in range(segments):
        faces.append((7*segments+index,7*segments+(index+1)%segments,center))
    crown = _smooth_panel(api,'Sculpted pinched fedora crown',vertices,faces,'coat-noir')
    crown.data.polygons[(8-1)*segments].use_smooth = False

    vertices = []
    for height,radius_x,radius_z in ((1.753,.145,.130),(1.756,.145,.130),
                                    (1.775,.1415,.1286)):
        for angle in angles:
            vertices.append(_crown_point(angle,height,radius_x,radius_z,offset=.0018))
    _smooth_panel(api,'Fedora fitted grosgrain band',vertices,_ring_faces(3,segments),'navy')
    api['box']('Hat band pin',(-.127,1.766,.063),(.026,.012,.012),'brass',.002,'Head')
