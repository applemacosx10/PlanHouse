"""
Hanssem Close LED Storage Beds Blender Asset Generator (bpy)
------------------------------------------------------------
1. 한샘 클로즈 LED 수납 침대 슈퍼싱글 (SS) + 밸런스 매트리스 (goods/1091699)
   - 공식 규격: 1160 × 2189 × 1012 mm (매트리스 1100 × 2000 mm)
   - 출력: public/models/furniture/hanssem-close-bed-ss.glb
2. 한샘 클로즈 LED 수납 침대 퀸 (Q) + 밸런스 매트리스 (goods/1091700)
   - 공식 규격: 1650 × 2189 × 1012 mm (Q/K 공용 프레임 + 퀸 1500 × 2000 mm 매트리스)
   - 출력: public/models/furniture/hanssem-close-bed-q.glb
3. 한샘 클로즈 LED 수납 침대 킹 (K) + 밸런스 매트리스 (goods/1091700)
   - 공식 규격: 1650 × 2189 × 1012 mm (Q/K 공용 프레임 + 킹 1650 × 2000 mm 매트리스)
   - 출력: public/models/furniture/hanssem-close-bed-k.glb

실행:
  blender --background --python blender/build_hanssem_beds.py
프리뷰 렌더 포함:
  blender --background --python blender/build_hanssem_beds.py -- --preview-dir <dir>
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


def make_mat(name, hex_rgb, roughness=0.5, metallic=0.0, emission_hex=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_rgb)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_hex and emission_strength > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def add_panel(name, w_mm, d_mm, h_mm, x_mm, y_mm, z_mm, mat, bevel_mm=2.5):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_mm * MM, y_mm * MM, z_mm * MM))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (w_mm * MM, d_mm * MM, h_mm * MM)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    if bevel_mm > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = 2
        bev.use_clamp_overlap = True
        apply_modifiers(obj)
    set_smooth(obj)
    return obj


def add_rounded_footboard(name, w_mm, thick_mm, h_mm, x_mm, y_mm, z_bottom_mm, mat, top_corner_r_mm=26.0):
    """Creates the signature Close bed footboard with rounded upper corners."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    hw = w_mm * 0.5
    r = min(top_corner_r_mm, hw * 0.25, h_mm * 0.35)
    arc_segs = 6

    # 2D profile in (X, Z) from bottom-left counter-clockwise
    pts_xz = [(-hw, z_bottom_mm), (hw, z_bottom_mm)]
    # Top-right rounded corner
    for i in range(arc_segs + 1):
        ang = (math.pi * 0.5) * (i / arc_segs)
        px = (hw - r) + r * math.cos(ang)
        pz = (z_bottom_mm + h_mm - r) + r * math.sin(ang)
        pts_xz.append((px, pz))
    # Top-left rounded corner
    for i in range(arc_segs + 1):
        ang = math.pi * 0.5 + (math.pi * 0.5) * (i / arc_segs)
        px = (-hw + r) + r * math.cos(ang)
        pz = (z_bottom_mm + h_mm - r) + r * math.sin(ang)
        pts_xz.append((px, pz))

    ht = thick_mm * 0.5 * MM
    front_v = [bm.verts.new((px * MM, -ht, pz * MM)) for (px, pz) in pts_xz]
    back_v = [bm.verts.new((px * MM, ht, pz * MM)) for (px, pz) in pts_xz]

    bm.faces.new(front_v)
    bm.faces.new(list(reversed(back_v)))
    n = len(pts_xz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([front_v[i], back_v[i], back_v[j], front_v[j]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, 0.0)
    obj.data.materials.append(mat)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 2.5 * MM
    bev.segments = 2
    bev.use_clamp_overlap = True
    apply_modifiers(obj)
    set_smooth(obj)
    return obj


def add_glide_foot(name, x_mm, y_mm, h_mm, r_mm, mat):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14,
        radius=r_mm * MM,
        depth=h_mm * MM,
        location=(x_mm * MM, y_mm * MM, (h_mm * 0.5) * MM),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_soft_pillow(name, w_mm, d_mm, h_mm, x_mm, y_mm, z_mm, mat, rot_xyz_deg=(0.0, 0.0, 0.0)):
    """Organic pinched-edge bedroom pillow."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_mm * MM, d_mm * MM, h_mm * MM), verts=bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True)

    hw = max(w_mm * MM * 0.5, 1e-5)
    hd = max(d_mm * MM * 0.5, 1e-5)
    hh = max(h_mm * MM * 0.5, 1e-5)

    for v in bm.verts:
        nx = v.co.x / hw
        ny = v.co.y / hd
        nz = v.co.z / hh
        # Pinch thickness gently toward the perimeter, puff center softly
        edge_taper = max(0.18, (1.0 - 0.72 * (nx * nx)) * (1.0 - 0.72 * (ny * ny)))
        v.co.z = v.co.z * (0.25 + 0.85 * edge_taper)
        # Subtle organic corner flare
        v.co.x *= 1.0 + 0.03 * (ny * ny)
        v.co.y *= 1.0 + 0.03 * (nx * nx)

    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)
    obj.data.materials.append(mat)

    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    apply_modifiers(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    return obj


def add_draped_duvet(name, w_mm, d_mm, top_z_mm, drop_side_mm, drop_front_mm, y_center_mm, mat, wave_amp_mm=6.0):
    """Creates a realistic draped duvet blanket with soft folds over the mattress top and sides."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    # Create high-res shell box and sculpt drape
    thick_mm = 38.0
    total_h_mm = drop_side_mm + thick_mm
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_mm * MM, d_mm * MM, total_h_mm * MM), verts=bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)

    hw = max(w_mm * MM * 0.5, 1e-5)
    hd = max(d_mm * MM * 0.5, 1e-5)
    hh = max(total_h_mm * MM * 0.5, 1e-5)

    for v in bm.verts:
        nx = v.co.x / hw  # -1..1
        ny = v.co.y / hd  # -1..1
        nz = v.co.z / hh  # -1..1

        # Top surface pillowy crown + gentle natural cloth waves
        if nz > 0.0:
            crown = (1.0 - nx * nx * 0.55) * (1.0 - ny * ny * 0.35)
            wave = math.sin(nx * 4.5 + ny * 2.2) * math.cos(ny * 3.8)
            v.co.z += (14.0 * crown + wave_amp_mm * wave * (1.0 - abs(nx) * 0.4)) * MM
        else:
            # Side skirt hangs softly, slightly billowing outward at bottom
            billow = math.sin(ny * 5.0) * 6.0 * (1.0 - (nz + 1.0) * 0.5)
            if abs(nx) > 0.85:
                v.co.x += math.copysign(billow * MM, nx)
            if ny < -0.85:
                v.co.y -= abs(math.sin(nx * 4.0)) * 5.0 * MM

    bm.to_mesh(mesh)
    bm.free()

    z_center_mm = top_z_mm - total_h_mm * 0.5 + thick_mm * 0.5
    obj.location = (0.0, y_center_mm * MM, z_center_mm * MM)
    obj.data.materials.append(mat)

    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 24.0 * MM
    bev.segments = 3
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(35)
    bev.use_clamp_overlap = True

    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    apply_modifiers(obj)
    set_smooth(obj)
    return obj


def add_mattress_balance(w_mm, d_mm, y_center_mm, base_z_mm, body_mat, top_mat, label_mat):
    """Hanssem Balance pillow-top mattress (heather gray body + crisp white quilted pillow-top + green tag)."""
    # 1) Lower mattress body (heather warm gray, height 185mm)
    body_h = 185.0
    mesh = bpy.data.meshes.new("MattressBody")
    obj = bpy.data.objects.new("MattressBody", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_mm * MM, d_mm * MM, body_h * MM), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = (0.0, y_center_mm * MM, (base_z_mm + body_h * 0.5) * MM)
    obj.data.materials.append(body_mat)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 22.0 * MM
    bev.segments = 3
    bev.use_clamp_overlap = True
    apply_modifiers(obj)
    set_smooth(obj)

    # 2) Upper white quilted pillow-top layer (height 68mm)
    top_h = 68.0
    mesh2 = bpy.data.meshes.new("MattressPillowTop")
    obj2 = bpy.data.objects.new("MattressPillowTop", mesh2)
    bpy.context.collection.objects.link(obj2)
    bm2 = bmesh.new()
    bmesh.ops.create_cube(bm2, size=1.0)
    bmesh.ops.scale(bm2, vec=((w_mm - 4.0) * MM, (d_mm - 4.0) * MM, top_h * MM), verts=bm2.verts)
    bmesh.ops.subdivide_edges(bm2, edges=bm2.edges[:], cuts=4, use_grid_fill=True)
    hw = (w_mm - 4.0) * MM * 0.5
    hd = (d_mm - 4.0) * MM * 0.5
    for v in bm2.verts:
        if v.co.z > 0:
            nx = v.co.x / hw
            ny = v.co.y / hd
            # Subtle quilted tufting ripple
            quilt = math.sin(nx * 14.0) * math.sin(ny * 22.0) * 2.2 * MM
            v.co.z += (8.0 * (1.0 - nx * nx * 0.4) * (1.0 - ny * ny * 0.25)) * MM + quilt
    bm2.to_mesh(mesh2)
    bm2.free()
    obj2.location = (0.0, y_center_mm * MM, (base_z_mm + body_h + top_h * 0.45) * MM)
    obj2.data.materials.append(top_mat)
    bev2 = obj2.modifiers.new("Bevel", "BEVEL")
    bev2.width = 16.0 * MM
    bev2.segments = 3
    bev2.use_clamp_overlap = True
    apply_modifiers(obj2)
    set_smooth(obj2)

    # 3) Signature dark green "BALANCE" label tag on right side corner
    add_panel(
        "BalanceTag",
        5.0,
        95.0,
        52.0,
        w_mm * 0.5 + 1.0,
        y_center_mm - d_mm * 0.34,
        base_z_mm + body_h * 0.62,
        label_mat,
        bevel_mm=1.0,
    )


def normalize_scene_to_exact_bbox(target_w_mm, target_d_mm, target_h_mm):
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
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
        bg.inputs[1].default_value = 0.80

    bpy.ops.mesh.primitive_plane_add(size=14.0, location=(0, 0, -0.001))
    floor = bpy.context.active_object
    floor.name = "_PreviewFloor"
    floor.data.materials.append(make_mat("_FloorMat", "#e8e6e2", roughness=0.86, metallic=0.0))

    lights = [
        ("KeyLight", "AREA", (-2.6, -2.8, 2.7), 180.0, 2.6),
        ("FillLight", "AREA", (2.6, -1.8, 2.0), 95.0, 3.0),
        ("RimLight", "AREA", (0.2, 2.8, 2.4), 100.0, 2.5),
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
# SHARED BUILDER: 한샘 클로즈(CLOSE) LED 수납 침대 + 밸런스 매트리스
# ==============================================================================
def build_hanssem_close_bed(
    label,
    rel_path,
    frame_w_mm,
    frame_d_mm,
    frame_h_mm,
    mattress_w_mm,
    mattress_d_mm,
    is_single,
    throw_hex,
    accent_pillow_hex,
    preview_path=None,
):
    print(f"\n=== Building: {label} ({frame_w_mm}×{frame_d_mm}×{frame_h_mm}mm) ===")
    clear_scene()

    # Materials matching Hanssem Close Cream White + Balance Mattress + Modern Bedding
    wood_cream = make_mat("CloseCreamWood", "#e9e5dd", roughness=0.42, metallic=0.02)
    wood_alcove = make_mat(
        "CloseAlcoveWarm",
        "#f6e2c4",
        roughness=0.52,
        metallic=0.0,
        emission_hex="#ffcf8c",
        emission_strength=0.38,
    )
    led_glow = make_mat(
        "CloseWarmLED",
        "#fff2d6",
        roughness=0.2,
        metallic=0.0,
        emission_hex="#ffcf86",
        emission_strength=5.5,
    )
    usb_dark = make_mat("CloseUsbOutlet", "#272a30", roughness=0.38, metallic=0.35)
    foot_black = make_mat("CloseGlideBlack", "#1c1e22", roughness=0.55, metallic=0.2)

    mat_side_gray = make_mat("BalanceGraySide", "#a3a099", roughness=0.86, metallic=0.0)
    mat_top_white = make_mat("BalanceWhiteTop", "#f5f4f0", roughness=0.88, metallic=0.0)
    mat_tag_green = make_mat("BalanceTagGreen", "#17463a", roughness=0.65, metallic=0.0)

    duvet_white = make_mat("DuvetOffWhite", "#edebe6", roughness=0.90, metallic=0.0)
    throw_mat = make_mat("ThrowBlanket", throw_hex, roughness=0.92, metallic=0.0)
    pillow_white = make_mat("PillowWhite", "#f4f3ef", roughness=0.88, metallic=0.0)
    pillow_accent = make_mat("PillowAccent", accent_pillow_hex, roughness=0.90, metallic=0.0)

    # Coordinate layout (Blender: -Y = Front/Foot, +Y = Back/Head, +Z = Up)
    half_d = frame_d_mm * 0.5
    head_d = 165.0
    foot_d = 24.0
    side_body_d = frame_d_mm - head_d - foot_d  # ~2000mm
    head_y_back = half_d
    head_y_front = half_d - head_d
    foot_y_front = -half_d
    foot_y_center = -half_d + foot_d * 0.5
    body_y_center = (head_y_front + (-half_d + foot_d)) * 0.5

    # 1) Headboard with Recessed LED Mood-Light Storage Alcove (Z: 0 to 1012mm)
    # Back full panel (thickness 22mm)
    add_panel(
        "Head_BackPanel",
        frame_w_mm,
        22.0,
        frame_h_mm,
        0.0,
        head_y_back - 11.0,
        frame_h_mm * 0.5,
        wood_cream,
        bevel_mm=2.0,
    )
    # Left & Right headboard side cheeks
    cheek_w = 24.0
    for side_name, sign in (("Left", -1), ("Right", 1)):
        add_panel(
            f"Head_Cheek_{side_name}",
            cheek_w,
            head_d,
            frame_h_mm,
            sign * (frame_w_mm * 0.5 - cheek_w * 0.5),
            head_y_back - head_d * 0.5,
            frame_h_mm * 0.5,
            wood_cream,
            bevel_mm=2.5,
        )
    # Lower headboard front panel (Z: 0 to 785mm)
    inner_w = frame_w_mm - 2.0 * cheek_w
    add_panel(
        "Head_LowerFront",
        inner_w + 4.0,
        head_d - 22.0,
        785.0,
        0.0,
        head_y_front + (head_d - 22.0) * 0.5,
        392.5,
        wood_cream,
        bevel_mm=2.5,
    )
    # Alcove shelf floor liner (Z: 785 to 797mm) + warm indirect LED backlit back wall
    add_panel(
        "Head_AlcoveFloor",
        inner_w,
        head_d - 24.0,
        12.0,
        0.0,
        head_y_front + (head_d - 24.0) * 0.5,
        791.0,
        wood_alcove,
        bevel_mm=1.0,
    )
    add_panel(
        "Head_AlcoveBackGlow",
        inner_w,
        6.0,
        128.0,
        0.0,
        head_y_back - 24.0,
        858.0,
        wood_alcove,
        bevel_mm=0.5,
    )
    # Upper headboard front valance / light hood (Z: 922 to 994mm)
    add_panel(
        "Head_UpperValance",
        inner_w + 4.0,
        24.0,
        72.0,
        0.0,
        head_y_front + 12.0,
        958.0,
        wood_cream,
        bevel_mm=2.0,
    )
    # Top shelf cap (Z: 990 to 1012mm)
    add_panel(
        "Head_TopCap",
        frame_w_mm,
        head_d,
        22.0,
        0.0,
        head_y_back - head_d * 0.5,
        frame_h_mm - 11.0,
        wood_cream,
        bevel_mm=2.5,
    )
    # Warm LED Mood Light Bar recessed inside top of alcove (Z: 918mm)
    add_panel(
        "Head_LEDStrip",
        inner_w - 40.0,
        18.0,
        10.0,
        0.0,
        head_y_front + 36.0,
        922.0,
        led_glow,
        bevel_mm=1.0,
    )
    # USB & Power Charging Module recessed on alcove back wall
    usb_x = -inner_w * 0.34 if is_single else -inner_w * 0.38
    add_panel(
        "Head_UsbOutlet",
        74.0,
        14.0,
        36.0,
        usb_x,
        head_y_back - 28.0,
        826.0,
        usb_dark,
        bevel_mm=2.0,
    )

    # 2) Platform Base Frame & Under-Bed Drawers (Z: 22 to 235mm)
    base_z_bot = 22.0
    base_h = 213.0
    base_top_z = base_z_bot + base_h  # 235mm
    # Main under-mattress platform box (slightly inset on sides by 14mm for crisp shadow line)
    add_panel(
        "Platform_Core",
        frame_w_mm - 28.0,
        side_body_d,
        base_h - 14.0,
        0.0,
        body_y_center,
        base_z_bot + (base_h - 14.0) * 0.5,
        wood_cream,
        bevel_mm=2.0,
    )
    # Top deck slab spanning full width (gives clean Q-size exposed wood ledge on Q/K frame!)
    add_panel(
        "Platform_TopDeck",
        frame_w_mm,
        side_body_d,
        22.0,
        0.0,
        body_y_center,
        base_top_z - 11.0,
        wood_cream,
        bevel_mm=2.5,
    )
    # Side rails / flush under-bed storage drawer fronts (2 drawers per side)
    drawer_d = (side_body_d - 42.0) * 0.5
    for side_name, sign in (("Left", -1), ("Right", 1)):
        for d_idx, dy_off in enumerate((-drawer_d * 0.5 - 6.0, drawer_d * 0.5 + 6.0)):
            add_panel(
                f"SideDrawer_{side_name}_{d_idx}",
                18.0,
                drawer_d - 6.0,
                base_h - 28.0,
                sign * (frame_w_mm * 0.5 - 9.0),
                body_y_center + dy_off,
                base_z_bot + (base_h - 28.0) * 0.5 + 4.0,
                wood_cream,
                bevel_mm=2.5,
            )

    # 3) Signature Rounded-Corner Footboard (Z: 22 to 342mm)
    add_rounded_footboard(
        "Footboard",
        frame_w_mm,
        foot_d,
        320.0,
        0.0,
        foot_y_center,
        base_z_bot,
        wood_cream,
        top_corner_r_mm=26.0,
    )

    # 4) Low-profile Black Leveling Glides (Z: 0 to 22mm)
    glide_x = frame_w_mm * 0.5 - 32.0
    glide_positions = [
        (-glide_x, foot_y_center),
        (glide_x, foot_y_center),
        (-glide_x, body_y_center),
        (glide_x, body_y_center),
        (-glide_x, head_y_back - 36.0),
        (glide_x, head_y_back - 36.0),
    ]
    for g_idx, (gx, gy) in enumerate(glide_positions):
        add_glide_foot(f"GlideFoot_{g_idx}", gx, gy, base_z_bot, 15.0, foot_black)

    # 5) Hanssem Balance Pillow-Top Mattress (Z: 235 to 488mm)
    mattress_y_center = head_y_front - mattress_d_mm * 0.5 - 4.0
    add_mattress_balance(
        mattress_w_mm,
        mattress_d_mm,
        mattress_y_center,
        base_top_z,
        mat_side_gray,
        mat_top_white,
        mat_tag_green,
    )
    mattress_top_z = base_top_z + 252.0  # ~487mm

    # 6) Realistic Draped Bedding (Duvet + Throw Runner + Pillows)
    # Keep duvet width within frame_w_mm so bbox stays faithful to official frame dimensions
    duvet_w = min(mattress_w_mm + 46.0, frame_w_mm - 8.0)
    duvet_d = mattress_d_mm * 0.72
    duvet_y_center = mattress_y_center - mattress_d_mm * 0.14
    add_draped_duvet(
        "Duvet_Main",
        duvet_w,
        duvet_d,
        top_z_mm=mattress_top_z + 44.0,
        drop_side_mm=165.0,
        drop_front_mm=145.0,
        y_center_mm=duvet_y_center,
        mat=duvet_white,
        wave_amp_mm=6.5,
    )

    # Folded-back duvet cuff near the pillows
    add_draped_duvet(
        "Duvet_FoldedCuff",
        duvet_w - 6.0,
        240.0,
        top_z_mm=mattress_top_z + 64.0,
        drop_side_mm=145.0,
        drop_front_mm=30.0,
        y_center_mm=duvet_y_center + duvet_d * 0.5 - 115.0,
        mat=duvet_white,
        wave_amp_mm=4.5,
    )

    # Accent woven throw blanket across lower third of bed
    throw_d = 540.0
    add_draped_duvet(
        "Throw_Blanket",
        duvet_w + 10.0,
        throw_d,
        top_z_mm=mattress_top_z + 56.0,
        drop_side_mm=210.0,
        drop_front_mm=20.0,
        y_center_mm=mattress_y_center - mattress_d_mm * 0.21,
        mat=throw_mat,
        wave_amp_mm=5.0,
    )

    # Pillows leaning gently against headboard
    pillow_y = head_y_front - 210.0
    if is_single:
        # 1 large white sleeping pillow + 1 smaller soft gray accent pillow (matching 1091699_A1.jpg)
        add_soft_pillow(
            "Pillow_Main",
            660.0,
            420.0,
            155.0,
            0.0,
            pillow_y,
            mattress_top_z + 82.0,
            pillow_white,
            rot_xyz_deg=(-18.0, 0.0, 0.0),
        )
        add_soft_pillow(
            "Pillow_Accent",
            450.0,
            300.0,
            130.0,
            95.0,
            pillow_y - 165.0,
            mattress_top_z + 72.0,
            pillow_accent,
            rot_xyz_deg=(-28.0, 0.0, -8.0),
        )
    else:
        # 2 large white sleeping pillows + 1 centered accent pillow (matching 1091700_A1.jpg)
        p_off = mattress_w_mm * 0.23
        for idx, sign in enumerate((-1, 1)):
            add_soft_pillow(
                f"Pillow_Main_{idx}",
                640.0,
                420.0,
                155.0,
                sign * p_off,
                pillow_y,
                mattress_top_z + 82.0,
                pillow_white,
                rot_xyz_deg=(-18.0, 0.0, sign * 2.5),
            )
        add_soft_pillow(
            "Pillow_Accent_Center",
            460.0,
            310.0,
            135.0,
            0.0,
            pillow_y - 175.0,
            mattress_top_z + 74.0,
            pillow_accent,
            rot_xyz_deg=(-26.0, 0.0, 4.0),
        )

    # Normalize to exact official Hanssem Close dimensions
    normalize_scene_to_exact_bbox(frame_w_mm, frame_d_mm, frame_h_mm)
    export_glb(rel_path)

    if preview_path:
        dist_scale = 1.0 if is_single else 1.15
        render_preview(
            preview_path,
            cam_loc=(-2.35 * dist_scale, -2.95 * dist_scale, 1.48 * dist_scale),
            target_loc=(0.0, 0.05, 0.45),
        )


def build_all_hanssem_close_beds(preview_dir=None):
    # 1) SS 슈퍼싱글 (goods/1091699)
    build_hanssem_close_bed(
        label="한샘 클로즈 LED 수납 침대 슈퍼싱글 (SS)",
        rel_path="public/models/furniture/hanssem-close-bed-ss.glb",
        frame_w_mm=1160,
        frame_d_mm=2189,
        frame_h_mm=1012,
        mattress_w_mm=1100,
        mattress_d_mm=2000,
        is_single=True,
        throw_hex="#55575b",
        accent_pillow_hex="#b5b7b5",
        preview_path=os.path.join(preview_dir, "preview_close_bed_ss.png") if preview_dir else None,
    )

    # 2) Q 퀸 (goods/1091700 — Q/K 공용 1650mm 프레임 + 1500mm 퀸 매트리스)
    build_hanssem_close_bed(
        label="한샘 클로즈 LED 수납 침대 퀸 (Q)",
        rel_path="public/models/furniture/hanssem-close-bed-q.glb",
        frame_w_mm=1650,
        frame_d_mm=2189,
        frame_h_mm=1012,
        mattress_w_mm=1500,
        mattress_d_mm=2000,
        is_single=False,
        throw_hex="#8a8c90",
        accent_pillow_hex="#8c867e",
        preview_path=os.path.join(preview_dir, "preview_close_bed_q.png") if preview_dir else None,
    )

    # 3) K 킹 (goods/1091700 — Q/K 공용 1650mm 프레임 + 1630mm 킹 매트리스)
    build_hanssem_close_bed(
        label="한샘 클로즈 LED 수납 침대 킹 (K)",
        rel_path="public/models/furniture/hanssem-close-bed-k.glb",
        frame_w_mm=1650,
        frame_d_mm=2189,
        frame_h_mm=1012,
        mattress_w_mm=1630,
        mattress_d_mm=2000,
        is_single=False,
        throw_hex="#7c8086",
        accent_pillow_hex="#7e7972",
        preview_path=os.path.join(preview_dir, "preview_close_bed_k.png") if preview_dir else None,
    )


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
    build_all_hanssem_close_beds(preview_dir=pdir)
