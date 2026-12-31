// 星の旅の表示層。ゲーム内「ひこう」と地球からの実距離（光年）は区別する。
import { slotLabel } from "../util.js";
import { destinations, equipment, getDestination, getDestinationCourse, journeyTarget, journeyCourse, flightMultiplier, fullFlight, remaining, visitedCount, BASE_FLIGHT, difficulty, targetDistance, nextFlight } from "../stellar.js";
import { EXPLORE_LABELS } from "../exploration-data.js";
import { travelerSVG } from "./adventure.js";

const $=s=>document.querySelector(s);
const text=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=v=>Number.isFinite(v)?Math.max(0,v):0;
const tone=v=>/^#[0-9a-f]{6}$/i.test(v)?v:"#fdd17d";
const sourceURL=v=>typeof v==="string"&&/^https:\/\/(?:[a-z0-9-]+\.)*(?:nasa\.gov|esa\.int)(?:\/|$)/i.test(v)?text(v):"";
const starFor=(id,course="space")=>getDestination(id)||destinations(course)[0];
const labels=course=>EXPLORE_LABELS[journeyCourse(course)||"space"];
const progress=(state,star)=>Math.max(0,Math.min(targetDistance(state,star.id),num(state.routes?.[star.id])));
const percent=(state,star)=>Math.round(100*progress(state,star)/Math.max(1,targetDistance(state,star.id)));
function starArt(star){
  const color=tone(star.color);
  return `<svg class="stellar-star-art" viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <circle cx="48" cy="48" r="42" fill="${color}" opacity=".045"/>
    <circle cx="48" cy="48" r="32" fill="${color}" opacity=".12" stroke="${color}" stroke-opacity=".45" stroke-dasharray="3 5"/>
    <path d="M48 6v15m0 54v15M6 48h15m54 0h15M18 18l13 13m34 34 13 13M18 78l13-13m34-34 13-13" stroke="${color}" stroke-width="2" stroke-linecap="round" opacity=".65"/>
    <circle cx="48" cy="48" r="24" fill="${color}" opacity=".96"/>
    <circle cx="48" cy="48" r="17" fill="${color}" stroke="#fff6d6" stroke-opacity=".65" stroke-width="1.4"/>
    <circle cx="42" cy="42" r="9" fill="#fff9e7" opacity=".7"/>
    <path d="M31 54q16 7 27-10m-19 19q15 3 25-11" fill="none" stroke="#fff9e7" opacity=".38" stroke-linecap="round" stroke-width="2"/>
  </svg>`;
}
const journeyIcons={
  "forest-stump": "<path d=\"M-13 8h26l-3 12h-20Z\" fill=\"#ad8660\"/><path d=\"M0 9V-5M0 1Q-20 0-15-13Q0-13 0 1M0-4Q7-20 18-14Q19-2 0-4\" fill=\"#a7e796\" stroke=\"#427a50\" stroke-width=\"2\"/>",
  "forest-bridge": "<path d=\"M-25 12Q0-21 25 12\" fill=\"none\" stroke=\"#98bdaa\" stroke-width=\"10\"/><path d=\"M-25 12h50M-14 3v9M0-4v16M14 3v9\" stroke=\"#556b69\" stroke-width=\"2\"/><path d=\"M-25 20Q-15 16-5 20T15 20T25 20\" stroke=\"#79dbe1\" fill=\"none\" stroke-width=\"3\"/>",
  "forest-squirrel": "<path d=\"M-6 15Q-30 18-24-7Q-19-22-4-18Q10-15 0 0\" fill=\"#dca479\" stroke=\"#865d42\" stroke-width=\"2\"/><ellipse cx=\"8\" cy=\"8\" rx=\"13\" ry=\"11\" fill=\"#e7b482\"/><circle cx=\"14\" cy=\"-8\" r=\"10\" fill=\"#e7b482\"/><path d=\"M9-15l3-9 5 9\" fill=\"#ad7956\"/><circle cx=\"18\" cy=\"-9\" r=\"2\" fill=\"#263331\"/>",
  "forest-sunlight": "<circle cy=\"-10\" r=\"12\" fill=\"#ffdd82\"/><path d=\"M-28 14Q-12-2 4 10Q20-6 28 14Z\" fill=\"#80b875\"/><path d=\"M-15 15V5M5 14V3M18 15V8\" stroke=\"#cde593\" stroke-width=\"2\"/><g fill=\"#ffe6a3\"><circle cx=\"-15\" cy=\"5\" r=\"4\"/><circle cx=\"5\" cy=\"3\" r=\"4\"/><circle cx=\"18\" cy=\"8\" r=\"4\"/></g>",
  "forest-rain": "<ellipse cy=\"12\" rx=\"25\" ry=\"10\" fill=\"#6dc4d8\"/><path d=\"M0-23C-13-3-11 4 0 5C11 4 13-3 0-23Z\" fill=\"#c7ecf6\"/><path d=\"M-19 12q9-9 18 0q-9 9-18 0Z\" fill=\"#b1d993\"/>",
  "forest-owl": "<path d=\"M-20 21V-22H20V21Z\" rx=\"6\" fill=\"#856a4a\"/><ellipse cy=\"3\" rx=\"17\" ry=\"20\" fill=\"#d8b584\"/><path d=\"M-16-8l0-13 10 9M16-8v-13L6-12\" fill=\"#d8b584\"/><g fill=\"#fff6c5\"><circle cx=\"-7\" cy=\"-2\" r=\"7\"/><circle cx=\"7\" cy=\"-2\" r=\"7\"/></g><g fill=\"#332e2c\"><circle cx=\"-7\" cy=\"-2\" r=\"3\"/><circle cx=\"7\" cy=\"-2\" r=\"3\"/></g><path d=\"M-3 5h6L0 10Z\" fill=\"#da9352\"/>",
  "forest-firefly": "<path d=\"M-28 20Q-9 0 28 17\" stroke=\"#77bd83\" stroke-width=\"5\" fill=\"none\"/><g fill=\"#ffd981\"><circle cx=\"-12\" cy=\"-12\" r=\"6\"/><circle cx=\"12\" cy=\"-4\" r=\"4\"/><circle cx=\"19\" cy=\"-20\" r=\"3\"/></g><ellipse cx=\"-12\" cy=\"-12\" rx=\"13\" ry=\"10\" fill=\"#ffd981\" opacity=\".18\"/>",
  "forest-cloud": "<path d=\"M-27 20L-7-11 8 13 21-3 28 20Z\" fill=\"#8bb6a6\"/><path d=\"M-24-10Q-24-20-12-19Q-8-30 5-24Q20-24 21-12Q31-4 18 1H-14Q-29 1-24-10Z\" fill=\"#def0f1\"/>",
  "forest-ancient": "<path d=\"M-5-6H5L12 23H-12Z\" fill=\"#b49168\"/><path d=\"M-26-1Q-30-15-16-19Q-8-30 5-21Q22-27 27-11Q34 4 12 8H-14Q-28 10-26-1Z\" fill=\"#91c288\"/><path d=\"M0 21V-8M0 3l-12-9M1 1l12-11\" stroke=\"#805e49\" stroke-width=\"3\"/>",
  "ocean-tidepool": "<ellipse cy=\"13\" rx=\"26\" ry=\"9\" fill=\"#79cdde\"/><ellipse cy=\"1\" rx=\"16\" ry=\"11\" fill=\"#f4a18e\"/><path d=\"M-13-1l-12-12-4 8 10 9M13-1l12-12 4 8-10 9M-12 6l-10 8M12 6l10 8\" stroke=\"#e98b7e\" stroke-width=\"4\" fill=\"none\" stroke-linecap=\"round\"/><g fill=\"#f8f4d8\"><circle cx=\"-6\" cy=\"-6\" r=\"4\"/><circle cx=\"6\" cy=\"-6\" r=\"4\"/></g>",
  "ocean-eelgrass": "<path d=\"M-25 22h50\" stroke=\"#d4bd8a\" stroke-width=\"5\"/><path d=\"M-15 20Q-24-9-12-22M-5 20Q6-5-2-24M7 20Q2-4 17-19M15 20Q29 2 20-11\" stroke=\"#8cdbb5\" stroke-width=\"5\" fill=\"none\" stroke-linecap=\"round\"/>",
  "ocean-shellbay": "<path d=\"M0 21Q-35 1-24-16Q-14-28 0-15Q14-28 24-16Q35 1 0 21Z\" fill=\"#eac49d\" stroke=\"#ad795b\" stroke-width=\"2\"/><path d=\"M0 21V-20M0 21L-17-17M0 21L17-17M0 21L-27 0M0 21L27 0\" stroke=\"#c28d68\" fill=\"none\" stroke-width=\"2\"/>",
  "ocean-jelly": "<path d=\"M-24 0Q-22-26 0-26Q22-26 24 0Z\" fill=\"#e0bbf2\" stroke=\"#b38cdb\" stroke-width=\"2\"/><path d=\"M-16 1Q-22 10-16 24M-7 1Q1 13-7 24M5 1Q-4 13 5 24M15 1Q22 13 15 24\" stroke=\"#dabaf0\" stroke-width=\"3\" fill=\"none\"/>",
  "ocean-sardines": "<g fill=\"#abd9f0\" stroke=\"#689eae\" stroke-width=\"1.5\"><path d=\"M-25-13l7-5v4Q-7-22 1-13Q-7-5-18-12v4Z\"/><path d=\"M-4 2l8-5v4Q17-8 26 2Q17 10 4 3v4Z\"/><path d=\"M-24 18l8-5v4Q-3 8 7 18Q-3 26-16 19v4Z\"/></g>",
  "ocean-arch": "<path d=\"M-26 22V-4Q-24-26-9-24Q3-23 6-8Q8-24 18-21Q29-18 27 22H17V5Q17-6 12 5V22H-5V0Q-10-13-16 0V22Z\" fill=\"#91a8b4\" stroke=\"#607b87\" stroke-width=\"2\"/>",
  "ocean-sunbeam": "<path d=\"M-28-20Q-10-29 0-20T28-20\" stroke=\"#bfe8ec\" stroke-width=\"4\" fill=\"none\"/><path d=\"M-17-20L-25 15H-9L-9-20M0-20L-6 22H8L5-20M17-20L11 15H28L21-20\" fill=\"#fff0a0\" opacity=\".72\"/><path d=\"M-28 23h56\" stroke=\"#e0c89a\" stroke-width=\"5\"/>",
  "ocean-anemone": "<path d=\"M-26 23h52M-16 23Q-25-2-15-5M-8 23Q-13 5-4-9M4 23Q14 5 8-8M14 23Q23 9 18-5\" fill=\"none\" stroke=\"#d39bc2\" stroke-width=\"5\" stroke-linecap=\"round\"/><ellipse cx=\"1\" cy=\"-10\" rx=\"19\" ry=\"10\" fill=\"#f2a26b\"/><path d=\"M-18-10l-11-8v16Z\" fill=\"#f2a26b\"/><path d=\"M-5-18v16M8-18v16\" stroke=\"#fff2be\" stroke-width=\"4\"/><circle cx=\"15\" cy=\"-11\" r=\"2\" fill=\"#26344a\"/>",
  "ocean-coral": "<path d=\"M0 24V-21M0-1L-20-12v-12M0 6L21-8v-13M-12-7v-13M12-2v-17\" fill=\"none\" stroke=\"#ffa5b4\" stroke-width=\"5\" stroke-linecap=\"round\"/><path d=\"M-18 24v-6l-8-8M18 24v-7l8-10\" fill=\"none\" stroke=\"#c9b0eb\" stroke-width=\"5\" stroke-linecap=\"round\"/>",
  "forest-compass": "<circle r=\"22\" fill=\"#d9ca90\" stroke=\"#896f4d\" stroke-width=\"3\"/><path d=\"M7-16 0 3-7 16-1-3Z\" fill=\"#528f81\" stroke=\"#424e40\" stroke-width=\"1.5\"/>",
  "forest-cart": "<path d=\"M-24-12h38l-5 21h-28Z\" fill=\"#b5d99a\" stroke=\"#749562\" stroke-width=\"2\"/><path d=\"M14-12l11-8\" stroke=\"#d5c398\" stroke-width=\"4\"/><circle cx=\"-13\" cy=\"17\" r=\"7\" fill=\"#a9926a\"/><circle cx=\"8\" cy=\"17\" r=\"7\" fill=\"#a9926a\"/>",
  "forest-balloon": "<ellipse cy=\"-8\" rx=\"20\" ry=\"22\" fill=\"#efdca1\"/><path d=\"M-20-8H20M-12-27Q-2-9-12 11M12-27Q2-9 12 11\" stroke=\"#c2b071\" stroke-width=\"2\" fill=\"none\"/><path d=\"M-8 12l3 13h10l3-13\" fill=\"#a07c56\" stroke=\"#d7c29b\" stroke-width=\"2\"/>",
  "ocean-compass": "<circle r=\"22\" fill=\"#9cdfe6\" stroke=\"#3c9ba5\" stroke-width=\"3\"/><path d=\"M7-16 0 3-7 16-1-3Z\" fill=\"#f5cc7e\" stroke=\"#355f70\" stroke-width=\"1.5\"/>",
  "ocean-lens": "<path d=\"M-25-8h50v16h-50Z\" fill=\"#5a9cae\" stroke=\"#a5e8e8\" stroke-width=\"2\"/><rect x=\"-22\" y=\"-12\" width=\"18\" height=\"24\" rx=\"7\" fill=\"#b1e7e8\" stroke=\"#588c9f\" stroke-width=\"2\"/><rect x=\"4\" y=\"-12\" width=\"18\" height=\"24\" rx=\"7\" fill=\"#b1e7e8\" stroke=\"#588c9f\" stroke-width=\"2\"/>",
  "ocean-propeller": "<circle r=\"7\" fill=\"#f2d492\"/><path d=\"M-5-5Q-30-30-24-6Q-20 6-5 5M5 5Q30 30 24 6Q20-6 5-5M5-5Q30-20 12-27Q2-28-4-6\" fill=\"#a1e2e4\" stroke=\"#4f9aa9\" stroke-width=\"2\"/><circle cx=\"23\" cy=\"-20\" r=\"4\" fill=\"none\" stroke=\"#dcf7ff\" stroke-width=\"1.5\"/>"
};
const journeyIcon=id=>journeyIcons[id]||'';
const travelerFor=course=>travelerSVG(course==='forest'?'fox':course==='ocean'?'turtle':'rocket');
function destinationArt(destination,course){
  if(course==="space")return starArt(destination);
  const color=tone(destination.color);
  return `<svg class="stellar-star-art" viewBox="0 0 96 96" aria-hidden="true" focusable="false"><circle cx="48" cy="48" r="43" fill="${color}" opacity=".12"/><circle cx="48" cy="48" r="35" stroke="${color}" stroke-width="2" stroke-dasharray="4 5" fill="${color}" fill-opacity=".18"/><g transform="translate(48 48) scale(1.08)">${journeyIcon(destination.id)}</g></svg>`;
}
function landRoute(state,destination,course){
  const pct=percent(state,destination),x=29+222*pct/100;
  const forest=course==="forest", color=tone(destination.color);
  const landscape=forest?'<path d="M0 49Q40 19 100 52T205 45T300 33V80H0Z" fill="#376953" opacity=".6"/><path d="M0 63Q62 37 131 66T300 57V80H0Z" fill="#5d9770" opacity=".50"/>':'<path d="M0 26Q40 14 80 26T160 26T240 26T300 20V80H0Z" fill="#287f91" opacity=".44"/><path d="M0 64Q73 45 150 64T300 57V80H0Z" fill="#8cb5bb" opacity=".35"/>';
  const traveler=travelerFor(course).replace("<svg ","<svg x=\""+(x-15)+"\" y=\"29\" width=\"30\" height=\"20\" ");
  return `<svg class="stellar-route-art" viewBox="0 0 300 80" role="img" aria-label="ゲーム内ルート：${pct}%">${landscape}<circle cx="29" cy="40" r="12" fill="#264953" stroke="#c1e5d4"/><path d="M29 40H251" stroke="#afc9d2" stroke-width="2" stroke-dasharray="4 5" stroke-linecap="round"/><path d="M29 40H${x}" stroke="#b3f3bb" stroke-width="3" stroke-linecap="round"/><circle cx="259" cy="40" r="17" fill="${color}33" stroke="${color}" stroke-width="1.5"/><g transform="translate(259 40) scale(.5)">${journeyIcon(destination.id)}</g>${traveler}<text x="29" y="70" text-anchor="middle" fill="#d2efed" font-size="10">出発</text><text x="259" y="70" text-anchor="middle" fill="#d2efed" font-size="10">目印</text></svg>`;
}
function rocketArt(){
  return `<g stroke-linejoin="round"><path d="M-12 4-24 0l12-4" fill="#ffb574"/><path d="M-8-7Q6-8 15 0Q6 8-8 7Z" fill="#e7f0f8" stroke="#8ed2db" stroke-width="1.5"/><circle cx="4" cy="0" r="3" fill="#63bdcf"/><path d="m-8-5-9-4 2 8 7 1m0 5-9 4 2-8 7-1" fill="#f78f78" stroke="#ffbaa4"/></g>`;
}
function routeIllustration(state,star,course){
  if(course!=="space")return landRoute(state,star,course);
  const pct=percent(state,star), x=29+222*pct/100;
  return `<svg class="stellar-route-art" viewBox="0 0 300 80" role="img" aria-label="ゲーム内航路：${pct}%">
    <g fill="#b7cde8" opacity=".7"><circle cx="32" cy="13" r="1.2"/><circle cx="76" cy="66" r="1.5"/><circle cx="133" cy="14" r="1.5"/><circle cx="202" cy="63" r="1.1"/><circle cx="234" cy="11" r="1"/><circle cx="283" cy="68" r="1.5"/></g>
    <circle cx="29" cy="40" r="12" fill="#315c87" stroke="#77c9e8" stroke-width="1.6"/><path d="M20 35l9-3 6 3-5 4-6 7-3-4Z" fill="#8ccea8"/>
    <path d="M29 40H251" stroke="#6c82a3" stroke-width="2" stroke-dasharray="4 5" stroke-linecap="round"/><path d="M29 40H${x}" stroke="#79d7ca" stroke-width="3" stroke-linecap="round"/>
    <circle cx="259" cy="40" r="20" fill="${tone(star.color)}" opacity=".15"/><circle cx="259" cy="40" r="12" fill="${tone(star.color)}"/><circle cx="255" cy="36" r="5" fill="#fff8df" opacity=".68"/>
    <g transform="translate(${x} 40)">${rocketArt()}</g>
    <text x="29" y="70" text-anchor="middle" fill="#b8cde5" font-size="10">基地</text><text x="259" y="70" text-anchor="middle" fill="#b8cde5" font-size="10">星</text>
  </svg>`;
}
function progressBar(state,star){
  const pct=percent(state,star);
  return `<div class="stellar-progress" role="progressbar" aria-label="${text(star.name)}へのゲーム内ルート" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>`;
}

export function renderStellarStart(state,{blocked=false,course="space"}={}){
  const el=$("#stellar-start-status");
  if(!el)return;
  const meta=labels(course), diff=difficulty(course), title=$("#stellar-start-title"), icon=$("#stellar-entry-art"), entry=$("#btn-stellar");
  if(title)title.textContent=meta.atlas+"・"+(course==="space"?"宇宙船":"道具")+" ｜ "+diff.label;
  if(icon)icon.innerHTML=travelerFor(course);
  if(entry)entry.dataset.course=course;
  if(blocked||!state){el.textContent="ぼうけんの記録を確認する";return;}
  const star=starFor(journeyTarget(state,course),course), rem=remaining(state,star.id);
  el.textContent=`${num(state.points)} P・${star.name.replace("プロキシマ・ケンタウリ","プロキシマ")}${rem?`（あと${rem}）`:" 到着！ 次の行き先をえらぼう"}`;
}

function renderStarCard(state,star,blocked,course){
  const rem=remaining(state,star.id), reached=rem===0, selected=journeyTarget(state,course)===star.id, href=sourceURL(star.source);
  const label=reached?"✓ とうちゃく！":selected?"えらんでいる行き先":"ここへ いく";
  return `<article class="stellar-star-card${selected?" selected":""}${reached?" reached":""}" data-star-card="${text(star.id)}" tabindex="-1">
    <div class="star-card-head">${destinationArt(star,course)}
      <div class="star-card-info">${reached?'<span class="stellar-badge done">✓ とうちゃく済み</span>':selected?'<span class="stellar-badge selected">いまの 行き先</span>':'<span class="stellar-badge">まだ見ぬ場所</span>'}
      <h4>${text(star.name)}</h4><p>${course==="space"?"地球から "+text(star.ly):"ゲームの中の目印"}</p></div>
    </div>
    <p class="star-description">${text(star.description)}</p>
    ${progressBar(state,star)}
    <div class="stellar-card-distance"><small>ゲーム内距離 ${num(targetDistance(state,star.id))} ${labels(course).unit}</small><strong>${reached?"到着！":`あと ${num(rem)} ${labels(course).unit}`}</strong></div>
    <div class="star-card-actions"><button type="button" data-target="${text(star.id)}" aria-pressed="${selected}" ${blocked||reached||selected?"disabled":""}>${label}</button>
    ${href?`<a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${text(star.name)}の出典（新しいタブ）">出典 ↗</a>`:""}</div>
  </article>`;
}
function moduleIcon(index){
  const parts=[
    '<path d="M12 11h20v13l-6 8h-8l-6-8Z" fill="#8cd3e0" stroke="#e0f6f8" stroke-width="1.4"/><path d="M18 32h8l-4 8Z" fill="#ffb16d"/><path d="M16 16h12M16 20h12" stroke="#285373" stroke-width="2"/>',
    '<path d="M20 6h4v31h-4Z" fill="#e3f0fb"/><path d="M22 10 5 28l13 4 4-11 4 11 13-4Z" fill="#c3a7f6" stroke="#f0daff" stroke-width="1.4"/><circle cx="22" cy="21" r="3" fill="#ffcf83"/>',
    '<circle cx="22" cy="22" r="14" fill="#533d89" stroke="#b9a7ff" stroke-width="2"/><ellipse cx="22" cy="22" rx="19" ry="8" transform="rotate(-35 22 22)" fill="none" stroke="#5dd9dc" stroke-width="2"/><path d="m22 12 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#fff4c7"/>'
  ];
  return `<svg viewBox="0 0 44 44" aria-hidden="true" focusable="false">${parts[index%parts.length]}</svg>`;
}
function renderUpgradeCard(state,up,index,blocked,course){
  const level=state.upgrades.filter(id=>id===up.id).length, bought=level>0, affordable=state.points>=up.cost;
  const current=fullFlight(state,course), next=nextFlight(state,up.id);
  return `<article class="stellar-upgrade-card${bought?" owned":""}" data-upgrade-card="${text(up.id)}" tabindex="-1">
    <span class="upgrade-icon">${course==="space"?moduleIcon(index):`<svg viewBox="-32 -32 64 64" aria-hidden="true" focusable="false">${journeyIcon(up.id)}</svg>`}</span><div class="upgrade-main"><h4>${text(up.name)} ${bought?'<span class="stellar-badge done">Lv.'+level+'</span>':'<span class="stellar-badge">未そうび</span>'}</h4>
    <p>${text(up.description)}</p><p class="upgrade-effect"><strong>${fullFlight(state,course)} → ${next}</strong> ${labels(course).unit} <small>（+ ${next-current}！）</small></p></div>
    <button type="button" data-upgrade="${text(up.id)}" data-level="${level}" ${blocked||!affordable?"disabled":""}>${affordable?`${num(up.cost)} P で Lv.${level+1} に強化`:`Lv.${level+1} には ${num(up.cost)} P 必要`}</button>
  </article>`;
}

export function renderStellar(state,{message="",blocked=false,course="space"}={}){
  course=journeyCourse(course)||"space";const meta=labels(course),items=equipment(course),places=destinations(course),diff=difficulty(course);
  const screen=$("#screen-stellar"),title=$("#stellar-title");if(screen)screen.dataset.course=course;if(title)title.textContent=meta.icon+" "+meta.title;
  // A failed write/read must not show working purchase or target buttons.
  const root=$("#stellar-content"), notice=$("#stellar-notice");
  if(!root)return;
  const focused=globalThis.document?.activeElement?.dataset;
  const activeTarget=focused?.target, activeUpgrade=focused?.upgrade;
  if(notice){notice.textContent=message||(blocked?"ぼうけんの記録を読み書きできませんでした。これまでの記録はそのままです。":"");notice.hidden=!notice.textContent;}
  if(!state){root.innerHTML='<p class="stellar-empty">ぼうけんの記録を確認できませんでした。</p>';return;}
  const star=starFor(journeyTarget(state,course),course), rem=remaining(state,star.id), flight=fullFlight(state,course), multi=flightMultiplier(state,course);
  root.innerHTML=`<div class="explore-tabs" role="group" aria-label="ぼうけんのコース">${Object.entries(EXPLORE_LABELS).map(([id,m])=>`<button type="button" data-course-map="${id}" aria-pressed="${id===course}"><span class="explore-tab-icon" aria-hidden="true">${travelerFor(id)}</span>${m.name}</button>`).join("")}</div><section class="stellar-hero" aria-label="いまのぼうけん">
    <div class="stellar-hero-main"><div class="stellar-eyebrow">${meta.traveler}の じゅんび <span class="difficulty-badge" aria-label="難易度 ${diff.label}">${"★".repeat(diff.stars)}${"☆".repeat(3-diff.stars)} ${diff.label}</span></div>
    <div class="stellar-metrics"><div><span>たまったポイント</span><strong><span class="point-symbol" aria-hidden="true">✦</span> ${num(state.points)} <small>P</small></strong></div><div><span>とうちゃくした${course==="space"?"星":"場所"}</span><strong>${num(visitedCount(state,course))} <small>/ ${places.length}</small></strong></div><div><span>道具のつよさ</span><strong>×${multi.toFixed(2).replace(/0+$/,"").replace(/\.$/,"")}</strong></div></div>
    <div class="stellar-target-label">${rem===0?"とうちゃくした場所":"いまの 行き先"}</div><h3 class="stellar-target-name">${text(star.name)}</h3>
    ${routeIllustration(state,star,course)}
    ${progressBar(state,star)}
    <div class="stellar-target-rem"><span>ゲーム内ルート ${progress(state,star)} / ${targetDistance(state,star.id)} ${meta.unit}</span><strong>${rem===0?"✓ とうちゃく！":`あと ${num(rem)} ${meta.unit}`}</strong></div>
    </div><div class="stellar-hero-side"><div class="stellar-range"><div><span>基本の道のり</span><strong>${BASE_FLIGHT} <small>${meta.unit}</small></strong></div><span aria-hidden="true" class="range-arrow">→</span><div><span>強化した道のり</span><strong>${flight} <small>${meta.unit}</small></strong></div></div>
    <p class="stellar-safety">ふだんの歯みがき3分で 30 P と基本30のゲーム内の道のり。朝・昼・夜それぞれ最大30P、どのコースでも同じ P がたまるよ。昼は11〜15時前だよ。カメラなしでも同じだよ。道具の効果はこのコースだけ。<br><strong>${diff.curve}</strong></p>
    ${state.starterPoints?`<p class="stellar-starter">これまでの距離からの初回交換：+${num(state.starterPoints)} P</p>`:""}
    <nav class="stellar-jump" aria-label="ぼうけんメニュー"><a href="#stellar-atlas">${meta.icon} 行き先をえらぶ</a><a href="#stellar-shop">⚙ 道具を強化</a></nav></div>
  </section>
  <div class="stellar-columns">
  <section id="stellar-atlas" class="stellar-atlas"><div class="stellar-section-head"><span>ADVENTURE MAP</span><h3>${meta.atlas}</h3><p>好きな行き先をえらべるよ。<br>${course==="space"?"ゲームの距離（ひこう）と、本当の距離（光年）は別だよ。":"ゲームだけの架空の目印と道のりだよ。"}</p></div>
    <div class="stellar-star-grid">${places.map(s=>renderStarCard(state,s,blocked,course)).join("")}</div>
  </section>
  <section id="stellar-shop" class="stellar-shop"><div class="stellar-section-head"><span>WORKSHOP</span><h3>${meta.shop}</h3><p>3コース共通の P を使うよ。同じ P で何度でもレベルアップ！ ${diff.curve}。</p></div>
    <div class="stellar-shop-balance"><span>✦ つかえる P</span><strong>${num(state.points)} P</strong></div>
    <div class="stellar-upgrade-list">${items.map((u,i)=>renderUpgradeCard(state,u,i,blocked,course)).join("")}</div>
    <p class="stellar-safety">歯みがきの回数や速さを増やす必要はないよ。ポイントはいつでも使えるよ。</p>
  </section></div>`;
  // Re-rendering after a purchase or destination choice preserves keyboard focus.
  if(activeTarget||activeUpgrade){
    const key=activeTarget?"target":"upgrade", value=activeTarget||activeUpgrade;
    const btn=[...root.querySelectorAll(`button[data-${key}]`)].find(b=>b.dataset[key]===value);
    if(btn){const target=btn.disabled?btn.closest("article"):btn;target?.focus({preventScroll:true});}
  }
}

// Return markup only; the result renderer decides where to attach this summary.
// Claims and purchases are committed by the model/store, never by this view.
export function renderStellarResult(state,outcome,record){
  if(!outcome)return "";
  if(outcome.blocked)return '<div class="stellar-result-panel"><p>ぼうけんの記録を保存できなかったよ。歯みがきの記録とは別だよ。</p></div>';
  if(!state)return "";
  const course=journeyCourse(outcome.course)||getDestinationCourse(outcome.target)||"space", meta=labels(course);
  const points=num(outcome.points), target=outcome.target?starFor(outcome.target,course):null;
  const copy=outcome.duplicate?"きょうの この時間のポイントは もう記録してあるよ。もう磨き直さなくて大丈夫。":points?"ふだんの歯みがきで、どのコースにも使えるポイントをためたよ。":"きょうは ここまで。おつかれさま。";
  return `<div class="stellar-result-panel${outcome.arrived?" stellar-arrived":""}" data-course="${course}">
    <div class="stellar-result-head"><span>${meta.icon} ${meta.title}</span><strong>のこり ${num(state.points)} P</strong></div>
    <div class="stellar-result-metrics"><div><small>今回のポイント</small><strong>+${points} P</strong></div>${target?`<div><small>${course==="space"?"今回の飛距離":"今回の道のり"}</small><strong>+${num(outcome.applied)} <span>${meta.unit}</span></strong></div>`:""}</div>
    ${target?(outcome.arrived?`<div class="stellar-arrival">${destinationArt(target,course)}<div><h3>${text(target.name)}に とうちゃく！</h3><p>${course==="space"?"地球から "+text(target.ly)+"。星のずかんに記録したよ。":text(target.description)+" "+meta.atlas+"に記録したよ。"}</p></div></div>`:`<p class="stellar-result-route">${text(target.name)}${remaining(state,target.id)?" へ":" 到着済み"}<strong>${remaining(state,target.id)?"あと "+remaining(state,target.id)+" "+meta.unit:"✓ とうちゃく"}</strong></p>${progressBar(state,target)}`):""}
    ${target&&num(outcome.flight)>num(outcome.applied)?`<p class="stellar-result-note">今回の道具で進める距離は ${num(outcome.flight)} ${meta.unit}。この行き先までの距離だけを記録したよ。</p>`:""}
    ${target&&remaining(state,target.id)===0?'<p class="stellar-next-destination">次の行き先は、ぼうけんマップで えらべるよ。</p>':""}
    <p class="stellar-result-note">${copy}${Number.isInteger(outcome.slotPoints)?` ${slotLabel(record?.slot)}のポイントは合計 ${outcome.slotPoints}/30P。`:""}</p>
  </div>`;
}
