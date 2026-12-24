import { request } from 'node:https';
import type { Outcome, AdapterError } from '../core/contracts.js';

export type ImageError = AdapterError | {code:'unavailable' | 'timeout' | 'cancelled';message:string};
export interface WorkerOptions { origin:string; ca:Buffer; cert:Buffer; key:Buffer }
type Reply = Outcome<Buffer, ImageError>;
export function failure(code:Exclude<ImageError['code'],'unsupported'>): {kind:'error';error:ImageError} {
  return {kind:'error',error:{code,message:code}};
}
export function validOptions(options:WorkerOptions):boolean {
  try {
    const url=new URL(options.origin);
    return url.protocol==='https:' && url.origin===options.origin &&
      [options.ca,options.cert,options.key].every(value=>Buffer.isBuffer(value) && value.length>0);
  } catch { return false; }
}
export class WorkerConnection {
  private readonly stopped=new AbortController();
  private readonly options:WorkerOptions;
  constructor(options:WorkerOptions) { this.options=options; }
  async close():Promise<Outcome<void>> {
    this.stopped.abort();
    return {kind:'ok',value:undefined};
  }
  async send(method:string,id:string,suffix:string,body:Buffer,signal:AbortSignal):Promise<Reply> {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) return failure('invalid-input');
    if (this.stopped.signal.aborted) return failure('closed');
    if (signal.aborted) return failure('cancelled');
    const timeout=AbortSignal.timeout(30_000);
    const combined=AbortSignal.any([signal,timeout,this.stopped.signal]);
    const binary=suffix==='/result';
    try {
      return await new Promise<Reply>((resolve,reject)=>{
        const req=request(this.options.origin+'/operations/'+id+suffix,{
          ca:this.options.ca,cert:this.options.cert,key:this.options.key, method, signal:combined, rejectUnauthorized:true, agent:false,
          headers:{'content-length':body.length,'content-type':'application/octet-stream'},
        },async res=>{
          try {
            const status=res.statusCode??0;
            if (status<200 || status>=300) {
              res.destroy();
              return resolve(failure(status===429?'busy':status===400 || status===409?'invalid-input':status===503?'unavailable':'native-failure'));
            }
            const limit=binary?8*1024*1024:65536;
            if (Number(res.headers['content-length'])>limit) throw Error();
            const parts:Buffer[]=[];
            let count=0;
            for await (const chunk of res) {
              count+=chunk.length;
              if (count>limit) throw Error();
              parts.push(chunk);
            }
            resolve({kind:'ok',value:Buffer.concat(parts)});
          } catch {res.destroy();resolve(failure('native-failure'));}
        });
        req.on('error',reject);
        req.end(body);
      });
    } catch {return failure(signal.aborted?'cancelled':timeout.aborted?'timeout':this.stopped.signal.aborted?'closed':'unavailable');}
  }
}

export const states=['accepted','running','succeeded','failed','cancelled','indeterminate','expired','acknowledged'] as const;
export type WorkerState=typeof states[number];
export async function state(reply:Promise<Reply>):Promise<Outcome<WorkerState,ImageError>> {
  const result=await reply;
  if(result.kind==='error')return result;
  try {
    const value=JSON.parse(result.value.toString('utf8'));
    if(states.includes(value.state))return {kind:'ok',value:value.state};
  } catch { /* Malformed worker reply. */ }
  return failure('native-failure');
}
