"""
55-inch TV + Rolling Mobile Stand (이동식 거치대 결합형 55인치 TV · Ø500 원형 스탠드)
Blender Asset Generator (bpy)
-----------------------------------------------------------------------------------
- 전체 실측 규격: W=1,230mm × D=500mm × H=1,440mm (바닥 거치)
- 55인치 TV (1,230 × 35 × 710 mm):
  * 3면 초슬림 블랙 베젤 + 4K 글래스 패널 + 후면 다크 차콜 본체
- 이동식 스탠드 (도면 실측 반영):
  * 하부 원형 베이스 Ø500mm × H 82mm (하부 저상형 캐스터 바퀴 5개 포함)
  * 중앙 원형 스틸 폴 Ø60mm (후면 케이블 정리 홀 + 높이조절 단차 칼라)
  * 중간 원형 액세서리 선반 Ø300mm
  * VESA 마운트 브래킷 (가로바 664mm × 2, 세로암 440mm × 2, 중심 높이 1,085mm)
  * 후면 멀티탭/셋톱박스 수납 바스켓 (화이트 라운드 박스)
- 출력:
  * public/models/appliances/mobile-tv-55.glb
  * public/thumbnails/mobile-tv-55.png (160x160 투명 배경)

실행:
  blender --background --python blender/build_mobile_tv_55.py -- --preview-dir <dir>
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


def add_cylinder(
    name,
    radius_mm,
    depth_mm,
    x_mm,
    y_mm,
    z_mm,
    mat,
    verts=48,
    bevel_mm=0.0,
    bevel_segs=2,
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

    if bevel_mm > 0.0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(30.0)
        apply_modifiers(obj)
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
        bg.inputs[0].default_value = (0.95, 0.96, 0.97, 1.0)
        bg.inputs[1].default_value = 0.92

    temp_objs = []
    if not transparent:
        bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, -0.001))
        floor = bpy.context.active_object
        floor.name = "_PreviewFloor"
        floor.data.materials.append(make_mat("_FloorMat", "#ece9e4", roughness=0.86, metallic=0.0))
        temp_objs.append(floor)

    lights = [
        ("KeyLight", (2.0, -2.5, 2.8), 240.0, 2.6),
        ("FillLight", (-2.4, -1.8, 2.0), 130.0, 3.0),
        ("RimLight", (0.8, 2.6, 2.4), 150.0, 2.4),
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
        cam_data.ortho_scale = 1.92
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


def build_mobile_tv_55(preview_dir=None):
    print("\n=== Building 55-inch TV + Rolling Mobile Stand (1230 x 500 x 1440 mm) ===")
    clear_scene()

    # Materials
    stand_white = make_mat("Stand_White_Steel", "#efede8", roughness=0.34, metallic=0.14)
    bracket_white = make_mat("Bracket_White", "#e6e4de", roughness=0.38, metallic=0.22)
    caster_black = make_mat("Caster_Black", "#1e2126", roughness=0.55, metallic=0.15)
    slot_gray = make_mat("Cable_Slot_Gray", "#9a9da3", roughness=0.5, metallic=0.2)
    tv_bezel = make_mat("TV_Bezel_Black", "#181b20", roughness=0.36, metallic=0.25)
    tv_back = make_mat("TV_Back_Charcoal", "#202329", roughness=0.54, metallic=0.08)
    tv_screen = make_mat("TV_Screen_4K", "#0d1118", roughness=0.09, metallic=0.10, coat=0.55, coat_roughness=0.08)
    tv_logo = make_mat("TV_Logo_Silver", "#94a3b8", roughness=0.25, metallic=0.82)

    # Dimensions (mm), Front = -Y, Back = +Y, Floor = Z=0
    TV_W = 1230.0
    TV_H = 710.0
    TV_D = 36.0
    BASE_DIA = 500.0
    BASE_H = 82.0       # Floor to top of circular base (includes casters)
    CASTER_H = 26.0
    BASE_DISC_H = BASE_H - CASTER_H  # 56mm
    POLE_DIA = 60.0
    POLE_Y = 75.0       # Pole slightly toward rear (+Y) of Ø500 base
    VESA_CENTER_Z = 1085.0  # Standard mid-high setting (915/1000/1085/1170)
    TV_CENTER_Z = VESA_CENTER_Z  # Top of TV = 1085 + 355 = 1440mm

    objs = []

    # ------------------------------------------------------------------
    # 1) Circular Weighted Rolling Base (Ø500mm, height 82mm) + 5 Casters
    # ------------------------------------------------------------------
    objs.append(
        add_cylinder(
            "Base_Disc",
            BASE_DIA * 0.5,
            BASE_DISC_H,
            0.0,
            0.0,
            CASTER_H + BASE_DISC_H * 0.5,
            stand_white,
            verts=64,
            bevel_mm=10.0,
            bevel_segs=4,
        )
    )
    # 5 low-profile black caster wheels hidden around perimeter underneath
    for i in range(5):
        ang = math.radians(i * 72.0 + 18.0)
        cx = math.cos(ang) * 195.0
        cy = math.sin(ang) * 195.0
        objs.append(
            add_cylinder(
                f"Caster_{i}",
                16.0,
                16.0,
                cx,
                cy,
                16.0,
                caster_black,
                verts=20,
                rot_xyz_deg=(0.0, 90.0, math.degrees(ang)),
            )
        )

    # ------------------------------------------------------------------
    # 2) Vertical Cylindrical Pole (Ø60mm) + Collar + Rear Cable Slots
    # ------------------------------------------------------------------
    lower_pole_h = 560.0
    upper_pole_h = (VESA_CENTER_Z + 110.0) - (BASE_H + lower_pole_h)
    objs.append(
        add_cylinder(
            "Pole_Lower",
            POLE_DIA * 0.5,
            lower_pole_h,
            0.0,
            POLE_Y,
            BASE_H + lower_pole_h * 0.5,
            stand_white,
            verts=36,
        )
    )
    # Subtle telescopic collar ring
    objs.append(
        add_cylinder(
            "Pole_Collar",
            POLE_DIA * 0.5 + 3.0,
            24.0,
            0.0,
            POLE_Y,
            BASE_H + lower_pole_h,
            bracket_white,
            verts=36,
            bevel_mm=2.0,
        )
    )
    objs.append(
        add_cylinder(
            "Pole_Upper",
            POLE_DIA * 0.5 - 2.0,
            upper_pole_h,
            0.0,
            POLE_Y,
            BASE_H + lower_pole_h + upper_pole_h * 0.5,
            stand_white,
            verts=36,
        )
    )
    # Rear cable management grommets on pole (+Y back face)
    for gz in (160.0, 740.0, 980.0):
        objs.append(add_box(f"CableSlot_{gz}", 18.0, 6.0, 42.0, 0.0, POLE_Y + POLE_DIA * 0.5 - 1.0, gz, slot_gray, bevel_mm=1.5))

    # ------------------------------------------------------------------
    # 3) Mid Circular Accessory Shelf (Ø300mm, height ~440mm, forward of pole)
    # ------------------------------------------------------------------
    shelf_z = 440.0
    shelf_y = POLE_Y - 95.0
    objs.append(
        add_cylinder(
            "Mid_Shelf",
            150.0,
            14.0,
            0.0,
            shelf_y,
            shelf_z,
            stand_white,
            verts=48,
            bevel_mm=2.5,
        )
    )
    # Clamp collar holding shelf to pole
    objs.append(
        add_cylinder(
            "Mid_Shelf_Clamp",
            POLE_DIA * 0.5 + 6.0,
            34.0,
            0.0,
            POLE_Y,
            shelf_z - 12.0,
            bracket_white,
            verts=32,
            bevel_mm=2.0,
        )
    )

    # ------------------------------------------------------------------
    # 4) VESA Mount Assembly (664mm wide bars, 440mm vertical arms) + Rear Storage Basket
    # ------------------------------------------------------------------
    vesa_y = POLE_Y - POLE_DIA * 0.5 - 18.0  # Just in front (-Y) of pole
    # Center mount head box
    objs.append(
        add_box("VESA_CenterHead", 145.0, 46.0, 170.0, 0.0, POLE_Y - 18.0, VESA_CENTER_Z, bracket_white, bevel_mm=3.0)
    )
    # Two horizontal VESA rail bars (664mm wide, 145mm vertical spacing)
    for dz in (-72.5, 72.5):
        objs.append(
            add_box(f"VESA_HBar_{dz}", 664.0, 14.0, 32.0, 0.0, vesa_y, VESA_CENTER_Z + dz, bracket_white, bevel_mm=1.5)
        )
    # Two vertical VESA mounting arms (440mm tall, spaced 400mm apart)
    for sx in (-200.0, 200.0):
        objs.append(
            add_box(
                f"VESA_VArm_{sx}",
                30.0,
                16.0,
                440.0,
                sx,
                vesa_y - 12.0,
                VESA_CENTER_Z,
                bracket_white,
                bevel_mm=1.5,
            )
        )

    # Rear Power-Strip / Set-Top Storage Basket (mounted behind center head, +Y side)
    basket_w = 340.0
    basket_d = 115.0
    basket_h = 110.0
    basket_y = POLE_Y + POLE_DIA * 0.5 + basket_d * 0.5 - 8.0
    basket_z = VESA_CENTER_Z + 55.0
    wall_t = 8.0
    objs.append(add_box("Basket_Bottom", basket_w, basket_d, wall_t, 0.0, basket_y, basket_z - basket_h * 0.5 + wall_t * 0.5, stand_white, bevel_mm=2.0))
    objs.append(add_box("Basket_Back", basket_w, wall_t, basket_h, 0.0, basket_y + basket_d * 0.5 - wall_t * 0.5, basket_z, stand_white, bevel_mm=2.0))
    objs.append(add_box("Basket_Front", basket_w, wall_t, basket_h, 0.0, basket_y - basket_d * 0.5 + wall_t * 0.5, basket_z, stand_white, bevel_mm=2.0))
    for sx in (-1.0, 1.0):
        objs.append(
            add_box(
                f"Basket_Side_{sx}",
                wall_t,
                basket_d,
                basket_h,
                sx * (basket_w * 0.5 - wall_t * 0.5),
                basket_y,
                basket_z,
                stand_white,
                bevel_mm=2.0,
            )
        )

    # ------------------------------------------------------------------
    # 5) 55-inch Ultra-Slim 4K TV (1230 x 36 x 710 mm, mounted in front of VESA arms)
    # ------------------------------------------------------------------
    tv_back_y = vesa_y - 22.0          # Rear face of TV right against VESA vertical arms
    tv_front_y = tv_back_y - TV_D      # Front glass face (-Y)
    tv_mid_y = (tv_back_y + tv_front_y) * 0.5

    # Rear TV chassis (slightly stepped like modern 55" TV back in photo 1)
    objs.append(
        add_box("TV_Rear_Main", TV_W - 8.0, TV_D - 8.0, TV_H - 8.0, 0.0, tv_mid_y + 4.0, TV_CENTER_Z, tv_back, bevel_mm=2.5)
    )
    # Slightly thicker lower-center electronics housing on TV rear
    objs.append(
        add_box("TV_Rear_LowerBox", TV_W * 0.56, 12.0, TV_H * 0.48, 0.0, tv_back_y + 4.0, TV_CENTER_Z - 40.0, tv_back, bevel_mm=2.0)
    )

    # Ultra-slim 3-side bezel + thin bottom chin
    bezel = 5.0
    chin = 11.0
    frame_d = 10.0
    frame_y = tv_front_y + frame_d * 0.5
    objs.append(add_box("TV_Bezel_Top", TV_W, frame_d, bezel, 0.0, frame_y, TV_CENTER_Z + TV_H * 0.5 - bezel * 0.5, tv_bezel, bevel_mm=0.8))
    objs.append(add_box("TV_Bezel_Bot", TV_W, frame_d, chin, 0.0, frame_y, TV_CENTER_Z - TV_H * 0.5 + chin * 0.5, tv_bezel, bevel_mm=0.8))
    objs.append(add_box("TV_Bezel_Left", bezel, frame_d, TV_H, -TV_W * 0.5 + bezel * 0.5, frame_y, TV_CENTER_Z, tv_bezel, bevel_mm=0.8))
    objs.append(add_box("TV_Bezel_Right", bezel, frame_d, TV_H, TV_W * 0.5 - bezel * 0.5, frame_y, TV_CENTER_Z, tv_bezel, bevel_mm=0.8))

    # Glossy 55" 4K Display Panel (-Y Front)
    scr_h = TV_H - bezel - chin
    objs.append(
        add_box(
            "TV_Display_55",
            TV_W - bezel * 2.0,
            4.0,
            scr_h,
            0.0,
            tv_front_y + 2.2,
            TV_CENTER_Z + (chin - bezel) * 0.5,
            tv_screen,
        )
    )
    # Subtle bottom-center IR/logo bar
    objs.append(
        add_box("TV_Logo_Bar", 52.0, 2.0, 4.0, 0.0, tv_front_y - 0.3, TV_CENTER_Z - TV_H * 0.5 + chin * 0.5, tv_logo)
    )

    # Join & normalize to exact 1230 x 500 x 1440 mm
    tv_mesh = join_objects(objs, "Mobile_TV_55")
    normalize_objects_to_exact_bbox([tv_mesh], 1230, 500, 1440)

    export_glb("public/models/appliances/mobile-tv-55.glb")

    # 160x160 transparent catalog thumbnail
    thumb_path = os.path.join(PROJECT_ROOT, "public", "thumbnails", "mobile-tv-55.png")
    render_studio_image(
        thumb_path,
        res_x=160,
        res_y=160,
        transparent=True,
        cam_loc=(1.45, -2.05, 1.32),
        target_loc=(0.0, 0.0, 0.72),
        ortho=True,
    )

    if preview_dir:
        # Front 3/4 preview
        render_studio_image(
            os.path.join(preview_dir, "preview_mobile_tv_55_front.png"),
            res_x=880,
            res_y=720,
            transparent=False,
            cam_loc=(1.45, -2.15, 1.18),
            target_loc=(0.0, 0.0, 0.72),
            ortho=False,
        )
        # Rear 3/4 preview (shows VESA bracket, pole, shelf, and rear basket!)
        render_studio_image(
            os.path.join(preview_dir, "preview_mobile_tv_55_rear.png"),
            res_x=880,
            res_y=720,
            transparent=False,
            cam_loc=(-1.45, 2.15, 1.18),
            target_loc=(0.0, 0.0, 0.72),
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
    build_mobile_tv_55(preview_dir=pdir)
