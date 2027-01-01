"""
Hanssem Leather Sofas Blender Asset Generator (bpy)
---------------------------------------------------
1. 한샘 엠마 컴포트 천연가죽 소파 4인 (goods/799220)
   - 규격: 2680 × 950 × 890 mm
   - 출력: public/models/furniture/hanssem-emma-comfort-4p.glb
2. 한샘 MVME 트라움 라토 천연가죽 전동 리클라이너 소파 1인 (goods/958513)
   - 규격: 730 × 860 × 1170 mm
   - 출력: public/models/furniture/hanssem-traum-lato-1p.glb

실행:
  blender --background --python blender/build_hanssem_sofas.py
옵션 (프리뷰 렌더 포함):
  blender --background --python blender/build_hanssem_sofas.py -- --preview-dir <dir>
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


def make_mat(name, hex_rgb, roughness=0.48, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_rgb)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.35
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


def add_rounded_cushion(
    name,
    w_mm,
    d_mm,
    h_mm,
    x_mm,
    y_mm,
    z_mm,
    mat,
    bevel_mm=28.0,
    bevel_segs=4,
    subsurf=1,
    rot_xyz_deg=(0.0, 0.0, 0.0),
    dome_z_mm=0.0,
    dome_front_mm=0.0,
    center_seam_depth_mm=0.0,
):
    """Creates a realistic beveled + subdivided leather cushion with optional doming and center stitch crease."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(
        bm,
        vec=(w_mm * MM, d_mm * MM, h_mm * MM),
        verts=bm.verts,
    )
    # Subdivide edges slightly so doming / seams have geometry
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)

    hw = max(w_mm * MM * 0.5, 1e-5)
    hd = max(d_mm * MM * 0.5, 1e-5)
    hh = max(h_mm * MM * 0.5, 1e-5)

    for v in bm.verts:
        nx = v.co.x / hw  # -1..1
        ny = v.co.y / hd  # -1..1
        nz = v.co.z / hh  # -1..1

        # Gentle organic pillow puffiness
        puff_x = max(0.0, 1.0 - nx * nx)
        puff_y = max(0.0, 1.0 - ny * ny)
        puff_z = max(0.0, 1.0 - nz * nz)

        if dome_z_mm != 0.0 and nz > 0.2:
            v.co.z += (dome_z_mm * MM) * puff_x * puff_y * ((nz - 0.2) / 0.8)

        if dome_front_mm != 0.0 and ny < -0.2:
            v.co.y -= (dome_front_mm * MM) * puff_x * puff_z * ((-ny - 0.2) / 0.8)

        # Subtle vertical center stitch seam on top/front
        if center_seam_depth_mm > 0.0 and abs(nx) < 0.14:
            seam_factor = math.cos((nx / 0.14) * math.pi * 0.5)
            if nz > 0.3:
                v.co.z -= (center_seam_depth_mm * MM) * seam_factor * puff_y
            if ny < -0.3:
                v.co.y += (center_seam_depth_mm * MM) * seam_factor * puff_z

    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_mm * MM, y_mm * MM, z_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)
    obj.data.materials.append(mat)

    if bevel_mm > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = bevel_segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(35)
        bev.use_clamp_overlap = True

    if subsurf > 0:
        sub = obj.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = subsurf
        sub.render_levels = subsurf

    apply_modifiers(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    return obj


def add_extruded_profile(name, profile_yz_mm, thickness_x_mm, x_center_mm, mat, bevel_mm=12.0, subsurf=1, flare_top_x_mm=0.0):
    """Extrudes a 2D (y, z) polygon profile along X, with optional top outward flare and bevel."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    verts_a = []
    verts_b = []
    half_t = thickness_x_mm * 0.5 * MM
    zs = [p[1] for p in profile_yz_mm]
    min_z, max_z = min(zs), max(zs)
    span_z = max(max_z - min_z, 1.0)

    for (py, pz) in profile_yz_mm:
        t_z = (pz - min_z) / span_z
        flare = flare_top_x_mm * MM * (t_z ** 1.5)
        va = bm.verts.new((-half_t + flare, py * MM, pz * MM))
        vb = bm.verts.new((half_t + flare, py * MM, pz * MM))
        verts_a.append(va)
        verts_b.append(vb)

    bm.faces.new(verts_a)
    bm.faces.new(list(reversed(verts_b)))
    n = len(profile_yz_mm)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([verts_a[i], verts_b[i], verts_b[j], verts_a[j]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (x_center_mm * MM, 0.0, 0.0)
    obj.data.materials.append(mat)

    if bevel_mm > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_mm * MM
        bev.segments = 3
        bev.use_clamp_overlap = True
    if subsurf > 0:
        sub = obj.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = subsurf
        sub.render_levels = subsurf

    apply_modifiers(obj)
    set_smooth(obj)
    return obj


def add_box_simple(name, w_mm, d_mm, h_mm, x_mm, y_mm, z_mm, mat, bevel_mm=4.0, rot_xyz_deg=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_mm * MM, y_mm * MM, z_mm * MM))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (w_mm * MM, d_mm * MM, h_mm * MM)
    obj.rotation_euler = tuple(math.radians(a) for a in rot_xyz_deg)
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


def add_tapered_leg(name, x_mm, y_mm, z_bottom_mm, z_top_mm, top_r_mm, bot_r_mm, mat, tilt_x_deg=0.0, tilt_y_deg=0.0, verts=16):
    h_mm = z_top_mm - z_bottom_mm
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts,
        radius1=bot_r_mm * MM,
        radius2=top_r_mm * MM,
        depth=h_mm * MM,
        location=(x_mm * MM, y_mm * MM, (z_bottom_mm + h_mm * 0.5) * MM),
        rotation=(math.radians(tilt_x_deg), math.radians(tilt_y_deg), 0.0),
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def normalize_scene_to_exact_bbox(target_w_mm, target_d_mm, target_h_mm):
    """
    Shifts and uniformly/axis-accurately fits all mesh objects so the combined
    bounding box matches exact catalog dimensions:
      X in [-w/2, +w/2], Y in [-d/2, +d/2], Z in [0, h]
    Guarantees 0mm error against Three.js Box3 validation.
    """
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

    # Bake transform into mesh vertices directly so origin stays at (0,0,0)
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

    # Verify final bbox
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
    """Renders a clean studio preview using Eevee/Workbench for visual QA."""
    scene = bpy.context.scene
    # Use EEVEE Next (Blender 4.2+) or EEVEE
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue

    scene.render.resolution_x = 960
    scene.render.resolution_y = 640
    scene.render.film_transparent = False

    # Bright studio world
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.92, 0.92, 0.93, 1.0)
        bg.inputs[1].default_value = 0.85

    # Studio floor plane (not exported because export runs before preview)
    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0, 0, -0.001))
    floor = bpy.context.active_object
    floor.name = "_PreviewFloor"
    floor.data.materials.append(make_mat("_FloorMat", "#e8e6e2", roughness=0.85, metallic=0.0))

    # Key + Fill + Rim lights
    lights = [
        ("KeyLight", "AREA", (2.2, -2.6, 2.8), 180.0, 2.5),
        ("FillLight", "AREA", (-2.5, -1.8, 1.8), 90.0, 3.0),
        ("RimLight", "AREA", (0.5, 2.6, 2.4), 110.0, 2.5),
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

    # Camera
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
# MODEL 1: 한샘 엠마 컴포트 천연가죽 소파 4인 (goods/799220)
# 공식 규격: W=2680mm, D=950mm, H=890mm
# ==============================================================================
def build_hanssem_emma_comfort_4p(preview_dir=None):
    print("\n=== Building: 한샘 엠마 컴포트 천연가죽 소파 4인 (799220) ===")
    clear_scene()

    leather = make_mat("EmmaLeatherGreige", "#bdb7ae", roughness=0.46, metallic=0.0, coat=0.08)
    leather_dark = make_mat("EmmaLeatherUnderside", "#a39d94", roughness=0.58, metallic=0.0, coat=0.04)
    chrome = make_mat("EmmaChromeLeg", "#d6dae0", roughness=0.20, metallic=0.92)
    black_leg = make_mat("EmmaCenterLeg", "#1e2024", roughness=0.55, metallic=0.25)

    # 1) Brushed Chrome Legs (height 150mm, robot-vacuum clearance)
    # 4-person modular layout: Left 2-bay + Right 1-bay -> paired legs at x=+285 and x=+355
    leg_x_positions = [
        (-1235, -3.5),  # outer left
        (285, 1.5),     # inner split left
        (355, -1.5),    # inner split right
        (1235, 3.5),    # outer right
    ]
    for idx, (lx, tilt_y) in enumerate(leg_x_positions):
        for side_idx, ly in enumerate((-350, 365)):
            # Vertical slender tapered metal leg
            add_tapered_leg(
                f"ChromeLeg_{idx}_{side_idx}",
                lx,
                ly,
                0.0,
                148.0,
                top_r_mm=15.0,
                bot_r_mm=9.5,
                mat=chrome,
                tilt_y_deg=tilt_y,
                verts=12,
            )
        # Sleek horizontal L-bracket bar connecting front & back leg under frame
        add_box_simple(
            f"ChromeRail_{idx}",
            26,
            735,
            14,
            lx,
            7.5,
            146,
            chrome,
            bevel_mm=3.0,
        )
        # Short outer horizontal foot bracket flare (signature Emma leg silhouette)
        if abs(lx) > 1000:
            sign = 1 if lx > 0 else -1
            add_box_simple(
                f"ChromeCornerBracket_{idx}",
                90,
                26,
                14,
                lx - sign * 42,
                -350,
                146,
                chrome,
                bevel_mm=3.0,
            )

    # Center black cylindrical support legs under the 2-bay left section
    for side_idx, ly in enumerate((-175, 195)):
        add_tapered_leg(
            f"CenterSupportLeg_{side_idx}",
            -385,
            ly,
            0.0,
            150.0,
            top_r_mm=20.0,
            bot_r_mm=18.0,
            mat=black_leg,
            verts=16,
        )

    # 2) Upholstered Lower Base / Apron (Z: 148 to 272mm)
    # Left 2-bay base (x: -1025 to +318) and Right 1-bay base (x: +322 to +1025)
    add_rounded_cushion(
        "Base_Left2Bay",
        1340,
        875,
        124,
        -355,
        -12,
        210,
        leather,
        bevel_mm=16.0,
        bevel_segs=3,
        subsurf=1,
    )
    add_rounded_cushion(
        "Base_Right1Bay",
        700,
        875,
        124,
        675,
        -12,
        210,
        leather,
        bevel_mm=16.0,
        bevel_segs=3,
        subsurf=1,
    )

    # Curved Outer Side Lower Wings (flush with main base, hugging underside of pillow armrests)
    for side_name, sign in (("Left", -1), ("Right", 1)):
        add_rounded_cushion(
            f"ArmBase_{side_name}",
            350,
            865,
            195,
            sign * 1145,
            -12,
            258,
            leather,
            bevel_mm=44.0,
            bevel_segs=4,
            subsurf=1,
            rot_xyz_deg=(0.0, -sign * 6.0, 0.0),
        )

    # Rear upholstered back shell (clean leather back behind cushions)
    add_rounded_cushion(
        "RearShell_Left2Bay",
        1340,
        120,
        565,
        -355,
        405,
        465,
        leather_dark,
        bevel_mm=20.0,
        bevel_segs=3,
        subsurf=1,
        rot_xyz_deg=(-8.0, 0.0, 0.0),
    )
    add_rounded_cushion(
        "RearShell_Right1Bay",
        700,
        120,
        565,
        675,
        405,
        465,
        leather_dark,
        bevel_mm=20.0,
        bevel_segs=3,
        subsurf=1,
        rot_xyz_deg=(-8.0, 0.0, 0.0),
    )

    # 3) Three Plush Seat Cushions (3 bays spanning x: -1020 to +1020)
    bay_centers_x = [-680.0, 0.0, 680.0]
    for i, bx in enumerate(bay_centers_x):
        # Main seat cushion (Z: 270 to 425mm)
        add_rounded_cushion(
            f"SeatCushion_{i+1}",
            672,
            640,
            152,
            bx,
            -145,
            348,
            leather,
            bevel_mm=30.0,
            bevel_segs=4,
            subsurf=1,
            dome_z_mm=16.0,
            dome_front_mm=14.0,
            center_seam_depth_mm=5.5,
        )

    # 4) Three Two-Tier Backrest Cushions (Lumbar + Upper Headrest)
    for i, bx in enumerate(bay_centers_x):
        # Lower lumbar cushion (plump forward, vertical center stitch seam)
        add_rounded_cushion(
            f"BackLumbar_{i+1}",
            670,
            235,
            245,
            bx,
            228,
            518,
            leather,
            bevel_mm=34.0,
            bevel_segs=4,
            subsurf=1,
            rot_xyz_deg=(-13.0, 0.0, 0.0),
            dome_front_mm=22.0,
            center_seam_depth_mm=6.5,
        )
        # Upper headrest cushion (separated by crisp horizontal channel crease)
        add_rounded_cushion(
            f"BackHeadrest_{i+1}",
            668,
            225,
            255,
            bx,
            290,
            760,
            leather,
            bevel_mm=38.0,
            bevel_segs=4,
            subsurf=1,
            rot_xyz_deg=(-11.0, 0.0, 0.0),
            dome_z_mm=14.0,
            dome_front_mm=18.0,
        )

    # 5) Signature Low Curved Pillow Armrests (베개형 팔걸이, snugly hugging ArmBase)
    for side_name, sign in (("Left", -1), ("Right", 1)):
        add_rounded_cushion(
            f"PillowArm_{side_name}",
            365,
            830,
            160,
            sign * 1160,
            -15,
            405,
            leather,
            bevel_mm=48.0,
            bevel_segs=4,
            subsurf=1,
            rot_xyz_deg=(0.0, -sign * 14.0, 0.0),
            dome_z_mm=28.0,
            dome_front_mm=18.0,
        )

    # Normalize to exact official Hanssem 4P dimensions: 2680 x 950 x 890 mm
    normalize_scene_to_exact_bbox(2680, 950, 890)
    export_glb("public/models/furniture/hanssem-emma-comfort-4p.glb")

    if preview_dir:
        render_preview(
            os.path.join(preview_dir, "preview_emma_4p.png"),
            cam_loc=(1.85, -3.45, 1.35),
            target_loc=(0.0, 0.0, 0.44),
        )


# ==============================================================================
# MODEL 2: 한샘 MVME 트라움 라토 천연가죽 전동 리클라이너 소파 1인 (goods/958513)
# 공식 규격: W=730mm, D=860mm, H=1170mm
# ==============================================================================
def build_hanssem_traum_lato_1p(preview_dir=None):
    print("\n=== Building: 한샘 MVME 트라움 라토 1인 전동 리클라이너 (958513) ===")
    clear_scene()

    leather = make_mat("LatoLeatherLightGray", "#bfbcb7", roughness=0.45, metallic=0.0, coat=0.08)
    leather_back = make_mat("LatoLeatherBack", "#b0ada7", roughness=0.50, metallic=0.0, coat=0.05)
    black_metal = make_mat("LatoSwivelBaseBlack", "#181a1f", roughness=0.34, metallic=0.75)
    ctrl_bezel = make_mat("LatoControlBezel", "#20242c", roughness=0.28, metallic=0.65)
    ctrl_btn = make_mat("LatoControlButton", "#78808a", roughness=0.24, metallic=0.82)

    # 1) Matte Black 4-Star Swivel Pedestal Base (Z: 0 to 210mm)
    # Central vertical swivel cylinder
    add_tapered_leg(
        "SwivelColumn",
        0.0,
        -25.0,
        42.0,
        215.0,
        top_r_mm=28.0,
        bot_r_mm=30.0,
        mat=black_metal,
        verts=24,
    )
    # Under-seat swivel mounting plate
    add_tapered_leg(
        "SwivelHub",
        0.0,
        -25.0,
        195.0,
        220.0,
        top_r_mm=78.0,
        bot_r_mm=65.0,
        mat=black_metal,
        verts=24,
    )

    # 4 sleek arched/tapered X-pattern blades
    for idx, angle_deg in enumerate((42.0, 138.0, 222.0, 318.0)):
        ang = math.radians(angle_deg)
        mesh = bpy.data.meshes.new(f"SwivelLeg_{idx}")
        obj = bpy.data.objects.new(f"SwivelLeg_{idx}", mesh)
        bpy.context.collection.objects.link(obj)

        bm = bmesh.new()
        # Build arched blade along +X from r=22mm to r=325mm, then rotate
        segs = 8
        rings = []
        for s in range(segs + 1):
            t = s / segs
            r = (22.0 + t * 305.0) * MM
            # Gentle downward arch from z=62mm at hub to z=4mm at tip
            z_top = (62.0 * (1.0 - t ** 1.35) + 8.0 * (t ** 1.35)) * MM
            thick_z = (18.0 * (1.0 - 0.55 * t)) * MM
            z_bot = max(0.0, z_top - thick_z)
            half_w = (22.0 * (1.0 - 0.55 * t)) * MM
            v0 = bm.verts.new((r, -half_w, z_bot))
            v1 = bm.verts.new((r, half_w, z_bot))
            v2 = bm.verts.new((r, half_w, z_top))
            v3 = bm.verts.new((r, -half_w, z_top))
            rings.append((v0, v1, v2, v3))

        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        for s in range(segs):
            a = rings[s]
            b = rings[s + 1]
            for k in range(4):
                kn = (k + 1) % 4
                bm.faces.new([a[k], b[k], b[kn], a[kn]])

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

        obj.location = (0.0, -25.0 * MM, 0.0)
        obj.rotation_euler = (0.0, 0.0, ang)
        obj.data.materials.append(black_metal)
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = 2.5 * MM
        bev.segments = 2
        bev.use_clamp_overlap = True
        apply_modifiers(obj)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        set_smooth(obj)

    # 2) Curved Seat & Folded Footrest Apron (signature curved cradle bottom)
    # Main plush seat cushion (Z: 310 to 445mm)
    add_rounded_cushion(
        "SeatCushion",
        555,
        525,
        155,
        0.0,
        -135.0,
        365.0,
        leather,
        bevel_mm=34.0,
        bevel_segs=4,
        subsurf=1,
        rot_xyz_deg=(-4.0, 0.0, 0.0),
        dome_z_mm=18.0,
        dome_front_mm=18.0,
    )

    # Integrated curved folded footrest apron sweeping down and slightly back
    add_rounded_cushion(
        "FootrestApron",
        545,
        145,
        245,
        0.0,
        -295.0,
        292.0,
        leather,
        bevel_mm=34.0,
        bevel_segs=4,
        subsurf=1,
        rot_xyz_deg=(20.0, 0.0, 0.0),
        dome_front_mm=20.0,
        center_seam_depth_mm=5.5,
    )

    # Curved under-seat cradle shell connecting seat to swivel hub
    add_rounded_cushion(
        "UnderSeatCradle",
        540,
        510,
        130,
        0.0,
        -45.0,
        255.0,
        leather_back,
        bevel_mm=32.0,
        bevel_segs=3,
        subsurf=1,
    )

    # 3) Curved Wing / Shell Side Armrests (Left & Right)
    # Profile in (Y_mm, Z_mm) matching the sleek boat-curved side panel in 958513_B1.jpg
    arm_profile_yz = [
        (-382, 345),   # front lower curve
        (-395, 515),   # front mid
        (-372, 622),   # front upper crest
        (-160, 608),   # mid top slope
        (115, 582),    # rear top
        (235, 545),    # rear upper corner
        (248, 395),    # rear vertical
        (210, 265),    # rear lower curve
        (80, 212),     # bottom rear
        (-145, 206),   # bottom mid
        (-295, 238),   # bottom front sweep
    ]
    for side_name, sign in (("Right", -1), ("Left", 1)):
        add_extruded_profile(
            f"Armrest_{side_name}",
            arm_profile_yz,
            thickness_x_mm=84.0,
            x_center_mm=sign * 316.0,
            mat=leather,
            bevel_mm=18.0,
            subsurf=1,
            flare_top_x_mm=sign * 14.0,
        )

    # Electric Recliner Control Button Panel on seated-user's right outer armrest (-X face)
    # Matches 958513_A1.jpg (viewer's left side) and 958513_B1.jpg!
    add_box_simple(
        "ReclinerControlBezel",
        10,
        82,
        32,
        -364,
        -195,
        515,
        ctrl_bezel,
        bevel_mm=4.0,
        rot_xyz_deg=(0.0, 2.0, 0.0),
    )
    for b_idx, by in enumerate((-213, -177)):
        add_box_simple(
            f"ReclinerControlBtn_{b_idx}",
            8,
            26,
            18,
            -367,
            by,
            515,
            ctrl_btn,
            bevel_mm=3.0,
        )

    # 4) Tall Slim High-Back Cushion (Reclined ~16 deg, reaching 1170mm)
    # Main back / lumbar cushion (Z: 405 to 890mm)
    add_rounded_cushion(
        "BackMainCushion",
        532,
        142,
        500,
        0.0,
        205.0,
        645.0,
        leather,
        bevel_mm=28.0,
        bevel_segs=4,
        subsurf=1,
        rot_xyz_deg=(-16.5, 0.0, 0.0),
        dome_front_mm=20.0,
    )

    # Upper headrest cushion (Z: 880 to 1170mm) separated by crisp horizontal crease
    add_rounded_cushion(
        "BackHeadrest",
        542,
        122,
        290,
        0.0,
        312.0,
        1022.0,
        leather,
        bevel_mm=24.0,
        bevel_segs=4,
        subsurf=1,
        rot_xyz_deg=(-12.5, 0.0, 0.0),
        dome_front_mm=16.0,
    )

    # Normalize to exact official Hanssem 1P recliner dimensions: 730 x 860 x 1170 mm
    normalize_scene_to_exact_bbox(730, 860, 1170)
    export_glb("public/models/furniture/hanssem-traum-lato-1p.glb")

    if preview_dir:
        render_preview(
            os.path.join(preview_dir, "preview_traum_lato_1p.png"),
            cam_loc=(-1.60, -2.15, 1.15),
            target_loc=(0.0, 0.0, 0.54),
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
    build_hanssem_emma_comfort_4p(preview_dir=pdir)
    build_hanssem_traum_lato_1p(preview_dir=pdir)
