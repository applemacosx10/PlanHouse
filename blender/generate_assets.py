"""
PlanHouse Blender Asset Generator (bpy)
---------------------------------------
실행 방법 (Blender 3.6+ / 4.x 설치 환경):
  blender --background --python blender/generate_assets.py

체크리스트 자동 준수:
- Metric / Unit Scale 1.0
- 전면 방향: Blender -Y -> glTF +Y Up 내보내기 시 Three.js +Z 정면
- Origin: 바닥면 중앙 (0, 0, 0)
- Principled BSDF 재질, Apply Transform(Rotation/Scale)
- 출력 경로: public/models/{appliances,furniture}/*.glb
"""

import math
import os
import bpy

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = "MILLIMETERS"


def make_mat(name, hex_rgb, roughness=0.4, metallic=0.1):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    r = int(hex_rgb[1:3], 16) / 255.0
    g = int(hex_rgb[3:5], 16) / 255.0
    b = int(hex_rgb[5:7], 16) / 255.0
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_box(name, w_mm, d_mm, h_mm, x_mm, y_mm, z_mm, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x_mm * 0.001, y_mm * 0.001, z_mm * 0.001))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (w_mm * 0.001, d_mm * 0.001, h_mm * 0.001)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(mat)
    return obj


def export_glb(rel_path):
    out_path = os.path.join(PROJECT_ROOT, rel_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[Blender Export OK] {rel_path}")


def build_lg_oled_tv_77():
    clear_scene()
    frame = make_mat("Frame", "#1e293b", 0.35, 0.75)
    screen = make_mat("OLED", "#090d16", 0.08, 0.15)
    add_box("Body", 1712, 20, 982, 0, 2.5, 491, frame)
    add_box("Panel", 1696, 6, 962, 0, -9.5, 491, screen)
    export_glb("public/models/appliances/lg-oled-77g4.glb")


def build_lg_dios_fridge_4d():
    clear_scene()
    body = make_mat("Body", "#334155", 0.55, 0.35)
    upper = make_mat("ObjetBeige", "#e7e2d8", 0.32, 0.08)
    lower = make_mat("ObjetMint", "#cfd6d2", 0.38, 0.12)
    glass = make_mat("KnockOnGlass", "#111827", 0.08, 0.25)
    add_box("Body", 908, 833, 1762, 0, 42.5, 906, body)
    add_box("Door_UL", 453, 85, 1040, -230.5, -416.5, 1267, upper)
    add_box("Door_UR", 453, 85, 1040, 230.5, -416.5, 1267, upper)
    add_box("KnockOn", 398, 8, 930, 230.5, -456, 1277, glass)
    add_box("Door_LL", 453, 85, 694, -230.5, -416.5, 372, lower)
    add_box("Door_LR", 453, 85, 694, 230.5, -416.5, 372, lower)
    export_glb("public/models/appliances/lg-dios-fridge-4d.glb")


def build_lg_dios_dishwasher():
    clear_scene()
    body = make_mat("Body", "#475569", 0.6, 0.35)
    door = make_mat("Panel", "#e5dfd5", 0.32, 0.12)
    kick = make_mat("Kick", "#1e293b", 0.65, 0.25)
    add_box("Body", 594, 522, 815, 0, 22.5, 407.5, body)
    add_box("Kickplate", 586, 30, 120, 0, -251, 60, kick)
    add_box("Door", 598, 45, 691, 0, -261, 469.5, door)
    export_glb("public/models/appliances/lg-dios-dishwasher.glb")


def build_lg_dios_kimchi_4d():
    clear_scene()
    body = make_mat("Body", "#334155", 0.55, 0.35)
    upper = make_mat("Beige", "#ebe7df", 0.3, 0.1)
    mid = make_mat("Mid", "#d9d4cb", 0.35, 0.1)
    low = make_mat("Low", "#c8c3ba", 0.38, 0.12)
    add_box("Body", 829, 758, 1835, 0, 40, 942.5, body)
    add_box("Door_UL", 413, 80, 930, -210.5, -379, 1395, upper)
    add_box("Door_UR", 413, 80, 930, 210.5, -379, 1395, upper)
    add_box("Drawer_Mid", 835, 80, 420, 0, -379, 700, mid)
    add_box("Drawer_Low", 835, 80, 447, 0, -379, 248.5, low)
    export_glb("public/models/appliances/lg-dios-kimchi-4d.glb")


def build_lg_tromm_drum(rel_path, d_mm, hex_color):
    clear_scene()
    body = make_mat("Body", hex_color, 0.35, 0.18)
    panel = make_mat("Panel", "#1e293b", 0.25, 0.4)
    ring = make_mat("DoorRing", "#111827", 0.15, 0.55)
    add_box("Cabinet", 700, d_mm - 45, 975, 0, 22.5, 502.5, body)
    add_box("ControlPanel", 694, 24, 165, 0, -(d_mm / 2 - 35), 900, panel)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=48,
        radius=0.258,
        depth=0.044,
        location=(0, -(d_mm / 2 - 22) * 0.001, 0.465),
        rotation=(math.pi / 2, 0, 0),
    )
    door = bpy.context.active_object
    door.name = "Drum_Door"
    door.data.materials.append(ring)
    export_glb(rel_path)


def build_lg_styler_5():
    clear_scene()
    body = make_mat("Cabinet", "#334155", 0.45, 0.35)
    mirror = make_mat("MirrorDoor", "#27323f", 0.07, 0.78)
    add_box("Cabinet", 596, 553, 1948, 0, 26, 986, body)
    add_box("Mirror_Door", 600, 52, 1944, 0, -276.5, 988, mirror)
    export_glb("public/models/appliances/lg-styler-5.glb")


def build_hanssem_bed(rel_path, w_mm, d_mm, h_mm, head_hex, duvet_hex):
    clear_scene()
    frame = make_mat("Frame", "#8d6e53", 0.6, 0.05)
    head = make_mat("Headboard", head_hex, 0.82, 0.02)
    mattress = make_mat("Mattress", "#f8fafc", 0.85, 0.0)
    duvet = make_mat("Duvet", duvet_hex, 0.9, 0.0)
    add_box("Headboard", w_mm, 120, h_mm, 0, d_mm / 2 - 60, h_mm / 2, head)
    add_box("Bed_Frame", w_mm, d_mm - 120, 180, 0, -60, 200, frame)
    add_box("Mattress", w_mm - 40, d_mm - 150, 250, 0, -60, 387, mattress)
    add_box("Duvet", w_mm - 24, (d_mm - 150) * 0.68, 65, 0, -(d_mm / 2 - (d_mm - 150) * 0.34 - 15), 530, duvet)
    export_glb(rel_path)


def build_hanssem_furniture():
    build_hanssem_bed("public/models/furniture/hanssem-bed-king.glb", 1750, 2140, 1080, "#bfb5a8", "#d6d1c9")
    build_hanssem_bed("public/models/furniture/hanssem-bed-queen.glb", 1600, 2140, 1080, "#cfc7bc", "#ddd8d0")
    build_hanssem_bed("public/models/furniture/hanssem-bed-single.glb", 1080, 2100, 980, "#e5ddd2", "#cbd5e1")

    clear_scene()
    fab = make_mat("Fabric", "#c5bdb2", 0.9, 0.02)
    add_box("Base", 3100, 1020, 300, 0, 0, 285, fab)
    add_box("Back", 3100, 210, 620, 0, 405, 610, fab)
    export_glb("public/models/furniture/hanssem-sofa-4p.glb")

    clear_scene()
    cab = make_mat("Cabinet", "#e7e2da", 0.42, 0.08)
    add_box("Body", 2000, 420, 360, 0, 0, 300, cab)
    export_glb("public/models/furniture/hanssem-tv-cabinet-2000.glb")

    clear_scene()
    wood = make_mat("Wood", "#b08968", 0.52, 0.05)
    add_box("Top", 1192, 592, 28, 0, 0, 317, wood)
    export_glb("public/models/furniture/hanssem-sofa-table.glb")

    clear_scene()
    cer = make_mat("Ceramic", "#f2efe9", 0.25, 0.08)
    add_box("Top", 1800, 850, 22, 0, 0, 739, cer)
    export_glb("public/models/furniture/hanssem-dining-table-6p.glb")

    clear_scene()
    desk = make_mat("DeskTop", "#e6d5c1", 0.52, 0.05)
    add_box("Top", 1400, 600, 26, 0, 0, 707, desk)
    export_glb("public/models/furniture/hanssem-desk-1400.glb")

    clear_scene()
    shelf = make_mat("Shelf", "#f5f2ec", 0.45, 0.04)
    add_box("Bookshelf_800_3Col_6Tier", 800, 350, 2154, 0, 0, 1077, shelf)
    export_glb("public/models/furniture/hanssem-bookshelf-800-3col.glb")

    clear_scene()
    shelf2 = make_mat("Shelf2", "#f5f2ec", 0.45, 0.04)
    add_box("Bookshelf_500_2Col_6Tier", 500, 350, 2154, 0, 0, 1077, shelf2)
    export_glb("public/models/furniture/hanssem-bookshelf-500-2col.glb")

    clear_scene()
    chair = make_mat("ChairFab", "#dfd7cb", 0.88, 0.02)
    add_box("Seat", 440, 450, 58, 0, 0, 445, chair)
    add_box("Back", 436, 52, 305, 0, 220, 610, chair)
    export_glb("public/models/furniture/hanssem-dining-chair.glb")

    clear_scene()
    cdesk = make_mat("CompDesk", "#e5ded3", 0.45, 0.05)
    add_box("Desktop", 1400, 800, 28, 0, 0, 726, cdesk)
    export_glb("public/models/furniture/hanssem-computer-desk.glb")

    clear_scene()
    cchair = make_mat("MeshChair", "#334155", 0.78, 0.08)
    add_box("Seat", 490, 480, 68, 0, 0, 455, cchair)
    add_box("Back", 460, 36, 410, 0, 215, 695, cchair)
    export_glb("public/models/furniture/hanssem-computer-chair.glb")


def build_daelim_bath_fixtures():
    clear_scene()
    cer = make_mat("DaelimAcrylic", "#f8fafc", 0.14, 0.06)
    add_box("Tub_Base", 750, 1500, 420, 0, 0, 210, cer)
    export_glb("public/models/fixtures/daelim-bathtub-1500.glb")

    clear_scene()
    por = make_mat("DaelimCeramic", "#ffffff", 0.14, 0.05)
    add_box("Pedestal", 185, 220, 310, 0, 90, 485, por)
    add_box("Basin", 530, 420, 170, 0, 0, 725, por)
    export_glb("public/models/fixtures/daelim-vanity-cl310.glb")

    clear_scene()
    por = make_mat("DaelimCeramic", "#ffffff", 0.14, 0.05)
    add_box("Skirt", 360, 650, 385, 0, 0, 192.5, por)
    add_box("Tank", 375, 195, 345, 0, 240, 557.5, por)
    export_glb("public/models/fixtures/daelim-toilet-cc740.glb")


def build_cycling_assets():
    clear_scene()
    black = make_mat("TacxBlack", "#18181b", 0.38, 0.22)
    add_box("Tacx_NEO_2T", 575, 750, 550, 0, 0, 275, black)
    export_glb("public/models/furniture/garmin-tacx-neo-2t.glb")

    clear_scene()
    carbon = make_mat("TarmacCarbon", "#1e293b", 0.24, 0.45)
    add_box("Tarmac_SL7", 420, 1660, 950, 0, 0, 475, carbon)
    export_glb("public/models/furniture/specialized-tarmac-sl7.glb")

    clear_scene()
    combo = make_mat("ComboMat", "#1e293b", 0.3, 0.35)
    add_box("Tacx_Tarmac_Combo", 575, 1680, 980, 0, 0, 490, combo)
    export_glb("public/models/furniture/tacx-tarmac-combo.glb")


def build_wall_art_frames():
    frames = [
        ("public/models/furniture/art-frame-abstract-wide.glb", 1200, 35, 800, "#5c4033"),
        ("public/models/furniture/art-frame-botanical-tall.glb", 600, 30, 800, "#b08968"),
        ("public/models/furniture/art-frame-minimal-square.glb", 700, 30, 700, "#1e293b"),
        ("public/models/furniture/art-frame-triptych.glb", 1500, 30, 650, "#a68a64"),
    ]
    for rel_path, w_mm, d_mm, h_mm, hex_c in frames:
        clear_scene()
        m = make_mat("FrameMat", hex_c, 0.42, 0.15)
        add_box("ArtFrame", w_mm, d_mm, h_mm, 0, 0, h_mm / 2, m)
        export_glb(rel_path)


if __name__ == "__main__":
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from build_hanssem_sofas import (
        build_hanssem_emma_comfort_4p,
        build_hanssem_traum_lato_1p,
    )
    from build_hanssem_beds import build_all_hanssem_close_beds

    build_lg_oled_tv_77()
    build_lg_dios_fridge_4d()
    build_lg_dios_dishwasher()
    build_lg_dios_kimchi_4d()
    build_lg_tromm_drum("public/models/appliances/lg-tromm-washer-25.glb", 830, "#e8e3da")
    build_lg_tromm_drum("public/models/appliances/lg-tromm-dryer-22.glb", 820, "#dce2df")
    build_lg_styler_5()
    build_hanssem_furniture()
    build_hanssem_emma_comfort_4p()
    build_hanssem_traum_lato_1p()
    build_all_hanssem_close_beds()
    build_daelim_bath_fixtures()
    build_cycling_assets()
    build_wall_art_frames()
