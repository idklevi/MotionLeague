export function ArcadeCover({rapid = false}: {rapid?: boolean}) {
  if (rapid) return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke="#18151b" strokeWidth="5" strokeLinejoin="round">
    <rect width="320" height="240" fill="#00d4e8"/>
    <path fill="#6900c8" d="M0 198 83 72h151l86 126v42H0Z"/>
    <path stroke="#fff9ed" d="M130 75 103 240m84-165 27 165"/>
    <path fill="#ffd900" d="m167 9-57 108h46l-9 76 66-104h-48l24-80Z"/>
    <path fill="#f50092" d="M19 151l38-29v19h40v22H57v19Zm283 15-37-29v19h-37v22h37v19Z"/>
  </svg>;
  return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke="#18151b" strokeWidth="4" strokeLinejoin="round">
    <rect width="320" height="240" fill="#6900c8"/>
    <circle cx="234" cy="63" r="40" fill="#ffd900"/>
    <path fill="#30205b" d="M0 99 41 82l25 12 28-32 31 43 31-24 20 21 26-26 26 28 42-28 50 29v135H0Z"/>
    <path fill="#7564b3" d="M139 103h43l126 137H12Z"/>
    <path fill="none" stroke="#fff9ed" d="m153 103-44 137m59-137 44 137M91 157h137M50 200h218"/>
    <path fill="#f50092" d="M42 166h57v38H42Zm171-15h53v35h-53Z"/>
    <path fill="none" d="m57 176 27 18m0-18-27 18m169-33 27 16m0-16-27 16"/>
    <path fill="#00d4e8" d="M128 147h62v-28h-62Z"/>
    <path fill="none" d="m159 123 0 19m-8-8 8 8 8-8"/>
    <path fill="#ffd900" d="M148 214v-24h-11v-13l18-16h18l14 17v11h-10v25h-10v-17h-9v17Z"/>
    <path fill="#f50092" d="M150 172h30v10h-30Z"/>
    <path stroke="#00d4e8" d="m35 129 17-11m226 7 19 16M86 55l12-8m-38-5 10-5"/>
  </svg>;
}

export function PhysTrisCover() {
  return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true" stroke="#18151b" strokeLinejoin="round" strokeLinecap="round">
    <rect width="320" height="240" fill="#6900c8" stroke="none"/>
    <path d="M30 0v240M56 0v240M82 0v240M108 0v240M134 0v240M160 0v240M186 0v240M212 0v240M238 0v240M264 0v240M290 0v240" stroke="#fff9ed" opacity=".12" strokeWidth="2"/>
    <path d="M186 74h78v82h-26v58h-26v-58h-26Z" fill="#fff9ed" opacity=".14" stroke="none"/>
    <g strokeWidth="3"><path d="M186 50h26v26h-26Z" fill="#a855ff"/><path d="M190 55h18" stroke="#d9b3ff" strokeWidth="4"/><path d="M190 71h18" stroke="#7318d6" strokeWidth="4"/><path d="M212 50h26v26h-26Z" fill="#a855ff"/><path d="M216 55h18" stroke="#d9b3ff" strokeWidth="4"/><path d="M216 71h18" stroke="#7318d6" strokeWidth="4"/><path d="M238 50h26v26h-26Z" fill="#a855ff"/><path d="M242 55h18" stroke="#d9b3ff" strokeWidth="4"/><path d="M242 71h18" stroke="#7318d6" strokeWidth="4"/><path d="M212 76h26v26h-26Z" fill="#a855ff"/><path d="M216 81h18" stroke="#d9b3ff" strokeWidth="4"/><path d="M216 97h18" stroke="#7318d6" strokeWidth="4"/><path d="M4 208h26v26h-26Z" fill="#4c86ff"/><path d="M8 213h18" stroke="#b0caff" strokeWidth="4"/><path d="M8 229h18" stroke="#1f4fd1" strokeWidth="4"/><path d="M30 208h26v26h-26Z" fill="#4c86ff"/><path d="M34 213h18" stroke="#b0caff" strokeWidth="4"/><path d="M34 229h18" stroke="#1f4fd1" strokeWidth="4"/><path d="M56 208h26v26h-26Z" fill="#4c86ff"/><path d="M60 213h18" stroke="#b0caff" strokeWidth="4"/><path d="M60 229h18" stroke="#1f4fd1" strokeWidth="4"/><path d="M4 182h26v26h-26Z" fill="#4c86ff"/><path d="M8 187h18" stroke="#b0caff" strokeWidth="4"/><path d="M8 203h18" stroke="#1f4fd1" strokeWidth="4"/><path d="M82 208h26v26h-26Z" fill="#ffd900"/><path d="M86 213h18" stroke="#fff29a" strokeWidth="4"/><path d="M86 229h18" stroke="#d99a00" strokeWidth="4"/><path d="M108 208h26v26h-26Z" fill="#ffd900"/><path d="M112 213h18" stroke="#fff29a" strokeWidth="4"/><path d="M112 229h18" stroke="#d99a00" strokeWidth="4"/><path d="M82 182h26v26h-26Z" fill="#ffd900"/><path d="M86 187h18" stroke="#fff29a" strokeWidth="4"/><path d="M86 203h18" stroke="#d99a00" strokeWidth="4"/><path d="M108 182h26v26h-26Z" fill="#ffd900"/><path d="M112 187h18" stroke="#fff29a" strokeWidth="4"/><path d="M112 203h18" stroke="#d99a00" strokeWidth="4"/><path d="M134 208h26v26h-26Z" fill="#a7d82e"/><path d="M138 213h18" stroke="#dcf79a" strokeWidth="4"/><path d="M138 229h18" stroke="#6f9e0c" strokeWidth="4"/><path d="M160 208h26v26h-26Z" fill="#a7d82e"/><path d="M164 213h18" stroke="#dcf79a" strokeWidth="4"/><path d="M164 229h18" stroke="#6f9e0c" strokeWidth="4"/><path d="M160 182h26v26h-26Z" fill="#a7d82e"/><path d="M164 187h18" stroke="#dcf79a" strokeWidth="4"/><path d="M164 203h18" stroke="#6f9e0c" strokeWidth="4"/><path d="M186 182h26v26h-26Z" fill="#a7d82e"/><path d="M190 187h18" stroke="#dcf79a" strokeWidth="4"/><path d="M190 203h18" stroke="#6f9e0c" strokeWidth="4"/><path d="M238 208h26v26h-26Z" fill="#ff8a1f"/><path d="M242 213h18" stroke="#ffc98f" strokeWidth="4"/><path d="M242 229h18" stroke="#cc5800" strokeWidth="4"/><path d="M264 208h26v26h-26Z" fill="#ff8a1f"/><path d="M268 213h18" stroke="#ffc98f" strokeWidth="4"/><path d="M268 229h18" stroke="#cc5800" strokeWidth="4"/><path d="M290 208h26v26h-26Z" fill="#ff8a1f"/><path d="M294 213h18" stroke="#ffc98f" strokeWidth="4"/><path d="M294 229h18" stroke="#cc5800" strokeWidth="4"/><path d="M290 182h26v26h-26Z" fill="#ff8a1f"/><path d="M294 187h18" stroke="#ffc98f" strokeWidth="4"/><path d="M294 203h18" stroke="#cc5800" strokeWidth="4"/><path d="M30 182h26v26h-26Z" fill="#ff3fae"/><path d="M34 187h18" stroke="#ffb0dd" strokeWidth="4"/><path d="M34 203h18" stroke="#c4006f" strokeWidth="4"/><path d="M56 182h26v26h-26Z" fill="#ff3fae"/><path d="M60 187h18" stroke="#ffb0dd" strokeWidth="4"/><path d="M60 203h18" stroke="#c4006f" strokeWidth="4"/><path d="M30 156h26v26h-26Z" fill="#ff3fae"/><path d="M34 161h18" stroke="#ffb0dd" strokeWidth="4"/><path d="M34 177h18" stroke="#c4006f" strokeWidth="4"/><path d="M4 156h26v26h-26Z" fill="#ff3fae"/><path d="M8 161h18" stroke="#ffb0dd" strokeWidth="4"/><path d="M8 177h18" stroke="#c4006f" strokeWidth="4"/></g>
    <g fill="none"><path d="M96 102 92 140M96 102l-34-8-8-38M96 102l34-8 8-38M92 140l-14 28M92 140l16 28" strokeWidth="21"/><path d="M96 102 92 140M96 102l-34-8-8-38M96 102l34-8 8-38M92 140l-14 28M92 140l16 28" stroke="#ffd900" strokeWidth="11"/></g>
    <circle cx="96" cy="66" r="19" fill="#fff9ed" strokeWidth="5"/><path d="M77 63q3-21 23-18 14 3 14 18-10-8-19-8-9 0-18 8Z" fill="#18151b" strokeWidth="3"/>
    <path d="M225 20v18m-22-10v10m44-10v10" stroke="#fff9ed" strokeWidth="5"/>
  </svg>;
}

export function BeatStrikeCover() {
  return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" stroke="#18151b" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
    <rect width="320" height="240" fill="#6900c8" stroke="none"/><path d="M160-20 30 250h74L160-20Zm0 0 56 270h74Z" fill="#49008c" stroke="none"/>
    <path d="M0 250V60l34-22 22 212Zm320 0V60l-34-22-22 212Z" fill="#f50092"/><path d="M56 214h208l26 36H30Z" fill="#fff9ed"/><path d="M92 214 78 250h34l8-36Zm56 0-3 36h30l-3-36Zm52 0 8 36h34l-14-36Z" fill="#18151b" stroke="none"/>
    <path d="m84 66 34 34-34 34-34-34Z" fill="#ffd900"/><path d="m84 40 60 60-60 60-60-60Z" fill="none" strokeWidth="13"/><path d="m84 40 60 60-60 60-60-60Z" fill="none" stroke="#fff9ed" strokeWidth="5"/>
    <circle cx="236" cy="100" r="28" fill="#00d4e8"/><circle cx="236" cy="100" r="46" fill="none" strokeWidth="13"/><circle cx="236" cy="100" r="46" fill="none" stroke="#fff9ed" strokeWidth="5"/>
    <g fill="none"><path d="M160 166v30l-15 30m15-30 15 30M160 170q-34 8-50-34m50 34q38 2 54-44" strokeWidth="19"/><path d="M160 166v30l-15 30m15-30 15 30M160 170q-34 8-50-34m50 34q38 2 54-44" stroke="#a7d82e" strokeWidth="9"/></g>
    <circle cx="160" cy="143" r="17" fill="#fff9ed"/><path d="M143 140q3-19 21-16 13 2 13 16-9-7-17-7-9 0-17 7Z" fill="#18151b"/>
  </svg>;
}
