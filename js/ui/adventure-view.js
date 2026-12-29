// 選択したコースは今回の画面だけで保持。保存データとブラッシング処理には渡さない。
import { COURSES, adventureFor, courseId, sceneSVG, travelerSVG } from "./adventure.js";
import { difficulty } from "../stellar.js";
const $=s=>document.querySelector(s);
let current=adventureFor("forest");
let lastChapter=-1;
let destination="";
export function setFlightDestination(name){destination=typeof name==="string"?name:"";}

export function initAdventureChoices(){
  $("#adventure-choices").innerHTML=Object.entries(COURSES).map(([id,course])=>`
    <label class="course-option">
      <input type="radio" class="sr-only" name="adventure-course" value="${id}" ${id==="forest"?"checked":""}>
      <span class="course-tile"><span class="course-art">${sceneSVG(id,0,{showTraveler:true,thumbnail:true})}</span>
      <span class="course-name">${course.name}</span><span class="course-difficulty" aria-label="難易度 ${difficulty(id).label}">${"★".repeat(difficulty(id).stars)}${"☆".repeat(3-difficulty(id).stars)}<br>${difficulty(id).label}</span><span class="course-mission">${course.mission}</span></span>
    </label>`).join("");
}
export function prepareAdventure(){
  current=adventureFor(courseId($('input[name="adventure-course"]:checked')?.value));
  lastChapter=-1;
  $("#adventure-traveler").innerHTML=travelerSVG(current.course.hero);
  $("#adventure-traveler").style.left="0%";
  $("#adventure-panel").dataset.course=current.id;
}
export function showAdventureStep(index){
  current=adventureFor(current.id,index);
  if(current.chapter!==lastChapter){
    lastChapter=current.chapter;
    $("#adventure-chapter").textContent="きょうの15か所｜"+current.scene;
    $("#adventure-chapter").title=destination?destination+"（長い旅の行き先）":"";
    $("#adventure-scene").innerHTML=sceneSVG(current.id,current.chapter,{wide:true});
    $("#adventure-panel").dataset.chapter=String(current.chapter);
  }
  // 15個の既存のゾーンの「いま」の位置とキャラクターを一致させる。
  $("#adventure-traveler").style.left=(6+88*current.progress)+"%";
  $("#adventure-panel").dataset.step=String(current.step+1);
}
export function renderAdventureResult(completed){
  const result=adventureFor(current.id,current.step,completed===true);
  const root=$("#result-adventure");
  root.dataset.course=result.id; root.dataset.chapter=String(result.chapter);
  root.dataset.completed=String(result.completed);
  // 1回の15ゾーン完走と長い旅の到着は別。到着絵・到着の宣言は旅の結果だけで表示。
  const space=result.id==="space", title=result.completed?(space?"きょうの ひこう おしまい":"きょうの ぼうけん おしまい"):"きょうは ここまで";
  root.innerHTML=`<div class="result-landscape">${sceneSVG(result.id,result.chapter===4?3:result.chapter,{showTraveler:true})}</div>
    <div class="adventure-ending"><span>${result.course.name}の ぼうけん</span>
    <h3>${title}</h3>
    <p>${result.completed?"いっしょに いけたね。おつかれさま！":result.scene+"。いっしょに いけたね。"}</p></div>`;
}
