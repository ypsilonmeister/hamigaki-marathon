const $ = s=>document.querySelector(s);
export function show(id){
  document.querySelectorAll(".screen").forEach(e=>e.classList.remove("active"));
  $("#"+id).classList.add("active");
}
