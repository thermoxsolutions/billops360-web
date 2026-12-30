/* The working scenes on the business pages and the dealer page. A scene plays by
   itself while it is on screen, and the visitor can tap it. */
(function(){
  if(window.self!==window.top)return;
  var page=document.querySelector('.txp');if(!page)return;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches;

  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!==undefined)e.innerHTML=html;if(tag==='button')e.type='button';return e;}
  function rs(n){return '\u20b9'+n.toLocaleString('en-IN');}
  function pick(a){return a[Math.floor(Math.random()*a.length)];}
  function clock(){return new Date().toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}).toUpperCase();}

  /* ---- pieces shared by the scenes ---- */
  /* The world is a rendered photograph. Things that change are the same photograph
     taken again with the change made, shown through a soft-edged window. */
  function stage(w,src,ratio,shift){
    var st=el('div','stage'),im=el('img','base');st.style.aspectRatio=String(ratio);im.src=src;im.alt='';im.style.objectPosition='50% '+(shift||50)+'%';st.append(im);w.append(st);return st;
  }
  function win(st,src,box,cls){                         /* box in % of the stage: x,y,w,h */
    var d=el('span','win'+(cls?' '+cls:'')),im=el('img');im.src=src;im.alt='';im.loading='eager';
    d.style.cssText='left:'+box[0]+'%;top:'+box[1]+'%;width:'+box[2]+'%;height:'+box[3]+'%';
    im.style.cssText='width:'+(10000/box[2])+'%;height:'+(10000/box[3])+'%;left:'+(-box[0]*100/box[2])+'%;top:'+(-box[1]*100/box[3])+'%';
    d.append(im);st.append(d);return d;
  }
  function spot(st,box,label,fn){var b=el('button','spot');b.setAttribute('aria-label',label);b.style.cssText='left:'+box[0]+'%;top:'+box[1]+'%;width:'+box[2]+'%;height:'+box[3]+'%';b.addEventListener('click',fn);st.append(b);return b;}
  function tag(st,x,y,html,cls){var t=el('span','tag'+(cls?' '+cls:''),html);t.setAttribute('aria-hidden','true');t.style.left=x+'%';t.style.top=y+'%';st.append(t);return t;}
  function n2(n){return n.toLocaleString('en-IN');}

  /* Each scene builds its world and gives back what to do next when nobody is tapping. */
  var SCENES={
    restaurant:function(w,p,I){
      var dishes=[['Paneer tikka',240],['Butter naan',45],['Dal fry',160],['Veg biryani',190],['Jeera rice',130],['Sweet lassi',60]],words=['Free','In the kitchen','Bill given'];
      /* the photograph is 1000 high; the stage shows 50 to 970 */
      var st=stage(w,I.a,1320/920),C=I.at.map(function(c){return [c[0],(c[1]-5)/.92];}),t=[];
      C.forEach(function(c,n){
        var big=n>2,b=[c[0]-(big?13.5:12),c[1]-(big?15:12.4),big?27:24,big?32:26.5],x={s:0,o:[]};
        x.w=[null,win(st,I.b,b,'soft'),win(st,I.c,b,'soft')];x.t=tag(st,c[0],c[1]+(big?11.6:8.4),'');
        x.b=spot(st,b,'',function(){act(n);});t.push(x);show(n);
      });
      function show(n){var x=t[n];x.w[1].classList.toggle('on',x.s===1);x.w[2].classList.toggle('on',x.s===2);x.t.className='tag s'+x.s;x.t.innerHTML='<b>T'+(n+1)+'</b> '+words[x.s];x.b.setAttribute('aria-label','Table '+(n+1)+', '+words[x.s]);}
      function act(n){
        var x=t[n];x.s=(x.s+1)%3;
        if(x.s===1){var a=Math.floor(Math.random()*6);x.o=[0,1,2].map(function(k){return {d:dishes[(a+k*2+(a%2&&k===2?1:0))%6],q:1+Math.floor(Math.random()*3)};}).filter(function(o,i,l){return l.findIndex(function(z){return z.d===o.d;})===i;});
          p.print({name:'KITCHEN',left:'Table '+(n+1),right:clock(),rows:x.o.map(function(o){return [o.d[0],'',o.q+'x'];}),fast:1});
        }else if(x.s===2){var sum=0,r=x.o.map(function(o){sum+=o.d[1]*o.q;return [o.d[0],String(o.q),n2(o.d[1]*o.q)];});
          p.print({name:'Your Restaurant',left:'Table '+(n+1),right:clock(),head:['Item','Qty','Amount'],rows:r,total:['Total',rs(sum)],note:['Thank you. Visit again.'],fast:1});}
        show(n);
      }
      var q=[1,4,1,2,3,4,5,2,0,3,5,0],k=0;return {hint:'Tap a table',first:2,pace:4200,next:function(){act(q[k++%q.length]);}};
    },
    shop:function(w,p,I){
      var G={tea:['Tea 250 g',120],soap:['Soap 4 bars',152],bisc:['Biscuits 200 g',30],atta:['Atta 5 kg',245],oil:['Oil 1 litre',165],rice:['Rice 5 kg',480]};
      var st=stage(w,I.a,1320/950),keys=['tea','soap','bisc','atta','oil','rice'],sum=0,rows=[],lens=el('div','lens','<img alt=""/><i></i><b></b>');
      keys.forEach(function(k){var z=I.at[k].z,b=[z[0],(z[1]-I.cut)/.95,z[2],z[3]/.95];G[k].box=b;G[k].w=win(st,I.a,b,'lift');spot(st,b,'Scan '+G[k][0]+', '+rs(G[k][1]),function(){act(k);});});
      lens.setAttribute('aria-hidden','true');st.append(lens);
      function act(k){
        var g=G[k],b=g.box;keys.forEach(function(x){G[x].w.classList.toggle('on',x===k);});
        lens.className='lens';void lens.offsetWidth;lens.firstChild.src=I.codes[k];lens.lastChild.textContent=g[0]+'  '+rs(g[1]);
        lens.style.left=Math.max(17,Math.min(83,b[0]+b[2]/2))+'%';lens.style.top=(b[1]+b[3]*(b[3]>30?.60:.52))+'%';lens.classList.add('hit');
        if(rows.length>=5){rows=[];sum=0;}
        sum+=g[1];var had=rows.find(function(r){return r[0]===g[0];});if(had){had[1]=String(+had[1]+1);had[2]=n2(+had[1]*g[1]);}else rows.push([g[0],'1',n2(g[1])]);
        var d={name:'Your Shop Name',left:'Bill 108',right:clock(),head:['Item','Qty','Amount'],rows:rows.slice(),total:['Total',rs(sum)],note:['Thank you. Visit again.'],fast:1};
        if(rows.length<2)p.print(d);else p.set(d);
      }
      var q=['atta','tea','oil','bisc','rice','soap'],k=0;return {hint:'Tap an item to scan it',first:2,pace:2600,next:function(){act(q[k++%q.length]);}};
    },
    takeaway:function(w,p,I){
      var food=['Veg biryani','Paneer roll','Masala dosa','Chole kulche','Veg thali'],riders=['Anil','Ravi','Sunil'],st=stage(w,I.a,I.ratio),no=14,L=[];
      ['Cooking','Packed','On the way'].forEach(function(n,i){tag(st,I.head[i][0],I.head[i][1],'<b>'+n+'</b>','lane');});
      win(st,I.a,I.front,'front on');                       /* the side of the box stands in front of the bags in it */
      function make(){var o=el('button','order'),x={b:o,at:-1,no:no++,f:pick(food)};o.innerHTML='<span class="chit"><b>T-'+x.no+'</b>'+x.f+'</span><span class="bagp"><img src="'+I.bag+'" alt=""/><b>T-'+x.no+'</b></span>';o.addEventListener('click',function(){act(x);});st.append(o);L.push(x);return x;}
      function free(at){for(var i=0;i<2;i++)if(!L.some(function(x){return x.at===at&&x.slot===i;}))return i;return -1;}
      function move(x,at){var s=free(at);if(s<0)return false;x.at=at;x.slot=s;var c=I.spots[at][s];x.b.className='order at'+at;x.b.style.left=c[0]+'%';x.b.style.top=c[1]+'%';x.b.style.zIndex=String(2+s+(at===2?0:2));x.b.setAttribute('aria-label','Order T-'+x.no+', '+x.f+', '+['cooking','packed','on the way'][at]);return true;}
      function fresh(quiet){var x=make();if(!move(x,0)){x.b.remove();L.pop();return;}if(!quiet)p.print({name:'TOKEN T-'+x.no,left:'Takeaway',right:clock(),rows:[[x.f,'','2x']],fast:1});}
      function act(x){
        if(x.at===2){L.splice(L.indexOf(x),1);x.b.classList.add('gone');setTimeout(function(){x.b.remove();},600);if(free(0)>=0)fresh();return;}
        if(!move(x,x.at+1)){var y=L.filter(function(z){return z.at===x.at+1;})[0];act(y);return;}
        if(x.at===2)p.print({name:'DELIVERY T-'+x.no,left:'Rider '+pick(riders),right:clock(),rows:[[x.f,'','2x']],sums:[['Food','380'],['Delivery','30']],total:['Collect',rs(410)],fast:1});
        else if(free(0)>=0)setTimeout(function(){if(free(0)>=0)fresh(true);},700);
      }
      fresh(true);move(L[0],1);fresh(true);move(L[1],2);fresh(true);fresh();
      return {hint:'Tap an order to move it on',first:0,pace:3600,next:function(){var by=function(n){return L.filter(function(x){return x.at===n;});};act(by(2).length>1?by(2)[0]:by(1).length>1?by(1)[0]:by(0)[0]||by(1)[0]||by(2)[0]);}};
    },
    parking:function(w,p,I){
      var st=stage(w,I.a,1320/1000),cars={},h=0,S=I.at,bar=el('span','boom');st.append(bar);
      S.forEach(function(s,i){tag(st,s[0],i<4?35:65.4,'<b>'+(i<4?'A':'B')+(i%4+1)+'</b>','bay');});
      function lift(){bar.classList.add('up');setTimeout(function(){bar.classList.remove('up');},1900);}
      function pose(x,y,a){return {left:x+'%',top:y+'%',transform:'translate(-50%,-50%) rotate('+a+'deg)'};}
      function enter(i,quiet){
        var no=pick(['DL 3C ','DL 8C ','HR 26 '])+pick(['AB','CD','EF','GH'])+' '+(1000+Math.floor(Math.random()*8999)),c=el('button','auto','<img src="'+I.cars[h++%I.cars.length]+'" alt=""/>'),s=S[i],a=i<4?0:180;
        Object.assign(c.style,pose(s[0],s[1],a));c.setAttribute('aria-label','Car '+no+'. Tap to check out');c.addEventListener('click',function(){leave(i);});st.append(c);cars[i]={c:c,no:no};
        if(quiet)return;lift();
        if(!still)c.animate([pose(-8,58,90),pose(s[0]-(i<4?3:3),58,90),Object.assign({offset:.78},pose(s[0],i<4?47:66,i<4?18:162)),pose(s[0],s[1],a)],{duration:2300,easing:'cubic-bezier(.4,.05,.25,1)'});
        p.print({name:'PARKING SLIP',sub:[no],left:'Car, slot '+(i<4?'A':'B')+(i%4+1),right:clock(),note:['Keep this slip safe'],fast:1});
      }
      function leave(i){
        var x=cars[i];if(!x)return;delete cars[i];var s=S[i],a=i<4?0:180,hr=1+Math.floor(Math.random()*4),fee=20+hr*20;x.c.disabled=true;lift();
        p.print({name:'EXIT',sub:[x.no],rows:[['Parked','',hr+' h '+(5+Math.floor(Math.random()*50))+' min']],total:['To pay',rs(fee)],note:['Thank you'],fast:1});
        if(still){x.c.remove();return;}
        x.c.animate([pose(s[0],s[1],a),pose(s[0]+1,i<4?41:60,i<4?-30:210),Object.assign({offset:.45},pose(s[0]-5,41,-90+(i<4?0:360))),pose(-9,41,-90+(i<4?0:360))],{duration:2300,easing:'cubic-bezier(.45,.05,.4,1)',fill:'forwards'}).onfinish=function(){x.c.remove();};
      }
      [1,6,3].forEach(function(i){enter(i,true);});var q=[4,1,2,6,0,3,7,4,1,2,6,0,3,7],k=0;
      return {hint:'Tap a car to check it out',first:1,pace:4600,next:function(){var i=q[k++%q.length];cars[i]?leave(i):enter(i);}};
    },
    bus:function(w,p,I){
      var stops=['Delhi','Gurugram','Jaipur','Ajmer','Udaipur'],km=[0,60,380,520,890],here=0,gone_=0,s=[],st=el('div','stage road');st.style.aspectRatio='1320/800';w.append(st);
      st.innerHTML='<span class="tar" style="background-image:url('+I.road+')"></span><div class="line"><i></i></div>';var line=st.querySelector('.line'),gone=line.firstChild,dots=stops.map(function(n,i){var d=el('span','stop','<b>'+n+'</b>');d.style.left=i*25+'%';line.append(d);return d;});
      var bus=el('div','coach');bus.innerHTML='<img src="'+I.a+'" alt=""/>';st.append(bus);
      I.at.forEach(function(c,n){var b=[c[0]-6.4,c[1]-9.6,12.8,19.2],x={to:0,w:win(bus,I.b,b,'seat')};x.b=spot(bus,b,'',function(){sell(n);});s.push(x);mark(n);});
      function mark(n){s[n].w.classList.toggle('on',!!s[n].to);s[n].b.setAttribute('aria-label','Seat '+(n+1)+(s[n].to?', taken to '+stops[s[n].to]:', free'));}
      function sell(n){if(s[n].to){s[n].to=0;mark(n);return;}if(here===4)drive();var to=here+1+Math.floor(Math.random()*(4-here));s[n].to=to;mark(n);
        p.print({name:'BUS TICKET',sub:[stops[here]+' to '+stops[to]],left:'Seat '+(n+1),right:clock(),total:['Fare',rs(km[to]-km[here])],note:['Happy journey'],fast:1});}
      var tar=st.querySelector('.tar');
      /* the road always runs the same way: it goes on from where it stopped, and never back */
      function drive(){here=(here+1)%5;if(here===0)gone.style.transition='none';gone.style.width=here*25+'%';void gone.offsetWidth;gone.style.transition='';gone_+=3;tar.style.transform='translate3d('+(-gone_*50)+'cqw,0,0)';st.classList.add('go');setTimeout(function(){st.classList.remove('go');tar.style.transition='none';gone_=0;tar.style.transform='translate3d(0,0,0)';void tar.offsetWidth;tar.style.transition='';dots.forEach(function(d,i){d.classList.toggle('on',i<=here);});s.forEach(function(x,n){if(x.to&&(x.to<=here||here===0)){x.to=0;mark(n);}});},still?0:2400);}
      dots[0].classList.add('on');[2,9,17,20].forEach(function(n){s[n].to=4;mark(n);});var q=[4,11,-1,22,7,-1,13,1,-1,18,-1,-1],k=0;
      return {hint:'Tap a seat to give a ticket',first:2,pace:3800,next:function(){var n=q[k++%q.length];n<0?drive():s[n].to?sell((n+5)%24):sell(n);}};
    },
    hotel:function(w,p,I){
      var st=stage(w,I.a,1320/1000),r=[],sign=tag(st,50,97,'','count');
      I.at.forEach(function(b,i){var no=(4-Math.floor(i/4))*100+i%4+1,x={no:no,on:false,w:win(st,I.b,b)};x.b=spot(st,b,'',function(){act(x);});r.push(x);});
      function show(){sign.innerHTML='<b>'+r.filter(function(x){return x.on;}).length+'</b> of 16 rooms taken';r.forEach(function(x){x.w.classList.toggle('on',x.on);x.b.setAttribute('aria-label','Room '+x.no+(x.on?', taken':', free'));});}
      function act(x){x.on=!x.on;show();
        if(x.on)p.print({name:'ROOM '+x.no,left:'Check-in',right:clock(),rows:[['Guests','','2'],['Rent, a night','','1,200']],note:['Welcome'],fast:1});
        else{var n=1+Math.floor(Math.random()*3);p.print({name:'Your Hotel',left:'Room '+x.no,right:clock(),rows:[[n+(n>1?' nights':' night'),'',n2(1200*n)],['Food','','460']],total:['Total',rs(1200*n+460)],note:['Thank you. Come again.'],fast:1});}}
      [1,6,8,11,14].forEach(function(i){r[i].on=true;});show();var q=[3,10,6,5,12,1,0,15,8,9,3,2,14,10,5,7,12,0],k=0;
      return {hint:'Tap a window',first:2,pace:3200,next:function(){act(r[q[k++%q.length]]);}};
    },
    school:function(w,p,I){
      var st=stage(w,I.a,1320/1000),r=[],k=0,sign=tag(st,50,7,'','count');
      I.at.forEach(function(c,i){var b=[c[0]-7.6,c[1]-10.4,15.2,20.8],x={n:i+1,on:false,w:win(st,I.b,b,'seat')};x.b=spot(st,b,'',function(){act(x);});x.t=tag(st,c[0],c[1]+7.6,String(i+1),'roll');r.push(x);});
      function show(){sign.innerHTML='<b>'+r.filter(function(x){return x.on;}).length+'</b> of 24 present';r.forEach(function(x){x.w.classList.toggle('on',x.on);x.t.classList.toggle('on',x.on);x.b.setAttribute('aria-label','Roll number '+x.n+(x.on?', present':', not marked'));});}
      function act(x){x.on=!x.on;show();if(x.on&&k++%3===0)p.print({name:'FEE RECEIPT',left:'Roll number '+x.n,right:clock(),rows:[['Tuition','','800'],['Bus','','300']],total:['Paid',rs(1100)],note:['Thank you'],fast:1});}
      [0,1,2,4,5,7,8].forEach(function(i){r[i].on=true;});show();
      return {hint:'Tap a desk to mark present',first:2,pace:1700,next:function(){var off=r.filter(function(x){return !x.on&&x.n!==4&&x.n!==17;});if(off.length)act(off[0]);else{r.forEach(function(x){x.on=false;});show();}}};
    },
    dealer:function(w,p,I,box){
      var goods=JSON.parse(box.getAttribute('data-goods')),grid=el('div','goods'),got=[],form=document.querySelector('.tx-enq'),out=document.querySelector('.picked');
      goods.forEach(function(g){
        var b=el('button','good','<img src="'+g[1]+'" alt=""/>'+g[0]);b.setAttribute('aria-pressed','false');
        b.addEventListener('click',function(){var i=got.indexOf(g[0]);i<0?got.push(g[0]):got.splice(i,1);b.setAttribute('aria-pressed',String(i<0));show();});grid.append(b);
      });w.append(grid);
      function show(){
        var d={name:'I WANT TO SELL',rows:got.map(function(x){return [x,'',''];}),total:got.length?['Dealer rate','on call']:null,note:got.length?[]:['Tap what you sell'],fast:1};
        got.length<2?p.print(d):p.set(d);
        if(out)out.textContent=got.length?'You chose: '+got.join(', ')+'.':'';if(form)form.setAttribute('data-items',got.join('|'));
      }
      show();return {hint:''};
    }
  };

  function run(box){
    var make=SCENES[box.getAttribute('data-scene')];if(!make)return;
    var I=JSON.parse(box.getAttribute('data-real')||'{}');box.replaceChildren();
    var world=el('div','world'),press=el('div','tx-prn');press.setAttribute('data-printer',I.printer);if(I.model){press.setAttribute('data-model',I.model);press.classList.add('pos');}press.setAttribute('aria-hidden','true');box.append(world,press);
    var out=window.TXR.rig(press),s=make(world,out,I,box),on=false,held=false,rest=0,bar=el('div','under');world.append(bar);
    if(s.hint)bar.append(el('p','hint',s.hint));
    if(!s.next)return;
    for(var i=0;i<s.first;i++)s.next();
    if(still)return;
    var stop=el('button','hold','Pause');
    stop.addEventListener('click',function(){held=!held;stop.textContent=held?'Play':'Pause';});bar.append(stop);
    world.addEventListener('pointerdown',function(){rest=Date.now()+9000;});
    world.addEventListener('focusin',function(e){if(e.target.matches(':focus-visible'))rest=Date.now()+15000;});
    new IntersectionObserver(function(e){on=e[0].isIntersecting;},{threshold:.25}).observe(world);
    setInterval(function(){if(on&&!held&&!document.hidden&&Date.now()>rest)s.next();},s.pace||2600);
  }

  document.querySelectorAll('.scene').forEach(run);
  if(!still&&'IntersectionObserver' in window){
    var list=page.querySelectorAll('.rise');
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target);}});},{rootMargin:'0px 0px -8% 0px'});
    list.forEach(function(x){x.style.setProperty('--w',Math.min([].indexOf.call(x.parentElement.children,x),5)*60+'ms');io.observe(x);});
    document.documentElement.classList.add('txgo');
  }
})();
