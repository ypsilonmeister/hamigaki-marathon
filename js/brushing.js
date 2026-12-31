// 計測ライフサイクルのコントローラ。状態: idle → starting → tracking / timerOnly → ended → idle
// リソース（カメラ・WakeLock・rAF）は teardown() の1か所だけで解放する（冪等）
import { ZONES, FRAME_W, FRAME_H } from "./config.js";
import { createSession, accrue, rollZones, brushViewModel, buildSessionRecord } from "./session.js";
import { createMotionState, stepMotion } from "./motion.js";

const AW=160, AH=120;

// deps: now() raf(cb) caf(id) setTimeout(fn,ms) nowDate() alert(msg)
//       camera{acquireStream,attachStream,stopStream,grabFrame} requestWakeLock(isWanted) audio{beep,ensureAudio,speak}
//       storage{saveSession,saveLastTrack} view{prepare,render} getVideo() getTrackCanvas() getCalib()
//       onResult(record) onCancelled() onBeforeTeardown(snapshot)（テスト用・任意）
export function createBrushingController(deps){
  const {now, raf, caf, camera, audio, view}=deps;
  let state="idle", token=0;
  let session=null, motion=null, video=null, stream=null, wake=null, rafId=null, lastTs=null;

  function snapshot(){
    return {zoneIdx:session.zoneIdx, totalEffective:session.totalEffective, completedAll:!!session.completedAll, timerOnly:session.timerOnly, status:motion.status,
      zoneStats: session.zoneStats.map(z=>({effective:z.effective, stopped:z.stopped, distance:z.distance, effDistance:z.effDistance, angleCos:z.angleCos, angleSin:z.angleSin, angleN:z.angleN, strokes:z.strokes, dir:z.dir, speedsLen:z.speeds.length, speedsSum:z.speeds.reduce((a,c)=>a+c,0)}))};
  }
  // 唯一の解放経路（冪等）
  function teardown(){
    if(rafId!==null){ caf(rafId); rafId=null; }
    if(stream){ camera.stopStream(stream); stream=null; }
    if(wake){ try{ wake.release(); }catch(e){} wake=null; }
  }

  function begin(){
    audio.speak(ZONES[0].speech);
    audio.beep(880,0.12);
    lastTs=now();
    rafId=raf(tick);
  }

  async function start(timerOnly){
    if(state!=="idle") return;
    audio.ensureAudio();
    const my=++token;
    const cal=deps.getCalib();
    const t0=now();
    session=createSession({timerOnly, cal, now:t0, startDate:deps.nowDate()});
    motion=createMotionState(t0);
    video=deps.getVideo();
    state=timerOnly? "timerOnly":"starting";
    wake=deps.requestWakeLock(()=> token===my && (state==="starting"||state==="tracking"||state==="timerOnly"));
    view.prepare({cal, timerOnly});
    if(!timerOnly){
      let got;
      try{ got=await camera.acquireStream(); }
      catch(e){
        if(token!==my || state!=="starting") return; // 古い要求の失敗で現在の状態を変えない
        // フォールバック: タイマーのみモード
        state="timerOnly"; session.timerOnly=true;
        deps.alert("カメラが使えなかったので、タイマーだけのモードで始めます。");
        begin(); return;
      }
      if(token!==my || state!=="starting"){
        // 起動中に終了された/別セッションが始まった: 掴んだストリームは即解放。video には触れない
        camera.stopStream(got); return;
      }
      camera.attachStream(video, got); stream=got; state="tracking";
    }
    begin();
  }

  function tick(t){
    if(state!=="tracking" && state!=="timerOnly") return;
    const s=session, m=motion;
    const dtReal=Math.min(0.1,(t-lastTs)/1000); lastTs=t; // バックグラウンド復帰時の時間の飛びを防ぐ
    const zs=s.zoneStats[s.zoneIdx];
    let appropriate=s.timerOnly;
    let dot={op:"keep"};
    if(!s.timerOnly){
      const r=stepMotion(m, zs, {now:t, videoTime:video.currentTime, frame:()=>camera.grabFrame(deps.getTrackCanvas(), video, AW, AH), cal:s.cal});
      appropriate=r.appropriate; dot=r.dot;
    }
    accrue(s, dtReal, appropriate);
    // 描画は繰り越しの前（繰り越しが起きたフレームでは表示は旧ゾーンのまま）
    view.render(brushViewModel(s, {appropriate, status:m.status, dot}));
    const ev=rollZones(s);
    if(ev.completed){ finish(); return; }
    if(ev.zoneChanged){
      audio.beep(880,0.1); const my=token; deps.setTimeout(()=>{if(token===my)audio.beep(1174,0.12);},130);
      if(ev.nextZone.firstOfSurface) audio.speak(ev.nextZone.speech);
    }
    rafId=raf(tick);
  }

  function cancel(){
    if(state==="idle"||state==="ended")return;
    state="ended";token++;teardown();audio.cancelVoice?.();state="idle";deps.onCancelled();
  }

  function finish(){
    if(state==="idle" || state==="ended") return;
    state="ended"; token++;
    const s=session, m=motion;
    // カメラ起動中など、まだ1フレームも進んでいない終了は記録しない
    if(s.totalEffective<=0 && !stream && !s.timerOnly){
      teardown(); state="idle"; deps.onCancelled(); return;
    }
    if(deps.onBeforeTeardown) deps.onBeforeTeardown(snapshot());
    teardown();
    const realSec=(now()-s.realStart)/1000;
    const record=buildSessionRecord(s, {realSec, nowDate:deps.nowDate()});
    const {ok}=deps.storage.saveSession(record);
    if(!ok) record._saveFailed=true;
    deps.storage.saveLastTrack(m.positions.slice(-300));
    audio.speak("おつかれさま！よくみがけたね");
    audio.beep(1046,0.15); deps.setTimeout(()=>audio.beep(1318,0.2),180);
    state="idle";
    deps.onResult(record);
  }

  // 判定の読み取り専用ビュー（テスト・デバッグ用）。計測中でなければ null
  function observe(){
    if(!session || (state!=="tracking" && state!=="timerOnly" && state!=="starting")) return null;
    return {status:motion.status, appropriate: session.timerOnly ? true : (motion.lastAppropriate ?? false)};
  }
  return {start, finish, cancel, observe, get state(){ return state; }};
}
