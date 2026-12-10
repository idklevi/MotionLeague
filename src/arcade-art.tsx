export function ArcadeCover({rapid = false}: {rapid?: boolean}) {
  if (rapid) return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" aria-hidden="true" stroke="#18151b" strokeWidth="5" strokeLinejoin="round">
    <rect width="320" height="240" fill="#00d4e8"/>
    <path fill="#6900c8" d="M0 198 83 72h151l86 126v42H0Z"/>
    <path stroke="#fff9ed" d="M130 75 103 240m84-165 27 165"/>
    <path fill="#ffd900" d="m167 9-57 108h46l-9 76 66-104h-48l24-80Z"/>
    <path fill="#f50092" d="M19 151l38-29v19h40v22H57v19Zm283 15-37-29v19h-37v22h37v19Z"/>
  </svg>;
  return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" aria-hidden="true" stroke="#18151b" strokeWidth="4" strokeLinejoin="round">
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
  return <svg className="squat-art arcade-cover" viewBox="0 0 320 240" aria-hidden="true">
    <rect width="320" height="240" fill="#6900c8"/>
    <g transform="translate(0 28) scale(1.142857)">
    <path d="M0 32h280M0 64h280M0 96h280M0 128h280M40 0v160M80 0v160m40-160v160m40-160v160m40-160v160m40-160v160" stroke="#fff9ed" opacity=".24"/>
    <g stroke="#18151b" strokeWidth="4" strokeLinejoin="round">
      <path d="M84 34h27v27h54v27H84z" fill="#18151b" transform="translate(5 5)"/>
      <path d="M84 34h27v27h54v27H84z" fill="#a7d82e"/>
      <path d="M84 61h27v27m27-27v27" fill="none"/>
      <path d="M151 99h28v-28h28v56h-56z" fill="#18151b" transform="translate(5 5)"/>
      <path d="M151 99h28v-28h28v56h-56z" fill="#ffd900"/>
      <path d="M179 99h28m-28 0v28" fill="none"/>
      <path d="M46 104l8-14 8 14 15 8-15 8-8 14-8-14-15-8z" fill="#f50092"/>
      <path d="M224 40l6-11 6 11 11 6-11 6-6 11-6-11-11-6z" fill="#fff9ed"/>
    </g>
    </g>
  </svg>;
}
