/* L'Boulevard rooms (Connection, Movement, Faces and Eyes): the warped grids, the QR tags and the closer-look viewer.
   One copy for every room; a room loads it at the end of its page. */
(function(){
  /* warped wireframe grid (Skimart kit) */
  function rng(s){ return function(){ s=(s*16807)%2147483647; return (s-1)/2147483646; }; }
  function warp(svg){
    var r=svg.getBoundingClientRect(), w=r.width||300, h=r.height||400;
    var cols=+svg.dataset.cols||9, rows=+svg.dataset.rows||11, amp=+svg.dataset.amp||30, R=rng(+svg.dataset.seed||1);
    var p1=R()*6,p2=R()*6,f1=1.5+R()*2,f2=1.5+R()*2,cx=.3+R()*.4,cy=.3+R()*.4;
    function d(u,v){ var dx=Math.sin(v*f1*Math.PI+p1)*amp+Math.sin((u+v)*5+p2)*amp*.25, dy=Math.sin(u*f2*Math.PI+p2)*amp+Math.cos((u-v)*4+p1)*amp*.25;
      var bx=u-cx,by=v-cy,k=Math.exp(-(bx*bx+by*by)*9)*amp*1.4; return [u*w+dx+bx*k, v*h+dy+by*k]; }
    var out='';
    function line(fn){ var s=''; for(var i=0;i<=60;i++){ var p=fn(i/60); s+=(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1); } out+='<path d="'+s+'"/>'; }
    for(var c=0;c<=cols;c++) line(function(t){ return d(c/cols,t); });
    for(var q=0;q<=rows;q++) line(function(t){ return d(t,q/rows); });
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    svg.innerHTML='<g fill="none" stroke="#337aff" stroke-width="1.6" stroke-linecap="round" opacity=".85">'+out+'</g>';
  }
  /* QR tag, ported from the Skimart kit (kit.js) */
  function el(tag,a,p){ var n=document.createElementNS('http://www.w3.org/2000/svg',tag); for(var k in a) n.setAttribute(k,a[k]); p.appendChild(n); return n; }
  function each(sel,fn){ [].forEach.call(document.querySelectorAll(sel),fn); }
  each('[data-qr]',function(svg){ var N=25, R=rng(+svg.dataset.seed||5), x, y;   /* decoration only, not scannable */
    svg.setAttribute('viewBox','0 0 '+N+' '+N); svg.setAttribute('shape-rendering','crispEdges');
    function inF(x,y){ return (x<8&&y<8)||(x>N-9&&y<8)||(x<8&&y>N-9); }
    for(y=0;y<N;y++) for(x=0;x<N;x++) if(!inF(x,y)&&R()>.55) el('rect',{x:x,y:y,width:1,height:1,fill:'currentColor'},svg);
    [[0,0],[N-7,0],[0,N-7]].forEach(function(f){ el('rect',{x:f[0]+.5,y:f[1]+.5,width:6,height:6,fill:'none',stroke:'currentColor'},svg); el('rect',{x:f[0]+2,y:f[1]+2,width:3,height:3,fill:'currentColor'},svg); }); });

  var grids=[].slice.call(document.querySelectorAll('[data-warpgrid]'));
  function drawAll(){ grids.forEach(warp); }
  drawAll(); var t; window.addEventListener('resize',function(){ clearTimeout(t); t=setTimeout(drawAll,150); });

  /* closer look: walks the room's .shot buttons in page order; the address names the open one (#01, #F1, #G01, #IMG_xxxx) and opens it on arrival */
  var shots=[].slice.call(document.querySelectorAll('.shot'));
  var v=document.getElementById('viewer'), img=document.getElementById('vimg'), cap=document.getElementById('vcap'), main=document.querySelector('main');
  var cur=0, opener=null, n=shots.length, x0=null, frames=document.getElementById('vframes');
  function key(i){ var c=shots[i].dataset.cap; return c.indexOf('Study')===0 ? c.split(' · ')[1] : c.split(' · ')[0]; }
  function show(i){ cur=(i+n)%n; var s=shots[cur].querySelector('img'); img.src=s.src; img.alt=s.alt; cap.textContent=shots[cur].dataset.cap;
    if(frames){ frames.textContent=''; (shots[cur].dataset.frames||'').split('|').filter(Boolean).forEach(function(t){ var li=document.createElement('li'); li.textContent=t; frames.appendChild(li); }); }   /* Faces only: one label per frame of a stack */
    [cur+1,cur-1].forEach(function(k){ new Image().src=shots[(k+n)%n].querySelector('img').src; });
    try{ history.replaceState(null,'','#'+key(cur)); }catch(e){} }
  function open(i,b){ opener=b; show(i); v.hidden=false; main.inert=true;
    document.documentElement.style.overflow=document.body.style.overflow='hidden'; document.getElementById('vclose').focus(); pin(); }
  function close(){ v.hidden=true; main.inert=false; document.documentElement.style.overflow=document.body.style.overflow='';
    try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){} if(opener) opener.focus(); }
  shots.forEach(function(b,i){ b.addEventListener('click',function(){ open(i,b); }); });
  document.getElementById('vprev').onclick=function(){ show(cur-1); };
  document.getElementById('vnext').onclick=function(){ show(cur+1); };
  document.getElementById('vclose').onclick=close;
  v.addEventListener('click',function(e){ if(e.target===v||e.target.classList.contains('stage')) close(); });
  /* caption starts where the photo starts; photos differ in width, so re-measure on load and whenever the photo's box changes */
  function alignCap(){ if(v.hidden) return; var z=parseFloat(getComputedStyle(document.documentElement).zoom)||1;   /* rects are in screen px, padding is scaled by the page zoom */
    cap.style.paddingLeft=Math.max(0, (img.getBoundingClientRect().left-cap.getBoundingClientRect().left)/z)+'px'; placeFrames(z); }
  /* stacks are n equal frames inside a 41/1882 mat: beside the print each label is level with its frame's middle, on a phone it sits on the frame's top */
  function placeFrames(z){ if(!frames) return; var li=frames.children, m=li.length; if(!m||!img.naturalHeight) return;
    var r=img.getBoundingClientRect(), st=frames.parentNode.getBoundingClientRect(), k=r.height/img.naturalHeight,
        mat=img.naturalWidth*41/1882, fh=(img.naturalHeight-mat*(m+1))/m, room=st.right-r.right-24, beside=room>=200;
    [].forEach.call(li,function(el,i){ var top=r.top-st.top+(mat+i*(fh+mat))*k; el.classList.toggle('on',!beside); el.style.transform=beside?'translateY(-50%)':'';
      el.style.left=(beside ? r.right-st.left+16 : r.left-st.left+mat*k+8)/z+'px'; el.style.top=(beside ? top+fh*k/2 : top+8)/z+'px';
      el.style.maxWidth=(beside ? room : r.width-2*mat*k-16)/z+'px'; }); }
  img.addEventListener('load',alignCap); new ResizeObserver(alignCap).observe(img);
  /* pinch-zoom belongs to the browser: a second finger or a zoomed-in screen is never a swipe or tap.
     While zoomed the photo pans freely and the buttons stay pinned, at normal size, to the zoomed view's top right */
  var vv=window.visualViewport, bar=v.querySelector('.bar');
  function zoomed(){ return !!vv&&vv.scale>1.01; }
  function pin(){ var s=zoomed(), z=parseFloat(getComputedStyle(document.documentElement).zoom)||1; img.style.touchAction=s?'auto':'';
    var cs=getComputedStyle(v), k=s?1-1/vv.scale:0;   /* the viewer's padding is magnified too: pull the buttons back by the difference */
    bar.style.transform=s?'translate('+((vv.offsetLeft+vv.width-innerWidth)/z+parseFloat(cs.paddingRight)*k)+'px,'+(vv.offsetTop/z-parseFloat(cs.paddingTop)*k)+'px) scale('+1/vv.scale+')':''; }
  if(vv){ vv.addEventListener('resize',pin); vv.addEventListener('scroll',pin); }
  /* one release handler for tap, click and swipe: browsers drop the click of a tap made right after a swipe,
     so a short press is read on release instead. Swipe > 40px moves one work; a press that barely moved is a tap on a half */
  img.draggable=false;
  img.addEventListener('pointerdown',function(e){ x0=e.isPrimary&&!zoomed()?e.clientX:null; });
  img.addEventListener('pointercancel',function(){ x0=null; });
  img.addEventListener('pointerup',function(e){ if(x0===null) return; var dx=e.clientX-x0, r=img.getBoundingClientRect(); x0=null;
    if(Math.abs(dx)>40) show(cur+(dx<0?1:-1));
    else if(Math.abs(dx)<10) show(cur+(e.clientX<r.left+r.width/2?-1:1)); });
  document.addEventListener('keydown',function(e){ if(v.hidden) return;
    if(e.key==='Escape') close(); else if(e.key==='ArrowRight') show(cur+1); else if(e.key==='ArrowLeft') show(cur-1);
    else if(e.key==='Tab'){ var f=[].slice.call(v.querySelectorAll('button')), first=f[0], last=f[f.length-1];
      if(e.shiftKey&&document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey&&document.activeElement===last){ e.preventDefault(); first.focus(); } } });
  var h=location.hash.slice(1); if(h){ var k=shots.findIndex(function(s,i){ return key(i)===h; }); if(k>=0) open(k,shots[k]); }
})();
