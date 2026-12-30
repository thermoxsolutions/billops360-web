(function(){
  if(window.self!==window.top)return;
  var CHAT='https://wa.me/917070372411?text=',SERVER='https://billops360.thermoxsolutions.workers.dev/';
  function ready(){chat();order();ports();shop();strip();form();magnet();}

  function chat(){
    if(/^\/(shop\/(cart|checkout|payment|address|confirm)|web|my)/.test(location.pathname))return;
    var a=document.createElement('a');
    a.className='tx-chat';a.target='_blank';a.rel='noopener';
    a.href=CHAT+encodeURIComponent('Hello ThermoX, I have a question about: '+document.title.split('|')[0].trim());
    a.setAttribute('aria-label','Chat with ThermoX on WhatsApp');
    a.innerHTML='<i class="fa fa-whatsapp" aria-hidden="true"></i>';
    document.body.appendChild(a);
  }

  /* The number, where people look for it: beside Add to cart, and in the menu. */
  function order(){
    function dress(a,what,words){a.href=CHAT+encodeURIComponent(what);a.target='_blank';a.rel='noopener';a.innerHTML='<i class="fa fa-whatsapp" aria-hidden="true"></i><span></span>';a.lastChild.textContent=words;}
    var buy=document.querySelector('#product_details #o_wsale_cta_wrapper'),name=document.querySelector('#product_details h1');
    if(buy&&name){var a=document.createElement('a');a.className='tx-wa';dress(a,'Hello ThermoX, I want to know about: '+name.textContent.replace(/\s+/g,' ').trim(),'WhatsApp 70703 72411');buy.insertAdjacentElement('afterend',a);}
    document.querySelectorAll('header#top a.btn[href$="/contactus"]').forEach(function(b){b.classList.add('tx-top');dress(b,'Hello ThermoX, I have a question.','70703 72411');b.setAttribute('aria-label','Message ThermoX on WhatsApp, 70703 72411');});
  }

  /* TX101 comes in four models. The ports of the chosen one, in plain words. */
  function ports(){
    var box=document.querySelector('#product_details'),list=box&&box.querySelector('.js_add_cart_variants');if(!list)return;
    var pick=[].slice.call(list.querySelectorAll('input[type=radio]')).filter(function(i){return /^UE[BSW]*\b/.test(i.getAttribute('data-value_name')||'');});if(!pick.length)return;
    var out=document.createElement('div'),li=pick[0].closest('.variant_attribute')||list;out.className='tx-ports';out.setAttribute('aria-live','polite');li.appendChild(out);
    function draw(){
      var on=pick.filter(function(i){return i.checked;})[0];if(!on)return;var c=on.getAttribute('data-value_name').match(/^UE[BSW]*/)[0];
      out.innerHTML='<b></b>';out.firstChild.textContent='TX101-'+c;
      [['USB','U'],['LAN','E'],['Bluetooth','B'],['Serial','S'],['Wi-Fi','W']].forEach(function(p){var s=document.createElement('span'),y=c.indexOf(p[1])>-1;s.textContent=p[0];if(!y){s.className='no';s.setAttribute('aria-label','No '+p[0]);}out.appendChild(s);});
      var w=box.querySelector('.tx-wa');if(w)w.href=CHAT+encodeURIComponent('Hello ThermoX, I want to know about the 3 inch printer TX101-'+c+'.');
    }
    list.addEventListener('change',draw);draw();
  }

  /* A few words at the top of the shop */
  function shop(){
    var w=document.querySelector('.o_wsale_products_page>.oe_website_sale');if(!w)return;
    var name=(location.pathname.match(/\/category\/([a-z0-9-]+?)-\d+/)||[])[1],now=document.querySelector('.breadcrumb .active'),h=document.createElement('div');h.className='tx-sh';
    var T={'thermal-printers':['Bill printers','For the counter, the kitchen and the road. All of them work with TX360.'],'cash-drawers':['Cash drawers','They open by themselves when the bill prints.'],'barcode-scanners':['Barcode scanners','Point, beep, and the item is on the bill.'],'handheld-pos':['Handheld POS','Bill, scan and print with one machine.'],'billing-software':['TX360 billing software','For shops, restaurants, buses and parking. Free to try for 7 days.'],'paper-rolls':['Paper rolls','Thermal rolls for 2 inch and 3 inch printers.'],'wep-spare-parts':['Spare parts','Parts for WeP billing machines.']}[name];
    if(!T)T=name?[(now?now.textContent:name.replace(/-/g,' ')).trim(),'']:['Everything for the billing counter','Printers, scanners, cash drawers and the software that runs them.'];
    if(location.search.indexOf('search=')>-1)return;
    var a=document.createElement(document.querySelector('#wrap h1')?'h2':'h1');a.textContent=T[0];h.appendChild(a);if(T[1]){var p=document.createElement('p');p.textContent=T[1];h.appendChild(p);}
    w.insertBefore(h,w.firstChild);
  }

  /* The product strip: one step every few seconds, until someone touches it */
  function strip(){
    [].forEach.call(document.querySelectorAll('.tx-strip'),function(s){
      var run=s.querySelector('.run'),b=s.querySelectorAll('.ct button'),still=matchMedia('(prefers-reduced-motion:reduce)').matches,held=still,over=false;if(!run||b.length<3)return;
      function step(d){var a=run.children[0],w=a.getBoundingClientRect().width+parseFloat(getComputedStyle(run).columnGap||16),end=run.scrollWidth-run.clientWidth-4;
        run.scrollTo({left:d>0&&run.scrollLeft>=end?0:d<0&&run.scrollLeft<=4?end+4:Math.round(run.scrollLeft/w+d)*w,behavior:still?'auto':'smooth'});}
      var P='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg>',G='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
      function face(){b[1].innerHTML=held?G:P;b[1].setAttribute('aria-label',held?'Slide the products by themselves':'Stop the sliding');}
      b[0].addEventListener('click',function(){held=true;face();step(-1);});b[2].addEventListener('click',function(){held=true;face();step(1);});b[1].addEventListener('click',function(){held=!held;face();});
      ['pointerenter','focusin'].forEach(function(e){run.addEventListener(e,function(){over=true;});});['pointerleave','focusout'].forEach(function(e){run.addEventListener(e,function(){over=false;});});
      run.addEventListener('touchstart',function(){held=true;face();},{passive:true});
      var seen=true;if(window.IntersectionObserver){seen=false;new IntersectionObserver(function(x){seen=x[0].isIntersecting;}).observe(s);}
      face();setInterval(function(){if(!held&&!over&&seen&&!document.hidden)step(1);},2800);
    });
  }

  function form(){
    var f=document.querySelector('.tx-enq');if(!f)return;
    document.addEventListener('click',function(e){
      var b=e.target.closest&&e.target.closest('[data-tx-need]');
      if(b)f.elements.biz.value=b.getAttribute('data-tx-need');
    });
    var msg=f.querySelector('.tx-msg'),go=f.querySelector('button');
    f.addEventListener('submit',function(e){
      e.preventDefault();
      var d=f.elements.mobile.value.replace(/\D/g,'').replace(/^(91|0)(?=\d{10}$)/,'');
      if(!/^[6-9]\d{9}$/.test(d)){msg.textContent='Enter your 10 digit mobile number.';f.elements.mobile.focus();return;}
      var need=f.querySelector('input[name=need]:checked').value,biz=f.elements.biz.value;
      msg.textContent='';go.disabled=true;go.textContent='Sending';
      fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'demo_lead',payload:{
        mobile:d,visit:true,asked:true,looked_at:['Website form',biz,need].concat((f.getAttribute('data-items')||'').split('|').filter(Boolean))}})})
      .then(function(r){return r.json();}).then(function(a){
        if(!a.ok)throw new Error(a.message);
        var ok=document.createElement('div');ok.className='tx-done';ok.setAttribute('role','status');
        ok.innerHTML='<h3 class="h3-fs"><strong>Thank you</strong></h3><p class="mb-3"></p><a class="btn btn-outline-primary" target="_blank" rel="noopener">Message us on WhatsApp too</a>';
        ok.querySelector('p').textContent='We will call you on '+d.slice(0,5)+' '+d.slice(5)+'.';
        ok.querySelector('a').href=CHAT+encodeURIComponent('Hello ThermoX, I left my number on your website. I need: '+need+', for '+biz+'.');
        f.replaceChildren(ok);
      }).catch(function(){
        go.disabled=false;go.textContent='Ask for a call';
        msg.innerHTML='It did not go through. Try again, or <a target="_blank" rel="noopener">send it on WhatsApp</a>.';
        msg.querySelector('a').href=CHAT+encodeURIComponent('Hello ThermoX, please call me on '+d+'. I need: '+need+', for '+biz+'.');
      });
    });
  }

  /* A small pull, only when the pointer is on the button or right beside it. */
  function magnet(){
    if(!window.matchMedia||!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    var REACH=12,MOST=4,near=null,x=0,y=0,due=false;
    var list=[].slice.call(document.querySelectorAll('#wrap .btn-primary,#wrap .btn-outline-primary')).filter(function(b){return !b.closest('form');});
    function rest(b){b.style.transform='';}
    function move(){
      due=false;var best=null,gap=REACH,box=null;
      list.forEach(function(b){
        var r=b.getBoundingClientRect();
        if(!r.width||r.bottom<0||r.top>innerHeight)return;
        var dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=Math.sqrt(dx*dx+dy*dy);
        if(d<gap){gap=d;best=b;box=r;}
      });
      if(near&&near!==best)rest(near);
      near=best;if(!best)return;
      var k=function(v,half){return (Math.max(-1,Math.min(1,v/half))*MOST).toFixed(1);};
      best.classList.add('tx-mag');
      best.style.transform='translate('+k(x-box.left-box.width/2,box.width/2+REACH)+'px,'+k(y-box.top-box.height/2,box.height/2+REACH)+'px)';
    }
    if(!document.querySelector('#business'))return;
    document.addEventListener('pointermove',function(e){x=e.clientX;y=e.clientY;if(!due){due=true;requestAnimationFrame(move);}},{passive:true});
    document.documentElement.addEventListener('pointerleave',function(){if(near){rest(near);near=null;}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
})();
