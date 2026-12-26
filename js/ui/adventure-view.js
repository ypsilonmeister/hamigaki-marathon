// 選択したコースは今回の画面だけで保持。保存データとブラッシング処理には渡さない。
import { COURSES, adventureFor, courseId, sceneSVG, travelerSVG } from "./adventure.js";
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
      <span class="course-name">${course.name}</span><span class="course-mission">${course.mission}</span></span>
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
    $("#adventure-chapter").textContent=current.id==="space"&&destination?destination+"へ ひこう中":current.course.name+"｜"+current.scene;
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
  // 宇宙の1回の飛行と、恒星航路の到着は別。星到着は宇宙記録の結果だけで伝える。
  const space=result.id==="space", title=result.completed?(space?"きょうの ひこう おしまい":result.scene):"きょうは ここまで";
  root.innerHTML=`<div class="result-landscape">${sceneSVG(result.id,space&&result.chapter===4?3:result.chapter,{showTraveler:true})}</div>
    <div class="adventure-ending"><span>${result.course.name}の ぼうけん</span>
    <h3>${title}</h3>
    <p>${result.completed?"いっしょに いけたね。おつかれさま！":result.scene+"。いっしょに いけたね。"}</p></div>`;
}
