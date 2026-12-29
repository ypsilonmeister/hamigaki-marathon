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
// 生成音声クリップ（Gemini TTS・Aoede、2026-12-21 ゆうや選定）。無い文・再生失敗時は読み上げにフォールバック
const VOICE_CLIPS = {
  "表をみがくよ": "audio/omote.mp3",
  "つぎは裏だよ": "audio/ura.mp3",
  "つぎは かみ合わせ面だよ": "audio/kamu.mp3",
  "つぎは前歯だよ": "audio/front-omote.mp3",
  "つぎは上の前歯の裏だよ": "audio/front-ura-ue.mp3", "つぎは下の前歯の裏だよ": "audio/front-ura-shita.mp3",
  "おつかれさま！よくみがけたね": "audio/finish.mp3",
};
let voiceEl=null, voiceGeneration=0;
export function cancelVoice(){
  voiceGeneration++;
  try{voiceEl?.pause();}catch{}
  try{speechSynthesis.cancel();}catch{}
}
function speakTTS(text){
  try{
    const u=new SpeechSynthesisUtterance(text); u.lang="ja-JP"; u.rate=1.05;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }catch(e){}
}
export function speak(text){
  const generation=++voiceGeneration;
  const src=VOICE_CLIPS[text];
  if(src){
    try{
      if(!voiceEl) voiceEl=new Audio();
      voiceEl.src=src; voiceEl.currentTime=0;
      const pr=voiceEl.play();
      if(pr && pr.catch) pr.catch(()=>{if(generation===voiceGeneration)speakTTS(text);});
      return;
    }catch(e){}
  }
  speakTTS(text);
}
