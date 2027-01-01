"""
Catalog 3D Thumbnail Renderer (Blender bpy)
-------------------------------------------
Reads src/data/catalog.json, imports each item's .glb model, frames it cleanly
from a 3/4 isometric studio angle with transparent background, and renders a
crisp 160x160 PNG thumbnail to public/thumbnails/<catalog-id>.png.

Usage:
  blender --background --python blender/render_catalog_thumbnails.py
"""

import json
import math
import os
import bpy
from mathutils import Vector

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG_PATH = os.path.join(PROJECT_ROOT, "src", "data", "catalog.json")
PUBLIC_DIR = os.path.join(PROJECT_ROOT, "public")
OUT_DIR = os.path.join(PUBLIC_DIR, "thumbnails")


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue

    scene.render.resolution_x = 160
    scene.render.resolution_y = 160
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.compression = 85

    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 16

    # Clean neutral bright studio world
    world = bpy.data.worlds.new("ThumbWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.96, 0.97, 0.99, 1.0)
        bg.inputs[1].default_value = 0.95

    # 3-point soft lighting
    lights = [
        ("Key", (2.6, -3.2, 3.4), 320.0, 3.5),
        ("Fill", (-3.0, -2.0, 2.0), 160.0, 4.0),
        ("Rim", (0.8, 3.0, 2.6), 150.0, 3.0),
    ]
    for name, loc, energy, size in lights:
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        direction = Vector((0, 0, 0.4)) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # Orthographic camera for crisp, undistorted product thumbnails
    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.type = "ORTHO"
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj


def clear_imported_meshes():
    for obj in list(bpy.context.scene.objects):
        if obj.type in ("MESH", "EMPTY"):
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)


def compute_scene_bbox():
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
            found = True
    return (min_v, max_v) if found else None


def frame_camera_ortho(cam_obj, min_v, max_v, item_id):
    center = (min_v + max_v) * 0.5
    size = max_v - min_v
    diag = max(size.length, 0.1)

    # Flat wall-mounted items (TVs, art frames) look better from a slight front angle
    is_flat_wall = size.y < 0.12 and size.x > 0.35
    if is_flat_wall:
        view_dir = Vector((-0.28, -1.0, 0.22)).normalized()
    else:
        # Classic 3/4 product catalog angle (front-left-top)
        view_dir = Vector((-0.72, -1.0, 0.62)).normalized()

    cam_pos = center + view_dir * (diag * 2.5)
    cam_obj.location = cam_pos
    direction = center - cam_pos
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()

    # Project all 8 bbox corners into camera local space to compute exact tight ortho_scale
    inv_mat = cam_obj.matrix_world.inverted()
    xs = []
    ys = []
    for dx in (min_v.x, max_v.x):
        for dy in (min_v.y, max_v.y):
            for dz in (min_v.z, max_v.z):
                p_cam = inv_mat @ Vector((dx, dy, dz))
                xs.append(p_cam.x)
                ys.append(p_cam.y)

    span_x = max(xs) - min(xs)
    span_y = max(ys) - min(ys)
    # Center camera slightly on projected center too
    mid_x = (max(xs) + min(xs)) * 0.5
    mid_y = (max(ys) + min(ys)) * 0.5
    cam_obj.data.shift_x = mid_x / max(span_x, span_y, 0.01)
    cam_obj.data.shift_y = mid_y / max(span_x, span_y, 0.01)
    cam_obj.data.ortho_scale = max(span_x, span_y) * 1.16


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    scene, cam_obj = setup_scene()
    rendered = 0

    for item in catalog:
        item_id = item["id"]
        model_path = item.get("modelPath")
        if not model_path:
            continue
        glb_path = os.path.join(PUBLIC_DIR, model_path.lstrip("/").replace("/", os.sep))
        if not os.path.exists(glb_path):
            print(f"[SKIP] Missing GLB for {item_id}: {glb_path}")
            continue

        clear_imported_meshes()
        bpy.ops.import_scene.gltf(filepath=glb_path)
        bpy.context.view_layer.update()

        bbox = compute_scene_bbox()
        if not bbox:
            print(f"[SKIP] Empty bbox for {item_id}")
            continue

        frame_camera_ortho(cam_obj, bbox[0], bbox[1], item_id)
        out_png = os.path.join(OUT_DIR, f"{item_id}.png")
        scene.render.filepath = out_png
        bpy.ops.render.render(write_still=True)
        rendered += 1
        print(f"[Thumb OK {rendered}] {item_id}.png")

    print(f"\nDone! Rendered {rendered} catalog thumbnails into {OUT_DIR}")


if __name__ == "__main__":
    main()
