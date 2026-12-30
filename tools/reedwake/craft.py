"""Small mesh-building vocabulary for the Reedwake cast, in Blender metres.

All pieces join one armature mesh. Pigment lives on vertices, so the browser
can draw everything in at most three passes without loading any texture.
"""
from math import cos, sin, pi, radians
from functools import lru_cache

import bpy
from mathutils import Euler, Vector as V

TAU = 2 * pi
CLOTH, METAL, GLOW = range(3)
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
FRONT = -Y


@lru_cache(None)
def srgb(hex_color):
    def expand(i):
        c = int(hex_color[i:i+2], 16) / 255
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055)**2.4
    return tuple(expand(i) for i in (0, 2, 4))


def paint(color, brightness=1):
    rgb = srgb(color) if isinstance(color, str) else color
    return tuple(min(1, c * brightness) for c in rgb)


def tint(a, b, t=.5):
    return tuple(x * (1-t) + y * t for x, y in zip(paint(a), paint(b)))


def rotation(x=0, y=0, z=0):
    return Euler(tuple(radians(v) for v in (x, y, z)), 'XYZ').to_quaternion()


def shader(name, roughness=.78, metallic=0, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    graph = mat.node_tree
    bsdf = graph.nodes.get('Principled BSDF')
    coat = graph.nodes.new('ShaderNodeVertexColor')
    coat.layer_name = 'Paint'
    graph.links.new(coat.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission:
        bsdf.inputs['Emission Color'].default_value = (*srgb(emission), 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return mat


class Body:
    def __init__(self, name):
        self.name = name
        self.vertices, self.colors, self.faces, self.surfaces = [], [], [], []
        self.bones, self.groups = {}, {}
        self.joint = 'root'

    def bone(self, name, origin, parent=None):
        self.bones[name] = (V(origin), parent)
        self.groups[name] = []

    def use(self, name):
        self.joint = name

    def point(self, pos, color):
        i = len(self.vertices)
        self.groups[self.joint].append(i)
        self.vertices.append(tuple(pos))
        self.colors.append(paint(color))
        return i

    def face(self, indices, mat=CLOTH, smooth=True, toward=None):
        if toward is not None:
            a, b, c = (V(self.vertices[i]) for i in indices[:3])
            if (b-a).cross(c-a).dot(V(toward)) < 0:
                indices = indices[::-1]
        self.faces.append(indices)
        self.surfaces.append((mat, smooth))

    def band(self, a, b, mat=CLOTH, smooth=True, closed=True):
        n = max(len(a), len(b))
        for j in range(n - (not closed)):
            k = (j+1) % n
            if len(a) == 1:
                f = (a[0], b[k], b[j])
            elif len(b) == 1:
                f = (a[j], a[k], b[0])
            else:
                f = (a[j], a[k], b[k], b[j])
            self.face(f, mat, smooth)

    def skin(self, rings, mat=CLOTH, smooth=True, caps=True):
        for a, b in zip(rings, rings[1:]):
            self.band(a, b, mat, smooth)
        if caps:
            for r in (rings[0][::-1], rings[-1]):
                if len(r) > 2:
                    self.face(r, mat, False)

    def loft(self, rings, color, n=12, mat=CLOTH, smooth=True, caps=True,
             start=-pi/2, fold=None):
        # Rings are (z, radius x, radius y, [center x, center y, pigment]).
        layers = []
        for i, row in enumerate(rings):
            z, rx, ry = row[:3]
            x, y = row[3:5] if len(row) >= 5 else (0, 0)
            ink = row[5] if len(row) > 5 else color
            ring = []
            for j in range(n if rx else 1):
                a = start + TAU * j/n
                p = V((x+rx*cos(a), y+ry*sin(a), z))
                v, c = fold(i, j, a, p, ink) if fold else (p, ink)
                ring.append(self.point(v, c))
            layers.append(ring)
        self.skin(layers, mat, smooth, caps)

    def ball(self, pos, radius, color, n=8, m=5, mat=CLOTH,
             smooth=True, rot=None, shade=.85):
        if isinstance(radius, (int, float)):
            radius = (radius, radius, radius)
        rx, ry, rz = radius
        center = V(pos)
        layers = []
        for j in range(m+1):
            t = pi*j/m
            ring_color = paint(color, shade+(1-shade)*j/m)
            layer = []
            for i in range(n if 0 < j < m else 1):
                a = TAU*i/n
                v = V((rx*sin(t)*cos(a), ry*sin(t)*sin(a), -rz*cos(t)))
                layer.append(self.point(center + (rot @ v if rot else v), ring_color))
            layers.append(layer)
        self.skin(layers, mat, smooth, False)

    def sweep(self, path, radius, color, n=7, mat=CLOTH, smooth=True,
              hint=X, caps=True, shades=None, seam=0):
        """Sweep a tapered, optionally elliptical profile along a polyline."""
        points = list(map(V, path))
        layers = []
        u = V(hint)
        for i, p in enumerate(points):
            tangent = (points[min(i+1, len(path)-1)] - points[max(0, i-1)]).normalized()
            if abs(u.normalized().dot(tangent)) > .98:
                u = Y if abs(tangent.y) < .95 else Z
            v = tangent.cross(u).normalized()
            u = v.cross(tangent).normalized()
            size = radius[i] if isinstance(radius, list) else radius
            rx, ry = (size, size) if isinstance(size, (int, float)) else size
            ink = shades[i] if shades else color
            ring = []
            for j in range(n if rx else 1):
                a = TAU*j/n+seam
                ring.append(self.point(p + rx*cos(a)*u + ry*sin(a)*v, ink))
            layers.append(ring)
        self.skin(layers, mat, smooth, caps)

    def patch(self, points, color, mat=CLOTH, toward=FRONT):
        """A flat, opaque region with a fixed winding."""
        ids = [self.point(p, color) for p in points]
        self.face(ids, mat, False, toward)

    def commit(self, equipment):
        mesh = bpy.data.meshes.new(self.name + '_mesh')
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        attribute = mesh.color_attributes.new(name='Paint', type='FLOAT_COLOR', domain='POINT')
        for point, c in zip(attribute.data, self.colors):
            point.color = (*c, 1)
        materials = [
            shader('Pigment'),
            shader('Inlay', .36, .44),
            shader('Light', .35, .1, 'fc6221' if self.name == 'wickling' else 'ffc457'),
        ]
        used = sorted(set(m for m, _ in self.surfaces))
        for i in used:
            mesh.materials.append(materials[i])
        for face, (mat, smooth) in zip(mesh.polygons, self.surfaces):
            face.material_index = used.index(mat)
            face.use_smooth = smooth
        model = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(model)

        arm = bpy.data.armatures.new(self.name + '_skeleton')
        rig = bpy.data.objects.new(self.name + '_rig', arm)
        bpy.context.collection.objects.link(rig)
        rig['appearance'] = self.name
        rig['equipment'] = equipment
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode='EDIT')
        for key, (pos, parent) in self.bones.items():
            bone = arm.edit_bones.new(key)
            bone.head = pos
            bone.tail = pos + .08*Y
            if parent:
                bone.parent = arm.edit_bones[parent]
        bpy.ops.object.mode_set(mode='OBJECT')
        model.parent = rig
        deformer = model.modifiers.new('Articulation', 'ARMATURE')
        deformer.object = rig
        for name, vertices in self.groups.items():
            if vertices:
                model.vertex_groups.new(name=name).add(vertices, 1, 'REPLACE')
        return rig
