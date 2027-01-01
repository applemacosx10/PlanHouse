"""
Yamaha CLP-825 Digital Piano & Ceragem Master V6 Blender Asset Generator (bpy)
------------------------------------------------------------------------------
1. Yamaha Clavinova CLP-825 디지털 피아노 (Dark Rosewood)
   - 규격: W=1400mm × D=700mm × H=1000mm (악보대 펼침 기준)
   - 출력: public/models/furniture/yamaha-clp-825.glb

2. 세라젬 마스터 V6 온열기기 (Black, 슬라이딩 확장형)
   - 접힘 규격: W=700mm × D=1100mm × H=430mm
   - 펼침 시 Ceragem_Slide 파츠가 Three.js +Z(Blender -Y) 방향으로 +850mm 슬라이드하여
     총 길이 1950mm로 확장됩니다.
   - 출력: public/models/appliances/ceragem-master-v6.glb

실행:
  blender --background --python blender/build_piano_and_ceragem.py -- --preview-dir <dir>
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MM = 0.001


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "MILLIMETERS"


def hex_to_linear_rgba(hex_rgb):
    def srgb_to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    r = srgb_to_lin(int(hex_rgb[1:3], 16) / 255.0)
    g = srgb_to_lin(int(hex_rgb[3:5], 16) / 255.0)
    b = srgb_to_lin(int(hex_rgb[5:7], 16) / 255.0)
    return (r, g, b, 1.0)


def make_mat(name, hex_rgb, roughness=0.45, metallic=0.0, coat=0.0, coat_roughness=0.25):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_rgb)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    return mat


def make_wood_grain_mat(name, hex_dark, hex_light, roughness=0.38, scale=8.0):
    """Subtle procedural wood grain material (exports clean base color + roughness to glTF)."""
    mat = make_mat(name, hex_dark, roughness=roughness, metallic=0.0, coat=0.12, coat_roughness=0.32)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")

    tex_coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale * 0.25, scale * 1.8, scale * 1.8)

    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.0
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Distortion"].default_value = 1.2

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(hex_dark)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(hex_light)

    links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def set_smooth(obj, angle_deg=35.0):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def add_box(
    name,
    w_mm,
    d_mm,
    h_mm,
    x_mm,
    y_mm,
    z_mm,
    mat,
    bevel_mm=0.0,
    bevel_segs=2,
    rot_xyz_deg=(0.0, 0.0, 0.0),
    parent=None,
):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_mm * MM, d_mm * MM, h_mm * MM), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)
    obj.data.materials.append(mat)

    if bevel_mm > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(30.0)
        apply_modifiers(obj)
        set_smooth(obj)

    if parent is not None:
        obj.parent = parent
    return obj


def add_text_logo(name, text, size_mm, extrude_mm, x_mm, y_mm, z_mm, mat, rot_xyz_deg=(90.0, 0.0, 0.0), parent=None):
    """Creates crisp 3D extruded text converted to mesh for authentic brand logos."""
    font_curve = bpy.data.curves.new(type="FONT", name=f"{name}_Curve")
    font_curve.body = text
    font_curve.size = size_mm * MM
    font_curve.extrude = extrude_mm * MM
    font_curve.align_x = "CENTER"
    font_curve.align_y = "CENTER"
    font_curve.space_character = 1.15
    font_curve.resolution_u = 3

    obj = bpy.data.objects.new(name, font_curve)
    bpy.context.collection.objects.link(obj)
    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object
    mesh_obj.data.materials.append(mat)
    if parent is not None:
        mesh_obj.parent = parent
    return mesh_obj


def add_cylinder(
    name,
    radius_mm,
    depth_mm,
    x_mm,
    y_mm,
    z_mm,
    mat,
    verts=24,
    rot_xyz_deg=(0.0, 0.0, 0.0),
    parent=None,
):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=radius_mm * MM,
        radius2=radius_mm * MM,
        depth=depth_mm * MM,
    )
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)
    obj.data.materials.append(mat)
    set_smooth(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def add_extruded_yz_profile(
    name,
    points_yz_mm,
    thickness_x_mm,
    x_center_mm,
    mat,
    bevel_mm=3.0,
    bevel_segs=2,
    parent=None,
):
    """Extrudes a 2D closed polygon in (Y, Z) along X centered at x_center_mm."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    half_x = (thickness_x_mm * 0.5) * MM
    verts_l = [bm.verts.new((-half_x, py * MM, pz * MM)) for (py, pz) in points_yz_mm]
    verts_r = [bm.verts.new((half_x, py * MM, pz * MM)) for (py, pz) in points_yz_mm]

    n = len(points_yz_mm)
    bm.faces.new(verts_l[::-1])
    bm.faces.new(verts_r)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([verts_l[i], verts_l[j], verts_r[j], verts_r[i]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_center_mm * MM, 0.0, 0.0)
    obj.data.materials.append(mat)

    if bevel_mm > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(28.0)
        apply_modifiers(obj)
        set_smooth(obj)

    if parent is not None:
        obj.parent = parent
    return obj


def add_frame_loop_yz(
    name,
    outer_yz_mm,
    inner_yz_mm,
    thickness_x_mm,
    x_center_mm,
    mat,
    bevel_mm=6.0,
    bevel_segs=3,
    parent=None,
):
    """Builds a hollow rounded-loop frame in the YZ plane extruded along X."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    half_x = (thickness_x_mm * 0.5) * MM
    n = len(outer_yz_mm)
    assert len(inner_yz_mm) == n

    ol = [bm.verts.new((-half_x, y * MM, z * MM)) for (y, z) in outer_yz_mm]
    or_ = [bm.verts.new((half_x, y * MM, z * MM)) for (y, z) in outer_yz_mm]
    il = [bm.verts.new((-half_x, y * MM, z * MM)) for (y, z) in inner_yz_mm]
    ir = [bm.verts.new((half_x, y * MM, z * MM)) for (y, z) in inner_yz_mm]

    for i in range(n):
        j = (i + 1) % n
        # Left side face
        bm.faces.new([ol[i], il[i], il[j], ol[j]])
        # Right side face
        bm.faces.new([or_[i], or_[j], ir[j], ir[i]])
        # Outer rim
        bm.faces.new([ol[i], ol[j], or_[j], or_[i]])
        # Inner rim
        bm.faces.new([il[i], ir[i], ir[j], il[j]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_center_mm * MM, 0.0, 0.0)
    obj.data.materials.append(mat)

    if bevel_mm > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(25.0)
        apply_modifiers(obj)
        set_smooth(obj)

    if parent is not None:
        obj.parent = parent
    return obj


def join_objects(objs, new_name):
    """Joins a list of mesh objects into a single clean mesh object at origin."""
    mesh_objs = [o for o in objs if o and o.type == "MESH"]
    if not mesh_objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = new_name
    if joined.data:
        joined.data.name = new_name
    # Apply transforms so origin is at (0,0,0)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return joined


def normalize_objects_to_exact_bbox(objs, target_w_mm, target_d_mm, target_h_mm):
    """
    Centers and scales the given mesh objects uniformly/per-axis so their combined
    world bounding box is exactly:
      X in [-w/2, +w/2], Y in [-d/2, +d/2], Z in [0, h]
    Preserves separate mesh objects (important for articulated/sliding parts!).
    """
    mesh_objs = [o for o in objs if o and o.type == "MESH"]
    if not mesh_objs:
        return

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    for obj in mesh_objs:
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wc = mw @ v.co
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    cur_w = max_v.x - min_v.x
    cur_d = max_v.y - min_v.y
    cur_h = max_v.z - min_v.z

    cx = (min_v.x + max_v.x) * 0.5
    cy = (min_v.y + max_v.y) * 0.5
    cz = min_v.z

    sx = (target_w_mm * MM) / cur_w if cur_w > 1e-6 else 1.0
    sy = (target_d_mm * MM) / cur_d if cur_d > 1e-6 else 1.0
    sz = (target_h_mm * MM) / cur_h if cur_h > 1e-6 else 1.0

    for obj in mesh_objs:
        mesh = obj.data
        mw = obj.matrix_world.copy()
        for v in mesh.vertices:
            p = mw @ v.co
            p.x = (p.x - cx) * sx
            p.y = (p.y - cy) * sy
            p.z = (p.z - cz) * sz
            v.co = p
        obj.matrix_world = Matrix.Identity(4)
        mesh.update()

    min2 = Vector((1e9, 1e9, 1e9))
    max2 = Vector((-1e9, -1e9, -1e9))
    for obj in mesh_objs:
        for v in obj.data.vertices:
            min2.x = min(min2.x, v.co.x)
            min2.y = min(min2.y, v.co.y)
            min2.z = min(min2.z, v.co.z)
            max2.x = max(max2.x, v.co.x)
            max2.y = max(max2.y, v.co.y)
            max2.z = max(max2.z, v.co.z)

    print(
        f"  [Normalized BBox] W={(max2.x-min2.x)*1000:.1f}mm "
        f"D={(max2.y-min2.y)*1000:.1f}mm H={(max2.z-min2.z)*1000:.1f}mm "
        f"(Zmin={min2.z*1000:.2f}mm)"
    )


def export_glb(rel_path):
    out_path = os.path.join(PROJECT_ROOT, rel_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_lights=False,
        export_cameras=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[Blender Export OK] {rel_path} ({size_kb:.1f} KB)")


def render_preview(out_png_path, cam_loc, target_loc):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue

    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.film_transparent = False

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.93, 0.93, 0.94, 1.0)
        bg.inputs[1].default_value = 0.9

    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, -0.001))
    floor = bpy.context.active_object
    floor.name = "_PreviewFloor"
    floor.data.materials.append(make_mat("_FloorMat", "#eae8e4", roughness=0.85, metallic=0.0))

    lights = [
        ("KeyLight", "AREA", (2.0, -2.5, 2.6), 220.0, 2.5),
        ("FillLight", "AREA", (-2.4, -1.8, 1.9), 110.0, 3.0),
        ("RimLight", "AREA", (0.4, 2.5, 2.2), 120.0, 2.5),
    ]
    for lname, ltype, loc, energy, size in lights:
        ldata = bpy.data.lights.new(name=lname, type=ltype)
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector(target_loc) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = cam_loc
    direction = Vector(target_loc) - Vector(cam_loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(out_png_path), exist_ok=True)
    scene.render.filepath = out_png_path
    bpy.ops.render.render(write_still=True)
    print(f"  [Preview Rendered] {out_png_path}")


# ==============================================================================
# MODEL 1: Yamaha Clavinova CLP-825 디지털 피아노 (Dark Rosewood)
# 요청 규격: W=1400mm × D=700mm × H=1000mm
# Front = Blender -Y (Three.js +Z)
# ==============================================================================
def build_yamaha_clp825(preview_dir=None):
    print("\n=== Building: Yamaha Clavinova CLP-825 (1400 x 700 x 1000 mm) ===")
    clear_scene()

    # Materials matching https://shop.kr.yamaha.com/clp-825.html (CLP-825R Dark Rosewood)
    # Use direct Principled BSDF colors so glTF 2.0 exports rich dark rosewood faithfully!
    rosewood = make_mat("CLP825_Rosewood", "#332220", roughness=0.38, metallic=0.0, coat=0.14, coat_roughness=0.30)
    rosewood_dark = make_mat("CLP825_RosewoodDark", "#211615", roughness=0.45, coat=0.08)
    back_panel_mat = make_mat("CLP825_BackPanel", "#19191c", roughness=0.68)
    key_white = make_mat("CLP825_WhiteKey", "#f7f5f0", roughness=0.18, coat=0.25, coat_roughness=0.12)
    key_black = make_mat("CLP825_BlackKey", "#171719", roughness=0.28, coat=0.12)
    red_felt = make_mat("CLP825_RedFelt", "#7a1418", roughness=0.88)
    gold_brass = make_mat("CLP825_BrassPedal", "#d6b458", roughness=0.18, metallic=0.92)
    gold_logo = make_mat("CLP825_GoldLogo", "#e2c36b", roughness=0.22, metallic=0.85)
    ctrl_black = make_mat("CLP825_ControlPanel", "#151619", roughness=0.35)
    ctrl_led = make_mat("CLP825_LedAccent", "#e05a47", roughness=0.25)

    # Coordinate layout (mm):
    # X: [-700, +700] (W = 1400)
    # Y: [-350, +350] (D = 700, front is -350, rear is +350)
    # Z: [0, 1000]    (H = 1000 with raised music rest; cabinet top = 845)

    # 1) Main Upper Cabinet Body (rear acoustic box behind keybed)
    # Rear upper cabinet: Y from -60 to +345, Z from 660 to 830
    add_box("UpperCabinetRear", 1370, 405, 170, 0, 142, 745, rosewood, bevel_mm=3.0)

    # Top lid board overhanging slightly over upper cabinet
    add_box("TopBoard", 1400, 435, 24, 0, 130, 838, rosewood, bevel_mm=3.5)

    # Front upper nameboard / key-cover lip (with gold YAMAHA nameplate)
    add_box("UpperFrontRail", 1350, 32, 54, 0, -68, 804, rosewood, bevel_mm=2.5)
    # Recessed sliding key cover groove
    add_box("KeyCoverRecess", 1320, 42, 26, 0, -82, 766, rosewood_dark, bevel_mm=1.5)

    # Crisp 3D gold YAMAHA emblem centered on upper front rail
    add_text_logo("YamahaLogoText", "YAMAHA", 17.0, 1.5, 0.0, -84.5, 804.0, gold_logo, rot_xyz_deg=(90.0, 0.0, 0.0))

    # 2) Keybed Platform & Front Key Slip Rail
    # Keybed extends forward to Y=-345, Z from 655 to 718
    add_box("KeybedBase", 1370, 665, 58, 0, 12, 684, rosewood, bevel_mm=3.0)
    # Front key slip rail (just in front of white keys)
    add_box("KeySlipRail", 1340, 26, 26, 0, -334, 718, rosewood, bevel_mm=2.5)
    # Inner dark keyboard well
    add_box("KeyWellFloor", 1290, 245, 12, 0, -200, 715, ctrl_black, bevel_mm=0.0)
    # Signature red felt strip behind keys
    add_box("KeyRedFelt", 1265, 14, 16, 0, -108, 742, red_felt, bevel_mm=1.0)

    # 3) Sculpted Curved Side Cheek Blocks (Left & Right ends of keyboard, matching CLP-825 profile!)
    cheek_profile_yz = [
        (-348, 656),   # front bottom
        (-348, 738),   # front lower nose
        (-322, 756),   # front upper curve
        (-190, 772),   # mid gentle slope
        (-110, 800),   # upward S-curve transition
        (-86, 836),    # top front corner meeting top board
        (344, 836),    # top rear
        (344, 656),    # rear bottom
    ]
    for side_name, sx in (("Left", -684.0), ("Right", 684.0)):
        add_extruded_yz_profile(
            f"CheekBlock_{side_name}",
            cheek_profile_yz,
            thickness_x_mm=32.0,
            x_center_mm=sx,
            mat=rosewood,
            bevel_mm=3.5,
        )

    # 4) Left-side minimalist CLP-825 Control Strip + Right-side End Block
    add_box("LeftControlBlock", 36, 225, 28, -648, -210, 730, ctrl_black, bevel_mm=2.0)
    # Tiny indicator buttons along left control strip
    for b_idx in range(5):
        by = -275 + b_idx * 32
        add_box(f"CtrlBtn_{b_idx}", 14, 16, 5, -648, by, 745, rosewood_dark, bevel_mm=0.8)
    add_box("PowerLed", 6, 6, 3, -648, -298, 745, ctrl_led, bevel_mm=0.4)
    add_box("RightEndBlock", 22, 225, 28, 654, -210, 730, ctrl_black, bevel_mm=2.0)

    # 5) Full 88-Key GrandTouch-S Keyboard (52 White Keys + 36 Black Keys)
    # Total keyboard span X: [-622, +622] -> 1244mm / 52 white keys = 23.92mm per key
    num_white = 52
    span_w = 1244.0
    key_pitch = span_w / num_white
    key_w = key_pitch - 1.5
    key_len = 205.0
    key_y_center = -215.0  # front tip at -317.5, rear at -112.5

    # Standard 88-key starts on A0 (0=A, 1=B, 2=C, 3=D, 4=E, 5=F, 6=G)
    # Black key sits to the right of: A(0), C(2), D(3), F(5), G(6) — except after last key C8 (idx 51)
    has_sharp_after = {0, 2, 3, 5, 6}
    white_keys_objs = []
    black_keys_objs = []

    for i in range(num_white):
        kx = -span_w * 0.5 + (i + 0.5) * key_pitch
        wk = add_box(
            f"WhiteKey_{i}",
            key_w,
            key_len,
            24.0,
            kx,
            key_y_center,
            728.0,
            key_white,
            bevel_mm=1.2,
            bevel_segs=1,
        )
        white_keys_objs.append(wk)

        note_in_oct = i % 7
        if i < num_white - 1 and note_in_oct in has_sharp_after:
            bx = kx + key_pitch * 0.5
            bk = add_box(
                f"BlackKey_{i}",
                key_pitch * 0.56,
                key_len * 0.62,
                18.0,
                bx,
                key_y_center + key_len * 0.19,
                744.0,
                key_black,
                bevel_mm=1.4,
                bevel_segs=1,
            )
            black_keys_objs.append(bk)

    join_objects(white_keys_objs, "Keyboard_WhiteKeys")
    join_objects(black_keys_objs, "Keyboard_BlackKeys")

    # 6) Raised Music Rest (centered on top board, tilted back 16 deg, reaching H=1000mm)
    # Bottom lip rail
    add_box("MusicRestLip", 590, 28, 12, 0, 28, 855, rosewood_dark, bevel_mm=2.0)
    # Main music rest board
    add_box(
        "MusicRestBoard",
        570,
        16,
        158,
        0,
        58,
        926,
        rosewood,
        bevel_mm=4.0,
        rot_xyz_deg=(-16.0, 0.0, 0.0),
    )
    # Rear support hinge block behind music rest
    add_box("MusicRestSupport", 220, 42, 48, 0, 92, 872, rosewood_dark, bevel_mm=2.0)

    # 7) Signature CLP-825 Lower Stand:
    # Rear wide side panels + Slender curved front legs + Open vertical slot + Bottom side feet!
    front_leg_profile_yz = [
        (-336, 12),    # front bottom
        (-336, 658),   # front top meeting keybed
        (-286, 658),   # rear top curve
        (-298, 560),   # slight graceful inward taper
        (-298, 12),    # rear bottom
    ]
    for side_name, sx in (("Left", -676.0), ("Right", 676.0)):
        # Slender front leg
        add_extruded_yz_profile(
            f"FrontLeg_{side_name}",
            front_leg_profile_yz,
            thickness_x_mm=34.0,
            x_center_mm=sx,
            mat=rosewood,
            bevel_mm=3.0,
        )
        # Wide rear side panel (leaving ~75mm signature open slot between front leg & rear panel!)
        add_box(
            f"RearSidePanel_{side_name}",
            30.0,
            560.0,
            646.0,
            sx,
            64.0,
            335.0,
            rosewood,
            bevel_mm=2.5,
        )
        # Bottom connecting foot rail linking front leg and rear side panel
        add_box(
            f"BottomFootRail_{side_name}",
            34.0,
            682.0,
            42.0,
            sx,
            4.0,
            26.0,
            rosewood,
            bevel_mm=2.5,
        )
        # Small rubber floor feet (front and rear)
        add_box(f"FootPadFront_{side_name}", 30, 36, 10, sx, -315, 5, ctrl_black, bevel_mm=1.0)
        add_box(f"FootPadRear_{side_name}", 30, 36, 10, sx, 315, 5, ctrl_black, bevel_mm=1.0)

    # 8) Wide Matte Charcoal Modesty Back Panel & Speaker Enclosure Box
    add_box("ModestyBackPanel", 1322, 18, 595, 0, 225, 362, back_panel_mat, bevel_mm=1.0)
    # Recessed lower speaker boxes under keybed (realistic underside detail)
    for sx in (-360, 360):
        add_box(f"SpeakerBox_{sx}", 240, 220, 68, sx, 60, 622, back_panel_mat, bevel_mm=3.0)
    # Headphone hanger hook under left keybed (visible in clp-825r.png!)
    add_box("HeadphoneHook", 24, 34, 24, -555, -245, 644, ctrl_black, bevel_mm=2.0)

    # 9) Horizontal Pedal Box Beam & 3 Brass GrandTouch Pedals
    add_box("PedalBoxBeam", 1324, 145, 78, 0, 125, 92, rosewood, bevel_mm=3.0)
    # Dark pedal recess bezel & 3 brass pedals protruding forward
    add_box("PedalRecessPlate", 290, 14, 46, 0, 52, 84, ctrl_black, bevel_mm=1.5)
    for p_idx, px in enumerate((-86.0, 0.0, 86.0)):
        # Red felt slot collar
        add_box(f"PedalSlotFelt_{p_idx}", 28, 12, 24, px, 50, 78, red_felt, bevel_mm=1.0)
        # Sculpted brass pedal lever arm (clean single piece, angled gently down toward player)
        add_box(
            f"PedalArm_{p_idx}",
            22,
            105,
            11,
            px,
            -2,
            73,
            gold_brass,
            bevel_mm=3.5,
            bevel_segs=3,
            rot_xyz_deg=(6.0, 0.0, 0.0),
        )

    # Normalize to exact requested size: W=1400mm, D=700mm, H=1000mm
    all_meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    normalize_objects_to_exact_bbox(all_meshes, 1400, 700, 1000)
    export_glb("public/models/furniture/yamaha-clp-825.glb")

    if preview_dir:
        render_preview(
            os.path.join(preview_dir, "preview_yamaha_clp825.png"),
            cam_loc=(-1.65, -2.05, 1.25),
            target_loc=(0.0, 0.0, 0.50),
        )


# ==============================================================================
# MODEL 2: 세라젬 마스터 V6 온열기기 (Black, 슬라이딩 확장형)
# 접힘 규격: W=700mm × D=1100mm × H=430mm
# 펼침 확장: Ceragem_Slide가 Blender -Y (Three.js +Z) 방향으로 +850mm 이동 -> 총 1950mm
# ==============================================================================
def build_ceragem_master_v6(preview_dir=None):
    print("\n=== Building: Ceragem Master V6 Black (Folded: 700 x 1100 x 430 mm) ===")
    clear_scene()

    # Materials matching the two user-attached black Ceragem V6 photos
    frame_gloss = make_mat("Ceragem_FrameGlossBlack", "#14161a", roughness=0.22, metallic=0.15, coat=0.45, coat_roughness=0.15)
    side_panel_mat = make_mat("Ceragem_SidePanelDark", "#1f2228", roughness=0.42, metallic=0.10, coat=0.10)
    side_groove_mat = make_mat("Ceragem_SideGroove", "#121417", roughness=0.55)
    leather_rib = make_mat("Ceragem_LeatherBlack", "#1d2025", roughness=0.48, metallic=0.0, coat=0.08, coat_roughness=0.35)
    leather_seam = make_mat("Ceragem_LeatherSeam", "#111316", roughness=0.62)
    mat_base = make_mat("Ceragem_ThermalMatBase", "#24272d", roughness=0.62)
    mat_pattern = make_mat("Ceragem_ThermalPattern", "#4c515c", roughness=0.52, metallic=0.08)
    silver_logo = make_mat("Ceragem_SilverLogo", "#cfd4dc", roughness=0.22, metallic=0.88)
    chrome_trim = make_mat("Ceragem_ChromeTrim", "#9aa1ad", roughness=0.20, metallic=0.90)
    undercarriage_mat = make_mat("Ceragem_Undercarriage", "#17191d", roughness=0.58)
    remote_screen = make_mat("Ceragem_RemoteScreen", "#0e1116", roughness=0.15, coat=0.5)

    # Coordinate layout (mm) in FOLDED state:
    # X: [-350, +350]  (W = 700mm)
    # Y: [-550, +550]  (D = 1100mm; Front sliding end = -550, Rear head end = +550)
    # Z: [0, 430]      (H = 430mm)

    base_objs = []
    slide_objs = []

    # ------------------------------------------------------------------
    # PART A: STATIONARY BASE ("Ceragem_Base")
    # ------------------------------------------------------------------
    # 1) Left & Right Signature Looped Outer Frames (hollow rounded trapezoid legs!)
    outer_loop_yz = [
        (-360, 412),   # front upper rounded corner
        (-408, 355),   # front upper bend
        (-345, 30),    # front lower foot bend
        (-305, 0),     # front bottom foot
        (455, 0),      # rear bottom foot
        (495, 35),     # rear lower bend
        (548, 315),    # rear upper bend
        (515, 412),    # rear top corner
    ]
    inner_loop_yz = [
        (-338, 368),
        (-366, 336),
        (-314, 52),
        (-288, 36),
        (438, 36),
        (466, 56),
        (508, 302),
        (488, 368),
    ]

    for side_name, sign in (("Left", -1), ("Right", 1)):
        sx = sign * 324.0
        # Hollow outer loop frame
        frame_obj = add_frame_loop_yz(
            f"OuterLoopFrame_{side_name}",
            outer_loop_yz,
            inner_loop_yz,
            thickness_x_mm=50.0,
            x_center_mm=sx,
            mat=frame_gloss,
            bevel_mm=8.0,
            bevel_segs=3,
        )
        base_objs.append(frame_obj)

        # Sculpted upper side cover panel spanning the upper half of the frame
        panel_yz = [
            (-368, 362),
            (-382, 260),
            (-260, 215),
            (360, 215),
            (490, 255),
            (518, 345),
            (492, 376),
            (-340, 376),
        ]
        side_panel = add_extruded_yz_profile(
            f"SidePanel_{side_name}",
            panel_yz,
            thickness_x_mm=24.0,
            x_center_mm=sign * 320.0,
            mat=side_panel_mat,
            bevel_mm=4.0,
        )
        base_objs.append(side_panel)

        # Subtle horizontal pinstripe grooves on outer face of side panel
        for g_idx, gz in enumerate((268, 296, 324, 350)):
            groove = add_box(
                f"SideGroove_{side_name}_{g_idx}",
                4.0,
                740.0,
                3.5,
                sign * 332.0,
                65.0,
                gz,
                side_groove_mat,
                bevel_mm=0.5,
            )
            base_objs.append(groove)

        # Crisp silver "CERAGEM" 3D logo centered on outer side panel
        logo_rot = (90.0, 0.0, -90.0) if sign == -1 else (90.0, 0.0, 90.0)
        base_objs.append(
            add_text_logo(
                f"CeragemLogo_{side_name}",
                "CERAGEM",
                22.0,
                1.5,
                sign * 333.5,
                55.0,
                288.0,
                silver_logo,
                rot_xyz_deg=logo_rot,
            )
        )

    # 2) Undercarriage Mechanical Housing (suspended between side frames)
    base_objs.append(
        add_box("UndercarriageMain", 585, 800, 145, 0, 85, 250, undercarriage_mat, bevel_mm=16.0, bevel_segs=3)
    )
    # Rear cross-bar connecting left and right frames near bottom
    base_objs.append(
        add_box("RearCrossBar", 610, 42, 32, 0, 435, 38, frame_gloss, bevel_mm=5.0)
    )
    # Sliding rail tracks (left & right internal aluminum/black rails)
    for sign in (-1, 1):
        base_objs.append(
            add_box(f"SlideRail_{sign}", 22, 840, 26, sign * 284, 70, 342, frame_gloss, bevel_mm=3.0)
        )

    # 3) Main Stationary Thermal Bed Mat (revealed when Ceragem_Slide extends forward!)
    # Sits slightly below the folded sliding mat (top surface at Z ~ 368mm, sliding mat sits at Z ~ 372..424mm)
    base_objs.append(
        add_box("MainThermalBed", 575, 860, 44, 0, 85, 346, mat_base, bevel_mm=8.0)
    )
    # Signature geometric woven/lattice pattern strip down the center of the thermal bed
    # (clearly visible in the unfolded reference photo!)
    for row in range(11):
        ry = -290.0 + row * 72.0
        for col in range(5):
            rx = -180.0 + col * 90.0
            # Alternating diamond/chevron pattern tiles
            base_objs.append(
                add_box(
                    f"ThermalTileA_{row}_{col}",
                    56,
                    12,
                    3.5,
                    rx,
                    ry,
                    369.5,
                    mat_pattern,
                    bevel_mm=0.8,
                    rot_xyz_deg=(0, 0, 35),
                )
            )
            base_objs.append(
                add_box(
                    f"ThermalTileB_{row}_{col}",
                    56,
                    12,
                    3.5,
                    rx + 26,
                    ry + 24,
                    369.5,
                    mat_pattern,
                    bevel_mm=0.8,
                    rot_xyz_deg=(0, 0, -35),
                )
            )

    # Head-end brushed chrome accent plate on main bed
    base_objs.append(
        add_box("HeadAccentPlate", 120, 42, 6, 0, 470, 370, chrome_trim, bevel_mm=2.0)
    )

    # Docked LCD Remote Controller on inner right side rail (visible in unfolded photo!)
    base_objs.append(
        add_box(
            "RemoteHolder",
            28,
            165,
            52,
            286,
            -120,
            396,
            frame_gloss,
            bevel_mm=5.0,
            rot_xyz_deg=(0, -18, 0),
        )
    )
    base_objs.append(
        add_box(
            "RemoteScreen",
            8,
            142,
            36,
            274,
            -120,
            400,
            remote_screen,
            bevel_mm=1.5,
            rot_xyz_deg=(0, -18, 0),
        )
    )
    # Tiny silver button dots on remote
    for b_idx in range(4):
        base_objs.append(
            add_cylinder(
                f"RemoteBtn_{b_idx}",
                4.5,
                4.0,
                271,
                -155 + b_idx * 22,
                398,
                silver_logo,
                verts=12,
                rot_xyz_deg=(0, 72, 0),
            )
        )

    # ------------------------------------------------------------------
    # PART B: SLIDING AUX MAT + FRONT APRON ("Ceragem_Slide")
    # In folded state, rests smoothly over the main thermal bed (Y: -550..+485)
    # and wraps down into the curved front leg bumper (Y: -550..-395, Z: 15..390).
    # When unfolded in Three.js, this entire mesh slides +850mm along +Z (Blender -Y)!
    # ------------------------------------------------------------------
    # 1) Sliding rigid tray support under the ribbed mat
    slide_objs.append(
        add_box("SlideUnderFrame", 576, 875, 22, 0, -15, 381, frame_gloss, bevel_mm=4.0)
    )
    # Side chrome/gloss trim strips along the sliding mat edges
    for sign in (-1, 1):
        slide_objs.append(
            add_box(f"SlideEdgeTrim_{sign}", 16, 890, 26, sign * 290, -18, 392, frame_gloss, bevel_mm=4.0)
        )

    # 2) 8 Padded Horizontal Leather Ribs (signature segmented top mat in both photos!)
    num_ribs = 8
    rib_start_y = -375.0
    rib_end_y = 445.0
    rib_pitch = (rib_end_y - rib_start_y) / num_ribs  # ~102.5mm each
    for i in range(num_ribs):
        ry = rib_start_y + (i + 0.5) * rib_pitch
        slide_objs.append(
            add_box(
                f"SlideRib_{i}",
                572.0,
                rib_pitch - 6.0,
                34.0,
                0.0,
                ry,
                408.0,
                leather_rib,
                bevel_mm=9.0,
                bevel_segs=3,
            )
        )
        # Subtle recessed seam strip between ribs
        if i < num_ribs - 1:
            slide_objs.append(
                add_box(
                    f"SlideSeam_{i}",
                    562.0,
                    8.0,
                    22.0,
                    0.0,
                    ry + rib_pitch * 0.5,
                    398.0,
                    leather_seam,
                    bevel_mm=1.0,
                )
            )

    # 3) Curved Front Waterfall Bend & Thick Sculpted Front Support Leg Apron
    # Matches the distinctive angled front leg/bumper in both photos!
    apron_profile_yz = [
        (-388, 372),   # inner top where sliding mat meets bend
        (-395, 424),   # top surface before curve
        (-472, 412),   # upper curved nose
        (-522, 365),   # front upper corner
        (-548, 280),   # front outer face upper
        (-546, 95),    # front outer face lower
        (-515, 22),    # front bottom rounded heel
        (-448, 12),    # bottom flat rest
        (-422, 42),    # rear lower heel
        (-444, 245),   # inner rear face curving up
        (-412, 342),   # inner bend under top
    ]
    slide_objs.append(
        add_extruded_yz_profile(
            "SlideFrontApron",
            apron_profile_yz,
            thickness_x_mm=604.0,
            x_center_mm=0.0,
            mat=leather_rib,
            bevel_mm=14.0,
            bevel_segs=3,
        )
    )

    # Glossy black accent trim band across the upper front bend (with tiny silver badge)
    slide_objs.append(
        add_box(
            "FrontAccentBand",
            596,
            46,
            28,
            0,
            -508,
            356,
            frame_gloss,
            bevel_mm=5.0,
            rot_xyz_deg=(-48.0, 0.0, 0.0),
        )
    )
    slide_objs.append(
        add_box(
            "FrontChromeRecessL",
            175,
            10,
            14,
            -185,
            -516,
            358,
            chrome_trim,
            bevel_mm=2.0,
            rot_xyz_deg=(-48.0, 0.0, 0.0),
        )
    )
    slide_objs.append(
        add_box(
            "FrontChromeRecessR",
            175,
            10,
            14,
            185,
            -516,
            358,
            chrome_trim,
            bevel_mm=2.0,
            rot_xyz_deg=(-48.0, 0.0, 0.0),
        )
    )

    # Two small front caster wheels tucked under the front apron (visible in folded photo!)
    for sign in (-1, 1):
        slide_objs.append(
            add_cylinder(
                f"FrontCaster_{sign}",
                22.0,
                26.0,
                sign * 215.0,
                -472.0,
                22.0,
                frame_gloss,
                verts=20,
                rot_xyz_deg=(0.0, 90.0, 0.0),
            )
        )

    # Join into TWO clean named mesh nodes so Three.js can animate Ceragem_Slide smoothly!
    base_mesh = join_objects(base_objs, "Ceragem_Base")
    slide_mesh = join_objects(slide_objs, "Ceragem_Slide")

    # Normalize combined FOLDED bbox to exact requested 700 x 1100 x 430 mm
    normalize_objects_to_exact_bbox([base_mesh, slide_mesh], 700, 1100, 430)
    export_glb("public/models/appliances/ceragem-master-v6.glb")

    if preview_dir:
        # 1) Preview FOLDED state
        render_preview(
            os.path.join(preview_dir, "preview_ceragem_folded.png"),
            cam_loc=(-1.35, -1.45, 0.82),
            target_loc=(0.0, 0.0, 0.22),
        )
        # 2) Preview UNFOLDED state (shift Ceragem_Slide by -0.85m along Blender Y = +0.85m Three.js Z)
        slide_mesh.location.y = -0.85
        bpy.context.view_layer.update()
        # Update camera framing for wider unfolded view
        cam = bpy.context.scene.camera
        cam.location = (-1.95, -1.75, 1.05)
        direction = Vector((0.0, -0.35, 0.22)) - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = os.path.join(preview_dir, "preview_ceragem_unfolded.png")
        bpy.ops.render.render(write_still=True)
        print(f"  [Preview Rendered] {os.path.join(preview_dir, 'preview_ceragem_unfolded.png')}")


def parse_preview_dir():
    if "--" in sys.argv:
        extra = sys.argv[sys.argv.index("--") + 1 :]
        if "--preview-dir" in extra:
            idx = extra.index("--preview-dir")
            if idx + 1 < len(extra):
                return extra[idx + 1]
    return None


if __name__ == "__main__":
    pdir = parse_preview_dir()
    build_yamaha_clp825(preview_dir=pdir)
    build_ceragem_master_v6(preview_dir=pdir)
