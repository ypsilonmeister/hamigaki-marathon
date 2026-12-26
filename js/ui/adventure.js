// 表示だけの一回の冒険。歯の15ゾーンをそのまま15歩として使う。
// 距離・速度・試行回数・乱数は一切参照せず、開始前の選択で計測条件は変わらない。
import { ZONES } from "../config.js";

export const COURSES=Object.freeze({
  forest:{name:"もり",mission:"たねを おかへ",hero:"fox",chapters:["もりを しゅっぱつ","こがわを わたる","やまを のぼる","おかへ むかう"],goal:"おかに たねを とどけたよ！"},
  ocean:{name:"うみ",mission:"カメと さんごへ",hero:"turtle",chapters:["あさせを しゅっぱつ","うみの もり","かいがらの みち","さんごへ むかう"],goal:"カメと さんごに ついたよ！"},
  space:{name:"うちゅう",mission:"ロケットで ほしへ",hero:"rocket",chapters:["ちきゅうを しゅっぱつ","つきの そばを とおる","わっかの ほし","きらきらの みち"],goal:"ほしに たどりついたよ！"},
});

export function courseId(value){return Object.prototype.hasOwnProperty.call(COURSES,value)?value:"forest";}
export function adventureFor(value,zoneIndex=0,completed=false){
  const id=courseId(value), course=COURSES[id];
  const step=Math.min(ZONES.length-1,Math.max(0,Number.isInteger(zoneIndex)?zoneIndex:0));
  // ZONES は表4・裏4・かみ合わせ4・前歯3。最後の描画ステップと完走は別。
  const chapter=completed?4:Math.min(3,Math.floor(step/4));
  return {id,course,step,chapter,completed,scene:completed?course.goal:course.chapters[chapter],
    progress:completed?1:(step+.5)/ZONES.length};
}

// すべてオリジナルの小さなベクターイラスト。外部素材・フォント不要。
const star=(x,y,r,fill="#ffdc79")=>`<path fill="${fill}" d="M${x} ${y-r}l${r*.27} ${r*.73} ${r*.73} ${r*.27} -${r*.73} ${r*.27} -${r*.27} ${r*.73} -${r*.27} -${r*.73} -${r*.73} -${r*.27} ${r*.73} -${r*.27}Z"/>`;
const tree=(x,y,s=1)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-2 2H2V15H-2Z" fill="#86604a"/><path d="M0 -25 13 -7H7L19 4H-19L-7 -7H-13Z" fill="#337d63"/><path d="M0 -25 0 4H-19L-7 -7H-13Z" fill="#469775"/></g>`;
const coral=(x,y,s=1,color="#f18f89")=>`<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"><path d="M0 2V-23 M-16 -18v8L0 -4 M14 -17v8L0 -2 M-8 -29v9L0 -14 M8 -29v8L0 -14"/></g>`;
const plant=(x,y,s=1)=>`<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#2c9f88" stroke-width="5" stroke-linecap="round"><path d="M0 0Q-15 -11 -7 -30T-15 -49 M4 0Q18 -9 10 -24T19 -45"/></g>`;
const shell=(x,y)=>`<g transform="translate(${x} ${y})"><path d="M-12 0C-26 -21 -3 -27 0 -16 3 -27 26 -21 12 0Z" fill="#ffd69a" stroke="#ae6f70" stroke-width="1.6"/><path d="M-11 -17 0 0 11 -17 M0 -16V0" fill="none" stroke="#ae6f70" stroke-width="1.3"/></g>`;
function forest(chapter){
  const air='<rect width="360" height="100" fill="#e0f2d8"/><circle cx="302" cy="18" r="13" fill="#ffd071"/><path d="M0 43Q68 2 144 51Q221 10 360 42V100H0Z" fill="#b3d6a9"/>';
  const ground='<path d="M0 70Q89 51 172 70T360 64V100H0Z" fill="#8ebf89"/><path d="M0 77Q90 71 180 77T360 75V100H0Z" fill="#d7c5a0"/>';
  const scenes=[
    tree(25,57,1.25)+tree(78,62,.9)+tree(250,56,1.3)+tree(326,64,1.08),
    '<path d="M198 37Q163 52 190 67T166 100H223Q247 72 216 59T238 37Z" fill="#65cbd7"/><path d="M160 77Q205 60 247 77V85H160Z" fill="#af7d4d"/><path d="M179 73v14 M196 68v15 M214 67v18 M232 72v15" stroke="#745137" stroke-width="2"/>'+tree(58,57)+tree(303,57,1.2),
    '<path d="M40 68 122 17 151 36 205 3 285 71Z" fill="#638d85"/><path d="M170 38 205 3 244 39 218 27 205 35 190 26Z M101 30 122 17 139 35 122 30Z" fill="#f6f3e5"/>'+tree(25,65,.7)+tree(328,60,1.1),
    '<path d="M20 57Q85 20 147 60T360 34V73H0Z" fill="#7eb47d"/>'+tree(30,64,.9)+tree(304,52,1.65)+star(273,22,6),
    '<path d="M150 67Q196 26 244 67Z" fill="#72a56b"/><path d="M202 64V38" stroke="#5f6440" stroke-width="4" stroke-linecap="round"/><path d="M202 45Q168 45 177 24Q202 25 202 45 M202 45Q203 18 227 23Q237 42 202 45" fill="#397f56"/>'+tree(18,58,1.2)+tree(320,55,1.3)+star(245,22,8)+star(146,26,6),
  ];
  return air+ground+scenes[chapter];
}
function ocean(chapter){
  const air='<rect width="360" height="100" fill="#c9eef4"/><path d="M0 18Q35 23 70 16T140 19T210 15T280 18T360 14V100H0Z" fill="#82cfdf"/><path d="M0 79Q70 55 155 78T360 63V100H0Z" fill="#f3d9a6"/>';
  const bubbles='<g fill="none" stroke="#eefbff" stroke-width="1.5"><circle cx="35" cy="27" r="4"/><circle cx="49" cy="16" r="3"/><circle cx="281" cy="41" r="5"/><circle cx="295" cy="26" r="3"/></g>';
  const fish=(x,y)=>`<g transform="translate(${x} ${y})"><path d="M-10 0 -19 -7V7Z" fill="#f5a863"/><ellipse rx="12" ry="6" fill="#ffca77"/><circle cx="6" cy="-1" r="1.5" fill="#263f50"/></g>`;
  const scenes=[
    shell(48,73)+plant(299,69,.65)+fish(221,36)+bubbles,
    plant(30,76,1.1)+plant(72,75,.72)+plant(275,75,1.2)+plant(326,75,.9)+fish(198,24)+bubbles,
    '<path d="M95 79Q92 22 147 21Q204 22 218 79Z" fill="#537f93"/><path d="M121 79Q120 38 152 38Q185 38 190 79Z" fill="#386578"/>'+shell(44,76)+shell(243,72)+shell(309,75)+bubbles,
    coral(48,72,1)+coral(299,75,1.2,"#ab88cc")+plant(252,75,.75)+fish(182,31)+bubbles,
    coral(28,75,1.2)+coral(112,77,1.25,"#b18bd4")+coral(247,74,1.5)+coral(321,75,1.15,"#ab88cc")+fish(186,33)+bubbles,
  ];
  return air+scenes[chapter];
}
function space(chapter){
  const air='<rect width="360" height="100" fill="#233752"/><path d="M0 70Q85 51 173 69T360 65V100H0Z" fill="#3e5374"/><g fill="#c8ddf7"><circle cx="20" cy="15" r="2"/><circle cx="64" cy="38" r="1.5"/><circle cx="137" cy="10" r="2"/><circle cx="237" cy="21" r="1.5"/><circle cx="325" cy="10" r="2"/></g>';
  const scenes=[
    '<circle cx="52" cy="43" r="28" fill="#6bc5de"/><path d="M38 24 59 20 72 34 54 40 46 60 33 47 28 33Z" fill="#7bbe8c"/><path d="M79 47 72 61 59 68 61 51Z" fill="#7bbe8c"/>'+star(300,30,11),
    '<circle cx="258" cy="30" r="25" fill="#e7d8b3"/><circle cx="249" cy="20" r="7" fill="#b1a8ad"/><circle cx="268" cy="38" r="5" fill="#b1a8ad"/><circle cx="241" cy="38" r="3.5" fill="#b1a8ad"/>'+star(60,30,9),
    '<g transform="translate(266 32) rotate(-19)"><ellipse rx="43" ry="10" fill="none" stroke="#ceac89" stroke-width="7"/><circle r="25" fill="#d5ae78"/><path d="M-21 -12H21 M-25 -3H25 M-23 7H23" stroke="#e9c891" stroke-width="5"/><path d="M-43 0Q-4 16 43 0" fill="none" stroke="#f4d7a1" stroke-width="6"/></g>'+star(58,21,8),
    star(30,36,9)+star(97,21,9)+star(217,36,15)+star(302,16,8)+star(331,43,5),
    '<circle cx="205" cy="40" r="31" fill="#71839a"/>'+star(205,39,30)+star(130,15,9)+star(271,15,7)+star(292,49,9)+star(63,35,7),
  ];
  return air+scenes[chapter];
}
const scenery={forest,ocean,space};
function travelerDrawing(hero){
  // 左から右へ進む。目立つ輪郭は背景の色に関係なく読める。
  if(hero==="fox")return '<g stroke="#714632" stroke-width="1.5" stroke-linejoin="round"><path d="M19 22Q-1 27 3 12Q12 12 19 18" fill="#eaa55c"/><path d="M3 12 8 12 11 18 4 19Z" fill="#fff0ba"/><ellipse cx="25" cy="21" rx="11" ry="7" fill="#eaa55c"/><path d="M21 27V30H26 M33 27V30H38" fill="none" stroke-linecap="round"/><path d="M25 13 25 3 34 8 42 5 43 15Q46 23 34 24Q23 25 23 18Z" fill="#edaa60"/><path d="M26 18 37 14 43 19Q43 24 34 24Z" fill="#fff1cc"/><circle cx="37" cy="14" r="1.7" fill="#3e332c" stroke="none"/><rect x="16" y="12" width="11" height="13" rx="3" fill="#6ca785"/><path d="M20 13V8Q11 6 12 1Q20 1 20 8" fill="#408864" stroke="#4d7658"/></g>';
  if(hero==="turtle")return '<g stroke="#255f54" stroke-width="1.7" stroke-linejoin="round"><path d="M13 20Q1 25 10 29L22 26 M27 23Q29 35 36 27L36 18" fill="#94cf9c"/><ellipse cx="23" cy="18" rx="17" ry="11" fill="#3c9b81"/><path d="M23 8 32 13 29 22 18 24 13 15Z M23 8V18 M13 15 23 18 32 13 M18 24 23 18 29 22" fill="none" stroke="#d5e6af"/><circle cx="41" cy="15" r="7" fill="#b7dda4"/><circle cx="43" cy="13" r="1.5" fill="#254a48" stroke="none"/></g>';
  return '<g stroke="#44546c" stroke-width="1.6" stroke-linejoin="round"><path d="M13 12 2 9 5 16 2 23 13 20" fill="#ffc36b"/><path d="M14 11 8 4 26 6 27 12 M14 21 8 28 26 26 27 20" fill="#ea8885"/><path d="M9 16Q30 -1 46 16Q30 33 9 16Z" fill="#faf5e8"/><path d="M34 6Q42 10 46 16Q42 22 34 26Z" fill="#e98080"/><circle cx="27" cy="16" r="5" fill="#79c8de"/></g>';
}
export const travelerSVG=hero=>`<svg viewBox="0 0 48 32" aria-hidden="true" focusable="false">${travelerDrawing(hero)}</svg>`;
export function sceneSVG(value,chapter,{showTraveler=false,wide=false,thumbnail=false}={}){
  const id=courseId(value);
  const n=Math.max(0,Math.min(4,Number.isInteger(chapter)?chapter:0));
  return `<svg viewBox="0 0 360 100" preserveAspectRatio="${wide?"none":thumbnail?"xMidYMid slice":"xMidYMid meet"}" aria-hidden="true" focusable="false">${scenery[id](n)}
    ${showTraveler?`<g transform="translate(${thumbnail?137:n===4?138:156} ${thumbnail?30:50}) scale(${thumbnail?1.9:1.12})">${travelerDrawing(COURSES[id].hero)}</g>`:""}</svg>`;
}
