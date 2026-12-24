import {createHash} from 'node:crypto';
import type {AdapterInstance, Outcome} from '../core/contracts.js';
import {sparkModels, type ImageModel} from './registry.js';
import {failure,state,validOptions,WorkerConnection,type ImageError,type WorkerOptions,type WorkerState} from './worker.js';
export type {ImageError,WorkerOptions};
export interface ImageInput {
  model:ImageModel; operation:'generate'|'edit'; prompt:string; size:number; steps:number; seed:number; inputs:readonly Uint8Array[];
}
type Status=Promise<Outcome<WorkerState,ImageError>>;
export interface ImageAdapter extends AdapterInstance<'spark'> {
  submit(id:string,input:ImageInput,signal:AbortSignal):Status;
  status(id:string,signal:AbortSignal):Status;
  cancel(id:string,signal:AbortSignal):Status;
  acknowledge(id:string,signal:AbortSignal):Status;
  result(id:string,signal:AbortSignal):Promise<Outcome<Uint8Array,ImageError>>;
}
const identity={engine:'spark',adapter:'image',version:'1',contractVersion:1} as const;
export const sparkImage = {
  identity,
  async open(options:WorkerOptions,signal:AbortSignal):Promise<Outcome<ImageAdapter,ImageError>> {
    if(signal.aborted)return failure('cancelled');
    if(!validOptions(options))return failure('invalid-input');
    const worker=new WorkerConnection(options);
    const empty=Buffer.alloc(0);
    return {kind:'ok',value:{identity,close:()=>worker.close(),
      async submit(id,input,sig) {
        const {model,operation,prompt,size,steps,seed,inputs}=input;
        const profile=sparkModels.find(p=>p.id===model);
        if(!profile || !(profile.operations as readonly string[]).includes(operation) ||
          !Array.isArray(inputs) || inputs.length>profile.maxInputs || (operation==='edit')!==(inputs.length>0) ||
          typeof prompt!=='string' || !prompt.trim() || prompt.trim().length>2048 ||
          ![512,1024].includes(size) || !Number.isInteger(seed) || seed<0 || seed>0xffffffff ||
          !Number.isInteger(steps) || steps<1 || steps>(model==='z-image-turbo'?8:100))return failure('invalid-input');
        let total=0;
        for(const image of inputs) {
          if(!(image instanceof Uint8Array) || !image.length || image.length>8*1024*1024)return failure('invalid-input');
          total+=image.length;
        }
        if(total>32*1024*1024)return failure('invalid-input');
        const frames=inputs.map(bytes=>({length:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}));
        const control=Buffer.from(JSON.stringify({model,operation,prompt:prompt.trim(),size,steps,seed,frames}));
        const prefix=Buffer.alloc(4);
        prefix.writeUInt32BE(control.length);
        return state(worker.send('PUT',id,'',Buffer.concat([prefix,control,...inputs]),sig));
      },
      status:(id,sig)=>state(worker.send('GET',id,'',empty,sig)),
      cancel:(id,sig)=>state(worker.send('POST',id,'/cancel',empty,sig)),
      acknowledge:(id,sig)=>state(worker.send('POST',id,'/ack',empty,sig)),
      async result(id,sig) {
        const reply=await worker.send('GET',id,'/result',empty,sig);
        if(reply.kind==='ok' && !reply.value.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return failure('native-failure');
        return reply;
      },
    }};
  },
};
