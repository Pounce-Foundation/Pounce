// Pounce's own artwork: the "Kernel" mascot (a happy corn kernel) and two backdrops.
// Everything here is original SVG; nothing is derived from Scratch's assets.

export const svgDataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s*\n\s*/g, ''))}`;

const kernel = (face) => `
<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <defs>
    <radialGradient id="g" cx="40%" cy="30%" r="75%">
      <stop offset="0" stop-color="#FFF08A"/><stop offset="0.55" stop-color="#FFD23F"/><stop offset="1" stop-color="#F2A516"/>
    </radialGradient>
  </defs>
  <path d="M48 6 C70 6 84 26 84 52 C84 76 70 90 48 90 C26 90 12 76 12 52 C12 26 26 6 48 6 Z" fill="url(#g)" stroke="#D9890B" stroke-width="4" stroke-linejoin="round"/>
  <path d="M30 16 C36 10 44 8 50 9" fill="none" stroke="#FFFBD0" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
  ${face}
</svg>`;

const FACE_OPEN = `
  <ellipse cx="35" cy="50" rx="6" ry="8" fill="#3B2A12"/><ellipse cx="61" cy="50" rx="6" ry="8" fill="#3B2A12"/>
  <circle cx="37" cy="47" r="2.4" fill="#fff"/><circle cx="63" cy="47" r="2.4" fill="#fff"/>
  <ellipse cx="24" cy="62" rx="6" ry="4" fill="#FF8A65" opacity="0.65"/><ellipse cx="72" cy="62" rx="6" ry="4" fill="#FF8A65" opacity="0.65"/>
  <path d="M38 62 C42 72 54 72 58 62" fill="#7A2E1D" stroke="#3B2A12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;

const FACE_HAPPY = `
  <path d="M28 52 C31 44 39 44 42 52" fill="none" stroke="#3B2A12" stroke-width="4" stroke-linecap="round"/>
  <path d="M54 52 C57 44 65 44 68 52" fill="none" stroke="#3B2A12" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="24" cy="62" rx="6" ry="4" fill="#FF8A65" opacity="0.65"/><ellipse cx="72" cy="62" rx="6" ry="4" fill="#FF8A65" opacity="0.65"/>
  <path d="M34 60 C38 78 58 78 62 60 Z" fill="#7A2E1D" stroke="#3B2A12" stroke-width="3" stroke-linejoin="round"/>
  <path d="M41 70 C45 66 51 66 55 70" fill="none" stroke="#FF8A65" stroke-width="3" stroke-linecap="round"/>`;

export const KERNEL_COSTUMES = [
  { name: 'kernel-a', data: svgDataUrl(kernel(FACE_OPEN)), width: 96, height: 96, cx: 48, cy: 48 },
  { name: 'kernel-b', data: svgDataUrl(kernel(FACE_HAPPY)), width: 96, height: 96, cx: 48, cy: 48 },
];

const MEADOW = `
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7EC8F8"/><stop offset="1" stop-color="#E4F5FF"/></linearGradient></defs>
  <rect width="480" height="360" fill="url(#s)"/>
  <circle cx="400" cy="70" r="34" fill="#FFE27A"/>
  <ellipse cx="110" cy="80" rx="46" ry="16" fill="#fff" opacity="0.9"/><ellipse cx="140" cy="70" rx="30" ry="14" fill="#fff" opacity="0.9"/>
  <path d="M0 250 C90 200 180 230 260 215 C350 198 420 230 480 210 V360 H0 Z" fill="#8ED46A"/>
  <path d="M0 290 C100 250 200 285 300 268 C380 255 440 280 480 270 V360 H0 Z" fill="#6BBE4F"/>
</svg>`;

const NIGHT = `
<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
  <defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0E1230"/><stop offset="1" stop-color="#3A2F68"/></linearGradient></defs>
  <rect width="480" height="360" fill="url(#n)"/>
  <g fill="#fff"><circle cx="60" cy="50" r="2"/><circle cx="150" cy="100" r="1.6"/><circle cx="250" cy="40" r="2.2"/><circle cx="330" cy="120" r="1.5"/><circle cx="420" cy="60" r="2"/><circle cx="90" cy="170" r="1.4"/><circle cx="380" cy="190" r="1.8"/></g>
  <circle cx="390" cy="80" r="28" fill="#F4F1DE"/><circle cx="402" cy="72" r="26" fill="#1A1D44"/>
  <path d="M0 290 C100 260 200 290 300 272 C380 260 440 285 480 275 V360 H0 Z" fill="#241F4A"/>
</svg>`;

export const BACKDROPS = [
  { name: 'Meadow', data: svgDataUrl(MEADOW), width: 480, height: 360, cx: 240, cy: 180 },
  { name: 'Night', data: svgDataUrl(NIGHT), width: 480, height: 360, cx: 240, cy: 180 },
];
