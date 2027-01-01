"""
White Marble 6P Ceramic Dining Table & Ivory Modern Dining Chair
Blender Asset Generator (bpy)
----------------------------------------------------------------
1. 화이트 마블 6인 세라믹 식탁 (1800)
   - 규격: W=1,800mm × D=780mm × H=740mm (하부 프레임 690mm)
   - 상판: 12mm 두께 화이트 마블 포세린 세라믹 (모서리 10R 라운드, 베이지·웜그레이 마블 베인 텍스처 내장)
   - 다리: 웜화이트 슬림 아치형 테이퍼드 스틸 다리 (끝단 27mm + 수평조절 레벨러)
   - 출력: public/models/furniture/dining-table-6p-marble.glb
          public/thumbnails/dining-table-6p-marble.png

2. 모던 아이보리 식탁 의자
   - 규격: W=455mm × D=530mm × H=840mm (좌판 높이 440mm, 등받이 상단 폭 385mm)
   - 시트/등받이: 크림 아이보리 쿠션 시트 + 인체공학 곡선 테이퍼드 하이백 + 측면 라벨 탭
   - 다리: Ø20mm 슬림 웜베이지 원형 스틸 다리 4개 (앞 395mm / 뒤 375mm 사선) + 블랙 글라이드
   - 출력: public/models/furniture/dining-chair-ivory.glb
          public/thumbnails/dining-chair-ivory.png

실행:
  blender --background --python blender/build_dining_set_marble.py -- --preview-dir <dir>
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


def make_white_marble_mat(name="White_Marble_Ceramic"):
    """
    Generates a packed 512x512 White Marble (Option B: warm ivory base + subtle warm-taupe/gray veins)
    image texture directly via bpy.data.images so it exports cleanly inside GLB for Three.js!
    """
    w, h = 512, 256
    img = bpy.data.images.new(name=f"{name}_Tex", width=w, height=h, alpha=False)
    pixels = [0.0] * (w * h * 4)

    for y in range(h):
        ny = y / float(h)
        for x in range(w):
            nx = x / float(w)
            # Layered trigonometric domain-warped marble veins (matching Option B warm ivory + taupe/gray veins)
            warp1 = 0.14 * math.sin(nx * 6.28 * 1.4 + ny * 4.2) + 0.07 * math.cos(nx * 14.0 - ny * 9.0)
            warp2 = 0.04 * math.sin(nx * 25.0 + ny * 19.0 + warp1 * 6.0)
            diag1 = (nx * 1.15 - ny * 0.85) + warp1 + warp2
            diag2 = (nx * 0.72 + ny * 1.10) - warp1 * 0.8 + warp2 * 1.3

            # Primary warm-gray/taupe vein
            v1 = abs(math.sin(diag1 * math.pi * 2.2))
            vein1 = max(0.0, 1.0 - (v1 / 0.095)) ** 2.6

            # Secondary finer warm-beige vein
            v2 = abs(math.sin(diag2 * math.pi * 3.1 + 1.1))
            vein2 = max(0.0, 1.0 - (v2 / 0.065)) ** 3.2 * 0.65

            # Subtle cloudy mineral variation
            cloud = 0.5 + 0.5 * math.sin(nx * 8.5 + ny * 5.2 + warp1 * 4.0) * math.cos(nx * 5.0 - ny * 7.5)

            # Base warm ivory (#f4f1ea)
            r = 0.955 - cloud * 0.018
            g = 0.943 - cloud * 0.020
            b = 0.916 - cloud * 0.022

            # Blend primary warm-taupe vein (#b6a796)
            t1 = min(0.75, vein1 * 0.68)
            r = r * (1.0 - t1) + 0.69 * t1
            g = g * (1.0 - t1) + 0.63 * t1
            b = b * (1.0 - t1) + 0.56 * t1

            # Blend secondary soft gray-beige vein (#c9c1b7)
            t2 = min(0.55, vein2 * 0.52)
            r = r * (1.0 - t2) + 0.76 * t2
            g = g * (1.0 - t2) + 0.73 * t2
            b = b * (1.0 - t2) + 0.69 * t2

            idx = (y * w + x) * 4
            pixels[idx] = r
            pixels[idx + 1] = g
            pixels[idx + 2] = b
            pixels[idx + 3] = 1.0

    img.pixels.foreach_set(pixels)
    img.pack()

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Metallic"].default_value = 0.02
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.28
        bsdf.inputs["Coat Roughness"].default_value = 0.16

    tex_node = nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_modifiers(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def add_rounded_rect_slab(name, w_mm, d_mm, h_mm, r_mm, x_mm, y_mm, z_mm, mat, segs=6):
    """Creates a horizontal slab with exact corner radius r_mm (e.g., 10R) and planar top UVs."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    hw = w_mm * 0.5
    hd = d_mm * 0.5
    r = min(r_mm, hw - 1.0, hd - 1.0)

    pts = []
    corners = [
        (hw - r, hd - r, 0.0, math.pi * 0.5),
        (-hw + r, hd - r, math.pi * 0.5, math.pi),
        (-hw + r, -hd + r, math.pi, math.pi * 1.5),
        (hw - r, -hd + r, math.pi * 1.5, math.pi * 2.0),
    ]
    for cx, cy, a0, a1 in corners:
        for i in range(segs + 1):
            a = a0 + (a1 - a0) * (i / float(segs))
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))

    hz = h_mm * 0.5
    bot_v = [bm.verts.new((px * MM, py * MM, -hz * MM)) for (px, py) in pts]
    top_v = [bm.verts.new((px * MM, py * MM, hz * MM)) for (px, py) in pts]

    n = len(pts)
    bm.faces.new(bot_v[::-1])
    bm.faces.new(top_v)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([bot_v[i], bot_v[j], top_v[j], top_v[i]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # Planar XY UV projection so marble veins flow smoothly across the entire ceramic top!
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = (co.x / (w_mm * MM)) + 0.5
            v = (co.y / (d_mm * MM)) + 0.5
            loop[uv_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.data.materials.append(mat)

    bev = obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = 1.2 * MM
    bev.segments = 2
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(40.0)
    apply_modifiers(obj)
    set_smooth(obj)
    return obj


def add_box(name, w_mm, d_mm, h_mm, x_mm, y_mm, z_mm, mat, bevel_mm=0.0, bevel_segs=2):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_mm * MM, d_mm * MM, h_mm * MM), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.data.materials.append(mat)

    if bevel_mm > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(30.0)
        apply_modifiers(obj)
        set_smooth(obj)
    return obj


def add_tapered_leg(name, p_bot_mm, p_top_mm, r_bot_mm, r_top_mm, mat, verts=20):
    """Creates a smooth tapered cylindrical steel leg between two 3D points."""
    p0 = Vector((p_bot_mm[0] * MM, p_bot_mm[1] * MM, p_bot_mm[2] * MM))
    p1 = Vector((p_top_mm[0] * MM, p_top_mm[1] * MM, p_top_mm[2] * MM))
    vec = p1 - p0
    length = vec.length
    mid = (p0 + p1) * 0.5

    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=r_bot_mm * MM,
        radius2=r_top_mm * MM,
        depth=length,
    )
    bm.to_mesh(mesh)
    bm.free()

    obj.location = mid
    obj.rotation_euler = vec.normalized().to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_sculpted_table_leg(name, sx, sy, top_x, top_y, bot_x, bot_y, z_bot, z_top, mat):
    """
    Creates the signature flared-shoulder tapered table leg from Image 1 & Image 4:
    Starts at 27mm diameter at the bottom, tapers cleanly upward, and flares gracefully
    into the apron corner at the top!
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    # Profile slices from bottom (z_bot) to top (z_top): (t, rx_mm, ry_mm, inward_shift_x, inward_shift_y)
    slices = [
        (0.00, 13.5, 13.5, 0.0, 0.0),    # 27mm diameter tip
        (0.40, 17.5, 17.5, 0.0, 0.0),
        (0.72, 22.0, 22.0, -3.0, -3.0),
        (0.86, 28.0, 28.0, -9.0, -9.0),
        (0.94, 38.0, 36.0, -18.0, -16.0),
        (1.00, 52.0, 46.0, -28.0, -24.0),  # Flared arch shoulder meeting apron!
    ]
    segs = 20
    rings = []
    for t, rx, ry, shx, shy in slices:
        cx = bot_x + (top_x - bot_x) * t + sx * shx
        cy = bot_y + (top_y - bot_y) * t + sy * shy
        cz = z_bot + (z_top - z_bot) * t
        ring = []
        for i in range(segs):
            a = (i / float(segs)) * math.pi * 2.0
            vx = (cx + math.cos(a) * rx) * MM
            vy = (cy + math.sin(a) * ry) * MM
            ring.append(bm.verts.new((vx, vy, cz * MM)))
        rings.append(ring)

    # Cap bottom & top
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new([r0[i], r0[j], r1[j], r1[i]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def join_objects(objs, new_name):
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
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return joined


def normalize_objects_to_exact_bbox(objs, target_w_mm, target_d_mm, target_h_mm):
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


def render_studio_image(out_png_path, res_x, res_y, transparent, cam_loc, target_loc, ortho_scale=None):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.compression = 85

    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 24

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.95, 0.95, 0.96, 1.0)
        bg.inputs[1].default_value = 0.94

    temp_objs = []
    if not transparent:
        bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, -0.001))
        floor = bpy.context.active_object
        floor.name = "_PreviewFloor"
        floor.data.materials.append(make_mat("_FloorMat", "#eeece7", roughness=0.86, metallic=0.0))
        temp_objs.append(floor)

    lights = [
        ("KeyLight", (2.2, -2.5, 2.8), 240.0, 2.6),
        ("FillLight", (-2.4, -1.8, 2.0), 130.0, 3.0),
        ("RimLight", (0.5, 2.6, 2.4), 130.0, 2.4),
    ]
    for lname, loc, energy, size in lights:
        ldata = bpy.data.lights.new(name=lname, type="AREA")
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector(target_loc) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        temp_objs.append(lobj)

    cam_data = bpy.data.cameras.new("RenderCam")
    if ortho_scale is not None:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = ortho_scale
    else:
        cam_data.type = "PERSP"
        cam_data.lens = 48.0
    cam_obj = bpy.data.objects.new("RenderCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = cam_loc
    direction = Vector(target_loc) - Vector(cam_loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj
    temp_objs.append(cam_obj)

    os.makedirs(os.path.dirname(out_png_path), exist_ok=True)
    scene.render.filepath = out_png_path
    bpy.ops.render.render(write_still=True)
    print(f"[Rendered] {out_png_path}")

    for obj in temp_objs:
        bpy.data.objects.remove(obj, do_unlink=True)


def build_dining_table_6p_marble(preview_dir=None):
    print("\n=== Building White Marble 6P Ceramic Dining Table (1800 x 780 x 740 mm) ===")
    clear_scene()

    marble_top_mat = make_white_marble_mat("White_Marble_Ceramic")
    frame_white = make_mat("Table_Frame_White", "#ebe9e3", roughness=0.36, metallic=0.14)
    leveler_dark = make_mat("Leveler_Dark", "#25282e", roughness=0.65, metallic=0.1)

    W = 1800.0
    D = 780.0
    H = 740.0
    TOP_T = 12.0       # 1.2cm ceramic slab
    APRON_H = 38.0     # Z = 690 .. 728
    Z_APRON_BOT = 690.0
    LEVELER_H = 10.0

    objs = []

    # 1) 12mm White Marble Ceramic Tabletop with 10R rounded corners
    objs.append(
        add_rounded_rect_slab(
            "Ceramic_Top",
            W,
            D,
            TOP_T,
            r_mm=10.0,
            x_mm=0.0,
            y_mm=0.0,
            z_mm=H - TOP_T * 0.5,
            mat=marble_top_mat,
            segs=6,
        )
    )

    # 2) Slim Perimeter Apron Frame right beneath ceramic top (Z = 690 .. 728)
    apron_w = W - 26.0
    apron_d = D - 26.0
    apron_t = 34.0
    apron_z = Z_APRON_BOT + APRON_H * 0.5
    for sy in (-1.0, 1.0):
        objs.append(
            add_box(
                f"Apron_Long_{sy}",
                apron_w,
                apron_t,
                APRON_H,
                0.0,
                sy * (apron_d * 0.5 - apron_t * 0.5),
                apron_z,
                frame_white,
                bevel_mm=2.0,
            )
        )
    for sx in (-1.0, 1.0):
        objs.append(
            add_box(
                f"Apron_Short_{sx}",
                apron_t,
                apron_d - apron_t * 2,
                APRON_H,
                sx * (apron_w * 0.5 - apron_t * 0.5),
                0.0,
                apron_z,
                frame_white,
                bevel_mm=2.0,
            )
        )
    # Recessed structural under-support crossbars
    for cx in (-480.0, 0.0, 480.0):
        objs.append(
            add_box(f"UnderBar_{cx}", 26.0, apron_d - 80.0, 22.0, cx, 0.0, apron_z + 4.0, frame_white)
        )

    # 3) 4 Sculpted Arched-Shoulder Tapered Legs (tip 27mm, foot span 1776 x 756 mm) + Levelers
    foot_x = 1776.0 * 0.5 - 13.5  # 874.5
    foot_y = 756.0 * 0.5 - 13.5   # 364.5
    top_x = apron_w * 0.5 - 16.0  # 871.0
    top_y = apron_d * 0.5 - 16.0  # 361.0

    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            objs.append(
                add_sculpted_table_leg(
                    f"Leg_{sx}_{sy}",
                    sx,
                    sy,
                    sx * top_x,
                    sy * top_y,
                    sx * foot_x,
                    sy * foot_y,
                    LEVELER_H,
                    Z_APRON_BOT + APRON_H,
                    frame_white,
                )
            )
            # Dark leveling foot pad at bottom of each leg
            objs.append(
                add_tapered_leg(
                    f"Leveler_{sx}_{sy}",
                    (sx * foot_x, sy * foot_y, 0.0),
                    (sx * foot_x, sy * foot_y, LEVELER_H),
                    11.0,
                    12.5,
                    leveler_dark,
                    verts=18,
                )
            )

    table_mesh = join_objects(objs, "Dining_Table_6P_Marble")
    normalize_objects_to_exact_bbox([table_mesh], 1800, 780, 740)
    export_glb("public/models/furniture/dining-table-6p-marble.glb")

    thumb_path = os.path.join(PROJECT_ROOT, "public", "thumbnails", "dining-table-6p-marble.png")
    render_studio_image(
        thumb_path,
        res_x=160,
        res_y=160,
        transparent=True,
        cam_loc=(1.95, -2.15, 1.45),
        target_loc=(0.0, 0.0, 0.36),
        ortho_scale=2.25,
    )

    if preview_dir:
        render_studio_image(
            os.path.join(preview_dir, "preview_dining_table_6p_marble.png"),
            res_x=960,
            res_y=640,
            transparent=False,
            cam_loc=(1.85, -2.25, 1.35),
            target_loc=(0.0, 0.0, 0.36),
        )


def build_dining_chair_ivory(preview_dir=None):
    print("\n=== Building Modern Ivory Dining Chair (455 x 530 x 840 mm) ===")
    clear_scene()

    upholstery_mat = make_mat("Chair_Ivory_Fabric", "#e6e2d8", roughness=0.76, metallic=0.0)
    leg_mat = make_mat("Chair_Leg_WarmBeige", "#d8d4cb", roughness=0.38, metallic=0.18)
    glide_mat = make_mat("Chair_Glide_Dark", "#25282e", roughness=0.65, metallic=0.1)
    label_mat = make_mat("Chair_Tag_White", "#f5f4f0", roughness=0.6, metallic=0.0)

    # Exact specs from Image 3 & Image 6 (Front = -Y, Back = +Y, Floor = Z=0)
    W = 455.0
    D = 530.0
    H = 840.0
    SEAT_H = 440.0
    SEAT_D = 430.0
    SEAT_T = 56.0
    LEG_R = 10.0  # 20mm (2cm) diameter round steel legs!

    objs = []

    # 1) 4 Slim Ø20mm Round Steel Legs + Under-Seat Support Frame + Black Glides
    front_x = 400.0 * 0.5   # outer span ~420mm
    back_x = 388.0 * 0.5
    front_y_bot = -D * 0.5 + 22.0   # -243
    front_y_top = -D * 0.5 + 34.0   # -231
    back_y_bot = D * 0.5 - 18.0     # +247
    back_y_top = D * 0.5 - 64.0     # +201 (splayed rear legs matching side profile!)
    glide_h = 8.0

    for sx in (-1.0, 1.0):
        # Front leg (height ~395mm)
        objs.append(
            add_tapered_leg(
                f"Leg_Front_{sx}",
                (sx * front_x, front_y_bot, glide_h),
                (sx * (front_x - 4.0), front_y_top, 395.0),
                LEG_R,
                LEG_R,
                leg_mat,
                verts=20,
            )
        )
        objs.append(
            add_tapered_leg(
                f"Glide_Front_{sx}",
                (sx * front_x, front_y_bot, 0.0),
                (sx * front_x, front_y_bot, glide_h),
                LEG_R - 0.5,
                LEG_R,
                glide_mat,
                verts=16,
            )
        )
        # Back leg (height ~375mm, angled slightly rearward)
        objs.append(
            add_tapered_leg(
                f"Leg_Back_{sx}",
                (sx * back_x, back_y_bot, glide_h),
                (sx * (back_x - 4.0), back_y_top, 385.0),
                LEG_R,
                LEG_R,
                leg_mat,
                verts=20,
            )
        )
        objs.append(
            add_tapered_leg(
                f"Glide_Back_{sx}",
                (sx * back_x, back_y_bot, 0.0),
                (sx * back_x, back_y_bot, glide_h),
                LEG_R - 0.5,
                LEG_R,
                glide_mat,
                verts=16,
            )
        )
        # Side under-seat steel rail
        objs.append(
            add_tapered_leg(
                f"Rail_Side_{sx}",
                (sx * (front_x - 4.0), front_y_top, 386.0),
                (sx * (back_x - 4.0), back_y_top, 380.0),
                9.0,
                9.0,
                leg_mat,
                verts=16,
            )
        )
    # Front & Rear under-seat cross rails
    objs.append(
        add_tapered_leg("Rail_Front", (-(front_x - 4.0), front_y_top, 386.0), (front_x - 4.0, front_y_top, 386.0), 9.0, 9.0, leg_mat, verts=16)
    )
    objs.append(
        add_tapered_leg("Rail_Back", (-(back_x - 4.0), back_y_top, 380.0), (back_x - 4.0, back_y_top, 380.0), 9.0, 9.0, leg_mat, verts=16)
    )

    # 2) Cushioned Upholstered Seat (455 x 430 x 56 mm, top at Z = 440mm)
    seat_y_center = -D * 0.5 + SEAT_D * 0.5 + 12.0  # -38mm
    objs.append(
        add_box(
            "Seat_Cushion",
            W,
            SEAT_D,
            SEAT_T,
            0.0,
            seat_y_center,
            SEAT_H - SEAT_T * 0.5,
            upholstery_mat,
            bevel_mm=14.0,
            bevel_segs=4,
        )
    )

    # 3) Sculpted Ergonomic Curved Tapered High-Backrest (bottom W=440 → top W=385mm, Z=415..840mm)
    mesh = bpy.data.meshes.new("Backrest_Curved")
    back_obj = bpy.data.objects.new("Backrest_Curved", mesh)
    bpy.context.collection.objects.link(back_obj)

    bm = bmesh.new()
    # Slices from bottom (Z=405) to top (Z=840): (z, y_front, thick_y, half_w, curve_bow_y)
    back_slices = [
        (405.0, 148.0, 56.0, 222.0, 4.0),
        (475.0, 152.0, 52.0, 218.0, 10.0),
        (560.0, 162.0, 46.0, 212.0, 14.0),
        (660.0, 182.0, 40.0, 204.0, 14.0),
        (760.0, 208.0, 34.0, 197.0, 12.0),
        (840.0, 232.0, 28.0, 192.5, 9.0),   # Top width = 385mm exact!
    ]
    x_cols = 8  # smooth gentle ergonomic horizontal concavity
    rings = []
    for z, yf, ty, hw, bow in back_slices:
        ring = []
        # Front face points left → right
        for i in range(x_cols + 1):
            u = -1.0 + 2.0 * (i / float(x_cols))
            px = u * hw
            py = yf + bow * (1.0 - u * u)
            ring.append(bm.verts.new((px * MM, py * MM, z * MM)))
        # Back face points right → left
        for i in range(x_cols, -1, -1):
            u = -1.0 + 2.0 * (i / float(x_cols))
            px = u * hw
            py = yf + ty + bow * (1.0 - u * u) * 0.75
            ring.append(bm.verts.new((px * MM, py * MM, z * MM)))
        rings.append(ring)

    ring_len = len(rings[0])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    for r_idx in range(len(rings) - 1):
        r0 = rings[r_idx]
        r1 = rings[r_idx + 1]
        for i in range(ring_len):
            j = (i + 1) % ring_len
            bm.faces.new([r0[i], r0[j], r1[j], r1[i]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    back_obj.data.materials.append(upholstery_mat)
    bev = back_obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = 6.0 * MM
    bev.segments = 3
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(32.0)
    apply_modifiers(back_obj)
    set_smooth(back_obj)
    objs.append(back_obj)

    # Small side woven brand tag on lower-right of backrest (visible in Image 1 & 3!)
    objs.append(add_box("Brand_Tag", 4.0, 14.0, 30.0, 221.0, 188.0, 458.0, label_mat))

    chair_mesh = join_objects(objs, "Dining_Chair_Ivory")
    normalize_objects_to_exact_bbox([chair_mesh], 455, 530, 840)
    export_glb("public/models/furniture/dining-chair-ivory.glb")

    thumb_path = os.path.join(PROJECT_ROOT, "public", "thumbnails", "dining-chair-ivory.png")
    render_studio_image(
        thumb_path,
        res_x=160,
        res_y=160,
        transparent=True,
        cam_loc=(-0.95, -1.15, 0.72),
        target_loc=(0.0, 0.0, 0.42),
        ortho_scale=1.08,
    )

    if preview_dir:
        render_studio_image(
            os.path.join(preview_dir, "preview_dining_chair_ivory.png"),
            res_x=760,
            res_y=760,
            transparent=False,
            cam_loc=(-0.92, -1.12, 0.66),
            target_loc=(0.0, 0.0, 0.41),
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
    build_dining_table_6p_marble(preview_dir=pdir)
    build_dining_chair_ivory(preview_dir=pdir)
