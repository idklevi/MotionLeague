# Game audio

Music is original procedural synthesis defined in `src/arena-music.ts`. No third-party recordings, samples or commercial songs are bundled. Its lazy-loaded score module is about 1.5 kB before compression and requires no audio asset downloads. Arcade, fitness and lobby themes loop, while result motifs end naturally. Short reward and warning cues use the shared Web Audio mixer in `src/arena-audio.ts`.

Audio starts from an interaction after opt-in. The Settings page persists opt-in, master mute, music and sound-effects levels locally. A limiter caps combined levels, sustained warnings duck the music and transitions fade tracks in and out. Once a local event has emitted feedback, confirming that event does not replay its reward. The game continues silently if audio initialization fails. Muting or backgrounding suppresses playback, and route cleanup closes each owning context.

Automated tests cover bounds, loop endpoints, mute and event deduplication. A Chrome run verified persisted volume, opt-in, actual loop and cue scheduling, an arcade score and camera-stop context cleanup. Audibility, perceived cue latency, mobile audio policy and Safari acceptance remain unverified.

## Beat Strike

Thorn Parade, Volt Harbor and Sugar Static are original test tracks synthesized in the browser by `src/beat/synth.ts`, as is the warm-up loop. They use no samples and are not based on any existing song. Beat Strike follows the shared mute and volume settings but does not need the music opt-in, because the song is the game. Personal recordings are never bundled. See [Beat Strike](BEAT_STRIKE.md).
