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

function Icon({name,size=18}){const p={menu:<path d="M4 6h16M4 12h16M4 18h16"/>,close:<path d="m18 6-12 12M6 6l12 12"/>,plus:<path d="M12 5v14M5 12h14"/>,search:<><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,trash:<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6"/>,download:<path d="M12 3v12m-5-5 5 5 5-5M4 20h16"/>,attach:<path d="m21 11.5-8.8 8.8a5 5 0 0 1-7.1-7.1l9.2-9.1a3.5 3.5 0 0 1 5 5l-9.2 9.1a2 2 0 0 1-2.8-2.8l8.5-8.5"/>,camera:<><path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/></>,mic:<><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/></>,stop:<rect x="6" y="6" width="12" height="12" rx="2"/>,send:<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>,copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,volume:<path d="M11 5 6 9H3v6h3l5 4V5Zm4 4a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>,refresh:<path d="M20 7v5h-5M4 17v-5h5M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/>,sparkle:<path d="m12 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Z"/>};return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]||p.sparkle}</svg>}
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
 const [attachments,setAttachments]=useState([]);
 const [listening,setListening]=useState(false);
 const [voiceMode,setVoiceMode]=useState(false);
 const [voiceError,setVoiceError]=useState("");
 const [imageError,setImageError]=useState("");
 const imageInputRef=useRef(null);
 const cameraInputRef=useRef(null);
 const recognitionRef=useRef(null);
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
 useEffect(()=>{if(chats.length)try{const safe=chats.slice(0,60).map(chat=>({...chat,messages:chat.messages.map(({images,...message})=>message)}));localStorage.setItem(storageKey,JSON.stringify(safe));}catch{}},[chats,storageKey]);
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
 const addImages=async files=>{
  const selected=Array.from(files||[]).filter(file=>file.type.startsWith("image/")).slice(0,3);
  const accepted=[];
  for(const file of selected){
   if(file.size>4*1024*1024){setImageError("حجم الصورة أكبر من 4 ميجابايت. اختار صورة أصغر.");continue;}
   const data=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve(null);reader.readAsDataURL(file);});
   if(typeof data==="string")accepted.push({id:makeId(),name:file.name||"صورة",data});
  }
  setAttachments(old=>[...old,...accepted].slice(0,3));
 };
 const toggleVoice=()=>{
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SpeechRecognition){setVoiceError("الإملاء الصوتي غير مدعوم هنا. جرّب Chrome.");return;}
  if(listening){recognitionRef.current?.stop();setListening(false);return;}
  const recognition=new SpeechRecognition();recognition.lang="ar-EG";recognition.interimResults=true;recognition.continuous=false;
  let recognizedText="";
  recognition.onresult=event=>{recognizedText="";for(let i=0;i<event.results.length;i++)recognizedText+=event.results[i][0].transcript;setDraft(recognizedText);};
  recognition.onerror=()=>{setListening(false);setVoiceError("تأكد من السماح باستخدام الميكروفون.");};
  recognition.onend=()=>{setListening(false);if(voiceMode&&recognizedText.trim())send(recognizedText.trim());};recognitionRef.current=recognition;setVoiceError("");setListening(true);recognition.start();
 };
 const speakMessage=content=>{
  if(!("speechSynthesis" in window)){setVoiceError("قراءة الرد صوتيًا غير مدعومة في هذا المتصفح.");return;}
  window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(content);utterance.lang="ar-EG";utterance.rate=1;window.speechSynthesis.speak(utterance);
 };
 const send=async(value,imageOverride,existingUserId)=>{
  const text=String(value??draft).trim();const imageData=Array.isArray(imageOverride)?imageOverride:attachments.map(item=>item.data);if((!text&&!imageData.length)||busy)return;
  const session=getSavedStudentSession();
  if(!session?.access_token){setError("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");return;}
  let target=activeChat;
  if(!target){target={id:makeId(),title:"محادثة جديدة",messages:[],updatedAt:Date.now()};setChats([target]);setActiveId(target.id);}
  const existingIndex=existingUserId?(target.messages||[]).findIndex(item=>item.id===existingUserId):-1;
  const userMessage=existingIndex>=0?target.messages[existingIndex]:{id:makeId(),role:"user",content:text||"حلل الصورة المرفقة.",images:imageData,createdAt:Date.now()};
  const nextMessages=existingIndex>=0?target.messages.slice(0,existingIndex+1):[...(target.messages||[]),userMessage];
  updateChat(target.id,chat=>({...chat,title:chat.messages.length?chat.title:titleFrom(text),messages:nextMessages,updatedAt:Date.now()}));
  setDraft("");setAttachments([]);setError("");setBusy(true);
  const assistantId=makeId();
  updateChat(target.id,chat=>({...chat,messages:[...chat.messages,{id:assistantId,role:"assistant",content:"",createdAt:Date.now()}],updatedAt:Date.now()}));
  const controller=new AbortController();abortRef.current=controller;
  try{
   const response=await fetch("/api/assistant",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},body:JSON.stringify({messages:nextMessages.slice(-18).map(item=>({role:item.role,content:item.content,images:item.id===userMessage.id?(item.images||[]):[]}))}),signal:controller.signal});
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
   if(voiceMode)speakMessage(answer);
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
 const retryMessage=index=>{const previous=messages[index-1];if(previous?.role==="user"&&!busy)send(previous.content,previous.images||[],previous.id);};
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
   <div className="ai-side-top"><div className="ai-brand-mark"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 12h24M24 12v24M14 36l20-24M10 24h28" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"/><circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity=".28" strokeWidth="1.5"/></svg></div><div className="ai-brand-copy"><b>YOUSEF AI</b><small>CREATED BY YOUSEF ASHRAF</small></div><button className="ai-mobile-close" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة"><Icon name="close"/></button></div>
   <button className="ai-new-chat" onClick={newChat}><Icon name="plus"/> محادثة جديدة</button>
   <label className="ai-search"><Icon name="search"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث في محادثاتك"/></label>
   <div className="ai-history-title">محادثاتك المحفوظة <small>{chats.length}</small></div>
   <div className="ai-history-list">{sortedChats.map(chat=><div key={chat.id} className={"ai-history-item "+(chat.id===activeId?"active":"")}><button className="ai-history-select" onClick={()=>{setActiveId(chat.id);setSidebarOpen(false);setError("");}}><span className="ai-history-icon"><Icon name="clock" size={15}/></span><span className="ai-history-name">{chat.title}</span></button><button className="ai-history-delete" onClick={e=>removeChat(chat.id,e)} aria-label="حذف المحادثة"><Icon name="trash" size={15}/></button></div>)}</div>
   <div className="ai-side-foot"><span className="ai-online-dot"/><div><b>يوسف AI الدراسي</b><small>من إنشاء يوسف أشرف · مساعدك الدراسي</small></div></div>
  </aside>
  {sidebarOpen?<button className="ai-sidebar-backdrop" onClick={()=>setSidebarOpen(false)} aria-label="إغلاق القائمة"/>:null}
  <section className="ai-main">
   <header className="ai-topbar"><button className="ai-menu-button" onClick={()=>setSidebarOpen(true)} aria-label="فتح المحادثات"><Icon name="menu"/></button><div className="ai-top-title"><span className="ai-top-eyebrow">EMAD MATH ACADEMY</span><b>يوسف AI</b></div><div className="ai-model-chip"><i/><span>وضع المذاكرة الذكي</span></div><span className="ai-export yousef-provider">يوسف AI</span>{messages.length>0?<button className="ai-export" onClick={exportChat} title="تصدير المحادثة"><Icon name="download" size={15}/> <span>تصدير</span></button>:null}</header>
   <div className={"ai-chat-scroll "+(!messages.length?"is-empty":"")}>
    {!messages.length?<div className="ai-welcome">
      <div className="ai-orb"><svg viewBox="0 0 72 72" aria-hidden="true"><path d="M18 18h36M36 18v36M19 54l34-36M14 36h44" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"/><circle cx="36" cy="36" r="32" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="1.5"/></svg><i/><i/><i/></div>
      <span className="ai-welcome-kicker">YOUR PERSONAL LEARNING SPACE</span>
      <h1>أنا <em>يوسف AI</em>، نفهمها مع بعض.</h1>
      <p>مساعدك الذكي للمذاكرة: شرح، حل مسائل، تلميحات، أسئلة جديدة واختبارات قصيرة — بأسلوب بسيط يناسبك.</p>
      <div className="ai-suggestions">{suggestions.map((item,index)=><button key={index} onClick={()=>send(item)}><span>{["∑","∫","ƒ","✓"][index]}</span><b>{item}</b><i>←</i></button>)}</div>
      <div className="ai-welcome-note"><Icon name="sparkle" size={15}/> شرح منظم · خطوات واضحة · تدريب مستمر</div>
     </div>:<div className="ai-message-list">{messages.map((message,messageIndex)=><article key={message.id} className={"ai-message "+message.role}><div className="ai-message-avatar">{message.role==="assistant"?<span>∑</span>:<span>أنت</span>}</div><div className="ai-message-body"><div className="ai-message-head"><div className="ai-message-label">{message.role==="assistant"?"يوسف AI":"أنت"}</div><time>{new Date(message.createdAt).toLocaleTimeString("ar-EG",{hour:"2-digit",minute:"2-digit"})}</time></div><div className="ai-message-text">{message.role==="assistant"?<RichAnswer content={message.content}/>:<>{message.content}{message.images?.length?<div className="ai-sent-images">{message.images.map((src,index)=><img key={index} src={src} alt="صورة مرفقة"/> )}</div>:null}</>}</div>{message.role==="assistant"?<div className="ai-message-actions"><button onClick={()=>copy(message)}><Icon name="copy" size={14}/>{copiedId===message.id?"تم النسخ":"نسخ الرد"}</button><button onClick={()=>speakMessage(message.content)}><Icon name="volume" size={14}/>استمع للرد</button>{messages[messageIndex-1]?.role==="user"?<button onClick={()=>retryMessage(messageIndex)}><Icon name="refresh" size={14}/>إعادة توليد الرد</button>:null}</div>:null}</div></article>)}{busy?<article className="ai-message assistant"><div className="ai-message-avatar">∑</div><div className="ai-message-body"><div className="ai-message-label">يوسف AI</div><div className="ai-thinking"><i/><i/><i/><span>بيرتب الإجابة وبيجهز الشرح...</span></div></div></article>:null}<div ref={bottomRef}/></div>}
   </div>
   <div className="ai-composer-wrap">
    {error?<div className="ai-error"><span>تنبيه: {error}</span><button onClick={()=>setError("")}>×</button></div>:null}{imageError?<div className="ai-error"><span>{imageError}</span><button onClick={()=>setImageError("")}>×</button></div>:null}
    <div className="ai-composer">{attachments.length?<div className="ai-attachment-strip">{attachments.map(item=><div className="ai-attachment" key={item.id}><img src={item.data} alt={item.name}/><button onClick={()=>setAttachments(old=>old.filter(x=>x.id!==item.id))}>×</button></div>)}</div>:null}<textarea ref={textareaRef} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={onKeyDown} rows={1} maxLength={6000} placeholder="اكتب سؤالك أو المسألة اللي محتاج تفهمها..." disabled={busy}/><div className="ai-composer-bottom"><div className="ai-tools"><button type="button" onClick={()=>imageInputRef.current?.click()} title="إرفاق صورة"><Icon name="attach"/></button><button type="button" onClick={()=>cameraInputRef.current?.click()} title="فتح الكاميرا"><Icon name="camera"/></button><button type="button" onClick={()=>{setVoiceMode(v=>!v);if(voiceMode)window.speechSynthesis?.cancel();setVoiceError(voiceMode?"تم إيقاف الإرسال والقراءة الصوتية التلقائية.":"فعّل الصوت التلقائي، ثم اضغط الميكروفون للتحدث. هذا وضع إملاء وقراءة، وليس محادثة صوتية مباشرة.");}} className={voiceMode?"is-listening":""} title="تشغيل أو إيقاف الإرسال والقراءة الصوتية التلقائية">صوت تلقائي</button><button type="button" onClick={toggleVoice} className={listening?"is-listening":""} title="تحدث الآن"><Icon name={listening?"stop":"mic"}/></button></div><input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={e=>{addImages(e.target.files);e.target.value="";}}/><input ref={cameraInputRef} type="file" accept="image/*" capture="environment" hidden onChange={e=>{addImages(e.target.files);e.target.value="";}}/><span>Enter للإرسال · Shift + Enter لسطر جديد</span><span className="ai-char-count">{draft.length}/6000</span><button onClick={()=>busy?stop():send()} disabled={(!draft.trim()&&!attachments.length)&&!busy} aria-label={busy?"إيقاف الرد":"إرسال الرسالة"}>{busy?<Icon name="stop"/>:<Icon name="send"/>}</button></div></div>
    <p className="ai-disclaimer">{voiceError||"يوسف AI · من إنشاء يوسف أشرف · المحادثات محفوظة على هذا الجهاز والمتصفح."}</p>
   </div>
  </section>
 </main>;
}
