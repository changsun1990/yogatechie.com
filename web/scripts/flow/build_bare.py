# Builds the 3D teacher with MakeHuman's Blender extension (MPFB, with the CC0 "makehuman system assets" pack
# loaded): body shape, eyes (to fill the sockets; the player colors them like skin) and the game-engine skeleton,
# without hair or clothes, which paint_teacher.py paints on.
#
#   blender -b --python scripts/flow/build_bare.py -- <out dir>
#   blender -b <out dir>/teacher_bare.blend --python scripts/flow/paint_teacher.py -- <out dir>

import bpy, sys, os
from bl_ext.blender_org.mpfb.services import HumanService, ExportService, TargetService

out = sys.argv[sys.argv.index("--") + 1]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
info = {
    "name": "teacher",
    "phenotype": {
        "gender": 0.0, "age": 0.5, "muscle": 0.72, "weight": 0.4, "proportions": 0.85, "height": 0.55,
        "cupsize": 0.25, "firmness": 0.75, "race": {"asian": 0.1, "caucasian": 0.85, "african": 0.05},
    },
    "rig": "game_engine",
    "eyes": "high-poly.mhclo", "eyebrows": "", "eyelashes": "",
    "hair": "", "proxy": "", "tongue": "", "teeth": "",
    "targets": [], "clothes": [],
    "skin_mhmat": "young_caucasian_female.mhmat", "skin_material_type": "MAKESKIN",
    "eyes_material_type": "MAKESKIN", "clothes_material_type": "MAKESKIN",
    "skin_material_settings": {}, "eyes_material_settings": {}, "expressions": [],
}
settings = HumanService.get_default_deserialization_settings()
settings["subdiv_levels"] = 0
basemesh = HumanService.deserialize_from_dict(info, settings)
ExportService.bake_modifiers_remove_helpers(basemesh, bake_masks=True, bake_subdiv=False, remove_helpers=True)
TargetService.bake_targets(basemesh)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "teacher_bare.blend"))
print("SAVED", len(basemesh.data.vertices))
