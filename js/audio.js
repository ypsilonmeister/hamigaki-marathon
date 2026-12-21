// 効果音と読み上げ
let actx=null;
function getCtx(){ return actx || (actx = new (window.AudioContext||window.webkitAudioContext)()); }
export function beep(freq=880, dur=0.12, when=0){
  try{
    const ctx = getCtx();
    const o=ctx.createOscillator(), g=ctx.createGain();
    o.frequency.value=freq; o.type="sine"; g.gain.value=0.15;
    o.connect(g); g.connect(ctx.destination);
    o.start(ctx.currentTime+when); o.stop(ctx.currentTime+when+dur);
  }catch(e){}
}
export function ensureAudio(){
  try{
    const ctx = getCtx();
    if(ctx.state==="suspended") ctx.resume();
  }catch(e){}
}
export function speak(text){
  try{
    const u=new SpeechSynthesisUtterance(text); u.lang="ja-JP"; u.rate=1.05;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }catch(e){}
}
