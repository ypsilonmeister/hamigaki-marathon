// 鏡と同じ向きの模式図。歯の本数や実際に磨けた部位は表示しない。
// 1本の歯を外側が上になる向きで描き、歯列に沿って回転させる。
const sides = {UR:"みぎうえ", UL:"ひだりうえ", LL:"ひだりした", LR:"みぎした"};
const surfaces = {omote:"そとがわ", ura:"うちがわ", kamu:"かむところ"};
const upper = [
  // 中央から奥へ。x と回転は左右で反転させる。
  [10,18,6,"front"], [29,21,18,"front"], [47,29,36,"back"],
  [61,43,58,"back"], [69,62,78,"back"],
];

export function guideFor(zone){
  if(zone.quad && sides[zone.quad] && surfaces[zone.surface]){
    return {parts:[zone.quad], face:zone.surface, location:sides[zone.quad]+"の おくば", surface:surfaces[zone.surface]};
  }
  switch(zone.id){
    case "front-omote": return {parts:["UF","LF"], face:"omote", location:"うえと したの まえば", surface:surfaces.omote};
    case "front-ura-ue": return {parts:["UF"], face:"ura", location:"うえの まえば", surface:surfaces.ura};
    case "front-ura-shita": return {parts:["LF"], face:"ura", location:"したの まえば", surface:surfaces.ura};
    default: throw new Error("Unknown brushing zone: "+zone.id);
  }
}

const molar="M-9 -7 Q-5 -11 0 -8 Q6 -11 10 -6 Q13 0 9 7 Q6 11 0 8 Q-6 11 -10 6 Q-13 0 -9 -7Z";
const incisor="M-8 -5 Q0 -10 8 -5 Q11 -2 7 6 Q0 10 -7 6 Q-11 -2 -8 -5Z";
// 歯冠全体ではなく、ブラシを当てる側の面だけを塗る。図の回転・上下反転は
// 歯冠・面・方向矢印で共通なので、右/左や上/下を入れ替えても外側は常に歯列の外。
const faces={
  omote:"M-14 -13H14V0Q0 -2 -14 0Z",
  ura:"M-14 13H14V0Q0 2 -14 0Z",
  kamu:"M-5 -4 Q0 -6 5 -4 Q8 0 5 4 Q0 6 -5 4 Q-8 0 -5 -4Z"
};
const arrows={
  omote:"M0 -23V-12 M-4 -17 0 -12 4 -17",
  ura:"M0 23V12 M-4 17 0 12 4 17"
};
function surface(face,kind,showArrow){
  const arrow=arrows[face];
  return `<path class="guide-face" data-surface="${face}" clip-path="url(#guide-${kind})" d="${faces[face]}"/>
    ${face==="kamu"?'<path class="guide-cross" d="M-3.5 0H3.5 M0 -2.8V2.8"/>':""}
    ${showArrow && arrow?`<path class="guide-arrow-halo" d="${arrow}"/><path class="guide-arrow" d="${arrow}"/>`:""}`;
}
function arch(jaw,guide){
  const teeth=[-1,1].map(dir=>upper.map(([x,y,deg,kind])=>{
    const part=jaw+(kind==="front" ? "F" : dir===1 ? "R" : "L");
    const on=guide.parts.includes(part);
    const showArrow=kind==="front" ? (x===10 && dir===1) : x===61;
    return `<g class="guide-tooth${on?" selected":""}" data-part="${part}" transform="translate(${140+dir*x} ${y}) rotate(${dir*deg})">
      <path class="crown" d="${kind==="front"?incisor:molar}"/>${on?surface(guide.face,kind,showArrow):""}</g>`;
  }).join("")).join("");
  return `<g${jaw==="L"?' transform="translate(0 174) scale(1 -1)"':""}><path class="gum" d="M70 65 C72 32 97 15 140 15 S208 32 210 65"/>${teeth}</g>`;
}
export function mouthSVG(guide){
  return `<svg viewBox="0 -8 280 190" aria-hidden="true" focusable="false" data-face="${guide.face}">
    <defs><clipPath id="guide-front"><path d="${incisor}"/></clipPath><clipPath id="guide-back"><path d="${molar}"/></clipPath></defs>
    <path class="oral-cavity" d="M56 65C57 28 85 2 140 2S223 28 224 65V109C223 147 193 172 140 172S57 147 56 109Z"/>
    ${arch("U",guide)}${arch("L",guide)}
    <g class="map-label"><text x="25" y="92">ひだり</text><text x="255" y="92">みぎ</text><text x="140" y="61">うえ</text><text x="140" y="123">した</text></g>
  </svg>`;
}
