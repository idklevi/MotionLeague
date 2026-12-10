# Push-up Battle

## Reference and license

The reference is [Push-up Form Coach](https://github.com/jarrodredden/pushup-form-coach/tree/15d9842c6bbd2dce8073f9e797364c086fe3f750). The checked-out revision has no license or other grant covering its source and assets. MotionLeague independently implements the Head-on behavior and uses its existing MediaPipe Tasks Vision, pinned Lite model, camera, fitness UI, original artwork and synthesized audio. Both checkouts' Lite task hash is `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`. No upstream source, fixtures, imagery, voice clips, research workflows, participant data or settings are in the integration.

## Head-on only

Place the camera low in front of the player, with the head, hands and shoulders in view. Framing uses the upper body. The hips may be hidden behind the torso and feet are unnecessary. Three or more qualifying observations and 500 ms in the raised position establish readiness. A five-second countdown automatically starts play. Leaving the plank for 600 ms during the countdown returns solo and practice to setup. A private match cancels for both players instead of desynchronizing.

After countdown, the player arms the counter by briefly holding the top. The detector measures the two projected elbow angles with aspect correction. It accepts one readable arm during an established cycle, filters the last three readings with a median, and looks for a stable bend followed by a stable return. Return depends on the observed top and deepest angles. A candidate shorter than 300 ms, a shallow dip or an incomplete return receives no point. Brief occlusion pauses the cycle. Sustained no-signal or upright position discards it and requires rearming at the top. Optional depth and extension tips are independent of scoring. MotionLeague does not implement the research grading rubric or its fallback Start anyway button.

Solo is 45 seconds and one point per rep. Practice starts after the same calibration and countdown and runs until Exit. Personal bests are local and specific to the timed game. Standard Duel and Live Rival use the shared 45-second private match with automatic ready and synchronized start after both players choose Play and calibrate. Browser-generated speech is opt-in. Shared music, sound-effect level and mute apply. No camera frame or landmark stream is sent to Supabase. Live Rival video uses the existing mutually consented private connection.

## Evidence and rollback

- Local upstream revision launched in Chromium with its original test mode, no-save setting, fake camera and synthetic landmarks at the pose-result boundary.
- Identical independent landmark sequences compared with the original detector gave the same counts for a complete rep, incomplete descent, two reps, jitter, getting into position and brief occlusion (1, 0, 2, 1, 0, 1). This is fixture parity and does not establish physical accuracy.
- Isolated Supabase migration `202612110003_pushup_battle.sql` adds a disabled one-point rule and extends the existing private authorization paths. Production was excluded. To withdraw the preview UI, roll back the `motionleague-duel-validation` Worker to `74d36128-93a9-422c-9fd7-e2b29d22cb89`. The additive, disabled rule can remain on rollback.
