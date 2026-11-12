const assert=require('node:assert/strict'),h=require('./test-support-netlify.cjs')();
(async()=>{
 const archive=await h.moduleFor('_archive'),normal=await h.moduleFor('_bet-normalize');
 const original={betId:'full-id-1',type:'Live',betOnlineType:'Live',market:'player_prop',isLiveBet:true,status:'LOST',betOnlineStatus:'LOST',risk:25,toWin:23};
 for(const unknown of [null,undefined]){
  const x=archive.mergeBets([original],[{betId:'full-id-1',isLiveBet:unknown,betOnlineType:'Straight',status:'PENDING'}])[0];
  assert.equal(x.isLiveBet,true);assert.equal(x.betOnlineType,'Live');assert.equal(x.betOnlineStatus,'LOST');assert.equal(x.risk,25);
 }
 const normalized=normal.reconcileBets([original],[{betId:'full-id-1',isLiveBet:null,type:'Straight',market:'player_prop'}])[0];
 assert.equal(normalized.isLiveBet,true);assert.equal(normalized.betOnlineType,'Live');
 const refreshed=JSON.parse(JSON.stringify({...normalized}));assert.equal(normal.normalizeBet(refreshed).isLiveBet,true);
 assert.equal(archive.mergeBets([original],[{...original,betId:'full-id-2'}]).length,2);
 console.log('PASS live classification/type preserved across merge, normalization, JSON roundtrip and suffix IDs');
})().catch(e=>{console.error(e);process.exitCode=1});
