import './fixtures/source-loader.mjs';
import './fixtures/offline.mjs';
import assert from 'node:assert/strict';
import { regressionTest } from './fixtures/realtime-regression-register.mjs';
const test = regressionTest(import.meta.url);
import { deferred, RealtimeScheduler } from './fixtures/realtime-scheduler.mjs';
const { makeRealtimeFixture } = await import('./fixtures/realtime.mjs');
import { makeSessionFixture } from './fixtures/session.mjs';
const api = await import('@operatorworks/switchboard/voice');
const kit = await import('@operatorworks/switchboard/testkit');
const { createRealtimeConnection } = await import('@operatorworks/switchboard/voice/openai-realtime');
const { createDeepgramCascade } = await import('@operatorworks/switchboard/voice/deepgram');
const audio = bytes => ({ type: 'response.output_audio.delta', response_id: 'r', item_id: 'item', content_index: 0, delta: Buffer.alloc(bytes).toString('base64') });
const media = { rendererId: 'renderer', rendererLease: 1, mediaEpoch: 1, renderRate: 24000 };
const generation = { ...media, id: 'g', providerItem: 'item', contentIndex: 0, providerRate: 24000, sourceSamples: 2400, issued: 2400, offset: 0, status: 'playing', retiredAt: null };
function holdTransaction(f) {
  const entered = deferred(), held = deferred(); const transact = f.store.journal.transactGuarded; let once = true;
  f.store.journal.transactGuarded = async (...args) => { if (once) { once = false; entered.release(); await held.promise; } return transact(...args); };
  return { entered, held };
}
test('cancel ingress suppresses audio already queued for persistence', async () => {
  const delivered = []; const f = makeRealtimeFixture({ onAudio: () => delivered.push('audio'), stopRenderer: () => delivered.push('stop') });
  await f.commit('a'); await f.created('a'); const h = holdTransaction(f);
  const a = f.r.receive(audio(4)); await h.entered.promise; const b = f.r.receive(audio(4)); const c = f.r.connection.cancel(); h.held.release();
  try { await Promise.all([a,b,c]); assert.deepEqual(delivered, ['stop']); } finally { await f.r.connection.close(); }
});
test('renderer stop releases discarded audio credit for the next response', async () => {
  let delivered = 0; const f = makeRealtimeFixture({ maxAudioBytes: 8, onAudio: () => delivered++ });
  try { await f.commit('a'); await f.created('a'); await f.r.receive(audio(6)); await f.r.connection.clear('stop'); await f.done('r','cancelled'); await f.r.connection.finishInterrupt('stop'); await f.commit('b'); await f.created('b'); await f.r.receive(audio(4)); assert.equal(delivered,2); assert(!f.gaps.includes('realtime-audio-overflow')); } finally { await f.r.connection.close(); }
});
test('Deepgram physical chunks and finalization tails recheck session ownership and playback', async t => {
  for (const action of ['takeover','playback','tail']) await t.test(action, async () => {
    const f = makeSessionFixture(api,kit); const entered = deferred(), held = deferred(); const sent = [];
    const cascade = createDeepgramCascade({ mode:'nova-3',epoch:1,captureStartSample:0,confirmedRanges:[],now:()=>1000,onAudio(){},onPartial(){},onTurn(){},onSpeechStart(){},onGap(){}, replaceTts:async()=>{}, tts:{bufferedAmount:0,send(){},close(){}}, stt:{bufferedAmount:0,send(frame){sent.push(frame); if(sent.length===1 && action!=='tail'){entered.release(); return held.promise;}},close(){}} });
    f.provider.capture = cascade.connection.capture; await f.session.open(); await f.session.attachMedia(media);
    const source = { ...media, fence:1 }; const capture = f.session.capture(new Uint8Array(action==='tail'? 100:1280),source);
    if(action==='tail') await capture; else await entered.promise;
    if(action==='takeover') await f.store.acquire(); else await f.session.issuePlayback(generation);
    held.release(); if(action==='tail') await cascade.stt.finalize(); else if(action==='takeover') await assert.rejects(capture,/lease/i); else assert.equal(await capture,false);
    assert.equal(sent.filter(x=>x instanceof Uint8Array).length,action==='tail'?0:1);
  });
});
test('direct providers returning plans remain fenced and retire playback', async t => {
  for(const takeover of [false,true]) await t.test(takeover ? 'takeover' : 'retirement', async () => {
    const f=makeSessionFixture(api,kit); await f.session.open(); await f.session.attachMedia(media); await f.session.issuePlayback(generation);
    f.provider.clear=async id=>{if(takeover)await f.store.acquire(); return {interruptionId:id,providerEpoch:1,retirementIds:['g'],targets:[{item:'item',contentIndex:0,generationIds:['g']}]};};
    const command=f.session.command({kind:'interrupt-speech',operationId:'stop',fence:1,version:(await f.store.journal.read()).controlVersion});
    if(takeover){await assert.rejects(command);assert.equal(f.truncations.length,0);}else {assert.equal((await command).status,'accepted');assert.notEqual((await f.store.journal.read()).generations.g.retiredAt,null);}
  });
});
test('completed clear replay as first request leaves the restarted adapter usable', async () => {
  let stops=0; const f=makeRealtimeFixture(); await f.r.connection.clear('old'); await f.r.connection.finishInterrupt('old'); await f.r.connection.close(); await f.store.acquire();
  const r=createRealtimeConnection({hostClock:api.createVoiceHostClock({now:()=>0,utc:()=>0}),transport:f.transport,settings:{model:'gpt-realtime-2.1',voice:'marin',maxOutputTokens:512},mode:'relay',epoch:1,journal:f.store.journal,fence:2,clock:{now:()=>0,utc:()=>0},maxAudioBytes:1440000,admitInput:async()=> 'accepted',onAudio(){},onCaption(){},onGap(){},onTool:async()=>{},stopRenderer(){stops++;}});
  try {await r.connection.clear('old');await r.connection.attach();assert.equal(stops,0);await r.receive({type:'input_audio_buffer.committed',item_id:'b'});assert(f.sent.some(x=>x.type==='response.create'));}finally{await r.connection.close();}
});
test('finish refuses unknown and unfinished superseded interruption IDs', async () => {
  const f=makeRealtimeFixture(); await f.store.journal.transact(1,s=>{s.generations.g=generation;s.generationIds=['g'];return {state:s,events:[],value:null};});
  try {await f.r.connection.clear('old');await f.r.connection.clear('new');const outcomes=await Promise.allSettled([f.r.connection.finishInterrupt('old'),f.r.connection.finishInterrupt('absent')]);assert(outcomes.every(o=>o.status==='rejected'));assert.equal((await f.store.journal.read()).generations.g.retiredAt,null);}finally{await f.r.connection.close();}
});
test('pending input policy blocks promotion completion and rejected-input exposure', async () => {
  const pending=deferred(); const entered=deferred(); const f=makeRealtimeFixture({admitInput:async item=>{if(item==='c'){entered.release();return pending.promise;}return 'accepted';}});
  try {await f.commit('a');await f.created('a');await f.commit('b');const c=f.commit('c');c.catch(()=>{});await entered.promise;await f.done();assert.equal(f.sent.filter(x=>x.type==='response.create').length,1);pending.release('overflow');await c;assert(f.sent.some(x=>x.type==='conversation.item.delete'));assert.equal(f.sent.filter(x=>x.type==='response.create').length,1);await f.r.receive({type:'conversation.item.deleted',item_id:'c'});assert.equal(f.sent.filter(x=>x.type==='response.create').length,2);}finally{pending.release('overflow');await f.r.connection.close();}
});
test('speech stopped identity preserves the next utterance barrier on old commit replay', async () => {
  const f=makeRealtimeFixture();try {await f.commit('a');await f.created('a');await f.r.receive({type:'input_audio_buffer.speech_started'});await f.r.receive({type:'input_audio_buffer.speech_stopped',item_id:'b'});await f.commit('a');await f.done();assert.equal((await f.store.journal.read()).providerState.protocol.inputPending,true);}finally{await f.r.connection.close();}
});
test('reconciliation cannot contradict an observed response identity', async () => {
  for(const proof of [{outcome:'not-created'},{outcome:'active',responseId:'different'}]) {const f=makeRealtimeFixture();try{await f.commit('a');await f.created('a');await f.r.connection.cancel();await assert.rejects(f.r.reconcileResponse({ref:'a',...proof}));assert.equal((await f.store.journal.read()).providerState.response.responseId,'r');assert(!f.sent.some(x=>x.response_id==='different'));}finally{await f.r.connection.close();}}
});
async function preparationCase(run) {
  const s=new RealtimeScheduler(1); const started=deferred(),held=deferred();let scope,bridge;
  const f=makeRealtimeFixture({clock:s.clock,prepareResponse:async(turn,responseRef,value)=>{scope=value;await bridge.grant({requestRef:'grant',turn,responseRef,epoch:1,targets:['agent']},scope);started.release();await held.promise;}});
  bridge=api.createVoiceToolBridge({journal:f.store.journal,fence:1,authorize:()=>true,wait:p=>p,execute:async()=>({status:'completed',effect:'complete',result:null})});
  const a=f.commit('a').catch(()=>{}); await started.promise;
  try{await run(f,scope,s);}finally{held.release();await f.r.connection.close();await a;}
}
test('invalid grant context leaves no intent and permits corrected retry', async () => {
  await preparationCase(async(f,scope)=>{await assert.rejects(f.r.insertGrantContext('grant','x'.repeat(16001),scope));assert.equal((await f.store.journal.read()).operations['context:1:grant'],undefined);await f.r.insertGrantContext('grant','corrected',scope);assert.equal(f.sent.filter(x=>x.item?.id==='grant-grant').length,1);});
});
test('cancel ingress fences pending private context before physical invocation', async () => {
  await preparationCase(async(f,scope)=>{const h=holdTransaction(f);const context=f.r.insertGrantContext('grant','private',scope).catch(()=>{});await h.entered.promise;const cancel=f.r.connection.cancel();h.held.release();await Promise.all([context,cancel]);assert.equal(f.sent.filter(x=>x.item?.id==='grant-grant').length,0);});
});
test('refused scoped context retries physically instead of reporting empty success', async () => {
  await preparationCase(async(f,scope)=>{f.transport.bufferedAmount=300000;await assert.rejects(f.r.insertGrantContext('grant','context',scope));f.transport.bufferedAmount=0;await f.r.insertGrantContext('grant','context',scope);assert.equal(f.sent.filter(x=>x.item?.id==='grant-grant').length,1);});
});
test('rejected input deletion releases early transcription capacity', async () => {
  const f=makeRealtimeFixture({admitInput:async()=> 'overflow'});try{for(let i=0;i<18;i++){const item_id=`item${i}`;await f.r.receive({type:'conversation.item.input_audio_transcription.completed',item_id,transcript:'text'});await f.commit(item_id);await f.r.receive({type:'conversation.item.deleted',item_id});}assert.deepEqual((await f.store.journal.read()).providerState.protocol.asr,{});}finally{await f.r.connection.close();}
});
test('completion correlated failure survives writer settlement and retry cannot claim success', async () => {
  const f=makeRealtimeFixture();await f.store.journal.transact(1,s=>{s.connection='ready';s.media=media;return {state:s,events:[],value:null};});const entered=deferred(),held=deferred();f.transport.send=async raw=>{const frame=JSON.parse(raw);f.sent.push(frame);if(frame.item?.id==='result-task-1'){entered.release(frame);await held.promise;}};
  const request={taskRef:'task',revision:1,text:'result',narrate:true}; const complete=f.r.completeAtQuietBoundary(request.taskRef,request.revision,request.text,request.narrate);const frame=await entered.promise;await f.r.receive({type:'error',error:{code:'invalid_request_error',event_id:frame.event_id}});held.release();
  try{await assert.rejects(complete,/reconciliation/);const p=(await f.store.journal.read()).operations['completion-context:1:task:1'];assert.equal(p.status,'outcome-unknown');assert(!f.sent.some(x=>x.type==='response.create'));assert.equal(await f.r.completeAtQuietBoundary(request.taskRef,request.revision,request.text,request.narrate),false);}finally{await f.r.connection.close();}
});

test('pending input policy holds tool followup and quiet boundary completion', async () => {
  for (const decision of ['accepted', 'overflow']) {
    const held = deferred(), entered = deferred(); const f = makeRealtimeFixture({ admitInput: async item => { if (item === 'b') { entered.release(); return held.promise; } return 'accepted'; } });
    await f.store.journal.transact(1, s => { s.connection = 'ready'; s.media = media; return { state: s, events: [], value: null }; });
    try {
      await f.r.deliverFunctionOutput('call', 'operation', { result: 'ok' });
      const b = f.commit('b'); await entered.promise;
      await f.r.reconcileFunctionOutput({ callId: 'call', delivered: true }); await f.r.tick();
      assert.equal(await f.r.completeAtQuietBoundary('task', 1, 'done', true), false);
      assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0);
      held.release(decision); await b;
      if (decision === 'accepted') assert.equal(f.sent.find(x => x.type === 'response.create').response.metadata.input_ref, 'b');
      else { assert.equal(f.sent.filter(x => x.type === 'response.create').length, 0); await f.r.receive({ type: 'conversation.item.deleted', item_id: 'b' }); assert.equal(f.sent.find(x => x.type === 'response.create').response.metadata.origin, 'tool-result'); }
    } finally { held.release(decision); await f.r.connection.close(); }
  }
});

test('completion retry with invoked unknown context reports false', async () => {
  const f = makeRealtimeFixture(); await f.store.journal.transact(1, s => { s.connection = 'ready'; s.media = media; return { state: s, events: [], value: null }; });
  f.transport.send = async () => { throw new Error('write outcome unknown'); };
  try { await assert.rejects(f.r.completeAtQuietBoundary('task', 1, 'done', true)); assert.equal(await f.r.completeAtQuietBoundary('task', 1, 'done', true), false); assert.equal((await f.store.journal.read()).operations['completion-context:1:task:1'].effect, 'unknown'); }
  finally { await f.r.connection.close(); }
});
