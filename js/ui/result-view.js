import { TOTAL_SEC } from "../config.js";
const $ = s=>document.querySelector(s);
// crossed: 今回の計測で新たに到達したマイルストーン
export function renderResult(s, {crossed}){
  $("#result-summary").innerHTML=(crossed.length?`<p style="font-size:1.2rem">🎉 ${crossed.map(m=>`${m.icon} ${m.name}`).join("、")} にとうちゃく！</p>`:"")+`
    <p>できた時間: <strong>${s.effectiveSec}秒</strong> / ${TOTAL_SEC}秒</p>
    <p>ほんとうにかかった時間: ${s.realSec}秒（とまっていた時間: ${(s.realSec-s.effectiveSec).toFixed(1)}秒）</p>
    <p>うごいた距離: <strong>${(s.effectiveDistance??s.totalDistance).toFixed(2)}</strong>（顔幅=1）${s.completed?"":"<br><span class='note'>今回は途中までの記録です</span>"}</p>
    <p>ストローク: ${s.strokes}回 / 柄の傾き中央値: ${s.angleMedian===null?"—":s.angleMedian+"°"} / 速度 平均${s.speedAvg}・最大${s.speedMax}</p>
    ${s._saveFailed?'<p style="color:#c62828;font-weight:700">⚠️ 記録を保存できませんでした（容量不足の可能性があります）。履歴画面の書き出しで古い記録を外に出してください。</p>':""}
    ${s.timerOnly?'<p class="note">タイマーだけのモードでした</p>':""}`;
  $("#result-zones").innerHTML = "<table><tr><th>ゾーン</th><th>できた</th><th>止まった</th><th>距離</th><th>方向 横/縦/斜/円</th><th>傾き</th><th>ストローク</th></tr>"+
    s.zones.map(z=>`<tr><td>${z.label}</td><td>${z.effective}秒</td><td>${z.stopped}秒</td><td>${z.distance}</td><td>${z.direction.yoko}/${z.direction.tate}/${z.direction.naname}/${z.direction.en}%</td><td>${z.angleMedian===null?"—":z.angleMedian+"°"}</td><td>${z.strokes}</td></tr>`).join("")+"</table>";
}
