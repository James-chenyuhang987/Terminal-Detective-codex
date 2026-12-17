"""Original, meter-scale noir character surfaces. +Y up, +Z forward.

Shared skin topology is built at bind time. Curves are explicit swept meshes,
so the GLBs need neither hair simulation nor external textures or decoders.
"""
from math import cos, sin, tau, pi, exp, copysign, atan2
from random import Random
from mathutils import Vector


def ease(t):
    t = max(0., min(1., t))
    return t*t*t*(10+t*(-15+6*t))


def rounded(x, power):
    return copysign(abs(x)**power, x)


def interpolate(rows, y):
    for low, high in zip(rows, rows[1:]):
        if y <= high[0]:
            t = max(0., (y-low[0])/(high[0]-low[0]))
            return tuple(a+(b-a)*t for a,b in zip(low[1:],high[1:]))
    return rows[-1][1:]


def surface(api, name, rings, material, bone=None, cap=True, reverse=False, smooth=True):
    """Loft in ascending Y. Clockwise rings start at the forward meridian."""
    n = len(rings[0])
    assert all(len(row) == n for row in rings)
    last = (len(rings)-1)*n
    faces = []
    for row in range(0, last, n):
        for i in range(n):
            a, b = row+i, row+(i+1)%n
            faces.append((a,b,b+n,a+n))
    if cap:
        faces += [tuple(reversed(range(n))), tuple(range(last,last+n))]
    if reverse:
        faces = [tuple(reversed(face)) for face in faces]
    obj = api['panel'](name, [v for row in rings for v in row], faces, material, bone)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = len(face.vertices) == 4
    return obj


def weights(obj, index, shares):
    for name, weight in shares.items():
        if weight < 1e-6:
            continue
        group = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
        group.add([index], weight, 'REPLACE')


def loft(api, name, rows, material, bone, count=16, power=1., shape=None):
    rings = []
    for y, cx, cz, rx, rz in rows:
        ring = []
        for i in range(count):
            a = tau*i/count
            x = cx+rx*rounded(sin(a),power)
            z = cz+rz*rounded(cos(a),power)
            ring.append(shape(x,y,z,a) if shape else (x,y,z))
        rings.append(ring)
    return surface(api,name,rings,material,bone)


def sweep(api, name, points, radii, material, bone, sides=6, normal=(0,0,1), depth=1.):
    """Elliptical profile transported along a polyline without flipping."""
    points = [Vector(p) for p in points]
    axis = Vector(normal)
    rings = []
    for i,point in enumerate(points):
        tangent = (points[min(i+1,len(points)-1)]-points[max(i-1,0)]).normalized()
        cross = tangent.cross(axis)
        if cross.length < .0001:
            cross = tangent.orthogonal()
        cross.normalize()
        axis = cross.cross(tangent).normalized()
        width = radii[i] if isinstance(radii,(list,tuple)) else radii
        rings.append([point+width*(cross*sin(tau*j/sides)+axis*(depth*cos(tau*j/sides))) for j in range(sides)])
    return surface(api,name,rings,material,bone)


def cubic(points, steps):
    a,b,c,d = [Vector(p) for p in points]
    return [a*(1-t)**3+b*(3*t*(1-t)**2)+c*(3*t*t*(1-t))+d*t**3 for t in (i/steps for i in range(steps+1))]


def strand(api, name, control, radius, mat, bone='Head', normal=(0,0,1), depth=.5, steps=7, sides=5):
    pts = cubic(control, steps)
    radii = [radius*(.055+.945*(sin(pi*(.15+.85*i/steps))**.72)) for i in range(steps+1)]
    return sweep(api,name,pts,radii,mat,bone,sides,normal,depth)


def palette(api):
    # Values are linear. The detective has warm skin, a charcoal wool shell,
    # black leather shoes and saddle brown leather straps.
    for name, rgb, metal, rough in [
        ('coat-noir',(.032,.038,.048),.015,.83), ('wear',(.046,.053,.068),.015,.74),
        ('ink',(.007,.010,.016),.015,.59), ('navy',(.018,.024,.036),.01,.82),
        ('skin-warm',(.480,.234,.141),0,.59), ('skin-peach',(.620,.332,.233),0,.58),
        ('skin-olive',(.344,.182,.110),0,.62), ('skin-pale',(.56,.346,.252),0,.63),
        ('lip',(.253,.080,.056),0,.53), ('white',(.64,.65,.60),0,.32),
        ('hair-dark',(.011,.009,.010),0,.69), ('hair-brown',(.059,.029,.017),0,.74),
        ('hair-silver',(.237,.25,.249),.01,.54), ('wood',(.109,.045,.022),.02,.55),
        ('brass',(.44,.265,.108),.78,.34), ('amber',(.095,.026,.021),0,.83),
        ('wine',(.139,.024,.045),0,.79), ('paper',(.53,.566,.57),0,.79),
        ('blue',(.036,.072,.107),.02,.71),
    ]:
        material = api['MAT'][name]
        material.diffuse_color = (*rgb,1)
        bsdf = material.node_tree.nodes.get('Principled BSDF')
        for socket, value in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough),('Emission Strength',0.)]:
            bsdf.inputs[socket].default_value = value


class Portrait:
    # Horizontal anatomical sections: height, half-width, face depth, occiput.
    # Narrower angular jaw, sunken temples, raised brows and a single continuous
    # nose bridge. Sampling is denser around the lips, ala and eye sockets.
    levels = [
        (1.479,.014,.080,.052),(1.481,.025,.089,.030),(1.487,.038,.095,.006),
        (1.496,.049,.096,-.017),(1.504,.057,.094,-.034),(1.513,.062,.0945,-.048),
        (1.522,.066,.0957,-.062),(1.529,.068,.096,-.074),(1.534,.069,.0958,-.084),
        (1.541,.070,.0957,-.092),(1.547,.071,.095,-.099),(1.552,.072,.0962,-.103),
        (1.557,.073,.096,-.106),(1.564,.075,.097,-.109),(1.572,.077,.097,-.112),
        (1.581,.078,.095,-.114),(1.589,.079,.093,-.115),(1.598,.080,.092,-.115),
        (1.605,.080,.093,-.115),(1.612,.080,.095,-.115),(1.619,.079,.098,-.114),
        (1.629,.079,.096,-.112),(1.644,.080,.092,-.106),(1.664,.079,.086,-.096),
        (1.683,.072,.075,-.084),(1.698,.062,.061,-.072),(1.711,.043,.043,-.051),
        (1.719,.020,.020,-.022),
    ]

    def __init__(self, api, role, skin, hair):
        self.api, self.role, self.skin, self.hair = api, role, skin, hair
        self.width = {'detective':1., 'witness':.99, 'scientist':.984, 'security':1.09}[role]
        self.jaw = {'detective':.99, 'witness':.858, 'scientist':.96, 'security':1.09}[role]
        self.bridge = {'detective':1., 'witness':.76, 'scientist':1.09, 'security':.91}[role]
        self.eyeline = 1.598
        self.feminine = role == 'witness'

    def profile(self, y):
        w, front, back = interpolate(self.levels, y)
        return w*self.width*(1+(self.jaw-1)*(1-ease((y-1.50)/.074))), front, back

    def relief(self, x, y):
        x = abs(x)/self.width
        def mound(cx, cy, sx, sy):
            return exp(-((x-cx)/sx)**2-((y-cy)/sy)**2)
        return (
            .014*mound(0,1.584,.0105,.032)*self.bridge  # bridge
            + .018*mound(0,1.562,.011,.013)*self.bridge  # tip
            + .009*mound(.011,1.556,.006,.006)  # nostril wings
            - .002*mound(0,1.542,.003,.009)  # philtrum
            + .0024*mound(.009,1.531,.018,.013)
            - .0041*mound(.033,1.599,.019,.011)  # sockets
            + .0035*mound(.034,1.618,.021,.009)  # brow
            + .0032*mound(.044,1.577,.023,.02)  # cheek
            - .002*mound(.046,1.544,.023,.021)  # submalar plane
            + .003*mound(0,1.495,.018,.012)
        )

    def front(self, x, y):
        w, f, b = self.profile(y)
        center = (f+b)*.5
        d = max(0.,1-(abs(x)/w)**2.48)**.49
        # Spread broad planes over the malar region without the horizontal
        # banding that a single moving ellipse gives the jaw in side light.
        return center+(f-b)*.5*d+self.relief(x,y)*d

    def cranium(self):
        rings = []
        # Non-uniform spacing reserves six columns for the nasal bridge.
        xs = [-1,-.98,-.935,-.86,-.78,-.7,-.61,-.53,-.45,-.38,-.31,-.24,-.18,-.12,-.067,0,
               .067,.12,.18,.24,.31,.38,.45,.53,.61,.7,.78,.86,.935,.98,1]
        for y, *_ in self.levels:
            w, f, b = self.profile(y)
            row = [(x*w,y,self.front(x*w,y)) for x in xs]
            row += [(w*cos(i*pi/12),y,(f+b)*.5-(f-b)*.5*sin(i*pi/12)) for i in range(1,12)]
            rings.append(row)
        mesh = surface(self.api, 'Orbital planes and mandibular arch', rings, self.skin)
        for i,(x,y,z) in enumerate(v for row in rings for v in row):
            jaw = (1-ease((y-1.511)/.021))*(.65+.35*ease((z+.02)/.08))
            weights(mesh,i,{'Head':1-jaw,'Jaw':jaw})
        # Trapezius sweep and neck merge inside the lower jaw.
        loft(self.api,'Neck and tendons',[
            (1.357,0,-.018,.095,.073),(1.409,0,-.018,.073,.065),
            (1.443,0,-.014,.056,.057),(1.485,0,-.012,.052,.052),
            (1.528,0,-.008,.056,.057),(1.557,0,-.004,.060,.055),
        ], self.skin,'Head',20)

    def ear(self, side):
        api = self.api
        x = side*.078*self.width
        api['ellipsoid']('Pinna',(x,1.579,-.001),(.014,.031,.017),self.skin,'Head',10,6)
        api['ellipsoid']('Ear concha',(x+side*.009,1.58,.006),(.005,.016,.008),'lip','Head',8,4)
        strand(api,'Ear helix',[(x+side*.006,1.555,.005),(x+side*.024,1.597,-.027),
               (x+side*.012,1.619,.019),(x+side*.006,1.581,.014)],.0045,self.skin,normal=(side,0,0),depth=.78)
        if self.feminine:
            api['ellipsoid']('Stud',(x+side*.007,1.551,.005),(.005,.005,.005),'brass','Head',8,4)

    def eye(self, side):
        api = self.api
        cx, y = .0325*self.width, self.eyeline
        mobile = self.role == 'detective'
        suffix = '.L' if side < 0 else '.R'
        iris = 'Iris'+suffix if mobile else 'Eyelids'
        half = .0154 if self.feminine else .0148
        brow = 'hair-brown' if self.role == 'scientist' else self.hair
        rise = .006 if self.feminine else .0058 if mobile else .0051
        def point(t, h, lift):
            x = side*(cx+half*t)
            yy = y+.0015*t+h*rise*(1-t*t)
            # A shallow corneal dome. All details follow the same eye surface.
            dome = .00165 if mobile else .0032
            return (x,yy,max(self.front(x,yy),self.front(x,y))+.001+lift+dome*(1-t*t)*(1-h*h))
        ts = [-1+i/6 for i in range(13)]
        verts = [point(t,h,0) for h in (-.78,0,1) for t in ts]
        faces = [(i,i+1,i+14,i+13) for r in (0,13) for i in range(r,r+12)]
        obj = api['panel']('Almond eye aperture',verts,[face[::side] for face in faces],'white','Eyelids')
        for face in obj.data.polygons: face.use_smooth = True
        for h,width,material,offset in [(1,.00135,'ink',.00065),(-.78,.00105,self.skin,.0005)]:
            upper = mobile and h == 1
            margin = sweep(api,'Lid margin',[point(t,h,.00145 if upper else offset) for t in ts],
                           [width*(1-.68*t*t) for t in ts],material,None if upper else 'Eyelids',5)
            if upper:
                # Only the middle travels the full distance. Pin both canthi
                # so the lid flattens, then curves down as the eye closes.
                for i,t in enumerate(ts):
                    for j in range(5):
                        weights(margin,i*5+j,{'Head':t*t,'UpperLids':1-t*t})
        # Trim the iris at both lids. Its two edges terminate on the same
        # contours as the sclera, avoiding the bulging sphere look.
        for radius,material,lift in [(.0059,'hair-brown',.0005),(.0039,'ink',.0011)]:
            if mobile:
                lift += .00035
            points=[]
            for i in range(16):
                a = tau*i/16
                t = radius*sin(a)/half
                h = min(.94,max(-.75,(.0006+radius*cos(a))/(rise*(1-t*t))))
                if mobile:
                    h = min(.87,max(-.66,h))
                points.append(point(t,h,lift))
            points.append(point(0,.1,lift+.00035))
            api['panel']('Iris and pupil',points,[(16,(i+1)%16,i)[::side] for i in range(16)],material,iris)
        glint = point(side*-.14,.49,.0022 if mobile else .0018)
        api['ellipsoid']('Corneal light',glint,(.00115,.00115,.00068),'white',iris,6,4)
        points = []
        for i in range(9):
            t=i/8
            x=side*(.014+.049*t)*self.width
            yy=1.612+(.008 if self.feminine else .0005)+.007*sin(t*pi*.88)-.004*t**5
            if mobile: yy += .0015*(1-t)**2
            if self.role == 'scientist': yy += .006
            if self.role == 'security': yy -= .003*sin(pi*t)
            points.append((x,yy,self.front(x,yy)+.0014))
        sweep(api,'Tapered brow',points,[.0017,.0031,.0034,.0034,.0031,.0027,.0021,.0015,.0004],brow,
              'Brow'+suffix if mobile else 'Head',6,depth=.49)
        x=side*.0096
        api['ellipsoid']('Nostril',(x,1.553,self.front(x,1.553)+.0001),(.0034,.00125,.0015),'lip','Head',8,4)

    def lips(self):
        api = self.api
        xs = [i/10 for i in range(-10,11)]
        def bind_lip(obj, base):
            if self.role != 'detective':
                return
            # Keep the centre seam closed. The upper and lower edges share
            # the same falloff into each corner while the jaw can still open.
            for vertex in obj.data.vertices:
                x = vertex.co.x
                amount = ease((abs(x)-.006)/.017)
                corner = 'LipCorner.L' if x<0 else 'LipCorner.R'
                weights(obj,vertex.index,{base:1-amount,corner:amount})
        def contour(t, h):
            x = t*(.0225 if self.feminine else .024)
            split = 1.5282+.0012*sin(abs(t)*pi)+(.0012 if self.feminine else -.0013)*t*t
            bow = .0040+.0019*sin(abs(t)*pi*2)
            y = split+(1-t*t)*h*(bow if h>0 else .0046)
            return (x,y,self.front(x,y)+.00028+(.0026-.0011*abs(h))*(1-t*t))
        for h,bone in [(1,'Head'),(-1,'Jaw')]:
            row = [contour(t,v) for v in (0,h*.52,h) for t in xs]
            obj = api['panel']('Vermilion edge', row, [(i,i+1,i+22,i+21)[::h] for r in (0,21) for i in range(r,r+20)],
                               'lip',None if self.role=='detective' else bone)
            bind_lip(obj,bone)
        seam = sweep(api,'Lip seam',[contour(t,0) for t in xs],[.00095*(1-.75*t*t) for t in xs],
                     'hair-brown',None if self.role=='detective' else 'Head',4)
        bind_lip(seam,'Head')

    def build(self):
        self.cranium()
        for side in (-1,1):
            self.ear(side)
            self.eye(side)
        self.lips()


def hair_style(portrait):
    """Volume follows a swept hairline with individually tapered silhouette locks."""
    role, api, hair = portrait.role, portrait.api, portrait.hair
    scale = portrait.width
    random = Random(952+len(role))
    detective = role == 'detective'
    witness = role == 'witness'
    cropped = role == 'security'
    lift = .009 if detective else .001 if cropped else .005
    def root(a):
        front = max(0.,cos(a))
        return 1.516+.097*ease((cos(a)+.47)/.64)+.054*front**2-.029*exp(-((abs(sin(a))-.92)/.09)**2)*front
    rings = []
    for i in range(13):
        row=[]
        for j in range(32):
            a = tau*j/32
            t = i/12
            y = root(a)+(1.719-root(a))*t
            w,f,b = portrait.profile(y)
            vol = (1. if cropped else 1.55)*(.003+.0065*sin(pi*t))
            x = sin(a)*(w+vol)
            z = (f+b)*.5+cos(a)*((f-b)*.5+vol)
            if cos(a)>0:
                z = portrait.front(sin(a)*w,y)+cos(a)*vol
            row.append((x,y+t*(lift+.003)+.002*sin(4*a)*(1-t),z))
        rings.append(row)
    # Fold the hairline just inside the skull, keeping the nape and forehead clean.
    rings.insert(0,[(x*.89,y+.002,z*.91) for x,y,z in rings[0]])
    surface(api,'Shaped hairline',rings,hair,'Head')
    def lock(points,width,normal=(0,0,1),depth=.56,n=7):
        strand(api,'Swept lock',[(x*scale,y,z) for x,y,z in points],width,hair,normal=normal,depth=depth,steps=n)
    def on_scalp(x,y,z,offset):
        # Project the guide along its ray from the cranium center. Control
        # values below the hairline retain their natural loose ends.
        yy = min(y,1.718)
        w,f,b=portrait.profile(yy)
        mid=(f+b)/2
        angle=atan2(x/w,(z-mid)/(.5*(f-b)))
        a=sin(angle)
        c=cos(angle)
        sx=w*a
        sz=portrait.front(sx,yy) if c>0 else mid+(f-b)*.5*c
        dist=min(1., max(0,(1.735-y)/.051))
        return Vector((sx+a*offset*dist,y+offset*(1-dist),sz+c*offset*dist))
    def flow(a0,a1,y0,tip,w,drift,offset,steps=7):
        pts=[]
        for j in range(steps+1):
            t=j/steps
            a=a0+(a1-a0)*t+drift*sin(pi*t)
            y=y0+(tip-y0)*(.22*t+.78*t*t)
            x,z=sin(a)*.095, cos(a)*.116
            pt=on_scalp(x,y,z,offset+.006*sin(pi*t))
            fall=ease((t-.67)/.33)
            if tip < 1.60:
                pt.x+=fall*.006*sin(a)
                pt.z+=fall*.01*cos(a)
            pts.append(pt)
        radii=[w*(.025+.975*sin(pi*(.14+.86*j/steps))**.9) for j in range(steps+1)]
        sweep(api,'Layered hair',pts,radii,hair,'Head',5,(sin(a0),.7,cos(a0)),.44)
    # Crown to nape. Shifts in length and tangent keep the silhouette broken.
    count=19 if detective else 14
    for i in range(count):
        t=i/(count-1)
        a=1.19+3.91*t
        if witness:
            a=1.36+3.56*t
        tip=root(a)+random.uniform(-.01,.024)
        if detective: tip-=.016
        flow(a-.48+.24*sin(i),a+random.uniform(-.12,.12),1.712+random.uniform(-.015,.006),
            tip,random.uniform(.011,.021),random.uniform(-.28,.08),random.uniform(.006,.011),6)
    if detective:
        for side,count in [(-1,9),(1,5)]:
            for i in range(count):
                t=i/(count-1)
                end=side*(.045+1.56*t)+.12
                flow(.42+side*(.29*t+.35),end,1.717-random.random()*.008,
                    1.626+.03*sin(4*t)-.028*t+random.uniform(-.014,.01),
                    random.uniform(.009,.018),side*random.uniform(.16,.57),.011+random.uniform(.001,.007))
        for points in [
            [(-.013,1.717,-.043),(-.088,1.767,.002),(-.118,1.649,-.047),(-.09,1.622,-.067)],
            [(.002,1.712,-.053),(.058,1.748,-.026),(.122,1.674,.028),(.09,1.599,.009)],
            [(.014,1.713,.02),(-.03,1.746,.111),(-.089,1.706,.087),(-.081,1.64,.058)],
            [(.012,1.706,.054),(-.059,1.733,.112),(-.062,1.631,.102),(-.047,1.595,.098)],
            [(.013,1.7,.064),(-.013,1.706,.111),(-.027,1.638,.122),(-.016,1.618,.114)],
            [(.019,1.71,.056),(.064,1.706,.103),(.075,1.662,.091),(.054,1.596,.098)],
            [(-.01,1.703,.06),(-.081,1.71,.072),(-.102,1.658,.046),(-.087,1.602,.039)],
        ]:
            lock(points,.0057,depth=.55,n=6)
    else:
        for i in range(12):
            t=i/11
            a=-1.4+2.8*t
            flow(a+(.85 if not witness else .04),a,1.716-random.random()*.004,
                root(a)+random.uniform(-.006,.007),.017,
                random.uniform(-.11,.09)+(.05 if witness else .23),.007 if cropped else .011,6)
    for side in (-1,1):
        if witness:
            lock([(.01,1.675,.09),(.107*side,1.686,.074),(.087*side,1.598,.064),(.066*side,1.513,.051)],.017,normal=(side,0,1),n=10)
        if detective:
            flow(side*.64,side*1.30,1.694,1.567,.012,.02,.009,6)
    if witness:
        loft(api,'Pinned chignon',[(1.541,0,-.113,.021,.020),(1.556,0,-.119,.046,.046),(1.59,0,-.128,.062,.056),
            (1.626,0,-.125,.057,.048),(1.658,0,-.109,.029,.024)],hair,'Head',16)
        sweep(api,'Hair pin',[(-.058,1.617,-.146),(.02,1.614,-.163),(.083,1.623,-.14)],.0032,'brass','Head')


def spectacles(api):
    for side in (-1,1):
        pts = []
        for i in range(17):
            a = tau*i/16
            x = (.037+.027*rounded(sin(a),.75))*side
            pts.append((x,1.596+.019*rounded(cos(a),.8),.119-abs(x)*.195))
        sweep(api,'Wire frame',pts,.0019,'ink','Head',5)
        sweep(api,'Temple arm',[(side*.064,1.602,.107),(side*.078,1.605,.090),(side*.087,1.602,.002),(side*.087,1.58,-.012)],.0022,'ink','Head',5,(0,1,0))
    sweep(api,'Bridge',[(-.011,1.6,.117),(0,1.605,.118),(.011,1.6,.117)],.0017,'brass','Head',5)


def hand(api,role,skin,side,suffix):
    bone = 'Hand.'+suffix
    mat = 'ink' if role=='security' else skin
    cx,cy,cz = api['glove_point']((side*.327,.923,.047),role)
    # Palm runs in the sagittal plane, thumb forward. Staggered knuckles and
    # a loose curl keep all five fingertips readable from three-quarter views.
    def local(u,v,w):
        return (cx+u*side,cy-v,cz+w)
    rows = []
    for h,x,z,rx,rz in [(.088,-.001,.014,.013,.029),(.076,.002,.013,.019,.037),
                        (.046,.003,.010,.021,.040),(.017,0,.006,.022,.032),(-.016,0,0,.025,.030)]:
        a,b,c = local(x,h,z)
        rows.append((b,a,c,rx,rz))
    loft(api,'Metacarpals',rows,mat,bone,12,.85)
    for index,length in enumerate([.069,.078,.071,.056]):
        z=.041-index*.0185
        r=[.0098,.0102,.0094,.0081][index]
        start=.071+index*.002
        pts=[local(u,start+v*length,z+w) for u,v,w in [
            (.002,0,0),(.000,.27,.001),(-.005,.55,.002),
            (-.015,.84,.004),(-.021,.97,.005),(-.024,1,.005)]]
        digits = sweep(api,'Phalanges',pts,[r,r*1.05,r*.93,r*.85,r*.7,r*.34],mat,
                       None if role=='detective' else bone,7)
        if role == 'detective':
            # Blend out of the knuckles. The little finger closes a little
            # more than the index, with the thumb attached to the palm.
            for j in range(len(pts)*7):
                bend = ease((j//7)/3) * (.72 + .09*index)
                weights(digits,j,{bone:1-bend,'Fingers.'+suffix:bend})
    sweep(api,'Opposing thumb',[local(*q) for q in [(-.007,.025,.021),(-.015,.045,.042),(-.021,.059,.056),
        (-.028,.083,.063),(-.029,.094,.061),(-.029,.097,.06)]],[.014,.014,.012,.010,.009,.005],mat,bone,8)


def shoe(api,side,suffix):
    """Tapered last, distinct toe box, heel counter and a rolled welt.
    The two flat contact edges match the heel and toe pivots of the IK solver.
    """
    bone = 'Foot.'+suffix
    x = side*.112
    last = [(0,.1835),(.028,.1835),(.045,.171),(.056,.144),(.059,.108),(.056,.067),(.052,.024),
            (.049,-.025),(.042,-.056),(.024,-.0695),(0,-.0695),(-.024,-.0695),(-.043,-.056),
            (-.047,-.03),(-.045,.016),(-.051,.057),(-.058,.099),(-.055,.143),(-.046,.17),(-.028,.1835)]
    for name,sections,material in [
        ('Leather outsole',[(0,1),(.008,1.01),(.026,1.01),(.03,.98)],'ink'),
        ('Stacked welt',[(.025,.995),(.028,1.022),(.033,1.008),(.035,.961)],'wood'),
    ]:
        rings=[]
        for y,k in sections:
            rings.append([(x+side*u*k,y,.057+(z-.057)*k) for u,z in last])
        surface(api,name,rings,material,bone,reverse=side<0)
    rings=[]
    for y,k,pull,instep in [(.031,.97,0,0),(.043,.971,0,0),(.061,.947,0,.006),
           (.074,.88,.043,.015),(.082,.85,.13,.036),(.091,.82,.34,.049),
           (.120,.82,.80,.036),(.159,.825,1,.003),(.179,.85,1,0)]:
        pts=[]
        for j,(u,z) in enumerate(last):
            a = tau*j/len(last)
            advance = max(0,(z-.047)/.1365)
            u1 = u*k*(1-pull)+.047*sin(a)*pull
            z1 = (.053+(z-.053)*k)*(1-pull)+(.003+.061*cos(a))*pull
            pts.append((x+side*u1,y+instep*(1-advance),z1))
        rings.append(pts)
    surface(api,'Sculpted derby boot',rings,'ink',bone,reverse=side<0)
    for i in range(4):
        y,z = .098+.009*i,.122-.014*i
        sweep(api,'Waxed lace',[(x-.03,y-.003,z-.008),(x,y+.001,z),(x+.03,y-.003,z-.008)],.0023,'wear',bone,4,normal=(0,1,0))


def slacks(api,side,suffix):
    rows = [
        (.130,.112,.006,.055,.068),(.157,.112,.004,.056,.065),(.178,.112,.002,.055,.065),
        (.188,.112,.004,.057,.062),(.209,.112,.003,.054,.058),(.227,.112,.000,.057,.061),
        (.277,.112,.001,.056,.059),(.37,.112,.002,.064,.073),(.429,.112,.006,.065,.076),
        (.474,.112,.012,.063,.068),(.497,.112,.018,.066,.072),(.518,.112,.013,.065,.073),
        (.545,.112,.016,.067,.076),(.578,.112,.019,.067,.079),(.632,.112,.016,.072,.085),
        (.722,.110,.013,.080,.089),(.807,.105,.009,.089,.098),(.873,.089,.008,.098,.096),
        (.927,.085,.001,.095,.098),(.986,.080,-.003,.092,.094)]
    def shape(x,y,z,a):
        # A pressed crease below the knee and short bias folds at the ankle.
        fold = exp(-((y-.19)/.038)**2)+exp(-((y-.508)/.061)**2)
        return x,y+.008*fold*sin(2*a+side*y*44),z+.0045*max(0,cos(a))**20+.003*fold*sin(3*a+y*80)
    obj=loft(api,'Tapered trousers '+suffix,[(y,x*side,z,rx,rz) for y,x,z,rx,rz in rows],'navy',None,16,.92,shape)
    for i,v in enumerate(obj.data.vertices):
        y=v.co.z
        foot=1-ease((y-.139)/.095)
        thigh=ease((y-.467)/.16)
        weights(obj,i,{'Foot.'+suffix:foot,'Shin.'+suffix:1-foot-thigh,'Thigh.'+suffix:thigh})


class Tailor:
    def __init__(self, api, role, coat):
        self.api, self.role, self.coat = api, role, coat
        self.detective = role == 'detective'
        self.scientist = role == 'scientist'
        self.witness = role == 'witness'
        self.long = self.detective or self.scientist
        self.width, self.depth = {'detective':(1,1),'witness':(.945,.93),'security':(1.055,1.045),'scientist':(.97,.94)}[role]
        self.facing = 'wear' if self.detective else 'navy' if not self.scientist else 'white'
        base = [
            (.966,.185,.115,-.001),(1.004,.185,.116,0),(1.052,.177,.112,-.001),
            (1.094,.171,.109,-.003),(1.138,.169,.111,-.004),(1.172,.174,.118,-.005),
            (1.225,.185,.128,-.003),(1.255,.191,.135,-.001),(1.288,.198,.135,.001),
            (1.32,.209,.130,.000),(1.353,.220,.117,-.004),(1.378,.214,.109,-.009),
            (1.395,.187,.098,-.014),(1.408,.150,.085,-.015),(1.424,.111,.076,-.014),
            (1.44,.078,.065,-.011)]
        self.body = [(y,rx*self.width,rz*self.depth,cz) for y,rx,rz,cz in base]

    def cloth_point(self,y,angle):
        w,d,center=interpolate(self.body,y)
        fold = (.0025*sin(8*angle+4*y)+.002*cos(13*angle-7*y))*ease((1.33-y)/.18)
        return ((w+fold)*rounded(sin(angle),.89),y,center+(d+fold)*rounded(cos(angle),.91))

    def depth_at(self, x, y, side=1):
        w,d,center=interpolate(self.body,y)
        return center+side*d*max(0,1-(abs(x)/w)**(2/.89))**(.91/2)

    def shell(self):
        api, coat = self.api, self.coat
        rings = [[self.cloth_point(y,tau*i/24) for i in range(24)] for y,*_ in self.body]
        surface(api,'Fitted jacket shell',rings,coat,'Spine')
        loft(api,'Trouser seat',[(.845,0,-.005,.069,.042),(.865,0,-.012,.113,.079),
             (.923,0,-.01,.165,.102),(.976,0,-.007,.171,.104),(1.012,0,0,.163,.097)],'navy','Hips',20,.84)
        # Narrow band under the lapels and a folded collar rising behind the ears.
        loft(api,'Shirt collar',[(1.379,0,-.008,.081,.075),(1.422,0,-.012,.076,.068),
             (1.462,0,-.012,.068,.062),(1.467,0,-.012,.066,.061)],'ink' if self.detective else 'navy','Spine',20)
        if self.long or self.witness:
            rings=[]
            for t in [0,.08,.38,.75,.96,1]:
                ring=[]
                for j in range(24):
                    a=tau*j/24
                    y=1.394+.097*t-.109*t*ease((cos(a)+.13)/1.13)
                    if not self.detective:
                        y-=.038*t
                    ring.append(((.088+.019*t)*sin(a),y,-.016+(.086+.017*t)*cos(a)))
                rings.append(ring)
            surface(api,'Turned standing collar',rings,coat,'Spine',cap=False)
            for side in (-1,1):
                self.lapel(side)
        if self.long:
            self.tails()
        else:
            loft(api,'Jacket hem',[(.912,0,-.004,.194,.124),(.923,0,-.005,.196,.126),
                (.962,0,-.002,.194,.127),(1.016,0,-.001,.185,.12)],coat,'Hips',24,.87)
        if self.detective:
            # Dark garnet silk, with its tip weighted separately from the wool.
            loft(api,'Cravat',[(1.185,0,.120,.003,.003),(1.213,0,.128,.021,.007),
                (1.272,0,.137,.020,.009),(1.335,0,.124,.014,.008),(1.385,0,.09,.012,.01)],
                'amber','Spine',10,.7)
            loft(api,'Silk knot',[(1.345,0,.124,.012,.008),(1.365,0,.124,.02,.014),(1.381,0,.112,.022,.012)],'amber','Spine',10,.73)
            self.yoke()
            self.satchel()
        elif self.scientist:
            spectacles(api)
            self.pocket(-1,1.243)
            for i in range(2):
                x = -.123+.016*i
                api['rod']('Clip pen',(x,1.247,.119),(x,1.29,.117),.0045,'brass' if i else 'ink','Spine',vertices=6)
        elif self.witness:
            for side in (-1,1):
                sweep(api,'Chain',[(side*.051,1.412,.066),(side*.048,1.383,.098),
                    (side*.035,1.359,.118),(0,1.318,.136)],.0018,'brass','Spine',5)
            api['ellipsoid']('Locket',(0,1.31,.136),(.009,.013,.005),'brass','Spine',8,5)
        else:
            self.uniform()
        for side in (-1,1):
            for y in ([1.06,1.145,1.229] if self.detective else [1.04,1.124,1.205]):
                if side<0 and not self.detective:
                    continue
                x = side*(.053+.024*(y-1.06)) if self.detective else 0
                z = self.depth_at(x,y)+.005
                api['rod']('Horn button',(x,y,z-.004),(x,y,z+.003),.009,'ink','Spine',vertices=10)
                api['rod']('Button eye',(x,y,z+.002),(x,y,z+.004),.003,'brass','Spine',vertices=6)
            # Welt set at an angle so the pocket follows the natural hand line.
            pts = []
            for i in range(5):
                x=side*(.096+.014*i)*self.width
                y=1.027+.019*i
                pts.append((x,y,self.depth_at(x,y)+.006))
            sweep(api,'Welt pocket',pts,.008,self.facing,'Spine',6,depth=.5)

    def lapel(self, side):
        # Alternating ridges and recessed folded edges. Cut each notch as
        # a real contour on the shell instead of a flat triangular decal.
        sections = [(1.128,.008,.010,.003),(1.213,.014,.056,.009),
                    (1.286,.027,.106,.014),(1.335,.042,.141,.017),
                    (1.351,.05,.113,.017),(1.369,.055,.149,.015),
                    (1.407,.059,.115,.012),(1.434,.064,.094,.011)]
        rows = []
        for y,inner,outer,roll in sections:
            row=[]
            for t in [0,.125,.43,.79,1]:
                x=side*(inner+(outer-inner)*t)*self.width
                z=self.depth_at(x,y)+.006+roll*(.32+sin(t*pi))+.022*ease((y-1.39)/.05)
                row.append((x,y,z))
            rows.append(row)
        n = len(rows[0])
        faces=[(j,j+1,j+n+1,j+n)[::side] for i in range(len(rows)-1) for j in range(i*n,(i+1)*n-1)]
        obj=self.api['panel']('Notched lapel',[point for row in rows for point in row],faces,self.facing,'Spine')
        for p in obj.data.polygons: p.use_smooth=True
        sweep(self.api,'Folded wool edge',[row[0] for row in rows],.0033,self.coat,'Spine',5)
        sweep(self.api,'Lapel piping',[row[-1] for row in rows],.0023,self.coat,'Spine',5)

    def tails(self):
        # One connected back. The front opens below the button line to clear
        # the advancing knee. A shared center strip blends both coat bones.
        hem=.56 if self.detective else .707
        n = 29
        rings=[]
        for y,rx,rz,gap in [(hem,.234,.195,1.18),(hem+.012,.233,.195,1.17),
             (hem+.058,.230,.19,1.14),(.786,.224,.18,1.10),(.835,.221,.18,.97),
             (.882,.218,.18,.70),(.923,.21,.158,.34),(.972,.201,.138,.10),
             (1.007,.19,.121,.04),(1.032,.182,.114,.018),(1.052,.172,.105,.012)]:
            row=[]
            free=ease((1.038-y)/.408)
            for i in range(n):
                a=gap+(tau-2*gap)*i/(n-1)
                pleat=free*(.006*sin(12*a+.75*y)+.004*sin(17*a-y))
                x=(rx+pleat)*sin(a)
                z=(rz+pleat)*cos(a)-.014*free
                row.append((x,y+.008*free*sin(3*a+.8),z))
            rings.append(row)
        # A solid return edge and lining makes both sides visible while turning.
        verts=[v for row in rings for v in row]
        count=len(verts)
        verts += [(x*.983,y,z*.981) for x,y,z in verts]
        faces=[]
        for row in range(len(rings)-1):
            for i in range(n-1):
                a=row*n+i
                # Both sides of the lining need the same diagonal. Reversing
                # a non-planar quad can otherwise put lining through the wool.
                for face in [(a,a+1,a+n+1),(a,a+n+1,a+n)]:
                    faces.extend([face,tuple(v+count for v in reversed(face))])
        outer=list(range(n))+list(range(2*n-1,count,n))+list(range(count-2,count-n-1,-1))+list(range(count-2*n,0,-n))
        for a,b in zip(outer,outer[1:]+outer[:1]):
            faces.append((a,a+count,b+count,b))
        obj=self.api['panel']('Continuous back and lined fronts',verts,faces,self.coat)
        for face in obj.data.polygons:
            face.use_smooth=face.index < 4*(len(rings)-1)*(n-1)
        for i,(x,y,z) in enumerate(verts):
            upper = ease((y-.975)/.06)
            hip = (1-upper)*ease((y-.82)/.158)
            free = 1-hip-upper
            right = ease((x+.055)/.11)
            # The folded leading edge follows the moving thigh at the hip.
            # Keep the back vent and the lower lining free to swing behind it.
            carry=.88*ease((z-.034)/.085)*ease((y-.754)/.096)*(1-ease((y-.912)/.062))
            weights(obj,i,{'Coat.L':free*(1-right)*(1-carry),'Coat.R':free*right*(1-carry),
                'Hips':hip*(1-carry),'Spine':upper,'Thigh.R' if x>0 else 'Thigh.L':carry})

    def yoke(self):
        # Curved rear storm shield, dart down the back and sleeve tabs.
        a0 = pi*.61
        rows=[]
        for y in (1.257,1.269,1.312,1.358,1.389,1.405):
            row=[]
            for i in range(17):
                a = a0+(tau-2*a0)*i/16
                x,h,z=self.cloth_point(y-.038*sin(pi*i/16)*ease((1.36-y)/.08),a)
                row.append((x*1.024,h,z-.010))
            rows.append(row)
        obj=self.api['panel']('Curved storm shield',[p for row in rows for p in row],
            [(a,a+1,a+18,a+17) for i in range(len(rows)-1) for a in range(i*17,i*17+16)],self.coat,'Spine')
        for face in obj.data.polygons: face.use_smooth=True
        sweep(self.api,'Storm seam',rows[0],.0026,'wear','Spine',5)
        for side in (-1,1):
            pts=[]
            for y in [1.016,1.063,1.107,1.16,1.20,1.262]:
                x=side*(.12-.021*sin((y-1.015)*14))
                pts.append((x,y,self.depth_at(x,y,-1)-.0038))
            sweep(self.api,'Back princess seam',pts,.002,'wear','Spine',4)
        loft(self.api,'Back belt',[(1.004,0,0,.191,.122),(1.01,0,0,.192,.123),
            (1.047,0,0,.184,.119),(1.052,0,0,.182,.116)],'coat-noir','Spine',24,.88)

    def pocket(self, side, y):
        x=.114*side
        z=self.depth_at(x,y)+.009
        pocket=self.api['box']('Chest pocket',(x,y-.036,z),(.070,.084,.018),self.coat,.008,'Spine')
        pocket.rotation_euler.z=-side*.36

    def uniform(self):
        api=self.api
        for side in (-1,1):
            self.pocket(side,1.257)
            api['box']('Pocket flap',(side*.114,1.26,.143),(.079,.024,.012),'navy',.006,'Spine')
            api['box']('Shoulder rank',(side*.181,1.402,-.013),(.065,.012,.060),'navy',.005,'Spine')
        api['ellipsoid']('Shield',(-.109,1.292,.13),(.016,.021,.005),'brass','Spine',8,5)
        api['ellipsoid']('Earpiece',(-.095,1.577,.002),(.009,.017,.014),'ink','Head',8,5)
        sweep(api,'Earpiece cable',[(-.091,1.585,.002),(-.097,1.55,.025),(-.069,1.534,.077),(-.041,1.531,.102)],.0025,'ink','Head',6)
        loft(api,'Service belt',[(.968,0,-.002,.201,.13),(1.010,0,-.001,.195,.127)],'ink','Hips',24,.87)
        api['box']('Buckle',(0,.989,.131),(.055,.038,.01),'brass',.008,'Hips')

    def satchel(self):
        api=self.api
        # Rear hip placement keeps the arm swing free. The left hand can pass
        # beside the bag and the right wrist can reach the face during Talk.
        cx=-.094
        loft(api,'Gusseted field satchel',[
            (.777,cx,-.213,.089,.032),(.785,cx,-.212,.114,.049),
            (.805,cx,-.213,.124,.053),(.925,cx,-.21,.124,.055),
            (.957,cx,-.209,.121,.051),(.971,cx,-.211,.108,.037)],'wood','Hips',20,.48)
        loft(api,'Rounded saddle flap',[
            (.844,cx,-.263,.054,.009),(.853,cx,-.265,.096,.011),(.876,cx,-.265,.12,.012),
            (.944,cx,-.257,.125,.017),(.962,cx,-.23,.124,.038),(.98,cx,-.211,.11,.034),
            (.987,cx,-.206,.089,.014)],'wood','Hips',16,.52)
        for side in (-1,1):
            x=cx+.073*side
            api['box']('Closure strap',(x,.869,-.277),(.025,.099,.012),'wood',.005,'Hips')
            for sign in (-1,1):
                api['box']('Clasp bar',(x,.853+.016*sign,-.285),(.036,.005,.005),'brass',.001,'Hips')
                api['box']('Clasp rail',(x+.0155*sign,.853,-.285),(.005,.03,.005),'brass',.001,'Hips')
            api['rod']('Buckle pin',(x,.838,-.29),(x,.855,-.29),.0022,'brass','Hips',vertices=5)
            for y in (.814,.895):
                api['rod']('Rivet',(x,y,-.281),(x,y,-.286),.003,'brass','Hips',vertices=6)
            for z in (-.187,-.23):
                api['rod']('Shoulder ring rail',(cx+side*.112,.948,z),(cx+side*.112,.982,z),.003,'brass','Hips',vertices=6)
            api['rod']('Shoulder ring',(cx+side*.112,.982,-.23),(cx+side*.112,.982,-.187),.003,'brass','Hips',vertices=6)
        # The strap follows the chest in front and rests on the storm flap
        # behind the shoulder. Avoid a straight chord through the body.
        path=[(-.207,.969,-.222),(-.200,1.008,-.125),(-.189,1.034,-.04),
              (-.178,1.055,.049),(-.148,1.098,.09),(-.097,1.159,.123),
              (-.052,1.207,.153),(.005,1.27,.158),(.049,1.32,.155),(.082,1.365,.143),
              (.114,1.397,.099),(.14,1.409,.047),(.145,1.411,-.008),
              (.144,1.397,-.067),(.129,1.377,-.113),(.106,1.326,-.139),(.081,1.27,-.148),
              (.043,1.19,-.139),(.028,1.106,-.134),(.015,1.03,-.153),(.018,.976,-.205)]
        rows=[]
        for i,p in enumerate(path):
            tangent=(Vector(path[min(len(path)-1,i+1)])-Vector(path[max(0,i-1)])).normalized()
            outside=Vector((-1,0,0) if i<=3 else (0,0,1) if i<=10 else (0,1,0) if i<=13 else (0,0,-1))
            w=tangent.cross(outside).normalized()
            d=w.cross(tangent).normalized()
            rows.append([Vector(p)+w*u+d*v for u,v in [(-.018,.004),(.018,.004),(.018,-.004),(-.018,-.004)]])
        obj=surface(api,'Crossbody messenger strap',rows,'wood',smooth=False)
        for i,pt in enumerate(v for row in rows for v in row):
            chest=ease((pt.y-.985)/.085)
            weights(obj,i,{'Spine':chest,'Hips':1-chest})
        for i,j in [(0,1),(1,2),(2,3),(3,0)]:
            frame=[(-.112,1.171,.132),(-.079,1.141,.132),(-.053,1.171,.144),(-.086,1.201,.144)]
            api['rod']('Strap slider',frame[i],frame[j],.0034,'brass','Spine',vertices=6)


def sleeve(api,role,coat,side,suffix):
    detective = role == 'detective'
    # The entire sleeve is a single surface with biased gathers at the elbow
    # and wrist. The broad crown eases into the clavicle without a separate cap.
    sections=[
        (.917,.327,.049,.039,.043),(.923,.326,.048,.043,.047),
        (.947,.325,.044,.044,.05),(.963,.324,.042,.042,.047),
        (.973,.323,.039,.047,.052),(.985,.322,.036,.046,.05),
        (1.01,.318,.03,.051,.055),(1.03,.316,.028,.052,.058),
        (1.05,.314,.024,.055,.061),(1.07,.312,.021,.056,.060),
        (1.09,.310,.016,.057,.062),(1.10,.309,.015,.059,.063),
        (1.11,.308,.012,.059,.064),(1.12,.307,.011,.059,.064),
        (1.13,.305,.010,.060,.065),(1.15,.300,.01,.059,.064),
        (1.17,.296,.009,.061,.067),(1.19,.29,.009,.063,.068),
        (1.21,.284,.007,.064,.072),(1.23,.279,.006,.065,.074),
        (1.258,.277,.004,.065,.075),(1.282,.274,.001,.064,.077),
        (1.308,.260,0,.071,.082),(1.334,.251,-.001,.075,.087),
        (1.356,.237,-.004,.076,.087),(1.373,.218,-.005,.074,.081),
        (1.388,.194,-.007,.066,.072),(1.397,.173,-.011,.048,.062),
        (1.401,.163,-.012,.032,.043)]
    n=16
    rings=[]
    for y,x,z,rx,rz in sections:
        width = 1+(api['DETECTIVE_SLEEVE_WIDTH']-1)*(1-ease((y-1.29)/.10)) if detective else 1
        width *= .86+.065*ease((1.035-y)/.12)+.05*ease((y-1.25)/.125)
        x -= api['sleeve_inset'](y,role)*(1-ease((y-1.341)/.083))
        height = api['arm_point']((x,min(y,1.35),z),role)[1]+max(y-1.35,0.)
        row=[]
        for i in range(n):
            a=tau*i/n
            # Shallow longitudinal folds follow the extended outer arm.
            crease=.0010*sin(5*a+y*15)*ease((1.36-y)/.12)
            if y<1.025 or 1.125<y<1.27:
                crease+=.0021*sin(3*a+68*y)*sin(97*y)
            outside = max(0,side*sin(a))
            crease += outside*.0017*cos(1.5*a+115*y)*exp(-((y-1.095)/.127)**2)
            if y>=1.308:
                # A sloping seam blends into the narrower civilian shoulder.
                crease-=outside*(.013 if role in ('witness','scientist') else .007)*ease((y-1.304)/.07)
            # Cut the underarm high on the inside of the thinking arm.
            # This preserves the outside silhouette through a full lift.
            gusset=.018*exp(-((y-1.27)/.046)**2)*max(0.,-side*sin(a))**2 if detective else 0.
            row.append((side*(x+gusset)+(rx*width+crease)*sin(a),height,z+(rz*width+crease)*cos(a)))
        rings.append(row)
    obj=surface(api,'Continuous sculpted sleeve '+suffix,rings,coat)
    for row,(y,*_) in enumerate(sections):
        shoulder=ease((y-1.29)/.108)
        if detective:
            upper=ease((y-1.11)/.13)
            lower=ease((1.11-y)/.13)
            shares={'Elbow.'+suffix:(1-shoulder)*(1-upper-lower)}
        else:
            upper=ease((y-1.064)/.096)
            lower=1-upper
            shares={}
        shares.update({'Spine':shoulder,'UpperArm.'+suffix:upper*(1-shoulder),'Forearm.'+suffix:lower*(1-shoulder)})
        for i in range(n):
            weights(obj,row*n+i,shares)
    cuff_y=api['arm_point']((0,.923,0),role)[1]
    x=side*(.327-api['sleeve_inset'](.923,role))
    radius=.048 if detective else .043
    loft(api,'Buttoned cuff',[(cuff_y+y,x,.047,radius*k,(radius+.004)*k) for y,k in
          [(-.013,.93),(-.009,1.),(.018,1.04),(.021,.98)]],'wear' if detective else coat,'Forearm.'+suffix,16)
    api['rod']('Cuff stud',(x+side*radius,cuff_y+.003,.051),(x+side*(radius+.006),cuff_y+.003,.051),.006,'brass','Forearm.'+suffix,vertices=8)


def build_cast_member(api,role):
    skin={'detective':'skin-warm','witness':'skin-peach','security':'skin-olive','scientist':'skin-pale'}[role]
    coat={'detective':'coat-noir','witness':'wine','security':'blue','scientist':'paper'}[role]
    hair={'detective':'hair-dark','witness':'hair-dark','security':'hair-brown','scientist':'hair-silver'}[role]
    palette(api)
    Tailor(api,role,coat).shell()
    portrait=Portrait(api,role,skin,hair)
    portrait.build()
    hair_style(portrait)
    for side,suffix in [(-1,'L'),(1,'R')]:
        sleeve(api,role,coat,side,suffix)
        hand(api,role,skin,side,suffix)
        slacks(api,side,suffix)
        shoe(api,side,suffix)


def paint_occlusion(mesh):
    """Bake short-range occlusion onto the bind mesh, with a skin color pass.

    Ambient rays stop at 7 cm. A raised hand must not cast a permanent shadow
    on the face or torso. Longer shadows are computed by the real-time lights.
    """
    from mathutils.bvhtree import BVHTree
    data = mesh.data
    data.update()
    tree = BVHTree.FromPolygons([v.co for v in data.vertices],[list(f.vertices) for f in data.polygons])
    paint = data.color_attributes.new(name='Patina',type='BYTE_COLOR',domain='POINT')
    materials = ['']*len(data.vertices)
    for face in data.polygons:
        label = data.materials[face.material_index].name
        for j in face.vertices: materials[j] = label
    # Low-discrepancy cosine-weighted rays, identical across repeated builds.
    samples = 24
    rays = []
    for i in range(samples):
        a = tau*i*.618033988749895
        r = ((i+.5)/samples)**.5
        rays.append((r*cos(a),r*sin(a),(1-r*r)**.5))
    for v in data.vertices:
        name = materials[v.index]
        skin = name.startswith('skin-')
        x,y,z = v.co.x,v.co.z,-v.co.y
        normal = v.normal.normalized()
        right = normal.orthogonal().normalized()
        up = normal.cross(right)
        origin = v.co+normal*.0006
        limit = .026 if y > 1.47 else .068
        value = 0
        for a,b,c in rays:
            hit = tree.ray_cast(origin,right*a+up*b+normal*c,limit)
            if hit[0] is not None:
                value += 1-(hit[3]/limit)**.72
        shade = 1-min(.56, value/samples*.7)
        if name in ('white','brass'): shade = .58+.42*shade
        color = [shade]*3
        if skin and y>1.47:
            # Warm cheeks and ear rims, muted temples and a cooler beard plane.
            cheek=exp(-((abs(x)-.047)/.025)**2-((y-1.569)/.02)**2)*ease(z/.05)
            eye=exp(-((abs(x)-.035)/.021)**2-((y-1.594)/.011)**2)*ease(z/.06)
            jaw=(1-ease((y-1.511)/.05))*ease((z+.03)/.11) if name in ('skin-warm','skin-olive') else 0
            color[0]*=1-.14*eye-.26*jaw
            color[1]*=1-.18*cheek-.22*eye-.20*jaw
            color[2]*=1-.11*cheek-.09*eye-.11*jaw
        if name == 'wood':
            # Dark edges on the bag, polished high spots along the strap.
            color=[channel*(.9+.1*cos(43*x+17*y)) for channel in color]
        if name.startswith('hair-'):
            color=[channel*(.86+.13*cos(136*x-54*y+102*z)) for channel in color]
        paint.data[v.index].color=(*color,1)
    data.color_attributes.active_color=paint


def pack_paint(path):
    """Repack Blender's 16-bit COLOR_0 as standard normalized RGBA8.

    Only accept the generated single-buffer, tightly packed layout. All
    geometry, animation values, joint IDs and weights stay byte-for-byte intact.
    """
    import json
    import struct
    from validate_assets import load_glb
    doc, source = load_glb(path)
    ids = {primitive['attributes']['COLOR_0'] for mesh in doc['meshes'] for primitive in mesh['primitives']}
    paint = {}
    for index in ids:
        color = doc['accessors'][index]
        if color['componentType']==5121:
            continue
        assert color['componentType']==5123 and color['normalized'] and color['type']=='VEC4'
        assert not color.get('byteOffset') and not color.get('sparse')
        view_id = color['bufferView']
        assert sum(a.get('bufferView')==view_id for a in doc['accessors'])==1
        paint[view_id] = color
    if not paint:
        return
    result = bytearray()
    for i,view in enumerate(doc['bufferViews']):
        start = view.get('byteOffset',0)
        data = source[start:start+view['byteLength']]
        if i in paint:
            item = paint[i]
            assert not view.get('byteStride') and len(data)==8*item['count']
            data = bytes((v+128)//257 for v, in struct.iter_unpack('<H',data))
            item['componentType'] = 5121
        view.update(byteOffset=len(result),byteLength=len(data))
        result.extend(data)
        result.extend(bytes(-len(result)%4))
    doc['buffers'][0]['byteLength']=len(result)
    meta = json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    meta += b' '*(-len(meta)%4)
    header = struct.pack('<4s4I',b'glTF',2,28+len(meta)+len(result),len(meta),0x4e4f534a)
    path.write_bytes(header+meta+struct.pack('<2I',len(result),0x004e4942)+result)
