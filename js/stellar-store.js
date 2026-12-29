// ぼうけんの記録は1キーの原子的な書込み。古い読み取り結果を使わず操作時に読み直す。
// 対応ブラウザは Web Locks でタブ間も直列化する。画面内では同期処理で二重付与を防ぐ。
import { STELLAR_KEY, emptyStellar, validateStellar, migrateHistory, chooseStar, buyUpgrade, creditSession, pristine, reconcileClaims } from "./stellar.js";
const noLock=fn=>Promise.resolve().then(fn);
export function createStellarStore(backend,runLocked=noLock){
  function read(){
    try{
      const raw=backend.getItem(STELLAR_KEY);
      if(raw===null||raw===undefined)return {state:emptyStellar(),blocked:false};
      const valid=validateStellar(JSON.parse(raw));
      if(valid)return {state:valid,blocked:false};
    }catch{}
    return {state:emptyStellar(),blocked:true};
  }
  function save(state){
    try{
      if(!validateStellar(state))return false;
      const raw=JSON.stringify(state);
      backend.setItem(STELLAR_KEY,raw);
      return backend.getItem(STELLAR_KEY)===raw;
    }catch{return false;}
  }
  const errorMessage="ぼうけんの記録を 保存・確認できませんでした。はみがきは いつもどおり 使えます。";
  function transact(fn){
    return runLocked(()=>{
      const prev=read();
      if(prev.blocked)return {...prev,message:errorMessage,outcome:{points:0,flight:0,applied:0,arrived:false,target:null,duplicate:false,blocked:true}};
      const result=fn(prev.state);
      if(result.state!==prev.state&&!save(result.state))return {...prev,blocked:true,message:errorMessage,
        outcome:{points:0,flight:0,applied:0,arrived:false,target:result.outcome?.target||null,duplicate:false,blocked:true}};
      return {...result,blocked:false};
    });
  }
  return {
    read,
    initialize:history=>transact(state=>{
      const migrated=migrateHistory(state,history), next=state.migrated?reconcileClaims(migrated,history):migrated;
      return {state:next,recovered:next.points-migrated.points};
    }),
    choose:id=>transact(state=>chooseStar(state,id)),
    buy:(id,expectedLevel)=>transact(state=>Number.isSafeInteger(expectedLevel)?buyUpgrade(state,id,expectedLevel):({state,message:"装備のレベルを確認してね。"})),
    award:(record,plan)=>transact(state=>creditSession(state,record,plan)),
    restore:(raw,history)=>transact(state=>{
      if(raw===undefined){
        const next=migrateHistory(state,history);
        return {state:next,message:next!==state?"過去の距離を初回分として交換しました。":"宇宙の記録はそのままです。"};
      }
      const incoming=validateStellar(raw);
      if(!incoming)return {state,message:"ぼうけんのバックアップ形式が不正なので、今の記録はそのままです。"};
      if(!pristine(state)||state.migrated)return {state,message:"この端末のぼうけんの記録はそのままです（合算・上書きしません）。"};
      return {state:incoming,message:"ぼうけんの記録を復元しました。"};
    })
  };
}
const runLocked=fn=>typeof navigator!=="undefined"&&navigator.locks?.request
  ?navigator.locks.request(STELLAR_KEY,fn):noLock(fn);
export const stellarStore=createStellarStore({
  getItem:k=>localStorage.getItem(k), setItem:(k,v)=>localStorage.setItem(k,v)
},runLocked);
