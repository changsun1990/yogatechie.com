# Paints the teacher in YogaGeek's illustrated style, in flat colors the player lights softly: peach skin, a dark
# green tank, the right leg terracotta and the left one teal so viewers can tell the sides apart. Smooths the skin
# weights around the shoulders so they bend without pinching, and adds hair with some volume and a bun.
# Exports teacher.glb (copy it to public/flow/) with front and back renders to check.
#
#   blender -b <out dir>/teacher_bare.blend --python scripts/flow/paint_teacher.py -- <out dir>
#   cp <out dir>/teacher.glb public/flow/teacher.glb

import bpy, bmesh, sys, os, math

out = sys.argv[sys.argv.index("--") + 1]
body = bpy.data.objects["teacher.body"]
mesh = body.data
mw = body.matrix_world
groups = {g.index: g.name for g in body.vertex_groups}

SKIN, TANK, RIGHT, LEFT, HAIR = "#f6c6a3", "#35503f", "#e8764f", "#1c7770", "#3a2419"

def weight(v, names):
    return sum(g.weight for g in v.groups if groups.get(g.group, "").startswith(names))

ARM = ("upperarm_", "lowerarm_", "hand_", "thumb_", "index_", "middle_", "ring_", "pinky_")
HEAD = ("neck_", "head")
FOOT = ("foot_", "ball_")
LEG = ("thigh_", "calf_")

# A smooth chest, as the tank holds it: a small patch around each nipple eases toward its neighbors, most at the
# middle and fading to nothing at the edge, so no ridge forms
import numpy as np
co = np.array([v.co[:] for v in mesh.vertices])
edges = np.array([e.vertices[:] for e in mesh.edges])
counts = np.maximum(np.bincount(edges.ravel(), minlength=len(co))[:, None], 1)

def neighbor_mean(points):
    total = np.zeros_like(points)
    np.add.at(total, edges[:, 0], points[edges[:, 1]])
    np.add.at(total, edges[:, 1], points[edges[:, 0]])
    return total / counts

# The nipples: where the chest sticks out furthest past its neighbors (she faces -y)
sticks_out = neighbor_mean(co)[:, 1] - co[:, 1]
chest = (co[:, 1] < -0.08) & (np.abs(co[:, 0]) > 0.04) & (np.abs(co[:, 0]) < 0.15) & (co[:, 2] > 1.15) & (co[:, 2] < 1.28)
ease = np.zeros(len(co))
for side in (1, -1):
    center = co[np.argmax(np.where(chest & (np.sign(co[:, 0]) == side), sticks_out, -1))]
    reach = np.linalg.norm(co - center, axis=1) / 0.05
    ease = np.maximum(ease, 0.85 * (1 - np.clip(reach, 0, 1)) ** 2)
for _ in range(120):
    co += ease[:, None] * (neighbor_mean(co) - co)
for v, p in zip(mesh.vertices, co):
    v.co = p

# Softer weights where the shoulders meet the chest, back and neck, so raising the arms doesn't pinch the joint
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
for v in mesh.vertices:
    v.select = (mw @ v.co).z > 1.1 and weight(v, ("clavicle_", "upperarm_")) > 0.01
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.object.vertex_group_smooth(group_select_mode="BONE_DEFORM", factor=0.5, repeat=12, expand=0.3)
bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
bpy.ops.object.mode_set(mode="OBJECT")

# Where the arms, head, feet and legs are, from the skin weights; the edges that show come from smooth curves below
parts = np.array([[min(weight(v, names), 1) for names in (ARM, HEAD, FOOT, LEG)] for v in mesh.vertices])
# Averaged over neighbors a few times, so the edges between parts run smoothly rather than vertex by vertex
edges = np.array([e.vertices[:] for e in mesh.edges])
counts = np.bincount(edges.ravel(), minlength=len(parts))[:, None] + 1
for _ in range(16):
    total = parts.copy()
    np.add.at(total, edges[:, 0], parts[edges[:, 1]])
    np.add.at(total, edges[:, 1], parts[edges[:, 0]])
    parts = total / counts
attr = mesh.color_attributes.new("parts", "FLOAT_COLOR", "POINT")
for i, (arm_w, head_w, foot_w, leg_w) in enumerate(parts):
    attr.data[i].color = (arm_w, head_w, foot_w, leg_w)

mat = body.active_material
nodes, links = mat.node_tree.nodes, mat.node_tree.links
uv_map = mesh.uv_layers.active.name

def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c] + [1]

def op(kind, a, b=None):
    n = nodes.new("ShaderNodeMath"); n.operation = kind
    for i, value in enumerate((a, b)):
        if value is None: continue
        if isinstance(value, (int, float)): n.inputs[i].default_value = value
        else: links.new(value, n.inputs[i])
    return n.outputs[0]

def ramp(value, lo, hi):
    """0 at lo, 1 at hi, smoothly"""
    n = nodes.new("ShaderNodeMapRange"); n.interpolation_type = "SMOOTHSTEP"
    n.inputs["From Min"].default_value = lo; n.inputs["From Max"].default_value = hi
    links.new(value, n.inputs["Value"])
    return n.outputs["Result"]

def mix(a, b, t):
    n = nodes.new("ShaderNodeMix"); n.data_type = "FLOAT"
    for i, value in ((2, a), (3, b)):
        if isinstance(value, (int, float)): n.inputs[i].default_value = value
        else: links.new(value, n.inputs[i])
    links.new(t, n.inputs["Factor"])
    return n.outputs[0]

def paint(under, hex_, where):
    rgb = nodes.new("ShaderNodeRGB"); rgb.outputs[0].default_value = srgb(hex_)
    n = nodes.new("ShaderNodeMix"); n.data_type = "RGBA"
    links.new(where, n.inputs["Factor"]); links.new(under, n.inputs[6]); links.new(rgb.outputs[0], n.inputs[7])
    return n.outputs[2]

geo = nodes.new("ShaderNodeNewGeometry")
xyz = nodes.new("ShaderNodeSeparateXYZ"); links.new(geo.outputs["Position"], xyz.inputs[0])
x, y, z = xyz.outputs["X"], xyz.outputs["Y"], xyz.outputs["Z"]
ax = op("ABSOLUTE", x)
parts_node = nodes.new("ShaderNodeAttribute"); parts_node.attribute_name = "parts"
parts = nodes.new("ShaderNodeSeparateColor"); links.new(parts_node.outputs["Color"], parts.inputs["Color"])
arm, head, foot, leg = parts.outputs["Red"], parts.outputs["Green"], parts.outputs["Blue"], parts_node.outputs["Alpha"]
back = ramp(y, -0.03, 0.03)

# Hair: the scalp above a hairline that runs from the forehead, down over the temples and above the ears, to the nape
hairline = op("SUBTRACT", mix(1.598, 1.49, ramp(y, -0.06, 0.05)), op("MULTIPLY", ramp(ax, 0.045, 0.075), 0.035))
hair = op("MULTIPLY", ramp(op("SUBTRACT", z, hairline), -0.002, 0.002), ramp(head, 0.3, 0.45))

# Leggings to the ankle, each side its own color; she faces -y, so her right is -x
legs = op("MULTIPLY", ramp(leg, 0.45, 0.55), ramp(foot, 0.55, 0.45))
right = ramp(x, 0.002, -0.002)

# A tank over the torso and hips: a scooped round neck, straps over the shoulders and armholes cut as ellipses
# around each shoulder, so its edges are clean curves. The legs paint over its lower edge
neckline = mix(op("ADD", op("MULTIPLY", op("MULTIPLY", ax, ax), 3.5), 1.355), op("ADD", op("MULTIPLY", op("MULTIPLY", ax, ax), 1.5), 1.405), back)
# Cut deeper at the back, where the skin rises with a lifted arm
armhole = op("ADD", op("POWER", op("DIVIDE", op("SUBTRACT", ax, mix(0.215, 0.19, back)), 0.095), 2.0),
             op("POWER", op("DIVIDE", op("SUBTRACT", z, mix(1.31, 1.295, back)), mix(0.14, 0.16, back)), 2.0))
tank = op("MULTIPLY", op("MULTIPLY", ramp(op("SUBTRACT", z, neckline), 0.002, -0.002), ramp(armhole, 0.97, 1.03)),
          op("MULTIPLY", op("MULTIPLY", ramp(head, 0.5, 0.3), ramp(foot, 0.3, 0.1)), ramp(arm, 0.62, 0.5)))

skin = nodes.new("ShaderNodeRGB"); skin.outputs[0].default_value = srgb(SKIN)
color = paint(skin.outputs[0], TANK, tank)
color = paint(color, LEFT, op("MULTIPLY", legs, op("SUBTRACT", 1.0, right)))
color = paint(color, RIGHT, op("MULTIPLY", legs, right))
color = paint(color, HAIR, hair)

scene = bpy.context.scene
scene.render.engine = "CYCLES"; scene.cycles.samples = 1; scene.cycles.device = "CPU"
output = next(n for n in nodes if n.bl_idname == "ShaderNodeOutputMaterial")
emit = nodes.new("ShaderNodeEmission"); links.new(color, emit.inputs["Color"])
links.new(emit.outputs["Emission"], output.inputs["Surface"])
image = bpy.data.images.new("teacher_colors", 2048, 2048)
target = nodes.new("ShaderNodeTexImage"); target.image = image; nodes.active = target
bpy.ops.object.select_all(action="DESELECT"); body.select_set(True)
bpy.ops.object.bake(type="EMIT", margin=8, uv_layer=uv_map)

# A plain material from the baked colors, which exports cleanly
new = bpy.data.materials.new("teacher.body"); new.use_nodes = True
bsdf = new.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Roughness"].default_value = 0.9
tex = new.node_tree.nodes.new("ShaderNodeTexImage"); tex.image = image
new.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
mat.name = "old_body"
body.material_slots[0].material = new
mesh.color_attributes.remove(mesh.color_attributes["parts"])

def smooth01(v, lo, hi):
    t = min(max((v - lo) / (hi - lo), 0.0), 1.0)
    return t * t * (3 - 2 * t)

# Hair with some volume: a copy of the painted scalp, raised off it (fuller over the crown, tucked in at the hairline),
# with a bun at the back; it keeps the scalp's skin weights, so it moves with the head
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
for v in mesh.vertices:
    p = mw @ v.co
    line = 1.598 + (1.49 - 1.598) * smooth01(p.y, -0.06, 0.05) - 0.035 * smooth01(abs(p.x), 0.045, 0.075)
    v.select = p.z > line + 0.003 and weight(v, HEAD) > 0.35
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.duplicate()
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
hair = next(o for o in bpy.context.selected_objects if o != body)
hair.name = "teacher.hair"
bm = bmesh.new(); bm.from_mesh(hair.data); bm.normal_update()
edge = {v for e in bm.edges if e.is_boundary for v in e.verts}
rings = {v: 0 for v in edge}
frontier = list(edge)
while frontier:
    following = []
    for v in frontier:
        for e in v.link_edges:
            other = e.other_vert(v)
            if other not in rings:
                rings[other] = rings[v] + 1
                following.append(other)
    frontier = following
lift = {v: (0.004 + 0.007 * smooth01(v.co.z, 1.55, 1.66)) * min(rings.get(v, 5), 5) / 5 for v in bm.verts}
for v in bm.verts:
    v.co += v.normal * lift[v]
for _ in range(3):
    bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if v not in edge], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.to_mesh(hair.data); bm.free()

bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1, location=(0, 0.072, 1.63))
bun = bpy.context.active_object
bun.scale = (0.048, 0.046, 0.044)
bpy.ops.object.transform_apply(scale=True)
bun.vertex_groups.new(name="head").add(range(len(bun.data.vertices)), 1.0, "REPLACE")
bpy.ops.object.select_all(action="DESELECT"); bun.select_set(True); hair.select_set(True)
bpy.context.view_layer.objects.active = hair
bpy.ops.object.join()
hair_mat = bpy.data.materials.new("teacher.hair"); hair_mat.use_nodes = True
hair_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = srgb(HAIR)
hair_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
hair.data.materials.clear(); hair.data.materials.append(hair_mat)
for poly in hair.data.polygons: poly.use_smooth = True
if "brown_eye.png" in bpy.data.images:
    bpy.data.images["brown_eye.png"].scale(64, 64)

# Shading from the reshaped surfaces, not the normals the model came with, which still show the old chest
for obj in (body, hair):
    bpy.ops.object.select_all(action="DESELECT"); obj.select_set(True); bpy.context.view_layer.objects.active = obj
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.shade_smooth()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "teacher_painted.blend"))
bpy.ops.export_scene.gltf(filepath=os.path.join(out, "teacher.glb"), export_format="GLB", export_skins=True,
                          export_animations=False, export_morph=False, export_apply=False, export_image_format="WEBP", export_image_quality=90)

# Front and back to check the painting
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x, scene.render.resolution_y = 700, 1000
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.lens = 60; scene.collection.objects.link(cam)
aim = bpy.data.objects.new("aim", None); aim.location = (0, 0, 0.95); scene.collection.objects.link(aim)
c = cam.constraints.new("TRACK_TO"); c.target = aim; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
scene.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3; scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
if scene.world is None: scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.86, 0.8, 1)
for label, loc in (("front", (0.8, -4.8, 1.2)), ("back", (-0.8, 4.8, 1.2))):
    cam.location = loc
    scene.render.filepath = os.path.join(out, f"painted_{label}.png")
    bpy.ops.render.render(write_still=True)
print("DONE")
