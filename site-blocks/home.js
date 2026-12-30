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
  var QR='8u5wu7.4jdxdt.6gs38d.6h50f1.6gj68t.4id741.8tz2pr.w0e8.6cyde3.baanl.8affzq.3n7qep.2b5h58.4x7alj.6vdzxz.1sznaq.4uki3e.2ijkmm.5dar6s.1j3pfo.3tvpx8.17di7.8u95qy.4j7wuy.6gitit.6h3e6y.6h7eed.4ieroq.8u9phm'.split('.').map(function(r){return ('0000000000000000000000000000000'+parseInt(r,36).toString(2)).slice(-29);});
  var FACE='"Noto Sans","Noto Sans Devanagari",Inter,Arial,sans-serif',DOTS=384;

  /* The bill at the printer's own 384 dots across. A thermal head burns a dot
     or it does not, so the letters are cut to black and white the same way. */
  function burn(d){
    var c=el('canvas'),g=c.getContext('2d',{willReadFrequently:true}),y=0,H=1100;c.width=DOTS;c.height=H;
    function font(px,w){g.font=(w||600)+' '+px+'px '+FACE;}
    function mid(t,px,w,lead){font(px,w);g.textAlign='center';g.fillText(t,DOTS/2,y);y+=lead||px*1.28;}
    function pair(a,b,px,w){font(px,w);g.textAlign='left';g.fillText(a,8,y);g.textAlign='right';g.fillText(b,DOTS-8,y);y+=px*1.42;}
    function rule(){for(var x=8;x<DOTS-8;x+=9)g.fillRect(x,y+4,5,2);y+=15;}
    g.fillStyle='#fff';g.fillRect(0,0,DOTS,H);g.fillStyle='#000';g.textBaseline='top';y=84;
    var words=d.name.split(' '),line='',lines=[],px=d.name.length>30?27:d.name.length>22?33:41;font(px,800);
    words.forEach(function(w){var n=line?line+' '+w:w;if(line&&g.measureText(n).width>DOTS-24){lines.push(line);line=w;}else line=n;});lines.push(line);
    lines.slice(0,2).forEach(function(l){while(g.measureText(l).width>DOTS-10&&l.length>4)l=l.slice(0,-1);mid(l,px,800,px*1.16);});
    y+=8;pair(d.no,d.when,20,600);rule();
    font(19,700);g.textAlign='left';g.fillText('Item',8,y);g.textAlign='right';g.fillText('Qty',240,y);g.fillText('Amount',DOTS-8,y);y+=27;rule();
    d.rows.forEach(function(r){font(23,600);g.textAlign='left';var n=r[0];while(g.measureText(n).width>196)n=n.slice(0,-1);g.fillText(n,8,y);g.textAlign='right';g.fillText(r[1],240,y);g.fillText(r[2],DOTS-8,y);y+=33;});
    rule();pair('Total','\u20b9'+d.total.toLocaleString('en-IN'),38,800);rule();y+=10;
    var q=4,x0=(DOTS-29*q)/2;QR.forEach(function(r,i){for(var k=0;k<29;k++)if(r[k]==='1')g.fillRect(x0+k*q,y+i*q,q,q);});y+=29*q+10;
    mid('Scan to see TX360',18,600);y+=4;mid('Thank you. Visit again.',21,700);y+=30;
    H=Math.ceil(y);
    var im=g.getImageData(0,0,DOTS,H),a=im.data,seed=9;
    for(var r=0;r<H;r++){
      seed=(seed*16807)%2147483647;var heat=.86+(seed%100)/900;            /* no two lines burn quite alike */
      for(var x=0;x<DOTS;x++){var i=(r*DOTS+x)*4,on=a[i]<150;a[i]=38;a[i+1]=36;a[i+2]=42;a[i+3]=on?255*heat*(x%61===7?.8:1):0;}
    }
    var out=el('canvas');out.width=DOTS;out.height=H;out.getContext('2d').putImageData(im,0,0);return out;
  }

  /* The paper itself. The picture of the printer is 1250 across and its mouth
     runs from 330 to 762 at a height of 378; everything here is in those
     units. The strip leaves the mouth leaning back, stands up as it gets
     longer and curls away at the end, a row at a time. */
  var MOUTH=546,WIDE=432,PER=WIDE/DOTS,ROOM=860;
  function paper(cv,sh,ink,long,wob){
    var k=cv.clientWidth/1250,dpr=Math.min(2,window.devicePixelRatio||1),W=Math.round(cv.clientWidth*dpr),Hh=Math.round(cv.clientHeight*dpr);
    if(!W)return;if(cv.width!==W||cv.height!==Hh){cv.width=W;cv.height=Hh;}
    var g=cv.getContext('2d'),u=k*dpr;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,Hh);
    var L=long*PER,x=0,s=0,edge=[],base=Hh,tw=Math.round(WIDE*u),th=Math.round(ink.height*PER*u);
    if(!ink.big||ink.big.width!==tw){ink.big=el('canvas');ink.big.width=tw;ink.big.height=th;var bg=ink.big.getContext('2d');bg.imageSmoothingQuality='high';bg.drawImage(ink,0,0,tw,th);}
    g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    /* one row of the screen at a time, and how much paper that row covers */
    for(var row=base-1;row>=0&&s<L;row--){
      var left=L-s,curl=1.32*Math.exp(-left/78)*Math.min(1,L/260)*(1+wob),tilt=Math.min(1.42,.34*Math.exp(-s/210)+curl);
      var ds=1/(u*Math.cos(tilt)),w=WIDE*(1+s*.00009),cx=MOUTH+x;
      g.fillStyle='rgb('+[250,248,243].map(function(v){return Math.round(v*(1.005-.05*Math.exp(-s/150)-.30*Math.pow(Math.min(1,curl),1.6)));}).join(',')+')';
      g.fillRect((cx-w/2)*u,row,w*u,1);
      var sy=Math.max(0,(left-ds)*u),sh1=Math.min(ds*u,th-sy);           /* the head of the bill comes out first */
      if(sh1>0)g.drawImage(ink.big,0,sy,tw,sh1,(cx-w/2)*u,row,w*u,1);
      edge.push([cx-w/2,cx+w/2,row]);
      x+=(.135*Math.exp(-s/520)+.012)/u;s+=ds;
    }
    if(edge.length<3)return;
    var tip=edge[edge.length-1],bot=edge[0];
    /* torn edge */
    g.globalCompositeOperation='destination-out';g.beginPath();
    for(var t=tip[0]*u,z=9*u;t<tip[1]*u;t+=z){g.moveTo(t,tip[2]-2*u);g.lineTo(t+z/2,tip[2]+3.4*u);g.lineTo(t+z,tip[2]-2*u);}g.fill();
    /* light from the left; the sheet bows a little, and is dark where it leaves the mouth */
    g.globalCompositeOperation='source-atop';
    var lean=(tip[0]-bot[0])/Math.max(1,(bot[2]-tip[2])/u);
    g.save();g.transform(1,0,-lean,1,lean*base,0);
    var a=g.createLinearGradient(bot[0]*u,0,bot[1]*u,0);[[0,.13],[.07,.03],[.3,0],[.62,.015],[.9,.10],[1,.21]].forEach(function(p){a.addColorStop(p[0],'rgba(38,28,20,'+p[1]+')');});
    g.fillStyle=a;g.fillRect(-W,0,W*3,Hh);g.restore();
    var b=g.createLinearGradient(0,base,0,base-74*u);b.addColorStop(0,'rgba(16,12,10,.62)');b.addColorStop(.12,'rgba(16,12,10,.30)');b.addColorStop(.45,'rgba(16,12,10,.08)');b.addColorStop(1,'rgba(16,12,10,0)');
    g.fillStyle=b;g.fillRect(0,base-74*u,W,74*u);
    g.globalCompositeOperation='source-over';
    /* its shadow on the lid behind */
    var c=sh.getContext('2d');if(sh.width!==W||sh.height!==Hh){sh.width=W;sh.height=Hh;}c.clearRect(0,0,W,Hh);c.fillStyle='#000';c.beginPath();
    edge.forEach(function(e,i){c[i?'lineTo':'moveTo'](e[0]*u,e[2]);});for(var i=edge.length-1;i>=0;i--)c.lineTo(edge[i][1]*u,edge[i][2]);c.fill();
  }

  var till=hm.querySelector('.till');
  if(till)(function(){
    var name=till.querySelector('input'),kinds=till.querySelector('.kinds'),goods=till.querySelector('.goods4'),go=till.querySelector('.b1'),wipe=till.querySelector('.wipe');
    var rig=hm.querySelector('.rig'),cv=rig.querySelector('.sheet'),sh=rig.querySelector('.cast'),lid=rig.querySelector('.prn'),feed=rig.querySelector('.feed'),price=hm.querySelector('.next .b1');
    var k=0,qty=[1,1,0,0],no=41,ink=null,long=0,run=0,sold=null;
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
      return {name:x[3],no:x[4]+' '+(++no),when:now.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'})+' '+now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}),
        rows:x[2].map(function(g,i){return [g[0],String(qty[i]),(g[1]*qty[i]).toLocaleString('en-IN')];}).filter(function(r){return r[1]!=='0';}),total:total()};
    }
    function show(wob){paper(cv,sh,ink,long,wob||0);}
    function make(){var d=Object.assign({},sold);d.name=shop()||d.name;ink=burn(d);feed.setAttribute('aria-label','Bill for '+d.name+', total '+rs(d.total));}
    function print(){
      sold=bill();cancelAnimationFrame(run);carry();
      if(still){make();long=ink.height;show();return;}
      var old=long>60;
      if(old&&feed.animate)feed.animate([{transform:'none',opacity:1},{transform:'translate(46px,-120px) rotate(7deg)',opacity:0}],{duration:300,easing:'cubic-bezier(.5,0,.8,.4)'}).onfinish=start;else start();
      function start(){
        make();var all=ink.height,LINE=27,each=62,t0=0,rows=Math.ceil(all/LINE);long=0;show();
        lid.classList.add('work');
        (function tick(t){
          if(!t0)t0=t||0.001;var n=(t-t0)/each,r=Math.floor(n),f=Math.min(1,(n-r)*1.5);
          long=Math.min(all,(r+f*f*(3-2*f))*LINE);
          if(r<rows){show();run=requestAnimationFrame(tick);return;}
          lid.classList.remove('work');long=all;var s0=t;
          (function sway(q){var p=(q-s0)/900;show(p<1?.26*Math.exp(-p*4)*Math.cos(p*13):0);if(p<1)run=requestAnimationFrame(sway);})(t);
        })(performance.now());
      }
    }
    function carry(){
      var f=document.querySelector('.tx-enq'),n=shop();
      if(f){f.setAttribute('data-items',n?'Shop '+n.slice(0,34):'');if(f.elements.biz)f.elements.biz.value=KINDS[k][1];}
      price.textContent=n?'Get a price for '+(n.length>22?n.slice(0,21)+'\u2026':n):'Get a price';
    }
    name.addEventListener('input',function(){carry();if(sold&&!lid.classList.contains('work')){make();long=ink.height;show();}});
    name.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(total())print();}});
    go.addEventListener('click',function(){print();var b=cv.getBoundingClientRect();if(b.top<0||b.bottom>innerHeight)rig.parentElement.scrollIntoView({block:'center',behavior:still?'auto':'smooth'});});
    wipe.addEventListener('click',function(){qty=[0,0,0,0];draw();});
    addEventListener('resize',function(){if(ink&&!lid.classList.contains('work'))show();});
    till.hidden=false;draw();
    var begin=function(){if(still)print();else setTimeout(print,500);};
    if(document.fonts&&document.fonts.load)Promise.race([document.fonts.load('800 40px Inter'),new Promise(function(r){setTimeout(r,900);})]).then(begin,begin);else begin();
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
