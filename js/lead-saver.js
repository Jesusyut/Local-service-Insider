(function(){
  "use strict";
  const scenes=[...document.querySelectorAll(".scene")];
  const caption=document.getElementById("caption");
  const stepCount=document.getElementById("stepCount");
  const compact=window.matchMedia("(max-width: 700px)");
  const dots=document.getElementById("dots");
  const previous=document.getElementById("previous");
  const next=document.getElementById("next");
  const play=document.getElementById("play");
  let index=0,timer=null,clockTimer=null;
  scenes.forEach((scene,step)=>{const dot=document.createElement("i");dot.title=`Step ${step+1}`;dot.setAttribute("role","button");dot.tabIndex=0;dot.addEventListener("click",()=>{stop();show(step)});dot.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();stop();show(step)}});dots.append(dot)});
  function show(step){index=Math.max(0,Math.min(scenes.length-1,step));scenes.forEach((scene,i)=>{scene.classList.toggle("is-active",i===index)});caption.textContent=scenes[index].dataset.cap;stepCount.textContent=(index+1)+" / "+scenes.length;[...dots.children].forEach((dot,i)=>dot.classList.toggle("on",i===index));if(compact.matches && window.scrollY>0)window.scrollTo(0,0);previous.disabled=index===0;next.textContent=index===scenes.length-1?"Start over":"Next";runClock()}
  function runClock(){clearInterval(clockTimer);const clock=document.getElementById("clock");if(!clock||index!==0)return;clock.textContent="0:00";if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){clock.textContent="5:00";return}let elapsed=0;clockTimer=setInterval(()=>{elapsed=Math.min(300,elapsed+1);clock.textContent=`${Math.floor(elapsed/60)}:${String(elapsed%60).padStart(2,"0")}`;if(elapsed>=300)clearInterval(clockTimer)},26)}
  function stop(){clearInterval(timer);timer=null;play.textContent="Play"}
  previous.addEventListener("click",()=>{stop();show(index-1)});next.addEventListener("click",()=>{stop();show(index===scenes.length-1?0:index+1)});play.addEventListener("click",()=>{if(timer){stop();return}play.textContent="Pause";timer=setInterval(()=>{if(index===scenes.length-1){stop();return}show(index+1)},7000)});document.addEventListener("keydown",event=>{if(event.target.isContentEditable||event.target.matches("input,select,textarea"))return;if(event.key==="ArrowRight"){stop();show(index+1)}if(event.key==="ArrowLeft"){stop();show(index-1)}});
  const params=new URLSearchParams(location.search);const business=params.get("biz");
  function setBusiness(value){["adBusiness","messageBusiness","smsBusiness","smsBusiness2","smsBusiness3"].forEach(id=>{const element=document.getElementById(id);if(element)element.textContent=value});document.getElementById("adAvatar").textContent=(value.trim()[0]||"Y").toUpperCase()}
  if(business)setBusiness(business);[{id:"adHeadline",key:"head"},{id:"adText",key:"text"},{id:"adCta",key:"cta"}].forEach(item=>{if(params.get(item.key))document.getElementById(item.id).textContent=params.get(item.key)});if(params.get("site"))document.getElementById("pageUrl").textContent=params.get("site");document.getElementById("adBusiness").addEventListener("input",event=>setBusiness(event.currentTarget.textContent));
  const image=document.getElementById("adImage");const file=document.getElementById("adFile");function setImage(source){image.style.backgroundImage=`url("${source}")`;image.classList.add("has")}image.addEventListener("click",()=>file.click());file.addEventListener("change",()=>{const selected=file.files[0];if(selected&&selected.type.startsWith("image/")){const reader=new FileReader();reader.addEventListener("load",()=>setImage(reader.result));reader.readAsDataURL(selected)}});image.addEventListener("dragover",event=>event.preventDefault());image.addEventListener("drop",event=>{event.preventDefault();const selected=event.dataTransfer.files[0];if(selected&&selected.type.startsWith("image/")){const reader=new FileReader();reader.addEventListener("load",()=>setImage(reader.result));reader.readAsDataURL(selected)}});
  show(0);
})();
