import React,{useEffect,useMemo,useRef,useState} from "react";
import {getSavedStudentSession} from "../lib/auth.js";
import "./AIAssistantPage.css";

const STORAGE_PREFIX="emad_ai_chats_v1_";
const suggestions=[
 "اشرح لي نظرية ذات الحدين بأس صحيح موجب",
 "حل مسألة في التفاضل خطوة بخطوة",
 "ما الفرق بين العزم والازدواج في الاستاتيكا؟",
 "اختبرني في الأعداد المركبة"
];
const makeId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const titleFrom=text=>String(text||"محادثة جديدة").trim().slice(0,34)||"محادثة جديدة";
const POLLINATIONS_TOKEN_KEY="emad_pollinations_token_v1";
const oauthRandom=bytes=>{const data=new Uint8Array(bytes);crypto.getRandomValues(data);return data;};
const base64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).split("+").join("-").split("/").join("_").replace(/=+$/,"");
const pkceChallenge=async verifier=>base64url(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)));

function RichAnswer({content}){
 const blocks=String(content||"").split("```");
 return <div className="ai-rich-answer">{blocks.map((part,index)=>{
  if(index%2)return <pre className="ai-code-block" key={index}><code>{part.replace(/^\w*\n/,"").trim()}</code></pre>;
  return <div className="ai-rich-text" key={index}>{part.split("\n").map((line,i)=>{
   const trimmed=line.trim();
   if(!trimmed)return <div className="ai-line-space" key={i}/>;
   if(/^#{1,3}\s/.test(trimmed))return <h3 key={i}>{trimmed.replace(/^#{1,3}\s/,"")}</h3>;
   if(/^[-*•]\s/.test(trimmed))return <div className="ai-list-line" key={i}><span>•</span><span>{inlineFormat(trimmed.replace(/^[-*•]\s/,""))}</span></div>;
   if(/^\d+[.)]\s/.test(trimmed))return <div className="ai-list-line numbered" key={i}><span>{trimmed.match(/^\d+/)[0]}.</span><span>{inlineFormat(trimmed.replace(/^\d+[.)]\s/,""))}</span></div>;
   if(/^\$\$.*\$\$$/.test(trimmed))return <div className="ai-equation" key={i}>{trimmed.slice(2,-2)}</div>;
   return <p key={i}>{inlineFormat(line)}</p>;
  })}</div>;
 })}</div>;
}
function inlineFormat(text){
 const parts=String(text).split(/(\*\*.*?\*\*|`[^`]+`)/g);
 return parts.map((part,i)=>part.startsWith("**")&&part.endsWith("**")?<strong key={i}>{part.slice(2,-2)}</strong>:part.startsWith("`")&&part.endsWith("`")?<code key={i}>{part.slice(1,-1)}</code>:part);
}

export default function AIAssistantPage({profile}){
 const userId=profile?.id||"student";
 const storageKey=STORAGE_PREFIX+userId;
 const [chats,setChats]=useState([]);
 const [activeId,setActiveId]=useState("");
 const [draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [sidebarOpen,setSidebarOpen]=useState(false);
 const [search,setSearch]=useState("");
 const [copiedId,setCopiedId]=useState("");
 const [connected,setConnected]=useState(()=>Boolean(sessionStorage.getItem(POLLINATIONS_TOKEN_KEY)));
 const [connecting,setConnecting]=useState(false);
 const textareaRef=useRef(null);
 const bottomRef=useRef(null);
 const activeChat=chats.find(chat=>chat.id===activeId)||null;
 const messages=activeChat?.messages||[];

 useEffect(()=>{
  try{
   const saved=JSON.parse(localStorage.getItem(storageKey)||"[]");
   if(Array.isArray(saved)&&saved.length){setChats(saved);setActiveId(saved[0].id);}
   else{const first={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([first]);setActiveId(first.id);}
  }catch{
   const first={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([first]);setActiveId(first.id);
  }
 },[storageKey]);
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  const code=params.get("code");
  if(!code)return;
  const expected=sessionStorage.getItem("emad_polli_oauth_state");
  const actual=params.get("state");
  const verifier=sessionStorage.getItem("emad_polli_pkce_verifier");
  const redirectUri=sessionStorage.getItem("emad_polli_redirect_uri");
  if(!expected||expected!==actual||!verifier||!redirectUri){
   setError("تعذر تأكيد موافقة الربط. اضغط ربط الحساب وحاول مرة أخرى.");
   window.history.replaceState({},document.title,window.location.pathname);
   return;
  }
  let cancelled=false;
  setConnecting(true);
  fetch("https://enter.pollinations.ai/api/oauth/token",{
   method:"POST",
   headers:{"Content-Type":"application/x-www-form-urlencoded"},
   body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:redirectUri,code_verifier:verifier})
  }).then(async response=>{
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data.access_token)throw new Error(data.error||"token_exchange_failed");
   if(cancelled)return;
   sessionStorage.setItem(POLLINATIONS_TOKEN_KEY,data.access_token);
   sessionStorage.removeItem("emad_polli_oauth_state");
   sessionStorage.removeItem("emad_polli_pkce_verifier");
   sessionStorage.removeItem("emad_polli_redirect_uri");
   setConnected(true);setError("");
   window.history.replaceState({},document.title,redirectUri);
  }).catch(()=>{if(!cancelled)setError("مقدرناش نكمل ربط الحساب. جرّب الربط مرة تانية.");})
   .finally(()=>{if(!cancelled)setConnecting(false);});
  return()=>{cancelled=true;};
 },[]);
 useEffect(()=>{if(chats.length)try{localStorage.setItem(storageKey,JSON.stringify(chats.slice(0,60)));}catch{}},[chats,storageKey]);
 useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"});},[messages.length,busy,activeId]);
 const sortedChats=useMemo(()=>[...chats].filter(chat=>chat.title.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)),[chats,search]);
 const updateChat=(id,updater)=>setChats(old=>old.map(chat=>chat.id===id?updater(chat):chat));
 const newChat=()=>{
  if(busy)return;
  const chat={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};
  setChats(old=>[chat,...old]);setActiveId(chat.id);setDraft("");setError("");setSidebarOpen(false);
 };
 const removeChat=(id,event)=>{
  event?.stopPropagation();if(busy)return;
  const next=chats.filter(chat=>chat.id!==id);
  if(!next.length){const fresh={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([fresh]);setActiveId(fresh.id);}
  else{setChats(next);if(activeId===id)setActiveId(next[0].id);}
 };
 const connectPollinations=async()=>{
  if(connecting)return;
  try{
   setConnecting(true);setError("");
   const verifier=base64url(oauthRandom(32));
   const challenge=await pkceChallenge(verifier);
   const state=base64url(oauthRandom(24));
   const redirectUri=window.location.origin+window.location.pathname;
   sessionStorage.setItem("emad_polli_pkce_verifier",verifier);
   sessionStorage.setItem("emad_polli_oauth_state",state);
   sessionStorage.setItem("emad_polli_redirect_uri",redirectUri);
   const params=new URLSearchParams({
    response_type:"code",
    redirect_uri:redirectUri,
    scope:"usage",
    models:"text",
    expiry:"7",
    budget:"1",
    state,
    code_challenge:challenge,
    code_challenge_method:"S256"
   });
   window.location.href="https://enter.pollinations.ai/authorize?"+params.toString();
  }catch{
   setConnecting(false);
   setError("المتصفح لم يسمح ببدء الربط. حدّث الصفحة وحاول مرة أخرى.");
  }
 };
 const disconnectPollinations=()=>{
  sessionStorage.removeItem(POLLINATIONS_TOKEN_KEY);
  setConnected(false);
  setError("تم فصل ربط خدمة الذكاء الاصطناعي من هذا التبويب.");
 };
 const send=async(value)=>{
  const text=String(value??draft).trim();if(!text||busy)return;
  const session=getSavedStudentSession();
  const pollinationsAccessToken=sessionStorage.getItem(POLLINATIONS_TOKEN_KEY);
  if(!pollinationsAccessToken){setError("اربط حساب خدمة الذكاء الاصطناعي أولًا من الزر الموجود أعلى الصفحة.");return;}
  if(!session?.access_token){setError("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");return;}
  let target=activeChat;
  if(!target){target={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([target]);setActiveId(target.id);}
  const userMessage={id:makeId(),role:"user",content:text,createdAt:Date.now()};
  const nextMessages=[...(target.messages||[]),userMessage];
  updateChat(target.id,chat=>({...chat,title:chat.messages.length?chat.title:titleFrom(text),messages:nextMessages,updatedAt:Date.now()}));
  setDraft("");setError("");setBusy(true);
  try{
   const response=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify({pollinationsAccessToken,messages:nextMessages.slice(-14).map(item=>({role:item.role,content:item.content}))})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||"تعذر الحصول على رد المساعد.");
   const assistantMessage={id:makeId(),role:"assistant",content:data.text||"لم يصل رد نصي من المساعد.",createdAt:Date.now()};
   updateChat(target.id,chat=>({...chat,messages:[...chat.messages,assistantMessage],updatedAt:Date.now()}));
  }catch(err){
   const messages={
    assistant_not_configured:"خدمة المساعد غير مهيأة على المنصة. تواصل مع الإدارة.",
    pollinations_not_connected:"اربط حساب خدمة الذكاء الاصطناعي أولًا.",
    pollinations_auth_error:"انتهت صلاحية الربط. افصل الحساب ثم اربطه من جديد.",
    pollinations_balance:"رصيد حساب خدمة الذكاء الاصطناعي غير كافٍ. راجع الرصيد أو حد الإنفاق في حسابك.",
    daily_limit:"وصلت إلى حد الاستخدام المجاني المؤقت. حاول مرة أخرى لاحقًا.",
    student_access_required:"هذه الخدمة متاحة لحسابات الطلاب المسجلة فقط.",
    invalid_session:"انتهت جلسة الدخول. سجّل الدخول مرة أخرى.",
    provider_rate_limit:"النموذج المجاني مشغول حاليًا. انتظر قليلًا ثم حاول مجددًا.",
    provider_unavailable:"النماذج المجانية غير متاحة مؤقتًا. حاول بعد قليل.",
    provider_error:"حصلت مشكلة في خدمة الذكاء الاصطناعي. حاول مرة أخرى بعد قليل."
   };
   setError(messages[err.message]||err.message||"تعذر الاتصال بالمساعد.");
  }finally{setBusy(false);textareaRef.current?.focus();}
 };
 const copy=async(message)=>{
  try{await navigator.clipboard.writeText(message.content);setCopiedId(message.id);window.setTimeout(()=>setCopiedId(""),1400);}catch{setError("تعذر نسخ الإجابة من هذا المتصفح.");}
 };
 const exportChat=()=>{
  if(!messages.length)return;
  const body=messages.map(m=>(m.role==="user"?"أنت":"مساعد عماد") +"\n"+m.content).join("\n\n--------------------\n\n");
  const blob=new Blob([body],{type:"text/plain;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(activeChat?.title||"emad-chat")+".txt";a.click();URL.revokeObjectURL(url);
 };
 const onKeyDown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}};
 return <main className="ai-assistant" dir="rtl">
  <aside className={"ai-sidebar "+(sidebarOpen?"is-open":"")}>
   <div className="ai-side-top"><div className="ai-brand-mark"><span>∑</span></div><div className="ai-brand-copy"><b>EMAD AI</b><small>ACADEMY INTELLIGENCE</small></div><button className="ai-mobile-close" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة">×</button></div>
   <button className="ai-new-chat" onClick={newChat}><span>＋</span> محادثة جديدة</button>
   <label className="ai-search"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث في محادثاتك"/></label>
   <div className="ai-history-title">مكتبة المحادثات <small>{chats.length}</small></div>
   <div className="ai-history-list">{sortedChats.map(chat=><div key={chat.id} className={"ai-history-item "+(chat.id===activeId?"active":"")}><button className="ai-history-select" onClick={()=>{setActiveId(chat.id);setSidebarOpen(false);setError("");}}><span className="ai-history-icon">◷</span><span className="ai-history-name">{chat.title}</span></button><button className="ai-history-delete" onClick={e=>removeChat(chat.id,e)} aria-label="حذف المحادثة">×</button></div>)}</div>
   <div className="ai-side-foot"><span className="ai-online-dot"/><div><b>مساعد عماد الدراسي</b><small>مصمم لمناهج الثانوية العامة</small></div></div>
  </aside>
  {sidebarOpen?<button className="ai-sidebar-backdrop" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة"/>:null}
  <section className="ai-main">
   <header className="ai-topbar"><button className="ai-menu-button" onClick={()=>setSidebarOpen(true)} aria-label="فتح المحادثات">☰</button><div className="ai-top-title"><span className="ai-top-eyebrow">EMAD MATH ACADEMY</span><b>المساعد الذكي</b></div><div className="ai-model-chip"><i/><span>وضع المذاكرة الذكي</span></div><button className="ai-export" onClick={connected?disconnectPollinations:connectPollinations} disabled={connecting}>{connecting?"جارٍ الربط...":connected?"فصل الربط":"ربط الذكاء الاصطناعي"}</button>{messages.length>0?<button className="ai-export" onClick={exportChat} title="تصدير المحادثة">⇩ <span>تصدير</span></button>:null}</header>
   <div className={"ai-chat-scroll "+(!messages.length?"is-empty":"")}>
    {!messages.length?<div className="ai-welcome">
      <div className="ai-orb"><span>∑</span><i/><i/><i/></div>
      <span className="ai-welcome-kicker">YOUR PERSONAL LEARNING SPACE</span>
      <h1>خلّينا نفهمها <em>مع بعض.</em></h1>
      <p>اسأل في الرياضيات، ابعت مسألة، أو اطلب شرحًا خطوة بخطوة. هنرتب الفكرة والقانون والحل بطريقة واضحة.</p>
      <div className="ai-suggestions">{suggestions.map((item,index)=><button key={index} onClick={()=>send(item)}><span>{["∑","∫","ƒ","✓"][index]}</span><b>{item}</b><i>←</i></button>)}</div>
      <div className="ai-welcome-note"><span>✦</span> شرح منظم · خطوات واضحة · تدريب مستمر</div>
     </div>:<div className="ai-message-list">{messages.map(message=><article key={message.id} className={"ai-message "+message.role}><div className="ai-message-avatar">{message.role==="assistant"?<span>∑</span>:<span>أنت</span>}</div><div className="ai-message-body"><div className="ai-message-head"><div className="ai-message-label">{message.role==="assistant"?"مساعد عماد":"أنت"}</div><time>{new Date(message.createdAt).toLocaleTimeString("ar-EG",{hour:"2-digit",minute:"2-digit"})}</time></div><div className="ai-message-text">{message.role==="assistant"?<RichAnswer content={message.content}/>:message.content}</div>{message.role==="assistant"?<div className="ai-message-actions"><button onClick={()=>copy(message)}>{copiedId===message.id?"✓ تم النسخ":"▢ نسخ"}</button></div>:null}</div></article>)}{busy?<article className="ai-message assistant"><div className="ai-message-avatar">∑</div><div className="ai-message-body"><div className="ai-message-label">مساعد عماد</div><div className="ai-thinking"><i/><i/><i/><span>بيرتب الإجابة وبيجهز الشرح...</span></div></div></article>:null}<div ref={bottomRef}/></div>}
   </div>
   <div className="ai-composer-wrap">
    {error?<div className="ai-error"><span>تنبيه: {error}</span><button onClick={()=>setError("")}>×</button></div>:null}
    <div className="ai-composer"><textarea ref={textareaRef} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={6000} placeholder="اكتب سؤالك أو المسألة اللي محتاج تفهمها..." disabled={busy}/><div className="ai-composer-bottom"><span>Enter للإرسال · Shift + Enter لسطر جديد</span><span className="ai-char-count">{draft.length}/6000</span><button onClick={()=>send()} disabled={!draft.trim()||busy} aria-label="إرسال الرسالة">{busy?<span className="ai-send-loading"/>:<span>↑</span>}</button></div></div>
    <p className="ai-disclaimer">مساعد تعليمي — راجع خطوات الحل والقوانين قبل الاعتماد عليها.</p>
   </div>
  </section>
 </main>;
}
