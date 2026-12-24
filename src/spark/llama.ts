import type {HostModelsApi} from '../core/host-adapter.js';
import type {Outcome} from '../core/contracts.js';
import {failure,state,WorkerConnection,validOptions,type WorkerOptions,type WorkerState,type ImageError} from './worker.js';

export const sparkLlamaModels:HostModelsApi={
  async list(signal) {
    if(signal.aborted)return {kind:'error',error:{code:'unavailable',feature:'models',message:'cancelled'}};
    return {kind:'ok',value:[{model:'qwen4-code',displayName:'Qwen4 Code',hidden:false,isDefault:true,inputModalities:['text']}]};
  },
};
export function openSparkLlama(options:WorkerOptions) {
  if(!validOptions(options))throw new TypeError('invalid worker configuration');
  const worker=new WorkerConnection(options);
  const empty=Buffer.alloc(0);
  return {models:sparkLlamaModels,close:()=>worker.close(),
    async submit(id:string,messages:readonly {role:'user'|'assistant';content:string}[],signal:AbortSignal):Promise<Outcome<WorkerState,ImageError>> {
      if(messages.length===0 || messages.length>31 || messages.length%2===0 ||
        messages.some((message,i)=>message.role!==(i%2===0?'user':'assistant') ||
          typeof message.content!=='string' || !message.content.trim() || Buffer.byteLength(message.content)>8192))return failure('invalid-input');
      const control=Buffer.from(JSON.stringify({model:'qwen4-code',operation:'conversation',messages:messages.map(({role,content})=>({role,content})),max_tokens:512,temperature:0}));
      if(control.length>65536)return failure('invalid-input');
      const prefix=Buffer.alloc(4);prefix.writeUInt32BE(control.length);
      return state(worker.send('PUT',id,'',Buffer.concat([prefix,control]),signal));
    },
    status:(id:string,sig:AbortSignal)=>state(worker.send('GET',id,'',empty,sig)),
    cancel:(id:string,sig:AbortSignal)=>state(worker.send('POST',id,'/cancel',empty,sig)),
    acknowledge:(id:string,sig:AbortSignal)=>state(worker.send('POST',id,'/ack',empty,sig)),
    async result(id:string,sig:AbortSignal):Promise<Outcome<string,ImageError>> {
      const reply=await worker.send('GET',id,'/result',empty,sig);
      if(reply.kind==='error')return reply;
      if(!reply.value.length || reply.value.length>8192)return failure('native-failure');
      try{return {kind:'ok',value:new TextDecoder('utf-8',{fatal:true}).decode(reply.value)};}
      catch{return failure('native-failure');}
    },
  };
}

import {setTimeout as sleep} from 'node:timers/promises';
import {createEventStream} from '../core/events.js';
import {callerModelId} from '../core/model-input.js';
import type {HostAdapterEvent,HostAdapterRegistration,HostSegmentResult,HostWriteStatus} from '../core/host-adapter.js';
import type {SessionReference} from '../core/sessions.js';

interface LlamaHostOptions extends WorkerOptions {
  model:'qwen4-code';
  session:SessionReference;
  messages:readonly {role:'user'|'assistant';content:string}[];
}
const identity={engine:'llama.cpp',adapter:'spark',version:'1',contractVersion:1} as const;
const unavailable=(write:HostWriteStatus):HostSegmentResult=>({kind:'failed',write,
  error:{code:'unavailable',feature:'turn',message:'worker unavailable'}});
export const sparkLlama:HostAdapterRegistration<LlamaHostOptions,'llama.cpp'>={
  identity,
  async open(options,signal){
    if(signal.aborted)return {kind:'error',error:{code:'unavailable',feature:'open',message:'cancelled'}};
    if(!validOptions(options) || !callerModelId(options.model) || options.model!=='qwen4-code' ||
      options.session?.binding.engine!==identity.engine || !Array.isArray(options.messages))
      return {kind:'error',error:{code:'invalid-input',message:'invalid local model configuration'}};
    const connection=openSparkLlama(options);
    const events=createEventStream<HostAdapterEvent>({capacity:32,maxObservers:4});
    if(options.messages.length%2!==0 || options.messages.length>30 || options.messages.some((m,i)=>
      m?.role!==(i%2===0?'user':'assistant') || typeof m.content!=='string' || !m.content.trim() || Buffer.byteLength(m.content)>8192))
      return {kind:'error',error:{code:'invalid-input',message:'invalid conversation history'}};
    const history=options.messages.map(({role,content})=>({role,content}));
    const session=structuredClone(options.session);
    let active:string|null=null,closed=false;
    const unsupported={kind:'unsupported',reason:'text conversation only'} as const;
    return {kind:'ok',value:{identity,events,capabilities:{maxPendingPerMessage:0,
      continuation:'same-process',toolDeclarations:'fixed-at-creation',usage:'segment',imageInput:unsupported,
      models:{kind:'supported',api:sparkLlamaModels},inspect:unsupported,fingerprint:unsupported},
      async close(){closed=true;events.close();return connection.close();},
      async run(input){
        const refused={kind:'not-attempted'} as const;
        if(closed || active)return {kind:'failed',write:refused,error:{code:closed?'closed':'busy',message:'session unavailable'}};
        if(input.images?.length || !input.prompt.trim() || Buffer.byteLength(input.prompt)>8192)
          return {kind:'failed',write:refused,error:{code:'invalid-input',message:'invalid text turn'}};
        const id=input.hostOperationId;
        const identity={hostOperationId:id,target:{kind:'session' as const,reference:session}};
        const timeout=AbortSignal.timeout(600000);
        const signal=AbortSignal.any([input.signal,timeout]);
        active=id;
        let write:HostWriteStatus=refused;
        try{
          if(signal.aborted)return unavailable({kind:'not-dispatched',reason:'aborted'});
          try{await input.recordIntent(identity,signal);}
          catch{return unavailable({kind:'not-dispatched',reason:'intent-failed'});}
          if(signal.aborted)return unavailable({kind:'not-dispatched',reason:'aborted'});
          write={kind:'outcome-unknown'};
          const user={role:'user' as const,content:input.prompt};
          let receipt=await connection.submit(id,[...history,user],signal);
          if(receipt.kind==='error'){
            if(receipt.error.code==='invalid-input' || receipt.error.code==='busy')
              return {kind:'failed',write:{kind:'not-dispatched',reason:'native-refused'},
                error:{code:receipt.error.code,message:receipt.error.code}};
            return unavailable(write);
          }
          write={kind:'accepted',evidence:{identity,source:'native-acknowledgement',nativeOperation:{namespace:'spark',id},
            observation:{namespace:'spark',schemaVersion:1,data:{state:receipt.value}}}};
          while(receipt.kind==='ok' && (receipt.value==='accepted' || receipt.value==='running')){
            await sleep(250,undefined,{signal});
            receipt=await connection.status(id,signal);
          }
          if(receipt.kind==='error' || receipt.value!=='succeeded')return unavailable(write);
          const result=await connection.result(id,signal);
          if(result.kind==='error')return unavailable(write);
          history.push(user,{role:'assistant',content:result.value});
          events.publish({kind:'text-delta',nativeItemId:id,text:result.value});
          return {kind:'complete',session,text:result.value,usage:{scope:'segment',native:{namespace:'spark',schemaVersion:1,data:{}}}};
        }catch{return unavailable(write);}
        finally{
          if(signal.aborted && write.kind!=='not-attempted')await connection.cancel(id,AbortSignal.timeout(2000));
          active=null;
        }
      },
      async continue(){return {kind:'failed',write:{kind:'not-attempted'},error:{code:'unsupported',feature:'tools',message:'text conversation only'}};},
      async interrupt({timeoutMs}){
        if(!active)return {kind:'terminal-observed'};
        const id=active;
        const signal=AbortSignal.timeout(Math.max(1,Math.min(30000,Math.trunc(timeoutMs)||1)));
        const result=await connection.cancel(id,signal);
        if(result.kind==='error')return {kind:'unconfirmed-within-bound'};
        const evidence={namespace:'spark',schemaVersion:1,data:{state:result.value}};
        if(result.value==='accepted' || result.value==='running')return {kind:'interrupted',evidence};
        return {kind:'terminal-observed',evidence};
      },
    }};
  },
};
