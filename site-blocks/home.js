/* The home page: the printer that prints the visitor's own bill, the switch
   between printer and set, and the photo that follows the list. */
(function(){
  if(window.self!==window.top)return;
  var hm=document.querySelector('.hm');if(!hm)return;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function rs(n){return '\u20b9'+n.toLocaleString('en-IN');}

  /* ---- print your own bill ---- */
  var KINDS=[
    ['Kirana','Shop and kirana',[['Atta 5 kg',245],['Toor dal 1 kg',165],['Tea 250 g',135],['Bath soap',38]],'Your Shop Name','Bill'],
    ['Restaurant','Restaurant and cafe',[['Paneer tikka',220],['Butter naan',40],['Veg biryani',160],['Sweet lassi',60]],'Your Restaurant','Bill'],
    ['Parking','Parking',[['Car, 2 hours',40],['Bike, 2 hours',20],['Car, full day',120],['Monthly pass',900]],'Your Parking','Slip'],
    ['Bus','Bus ticketing',[['Ranchi to Kuru',60],['Ranchi to Latehar',120],['Ranchi to Palamu',180],['Luggage',30]],'Your Bus Service','Ticket']];
  var till=hm.querySelector('.till');
  if(till)(function(){
    var name=till.querySelector('input'),kinds=till.querySelector('.kinds'),goods=till.querySelector('.goods4'),go=till.querySelector('.b1'),wipe=till.querySelector('.wipe');
    var box=hm.querySelector('.tx-prn'),out=window.TXR.rig(box),price=hm.querySelector('.next .b1');
    var k=0,qty=[1,1,0,0],no=41,sold=null;
    function shop(){return name.value.replace(/\s+/g,' ').trim();}
    function total(){return KINDS[k][2].reduce(function(a,g,i){return a+g[1]*qty[i];},0);}
    function draw(){
      kinds.replaceChildren.apply(kinds,KINDS.map(function(x,i){
        var b=el('button','',x[0]);b.type='button';b.setAttribute('aria-pressed',String(i===k));
        b.addEventListener('click',function(){k=i;qty=[1,1,0,0];draw();print();kinds.children[i].focus({preventScroll:true});});return b;}));
      goods.replaceChildren.apply(goods,KINDS[k][2].map(function(g,i){
        var b=el('button',qty[i]?'on':'');b.type='button';b.append(el('b','',g[0]),el('i','',(qty[i]?qty[i]+' \u00d7 ':'')+rs(g[1])));
        b.setAttribute('aria-label','Add '+g[0]+', '+rs(g[1])+(qty[i]?', '+qty[i]+' on the bill':''));
        b.addEventListener('click',function(){qty[i]=qty[i]>8?0:qty[i]+1;draw();goods.children[i].focus({preventScroll:true});});return b;}));
      var t=total();go.textContent=t?'Print '+rs(t):'Tap an item first';go.disabled=!t;wipe.style.visibility=t?'':'hidden';
    }
    function bill(){
      var x=KINDS[k],now=new Date();
      return {name:x[3],left:x[4]+' '+(++no),right:now.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'})+' '+now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}),
        head:['Item','Qty','Amount'],rows:x[2].map(function(g,i){return [g[0],String(qty[i]),(g[1]*qty[i]).toLocaleString('en-IN')];}).filter(function(r){return r[1]!=='0';}),total:['Total',rs(total())],qr:true,note:['Thank you. Visit again.']};
    }
    function named(){var d=Object.assign({},sold);d.name=shop()||d.name;box.setAttribute('aria-label','Bill for '+d.name+', total '+d.total[1]);return d;}
    function print(){sold=bill();carry();return out.print(named());}
    function carry(){
      var f=document.querySelector('.tx-enq'),n=shop();
      if(f){f.setAttribute('data-items',n?'Shop '+n.slice(0,34):'');if(f.elements.biz)f.elements.biz.value=KINDS[k][1];}
      price.textContent=n?'Get a price for '+(n.length>22?n.slice(0,21)+'\u2026':n):'Get a price';
    }
    name.addEventListener('input',function(){carry();if(sold)out.set(named());});
    name.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(total())print();}});
    go.addEventListener('click',function(){print();var b=box.getBoundingClientRect();if(b.top<-40||b.top>innerHeight*.7)box.parentElement.scrollIntoView({block:'center',behavior:still?'auto':'smooth'});});
    wipe.addEventListener('click',function(){qty=[0,0,0,0];draw();});
    till.hidden=false;draw();
    var begin=function(){if(still)print();else setTimeout(print,500);};
    if(document.fonts&&document.fonts.load)Promise.race([document.fonts.load('800 40px Inter'),new Promise(function(r){setTimeout(r,900);})]).then(begin,begin);else begin();
  })();

  /* ---- the slides at the top ---- */
  var deck=hm.querySelector('.deck');
  if(deck)(function(){
    var track=deck.querySelector('.track'),slides=[].slice.call(track.children),bar=deck.querySelector('.marks'),now=0,over=false,stop=still,timer=0;
    var marks=slides.map(function(x,i){var b=el('button');b.type='button';b.setAttribute('aria-label','Slide '+(i+1)+' of '+slides.length);b.addEventListener('click',function(){stop=true;go(i);});bar.append(b);return b;});
    function go(i){now=(i+slides.length)%slides.length;track.scrollTo({left:slides[now].offsetLeft,behavior:still?'auto':'smooth'});}
    function mark(){var i=Math.round(track.scrollLeft/track.clientWidth);if(slides[i]&&slides[i].classList.contains('on'))return;marks.forEach(function(m,n){m.setAttribute('aria-current',String(n===i));});slides.forEach(function(x,n){x.classList.toggle('on',n===i);});now=i;slip(slides[i]);}
    function slip(x){var b=x&&x.classList.contains('s-prn')&&x.querySelector('.tx-prn');if(!b)return;b.rig=b.rig||window.TXR.rig(b);b.rig.print({name:'Your Shop Name',sub:['Printed from a phone'],head:['Item','Qty','Amount'],rows:[['Atta 5 kg','1','245'],['Tea 250 g','2','270'],['Bath soap','3','114']],total:['Total',rs(629)],qr:true,note:['Thank you. Visit again.']});}
    track.addEventListener('scroll',function(){clearTimeout(timer);timer=setTimeout(mark,60);});
    deck.querySelector('.prev').addEventListener('click',function(){stop=true;go(now-1);});deck.querySelector('.next1').addEventListener('click',function(){stop=true;go(now+1);});
    deck.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')over=true;});deck.addEventListener('pointerleave',function(){over=false;});
    ['pointerdown','keydown','input'].forEach(function(n){deck.addEventListener(n,function(){stop=true;});});
    addEventListener('resize',function(){track.scrollTo({left:slides[now].offsetLeft,behavior:'auto'});});
    mark();var left=9;setInterval(function(){if(stop||over||document.hidden||scrollY>400)return;if(--left<=0){left=6;go(now+1);}},1000);
  })();

  /* ---- printer alone, or with the software ---- */
  var sw=hm.querySelector('.sw');
  if(sw)sw.addEventListener('click',function(e){
    var b=e.target.closest('button');if(!b)return;
    var at=+b.getAttribute('data-at');
    sw.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b));});
    hm.querySelectorAll('.p3>div').forEach(function(d,i){
      var box=d.querySelector('.cost3'),old=box.lastElementChild,neu=el('span','',d.getAttribute('data-p').split('|')[at]);
      d.querySelector('.inc').textContent=sw.getAttribute('data-inc').split('|')[at];
      var a=d.querySelector('.b1');a.href=a.getAttribute('href').split('#')[0]+'#attribute_values='+(at+1);
      box.replaceChildren(old,neu);
      if(still||!old.animate){box.replaceChildren(neu);return;}
      var o={duration:380,delay:i*60,easing:'cubic-bezier(.3,.8,.3,1)',fill:'both'};
      old.animate([{transform:'none'},{transform:'translateY(-100%)'}],o);
      neu.animate([{transform:'none'},{transform:'translateY(-100%)'}],o).onfinish=function(){box.replaceChildren(neu);neu.getAnimations().forEach(function(n){n.cancel();});};
    });
  });

  /* ---- the photo opens under the pointer ---- */
  var who=hm.querySelector('.wall');
  if(who){
    var doors=[].slice.call(who.children),open=function(d){doors.forEach(function(x){x.classList.toggle('on',x===d);});};
    doors.forEach(function(d){
      d.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')open(d);});
      d.addEventListener('focus',function(){open(d);});
    });
  }

  if(!still&&'IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target);}});},{rootMargin:'0px 0px -8% 0px'});
    hm.querySelectorAll('.rise2').forEach(function(x){var n=[].indexOf.call(x.parentElement.children,x);x.style.setProperty('--w',Math.min(n,4)*70+'ms');io.observe(x);});
    document.documentElement.classList.add('txgo');
  }
})();
