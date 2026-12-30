/* The customer's tracking page: the steps, and the way across India. */
(function(){
  var SERVER='https://billops360.thermoxsolutions.workers.dev/__parcel',OLD='https://wwwthermoxsolutionscomshopconfirmation.shipway.com/track',G=__GEO__,I=__ICONS__,HOME=G.town.panki;
  var root=document.querySelector('.txk');if(!root)return;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches,q=new URLSearchParams(location.search),me=null;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function ico(n){var s=el('span','ti');s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor">'+I[n]+'</svg>';return s;}
  function ask(o){return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(o)}).then(function(r){return r.json();});}
  function day(t,h){var d=new Date(t);return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})+(h?', '+d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');}
  function work(t,n){var d=new Date(t);while(n>0){d.setDate(d.getDate()+1);if(d.getDay())n--;}return +d;}
  function cap(s){return s.replace(/\S+/g,function(w){return w.length>3||w!==w.toUpperCase()?w[0].toUpperCase()+w.slice(1).toLowerCase():w;});}
  function spot(name){var k=String(name||'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();if(!k)return null;if(G.town[k])return G.town[k];var w=k.split(' ');for(var n=Math.min(3,w.length);n>0;n--)for(var i=0;i+n<=w.length;i++){var t=w.slice(i,i+n).join(' ');if(t.length>3&&G.town[t])return G.town[t];}return null;}
  function chat(t){return 'https://wa.me/917070372411?text='+encodeURIComponent(t);}

  /* ---- ask for the order ---- */
  function form(msg,ref){
    var f=el('form','k-ask'),a=el('label'),b=el('label'),x=el('input'),y=el('input'),go=el('button','','Track my order'),m=el('p','k-msg',msg||'');
    f.noValidate=true;x.name='ref';x.placeholder='S00188';x.autocomplete='off';x.autocapitalize='characters';x.value=ref||'';y.name='last4';y.inputMode='numeric';y.maxLength=4;y.placeholder='4 digits';y.autocomplete='off';go.type='submit';m.setAttribute('role','alert');
    a.append(el('span','','Order number'),x);b.append(el('span','','Last 4 digits of your mobile'),y);
    var row=el('div','k-row');row.append(a,b,go);f.append(row,m);
    f.addEventListener('submit',function(e){e.preventDefault();var r=x.value.trim().replace(/^#/,''),l=y.value.replace(/\D/g,'');
      if(!r){m.textContent='Write your order number. It is in the message we sent you.';x.focus();return;}
      if(l.length!==4){m.textContent='Write the last 4 digits of the mobile number you gave us.';y.focus();return;}
      go.disabled=true;go.textContent='Looking';m.textContent='';open({ref:r,last4:l});});
    var box=el('div','k-start'),h=el('div');h.append(el('h1','','Where is my order?'),el('p','k-lead','Write your order number and we show you where it is.'));
    var old=el('p','k-old','Sent before January 2027? ');var o=el('a','','Track it here');o.href=OLD;o.target='_blank';o.rel='noopener';old.append(o);
    h.append(f,old);box.append(h,map(null));root.replaceChildren(box);
  }

  /* ---- the map ---- */
  function map(d){
    var W=548,H=618,fig=el('div','k-map'),NS='http://www.w3.org/2000/svg';
    function s(t,o,p){var e=document.createElementNS(NS,t);for(var k in o)e.setAttribute(k,o[k]);if(p)p.append(e);return e;}
    var v=s('svg',{viewBox:'0 0 '+W+' '+H,preserveAspectRatio:d?'xMidYMid slice':'xMidYMid meet',role:'img','aria-label':d?'Map of the way from Panki to '+(d.city||'you'):'Map of India'}),df=s('defs',{},v);
    var pt=s('pattern',{id:'kd',width:7,height:7,patternUnits:'userSpaceOnUse'},df);s('circle',{cx:3.5,cy:3.5,r:1.25,class:'k-dot'},pt);
    s('path',{d:G.out,class:'k-land'},v);s('path',{d:G.out,fill:'url(#kd)'},v);
    if(!d){fig.append(v);
      var ends=['hyderabad','mumbai','new delhi','kolkata','chennai','guwahati','ahmedabad'].map(function(n){return G.town[n];}).filter(Boolean);
      ends.forEach(function(e,i){s('path',{d:bow(HOME,e),class:'k-far',style:'--d:'+(i*.35)+'s',pathLength:1},v);s('circle',{cx:e[0],cy:e[1],r:4,class:'k-end'},v);});s('circle',{cx:HOME[0],cy:HOME[1],r:7,class:'k-home'},v);return fig;}
    var last=d.steps.length?d.steps[d.steps.length-1].kind:'',end=spot(d.city),pp=G.pin[String(d.pin||'').slice(0,3)];if(pp&&(!end||Math.hypot(end[0]-pp[0],end[1]-pp[1])>70))end=pp;
    var via=d.steps.filter(function(x){return x.kind==='place';}).map(function(x){return {n:x.place,p:spot(x.place)};}).filter(function(x){return x.p;}),went=d.steps.some(function(x){return x.kind==='sent';}),home=last==='done'||last==='out';
    var pts=[HOME].concat(via.map(function(x){return x.p;}));if(home&&end)pts.push(end);
    var at=pts[pts.length-1],all=pts.concat(end?[end]:[]);
    var xs=all.map(function(p){return p[0];}),ys=all.map(function(p){return p[1];}),x0=Math.min.apply(0,xs),x1=Math.max.apply(0,xs),y0=Math.min.apply(0,ys),y1=Math.max.apply(0,ys);
    var side=Math.max(x1-x0,(y1-y0)*.9,120)*1.62,vw=Math.min(W,side),vh=vw*H/W,cx=(x0+x1)/2,cy=(y0+y1)/2-side*.03,vx=Math.max(0,Math.min(W-vw,cx-vw/2)),vy=Math.max(0,Math.min(H-vh,cy-vh/2)),u=vw/W;
    if(end&&!home&&at!==end)s('path',{d:bow(at,end),class:'k-left'+(went&&last!=='back'?' go':''),'stroke-width':3*u,'stroke-dasharray':(1*u)+' '+(9*u),style:'--s:'+(-10*u)+'px'},v);
    for(var i=1;i<pts.length;i++)s('path',{d:bow(pts[i-1],pts[i]),class:'k-went','stroke-width':4.5*u,pathLength:1,style:'--d:'+(.5+(i-1)*.7)+'s'},v);
    function name(p,t,c,low){var g=s('g',{class:'k-name '+c},v);s('circle',{cx:p[0],cy:p[1],r:(c==='via'?4.5:7)*u},g);var tx=s('text',{x:p[0],y:p[1]+(low?38:-28)*u,'font-size':17*u,'stroke-width':5*u},g);tx.textContent=t;var hw=t.length*4.9*u;if(p[0]-hw<vx+46*u)tx.setAttribute('x',vx+hw+48*u);if(p[0]+hw>vx+vw-46*u)tx.setAttribute('x',vx+vw-hw-48*u);}
    var under=end&&end[1]>HOME[1];name(HOME,'Panki','from',!under);via.forEach(function(x,i){if(i<via.length-1)name(x.p,cap(x.n),'via',true);});if(end)name(end,cap(d.city||'You'),'to',under);
    if(went||last==='packed'){var g=s('g',{class:'k-box',transform:'translate('+at[0]+' '+at[1]+') scale('+u+')'},v);if(last!=='done')s('circle',{r:20,class:'k-ring'},g);s('circle',{r:19,class:'k-disc'},g);var ic=s('g',{transform:'translate(-12.5 -12.5) scale(.0977)',class:'k-ic'},g);ic.innerHTML=I[last==='done'?'check':went?'truck':'package'];}
    fig.append(v);
    /* from the whole country to the road that matters */
    var to=[vx,vy,vw,vh];if(still)v.setAttribute('viewBox',to.join(' '));else{var t0=0;setTimeout(function(){requestAnimationFrame(function f(t){t0=t0||t;var k=Math.min(1,(t-t0)/1300),e=1-Math.pow(1-k,3);v.setAttribute('viewBox',[0,0,W,H].map(function(a,i){return a+(to[i]-a)*e;}).join(' '));if(k<1)requestAnimationFrame(f);});},350);}
    return fig;
  }
  function bow(a,b){var dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,h=Math.min(46,l*.19),s=dx<0?1:-1;return 'M'+a.join(' ')+'Q'+[(a[0]+b[0])/2-dy/l*h*s,(a[1]+b[1])/2+dx/l*h*s].map(function(n){return n.toFixed(1);}).join(' ')+' '+b.join(' ');}

  /* ---- the answer ---- */
  function show(d){
    var last=d.steps.length?d.steps[d.steps.length-1]:{kind:'placed',at:d.placed},sent=d.steps.filter(function(x){return x.kind==='sent';})[0],to=d.city?cap(d.city):'you';
    var T={placed:'We have your order',packed:'Packed and ready to go',sent:'On the way to '+to,place:'Reached '+cap(last.place||''),out:'Out for delivery',fail:'The courier could not deliver',done:'Delivered',back:'Coming back to us'}[last.kind];
    var S={placed:'We are getting it ready.',packed:'The courier picks it up next.',sent:'Usually with you between '+day(work(last.at,3))+' and '+day(work(last.at,7))+'.',place:sent?'Usually with you by '+day(work(sent.at,7))+'.':'',out:'Please keep your phone near you.',fail:'They try again on the next working day. Tell us if you need another time.',done:'Thank you for buying from ThermoX.',back:'Talk to us and we will sort it out.'}[last.kind];
    var box=el('div','k-see s-'+last.kind),left=el('div','k-info'),hd=el('div','k-head');
    hd.append(el('p','k-ref','Order '+d.ref),el('h1','',T),el('p','k-lead',S));left.append(hd);
    var ol=el('ol','k-steps');
    function step(t,s,state,ic){var li=el('li',state),b=el('div');b.append(el('b','',t));if(s)b.append(el('span','',s));li.append(ico(ic),b);if(/now/.test(state))li.setAttribute('aria-current','step');ol.append(li);return b;}
    var f=function(k){return d.steps.filter(function(x){return x.kind===k;}).pop();},pk=f('packed'),ot=f('out'),dn=last.kind==='done'?last:null,places=d.steps.filter(function(x){return x.kind==='place';}),bad=last.kind==='fail'||last.kind==='back';
    step('Order placed',day(d.placed),last.kind==='placed'?'now':'was','receipt');
    step('Packed',pk?day(pk.at,1):'',last.kind==='packed'?'now':pk||sent?'was':'','package');
    var b=step('Given to '+(d.courier||'the courier'),sent?day(sent.at,1):'',last.kind==='sent'||last.kind==='place'?'now':sent?'was':'','truck');
    if(places.length){var ul=el('ul');places.slice().reverse().forEach(function(p){var li=el('li','',cap(p.place));li.append(el('i','',day(p.at,1)));ul.append(li);});b.append(ul);}
    if(bad)step(last.kind==='fail'?'Could not deliver':'Coming back',day(last.at,1),'now bad','warning');
    step('Out for delivery',ot?day(ot.at,1):'',last.kind==='out'?'now':ot||dn?'was':'','moped');
    step('Delivered',dn?day(dn.at,1):'',dn?'was end':'','house');
    left.append(ol);
    if(sent){
      var c=el('div','k-courier'),n=el('div'),cp=el('button','','Copy'),go=el('a','','See it on '+d.courier);n.append(el('span','',d.courier+' tracking number'),el('b','',d.awb));cp.type='button';
      cp.addEventListener('click',function(){navigator.clipboard.writeText(d.awb).then(function(){cp.textContent='Copied';setTimeout(function(){cp.textContent='Copy';},1800);});});
      c.append(n,cp);if(d.url){go.href=d.url;go.target='_blank';go.rel='noopener';c.append(go);}left.append(c);
      if(!dn&&last.kind!=='back'&&Date.now()-sent.at>86400000){
        var g=el('div','k-got'),yes=el('button','','Yes, I have it');yes.type='button';g.append(el('b','','Has it reached you?'),yes);
        yes.addEventListener('click',function(){yes.disabled=true;ask(Object.assign({a:'got'},me)).then(function(r){if(r.ok)show(r.data);else yes.disabled=false;}).catch(function(){yes.disabled=false;});});left.append(g);}
    }
    var help=el('p','k-help'),w=el('a','','Ask us on WhatsApp'),ag=el('button','','Track another order');w.href=chat('Hello ThermoX, where is my order '+d.ref+'?');w.target='_blank';w.rel='noopener';ag.type='button';ag.addEventListener('click',function(){me=null;history.replaceState(null,'',location.pathname);form();});help.append(w,ag);left.append(help);
    box.append(left,map(d));root.replaceChildren(box);root.dataset.v=JSON.stringify(d);
  }
  function open(o){me=o;ask(Object.assign({a:'see'},o)).then(function(r){if(r.ok)show(r.data);else form(r.message,o.ref);}).catch(function(){form('We could not reach the server. Check your internet and try again.',o.ref);});}
  if(window.TXKTEST){window.TXKTEST(show,form);return;}
  var pass=null;try{pass=JSON.parse(sessionStorage.getItem('tx-track')||'null');sessionStorage.removeItem('tx-track');}catch(e){}
  if(q.get('o')&&q.get('k')){root.replaceChildren(el('p','k-wait','Looking for your order'));open({ref:q.get('o'),k:q.get('k')});}
  else if(pass&&pass.ref&&pass.last4)open(pass);
  else form('',q.get('o')||'');
  /* new steps show by themselves */
  setInterval(function(){if(!document.hidden&&me&&root.querySelector('.k-see'))ask(Object.assign({a:'see'},me)).then(function(r){if(r.ok&&JSON.stringify(r.data)!==root.dataset.v)show(r.data);}).catch(function(){});},120000);
})();
