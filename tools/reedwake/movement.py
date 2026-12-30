"""Animation clips for the Reedwake armatures.

Feet solve against stationary ground or an in-place stride. The fighter's
wrists follow one rigid grip throughout a cut so the sword stays two-handed.
The engine alone advances the character's map position.
"""
from math import cos, sin, pi, sqrt
import bpy
from mathutils import Quaternion

from craft import V, Y, Z, TAU, rotation

# Duration in frames at 24 fps. Extra keys break up regular, robotic movement.
FRAMES = {
    'idle': [0, 11, 22, 32, 42, 51, 54, 56, 59, 65, 74, 84],
    'walk': list(range(0, 21, 2)),
    'strike': [0, 2, 3, 5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 15, 16, 17],
    'hit': [0, 2, 3, 5, 8, 11],
    'down': [0, 5, 10, 14, 17, 21],
    'cast': [0, 4, 8, 12, 15, 19, 24],
    'talk': [0, 6, 9, 13, 18, 23, 27, 32, 37, 42],
    'cheer': [0, 4, 8, 11, 14, 18, 22, 27, 32],
}


def curve(t, nodes):
    for (a, va), (b, vb) in zip(nodes, nodes[1:]):
        if a <= t <= b:
            return va+(vb-va)*(t-a)/(b-a)
    return nodes[-1][1]


def kinematic_chain(parts, base, target, desired):
    """Two-segment solve with the pole derived from the authored rest pose."""
    a, b, c = (base[name] for name in parts)
    old, fore, goal = b-a, c-b, target-a
    side = (c-a).normalized()
    pole = (old - side*old.dot(side)).normalized()
    bend = side.rotation_difference(goal.normalized()) @ pole
    d = min(old.length+fore.length-.00001, max(abs(old.length-fore.length)+.00001, goal.length))
    h = (d*d+old.length_squared-fore.length_squared)/(2*d)
    upper = h*goal.normalized() + sqrt(max(0, old.length_squared-h*h))*bend
    lower = d*goal.normalized()-upper
    q1 = old.rotation_difference(upper)
    q2 = fore.rotation_difference(lower)
    return {parts[0]: q1, parts[1]: q1.inverted() @ q2, parts[2]: q2.inverted() @ desired}


def sword_keys(t, action, stride, lift):
    """Shared sword axis and midpoint offsets relative to the chest."""
    origin = V((-.079, -.0045, .059)).normalized()
    if action == 'strike':
        keys = [
            (0, (0, 0, 0), origin),
            (.25, (-.031, .06, .133), (-.52, .23, .81)),
            (.41, (-.018, .032, .158), (-.34, .03, .97)),
            (.53, (.028, -.041, .087), (-.17, -.78, .56)),
            (.59, (.072, -.04, .013), (.21, -.94, .06)),
            (.65, (.126, -.028, -.036), (.62, -.71, -.12)),
            (.77, (.154, .009, -.05), (.83, -.43, -.19)),
            (1, (0, 0, 0), origin),
        ]
        delta = curve(t, [(f, V(off)) for f, off, _ in keys])
        desired = curve(t, [(f, V(direction)) for f, _, direction in keys])
        return delta, origin.rotation_difference(desired.normalized())
    if action in ('cast', 'cheer'):
        return V((.05, .043, .189))*lift, rotation(-10*lift, 34*lift, 8*lift)
    if action == 'down':
        return V((.012, .034, -.046))*lift, rotation(-23*lift, -16*lift, 3*lift)
    return V((.017*stride, .003*lift, .023*lift)), rotation(-3*lift, -4*stride, 4*stride)


def greatsword(pose, rest, action, t, stride, lift):
    grip = (rest['handR'] + rest['handL'])*.5
    delta, angle = sword_keys(t, action, stride, lift)
    # Stay within reach at both ends of the handle, even at full extension.
    for i in range(25, -1, -1):
        w = i/25
        orientation = Quaternion().slerp(angle, w)
        targets = [grip + w*delta + orientation @ (rest['hand'+s]-grip) for s in ('R', 'L')]
        if all((target-rest['arm'+s]).length <= (rest['hand'+s]-rest['elbow'+s]).length+
               (rest['elbow'+s]-rest['arm'+s]).length for s, target in zip(('R', 'L'), targets)):
            break
    for suffix, target in zip(('R', 'L'), targets):
        chain = ['arm'+suffix, 'elbow'+suffix, 'hand'+suffix]
        pose.update(kinematic_chain(chain, rest, target, orientation))


def life(action, t):
    pulse = sin(pi*t)
    lift, weight, stride, reach = pulse, 0, 0, 0
    if action == 'idle':
        lift = sin(TAU*t)
    elif action == 'walk':
        stride = sin(TAU*t)
        weight = .5*(1-cos(2*TAU*t))
        lift = sin(2*TAU*t)
    elif action == 'strike':
        lift = curve(t, [(0, 0), (.294, -.82), (.41, -1), (.59, 1), (.77, .43), (1, 0)])
        weight = curve(t, [(0, 0), (.294, .68), (.53, 0), (.7, 1), (1, 0)])
        reach = curve(t, [(0, 0), (.295, 1), (.41, 1), (.59, .35), (.765, -.13), (1, 0)])
    elif action == 'hit':
        lift = curve(t, [(0, 0), (.182, 1), (.27, .94), (.725, -.07), (1, 0)])
        weight = pulse
    elif action == 'down':
        lift = curve(t, [(0, 0), (.24, .28), (.476, .79), (.66, 1), (.809, .93), (1, 1)])
        weight = lift
    elif action == 'cast':
        lift = curve(t, [(0, 0), (.16, -.15), (.5, 1), (.625, .91), (1, 0)])
        weight = max(0, -lift*3)
        reach = lift
    elif action == 'cheer':
        lift = curve(t, [(0, 0), (.125, -.18), (.344, 1), (.563, .58), (.69, .71), (1, 0)])
        weight = curve(t, [(0, 0), (.125, 1), (.25, 0), (.344, -1.9), (.438, 0), (.563, 1), (.69, 0), (1, 0)])
        reach = lift
    elif action == 'talk':
        reach = pulse*(.67+.33*sin(3*TAU*t))
    return lift, weight, stride, reach


def actor_pose(action, t, rest, key):
    lift, weight, stride, reach = life(action, t)
    pulse, phase = sin(pi*t), TAU*t
    offsets, scales = {}, {}
    pitch, roll, turn = (0, 0, 0)
    gaze, tilt, look = (0, 0, 0)
    tail = 2*lift
    rise, sway, forward = 0, 0, 0
    eyelid, mouth = 1, 1
    if action == 'idle':
        gaze, tilt, look = 1.45*lift, 2*sin(2*phase), -6*lift
        pitch, turn = -.9*lift, 2.6*lift
        offsets['spine'] = V((0, 0, .009*lift))
        eyelid = curve(t, [(0, 1), (54/84, 1), (56/84, .075), (59/84, 1), (1, 1)])
    elif action == 'walk':
        pitch, roll, turn = 6+2*lift, 3*cos(phase), -10*stride
        gaze, look = -3+2*lift, 7*stride
        tail = 13+5*lift
        rise, sway = -.029*weight, -.022*cos(phase)
    elif action == 'strike':
        pitch, roll, turn = 7*lift, -6*lift, 28*lift
        gaze, look = -2*lift, -18*lift
        rise, forward = -.035*weight, -.043*lift
        tail = 14*lift
    elif action == 'hit':
        pitch, roll, turn = -17*lift, 12*lift, -12*lift
        gaze, tilt = -8*lift, 7*lift
        rise, forward = -.04*weight, .06*lift
        eyelid = 1-.94*max(0, lift)
        tail = 14*lift
    elif action == 'down':
        pitch, roll, turn = 26*lift, 11*lift, -9*lift
        gaze, tilt = 21*lift, 8*lift
        # Settle onto the knee without driving the stiff robe through the floor.
        drop = .18 if key in ('cleric', 'tavi') else .25
        rise, forward = -drop*weight, .09*lift
        eyelid = 1-.93*lift
        tail = 18*lift
    elif action == 'cast':
        pitch, turn = -7*lift, -13*lift
        gaze, tilt, look = -8*lift, 6*lift, 11*lift
        rise, forward = -.044*weight, -.02*lift
        tail = 21*lift
    elif action == 'talk':
        pitch, turn = 3*reach, -7*lift
        gaze, tilt, look = 8*pulse*sin(2*phase), 7*lift, 11*lift
        mouth = 1+1.34*pulse*sin(3*phase)**2
        sway = -.019*lift
    elif action == 'cheer':
        pitch, turn, roll = -6*lift+5*weight, 6*lift, -6*lift
        gaze, tilt = -12*lift, -6*lift
        mouth = 1+1.2*max(0, lift)
        rise = -.054*weight
        tail = 12*lift

    spirit = key == 'wickling'
    if spirit:
        sway *= .61
        forward *= .59
        rise *= .19
        if action == 'idle':
            sway = .009*sin(phase)
            offsets['spine'] = V((0,0,.018*sin(2*phase)))
        if action == 'down':
            pitch *= .54
            gaze *= .63
    offsets['hips'] = V((sway, forward, rise))
    scales['eyes'] = V((1, 1, eyelid))
    scales['smile'] = V((1, 1, mouth))
    pose = {'spine': rotation(pitch, roll, turn),
            'head': rotation(-8+gaze, tilt, look),
            'tuft': rotation(gaze*.45, tilt*.54, -turn*.15),
            'mantle': rotation(tail, -turn*.2, turn*.11)}
    if spirit:
        # The tiny borrowed spark leans with the rushes. Its sparks continue
        # lifting even as the coat and knotted roots settle on the ground.
        flame = .057*sin(2*phase)+.047*sin(3*phase)
        size = 1+flame
        if action == 'down':
            size = 1-.95*lift
        elif action in ('cast','cheer','strike'):
            size += lift*.23
        scales['tuft'] = V((.7+.3*size,.7+.3*size,size))
        pose['tuft'] = rotation(-7*lift,11*sin(2*phase),9*stride)
        offsets['ember'] = V((.021*sin(phase*2),.011*sin(phase),.036*sin(phase)))
        pose['ember'] = rotation(0,0,15*sin(phase))
        pose['mantle'] = rotation(tail*.36,0,12*sin(phase))
    for suffix, sign in (('R', -1), ('L', 1)):
        chain = ['thigh'+suffix, 'calf'+suffix, 'foot'+suffix]
        target = rest[chain[-1]] - offsets['hips']
        toe = 0
        if action == 'walk':
            moving = max(0, sign*cos(phase))
            target.y += sign*(.075 if spirit else .145)*stride
            target.z += (.056 if spirit else .091)*moving
            toe = 13*moving*sin(phase)*sign
        elif action == 'cheer':
            target.z += max(0, rise)*1.3
            toe = -19*max(0, -weight)
        pose.update(kinematic_chain(chain, rest, target, rotation(toe)))

    if key == 'fighter':
        greatsword(pose, rest, action, t, stride, lift)
    else:
        for suffix, side in (('R', -1), ('L', 1)):
            swing = (20 if key not in ('tavi', 'oru') else 8)*stride*side
            if action == 'strike' and side == -1:
                swing += -85*reach
            elif action in ('cheer', 'cast') and side == -1:
                swing += (-104 if action == 'cheer' else -83)*reach
            elif action == 'talk' and side == -1:
                swing += -14*reach
            elif action == 'hit':
                swing += 14*lift
            elif action == 'down':
                swing += -22*lift
            pose['arm'+suffix] = rotation(swing, -side*reach*22, side*6*reach)
            pose['elbow'+suffix] = rotation(-6*reach, side*9*reach, 0)
            pose['hand'+suffix] = rotation(3*lift-.48*swing, side*4*reach, 0)
            if key == 'rogue' and action == 'down' and suffix == 'L':
                pose['handL'] = rotation(-56*lift, 0, 0)
            if key == 'oru' and suffix == 'L' and action in ('cheer', 'talk'):
                pose['armL'] = rotation(-24*reach, -14*reach, 14*reach)
                pose['elbowL'] = rotation(-19*reach, 0, 9*reach)
                pose['handL'] = rotation(17*reach, 0, -8*reach)
            if key == 'tavi' and action == 'down':
                pose['elbowL'] = rotation(-28*lift,0,0)
            if key == 'tavi' and action == 'talk':
                pose['handR'] = rotation(-14*reach,-7*reach,0)
            if spirit:
                snap = lift if action == 'strike' and side == -1 else 0
                wave = 6*sin(phase*2+side*.53)
                gesture = reach if action in ('cheer','cast','talk') else 0
                pose['arm'+suffix] = rotation(9*stride*side-19*gesture,
                                              -side*(wave+37*gesture),
                                              -side*(23*snap+7*stride))
                pose['elbow'+suffix] = rotation(32*snap, -side*wave, -side*13*snap)
                pose['hand'+suffix] = rotation(42*snap, wave, 3*lift)
    if 'handle' in rest:
        # The bail turns freely in the grip. Cancel its parent's rotation so
        # the hanging lantern or soup pot swings from the handle, never flips.
        hand = 'R' if key == 'oru' else 'L'
        carried = pose['spine'] @ pose['arm'+hand] @ pose['elbow'+hand] @ pose['hand'+hand]
        pose['handle'] = carried.inverted() @ rotation(-7*stride+3*lift, 5*reach, 7*stride)
    if key == 'oru':
        offsets['whiskers'] = V((0,0,.009*(mouth-1)))
    return pose, offsets, scales


def animate(rig, key):
    scene = bpy.context.scene
    rig.animation_data_create()
    base = {bone.name: bone.head_local.copy() for bone in rig.data.bones}
    for name, frames in FRAMES.items():
        action = bpy.data.actions.new(name=name)
        action.use_fake_user = True
        rig.animation_data.action = action
        previous = {}
        poses = [actor_pose(name, f/frames[-1], base, key) for f in frames]
        # Leave constant bind channels out of the clips. These otherwise account
        # for most of the sampler work on a five-person party.
        tracks = {}
        for bone in rig.pose.bones:
            ref = bone.name
            channels = []
            if any(q.get(ref, Quaternion()).angle > .0001 for q, _, _ in poses):
                channels.append('rotation_quaternion')
            if any(p.get(ref, V((0, 0, 0))).length > .0001 for _, p, _ in poses):
                channels.append('location')
            if any((s.get(ref, V((1, 1, 1)))-V((1, 1, 1))).length > .0001 for _, _, s in poses):
                channels.append('scale')
            tracks[ref] = channels
        for frame, (pose, offsets, scales) in zip(frames, poses):
            for bone in rig.pose.bones:
                q = pose.get(bone.name, Quaternion())
                if bone.name in previous and previous[bone.name].dot(q) < 0:
                    q.negate()
                previous[bone.name] = q
                bone.rotation_quaternion = q
                bone.location = offsets.get(bone.name, (0, 0, 0))
                bone.scale = scales.get(bone.name, (1, 1, 1))
                for channel in tracks[bone.name]:
                    bone.keyframe_insert(data_path=channel, frame=frame, group=bone.name)
        for track in action.fcurves:
            for point in track.keyframe_points:
                point.interpolation = 'LINEAR'
    rig.animation_data.action = bpy.data.actions['idle']
    scene.frame_set(0)
