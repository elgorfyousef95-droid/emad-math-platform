import React,{useEffect,useMemo,useRef,useState} from "react";
import {getSavedStudentSession} from "../lib/auth.js";
import "./AIAssistantPage.css";

const STORAGE_PREFIX="emad_ai_chats_v1_";
const suggestions=[
 "اشرح لي نظرية ذات الحدين بأس صحيح موجب",
 "حل مسألة في التفاضل خطوة بخطوة",
 "ما الفرق بين العزم والازدواج في الاستاتيكا؟",
 "اعمل لي اختبارًا قصيرًا في الأعداد المركبة"
];
const makeId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const titleFrom=text=>String(text||"محادثة جديدة").trim().slice(0,34)||"محادثة جديدة";

export default function AIAssistantPage({profile}){
 const userId=profile?.id||"student";
 const storageKey=STORAGE_PREFIX+userId;
 const [chats,setChats]=useState([]);
 const [activeId,setActiveId]=useState("");
 const [draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [sidebarOpen,setSidebarOpen]=useState(false);
 const [copiedId,setCopiedId]=useState("");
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
  if(!chats.length)return;
  try{localStorage.setItem(storageKey,JSON.stringify(chats.slice(0,40)));}catch{}
 },[chats,storageKey]);

 useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth",block:"end"});},[messages.length,busy,activeId]);

 const sortedChats=useMemo(()=>[...chats].sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)),[chats]);
 const updateChat=(id,updater)=>setChats(old=>old.map(chat=>chat.id===id?updater(chat):chat));
 const newChat=()=>{
  if(busy)return;
  const chat={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};
  setChats(old=>[chat,...old]);setActiveId(chat.id);setDraft("");setError("");setSidebarOpen(false);
 };
 const removeChat=(id,event)=>{
  event?.stopPropagation();
  if(busy)return;
  const next=chats.filter(chat=>chat.id!==id);
  if(!next.length){const fresh={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([fresh]);setActiveId(fresh.id);}
  else{setChats(next);if(activeId===id)setActiveId(next[0].id);}
 };
 const send=async(value)=>{
  const text=String(value??draft).trim();
  if(!text||busy)return;
  const session=getSavedStudentSession();
  if(!session?.access_token){setError("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");return;}
  let target=activeChat;
  if(!target){target={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([target]);setActiveId(target.id);}
  const userMessage={id:makeId(),role:"user",content:text,createdAt:Date.now()};
  const prior=target.messages||[];
  const nextMessages=[...prior,userMessage];
  updateChat(target.id,chat=>({...chat,title:chat.messages.length?chat.title:titleFrom(text),messages:nextMessages,updatedAt:Date.now()}));
  setDraft("");setError("");setBusy(true);
  try{
   const response=await fetch("/api/assistant",{
    method:"POST",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},
    body:JSON.stringify({messages:nextMessages.slice(-14).map(item=>({role:item.role,content:item.content}))})
   });
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||"تعذر الحصول على رد المساعد.");
   const assistantMessage={id:makeId(),role:"assistant",content:data.text||"لم يصل رد نصي من المساعد.",createdAt:Date.now()};
   updateChat(target.id,chat=>({...chat,messages:[...chat.messages,assistantMessage],updatedAt:Date.now()}));
  }catch(err){
   setError(err.message==="assistant_not_configured"?"المساعد لم يتم ربط مفتاحه بعد. أضف GEMINI_API_KEY في إعدادات Vercel.":err.message==="daily_limit"?"وصلت إلى حد الاستخدام المؤقت. حاول مرة أخرى لاحقًا.":err.message==="student_access_required"?"هذه الخدمة متاحة لحسابات الطلاب المسجلة فقط.":err.message==="invalid_session"?"انتهت جلسة الدخول. سجّل الدخول مرة أخرى.":err.message==="provider_rate_limit"?"الخدمة المجانية مشغولة حاليًا. انتظر قليلًا ثم حاول مجددًا.":err.message==="provider_error"?"حصلت مشكلة في خدمة الذكاء الاصطناعي. حاول مرة أخرى بعد قليل.":err.message||"تعذر الاتصال بالمساعد.");
  }finally{setBusy(false);textareaRef.current?.focus();}
 };
 const copy=async(message)=>{
  try{await navigator.clipboard.writeText(message.content);setCopiedId(message.id);setTimeout(()=>setCopiedId(""),1400);}catch{setError("تعذر نسخ الإجابة من هذا المتصفح.");}
 };
 const stop=()=>{setBusy(false);setError("لا يمكن إيقاف الطلب بعد إرساله في هذه النسخة.");};
 const onKeyDown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}};
 return <main className="ai-assistant" dir="rtl">
  <aside className={"ai-sidebar "+(sidebarOpen?"is-open":"")}>
   <div className="ai-side-top"><div className="ai-brand-mark">∑</div><div><b>مساعد عماد الذكي</b><small>EMAD AI ASSISTANT</small></div><button className="ai-mobile-close" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة">×</button></div>
   <button className="ai-new-chat" onClick={newChat}><span>＋</span> محادثة جديدة</button>
   <div className="ai-history-title">المحادثات السابقة</div>
   <div className="ai-history-list">{sortedChats.map(chat=><button key={chat.id} className={"ai-history-item "+(chat.id===activeId?"active":"")} onClick={()=>{setActiveId(chat.id);setSidebarOpen(false);setError("");}}><span className="ai-history-icon">◷</span><span className="ai-history-name">{chat.title}</span><i onClick={e=>removeChat(chat.id,e)} aria-label="حذف المحادثة">×</i></button>)}</div>
   <div className="ai-side-foot"><span className="ai-online-dot"/><div><b>مساعدك الدراسي</b><small>متاح للمساعدة في المذاكرة</small></div></div>
  </aside>
  {sidebarOpen?<button className="ai-sidebar-backdrop" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة"/>:null}
  <section className="ai-main">
   <header className="ai-topbar"><button className="ai-menu-button" onClick={()=>setSidebarOpen(true)} aria-label="فتح المحادثات">☰</button><div><span className="ai-top-eyebrow">EMAD MATH ACADEMY</span><b>المساعد الذكي</b></div><span className="ai-model-chip"><i/> Gemini AI</span></header>
   <div className={"ai-chat-scroll "+(!messages.length?"is-empty":"")}>
    {!messages.length?<div className="ai-welcome">
      <div className="ai-orb"><span>∑</span><i/><i/><i/></div>
      <span className="ai-welcome-kicker">YOUR PERSONAL STUDY PARTNER</span>
      <h1>أهلًا بيك، <em>{profile?.full_name?.split(" ")[0]||"يا بطل"}</em></h1>
      <p>أنا مساعدك الذكي في الرياضيات. اسألني عن أي فكرة أو مسألة، وهنفهمها مع بعض خطوة بخطوة.</p>
      <div className="ai-suggestions">{suggestions.map((item,index)=><button key={index} onClick={()=>send(item)}><span>{["∑","∫","F","✓"][index]}</span>{item}<b>←</b></button>)}</div>
     </div>:<div className="ai-message-list">{messages.map(message=><article key={message.id} className={"ai-message "+message.role}><div className="ai-message-avatar">{message.role==="assistant"?"∑":"أنت"}</div><div className="ai-message-body"><div className="ai-message-label">{message.role==="assistant"?"مساعد عماد الذكي":"أنت"}</div><div className="ai-message-text">{message.content}</div>{message.role==="assistant"?<div className="ai-message-actions"><button onClick={()=>copy(message)}>{copiedId===message.id?"تم النسخ ✓":"نسخ الإجابة"}</button></div>:null}</div></article>)}{busy?<article className="ai-message assistant"><div className="ai-message-avatar">∑</div><div className="ai-message-body"><div className="ai-message-label">مساعد عماد الذكي</div><div className="ai-thinking"><i/><i/><i/><span>بيفكر في إجابة مناسبة...</span></div></div></article>:null}<div ref={bottomRef}/></div>}
   </div>
   <div className="ai-composer-wrap">
    {error?<div className="ai-error"><span>{error}</span><button onClick={()=>setError("")}>×</button></div>:null}
    <div className="ai-composer"><textarea ref={textareaRef} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={6000} placeholder="اكتب سؤالك هنا..." disabled={busy}/><div className="ai-composer-bottom"><span>Enter للإرسال · Shift + Enter لسطر جديد</span><button onClick={()=>send()} disabled={!draft.trim()||busy} aria-label="إرسال الرسالة">{busy?<span className="ai-send-loading"/>:"↑"}</button></div></div>
    <p className="ai-disclaimer">قد يخطئ المساعد أحيانًا؛ راجع خطوات الحل والقوانين قبل الاعتماد عليها.</p>
   </div>
  </section>
 </main>;
}
