# Source and asset attribution

| Component | Basis and notice |
| --- | --- |
| Saurabh's Sprint browser game and procedural art/audio | MIT at pinned revision. [Inventory and license references](SPRINT.md). |
| Obstacle Run 3D models | Original work plus CC0 packs by Kay Lousberg and Quaternius. [Asset manifest](ASSET_ATTRIBUTIONS.md). |
| Beat Strike | Original charts, music, stage geometry, shaders and drawings. Uses the Three.js r128 file already shipped with Obstacle Run (MIT). |
| Three.js r128 and its GLTFLoader | MIT. Vendored license in `public/sprint/THREE-LICENSE.txt`. |
| PhysTris authorized browser engine and gesture logic | Reuse authorized by the project owner. The board renderer, effects, screens, control figures and cover were redrawn for MotionLeague in December 2026. [Provenance](PHYSTRIS.md). The unlicensed SherlockWalker source and assets were inspected and excluded. |
| Jake Gordon road projection and Mark Stent runner helper | MIT. [Source pins and notices](ARCADE_REUSE.md). |
| Kenney Platformer Kit scene atlas | CC0, derived sprite sheet. [Asset notes](ARCADE_REUSE.md). |
| MediaPipe Tasks Vision and Pose Landmarker Lite | Apache 2.0. [Source URLs, model digest and notices](../licenses/third-party.txt). The repository excludes generated WASM and the downloaded model. |
| React, React DOM, scheduler, tslib, Supabase SDK and preview QR dependencies | Dependency notices come from the installed pinned packages during the release build. Versions are recorded by the lockfile. |
| MotionLeague illustrations, audio and UI | Original in-repository SVG/CSS and procedural audio, with separately attributed adaptations above. Typography uses CSS family declarations and system fallbacks. No third-party font binaries or commercial recordings are included. |
| Push-up Form Coach and Repstate | No imported implementation or redistributable assets found in the audited checkpoint. |
| Reference artwork, downloaded research, physical records | Excluded from publication. The screenshots in this repository are synthetic or keyboard-driven gameplay captures without camera images of people. |

See [licenses](../licenses/) and the deployed `third-party.txt`. This inventory does not create a project-wide license.

## Tracking integrations

- [IRLSurfer](https://github.com/OJ102/IRLSurfer/tree/ec4454e7d2c954ed88b8f345887f63b71760848f), MIT. The adapted One Euro filter, pose measurements, gesture state machine and skeleton renderer live in `src/sprint`. MotionLeague connects the adapter to its existing MediaPipe camera lifecycle and runner. See the [file inventory and retained notice](IRLSURFER.md).
- [Push-up Form Coach](https://github.com/jarrodredden/pushup-form-coach/tree/15d9842c6bbd2dce8073f9e797364c086fe3f750) served as a behavioral reference. MotionLeague implemented its own head-on exercise detector and renderer. The source and assets from the reference are excluded. See [Push-up Battle](PUSHUP_BATTLE.md).
