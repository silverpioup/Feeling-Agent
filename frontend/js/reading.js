// The model can propose a lookup. Only a user submitting this form (or
// explicitly refreshing a result) sends a one-use ticket to the local server.
const kinds = {
  wiki:["百科","公开关键词","例如，极光","只把关键词发给维基百科，读取词条摘要。"],
  weather:["天气","城市名","例如，杭州","把城市名和该城市的坐标发给 Open-Meteo，查当地三天的预报。"],
  news:["资讯","关注的话题","例如，科技、体育、要闻","从中新网或 IT 之家获取近期标题，在本机筛选，关键词留在本机。"]
};
const hosts=new Set(["zh.wikipedia.org","en.wikipedia.org","api.open-meteo.com","www.chinanews.com.cn","www.ithome.com"]);
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  el.textContent=text || "";
  if(cls) el.className=cls;
  return el;
};
function button(text, fn) {
  const b=node("button",text);
  b.type="button";
  b.addEventListener("click",fn);
  return b;
}
function link(item){
  try{
    const u=new URL(item.url);
    if(u.protocol==="https:" && !u.username && !u.password && !u.port && hosts.has(u.hostname)){
      const a=node("a",item.title+" ↗");
      a.href=u.href;a.target="_blank";a.rel="noreferrer noopener";
      return a;
    }
  }catch{}
  return node("strong",item.title);
}

export function bindReading(send) {
  const $=sel=>document.querySelector(sel);
  const dialog=$("#lookupDialog"), field=$("#lookupQuery"), menu=$("#webButton"), prefs=$("#suggestLookup");
  menu.hidden=$("#lookupSettings").hidden=false;
  prefs.checked=localStorage.getItem("feeling-lookup-suggestions")==="yes";
  prefs.onchange=()=>localStorage.setItem("feeling-lookup-suggestions",prefs.checked?"yes":"no");
  let kind="wiki", pending=null;
  const choose=key=>{
    if(!Object.hasOwn(kinds,key))return;
    kind=key;
    const [,label,hint,info]=kinds[key];
    for(const b of dialog.querySelectorAll("[data-kind]")) b.setAttribute("aria-pressed",String(key===b.dataset.kind));
    $("#queryLabel").textContent=label;
    field.placeholder=hint;
    $("#lookupInfo").textContent=info;
    field.setCustomValidity("");
  };
  const open=(key,query,proposal)=>{
    pending=proposal;
    choose(key);
    field.value=query||"";
    dialog.showModal();field.focus();field.select();
  };
  const submit=(kind,query,refresh=false)=>{
    send("查"+kinds[kind][0]+" · "+query,{kind,query,refresh,confirmed:true});
  };
  menu.onclick=()=>open("wiki","");
  for(const b of dialog.querySelectorAll("[data-kind]")) b.onclick=()=>{choose(b.dataset.kind);field.focus()};
  $("#lookupClose").onclick=()=>dialog.close();
  field.oninput=()=>field.setCustomValidity("");
  $("#lookupForm").onsubmit=e=>{
    e.preventDefault();
    const value=field.value.trim();
    if(!value || !/^[\p{L}\p{N} .+#·()_-]{1,36}$/u.test(value.normalize("NFKC")) ||
        /密码|住址|身份证|联系人|验证码|邮箱|微信号|我|你|API.?KEY|密钥|电话|账号|口令|secret|https?|(?:\d[ .-]*){6}/i.test(value)){
      field.setCustomValidity("请只填公开关键词，省去个人信息、号码和网址。");
      field.reportValidity();return;
    }
    pending?.closest(".message")?.remove();pending=null;
    dialog.close();submit(kind,value);
  };
  function offer(parent,{kind,query}){
    if(!Object.hasOwn(kinds,kind))return;
    const proposal=node("div","","lookup-offer");
    proposal.append(node("span","要一起查查"+(query?"「"+query+"」":"资料")+"吗？"),
      button("查看关键词",()=>open(kind,query,proposal)),button("先不查",()=>proposal.replaceWith(node("small","这次不联网。","source-note"))));
    parent.append(proposal);
  }
  function sources(parent,msg){
    const {kind,query,items,error,fetched_at,cached,follow}=msg;
    if(!Object.hasOwn(kinds,kind))return;
    if(error||!items?.length){
      const failed=node("div","","lookup-offer");
      failed.append(node("span",error||"没找到合适的资料。"),button("重新查询",()=>open(kind,query)));
      parent.append(failed);return;
    }
    const details=node("details","","sources"), stamp=new Date(fetched_at*1000).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
    const name=[...new Set(items.map(x=>x.source))].join(" · ");
    const summary=node("summary");
    summary.append(node("span",name),node("small",(follow?"沿用上次资料":cached?"本机缓存":"查于")+" "+stamp));
    summary.setAttribute("aria-label","查看资料来源 "+name+" "+stamp);
    details.append(summary);
    for(const item of items){
      const entry=node("div","","source-entry");
      entry.append(link(item));
      if(kind==="weather"){
        for(const day of item.snippet.split("；"))entry.append(node("div",day));
      }else if(item.snippet && item.snippet!==item.title)entry.append(node("div",item.snippet));
      if(kind!=="weather")entry.append(node("small",[item.source,item.date].filter(Boolean).join(" · ")));
      details.append(entry);
    }
    const refresh=button("重新联网查「"+query+"」",()=>submit(kind,query,true));
    details.append(refresh);
    details.open=!follow && kind!=="wiki" && !matchMedia("(max-width:760px)").matches;
    parent.append(details);
  }
  return {offer,sources,enabled:()=>prefs.checked};
}
