// カメラの取得・接続・停止、cover クロップの描画、解析用フレーム取得
// 取得（acquireStream）と接続（attachStream）は別関数: 世代を確かめた後にだけ video に接続する（逆順解決対策）
export async function acquireStream(){
  return navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:"user"}, audio:false});
}
export function attachStream(videoEl, stream){ videoEl.srcObject=stream; }
export function stopStream(s){ if(s) s.getTracks().forEach(t=>t.stop()); }
// object-fit:cover と同じ中央クロップで canvas(4:3) へ描く（16:9カメラでも座標を一致させる）
export function drawCover(ctx, video, W, H){
  const vw=video.videoWidth||W, vh=video.videoHeight||H;
  const target=W/H, src=vw/vh;
  let sw=vw, sh=vh, sx=0, sy=0;
  if(src>target){ sw=vh*target; sx=(vw-sw)/2; } else if(src<target){ sh=vw/target; sy=(vh-sh)/2; }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
}
// 解析用に W×H で描いた RGBA を返す
export function grabFrame(canvas, video, W, H){
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  drawCover(ctx, video, W, H);
  return ctx.getImageData(0,0,W,H).data;
}
