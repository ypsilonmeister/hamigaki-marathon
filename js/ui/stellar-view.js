// 星の旅の表示層。ゲーム内「ひこう」と地球からの実距離（光年）は区別する。
import { STARS, UPGRADES, getStar, flightMultiplier, fullFlight, remaining, visitedCount, BASE_FLIGHT } from "../stellar.js";

const $=s=>document.querySelector(s);
const text=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=v=>Number.isFinite(v)?Math.max(0,v):0;
const tone=v=>/^#[0-9a-f]{6}$/i.test(v)?v:"#fdd17d";
const sourceURL=v=>typeof v==="string"&&/^https:\/\/(?:[a-z0-9-]+\.)*(?:nasa\.gov|esa\.int)(?:\/|$)/i.test(v)?text(v):"";
const starFor=id=>getStar(id)||STARS[0];
const progress=(state,star)=>Math.max(0,Math.min(star.distance,num(state.routes?.[star.id])));
const percent=(state,star)=>Math.round(100*progress(state,star)/Math.max(1,star.distance));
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
function rocketArt(){
  return `<g stroke-linejoin="round"><path d="M-12 4-24 0l12-4" fill="#ffb574"/><path d="M-8-7Q6-8 15 0Q6 8-8 7Z" fill="#e7f0f8" stroke="#8ed2db" stroke-width="1.5"/><circle cx="4" cy="0" r="3" fill="#63bdcf"/><path d="m-8-5-9-4 2 8 7 1m0 5-9 4 2-8 7-1" fill="#f78f78" stroke="#ffbaa4"/></g>`;
}
function routeIllustration(state,star){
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
  return `<div class="stellar-progress" role="progressbar" aria-label="${text(star.name)}へのゲーム内航路" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>`;
}

export function renderStellarStart(state,{blocked=false}={}){
  const el=$("#stellar-start-status");
  if(!el)return;
  if(blocked||!state){el.textContent="宇宙の記録を確認する";return;}
  const star=starFor(state.target), rem=remaining(state,star.id);
  el.textContent=`${num(state.points)} P・${star.name.replace("プロキシマ・ケンタウリ","プロキシマ")}${rem?`（あと${rem}）`:" 到着"}`;
}

function renderStarCard(state,star,blocked){
  const rem=remaining(state,star.id), reached=rem===0, selected=state.target===star.id, href=sourceURL(star.source);
  const label=reached?"✓ とうちゃく！":selected?"えらんでいる星":"この星へ いく";
  return `<article class="stellar-star-card${selected?" selected":""}${reached?" reached":""}" data-star-card="${text(star.id)}" tabindex="-1">
    <div class="star-card-head">${starArt(star)}
      <div class="star-card-info">${reached?'<span class="stellar-badge done">✓ とうちゃく済み</span>':selected?'<span class="stellar-badge selected">いまの 行き先</span>':'<span class="stellar-badge">まだ見ぬ星</span>'}
      <h4>${text(star.name)}</h4><p>地球から ${text(star.ly)}</p></div>
    </div>
    <p class="star-description">${text(star.description)}</p>
    ${progressBar(state,star)}
    <div class="stellar-card-distance"><small>ゲーム内距離 ${num(star.distance)} ひこう</small><strong>${reached?"到着！":`あと ${num(rem)} ひこう`}</strong></div>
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
function renderUpgradeCard(state,up,index,blocked){
  const level=state.upgrades.filter(id=>id===up.id).length, bought=level>0, affordable=state.points>=up.cost;
  const next=Math.floor(BASE_FLIGHT*(flightMultiplier(state)+up.boost/100)+1e-8);
  return `<article class="stellar-upgrade-card${bought?" owned":""}" data-upgrade-card="${text(up.id)}" tabindex="-1">
    <span class="upgrade-icon">${moduleIcon(index)}</span><div class="upgrade-main"><h4>${text(up.name)} ${bought?'<span class="stellar-badge done">Lv.'+level+'</span>':'<span class="stellar-badge">未そうび</span>'}</h4>
    <p>${text(up.description)}</p><p class="upgrade-effect"><strong>${fullFlight(state)} → ${next}</strong> ひこう <small>（基本距離 +${num(up.boost*level)}% → +${num(up.boost*(level+1))}%）</small></p></div>
    <button type="button" data-upgrade="${text(up.id)}" data-level="${level}" ${blocked||!affordable?"disabled":""}>${affordable?`${num(up.cost)} P で Lv.${level+1} に強化`:`Lv.${level+1} には ${num(up.cost)} P 必要`}</button>
  </article>`;
}

export function renderStellar(state,{message="",blocked=false}={}){
  // A failed write/read must not show working purchase or target buttons.
  const root=$("#stellar-content"), notice=$("#stellar-notice");
  if(!root)return;
  const focused=globalThis.document?.activeElement?.dataset;
  const activeTarget=focused?.target, activeUpgrade=focused?.upgrade;
  if(notice){notice.textContent=message||(blocked?"宇宙の記録を読み書きできませんでした。これまでの記録はそのままです。":"");notice.hidden=!notice.textContent;}
  if(!state){root.innerHTML='<p class="stellar-empty">宇宙の記録を確認できませんでした。</p>';return;}
  const star=starFor(state.target), rem=remaining(state,star.id), flight=fullFlight(state), multi=flightMultiplier(state);
  root.innerHTML=`<section class="stellar-hero" aria-label="いまの宇宙の旅">
    <div class="stellar-hero-main"><div class="stellar-eyebrow">宇宙船のコックピット</div>
    <div class="stellar-metrics"><div><span>たまったポイント</span><strong><span class="point-symbol" aria-hidden="true">✦</span> ${num(state.points)} <small>P</small></strong></div><div><span>とうちゃくした星</span><strong>${num(visitedCount(state))} <small>/ ${STARS.length}</small></strong></div><div><span>船のつよさ</span><strong>×${multi.toFixed(2).replace(/0+$/,"").replace(/\.$/,"")}</strong></div></div>
    <div class="stellar-target-label">${rem===0?"とうちゃくした星":"いまの 行き先"}</div><h3 class="stellar-target-name">${text(star.name)}</h3>
    ${routeIllustration(state,star)}
    ${progressBar(state,star)}
    <div class="stellar-target-rem"><span>ゲーム内航路 ${progress(state,star)} / ${star.distance} ひこう</span><strong>${rem===0?"✓ とうちゃく！":`あと ${num(rem)} ひこう`}</strong></div>
    </div><div class="stellar-hero-side"><div class="stellar-range"><div><span>基本の飛距離</span><strong>${BASE_FLIGHT} <small>ひこう</small></strong></div><span aria-hidden="true" class="range-arrow">→</span><div><span>強化した船の飛距離</span><strong>${flight} <small>ひこう</small></strong></div></div>
    <p class="stellar-safety">ふだんの歯みがき3分＝換算距離27相当＝30 P。朝・夜それぞれ1回、もり・うみでも P がたまるよ。カメラなしでも同じだよ。宇宙なら基本30ひこう進み、強化でゲームの飛距離がのびるよ。</p>
    ${state.starterPoints?`<p class="stellar-starter">これまでの距離からの初回交換：+${num(state.starterPoints)} P</p>`:""}
    <nav class="stellar-jump" aria-label="星の旅メニュー"><a href="#stellar-atlas">✦ 星をえらぶ</a><a href="#stellar-shop">⚙ 船を強化</a></nav></div>
  </section>
  <div class="stellar-columns">
  <section id="stellar-atlas" class="stellar-atlas"><div class="stellar-section-head"><span>STAR ATLAS</span><h3>星のずかん</h3><p>好きな星を 行き先にえらべるよ。<br>ゲームの距離（ひこう）と、本当の距離（光年）は別だよ。</p></div>
    <div class="stellar-star-grid">${STARS.map(s=>renderStarCard(state,s,blocked)).join("")}</div>
  </section>
  <section id="stellar-shop" class="stellar-shop"><div class="stellar-section-head"><span>SHIP WORKSHOP</span><h3>宇宙船の強化</h3><p>たまった P を使って、船のパーツをそうびするよ。同じ P で何度でもレベルアップ！ パーツごとに少しずつ飛距離がのびるよ。</p></div>
    <div class="stellar-shop-balance"><span>✦ つかえる P</span><strong>${num(state.points)} P</strong></div>
    <div class="stellar-upgrade-list">${UPGRADES.map((u,i)=>renderUpgradeCard(state,u,i,blocked)).join("")}</div>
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
  if(outcome.blocked)return '<div class="stellar-result-panel"><p>宇宙の記録を保存できなかったよ。歯みがきの記録とは別だよ。</p></div>';
  if(!state)return "";
  const points=num(outcome.points), target=outcome.target?starFor(outcome.target):null;
  const copy=outcome.duplicate?"きょうの この時間のポイントは もう記録してあるよ。おつかれさま。":points?"ふだんの歯みがきで、宇宙船に使えるポイントをためたよ。":"きょうは ここまで。おつかれさま。";
  return `<div class="stellar-result-panel${outcome.arrived?" stellar-arrived":""}">
    <div class="stellar-result-head"><span>✦ 星をめぐる旅</span><strong>${num(state.points)} P</strong></div>
    <div class="stellar-result-metrics"><div><small>今回のポイント</small><strong>+${points} P</strong></div>${target?`<div><small>今回の飛距離</small><strong>+${num(outcome.flight)} <span>ひこう</span></strong></div>`:""}</div>
    ${target?(outcome.arrived?`<div class="stellar-arrival">${starArt(target)}<div><h3>${text(target.name)}に とうちゃく！</h3><p>地球から ${text(target.ly)}。星のずかんに記録したよ。</p></div></div>`:`<p class="stellar-result-route">${text(target.name)}${remaining(state,target.id)?" へ":" 到着済み"}<strong>${remaining(state,target.id)?"あと "+remaining(state,target.id)+" ひこう":"✓ とうちゃく"}</strong></p>${progressBar(state,target)}`):""}
    ${target&&num(outcome.flight)>num(outcome.applied)?`<p class="stellar-result-note">この星までの航路に使った距離は ${num(outcome.applied)} ひこう。</p>`:""}
    <p class="stellar-result-note">${copy}</p>
  </div>`;
}
