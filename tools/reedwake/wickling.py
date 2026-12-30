"""A stray ferry spark in a rain-soaked coat of rushes."""
from math import cos, sin, pi

from craft import X, Y, Z, TAU, V, CLOTH, GLOW, METAL, rotation, paint, tint

BARK = '493135'
HEART = 'ff7833'
TIP = 'ffdd69'
STRAW = 'd4994c'
SUN = 'edbd60'
RUSH = '4a8647'
LIME = 'afd157'
PINE = '194842'
SEA = '29816b'
COAL = '321e31'


def leaf(body, line, widths, axis, color, edge, rib=True):
    """A stiff painted fold with a raised midrib and two differently lit sides."""
    layers = []
    spine = []
    points = [V(p) for p in line]
    axis = V(axis).normalized()
    for j, (p,w) in enumerate(zip(points,widths)):
        forward = (points[min(j+1,len(points)-1)]-points[max(0,j-1)]).normalized()
        ridge = forward.cross(axis).normalized()
        axis = ridge.cross(forward).normalized()
        t = j/(len(line)-1)
        spine.append(p+ridge*w*.36)
        shade = tint(color,edge,t*t*.67)
        if w == 0:
            layers.append([body.point(p,edge)])
            continue
        layers.append([body.point(p+axis*w,tint(shade,edge,.38)),
                       body.point(p+ridge*.36*w,paint(shade,.86)),
                       body.point(p-axis*w,tint(shade,edge,.48)),
                       body.point(p-ridge*.08*w,paint(shade,.49))])
    body.skin(layers,CLOTH,False)
    if rib:
        body.sweep(spine,[w*.064 for w in widths],edge,4)


def coat(body):
    body.use('hips')
    body.ball((0,0,.227),(.11,.092,.095),PINE,11,5)
    body.use('spine')
    body.loft([(.166,.134,.126,0,0,PINE),(.202,.139,.132),
               (.354,.125,.116,0,0,SEA),(.391,.165,.131),
               (.422,.09,.084)],'236044',12)
    # A double skirt of interleaved, broad, folded reed leaves.
    body.use('mantle')
    for row in range(2):
        for i in range(13):
            a=TAU*(i+row*.46)/13
            outward=V((cos(a),sin(a),0))
            axis=V((sin(a),-cos(a),0))
            width=.055+.014*cos(3*a)**2
            height=.107+.03*(i%3)+.076*row
            sway=axis*(.028*sin(a*4))
            p=V((0,0,.375+.036*row))
            reach=.211+.011*row+.031*sin(a*3)
            leaf(body,[p+outward*.109,p+outward*(.143+.029*row)-Z*.069,
                       Z*(height+.046)+outward*reach*.82+sway,
                       Z*height+outward*reach+sway*1.3],
                 [.025,.059,width,0],axis,
                 (PINE,SEA,RUSH)[(i+row)%3], LIME if i%3 else STRAW,i%2==0)
    # A cord ties the coat below the spark, home to a tiny brass ferry bell.
    body.use('spine')
    for j in (0,1):
        points=[V((.171*cos(a),.161*sin(a),.339+.016*j+.008*sin(3*a+j)))
                for a in (TAU*i/18 for i in range(19))]
        body.sweep(points,.012,STRAW if j else '966236',5,hint=Z)
    for s in (-1,1):
        body.sweep([(0,-.168,.337),(.044*s,-.183,.29),(.035*s,-.194,.241)],
                   [.011,.008,0],SUN,5)
    body.loft([(.263,.043,.043,0,-.203),(.276,.048,.048,0,-.203,SUN),
               (.302,.03,.03,0,-.202),(.319,.017,.017,0,-.195)],
              'bd6d24',8,METAL)
    body.ball((0,-.203,.265),.018,TIP,7,4,GLOW)


def roots(body):
    for suffix,s in (('R',-1),('L',1)):
        for i,name in enumerate(('thigh','calf')):
            body.use(name+suffix)
            a = body.bones[name+suffix][0]
            b = body.bones[('calf' if i==0 else 'foot')+suffix][0]
            body.sweep([a,a.lerp(b,.64),b],[.047,.038,.047],BARK,7,
                       shades=[PINE,'b16b2a',BARK])
            body.ball(b,.046,'8a583b',7,4)
        body.use('foot'+suffix)
        x,y,_=body.bones['foot'+suffix][0]
        body.loft([(.005,.049,.073,x,y-.028,BARK),(.026,.059,.078,x,y-.029,'92503a'),
                   (.052,.052,.066,x,y-.016),(.078,.043,.043,x,y)],'755436',8)
        for i in (-1,0,1):
            body.sweep([(x+.018*i,y-.044,.035),(x+.037*i,y-.087,.022),
                        (x+.054*i,y-.127+.022*abs(i),.014)],
                       [.023,.023,0],'995332',6)
        body.use('arm'+suffix)
        a,b,c=(body.bones[joint+suffix][0] for joint in ('arm','elbow','hand'))
        body.sweep([a,b],[.038,.027],STRAW,8)
        leaf(body,[a,a.lerp(b,.38)+Z*.022,b,b+X*s*.061-Z*.024],
             [.021,.069,.043,0],Y*s,PINE,LIME)
        body.use('elbow'+suffix)
        body.sweep([b,c],[.028,.023],'a36331',8)
        body.ball(b,.03,'874426',7,4)
        body.sweep([c.lerp(b,.1),c.lerp(b,.24)],.034,STRAW,7)
        body.use('hand'+suffix)
        body.ball(c,.04,SEA,7,5)
        for j in (-1,0,1):
            p=c+V((s*(.031-.018*j),-.059,.042*j))
            end=c+V((s*.014,-.108,.051*j-.008))
            body.sweep([c,p,end],[.016,.015,.007],'53904a',6,shades=[PINE,SEA,LIME])
            body.ball(end,.009,SUN,5,3)
        # A folded, reed-green snapper extends from the right wrist.
        if s < 0:
            leaf(body,[c,c+V((-.078,-.055,.075)),c+V((-.101,-.097,.155)),
                       c+V((-.068,-.162,.203))],[.014,.036,.028,0],X,PINE,LIME)


def spark(body):
    body.use('head')
    # Curled outer sepals hold a teardrop-shaped ember.
    for j in range(11):
        a=TAU*(j+.25)/11
        out=V((cos(a),sin(a),0))
        axis=V((sin(a),-cos(a),0))
        reach=.219+.027*cos(a*3)
        height=.564+.089*sin(a)-.035*max(0,-sin(a))**3
        leaf(body,[out*.103+Z*.364,out*.183+Z*.412,
                   out*reach*.94+Z*(height-.042)-axis*.027,
                   out*reach+Z*height-axis*.054],
             [.045,.072,.058,0],axis,
             (PINE,RUSH,SEA)[j%3],STRAW if j%2 else LIME,True)
    body.loft([(.361,.045,.04,0,0,'ae3522'),(.395,.137,.129,0,-.018,'ed4b13'),
               (.467,.184,.163,0,-.023,'ff8218'),(.548,.179,.164,0,-.016,'ffe359'),
               (.618,.131,.117,-.013,.006,'ff8b1c'),(.68,.096,.076,-.018,.009,'ef431b')],
              HEART,16,GLOW)
    # The two coal eyes, highlights and smile move independently of the flame.
    body.use('eyes')
    for s in (-1,1):
        body.ball((.074*s,-.169,.513),(.039,.021,.051),COAL,10,6,rot=rotation(0,-7*s,22*s))
        body.ball((.074*s-.011,-.189,.532),.011,'fff4b1',7,4,GLOW)
        body.ball((.074*s+.012,-.19,.495),.005,'ff9c28',6,3,GLOW)
    body.use('smile')
    body.sweep([(-.031,-.186,.47),(-.014,-.19,.457),(.009,-.191,.454),
                (.033,-.188,.476)],[0,.005,.006,0],COAL,7)
    body.use('head')
    for s in (-1,1):
        for i in range(3):
            body.ball((s*(.104+.012*i),-.155+.011*i,.483+.015*(i%2)),
                      (.008,.005,.006),'bd5317',5,3)
    # Folded channels of flame twist independently above the ember.
    body.use('tuft')
    body.loft([(.591,.141,.134,0,0,'ff8b1a'),(.669,.128,.107,-.021,.008,'fa5310'),
               (.736,.076,.081,.024,.011,'e32908'),(.803,.053,.044,.064,.026,'ff740b'),
               (.874,0,0,.02,.014,'fff178')],HEART,12,GLOW)
    for s in (-1,1):
        body.sweep([(.074*s,0,.591),(.136*s,-.022,.657),
                    (.169*s,-.017,.702),(.14*s,.021,.78 if s<0 else .751)],
                   [.07,.065,.034,0],HEART,8,GLOW,shades=['ef2c11','f85911','ff7a19',TIP])
    body.sweep([(-.044,-.094,.615),(-.048,-.105,.669),
                (.007,-.073,.714),(-.015,-.064,.811)],
               [.037,.046,.026,0],'fff382',7,GLOW,shades=['ffbc15',TIP,'fff779','ffa624'])
    body.use('ember')
    for x,y,z,r in ((-.179,.042,.805,.017),(.147,-.042,.793,.023),
                    (.209,.015,.674,.014),(-.095,-.067,.844,.009)):
        body.ball((x,y,z),(r,r,1.43*r),'ffae23',7,4,GLOW,False)


def wickling(body):
    body.bone('root',(0,0,0))
    body.bone('hips',(0,0,.244),'root')
    body.bone('spine',(0,0,.244),'hips')
    body.bone('mantle',(0,0,.306),'spine')
    body.bone('head',(0,0,.381),'spine')
    body.bone('eyes',(0,-.164,.513),'head')
    body.bone('smile',(0,-.182,.46),'head')
    body.bone('tuft',(0,.008,.626),'head')
    body.bone('ember',(0,.008,.725),'tuft')
    for s,side in (('R',-1),('L',1)):
        body.bone('thigh'+s,(.072*side,0,.241),'hips')
        body.bone('calf'+s,(.093*side,-.048,.148),'thigh'+s)
        body.bone('foot'+s,(.104*side,.008,.058),'calf'+s)
        body.bone('arm'+s,(.119*side,0,.348),'spine')
        body.bone('elbow'+s,(.234*side,-.052,.279),'arm'+s)
        body.bone('hand'+s,(.256*side,-.149,.338),'elbow'+s)
    coat(body)
    roots(body)
    spark(body)
