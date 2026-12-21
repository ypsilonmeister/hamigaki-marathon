// 色登録画面のカメラの確保・解放（#1）。状態: closed / opening / open
import { FRAME_W, FRAME_H, LS_CALIB } from "./config.js";
import { sampleHSV, makeCalib } from "./calibration.js";

// deps: camera{acquireStream,attachStream,stopStream,drawCover} storage{loadJSON,saveJSON}
//       ui{showCalib,showStart,getVideo,getCanvas,readFaceWidth,setPreview,updateStatus,renderStartTotal,updateFaceGuide} alert nowIso()
export function createCalibController(deps){
  const {camera, storage, ui}=deps;
  let state="closed", seq=0, stream=null, sampledHSV=null;

  function release(){ seq++; camera.stopStream(stream); stream=null; state="closed"; }

  async function open(){
    const my=++seq; state="opening";
    if(stream){ camera.stopStream(stream); stream=null; }
    ui.showCalib(); ui.updateFaceGuide();
    let got;
    try{ got=await camera.acquireStream(); }
    catch(e){
      if(my!==seq) return; // 古い要求の失敗で現在の画面を変えない
      state="closed";
      deps.alert("カメラが使えませんでした。タイマーだけのモードを使ってください。"); ui.showStart(); return;
    }
    if(my!==seq || state!=="opening"){ camera.stopStream(got); return; } // 画面を離れた後に届いたストリームは即停止（video には触れない）
    camera.attachStream(ui.getVideo(), got); stream=got; state="open";
  }
  function usePreset(){
    sampledHSV=[330,0.65,0.9]; // 蛍光ピンク近似
    ui.setPreview("rgb(255,80,180)");
  }
  function sample(){
    const v=ui.getVideo(), c=ui.getCanvas(), ctx=c.getContext("2d",{willReadFrequently:true});
    camera.drawCover(ctx, v, FRAME_W, FRAME_H);
    // 中央付近をサンプル
    const size=40, x0=FRAME_W/2-size/2, y0=FRAME_H/2-size/2;
    const r=sampleHSV(ctx.getImageData(x0,y0,size,size).data);
    sampledHSV=r.hsv;
    ui.setPreview(`rgb(${r.rgb[0]},${r.rgb[1]},${r.rgb[2]})`);
  }
  function save(){
    const prev=storage.loadJSON(LS_CALIB, null);
    storage.saveJSON(LS_CALIB, makeCalib(sampledHSV, ui.readFaceWidth(), prev, deps.nowIso()));
    release();
    ui.updateStatus(); ui.showStart();
  }
  function leave(){
    release(); ui.updateStatus(); ui.renderStartTotal(); ui.showStart();
  }
  return {open, usePreset, sample, save, leave, get state(){ return state; }};
}
