# Obstacle Run asset attributions

Obstacle Run ships two model files. `scripts/obstacle-run-art` builds both from the CC0 packs below plus shapes authored in code.

| Shipped file | Format and size | SHA-256 |
|---|---|---|
| `public/sprint/assets/hero.glb` | glTF 2.0 binary, 1,740,092 bytes | `3a3b226f4570fa3468533666edd6077dfd4945681fe104d34e443ea4e55888b6` |
| `public/sprint/assets/world.glb` | glTF 2.0 binary, 2,277,028 bytes | `6588d7e7f970fc7c42ebe25406339d3cea1ed6293c08e1e0c775c7c734338cae` |
| `public/sprint/lib/GLTFLoader.js` | three@0.128.0 `examples/js`, unmodified | `5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6` |

`GLTFLoader.js` is MIT licensed under `public/sprint/THREE-LICENSE.txt` and matches the vendored Three.js r128.

## Third-party packs used

Each pack's own licence file was read and states CC0 1.0. The archives are not in the repository.

| Pack | Source | Archive SHA-256 | Used for | Changes |
|---|---|---|---|---|
| City Builder Bits 1.0 Free, Kay Lousberg | https://kaylousberg.itch.io/city-builder-bits | `aff444e1d083ddac331be94ea4a7590e5604ef49715ae23df71cd2e9659bd33f` | Eight buildings, three cars, bench, bush, street light, traffic light, hydrant, water tower | Scaled, palette texture baked to vertex colours, colours brightened, windows recoloured |
| Universal Animation Library Standard, Quaternius | https://quaternius.itch.io/universal-animation-library | `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724` | Skeleton and motion clips | Proportions changed, bones removed, clips retargeted and trimmed |
| Universal Animation Library 2 Standard, Quaternius | https://quaternius.itch.io/universal-animation-library-2 | `4008ea208a604773a2b2177d965f0f5d3195498b5bf838c3f5785d68e95f2a68` | Additional motion clips | Same as above |

The pictures in `src/art/figures` are drawn from `hero.glb` by `scripts/render-figures.mjs`. The poses are authored there, except the running pose, which is a frame of a retargeted clip from the packs above.

CC0 does not require credit. `public/sprint/ASSETS-LICENSE.txt` gives it anyway and ships with the game.

## Authored for MotionLeague

`course.glb` is entirely original: logs, rocks, luggage, pipes, crates, containers, freight cars, digger, vending machines, generator, signals, catenary, footbridge, scaffold, crane, billboard, tanks, rock arch, gazebo, bus stop, fence and lamps. SHA-256 `670d2fc9e4006d0f131ed737e2a74b933787854db6cf01ed962299c16f4d064f`.

The runner body, hair, accessories, backpack, jetpack and hoverboard; the sweep bot; the trains and ramp; the track, hazards, coins and power-ups; the station, tunnel, park, canyon, towers, trees, banners and signs. The sky, clouds, particles and sign textures are drawn at runtime.

## Reviewed and not shipped

| Pack | Reason |
|---|---|
| Kenney City Kit Roads 1.1 (CC0) | Not needed |
| Quaternius Universal Base Characters Standard (CC0) | Realistic proportions did not suit the game |
| Kenney Train Kit | Could not be downloaded, so the trains are authored |

## Rebuilding

Blender 5.1.2 was used. Unpack the archives, then run:

```bash
blender -b --factory-startup -P scripts/obstacle-run-art/hero.py -- UAL1_Standard.glb UAL2_Standard.glb public/sprint/assets/hero.glb
blender -b --factory-startup -P scripts/obstacle-run-art/world.py -- "<City Builder Bits>/Assets/gltf" public/sprint/assets/world.glb
blender -b --factory-startup -P scripts/obstacle-run-art/course.py -- public/sprint/assets/course.glb
```
