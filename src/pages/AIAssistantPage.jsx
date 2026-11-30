import React,{useEffect,useMemo,useRef,useState} from "react";
import {getSavedStudentSession} from "../lib/auth.js";
import "./AIAssistantPage.css";

const STORAGE_PREFIX="emad_ai_chats_v1_";
const suggestions=[
 "اشرح لي فكرة صعبة في التفاضل بمثال بسيط",
 "اديني تلميح لمسألة من غير ما تقول الحل",
 "اعمل لي 5 أسئلة اختيار من متعدد في الجبر",
 "اختبرني سؤال سؤال وصحح إجاباتي"
];
const makeId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const titleFrom=text=>String(text||"محادثة جديدة").trim().slice(0,34)||"محادثة جديدة";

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
 const textareaRef=useRef(null);
 const bottomRef=useRef(null);
 const abortRef=useRef(null);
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
 const stop=()=>{abortRef.current?.abort();};
 const send=async(value)=>{
  const text=String(value??draft).trim();if(!text||busy)return;
  const session=getSavedStudentSession();
  if(!session?.access_token){setError("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");return;}
  let target=activeChat;
  if(!target){target={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([target]);setActiveId(target.id);}
  const userMessage={id:makeId(),role:"user",content:text,createdAt:Date.now()};
  const nextMessages=[...(target.messages||[]),userMessage];
  updateChat(target.id,chat=>({...chat,title:chat.messages.length?chat.title:titleFrom(text),messages:nextMessages,updatedAt:Date.now()}));
  setDraft("");setError("");setBusy(true);
  const assistantId=makeId();
  updateChat(target.id,chat=>({...chat,messages:[...chat.messages,{id:assistantId,role:"assistant",content:"",createdAt:Date.now()}],updatedAt:Date.now()}));
  const controller=new AbortController();abortRef.current=controller;
  try{
   const response=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify({messages:nextMessages.slice(-18).map(item=>({role:item.role,content:item.content}))}),signal:controller.signal});
   if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||"تعذر الحصول على رد المساعد.");}
   if(!response.body)throw new Error("provider_error");
   const reader=response.body.getReader();const decoder=new TextDecoder();let buffer="",answer="";
   while(true){
    const {value,done}=await reader.read();if(done)break;
    buffer+=decoder.decode(value,{stream:true});
    const lines=buffer.split("\n");buffer=lines.pop()||"";
    for(const line of lines){
     if(!line.startsWith("data:"))continue;
     const payload=line.slice(5).trim();if(!payload||payload==="[DONE]")continue;
     try{
      const chunk=JSON.parse(payload);const delta=chunk.choices?.[0]?.delta?.content;
      if(typeof delta==="string"&&delta){
       answer+=delta;
       updateChat(target.id,chat=>({...chat,messages:chat.messages.map(item=>item.id===assistantId?{...item,content:answer}:item),updatedAt:Date.now()}));
      }
     }catch{}
    }
   }
   if(!answer.trim())throw new Error("provider_error");
  }catch(err){
   if(err.name==="AbortError"){
    updateChat(target.id,chat=>({...chat,messages:chat.messages.filter(item=>item.id!==assistantId||item.content.trim())}));
   }else{
    updateChat(target.id,chat=>({...chat,messages:chat.messages.filter(item=>item.id!==assistantId)}));
    const errors={
     assistant_not_configured:"خدمة المساعد غير مهيأة على المنصة. تواصل مع الإدارة.",
     provider_auth_error:"مفتاح OpenRouter غير صحيح. راجع إعدادات الخدمة.",
     provider_balance:"رصيد OpenRouter غير كافٍ أو النموذج غير متاح لهذا الحساب.",
     provider_rate_limit:"وصلت إلى حد الطلبات أو النموذج مشغول. حاول بعد قليل.",
     student_access_required:"هذه الخدمة متاحة لحسابات الطلاب المسجلة فقط.",
     invalid_session:"انتهت جلسة الدخول. سجّل الدخول مرة أخرى.",
     provider_unavailable:"النماذج المجانية غير متاحة مؤقتًا. حاول بعد قليل.",
     provider_error:"حصلت مشكلة في خدمة الذكاء الاصطناعي. حاول مرة أخرى بعد قليل."
    };
    setError(errors[err.message]||err.message||"تعذر الاتصال بالمساعد.");
   }
  }finally{abortRef.current=null;setBusy(false);textareaRef.current?.focus();}
 };
 const copy=async(message)=>{
  try{await navigator.clipboard.writeText(message.content);setCopiedId(message.id);window.setTimeout(()=>setCopiedId(""),1400);}catch{setError("تعذر نسخ الإجابة من هذا المتصفح.");}
 };
 const exportChat=()=>{
  if(!messages.length)return;
  const body=messages.map(m=>(m.role==="user"?"أنت":"يوسف AI") +"\n"+m.content).join("\n\n--------------------\n\n");
  const blob=new Blob([body],{type:"text/plain;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=(activeChat?.title||"emad-chat")+".txt";a.click();URL.revokeObjectURL(url);
 };
 const onKeyDown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}};
 return <main className="ai-assistant" dir="rtl">
  <aside className={"ai-sidebar "+(sidebarOpen?"is-open":"")}>
   <div className="ai-side-top"><div className="ai-brand-mark"><span>∑</span></div><div className="ai-brand-copy"><b>YOUSEF AI</b><small>CREATED BY YOUSEF ASHRAF</small></div><button className="ai-mobile-close" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة">×</button></div>
   <button className="ai-new-chat" onClick={newChat}><span>＋</span> محادثة جديدة</button>
   <label className="ai-search"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث في محادثاتك"/></label>
   <div className="ai-history-title">محادثاتك المحفوظة <small>{chats.length}</small></div>
   <div className="ai-history-list">{sortedChats.map(chat=><div key={chat.id} className={"ai-history-item "+(chat.id===activeId?"active":"")}><button className="ai-history-select" onClick={()=>{setActiveId(chat.id);setSidebarOpen(false);setError("");}}><span className="ai-history-icon">◷</span><span className="ai-history-name">{chat.title}</span></button><button className="ai-history-delete" onClick={e=>removeChat(chat.id,e)} aria-label="حذف المحادثة">×</button></div>)}</div>
   <div className="ai-side-foot"><span className="ai-online-dot"/><div><b>يوسف AI الدراسي</b><small>من إنشاء يوسف أشرف · مساعدك الدراسي</small></div></div>
  </aside>
  {sidebarOpen?<button className="ai-sidebar-backdrop" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة"/>:null}
  <section className="ai-main">
   <header className="ai-topbar"><button className="ai-menu-button" onClick={()=>setSidebarOpen(true)} aria-label="فتح المحادثات">☰</button><div className="ai-top-title"><span className="ai-top-eyebrow">EMAD MATH ACADEMY</span><b>يوسف AI</b></div><div className="ai-model-chip"><i/><span>وضع المذاكرة الذكي</span></div><span className="ai-export yousef-provider">يوسف AI</span>{messages.length>0?<button className="ai-export" onClick={exportChat} title="تصدير المحادثة">⇩ <span>تصدير</span></button>:null}</header>
   <div className={"ai-chat-scroll "+(!messages.length?"is-empty":"")}>
    {!messages.length?<div className="ai-welcome">
      <div className="ai-orb"><span>∑</span><i/><i/><i/></div>
      <span className="ai-welcome-kicker">YOUR PERSONAL LEARNING SPACE</span>
      <h1>أنا <em>يوسف AI</em>، نفهمها مع بعض.</h1>
      <p>مساعدك الذكي للمذاكرة: شرح، حل مسائل، تلميحات، أسئلة جديدة واختبارات قصيرة — بأسلوب بسيط يناسبك.</p>
      <div className="ai-suggestions">{suggestions.map((item,index)=><button key={index} onClick={()=>send(item)}><span>{["∑","∫","ƒ","✓"][index]}</span><b>{item}</b><i>←</i></button>)}</div>
      <div className="ai-welcome-note"><span>✦</span> شرح منظم · خطوات واضحة · تدريب مستمر</div>
     </div>:<div className="ai-message-list">{messages.map(message=><article key={message.id} className={"ai-message "+message.role}><div className="ai-message-avatar">{message.role==="assistant"?<span>∑</span>:<span>أنت</span>}</div><div className="ai-message-body"><div className="ai-message-head"><div className="ai-message-label">{message.role==="assistant"?"يوسف AI":"أنت"}</div><time>{new Date(message.createdAt).toLocaleTimeString("ar-EG",{hour:"2-digit",minute:"2-digit"})}</time></div><div className="ai-message-text">{message.role==="assistant"?<RichAnswer content={message.content}/>:message.content}</div>{message.role==="assistant"?<div className="ai-message-actions"><button onClick={()=>copy(message)}>{copiedId===message.id?"✓ تم النسخ":"▢ نسخ"}</button></div>:null}</div></article>)}{busy?<article className="ai-message assistant"><div className="ai-message-avatar">∑</div><div className="ai-message-body"><div className="ai-message-label">يوسف AI</div><div className="ai-thinking"><i/><i/><i/><span>بيرتب الإجابة وبيجهز الشرح...</span></div></div></article>:null}<div ref={bottomRef}/></div>}
   </div>
   <div className="ai-composer-wrap">
    {error?<div className="ai-error"><span>تنبيه: {error}</span><button onClick={()=>setError("")}>×</button></div>:null}
    <div className="ai-composer"><textarea ref={textareaRef} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={6000} placeholder="اكتب سؤالك أو المسألة اللي محتاج تفهمها..." disabled={busy}/><div className="ai-composer-bottom"><span>Enter للإرسال · Shift + Enter لسطر جديد</span><span className="ai-char-count">{draft.length}/6000</span><button onClick={()=>busy?stop():send()} disabled={!draft.trim()&&!busy} aria-label={busy?"إيقاف الرد":"إرسال الرسالة"}>{busy?<span>■</span>:<span>↑</span>}</button></div></div>
    <p className="ai-disclaimer">يوسف AI · من إنشاء يوسف أشرف · محادثاتك محفوظة على هذا الجهاز والمتصفح.</p>
   </div>
  </section>
 </main>;
}
