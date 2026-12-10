# Live Rival pilot

Live Rival is a separate invite-only entry point for Squat Challenge, Jumping Jacks, Obstacle Run and Rapid Dodge. The pilot reuses authenticated private duel scoring, clocks and results. A dedicated room registration, route and session-storage key keep it separate from ordinary and tactical invites. Live Rival has no public queue.

## Video lifecycle and privacy

- The player starts the existing game camera, then chooses **Share video with opponent**. The opponent also opts in. The client adds only the existing video track to its peer connection; it never requests a microphone or a second camera.
- Supabase stores consent leases and the current WebRTC offer/answer in an RLS-enabled table with no direct client grants. The RPC checks the allowlist, room membership, generation and mutual consent. It rejects audio SDP, oversized descriptions, role mismatch and stale generations. Leases prevent access to stale descriptions. The next signaling request clears expired descriptions, and room deletion cascades to the signaling row. Media frames flow directly between invited browsers. Player scoring and pose processing do not use the remote video.
- **Hide opponent** hides the local display. **Stop sharing video** closes the local connection and revokes both leases. Exit, camera stop, backgrounding, connection failure, round change and expiry stop or invalidate video. A fresh opt-in is required after disconnection. Loss of video does not pause the competition clock.
- **Report** records the reporter, room and opponent IDs and stops sharing. **Block** records a relationship that prevents Live Rival access between the two accounts and exits on success. Reports require operator review. No recordings, moderation claims, microphone, chat or automated stranger matching are included.
- The free pilot uses local ICE discovery with no hosted STUN/TURN credentials. It is suitable for loopback testing and may work on a reachable same-LAN network. It can fail across NAT, restrictive firewalls or client isolation. Relay-only stranger access stays unavailable. A production-grade relay, abuse operations and physical acceptance are separate prerequisites.

## Release

Migration `202612110001_live_rival.sql` adds the registration and video RPCs without changing the standard or tactical duel RPC. Preview builds expose the mode only when `MOTIONLEAGUE_LIVE_RIVAL_PREVIEW=1` and `--private-validation` are both set at build time. A public build keeps the flag off even if the opt-in environment value is present. Use [the isolated invite lobby](https://motionleague-duel-validation.motionleague.workers.dev/#rival). Existing pilot restrictions still apply.

Configure no client-visible TURN secrets. To withdraw the pilot, redeploy the isolated Worker with the flag off or roll back to its prior version. Revoke an individual pilot through the existing private access procedure. Do not apply the migration to production as part of the isolated rollout.
