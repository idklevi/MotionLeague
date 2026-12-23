export type SetupState = 'waiting'|'search'|'adjust'|'hold'|'ready';

// Detector messages stay as they are for diagnostics and tests. The player, two metres away,
// gets one short instruction. Order matters: the first match wins.
const lines: [RegExp,string,SetupState][] = [
  [/delayed/i,'Hold still. The camera is catching up.','adjust'],
  [/no pose|looking for your pose|tracking lost|back in view/i,'Step into view.','search'],
  [/show both shoulders/i,'Keep your upper body visible.','adjust'],
  [/low visibility|improve lighting|better light/i,'Add more light on you.','adjust'],
  [/both feet visible|cannot measure|(knee|ankle|foot|feet) (visible|in (frame|view))/i,'Move back slightly. Keep your feet visible.','adjust'],
  [/both hands and shoulders/i,'Keep both hands and shoulders visible.','adjust'],
  [/whole body/i,'Move back slightly. Show your whole body.','adjust'],
  [/step back|too close/i,'Move back slightly.','adjust'],
  [/little closer/i,'Move a little closer.','adjust'],
  [/slightly right/i,'Step right to the center.','adjust'],
  [/slightly left/i,'Step left to the center.','adjust'],
  [/lower both arms/i,'Arms down. Feet together.','adjust'],
  [/lower your hands/i,'Lower your hands.','adjust'],
  [/(shoulder|hip|wrist|elbow|shoulders and hips)s? (visible|in (frame|view))|both shoulders/i,'Keep your upper body visible.','adjust'],
  [/squarely/i,'Face the camera.','adjust'],
  [/raised push-up|place the camera low/i,'Get into the top of a push-up.','adjust'],
  [/hold the top/i,'Hold the top position.','hold'],
  [/upright|stand up|stand tall to (calibrate|get)/i,'Stand up tall.','adjust'],
  [/calibrat|hold still|hold briefly|hold for|keep both feet planted|gestures still work/i,'Hold still.','hold'],
];

export function coach(message: string): {text: string; state: SetupState} {
  const line = lines.find(([pattern])=>pattern.test(message));
  return line ? {text:line[1],state:line[2]} : {text:message,state:'hold'};
}
