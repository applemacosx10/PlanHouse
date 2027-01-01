"""
Hanssem JOY-A Screen Desk 140 (한샘 조이A 스크린데스크 140 · goods/1126243 시리즈)
Blender Asset Generator (bpy)
---------------------------------------------------------------------------
- 규격 (140 사이즈): W=1,395mm × D=795mm × H=1,409mm (상판 높이 720mm)
- 디자인 디테일:
  * 슬림 화이트 스틸 프레임 다리(4개) + 하부 둘레 프레임 + 중앙 후면 멀티탭 정리함
  * 230mm 깊이 모니터 수납 선반(높이 125mm): 좌측 미니 서랍(홈 손잡이) + 중앙 오픈 수납(935mm) + 우측 220V 접지 콘센트·USB 포트·LED 조광 다이얼 모듈
  * 540mm 높이 타공 철제 전면 스크린: 좌·우 대칭 가로 슬롯 타공 패턴(실제 관통) + 상단 타원형 홀 2개
  * 190mm 깊이 상단 오버행 조명 선반 + 하부 매립 LED 바
- 출력:
  * public/models/furniture/hanssem-screen-desk-1400.glb
  * public/thumbnails/hanssem-screen-desk-1400.png (160x160 투명 배경)

실행:
  blender --background --python blender/build_hanssem_screen_desk.py -- --preview-dir <dir>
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


def make_mat(
    name,
    hex_rgb,
    roughness=0.45,
    metallic=0.0,
    coat=0.0,
    coat_roughness=0.25,
    emission_hex=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_rgb)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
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
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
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
    return obj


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


def build_perforated_back_screen(
    w_mm, h_mm, thick_mm, y_center_mm, z_bottom_mm, mat
):
    """
    Creates the signature Hanssem Screen Desk perforated metal back panel
    with REAL through-slots on left & right banks + 2 top oval cutouts.
    """
    panel = add_box(
        "BackScreen_Base",
        w_mm,
        thick_mm,
        h_mm,
        0.0,
        y_center_mm,
        z_bottom_mm + h_mm * 0.5,
        mat,
        bevel_mm=0.0,
    )

    cutters = []
    cutter_depth = thick_mm + 24.0

    # Symmetric left & right horizontal slot banks (9 rows matching screenshot)
    rows = 9
    z_start = z_bottom_mm + 52.0
    z_step = 48.0
    slot_h = 9.0

    for side in (-1.0, 1.0):
        bank_center_x = side * 435.0  # Left bank ~[-590..-280], Right bank ~[+280..+590]
        for r in range(rows):
            cz = z_start + r * z_step
            if r % 2 == 0:
                # 2 wider slots + 1 short center slot
                pattern = [(-102.0, 92.0), (0.0, 62.0), (102.0, 92.0)]
            else:
                # Staggered 3 slots
                pattern = [(-112.0, 68.0), (-18.0, 82.0), (88.0, 96.0)]
            for dx, sw in pattern:
                cx = bank_center_x + side * dx
                cutters.append(
                    add_box(
                        f"Slot_{side}_{r}_{dx}",
                        sw,
                        cutter_depth,
                        slot_h,
                        cx,
                        y_center_mm,
                        cz,
                        mat,
                    )
                )

        # Top oval/pill slot near top-left & top-right corners (just below visor)
        cutters.append(
            add_box(
                f"TopOval_{side}",
                56.0,
                cutter_depth,
                16.0,
                side * 525.0,
                y_center_mm,
                z_bottom_mm + h_mm - 36.0,
                mat,
            )
        )

    cutter_joined = join_objects(cutters, "_SlotCutters")

    bpy.ops.object.select_all(action="DESELECT")
    panel.select_set(True)
    bpy.context.view_layer.objects.active = panel
    bmod = panel.modifiers.new(name="SlotCut", type="BOOLEAN")
    bmod.operation = "DIFFERENCE"
    bmod.solver = "FAST" if "FAST" in [i.identifier for i in bmod.bl_rna.properties["solver"].enum_items] else "EXACT"
    bmod.object = cutter_joined
    bpy.ops.object.modifier_apply(modifier=bmod.name)

    # Remove cutter mesh
    bpy.data.objects.remove(cutter_joined, do_unlink=True)
    return panel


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


def render_studio_image(out_png_path, res_x, res_y, transparent, cam_loc, target_loc, ortho=False):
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
        bg.inputs[0].default_value = (0.94, 0.94, 0.94, 1.0)
        bg.inputs[1].default_value = 0.92

    temp_objs = []
    if not transparent:
        bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, -0.001))
        floor = bpy.context.active_object
        floor.name = "_PreviewFloor"
        floor.data.materials.append(make_mat("_FloorMat", "#eeece8", roughness=0.88, metallic=0.0))
        temp_objs.append(floor)

    lights = [
        ("KeyLight", (2.2, -2.8, 3.0), 260.0, 2.8),
        ("FillLight", (-2.6, -2.0, 2.0), 140.0, 3.2),
        ("RimLight", (0.5, 2.6, 2.5), 140.0, 2.6),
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
    if ortho:
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = 2.05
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


def build_hanssem_screen_desk_1400(preview_dir=None):
    print("\n=== Building Hanssem JOY-A Screen Desk 140 (1395 x 795 x 1409 mm) ===")
    clear_scene()

    # Palette matching screenshot (clean warm off-white / matte white powder-coated steel)
    wood_white = make_mat("Desk_White_Matte", "#f1efe9", roughness=0.42, metallic=0.0)
    steel_white = make_mat("Steel_White_Powder", "#eceae4", roughness=0.36, metallic=0.14)
    recess_gray = make_mat("Recess_Shadow", "#d5d2cb", roughness=0.62, metallic=0.0)
    outlet_white = make_mat("Outlet_Face", "#f6f5f2", roughness=0.32, metallic=0.02)
    hardware_silver = make_mat("Hardware_Silver", "#b8bec8", roughness=0.28, metallic=0.82)
    dark_pin = make_mat("Dark_Pin", "#282c34", roughness=0.45, metallic=0.1)
    glide_gray = make_mat("Foot_Glide", "#b5b2ab", roughness=0.72, metallic=0.0)
    led_warm = make_mat(
        "LED_Warm_Bar",
        "#fffaf0",
        roughness=0.2,
        metallic=0.0,
        emission_hex="#fff4d8",
        emission_strength=1.2,
    )

    # Exact dimensions (mm), Front = -Y, Back = +Y, Floor = Z=0
    W = 1395.0
    D = 795.0
    H = 1409.0
    DESK_H = 720.0
    TOP_T = 24.0
    RISER_H = 125.0      # Z = 720 .. 845
    RISER_D = 230.0      # Y = +167.5 .. +397.5
    SCREEN_H = 540.0     # Z = 845 .. 1385
    VISOR_D = 190.0      # Y = +207.5 .. +397.5
    VISOR_T = 24.0       # Z = 1385 .. 1409

    HALF_W = W * 0.5     # 697.5
    HALF_D = D * 0.5     # 397.5
    Y_BACK = HALF_D      # +397.5
    Y_FRONT = -HALF_D    # -397.5

    objs = []

    # ------------------------------------------------------------------
    # 1) 4 Slim Square Steel Legs + Leveling Glides + Under-desk Apron
    # ------------------------------------------------------------------
    leg_sz = 30.0
    glide_h = 6.0
    leg_h = DESK_H - TOP_T - glide_h  # 690mm
    leg_x = HALF_W - leg_sz * 0.5 - 6.0
    leg_y_front = Y_FRONT + leg_sz * 0.5 + 10.0
    leg_y_back = Y_BACK - leg_sz * 0.5 - 10.0

    for sx, lx in (("L", -leg_x), ("R", leg_x)):
        for sy, ly in (("F", leg_y_front), ("B", leg_y_back)):
            objs.append(
                add_box(
                    f"Leg_{sx}{sy}",
                    leg_sz,
                    leg_sz,
                    leg_h,
                    lx,
                    ly,
                    glide_h + leg_h * 0.5,
                    steel_white,
                    bevel_mm=1.5,
                )
            )
            objs.append(
                add_box(
                    f"Glide_{sx}{sy}",
                    leg_sz - 2.0,
                    leg_sz - 2.0,
                    glide_h,
                    lx,
                    ly,
                    glide_h * 0.5,
                    glide_gray,
                    bevel_mm=1.0,
                )
            )

    # Perimeter steel apron rails right under desktop (Z = 662 .. 696)
    rail_h = 34.0
    rail_t = 24.0
    rail_z = DESK_H - TOP_T - rail_h * 0.5
    objs.append(
        add_box("Apron_Front", leg_x * 2 - leg_sz, rail_t, rail_h, 0.0, leg_y_front, rail_z, steel_white, bevel_mm=1.0)
    )
    objs.append(
        add_box("Apron_Back", leg_x * 2 - leg_sz, rail_t, rail_h, 0.0, leg_y_back, rail_z, steel_white, bevel_mm=1.0)
    )
    for sx, lx in (("L", -leg_x), ("R", leg_x)):
        objs.append(
            add_box(
                f"Apron_Side_{sx}",
                rail_t,
                (leg_y_back - leg_y_front) - leg_sz,
                rail_h,
                lx,
                (leg_y_front + leg_y_back) * 0.5,
                rail_z,
                steel_white,
                bevel_mm=1.0,
            )
        )

    # Under-desk Rear Cable / Power-Strip Tray (visible under rear center in screenshot)
    tray_w = 540.0
    tray_d = 115.0
    tray_h = 92.0
    tray_y = 145.0
    tray_z_bot = DESK_H - TOP_T - tray_h
    objs.append(add_box("CableTray_Bottom", tray_w, tray_d, 8.0, 0.0, tray_y, tray_z_bot + 4.0, steel_white, bevel_mm=1.0))
    objs.append(add_box("CableTray_Front", tray_w, 8.0, tray_h, 0.0, tray_y - tray_d * 0.5 + 4.0, tray_z_bot + tray_h * 0.5, steel_white, bevel_mm=1.0))
    objs.append(add_box("CableTray_Back", tray_w, 8.0, tray_h, 0.0, tray_y + tray_d * 0.5 - 4.0, tray_z_bot + tray_h * 0.5, steel_white, bevel_mm=1.0))
    for sx in (-1.0, 1.0):
        objs.append(
            add_box(
                f"CableTray_Side_{sx}",
                8.0,
                tray_d,
                tray_h,
                sx * (tray_w * 0.5 - 4.0),
                tray_y,
                tray_z_bot + tray_h * 0.5,
                steel_white,
                bevel_mm=1.0,
            )
        )

    # ------------------------------------------------------------------
    # 2) Desktop (1395 x 795 x 24 mm, top at Z=720mm)
    # ------------------------------------------------------------------
    objs.append(
        add_box(
            "Desktop",
            W,
            D,
            TOP_T,
            0.0,
            0.0,
            DESK_H - TOP_T * 0.5,
            wood_white,
            bevel_mm=2.0,
        )
    )

    # ------------------------------------------------------------------
    # 3) Lower Riser / Monitor Shelf Unit (Z = 720 .. 845, depth 230mm)
    # ------------------------------------------------------------------
    riser_y_center = Y_BACK - RISER_D * 0.5  # +282.5
    riser_y_front = Y_BACK - RISER_D         # +167.5
    riser_top_t = 20.0
    riser_inner_h = RISER_H - riser_top_t    # 105mm
    riser_inner_z = DESK_H + riser_inner_h * 0.5
    side_t = 18.0

    # Riser top shelf slab
    objs.append(
        add_box(
            "Riser_TopShelf",
            W,
            RISER_D,
            riser_top_t,
            0.0,
            riser_y_center,
            DESK_H + RISER_H - riser_top_t * 0.5,
            wood_white,
            bevel_mm=1.5,
        )
    )
    # Riser rear wall
    objs.append(
        add_box(
            "Riser_Back",
            W - side_t * 2,
            14.0,
            riser_inner_h,
            0.0,
            Y_BACK - 7.0,
            riser_inner_z,
            wood_white,
        )
    )
    # Outer left & right side walls of riser
    for sx, lx in (("L", -HALF_W + side_t * 0.5), ("R", HALF_W - side_t * 0.5)):
        objs.append(
            add_box(
                f"Riser_Side_{sx}",
                side_t,
                RISER_D,
                riser_inner_h,
                lx,
                riser_y_center,
                riser_inner_z,
                wood_white,
                bevel_mm=1.0,
            )
        )

    # Inner vertical dividers:
    # Center open bay width = 935mm (X = -467.5 .. +467.5), Left drawer = 194mm, Right power bay = 194mm
    div_x = 467.5 + side_t * 0.5  # 476.5
    for sx, dx in (("L", -div_x), ("R", div_x)):
        objs.append(
            add_box(
                f"Riser_Divider_{sx}",
                side_t,
                RISER_D - 14.0,
                riser_inner_h,
                dx,
                riser_y_center - 7.0,
                riser_inner_z,
                wood_white,
                bevel_mm=1.0,
            )
        )

    # 3A) Left Mini Pull-out Drawer (with recessed top-center finger pull cutout)
    drawer_x = -(HALF_W - side_t + (div_x - side_t * 0.5)) * 0.5  # ~-573.5
    drawer_w = (HALF_W - side_t) - (div_x + side_t * 0.5) - 4.0   # ~190mm
    drawer_h = riser_inner_h - 4.0                                # 101mm
    drawer_y = riser_y_front + 12.0
    # Main drawer face (lower 78mm)
    objs.append(
        add_box(
            "MiniDrawer_FaceLower",
            drawer_w,
            18.0,
            drawer_h - 22.0,
            drawer_x,
            drawer_y,
            DESK_H + 2.0 + (drawer_h - 22.0) * 0.5,
            wood_white,
            bevel_mm=1.2,
        )
    )
    # Upper-left & upper-right tabs flanking the finger-pull notch
    notch_w = 68.0
    tab_w = (drawer_w - notch_w) * 0.5
    for side in (-1.0, 1.0):
        objs.append(
            add_box(
                f"MiniDrawer_TopTab_{side}",
                tab_w,
                18.0,
                22.0,
                drawer_x + side * (notch_w * 0.5 + tab_w * 0.5),
                drawer_y,
                DESK_H + 2.0 + drawer_h - 11.0,
                wood_white,
                bevel_mm=1.0,
            )
        )
    # Shadowed recessed backing behind the finger-pull notch
    objs.append(
        add_box(
            "MiniDrawer_NotchBack",
            notch_w + 4.0,
            14.0,
            24.0,
            drawer_x,
            drawer_y + 14.0,
            DESK_H + 2.0 + drawer_h - 12.0,
            recess_gray,
        )
    )

    # 3B) Right Power / USB / LED Dimmer Module
    pwr_x = -drawer_x  # ~+573.5
    pwr_w = drawer_w + 4.0
    pwr_face_y = riser_y_front + 14.0
    # Recessed faceplate housing
    objs.append(
        add_box(
            "PowerBay_Panel",
            pwr_w,
            16.0,
            riser_inner_h,
            pwr_x,
            pwr_face_y,
            riser_inner_z,
            outlet_white,
            bevel_mm=1.0,
        )
    )
    # Trim border frame around the electrical outlet strip
    strip_w = 166.0
    strip_h = 62.0
    objs.append(
        add_box(
            "Outlet_Bezel",
            strip_w,
            6.0,
            strip_h,
            pwr_x,
            pwr_face_y - 9.0,
            riser_inner_z,
            outlet_white,
            bevel_mm=1.5,
        )
    )
    # Left: 220V Grounded Schuko AC Outlet
    ac_x = pwr_x - 50.0
    objs.append(
        add_cylinder(
            "AC_Socket_Ring",
            20.0,
            5.0,
            ac_x,
            pwr_face_y - 12.0,
            riser_inner_z,
            recess_gray,
            verts=28,
            rot_xyz_deg=(90.0, 0.0, 0.0),
        )
    )
    for pin_dx in (-9.5, 9.5):
        objs.append(
            add_cylinder(
                f"AC_Pin_{pin_dx}",
                2.8,
                6.0,
                ac_x + pin_dx,
                pwr_face_y - 12.5,
                riser_inner_z,
                dark_pin,
                verts=12,
                rot_xyz_deg=(90.0, 0.0, 0.0),
            )
        )
    for clip_dz in (-16.0, 16.0):
        objs.append(
            add_box(
                f"AC_GroundClip_{clip_dz}",
                5.0,
                5.0,
                4.0,
                ac_x,
                pwr_face_y - 12.5,
                riser_inner_z + clip_dz,
                hardware_silver,
            )
        )
    # Center: Dual USB Charging Ports (USB-A + USB-C)
    usb_x = pwr_x + 2.0
    objs.append(add_box("USB_Port_A", 14.0, 5.0, 7.0, usb_x - 10.0, pwr_face_y - 12.5, riser_inner_z, dark_pin))
    objs.append(add_box("USB_Port_C", 10.0, 5.0, 5.0, usb_x + 12.0, pwr_face_y - 12.5, riser_inner_z, dark_pin))
    # Right: Rotary LED Dimmer Dial Knob
    dial_x = pwr_x + 54.0
    objs.append(
        add_cylinder(
            "Dimmer_Base",
            17.0,
            6.0,
            dial_x,
            pwr_face_y - 12.0,
            riser_inner_z,
            recess_gray,
            verts=24,
            rot_xyz_deg=(90.0, 0.0, 0.0),
        )
    )
    objs.append(
        add_cylinder(
            "Dimmer_Knob",
            13.5,
            14.0,
            dial_x,
            pwr_face_y - 18.0,
            riser_inner_z,
            outlet_white,
            verts=24,
            rot_xyz_deg=(90.0, 0.0, 0.0),
        )
    )

    # ------------------------------------------------------------------
    # 4) Perforated Metal Back Screen (Z = 845 .. 1385, height 540mm)
    # ------------------------------------------------------------------
    screen_z_bot = DESK_H + RISER_H  # 845.0
    screen_y = Y_BACK - 10.0         # +387.5
    screen_panel = build_perforated_back_screen(
        W - 36.0, SCREEN_H, 16.0, screen_y, screen_z_bot, steel_white
    )
    objs.append(screen_panel)

    # Left & Right Vertical Frame Columns supporting the screen & top visor
    col_d = 42.0
    for sx, cx in (("L", -HALF_W + 9.0), ("R", HALF_W - 9.0)):
        objs.append(
            add_box(
                f"Screen_SideCol_{sx}",
                18.0,
                col_d,
                SCREEN_H,
                cx,
                Y_BACK - col_d * 0.5,
                screen_z_bot + SCREEN_H * 0.5,
                steel_white,
                bevel_mm=1.2,
            )
        )

    # ------------------------------------------------------------------
    # 5) Top Overhanging Visor / LED Light Shelf (Z = 1385 .. 1409, depth 190mm)
    # ------------------------------------------------------------------
    visor_y_center = Y_BACK - VISOR_D * 0.5  # +302.5
    objs.append(
        add_box(
            "Top_Visor_Shelf",
            W,
            VISOR_D,
            VISOR_T,
            0.0,
            visor_y_center,
            H - VISOR_T * 0.5,
            wood_white,
            bevel_mm=2.5,
        )
    )
    # Recessed LED Light Bar Strip underneath the top visor
    objs.append(
        add_box(
            "Top_LED_Bar",
            W - 220.0,
            26.0,
            6.0,
            0.0,
            visor_y_center - 12.0,
            H - VISOR_T - 2.0,
            led_warm,
            bevel_mm=1.0,
        )
    )

    # Join into single clean mesh & normalize to exact 1395 x 795 x 1409 mm
    desk_mesh = join_objects(objs, "Hanssem_Screen_Desk_1400")
    normalize_objects_to_exact_bbox([desk_mesh], 1395, 795, 1409)

    # Export GLB
    export_glb("public/models/furniture/hanssem-screen-desk-1400.glb")

    # Render 160x160 transparent catalog thumbnail
    thumb_path = os.path.join(PROJECT_ROOT, "public", "thumbnails", "hanssem-screen-desk-1400.png")
    render_studio_image(
        thumb_path,
        res_x=160,
        res_y=160,
        transparent=True,
        cam_loc=(1.75, -2.15, 1.55),
        target_loc=(0.0, 0.0, 0.68),
        ortho=True,
    )

    # Render high-res preview image if requested
    if preview_dir:
        render_studio_image(
            os.path.join(preview_dir, "preview_hanssem_screen_desk_1400.png"),
            res_x=960,
            res_y=760,
            transparent=False,
            cam_loc=(-1.55, -2.25, 1.25),
            target_loc=(0.0, 0.0, 0.68),
            ortho=False,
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
    build_hanssem_screen_desk_1400(preview_dir=pdir)
