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
    ['Kirana','Shop and kirana',[['Atta 5 kg',245],['Toor dal 1 kg',165],['Tea 250 g',135],['Bath soap',38]],'Your Shop','Bill'],
    ['Restaurant','Restaurant and cafe',[['Paneer tikka',220],['Butter naan',40],['Veg biryani',160],['Sweet lassi',60]],'Your Restaurant','Bill'],
    ['Parking','Parking',[['Car, 2 hours',40],['Bike, 2 hours',20],['Car, full day',120],['Monthly pass',900]],'Your Parking','Slip'],
    ['Bus','Bus ticketing',[['Ranchi to Kuru',60],['Ranchi to Latehar',120],['Ranchi to Palamu',180],['Luggage',30]],'Your Bus Service','Ticket']];
  var till=hm.querySelector('.till');
  if(till)(function(){
    var name=till.querySelector('input'),kinds=till.querySelector('.kinds'),goods=till.querySelector('.goods4'),go=till.querySelector('.b1'),wipe=till.querySelector('.wipe');
    var feed=hm.querySelector('.feed'),price=hm.querySelector('.next .b1'),k=0,qty=[1,1,0,0],no=41,bill=null,told=false;
    function shop(){return name.value.replace(/\s+/g,' ').trim();}
    function total(){return KINDS[k][2].reduce(function(a,g,i){return a+g[1]*qty[i];},0);}
    function draw(){
      kinds.replaceChildren.apply(kinds,KINDS.map(function(x,i){
        var b=el('button','',x[0]);b.type='button';b.setAttribute('aria-pressed',String(i===k));
        b.addEventListener('click',function(){k=i;qty=[1,1,0,0];draw();print();kinds.children[i].focus();});return b;}));
      goods.replaceChildren.apply(goods,KINDS[k][2].map(function(g,i){
        var b=el('button',qty[i]?'on':'');b.type='button';b.append(el('b','',g[0]),el('i','',(qty[i]?qty[i]+' \u00d7 ':'')+rs(g[1])));
        b.setAttribute('aria-label','Add '+g[0]+', '+rs(g[1])+(qty[i]?', '+qty[i]+' on the bill':''));
        b.addEventListener('click',function(){qty[i]=qty[i]>8?0:qty[i]+1;draw();goods.children[i].focus();});return b;}));
      var t=total();go.textContent=t?'Print '+rs(t):'Tap an item first';go.disabled=!t;
      wipe.style.visibility=t?'':'hidden';
    }
    function row(a,b,c){var r=el('div','r'+(c?' '+c:''));r.append(el('span','',a),el('span','',b));return r;}
    function print(){
      var x=KINDS[k],now=new Date(),b=el('div','bill');
      b.append(el('p','nm',shop()||x[3]),
        el('p','',now.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})+', '+now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})),
        el('p','',x[4]+' no. '+(++no)),el('div','ln'));
      x[2].forEach(function(g,i){if(qty[i])b.append(row(qty[i]+' '+g[0],String(g[1]*qty[i])));});
      b.append(el('div','ln'),row('TOTAL',rs(total()),'tt'),el('div','ln'),el('p','','Thank you. Visit again.'));
      feed.replaceChildren(b);bill=b;
      if(!still&&b.animate){var h=b.offsetHeight;b.animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:Math.min(1500,h*4.2),easing:'steps('+Math.round(h/7)+',end)'});}
      carry();
    }
    function carry(){
      var f=document.querySelector('.tx-enq'),n=shop();
      if(f){f.setAttribute('data-items',n?'Shop '+n.slice(0,34):'');if(f.elements.biz)f.elements.biz.value=KINDS[k][1];}
      price.textContent=n?'Get a price for '+(n.length>22?n.slice(0,21)+'\u2026':n):'Get a price';
    }
    name.addEventListener('input',function(){told=true;if(bill)bill.querySelector('.nm').textContent=shop()||KINDS[k][3];carry();});
    name.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(total())print();}});
    go.addEventListener('click',function(){
      print();
      if(feed.getBoundingClientRect().bottom>innerHeight)feed.scrollIntoView({block:'center',behavior:still?'auto':'smooth'});
    });
    wipe.addEventListener('click',function(){qty=[0,0,0,0];draw();});
    till.hidden=false;draw();
    if(still)print();else setTimeout(print,650);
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

  /* ---- the photo follows the name ---- */
  var who=hm.querySelector('.forwho');
  if(who){
    var links=[].slice.call(who.querySelectorAll('li a')),pics=[].slice.call(who.querySelectorAll('.ph img'));
    var show=function(i){links.forEach(function(a,n){a.classList.toggle('on',n===i);});pics.forEach(function(p,n){p.classList.toggle('on',n===i);});};
    links.forEach(function(a,i){a.addEventListener('pointerenter',function(){show(i);});a.addEventListener('focus',function(){show(i);});});
  }

  if(!still&&'IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target);}});},{rootMargin:'0px 0px -8% 0px'});
    hm.querySelectorAll('.rise2').forEach(function(x){var n=[].indexOf.call(x.parentElement.children,x);x.style.setProperty('--w',Math.min(n,4)*70+'ms');io.observe(x);});
    document.documentElement.classList.add('txgo');
  }
})();
