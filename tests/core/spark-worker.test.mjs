import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{contents:[
  "export * from './src/spark/image.ts';", "export * from './src/spark/llama.ts';", "export * from './src/spark/registry.ts';",
].join('\n'),resolveDir:process.cwd()},platform:'node',format:'esm',bundle:true,write:false});
const {sparkImage,openSparkLlama,sparkLlama,sparkModels}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));

const signal=new AbortController().signal;
const options={origin:'https://example.invalid',ca:Buffer.from('test'),cert:Buffer.from('test'),key:Buffer.from('test')};
const uuid='11111111-1111-4111-8111-111111111111';

test('Spark registration validates origin and lifecycle before dispatch',async()=>{
  assert.equal(sparkModels.length,5);
  for(const origin of ['http://example.invalid','https://example.invalid/path','https://user@example.invalid']){
    assert.equal((await sparkImage.open({...options,origin},signal)).error.code,'invalid-input');
  }
  assert.equal((await sparkImage.open(options,AbortSignal.abort())).error.code,'cancelled');
  const opened=await sparkImage.open(options,signal);assert.equal(opened.kind,'ok');
  const adapter=opened.value;
  for(const changes of [{operation:'edit'},{steps:9},{seed:-1},{inputs:[Uint8Array.of(1)]}]){
    const input={model:'z-image-turbo',operation:'generate',prompt:'fixture',size:512,steps:8,seed:0,inputs:[],...changes};
    assert.equal((await adapter.submit(uuid,input,signal)).error.code,'invalid-input');
  }
  assert.equal((await adapter.status('../bad',signal)).error.code,'invalid-input');
  await adapter.close();assert.equal((await adapter.status(uuid,signal)).error.code,'closed');
});

test('Spark text host refuses invalid history and records intent before any transport',async()=>{
  const transport=openSparkLlama(options);
  assert.equal((await transport.submit(uuid,[{role:'assistant',content:'wrong role'}],signal)).error.code,'invalid-input');
  await transport.close();
  const session={kind:'session',formatVersion:1,binding:{engine:'llama.cpp',account:'test',authorizedScope:'owner',nativeFormat:'text',nativeVersion:'1'},opaque:'conversation'};
  const opened=await sparkLlama.open({...options,model:'qwen4-code',session,messages:[]},signal);
  assert.equal(opened.kind,'ok');
  const result=await opened.value.run({hostOperationId:uuid,prompt:'test',signal,recordIntent(){throw Error();}});
  assert.equal(result.write.reason,'intent-failed');
  assert.equal((await opened.value.interrupt({timeoutMs:20})).kind,'terminal-observed');
  await opened.value.close();
});
