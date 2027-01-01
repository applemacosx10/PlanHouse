"""
LG UltraGear Gaming Monitor 24-inch G4 Blender Asset Generator (bpy)
--------------------------------------------------------------------
- 공식 규격 (스탠드 포함): W=539mm (539.3mm) × D=220mm × H=410mm (높낮이 조절 346.9~426.9mm)
- 디자인 디테일 (정면·측면 실측 도면 반영):
  * 3면 초슬림 베젤 + 슬림 하단 베젤 (매트 다크 차콜/블랙)
  * 60.4cm(24형) 16:9 패널 + 측면 커브드 후면 하우징
  * 미니멀 플랫 스퀘어 메탈 베이스(220mm 깊이) + 둥근 하단 슬림 스탠드 기둥(케이블 홀 포함) + 수평 넥 브래킷
- 출력:
  * public/models/appliances/lg-monitor-24g4.glb
  * public/thumbnails/lg-monitor-24g4.png (160x160 투명 배경)

실행:
  blender --background --python blender/build_lg_monitor_24g4.py -- --preview-dir <dir>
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


def add_extruded_yz_profile(name, points_yz_mm, thickness_x_mm, x_center_mm, mat, bevel_mm=2.0, bevel_segs=2):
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
        bg.inputs[0].default_value = (0.95, 0.96, 0.98, 1.0)
        bg.inputs[1].default_value = 0.95

    temp_objs = []
    if not transparent:
        bpy.ops.mesh.primitive_plane_add(size=6.0, location=(0, 0, -0.001))
        floor = bpy.context.active_object
        floor.name = "_PreviewFloor"
        floor.data.materials.append(make_mat("_FloorMat", "#eceae6", roughness=0.85, metallic=0.0))
        temp_objs.append(floor)

    lights = [
        ("KeyLight", (1.2, -1.5, 1.5), 140.0, 1.8),
        ("FillLight", (-1.4, -1.2, 1.1), 85.0, 2.0),
        ("RimLight", (0.4, 1.5, 1.3), 90.0, 1.8),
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
        cam_data.ortho_scale = 0.72
    else:
        cam_data.type = "PERSP"
        cam_data.lens = 50.0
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


def build_lg_monitor_24g4(preview_dir=None):
    print("\n=== Building LG UltraGear Gaming Monitor 24-inch G4 (539 x 220 x 410 mm) ===")
    clear_scene()

    bezel_mat = make_mat("UG_Bezel", "#1a1d22", roughness=0.40, metallic=0.14)
    back_mat = make_mat("UG_Back", "#23262e", roughness=0.48, metallic=0.10)
    screen_mat = make_mat("UG_Screen", "#101318", roughness=0.16, metallic=0.06, coat=0.35, coat_roughness=0.14)
    stand_mat = make_mat("UG_Stand", "#272a32", roughness=0.36, metallic=0.42)
    base_mat = make_mat("UG_Base", "#30343d", roughness=0.32, metallic=0.52)
    accent_mat = make_mat("UG_Accent_Slot", "#14161a", roughness=0.65, metallic=0.05)
    logo_mat = make_mat("UG_Logo_Silver", "#8e96a2", roughness=0.28, metallic=0.80)

    # Exact dimensions (mm), Front = -Y, Back = +Y, Desk Surface = Z=0
    W = 539.0        # 539.3 mm
    D = 220.0        # Stand base depth
    H = 410.0        # Within 346.9 ~ 426.9 mm range
    PANEL_H = 322.0  # 23.8" (60.4cm) 16:9 panel + slim bezels
    PANEL_BOT = H - PANEL_H  # 88 mm clearance above desk

    objs = []

    # 1) Minimal Flat Square Metal Base (depth = 220mm, width = 185mm, thickness = 5mm)
    base_h = 5.0
    objs.append(
        add_box("Stand_Base", 185.0, D, base_h, 0.0, 0.0, base_h * 0.5, base_mat, bevel_mm=1.0)
    )

    # 2) Slim Vertical Stand Pillar (rear of base, rounded bottom heel + cable pass-through recess)
    pillar_y = D * 0.5 - 32.0  # +78 mm
    pillar_h = 178.0
    objs.append(
        add_box(
            "Stand_Pillar",
            44.0,
            34.0,
            pillar_h,
            0.0,
            pillar_y,
            base_h + pillar_h * 0.5,
            stand_mat,
            bevel_mm=3.5,
            bevel_segs=3,
        )
    )
    # Subtle cable slot indent on front of pillar
    objs.append(
        add_box("Pillar_CableSlot", 14.0, 6.0, 26.0, 0.0, pillar_y - 16.0, base_h + 44.0, accent_mat, bevel_mm=1.0)
    )

    # 3) Horizontal Neck Bracket
    neck_z = PANEL_BOT + 54.0  # 142 mm
    panel_front_y = -24.0
    neck_y_back = pillar_y - 14.0
    neck_y_front = panel_front_y + 30.0
    neck_d = neck_y_back - neck_y_front
    objs.append(
        add_box(
            "Stand_Neck",
            48.0,
            neck_d,
            22.0,
            0.0,
            (neck_y_back + neck_y_front) * 0.5,
            neck_z,
            stand_mat,
            bevel_mm=1.8,
        )
    )
    objs.append(
        add_box("VESA_Plate", 82.0, 10.0, 82.0, 0.0, panel_front_y + 36.0, neck_z + 12.0, stand_mat, bevel_mm=1.8)
    )

    # 4) Sculpted Curved Rear Housing (matching side profile in screenshot)
    back_profile_yz = [
        (panel_front_y + 7.0, H - 3.0),
        (panel_front_y + 13.0, H - 4.0),
        (panel_front_y + 24.0, H - 46.0),
        (panel_front_y + 35.0, H - 118.0),
        (panel_front_y + 38.0, PANEL_BOT + 66.0),
        (panel_front_y + 36.0, PANEL_BOT + 10.0),
        (panel_front_y + 9.0, PANEL_BOT + 3.0),
        (panel_front_y + 7.0, PANEL_BOT + 3.0),
    ]
    objs.append(
        add_extruded_yz_profile(
            "Monitor_Rear_Housing",
            back_profile_yz,
            thickness_x_mm=W - 7.0,
            x_center_mm=0.0,
            mat=back_mat,
            bevel_mm=2.5,
            bevel_segs=2,
        )
    )

    # 5) 3-Side Ultra-Slim Bezel + Slim Bottom Chin
    bezel = 3.5
    chin = 12.5
    frame_d = 9.0
    frame_y = panel_front_y + frame_d * 0.5
    objs.append(add_box("Bezel_Top", W, frame_d, bezel, 0.0, frame_y, H - bezel * 0.5, bezel_mat, bevel_mm=0.7))
    objs.append(add_box("Bezel_Bottom", W, frame_d, chin, 0.0, frame_y, PANEL_BOT + chin * 0.5, bezel_mat, bevel_mm=0.7))
    objs.append(add_box("Bezel_Left", bezel, frame_d, PANEL_H, -W * 0.5 + bezel * 0.5, frame_y, PANEL_BOT + PANEL_H * 0.5, bezel_mat, bevel_mm=0.7))
    objs.append(add_box("Bezel_Right", bezel, frame_d, PANEL_H, W * 0.5 - bezel * 0.5, frame_y, PANEL_BOT + PANEL_H * 0.5, bezel_mat, bevel_mm=0.7))

    # 24" 16:9 Anti-Glare Gaming Display Panel (-Y Front)
    scr_h = PANEL_H - bezel - chin
    objs.append(
        add_box(
            "Display_Panel",
            W - bezel * 2.0,
            4.0,
            scr_h,
            0.0,
            panel_front_y + 2.2,
            PANEL_BOT + chin + scr_h * 0.5,
            screen_mat,
        )
    )

    # Subtle bottom bezel logo mark
    objs.append(
        add_box("Logo_Mark", 24.0, 2.0, 4.0, 0.0, panel_front_y - 0.3, PANEL_BOT + chin * 0.5, logo_mat)
    )

    mon_mesh = join_objects(objs, "LG_UltraGear_24G4")
    normalize_objects_to_exact_bbox([mon_mesh], 539, 220, 410)

    export_glb("public/models/appliances/lg-monitor-24g4.glb")

    thumb_path = os.path.join(PROJECT_ROOT, "public", "thumbnails", "lg-monitor-24g4.png")
    render_studio_image(
        thumb_path,
        res_x=160,
        res_y=160,
        transparent=True,
        cam_loc=(0.66, -0.92, 0.42),
        target_loc=(0.0, 0.0, 0.20),
        ortho=True,
    )

    if preview_dir:
        render_studio_image(
            os.path.join(preview_dir, "preview_lg_monitor_24g4.png"),
            res_x=880,
            res_y=640,
            transparent=False,
            cam_loc=(0.64, -0.88, 0.39),
            target_loc=(0.0, 0.0, 0.20),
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
    build_lg_monitor_24g4(preview_dir=pdir)
