// Shared by the three screens and by the HTTP fault tests.
export class HttpError extends Error {
  constructor(code, message) {super(message); this.code=code;}
}
export class DeliveryPending extends Error {}
const okStatus = new Set(['accepted','grading','complete']);
const timeout=15000;

function pause(delay, signal) {
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const stop=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},delay);
    signal?.addEventListener('abort',stop,{once:true});
  });
}

export class Client {
  constructor(origin, ticket, {transport=globalThis.fetch.bind(globalThis), storage=globalThis.localStorage, onProgress=()=>{}}={}) {
    this.origin=origin;
    this.ticket=ticket;
    this.storage=storage;
    this.transport=transport;
    this.onProgress=onProgress;
  }
  async http(path, {body, signal, post=false}={}) {
    const abort=new AbortController(), onAbort=()=>abort.abort();
    signal?.throwIfAborted();
    signal?.addEventListener('abort',onAbort,{once:true});
    const timer=setTimeout(onAbort,timeout);
    try {
      const headers=path==='catalog'?{}:{Authorization:'Bearer '+this.ticket};
      if (body) headers['Content-Type']='application/json';
      const res=await this.transport(this.origin+'/api/'+path,{
        method:post || body?'POST':'GET',body:body?JSON.stringify(body):undefined,
        cache:'no-store',signal:abort.signal,credentials:'omit',headers,redirect:'error',referrerPolicy:'no-referrer'
      });
      const data=await res.json();
      if (!res.ok) throw new HttpError(res.status,data.error);
      if (path!=='session' && path!=='catalog' && (!this.userId || data.userId!==this.userId))
        throw new HttpError(403,'owner_mismatch');
      return data;
    } finally {clearTimeout(timer);signal?.removeEventListener('abort',onAbort);}
  }
  async login(signal) {
    const me=await this.http('session',{signal});
    if (!/^lab-[a-f0-9]{16}-\d{2}$/.test(me.userId) || !Number.isInteger(me.number) ||
        me.number<1 || me.number>34 || Number(me.userId.slice(-2))!==me.number) throw new HttpError(403,'invalid_session');
    this.userId=me.userId;
    this.prefix='lab-outbox:v1:'+me.userId+':';
    return me;
  }
  async catalog(signal) {
    const {version,problems}=await this.http('catalog',{signal});
    this.questions={version,problems};
    return problems;
  }
  async history(signal) { return (await this.http('history',{signal})).records; }
  async refresh(signal) {
    const known=this.questions;
    const query=known?'&v='+encodeURIComponent(known.version):'';
    const data=await this.http('history?include=catalog'+query,{signal});
    // A previous Pages deployment can answer while a release propagates.
    // It still authenticates the history, but does not know the catalog flag.
    if (data.version===undefined && Array.isArray(data.records))
      return {problems:await this.catalog(signal),records:data.records};
    if (Array.isArray(data.problems)) this.questions={version:data.version,problems:data.problems};
    else if (!known || data.version!==known.version) throw new Error('問題の版を照合できません。');
    return {problems:data.problems||known.problems,records:data.records};
  }
  keep(input) {
    if (!this.userId) throw new HttpError(401,'no_session');
    const key=this.prefix+input.id, raw=JSON.stringify(input);
    const prior=this.storage.getItem(key);
    if (prior && prior!==raw) throw new HttpError(409,'local_conflict');
    this.storage.setItem(key,raw);
    if (this.storage.getItem(key)!==raw) throw new Error('端末に保存できないため、送信していません。');
  }
  held(id) {
    if (!this.userId) return;
    const s=this.storage;
    for (let i=0;i<s.length;i++) {
      const key=s.key(i);
      if (!key?.startsWith(this.prefix) || (id && key!==this.prefix+id)) continue;
      const entry=JSON.parse(s.getItem(key));
      if (entry && key===this.prefix+entry.id && typeof entry.answer==='string') return entry;
    }
  }
  acknowledge(id) {
    if (this.userId && this.held(id)) this.storage.removeItem(this.prefix+id);
  }
  // Unknown delivery -> look up first. Only a definitive 404 plus a matching
  // durable outbox entry permits another POST, always with the original UUID.
  async deliver(input,{signal,resume=false,onAccepted=()=>{},budget=90000}={}) {
    if (!resume) this.keep(input);
    const original=this.held(input.id);
    if (original && (original.problemId!==input.problemId ||
        (input.answer!==undefined && original.answer!==input.answer))) throw new HttpError(409,'local_conflict');
    let check=resume, accepted=false, failures=0;
    const start=performance.now();
    while (performance.now()-start < budget) {
      signal?.throwIfAborted();
      let record;
      try {
        const reply=check
          ? await this.http('status/'+input.id,{post:true,signal})
          : await this.http('submissions',{body:original,signal});
        record=reply.record;
      } catch(error) {
        signal?.throwIfAborted();
        if (check && error instanceof HttpError && error.code===404 && original && !accepted) {
          check=false;
          continue;
        }
        if (error instanceof HttpError && error.code<500 && ![408,429].includes(error.code)) throw error;
        check=true;
        this.onProgress('retry');
        await pause(Math.min(4000,350*2**Math.min(failures++,4))+Math.random()*250,signal);
        continue;
      }
      if (!record || record.id!==input.id || record.problemId!==input.problemId ||
          (original && (record.answer!==original.answer || record.level!==original.level)) ||
          !okStatus.has(record.state)) throw new HttpError(409,'receipt_mismatch');
      if (!accepted) {
        accepted=true;
        this.onProgress('saved');
        await onAccepted(record);
      }
      if (record.state==='complete' && record.feedback) {
        this.onProgress('complete');
        return record;
      }
      check=true;
      failures=0;
      await pause(700+Math.random()*300,signal);
    }
    throw new DeliveryPending('回答は端末に保存されています。提出結果を自動で確認します。');
  }
}
