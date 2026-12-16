"""Run with Blender --background --factory-startup --python-exit-code 1
--python create_calib_1m_cube.py -- /path/to/SM_Calib_1mCube.fbx

Use a disposable scene. The script leaves existing objects intact and
exports only the new cube. An existing output file is never overwritten.
"""

import sys
import tempfile
from pathlib import Path

NAME = "SM_Calib_1mCube"
SLOTS = (
    ("M_Calib_Body", (0.35, 0.35, 0.35, 1)),
    ("M_Calib_Front", (1, 0, 0, 1)),
    ("M_Calib_Top", (0, 0, 1, 1)),
)


def create_cube(bpy):
    ctx = bpy.context
    if ctx.mode != "OBJECT" or bpy.data.objects.get(NAME) or bpy.data.meshes.get(NAME):
        raise RuntimeError("Use Object Mode in a fresh scene without " + NAME)
    if any(bpy.data.materials.get(name) for name, _ in SLOTS):
        raise RuntimeError("Calibration material names already exist. Use a fresh scene.")
    ctx.scene.unit_settings.system = "METRIC"
    ctx.scene.unit_settings.scale_length = 1.0
    # Local coordinates put the origin at the bottom, with identity TRS.
    verts = [(x, y, z) for z in (0, 1) for x, y in
             ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(NAME)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(NAME, mesh)
    ctx.scene.collection.objects.link(obj)
    for name, color in SLOTS:
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = color
        mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name="UV0")
    for face in mesh.polygons:
        face.material_index = 1 if face.normal.x > 0.99 else 2 if face.normal.z > 0.99 else 0
        row, col = divmod(face.index, 3)
        for loop, (u, v) in zip(face.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[loop].uv = ((col + 0.05 + 0.9 * u) / 3, (row + 0.05 + 0.9 * v) / 3)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    ctx.view_layer.objects.active = obj
    ctx.view_layer.update()
    if tuple(obj.dimensions) != (1, 1, 1) or not obj.matrix_world.is_identity:
        raise RuntimeError("Unexpected calibration dimensions or transform")
    return obj


def main():
    try:
        import bpy
    except ImportError as exc:
        raise SystemExit("Run this script inside Blender.") from exc

    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) > 1:
        raise SystemExit("Expected one FBX output path after --")
    output = (Path(args[0]) if args else Path(tempfile.gettempdir()) / (NAME + ".fbx")).resolve()
    if output.name != NAME + ".fbx" or not output.parent.is_dir() or output.exists():
        raise SystemExit(f"Use an unused {NAME}.fbx path in an existing directory: {output}")
    obj = create_cube(bpy)
    if bpy.context.selected_objects != [obj]:
        raise RuntimeError("Unexpected export selection")
    result = bpy.ops.export_scene.fbx(
        filepath=str(output), use_selection=True, object_types={"MESH"},
        global_scale=1.0, apply_unit_scale=True, apply_scale_options="FBX_SCALE_UNITS",
        axis_forward="Y", axis_up="Z", use_space_transform=True,
        bake_space_transform=False, mesh_smooth_type="FACE", bake_anim=False,
        use_mesh_modifiers=True, use_triangles=True, add_leaf_bones=False,
    )
    if "FINISHED" not in result or not output.is_file():
        raise RuntimeError(f"FBX export failed: {result}")
    print(f"{obj.name}: 1 m, identity, +X Front, +Z Top -> {output}")


if __name__ == "__main__":
    main()
