/* light/dark theme for the L'Boulevard pages: saved choice, else the system setting; runs in <head> so the page paints in the right theme */
(function(){
  var root=document.documentElement, KEY='lbv-theme', SITE='skm-theme';
  try{ root.dataset.theme=localStorage.getItem(SITE)||localStorage.getItem(KEY)||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'); }catch(e){}
  if(window.self!==window.top){  // inside the portfolio: sidebar handles rooms and light/dark, so hide the inner top bar before first paint; full screen keeps it
    var s=document.createElement('style'); s.textContent='.top{display:none!important}'; document.head.appendChild(s);
  }
  document.addEventListener('DOMContentLoaded',function(){
    var cur=document.querySelector('.pages a[aria-current="page"]');
    function keepIn(){ if(cur&&cur.scrollIntoView) cur.scrollIntoView({inline:'nearest',block:'nearest'}); }
    keepIn(); if(document.fonts&&document.fonts.ready) document.fonts.ready.then(keepIn);
    var b=document.getElementById('theme'); if(!b) return;
    function label(){ var l=root.dataset.theme==='light'; b.textContent=l?'Dark':'Light'; b.setAttribute('aria-label','Switch to '+(l?'dark':'light')+' theme'); }
    b.addEventListener('click',function(){ root.dataset.theme=root.dataset.theme==='light'?'dark':'light'; try{ localStorage.setItem(KEY,root.dataset.theme); localStorage.setItem(SITE,root.dataset.theme); }catch(e){} label(); });
    label();
  });
})();
