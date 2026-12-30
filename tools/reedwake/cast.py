"""Reedwake costuming and the shared armature in neutral ready stance."""
from math import cos, sin, pi

from craft import TAU, CLOTH, GLOW, METAL, FRONT, X, Y, Z, Body, V, rotation, paint, tint
from faces import (PALETTES, BRASS, expression, fighter_hair, rogue_hood,
                   cleric_hair, oru_beard, tavi_hair)
from wickling import wickling

GOLD = 'ffdc83'
LEATHER = '673932'
BARK = '391f26'
BOOT = '482939'
CUFF = '89513e'
STEEL = 'acccdf'
IRON = '48516c'
SILVER = 'deeff2'
BLUE = '2f56aa'
NAVY = '192e68'

EQUIPMENT = {
    'fighter': ['chain-mail', 'greatsword'],
    'rogue': ['leather', 'shortsword', 'dagger', 'shortbow'],
    'cleric': ['chain-shirt', 'mace', 'shield', 'holy-symbol'],
    'oru': ['watch-cap', 'ferryman-lantern'],
    'tavi': ['pot', 'ladle'],
    'wickling': ['reed-snap'],
}

# Model coordinates are in Blender X/right, -Y/front, Z/up. The glTF exporter
# rotates them to X/right, +Z/front, Y/up for direct placement in the scene.
ARMS = {
    'fighter': (
        ((-.206, 0, .865), (-.325, -.09, .699), (-.17, -.283, .727)),
        ((.206, 0, .865), (.213, -.129, .68), (-.012, -.274, .609))),
    'rogue': (
        ((-.2, 0, .865), (-.25, -.066, .665), (-.28, -.215, .53)),
        ((.2, 0, .865), (.265, .015, .661), (.314, -.103, .51))),
    'cleric': (
        ((-.201, 0, .865), (-.259, -.058, .681), (-.298, -.24, .668)),
        ((.201, 0, .865), (.264, -.078, .69), (.213, -.249, .67))),
    'oru': (
        ((-.214, 0, .865), (-.301, -.049, .677), (-.307, -.237, .701)),
        ((.214, 0, .865), (.258, -.041, .689), (.318, -.204, .574))),
    'tavi': (
        ((-.218, 0, .865), (-.281, .004, .663), (-.3, -.186, .649)),
        ((.218, 0, .865), (.318, -.043, .68), (.178, -.22, .607))),
}


def emblem(body, pos, length, color, mat=METAL, axis=X, up=Z, width=.64):
    """Four-point waystar, inlaid into the cloaks and brasswork."""
    center = V(pos)
    for j in range(4):
        def ray(k):
            a = k*pi/2
            r = length if k == int(k) else length*.41
            return center + width*axis*cos(a)*r + up*sin(a)*r
        body.patch([center, ray(j-.5), ray(j), ray(j+.5)], color, mat, axis.cross(up))


def buckle(body, pos, size, inset='5aaeb6', normal=FRONT):
    body.ball(pos, (size, .35*size, size), BRASS, 8, 4, METAL, False)
    body.ball(V(pos)+normal*.212*size, (.67*size, .32*size, .67*size), inset, 8, 5, METAL, False)
    emblem(body, V(pos)+normal*.56*size, size*.54, GOLD, axis=X if normal.y < 0 else -X)


def rig_body(body):
    body.bone('root', (0, 0, 0))
    body.bone('hips', (0, 0, .51), 'root')
    body.bone('spine', (0, 0, .541), 'hips')
    body.bone('mantle', (0, .094, .843), 'spine')
    body.bone('head', (0, 0, .964), 'spine')
    body.bone('eyes', (0, -.172, 1.115), 'head')
    body.bone('smile', (0, -.173, 1.019), 'head')
    body.bone('tuft', (0, .234, 1.39), 'head')
    for side, suffix, (shoulder, elbow, grip) in zip((-1, 1), ('R', 'L'), ARMS[body.name]):
        body.bone('thigh'+suffix, (side*.109, 0, .489), 'hips')
        body.bone('calf'+suffix, (side*.139, -.056, .282), 'thigh'+suffix)
        body.bone('foot'+suffix, (side*.151, side*.046, .093), 'calf'+suffix)
        body.bone('arm'+suffix, shoulder, 'spine')
        body.bone('elbow'+suffix, elbow, 'arm'+suffix)
        body.bone('hand'+suffix, grip, 'elbow'+suffix)
    if body.name in ('oru', 'tavi'):
        parent = 'handR' if body.name == 'oru' else 'handL'
        body.bone('handle', body.bones[parent][0], parent)
    if body.name == 'oru':
        body.bone('whiskers', (0,-.203,1.058), 'head')


def boots(body, trouser, leather, trim):
    body.use('hips')
    body.ball((0, 0, .504), (.164, .128, .1), trouser)
    for side, suffix in ((-1, 'R'), (1, 'L')):
        hip, knee, ankle = [body.bones[joint+suffix][0] for joint in ('thigh', 'calf', 'foot')]
        x, y, _ = ankle
        body.use('thigh'+suffix)
        body.sweep([hip, hip.lerp(knee, .35), hip.lerp(knee, .7), knee],
                   [.087, .102, .09, .064], trouser, 9,
                   shades=[paint(trouser, t) for t in (.58, .9, 1, .7)])
        body.ball(knee, (.067, .066, .062), trouser, 8, 4)
        body.use('calf'+suffix)
        body.sweep([ankle-.026*Z, ankle+.035*Z, ankle.lerp(knee, .38),
                    ankle.lerp(knee, .74), knee], [.073, .07, .064, .084, .082],
                   leather, 9, shades=[paint(leather, t) for t in (.72, 1, .8, 1.25, 1)])
        body.sweep([ankle.lerp(knee, .73), knee+.008*Z], [.095, .085], trim, 10)
        body.sweep([ankle.lerp(knee, .7), ankle.lerp(knee, .76)], .096, BRASS, 10, METAL)
        body.sweep([ankle+.006*Z, ankle+.032*Z], .078, trim, 10)
        body.ball(ankle+V((side*.041, -.063, .019)), (.018, .009, .016), BRASS, 6, 4, METAL)
        if body.name == 'fighter':
            body.ball(knee+FRONT*.057, (.075, .043, .078), STEEL, 8, 5, METAL)
            body.ball(knee+FRONT*.069-.007*Z, (.067, .034, .059), IRON, 7, 4, METAL)
            emblem(body, knee+FRONT*.104-.007*Z, .035, GOLD)
        body.use('foot'+suffix)
        body.loft([(.002, .084, .126, x+.015*side, y-.046, BARK),
                   (.03, .087, .13, x+.015*side, y-.046, BARK),
                   (.044, .085, .13, x+.015*side, y-.046, trim),
                   (.077, .081, .124, x+.014*side, y-.043),
                   (.115, .073, .08, x, y-.01), (.133, .055, .066, x, y)], leather, 10)


def tunic(body, coat, pants, leather=BOOT, trim=CUFF, wide=False):
    skin = PALETTES[body.name][0]
    boots(body, pants, leather, trim)
    body.use('spine')
    body.sweep([(0, 0, .83), (0, 0, 1.023)], [.09, .081], paint(skin, .77), 10)
    body.loft([(.52, .17, .13, 0, 0, paint(coat, .68)), (.631, .185 if wide else .156, .14),
               (.738, .212 if wide else .185, .154), (.81, .221 if wide else .202, .157),
               (.876, .212, .114), (.927, .124, .094, 0, 0, paint(coat, .68))], coat, 14)
    body.use('hips')
    body.loft([(.448, .209, .173), (.48, .208, .167), (.544, .189, .155),
               (.607, .173, .143)], coat, 16)
    body.loft([(.545, .193, .16), (.558, .196, .162, 0, 0, tint(leather, trim)),
               (.614, .181, .151), (.626, .172, .15, 0, 0, trim)], leather, 16)
    buckle(body, (0, -.162, .587), .043)
    for side in (-1, 1):
        body.loft([(.459, .053, .042, side*.193, -.073),
                   (.485, .078, .061, side*.2, -.075), (.554, .074, .059, side*.192, -.073),
                   (.576, .064, .057, side*.185, -.074, trim),
                   (.596, .06, .042, side*.18, -.075)], leather, 8)
        body.sweep([(side*.189, -.128, .575), (side*.196, -.139, .531)],
                   [(.047, .012), (.036, .011)], trim, 6)
        body.ball((side*.199, -.149, .534), .012, BRASS, 6, 3, METAL)


def mantle(body, base, shadow, trim, clasp, length=.55):
    """Curved cloth panel with deep pleats and an embroidered, scalloped border."""
    body.use('mantle')

    def drape(u, t):
        w = .232+.109*t
        pleat = (.5+.5*cos(u*pi*3))*.039
        return V((w*u+.044*t*sin(t*pi*1.5),
                  .14+.145*t+.084*t*t-(.124+.084*t)*u*u+pleat,
                  .889-length*t-.045*t*t+.046*u*u + .027*cos(u*pi*3)*t**3))

    edges = [-1, -.962, -.913, -.82, -.68, -.52, -.35, -.175, 0,
             .175, .35, .52, .68, .82, .913, .962, 1]
    hem = [0, .186, .46, .71, .884, .938, .964, 1]
    for face in (-1, 1):
        rows = []
        for t in hem:
            ring = []
            for u in edges:
                ink = tint(shadow, base, .66+.28*cos(u*pi*3)-.21*t)
                p = drape(u, t)
                if face == -1:
                    ink = tint(shadow, ink, .42)
                    p.y -= .007
                ring.append(body.point(p, ink))
            rows.append(ring)
        for a, b in zip(rows, rows[1:]):
            body.band(a if face == 1 else a[::-1], b if face == 1 else b[::-1], closed=False)
    for edge in (-.95, .95):
        body.sweep([drape(edge, t)+.004*Y for t in hem], .009, trim, 5)
    body.sweep([drape(u, .931)+.004*Y for u in edges], .009, trim, 5, hint=Z)
    emblem(body, drape(0, .63)+.018*Y, .129, trim, CLOTH, -X, V((0, -.45, 1)))
    for s in (-1, 1):
        body.sweep([drape(s*u, t)+.012*Y for u, t in ((.03, .87), (.25, .806), (.405, .67), (.455, .525))],
                   [.003, .009, .006, 0], trim, 5)
    body.use('spine')
    body.loft([(.859, .197, .138, 0, .013, shadow), (.898, .256, .171, 0, .006),
               (.944, .228, .177, 0, .008, paint(base, 1.23)), (.972, .18, .147),
               (.99, .134, .136)], base, 15)
    for s in (-1, 1):
        body.sweep([(.218*s, .045, .917), (.181*s, -.088, .923),
                    (.114*s, -.153, .902), (.025*s, -.181, .868)],
                   [.054, .059, .045, .028], tint(base, shadow, .13 if s==1 else .38),
                   8, hint=Z)
        body.sweep([(.183*s, -.095, .884), (.114*s, -.173, .87), (.029*s, -.191, .839)],
                   .006, trim, 5, METAL)
    buckle(body, (0, -.214, .873), .05, clasp)


def sleeves(body, fabric, gloves, leather=LEATHER, plate=False):
    for suffix, (shoulder, elbow, grip) in zip(('R', 'L'), ARMS[body.name]):
        a, b, c = map(V, (shoulder, elbow, grip))
        body.use('arm'+suffix)
        body.ball(a, .085, fabric, 8, 5)
        body.sweep([a, a.lerp(b, .42), a.lerp(b, .79), b], [.085, .09, .067, .07], fabric, 9)
        if plate:
            body.sweep([a-.055*(b-a).normalized(), a.lerp(b, .16),
                        a.lerp(b, .38), a.lerp(b, .58)],
                       [.077, .113, .119, .114], STEEL, 10, METAL,
                       shades=[SILVER, STEEL, STEEL, IRON])
            body.sweep([a.lerp(b, .54), a.lerp(b, .617)], [.12, .116], BRASS, 10, METAL)
            body.sweep([a.lerp(b, .58), a.lerp(b, .82)], [.105, .106], IRON, 10, METAL,
                       shades=[IRON, STEEL])
            body.ball(a.lerp(b, .365)+FRONT*.099, .02, BRASS, 6, 4, METAL)
        body.use('elbow'+suffix)
        body.ball(b, .073, fabric, 8, 4)
        body.sweep([b, b.lerp(c, .3), b.lerp(c, .76), c],
                   [.067, .075, .058, .049], leather, 9,
                   shades=[paint(leather, .7), paint(leather, 1.36), leather, paint(leather, .72)])
        for t in (.3, .69):
            body.sweep([b.lerp(c, t), b.lerp(c, t+.072)], .078 if t == .3 else .064, BRASS, 8, METAL)
        body.use('hand'+suffix)
        side = -1 if suffix == 'R' else 1
        if body.name == 'oru' and suffix == 'L':
            # Open palm for the keeper's invitation to the party.
            body.ball(c,(.059,.07,.029),gloves)
            for j in range(4):
                x = .027*(j-1.5)
                tip = c + V((x*1.32,-.119+.026*abs(j-1),.039))
                body.sweep([c+V((x,-.031,0)),c+V((x,-.081,.006)),tip],
                           [.016,.014,.012],gloves,6)
                body.ball(tip,.012,gloves,5,3)
            body.ball(c+V((-.046,-.016,.021)),(.024,.051,.019),gloves,7,4,
                      rot=rotation(-27,0,-22))
            continue
        body.ball(c, (.061, .049, .058), gloves)
        # Four rolled knuckles and an opposing thumb curl around the weapon grip.
        tilt = rotation(0, -53 if body.name == 'fighter' else 0)
        for j in range(4):
            finger = c+tilt @ V((0, -.038, .029*(j-1.5)))
            body.ball(finger, (.052-.003*abs(j-1), .024, .018), paint(gloves, 1.15),
                      6, 4, rot=tilt)
        body.ball(c+tilt @ V((-.037*side, -.04, .033)), (.026, .023, .034),
                  paint(gloves, 1.31), 7, 4, rot=tilt)
        if plate:
            body.use('elbow'+suffix)
            body.sweep([b.lerp(c, .36), b.lerp(c, .65)], [.079, .066], STEEL, 9, METAL)


def sword(body, grip, direction, length, width, guard, suffix='R'):
    body.use('hand'+suffix)
    point, up = V(grip), V(direction).normalized()
    cross = FRONT.cross(up).normalized()
    center = point+up*.092
    # A thick central spine and contrasting bevels catch the key and rim light.
    rings = []
    for t, scale in ((0, .73), (.13, 1), (.78, .72), (.91, .54)):
        ring = []
        for dx, dy, color in ((1, 0, SILVER), (.75, .12, STEEL), (0, .31, IRON),
                              (-.75, .12, SILVER), (-1, 0, 'fff3ca'), (0, -.31, STEEL)):
            p = center + up*(length*t) + width*scale*(cross*dx+FRONT*dy)
            ring.append(body.point(p, color))
        rings.append(ring)
    rings.append([body.point(center+up*length, 'faffff')])
    body.skin(rings, METAL, False)
    body.sweep([center+FRONT*(width*.317), center+up*(length*.19)+FRONT*(width*.317),
                center+up*(length*.44)+FRONT*(width*.278)], [.005, .009, 0], BRASS, 5, METAL)
    length_grip = .304 if body.name == 'fighter' else .218
    pommel = center-up*length_grip
    body.sweep([center, pommel], .023, BARK, 8)
    body.ball(pommel, .042, BRASS, 7, 5, METAL, False)
    body.ball(pommel+FRONT*.028, .022, '4bccd9', 6, 4, METAL)
    body.sweep([center-cross*guard+up*.038, center-cross*guard*.75, center,
                center+cross*guard*.75, center+cross*guard+up*.038],
               [.018, .027, .031, .027, .018], BRASS, 7, METAL)
    buckle(body, center+FRONT*.027, .044)


def fighter(body):
    tunic(body, IRON, 'c3c6c7', BOOT, CUFF)
    # Staggered rows of steel mail under the cape.
    body.use('spine')
    for row in range(4):
        for col in range(8-row%2):
            x = (col-3.5+.5*(row%2))*.035
            z = .677+.042*row
            y = -.157+.177*(x/.19)**2*.52
            body.sweep([(x-.016, y, z), (x, y-.006, z-.019), (x+.016, y, z)],
                       [.003, .007, .003], STEEL if (row+col)%3 else '8da6bd', 4, METAL)
    mantle(body, BLUE, NAVY, 'ffbf59', '46b9d5')
    sleeves(body, IRON, LEATHER, plate=True)
    a, b = (V(arm[2]) for arm in ARMS['fighter'])
    sword(body, a, a-b, .712, .066, .152)
    expression(body, 'fighter')
    fighter_hair(body)


def archery(body):
    body.use('spine')
    # Shortbow strung across the back, with leather grip and carved tips.
    path = [(-.42, .331, .369), (-.404, .351, .448), (-.334, .388, .596),
            (-.196, .394, .754), (0, .393, .851),
            (.18, .357, .914), (.353, .284, .967), (.479, .218, 1.019), (.512, .172, 1.106)]
    body.sweep(path, [.007, .013, .023, .021, .018, .023, .024, .015, .007],
               'c08643', 7, shades=[BRASS, LEATHER, 'cd8d41', 'ac6434', BARK,
                                    'ac6434', 'cd8d41', LEATHER, BRASS])
    body.sweep([path[0], path[-1]], .004, GOLD, 5)
    body.sweep([(-.084, .394, .807), (.095, .377, .884)], .024, LEATHER, 7)
    # Four different fletching angles keep the quiver legible in silhouette.
    start, end = V((.117, .363, .435)), V((-.313, .267, .995))
    axis = (end-start).normalized()
    body.sweep([start, start.lerp(end, .1), start.lerp(end, .82), end],
               [.067, .084, .085, .099], LEATHER, 10)
    for t in (.075, .817, .967):
        body.sweep([start.lerp(end, t), start.lerp(end, t+.033)], .093 if t < .9 else .101,
                   BRASS, 9, METAL)
    for i in range(4):
        tip = end + V((.05*cos(i*1.57), .05*sin(i*1.57), 0)) + axis*(.208+.024*(i%3))
        body.sweep([tip-axis*.25, tip], .009, 'c78b4d', 6)
        body.sweep([tip-axis*.106, tip-axis*.049, tip-axis*.01],
                   [.006, .023, .016], 'fbdb9c' if i%2 else 'dc5330', 5)


def rogue(body):
    tunic(body, '733c32', '373146', '3c2733', '885135')
    body.use('spine')
    body.sweep([(-.17, -.088, .637), (-.071, -.162, .724),
                (.056, -.171, .799), (.174, -.093, .877)],
               (.033, .015), '3d2029', 7, hint=Z)
    for i in range(3):
        body.ball((-.066+i*.043, -.182, .721+i*.028), .011, BRASS, 7, 4, METAL)
    mantle(body, 'b8452e', '682130', 'ec9844', '7eb1a7', length=.395)
    sleeves(body, '493040', '39232d', '773d2d')
    archery(body)
    sword(body, ARMS['rogue'][0][2], (-.56, -.455, .49), .395, .039, .095)
    sword(body, ARMS['rogue'][1][2], (.45, -.359, -.84), .218, .032, .085, 'L')
    expression(body, 'rogue')
    rogue_hood(body)



def pleated(body, layers, base, n=28, folds=8):
    """A ring of fabric with a hem higher in the front for walking."""
    body.use('hips')

    def shape(i, j, a, p, ink):
        weight = 1-i/(len(layers)-1)
        weave = .5+.5*cos(folds*a)
        p.x *= 1-.09*weight*weave
        p.y *= 1-.13*weight*weave
        p.z += weight*(.067*max(0,-sin(a))**4+.014*weave)
        return p, paint(ink, .99-.45*weave*weight)

    body.loft(layers, base, n, fold=shape)


def mace(body, grip):
    body.use('handR')
    direction = V((-.31,-.16,.948)).normalized()
    cross = V((.948,0,.31)).normalized()
    depth = direction.cross(cross)
    pos = V(grip)
    path = [pos+direction*t for t in (-.168, -.131, -.066, .131, .166, .284, .326, .49, .532)]
    body.sweep(path, [.028,.037,.022,.022,.026,.026,.049,.049,0], BRASS, 9, METAL,
               hint=cross, shades=[BRASS,BRASS,LEATHER,LEATHER,BRASS,BRASS,IRON,STEEL,SILVER])
    body.ball(path[0],.044,BRASS,7,4,METAL,False)
    for distance in (.136, .267, .304, .472):
        p = pos+direction*distance
        body.sweep([p, p+.021*direction], .043 if distance < .3 else .063, BRASS, 8, METAL, hint=cross)
    # Eight tapered steel flanges meet at a brass lantern socket.
    for j in range(8):
        a = TAU*(j+.25)/8
        spoke = cross*cos(a)+depth*sin(a)
        side = direction.cross(spoke)
        rings = []
        for z, w in ((.323, .044),(.386, .108),(.443,.099),(.494,.045)):
            p = pos+direction*z
            rings.append([body.point(p + spoke*w, SILVER),
                          body.point(p + spoke*.039+side*.02, IRON),
                          body.point(p + spoke*.015, IRON),
                          body.point(p + spoke*.039-side*.02, STEEL)])
        body.skin(rings,METAL,False)
    body.ball(path[-1],.038,'5ec6bc',7,5,METAL,False)


def shield(body, grip):
    body.use('handL')
    center = V(grip)+V((.043,-.127,-.017))
    right = V((.913,.408,0))
    outward = right.cross(Z)
    # Leather grip and curved kite shield with a brass border and a waystar.
    body.sweep([V(grip)-.123*Z, V(grip)+.123*Z], .029, LEATHER, 7)
    for side in (-1,1):
        body.sweep([V(grip)+side*.123*Z,center+side*.123*Z], .022, IRON, 7, METAL)
    perimeter = [(0,.225),(-.096,.19),(-.21,.157),(-.203,.022),(-.161,-.109),
                 (-.094,-.196),(0,-.269),(.094,-.196),(.161,-.109),
                 (.203,.022),(.21,.157),(.096,.19)]
    rings = []
    for scale, depth, color in ((.985,-.05,IRON),(1,-.034,BRASS),(1,-.009,BRASS),
                                (.949,.007,GOLD),(.858,.009,BRASS),(.84,0,'165454'),
                                (.72,.006,'338572'),(.48,.022,'184c4b')):
        ring = []
        for x,h in perimeter:
            v = scale*(x*right+h*Z) + outward*(depth-x*x*.72)
            ring.append(body.point(center+v,color))
        rings.append(ring)
    rings.append([body.point(center+.033*outward,'286c59')])
    body.skin(rings,METAL,False)
    for x,h in perimeter[::2]:
        p = center+.919*(x*right+h*Z)+outward*(.009-x*x*.72)
        body.ball(p,.014,SILVER,6,4,METAL)
    emblem(body,center+outward*.046,.132,GOLD,axis=right,width=.74)
    for s in (-1,1):
        body.sweep([center+outward*.035+right*s*.034-Z*.139,
                    center+outward*.035+right*s*.093-Z*.078,
                    center+outward*.035+right*s*.13+Z*.047],
                   [0,.012,0], BRASS, 6, METAL)
    body.ball(center+outward*.057,.036,'58cbb7',8,4,METAL,False)


def cleric(body):
    jade, sage, cream = '286852', '70b497', 'fff0cb'
    tunic(body, IRON, '544956', '664039', 'a4693d')
    pleated(body, [(.188,.287,.248,0,0,jade),(.209,.284,.246,0,0,GOLD),
                   (.226,.284,.241,0,0,jade),(.255,.279,.236,0,0,sage),
                   (.28,.275,.231),(.394,.232,.197),(.551,.188,.16)], cream, n=32)
    body.use('spine')
    for row in range(4):
        for j in range(5):
            x, y, z = (j-2)*.032,-.161+.006*(j-2)**2,.65+.041*row
            body.sweep([(x-.014,y,z),(x,y-.008,z-.018),(x+.014,y,z)],
                       [.004,.006,.004],SILVER,4,METAL)
    for s in (-1,1):
        body.sweep([(s*.101,-.119,.893),(s*.139,-.139,.811),
                    (s*.123,-.127,.71),(s*.097,-.128,.617)],
                   [(.085,.039),(.068,.035),(.064,.029),(.057,.018)],
                   cream,7,hint=X)
        body.sweep([(s*.036,-.161,.895),(s*.079,-.169,.82),
                    (s*.071,-.16,.71),(s*.051,-.141,.616)],.007,BRASS,5,METAL)
    mantle(body,cream,'ad8458',jade,'0f9278',length=.602)
    sleeves(body,cream,PALETTES['cleric'][0],jade)
    # Life-domain pendant matches the inlay of the party's lantern.
    body.use('spine')
    body.sweep([(-.124,-.169,.931),(-.071,-.202,.863),
                (0,-.209,.788),(.071,-.202,.863),(.124,-.169,.931)],.007,BRASS,5,METAL)
    body.ball((0,-.209,.771),(.059,.015,.059),BRASS,12,4,METAL)
    body.ball((0,-.22,.771),(.054,.013,.054),jade,12,4,METAL)
    emblem(body,(0,-.236,.771),.059,GOLD)
    mace(body, ARMS['cleric'][0][2])
    shield(body, ARMS['cleric'][1][2])
    expression(body,'cleric')
    cleric_hair(body)




def oru_lantern(body):
    body.use('handle')
    grip = body.bones['handle'][0]
    p = grip + V((-.027,-.051,-.251))
    x, y, z = p
    edge = '79482d'
    hue = 'ffb72b'
    body.sweep([p-.068*X+.123*Z, grip-.062*X, grip, grip+.062*X, p+.068*X+.123*Z],
               .009, BRASS, 6, METAL)
    body.loft([(z-.166,.108,.108,x,y,edge),(z-.138,.122,.122,x,y,BRASS),
               (z-.119,.089,.089,x,y,edge),(z+.051,.089,.089,x,y,edge),
               (z+.078,.138,.138,x,y,BRASS),(z+.104,.102,.102,x,y,edge),
               (z+.147,.036,.036,x,y,BRASS)],edge,8,METAL,False)
    body.loft([(z-.119,.094,.094,x,y,'ed681b'),(z-.032,.1,.1,x,y,'fff5b1'),
               (z+.071,.095,.095,x,y,hue)],hue,8,GLOW,False)
    for j in range(8):
        a = TAU*j/8
        v = V((cos(a),sin(a),0))
        b = p+.099*v
        body.sweep([b-.139*Z,b+.071*Z],[.012,.009],edge,6,METAL)
        body.ball(b-.13*Z,.013,GOLD,5,3,METAL)
    body.ball(p+.15*Z,(.046,.046,.025),BRASS,8,4,METAL)


def oru(body):
    indigo, sea, oilskin = '263045', '2c525c', 'be7237'
    tunic(body, sea, '874c35','472b2d','77382d',wide=True)
    mantle(body,indigo,'21172a','ae6b45','367275',length=.512)
    sleeves(body,sea,PALETTES['oru'][0],oilskin)
    body.use('spine')
    # Sailcloth braces over a knitted river-blue jacket.
    for s in (-1,1):
        body.sweep([(s*.13,-.119,.914),(s*.15,-.115,.808),
                    (s*.123,-.133,.729),(s*.117,-.137,.609)],
                   (.028,.014), LEATHER,6)
        body.ball((s*.138,-.142,.768),(.028,.015,.022),BRASS,6,4,METAL)
        body.sweep([(s*.202,.105,.933),(s*.254,.009,.898),
                    (s*.247,-.089,.886),(s*.163,-.14,.834)],
                   [.055,.076,.071,.04],indigo,7)
    body.loft([(.861,.181,.161,0,-.006,'91442d'),(.876,.218,.178,0,.012),
               (.933,.228,.184,0,.024),(.959,.178,.154,0,.032,'c76b39')],oilskin,14)
    body.sweep([(.164,-.137,.912),(.109,-.181,.851),
                (.126,-.183,.727),(.091,-.186,.651)],
               [(.056,.031),(.043,.026),(.044,.02),(.038,.014)],oilskin,7)
    for j in range(4):
        body.ball((0,-.163,.66+.044*j), .012, BRASS, 6,3,METAL)
    body.use('hips')
    # A coil of the keeper's ferry rope hangs off the hip.
    for j in range(3):
        offset = V((.204+j*.017,.07,.535))
        points = [offset+V((.018*sin(i*.628),.109*cos(i*.628),.146*sin(i*.628))) for i in range(11)]
        body.sweep(points,.016,'dc9f58' if j%2 else 'b1784c',6)
    body.sweep([(.206,.069,.629),(.269,.07,.651),(.245,.073,.721)],
               .026,LEATHER,7)
    oru_lantern(body)
    expression(body,'oru')
    oru_beard(body)




def blue_pot(body):
    # A deep cobalt-glazed belly and the handmade brass bail sit on their own
    # pivot. Broad pale dots around the neck pick up light as the cook walks.
    body.use('handle')
    grip=body.bones['handle'][0]
    point=grip+V((.032,-.127,-.242))
    x,y,z=point
    azure,blue,midnight='3a9dce','205291','14254f'
    body.loft([(z-.134,.099,.099,x,y,midnight),(z-.121,.141,.141,x,y,blue),
               (z-.082,.184,.184,x,y,blue),(z-.031,.201,.201,x,y,azure),
               (z+.027,.19,.19,x,y,blue),(z+.042,.169,.169,x,y,blue),
               (z+.068,.161,.161,x,y,azure),(z+.081,.18,.18,x,y,blue),
               (z+.098,.174,.174,x,y,BRASS),(z+.106,.161,.161,x,y,GOLD),
               (z+.093,.153,.153,x,y,midnight),(z+.066,.15,.15,x,y,midnight)],
              blue,16,METAL)
    for j in range(11):
        a=TAU*j/11
        v=V((cos(a),sin(a),0))
        body.ball(point+v*.198-.018*Z,(.014,.014,.017),'aedee6',6,3,METAL)
    for side in (-1,1):
        anchor=point+V((side*.173,0,.052))
        body.sweep([anchor,anchor+V((side*.015,.016,.073)),
                    grip+V((side*.122,-.036,-.019)),
                    grip+V((side*.066,0,0)),grip],.01,BRASS,6,METAL)
        body.ball(anchor,.024,BRASS,7,4,METAL)
    body.ball(point+.059*Z,(.152,.152,.027),'c55f26',14,4)
    for j in range(8):
        a=TAU*j/8
        p = point + V((.084*cos(a),.084*sin(a),.079))
        body.ball(p,(.026,.019,.013),('f1cc81','6e9437','eb7c1b')[j%3],6,3)
    body.use('handR')
    grip=body.bones['handR'][0]
    shaft=V((-.43,-.28,.862)).normalized()
    body.sweep([grip-.164*shaft,grip-.121*shaft,grip+.229*shaft,grip+.256*shaft],
               [.026,.021,.017,.028],'9e542e',8,shades=['5d322a','a46039','d79450','a56740'])
    body.sweep([grip+.207*shaft,grip+.231*shaft],.023,BRASS,7,METAL)
    # Bowl of the ladle has a painted outer surface and a dark recess.
    center=grip+.332*shaft
    rim=[]
    for i,(r,d,ink) in enumerate(((0,-.057,'834127'),(.74,-.037,'a35a34'),
                                  (1,0,'c48350'),(.83,.008,'f1a65b'),
                                  (.65,-.014,'a35a34'),(0,-.035,'643222'))):
        ring=[]
        for j in range(12 if r else 1):
            a=TAU*j/12
            p=V((.076*r*cos(a),-d,.096*r*sin(a)))
            ring.append(body.point(center + rotation(8,-31,-24) @ p,ink))
        rim.append(ring)
    body.skin(rim)


def tavi(body):
    peacock,lapis,flax='257790','123c6c','e6bf80'
    tunic(body,peacock,'573540',BOOT,'8d4a34',wide=True)
    pleated(body,[(.227,.283,.234,0,0,lapis),(.249,.281,.232,0,0,'bad6dd'),
                  (.271,.277,.23,0,0,lapis),(.31,.272,.229,0,0,peacock),
                  (.401,.229,.199),(.552,.185,.162)],peacock,n=32)
    # Fitted bib, sash and folded towel at the belt.
    body.use('spine')
    for s in (-1,1):
        body.sweep([(s*.149,.027,.907),(s*.134,-.099,.886),(s*.09,-.146,.771)],
                   (.029,.012),flax,6)
        body.ball((s*.086,-.18,.763),.016,BRASS,7,4,METAL)
    body.loft([(.61,.159,.055,0,-.124),(.647,.157,.047,0,-.132),
               (.71,.137,.045,0,-.14),(.786,.119,.036,0,-.143)],
              flax,12)
    body.loft([(.846,.199,.151,0,0,'7f3634'),(.897,.22,.171,0,0,'be4433'),
               (.91,.191,.159,0,0,'ffb25d'),(.945,.163,.148,0,0,'bd4c34'),
               (.966,.145,.14,0,0,'7f3634')],'c04c37',15)
    body.sweep([(-.161,-.109,.887),(-.095,-.163,.818),(-.091,-.204,.728)],
               [.042,.045,0],'a43537',7)
    body.ball((-.136,-.154,.863),(.043,.036,.033),'cd5237',7,4)
    body.use('hips')
    body.loft([(.353,.16,.054,0,-.167,flax),(.372,.157,.057,0,-.168,lapis),
               (.395,.16,.054,0,-.161,flax),(.552,.145,.043,0,-.133,flax)],flax,16)
    body.sweep([(-.078,-.194,.484),(-.051,-.207,.449),(.018,-.207,.439),(.079,-.194,.482)],
               .007,'bf7137',5)
    sleeves(body,flax,PALETTES['tavi'][0],peacock)
    blue_pot(body)
    expression(body,'tavi')
    tavi_hair(body)


def character(key):
    body = Body(key)
    if key == 'wickling':
        wickling(body)
    else:
        rig_body(body)
        {'fighter':fighter, 'rogue':rogue, 'cleric':cleric, 'oru':oru, 'tavi':tavi}[key](body)
    return body.commit(EQUIPMENT[key])
