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
