"""Head sculpture, expressions, headwear, and hand-painted highlights."""

from math import pi, sqrt, cos, sin
from craft import X, Y, Z, V, METAL, TAU, rotation, paint, tint

# Skin, cheek warmth, dark hair, light hair, iris, brow.
PALETTES = {
    'fighter': ('e8a175', 'd46e54', '241727', '674047', 'ad6338', '311a23'),
    'rogue': ('efb185', 'e58865', '211827', '6b4841', '709989', '321e2c'),
    'cleric': ('f9c495', 'ee9473', 'ba7246', 'ffdf92', '428682', '85513a'),
    'oru': ('bd7754', 'b8513c', '847168', 'f5dfb4', '748ba1', 'ffdfaa'),
    'tavi': ('ad6448', 'c3644b', '25182b', '6c3840', '9b562c', '381b2b'),
}
BRASS = 'e8ac48'
INK = '24162a'
# Cross-sections define the cheeks and chin. Face paint follows the same surface.
CHEEKS = [
    (.945, .022, .018, -.048), (.96, .075, .103, -.045),
    (.991, .134, .143, -.028), (1.035, .181, .168, -.018),
    (1.095, .21, .188, -.01), (1.165, .219, .195, -.006),
    (1.23, .217, .194, -.004), (1.29, .204, .178, .003),
    (1.355, .154, .131, .006), (1.395, .08, .075, .01),
    (1.404, 0, 0, .01),
]


def cheek(x, z, lift=0):
    for a, b in zip(CHEEKS, CHEEKS[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0]-a[0])
            w, d, y = (a[i] + (b[i]-a[i])*t for i in (1, 2, 3))
            return (x, y-d*sqrt(max(0, 1-(x/w)**2))-lift, z)
    raise ValueError(z)


def expression(body, key):
    skin, blush, dark, light, iris, brow = PALETTES[key]
    body.use('head')

    def blush_cheeks(i, j, a, p, ink):
        strength = (0, .6, .08, .48, .36, .04, 0, 0, 0, 0, 0)[i]
        redden = max(0, 1-abs(abs(p.x)-.136)/.075) if p.y < 0 else 0
        return p, tint(ink, blush, strength*redden)

    body.loft([(z, w, d, 0, y, paint(skin, tone))
               for (z, w, d, y), tone in zip(CHEEKS, (.57, .8, .98, .99, 1, 1, .97, .82, .75, .7, .7))],
              skin, 24, fold=blush_cheeks)
    nose = .031 if key == 'oru' else .018
    body.loft([(1.053, .002, .006, 0, -.193, blush),
               (1.062, nose, nose*.82, 0, -.196, tint(skin, blush)),
               (1.073, nose*.94, nose, 0, -.2, skin),
               (1.092, nose*.75, nose*.62, 0, -.198, skin),
               (1.131, .009, .008, 0, -.194, skin)], skin, 8)
    if key == 'oru':
        body.ball((0,-.213,1.07),(.038,.033,.024),tint(skin,blush,.35),10,5)
    for side in (-1, 1):
        body.ball((side*.207, .003, 1.087), (.037, .03, .06), skin, rot=rotation(0, -side*14))
        body.ball((side*.219, -.02, 1.086), (.019, .014, .038), blush, n=6, m=4)
        if key != 'oru':
            body.ball((side*.223, -.026, 1.044), .013, BRASS, n=6, m=4, mat=METAL)
        if key in ('rogue', 'tavi'):
            for i in range(3):
                body.ball(cheek(side*(.106+i*.019), 1.062+(i%2)*.013, .002), .004, brow, 5, 3)
        # A tapered stroke breaks the symmetry of the otherwise tiny face.
        if key == 'fighter' and side == -1:
            body.sweep([cheek(-.12, 1.038, .002), cheek(-.144, 1.068, .002),
                        cheek(-.151, 1.082, .002)], [0, .004, 0], tint(skin, 'fff4c8', .66), 5)
        eye(body, key, side, iris, brow)
    body.use('smile')
    body.sweep([cheek(x, z, .003) for x, z in (
        (-.052, 1.024), (-.027, 1.018), (0, 1.016), (.024, 1.019),
        (.047, 1.032 if key in ('tavi', 'rogue') else 1.027))],
        [.001, .0045, .005, .004, .001], tint('5d2135', skin, .08), 6)
    body.use('head')


def eye(body, key, side, iris, brow):
    human_eye = key != 'oru'
    arch = {'fighter': -.011, 'rogue': -.012 if side < 0 else .001,
            'cleric': .002, 'tavi': .003, 'oru': .009}[key]
    center, half = .091, .055
    z = 1.115
    # Brows are separate from the animated eyelids.
    body.use('head')
    body.sweep([cheek(x*side, h, .008) for x, h in (
        (.031, 1.18+arch), (.072, 1.192+arch*.5), (.116, 1.196),
        (.142, 1.19), (.161, 1.172))],
        [.004, .014, .013, .008, .001] if human_eye else [.01, .022, .021, .012, .003],
        brow, 6, hint=Z)
    body.use('eyes')
    tilt = .008 if key in ('fighter', 'rogue') else .002

    def layer(offset, dz, w, h, lift, hues, n=14):
        # Radial paint with a curved silhouette, in the local tangent to the face.
        middle = body.point(cheek(side*(center+offset), z+dz, lift), hues[0])
        ids = []
        for j in range(n):
            a = TAU*j/n
            x = w*cos(a)
            v = h*sin(a) + tilt*x/half
            p = cheek(side*(center+offset+x), z+dz+v, lift)
            color = tint(hues[1], hues[2], (sin(a)+1)*.5)
            ids.append(body.point(p, color))
        for i in range(n):
            body.face((middle, ids[i], ids[(i+1) % n]), toward=(side*.4, -1, 0))

    layer(0, 0, half, .031, .005, ('fff2d6', 'ffdcc2', 'f4d3b7'))
    layer(-.007, 0, .037, .041, .009, (iris, '352338', '1c1826'))
    layer(-.007, -.0015, .03, .034, .012, (iris, tint(iris, 'ffe284', .36), INK))
    layer(-.007, .006, .021, .029, .014, (INK, INK, '171425'), 10)
    layer(-.007-side*.014, .018, .0105, .011, .016, ('fff7ee',)*3, 8)
    layer(-.006+side*.014, -.013, .005, .006, .016, ('ffeac2',)*3, 6)
    if human_eye:
        body.sweep([cheek(x*side, z+h, .013) for x, h in (
            (.034, -.004), (.049, .019), (.076, .033), (.108, .035),
            (.134, .026+tilt), (.151, .014), (.169, .026))],
            [.001, .005, .009, .009, .008, .007, .001], INK, 6, hint=Z)
    else:
        body.sweep([cheek(x*side, z+h, .017) for x, h in (
            (.036, .003), (.056, .015), (.085, .025), (.113, .024),
            (.141, .011), (.153, .001))],
            [.002, .006, .008, .009, .006, .001], '4d2833', 6, hint=Z)
        body.sweep([cheek(x*side, z+h, .006) for x,h in (
            (.055,-.04),(.097,-.05),(.13,-.032))],
            [0,.004,0], '8d4435', 6, hint=Z)
    body.use('head')


def lock(body, path, widths, dark, light, hint=X, lit=True, depth=.55):
    # Alternating light and shadow helps the locks read on a small board.
    if lit:
        # Subdivide the silhouette once for the locks framing the portrait.
        points = [V((*p, w)) for p, w in zip(path, widths)]
        smoothed = [points[0]]
        for i, point in enumerate(points[1:-1], 1):
            smoothed.extend([point.lerp(points[i-1], .24), point.lerp(points[i+1], .24)])
        smoothed.append(points[-1])
        path = [p.xyz for p in smoothed]
        widths = [p.w for p in smoothed]
    colors = [tint(dark, light, .2+.58*sin(pi*(i+.1)/len(path))) for i in range(len(path))]
    body.sweep(path, [(w, w*depth) for w in widths], dark, n=7, hint=hint, shades=colors)
    if lit:
        strand = []
        u = V(hint).normalized()
        for j, pos in enumerate(path):
            direction = (V(path[min(j+1, len(path)-1)]) - V(path[max(0, j-1)])).normalized()
            v = direction.cross(u)
            if v.length > 0:
                v.normalize()
                u = v.cross(direction)
            if v.y > 0:
                v = -v
            strand.append(V(pos) + v*widths[j]*depth*.94 + u*widths[j]*.12)
        body.sweep(strand, [w*.093 for w in widths], light, n=4)


def base_hair(body, dark, light):
    body.ball((0, .073, 1.19), (.246, .218, .241), dark, 14, 9)
    body.loft([(1.23, .233, .207, 0, .002),
               (1.284, .235, .213, 0, .01), (1.337, .208, .195, 0, .018),
               (1.393, .151, .151, 0, .02, tint(dark, light, .36)),
               (1.43, .075, .07, 0, .03), (1.441, 0, 0, 0, .044)], dark, n=16)


def fighter_hair(body):
    _, _, dark, light, *_ = PALETTES['fighter']
    base_hair(body, dark, light)
    # Pulled-back hair with converging ridges, copper pin, and a looped knot.
    for j in range(11):
        a = -pi*.18 + j*.136*pi
        dx, dy = cos(a), sin(a)
        lock(body, [(.17*dx, .045+.18*dy, 1.019),
                    (.23*dx, .055+.232*dy, 1.164), (.218*dx, .05+.21*dy, 1.305),
                    (.151*dx, .1+.136*dy, 1.385), (.033*dx, .213+.03*dy, 1.399)],
             [.019, .066, .073, .061, .02], dark, light, (-dy, dx, 0), j % 3 == 0, .34)
    body.ball((0, .234, 1.392), (.115, .082, .078), BRASS, 10, 5, METAL)
    body.use('tuft')
    body.ball((0, .276, 1.444), (.151, .137, .121), dark, 11, 7)
    for k in range(7):
        a = TAU*k/7
        u = V((cos(a), .75*sin(a), .77*sin(a)))
        v = V((0, -.71, .71))
        center = V((0, .277, 1.442))
        lock(body, [center+v*.105, center+.118*u+.088*v, center+.137*u,
                    center+.11*u-.088*v, center-.105*v],
             [.026, .052, .061, .043, .015], dark, light, u.cross(v), False)
    for sign in (-1, 1):
        lock(body, [(0, .28, 1.43), (sign*.14, .364, 1.395),
                    (sign*.156, .396, 1.303), (sign*.105, .386, 1.218)],
             [.012, .055, .036, 0], dark, light, X, False)
    body.sweep([(-.222, .245, 1.349), (.224, .25, 1.441)], [.009, .007], BRASS, 7, METAL)
    body.ball((-.224, .245, 1.349), .025, '69cee1', 6, 4, METAL)
    body.use('head')
    lock(body, [(.11, -.073, 1.397), (.026, -.171, 1.347),
                (-.052, -.203, 1.271), (-.134, -.191, 1.226), (-.206, -.107, 1.167)],
         [.028, .099, .073, .049, 0], dark, light, (.7, 0, -.7))
    lock(body, [(.126, -.106, 1.377), (.069, -.184, 1.303),
                (.025, -.212, 1.25), (-.046, -.207, 1.203)],
         [.011, .064, .036, 0], dark, light, (.7, 0, -.7))
    lock(body, [(.12, -.121, 1.363), (.18, -.129, 1.294),
                (.22, -.103, 1.235), (.241, -.046, 1.211)],
         [.023, .061, .048, 0], dark, light, (.7, 0, .7))
    for sign in (-1, 1):
        lock(body, [(.159*sign, -.144, 1.294), (.197*sign, -.131, 1.205),
                    (.193*sign, -.107, 1.11), (.193*sign, -.067, 1.067),
                    (.159*sign, -.085, 1.003)],
             [.028, .04, .026, .023, 0], dark, light)
        lock(body, [(.136*sign, -.113, 1.323), (.19*sign, -.157, 1.274),
                    (.183*sign, -.176, 1.223), (.167*sign, -.168, 1.163)],
             [.004, .019, .013, 0], dark, light, lit=True)


def rogue_hood(body):
    """Swept cowl with a shaded interior, pointed bill and a stitched seam."""
    _, _, dark, light, *_ = PALETTES['rogue']
    base_hair(body, dark, light)
    for s in (-1, 1):
        lock(body, [(.19*s, -.093, 1.322), (.205*s, -.129, 1.218),
                    (.215*s, -.088, 1.111), (.207*s, -.097, 1.052), (.164*s, -.117, 1.017)],
             [.017, .047, .048, .027, 0], dark, light)
        lock(body, [(.192*s, -.117, 1.254), (.174*s, -.152, 1.215),
                    (.18*s, -.15, 1.17), (.149*s, -.156, 1.142)],
             [.012, .024, .018, 0], dark, light, lit=False)
    lock(body, [(-.135, -.09, 1.357), (-.043, -.181, 1.336),
                (.094, -.189, 1.277), (.141, -.178, 1.23), (.169, -.155, 1.158)],
         [.022, .079, .084, .056, 0], dark, light, (.6, 0, .8))
    lock(body, [(-.033, -.164, 1.362), (.019, -.215, 1.284),
                (.027, -.218, 1.206), (.044, -.213, 1.16)],
         [.013, .048, .026, 0], dark, light)
    lock(body, [(-.018, -.126, 1.389), (-.058, -.206, 1.319),
                (-.08, -.213, 1.253), (-.121, -.201, 1.177)],
         [.025, .062, .054, 0], dark, light)
    lock(body, [(-.016, -.186, 1.327), (-.116, -.185, 1.289),
                (-.168, -.153, 1.247), (-.179, -.137, 1.17)],
         [.01, .068, .044, 0], dark, light)
    lock(body, [(-.03, -.185, 1.316), (-.061, -.218, 1.255),
                (-.043, -.227, 1.208), (-.056, -.222, 1.182)],
         [.013, .035, .019, 0], dark, light)
    shades = ('391f2a', '562330', '9d3b2c', 'e76b39', 'bf452c', 'ad3a29',
              'b64e32', '913027', '872b29', '562330')
    profiles = [
        (.217, .23, .058, .049, 0), (.238, .241, -.047, .129, .026),
        (.248, .242, -.091, .17, .03), (.254, .254, -.095, .174, .039),
        (.266, .262, -.089, .171, .041), (.283, .283, -.05, .144, .04),
        (.303, .297, .055, .09, .029), (.293, .286, .17, .049, .027),
        (.218, .199, .282, -.008, .037), (.044, .052, .371, .003, 0),
    ]

    def hood(index, a):
        w, h, y, bill, peak = profiles[index]
        t = max(0, cos(a))
        x = sin(a)*(w+.016*cos(3*a))
        return V((x, y-bill*t**2+.02*cos(5*a), 1.177+h*cos(a)+peak*t**16))

    rings = []
    for i, shade in enumerate(shades):
        vertices = []
        for j in range(20):
            a = TAU*j/20
            brightness = .89+.11*cos(5*a)+.16*cos(a)
            vertices.append(body.point(hood(i, a), paint(shade, brightness)))
        rings.append(vertices)
    body.skin(rings, caps=False)
    body.face(rings[-1])
    for s in (-1, 1):
        for j in range(9):
            a = s*pi*(j+.16)/10
            b = s*pi*(j+.74)/10
            body.sweep([hood(4, a)-.005*Y, hood(4, b)-.005*Y], .0031, 'ffb454', 5)
        point = hood(3, s*pi*.59)
        body.ball(point, (.021, .015, .021), BRASS, 7, 4, METAL)
    body.use('tuft')
    body.sweep([(0, .267, 1.196), (-.051, .322, 1.192), (-.087, .366, 1.147),
                (-.135, .37, 1.047), (-.125, .335, .989)],
               [.135, .114, .081, .047, 0], '8b3029', 9)



def cleric_hair(body):
    """Honey-colored plaits with a pair of white river flowers."""
    _, _, dark, light, *_ = PALETTES['cleric']
    honey = tint(dark, light, .48)
    base_hair(body, honey, light)
    for j in range(10):
        a = -pi*.08 + j*pi*.126
        dx, dy = cos(a), sin(a)
        end = 1.015 + .031*sin(a*3)
        lock(body, [(.035*dx, .033+.035*dy, 1.419),
                    (.167*dx, .058+.152*dy, 1.378),
                    (.228*dx, .057+.216*dy, 1.237),
                    (.229*dx, .058+.223*dy, 1.106),
                    (.154*dx, .066+.11*dy, end)],
             [.038, .069, .081, .072, .012], dark, light, (-dy, dx, 0), False)
    # Braids span the back of the head. The loose ends lift with the head.
    for side in (-1, 1):
        for j in range(6):
            a = j*.299-.029
            p = (.229*side*cos(a), .074+.231*sin(a), 1.22-.034*j)
            body.ball(p, (.064,.056,.053), honey if j%2 else tint(dark, honey),
                      8, 4, rot=rotation(-42,0,-side*a*57))
        lock(body, [(side*.169,-.125,1.286), (side*.216,-.099,1.16),
                    (side*.206,-.115,1.066), (side*.153,-.118,.968),
                    (side*.157,-.157,.91)], [.033,.057,.04,.024,0], dark, light)
        lock(body, [(side*.158,-.132,1.282), (side*.193,-.156,1.187),
                    (side*.18,-.138,1.113), (side*.152,-.16,1.075)],
             [.02,.025,.013,0], honey, light, lit=False)
    # Side part swept over the brow, broad enough to read at board scale.
    lock(body, [(-.063,-.059,1.401), (.012,-.154,1.373),
                (.087,-.195,1.284), (.164,-.165,1.228),
                (.208,-.126,1.193)], [.018,.079,.075,.05,0],
         dark, light, (-.7,0,-.7))
    lock(body, [(-.054,-.084,1.391), (-.038,-.188,1.336),
                (.062,-.219,1.25), (.107,-.2,1.237), (.145,-.174,1.2)],
         [.01,.052,.039,.018,0], honey, light, (-.7,0,-.7))
    lock(body, [(-.031,-.112,1.385), (-.104,-.172,1.321),
                (-.159,-.17,1.235), (-.207,-.118,1.177)],
         [.038,.084,.051,0], dark, light, (-.7,0,.7))
    lock(body, [(-.059,-.157,1.367), (-.073,-.203,1.31),
                (-.123,-.197,1.257), (-.153,-.184,1.195)],
         [.009,.029,.024,0], honey, light, (-.7,0,.7))
    # A leafy circlet commissioned by the keepers of Reedwake.
    for side in (-1, 1):
        line = [(.078*side,.021,1.423), (.16*side,-.056,1.371),
                (.211*side,-.083,1.293), (.248*side,.021,1.184), (.217*side,.19,1.151)]
        body.sweep(line, .011,'375e4e',6)
        for k, (a,b) in enumerate(zip(line,line[1:])):
            mid = (V(a)+V(b))*.5
            tip = mid + V((side*(.048 if k<2 else .022),.044,.074))
            lock(body,[mid,mid.lerp(tip,.47),tip],[.004,.039,0],
                 '286252','79af6e', hint=Y,lit=False,depth=.28)
        center = V((.228*side,-.104,1.247))
        for j in range(5):
            a = TAU*j/5+.41
            pos = center + V((.018*side*cos(a),.022*cos(a),.028*sin(a)))
            body.ball(pos,.023,'fffade',6,3)
        body.ball(center + V((.012*side,-.015,0)),.019,BRASS,6,4,METAL)
    body.use('tuft')
    for i in range(5):
        body.ball((-.019*(-1)**i,.295+.015*i,1.037-.065*i),(.069-.006*i,.051,.064),
                  tint(dark,light,.34+i*.058),8,5,rot=rotation(0,31*(-1)**i))
    body.ball((0,.354,.73),(.041,.044,.023),'236558',8,4)
    lock(body, [(0,.352,.733),(.005,.36,.691),(-.034,.379,.599)],
         [.023,.054,0],dark,light,lit=False)


def oru_beard(body):
    """A wool cap above sun-bleached hair, with a brushed, two-tone beard."""
    _, skin_shadow, shadow, light, *_ = PALETTES['oru']
    cloud = tint(shadow, light, .63)
    for j in range(12):
        a = -.35+j*.35
        dx, dy = cos(a), sin(a)
        lock(body, [(.166*dx, .045+.141*dy, 1.29),(.208*dx, .046+.186*dy,1.172),
                    (.218*dx,.062+.209*dy,1.066),(.206*dx,.084+.177*dy,1.016),
                    (.157*dx,.107+.123*dy,.959)],
             [.029,.06,.06,.052,0],shadow,light,(-dy,dx,0),False)
    for side in (-1,1):
        for k in range(2):
            z = 1.093-k*.012
            body.sweep([cheek(side*x,z+.004*j,.002) for j,x in enumerate((.133,.148,.157))],
                       [0,.003,0], tint('784731',skin_shadow,.35),4)
        body.ball((.194*side,-.085,1.052),(.031,.032,.071),cloud,7,4)
        body.ball((.226*side,-.025,1.036),.017, BRASS,6,4,METAL)
    # Modeled coverage under the outer swept locks prevents gaps on head turns.
    body.loft([(.799,.038,.033,0,-.13),(.837,.084,.075,0,-.129),
               (.916,.134,.103,0,-.129),(.995,.174,.115,0,-.093),
               (1.036,.188,.08,0,-.073)],shadow,14)
    for j in range(9):
        t = (j-4)/4
        y = -.194+.116*t*t
        lock(body, [(.182*t,y,1.056+.024*t*t),(.182*t,y-.018,1.008+.017*t*t),
                    (.149*t,y-.034,.922+.045*t*t),(.094*t,y-.012,.842+.059*t*t),
                    (.113*t+.017,y-.038,.763+.118*t*t+.025*(j%2))],
             [.016,.039,.059,.038,0],shadow,light,(1,t,0),j%2==0)
    body.use('whiskers')
    for side in (-1,1):
        lock(body, [(0,-.203,1.058),(.041*side,-.222,1.052),(.089*side,-.218,1.023),
                    (.128*side,-.184,.993),(.155*side,-.145,1.012)],
             [.01,.033,.04,.023,0],cloud,light,Z)
        lock(body, [(.174*side,-.086,1.14),(.197*side,-.106,1.153),
                    (.22*side,-.087,1.201),(.185*side,-.115,1.252)],
             [.005,.031,.041,.026],shadow,light,lit=False)
    body.use('head')
    # Crown leans to the ferryman's left. Alternating ribs around the fold
    # keep the silhouette round while picking up warm and cool light bands.
    cap = '772f37'
    body.loft([(1.19,.221,.204,0,.003,'4b2832'),(1.278,.251,.238,0,.021,cap),
               (1.353,.286,.237,.026,.04,'8a3840'),(1.421,.227,.181,.069,.081,cap),
               (1.452,.154,.142,.104,.09,'632b35'),(1.462,.068,.068,.154,.089,cap),
               (1.466,0,0,.182,.082)],cap,16)
    def rib(i,j,a,p,ink):
        p.z -= .056*sin(a)+.018*cos(a)
        p.y -= .018
        return p, paint(ink,.82 if j%2 else 1.25)
    body.loft([(1.146,.236,.207,0,0,'542733'),(1.162,.261,.226,0,0,cap),
               (1.234,.265,.229,0,0,'b9563f'),(1.253,.251,.214,0,0,cap),
               (1.254,.239,.199,0,0,'512831')],cap,48,fold=rib)
    for j in (-1,1):
        center = V((.208*j,-.153,1.234-.018*j))
        body.ball(center,(.026,.016,.026),BRASS,7,5,METAL)
        body.ball(center-.012*Y,(.016,.012,.016),'69afa8',7,4,METAL)
    body.use('tuft')
    body.ball((.178,.09,1.459),(.031,.031,.023),'492330',7,4)


def tavi_hair(body):
    """Wind-swept curls held by a striped work scarf with a projecting knot."""
    _, _, dark, warm, *_ = PALETTES['tavi']
    berry, marigold = 'bb3f31','ffab39'
    base_hair(body,dark,warm)
    # Fine curls along the brow meet broader curls gathered high in the back.
    for k in range(17):
        a=TAU*k/17
        dx,dy=cos(a),sin(a)
        z=1.201+.096*max(0,-dy)+.022*cos(3*a)
        p=V((.185*dx,.018+.177*dy,z))
        r=.077+.019*(k%3==0)
        body.ball(p,(r,r*.92,r*1.12),tint(dark,warm,.23+.21*(k%2)),8,5)
        if dy < 0:
            lock(body,[p+V((.014,-.035,.071)),p+V((-.043,-.061,.025)),
                       p+V((-.039,-.056,-.037)),p+V((.002,-.053,-.083)),
                       p+V((.039,-.047,-.067))],[.012,.034,.033,.016,0],
                 dark,warm,lit=False)
    for k in range(8):
        a=TAU*k/8
        p=(.148*cos(a),.15+.097*sin(a),1.364+.036*sin(a))
        body.ball(p,(.114,.111,.102),tint(dark,warm,.22*k%1),9,5)
    body.use('tuft')
    body.ball((.061,.201,1.398),(.17,.166,.129),dark,9,6)
    for k in range(7):
        a=TAU*k/7
        body.ball((.05+.122*cos(a),.212+.111*sin(a),1.424+.019*cos(a*3)),
                  (.092,.099,.088),tint(dark,warm,.22+.23*(k%2)),8,5)
    body.use('head')

    def scarf(i,j,a,p,ink):
        p.z -= .136*sin(a)+.017*cos(a)
        p.y -= .047*max(0,-sin(a))**3
        return p,paint(ink, .93+.11*sin(a*7))

    body.loft([(1.159,.268,.229,0,.026,'7b3039'),(1.173,.276,.241,0,.026,berry),
               (1.191,.278,.243,0,.026,marigold),(1.212,.276,.242,0,.026,berry),
               (1.246,.265,.221,0,.026,berry),(1.27,.254,.204,0,.026,marigold),
               (1.283,.239,.193,0,.026,berry)],berry,24,fold=scarf)
    body.ball((-.196,-.142,1.363),(.047,.039,.051),berry,9,4)
    for end,roll in (((-.293,-.091,1.494),-22),((-.349,-.051,1.342),-49)):
        direction = V(end)
        start=V((-.193,-.128,1.367))
        curve = (start+direction)*.5+V((.005,-.011, .018))
        body.sweep([start,curve,direction],[(.02,.014),(.06,.022),(.011,.005)],
                   berry,8,hint=rotation(roll,0,0) @ Y,shades=[berry,marigold,berry])
    # Enameled copper drops echo the glaze on the pot.
    for s in (-1,1):
        body.ball((.227*s,-.037,1.034),(.021,.013,.039),'46aec9',7,5,METAL,False)
        body.ball((.227*s,-.037,1.014),.012,BRASS,7,4,METAL)
