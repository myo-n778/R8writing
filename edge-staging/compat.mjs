import {Client, HttpError, DeliveryPending} from './client.mjs';

const key='lab-session-v1';
const page=location.pathname.split('/').at(-1).replace(/(?:\.html)?$/,'.html');
const allowed=['writing.html','writing2.html','writing-tex.html'];
const labHost=/^https:\/\/(?:[a-f0-9]{8}\.)?r8writing-lab-35eeeb43632526a921d7\.pages\.dev$/;
const local=location.hostname==='127.0.0.1';
const info=document.querySelector('#lab-state');
const note=text=>{info.textContent=text;};

async function endpoint() {
  if (location.origin==='https://myo-n778.github.io' && location.pathname.startsWith('/R8writing/edge-staging/'))
    return 'https://r8writing-lab-35eeeb43632526a921d7.pages.dev';
  const origin=location.origin==='http://127.0.0.1:8796' ? (await (await fetch('/__lab_config',{cache:'no-store'})).json()).origin : location.origin;
  if (!(labHost.test(origin) || (local && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)))) throw Error('invalid target');
  return origin;
}

function format(records,problems) {
  const states=new Map(), history=[], pendingSubmissions=[];
  for (const r of records) {
    const {problemId,id:submissionId,answer,feedback}=r;
    const date=new Date(r.accepted).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false});
    const state=states.get(problemId) || {problemId,attemptCount:0,bestEvaluation:'',bestEvaluationDate:''};
    state.attemptCount++;
    const rank=['','F','C','B',"A'",'A'];
    if (feedback && rank.indexOf(feedback.evaluation)>rank.indexOf(state.bestEvaluation))
      Object.assign(state,{bestEvaluation:feedback.evaluation,bestEvaluationDate:date});
    states.set(problemId,state);
    if (!feedback) {
      pendingSubmissions.push({submissionId,problemId,submissionStatus:'pending'});
      continue;
    }
    history.push({...problems.find(q=>q.problemId===problemId),...feedback,answer,submissionId,problemId,date,
      submittedAtMs:Date.parse(r.accepted),printSequence:records.length-history.length});
  }
  const questions=problems.map(q=>{
    const s=states.get(q.problemId)||{attemptCount:0,bestEvaluation:'',bestEvaluationDate:''};
    return {...q,...s,attemptsRemaining:Math.max(0,q.maxAttempts-s.attemptCount)};
  });
  return {questions,history,pendingSubmissions,problemStates:[...states.values()]};
}

function privateStorage(store,userId) {
  const prefix='r8-lab:'+userId+':';
  const keys=()=>Object.keys(store).filter(k=>k.startsWith(prefix));
  return {
    fullKey:k=>prefix+k,
    get length(){return keys().length;},
    key:i=>keys()[i]?.slice(prefix.length)??null,
    getItem:k=>store.getItem(prefix+k),
    setItem:(k,v)=>store.setItem(prefix+k,v),
    removeItem:k=>store.removeItem(prefix+k)
  };
}

// Do not edit the active catalog to show a retired question: it cannot be
// selected for a new answer, and its historical text must never be guessed.
function reviewCatalog(active,history) {
  const ids=new Set(active.map(q=>q.problemId));
  const archived=[];
  for(const [problemId,rows] of history) {
    if(ids.has(problemId)) continue;
    const {unit,subunit,assignmentType}=rows[0];
    archived.push({archiveOnly:true,problemId,unit,subunit,assignmentType,
      title:[unit,subunit].filter(Boolean).join(' / ')||'過去の問題',
      prompt:'履歴のみ',maxAttempts:rows.length,attemptsRemaining:0});
  }
  return active.concat(archived);
}

function adapter(c,me) {
  let cached=[];
  const userId=me.userId;
  async function request(p,signal) {
    if (p.userId && p.userId!==userId) throw new HttpError(403,'owner_mismatch');
    const action=p.action;
    if (action==='gradeWriting' || action==='submissionStatus') {
      const data={id:p.submissionId,problemId:p.problemId};
      const resume=action==='submissionStatus';
      if (!resume) Object.assign(data,{answer:p.answer,level:p.feedbackLevel});
      try {
        // Hand control back before the outer screen timeout, including
        // the last network request (15s) and retry delay (up to 4.25s).
        const record=await c.deliver(data,{signal,resume,budget:resume?39000:90000});
        return Response.json({success:true,submissionStatus:'completed',submissionId:record.id,feedback:record.feedback});
      } catch(e) {
        if(e instanceof DeliveryPending) return Response.json({success:false,
          submissionId:data.id,submissionStatus:'pending',message:e.message});
        if (e.code===409 && e.message==='already_saved') {
          const found=(await c.history(signal)).find(r=>r.problemId===data.problemId && r.answer===data.answer && r.level===data.level);
          if (found) {
            const row=await c.deliver({id:found.id,problemId:found.problemId},{resume:true,signal});
            return Response.json({success:true,submissionStatus:'completed',submissionId:row.id,feedback:row.feedback});
          }
        }
        if (e.code===400 || e.code===409 && e.message==='conflict_or_limit')
          return Response.json({error:'提出条件を確認してください。入力した回答は保持しています。',submissionStatus:'rejected'});
        throw e;
      }
    }
    const config={writingAiEnabled:true,writingMaxAttemptsPerProblem:3};
    if (action==='getQuestions') {
      cached=await c.catalog(signal);
      return Response.json({success:true,config,problems:cached});
    }
    if (!['syncWriting','historyExport'].includes(action)) throw new Error('検証対象外の操作です。');
    let rows;
    if (p.historyOnly || action==='historyExport') rows=await c.history(signal);
    else {
      const {problems,records}=await c.refresh(signal);
      cached=problems;
      rows=records;
    }
    const {questions,history,pendingSubmissions,problemStates}=format(rows,cached);
    const common={success:true,userId};
    if (action==='historyExport') return Response.json({...common,historyComplete:true,
      historySelection:p.printLatest?'latest':'all',
      history:p.printLatest?history.filter((r,i)=>history.findIndex(x=>x.problemId===r.problemId)===i):history});
    if (p.historyOnly) {
      const submissionId=p.submissionId||'',problemId=p.problemId||'';
      return Response.json({...common,historyOnly:true,submissionId,problemId,
        myHistory:history.filter(r=>!submissionId || r.submissionId===submissionId),
        problemStates:problemStates.filter(r=>!problemId || r.problemId===problemId)});
    }
    return Response.json({...common,config,problems:questions,myHistory:history,pendingSubmissions,
      identity:{userId,studentCode:userId,legacyUserIds:[]},usage:{maxAttemptsPerProblem:3}});
  }
  return {request,userId,reviewCatalog,number:me.number,origin:c.origin,
    localStorage:privateStorage(localStorage,userId),sessionStorage:privateStorage(sessionStorage,userId),
    restore() {
      const stored=c.held();
      if (!stored) return null;
      return JSON.stringify({userId,action:'gradeWriting',problemId:stored.problemId,
        submissionId:stored.id,answer:stored.answer,feedbackLevel:stored.level});
    },
    clear:id=>c.acknowledge(id),
    logout:()=>{sessionStorage.removeItem(key);location.replace('./index.html');}};
}

function script(src) {
  return new Promise((resolve,reject)=>{
    const s=document.createElement('script');
    s.src=src;
    s.onload=resolve;
    s.onerror=reject;
    document.head.appendChild(s);
  });
}
async function main() {
  const origin=await endpoint();
  if (!allowed.includes(page)) {
    document.querySelector('#lab-login').addEventListener('submit',async event=>{
      event.preventDefault();
      const field=document.querySelector('#lab-ticket');
      const token=field.value.trim();
      const screen=document.querySelector('#lab-screen').value;
      if (!allowed.includes(screen)) return;
      note('検証用の受付を確認中');
      try {
        await new Client(origin,token).login();
        sessionStorage.setItem(key,token);
        field.value='';
        location.replace('./'+screen);
      } catch {note('検証用の認証情報と通信状態を確認してください。');}
    });
    document.querySelector('#lab-start').disabled=false;
    return;
  }
  const ticket=sessionStorage.getItem(key);
  if (!ticket) {location.replace('./index.html');return;}
  let mode='模擬採点';
  const client=new Client(origin,ticket,{onProgress:state=>{
    note({retry:'通信の復旧を待っています。自動で再確認します。',saved:'原文を保存済み。'+mode+'中',complete:mode+'が完了しました'}[state]);
  }});
  while (true) {
    try {
      const me=await client.login();
      if (me.provider==='responses') mode='AI採点';
      window.writingEdge=adapter(client,me);
      break;
    } catch(e) {
      if (e.code===401 || e.code===403) {sessionStorage.removeItem(key);location.replace('./index.html');return;}
      note('通信の復旧を待っています。下書きは保持しています。');
      await new Promise(resolve=>setTimeout(resolve,3000));
    }
  }
  note('架空データ専用・'+mode);
  await script('./'+page.replace('.html','.js'));
  await script('./writing-classroom.js');
  document.body.classList.remove('lab-loading');
}
main().catch(()=>note('検証画面を開けませんでした。'));
