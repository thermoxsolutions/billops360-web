/* The working scenes on the business pages and the dealer page. A scene plays by
   itself while it is on screen, and the visitor can tap it. */
(function(){
  if(window.self!==window.top)return;
  var page=document.querySelector('.txp');if(!page)return;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches;

  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!==undefined)e.innerHTML=html;if(tag==='button')e.type='button';return e;}
  function rs(n){return '\u20b9'+n.toLocaleString('en-IN');}
  function row(a,b,c){return '<i'+(c?' class="'+c+'"':'')+'><span>'+a+'</span><span>'+(b===undefined?'':b)+'</span></i>';}
  function pick(a){return a[Math.floor(Math.random()*a.length)];}
  function clock(){return new Date().toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}).toUpperCase();}

  function printer(box){
    var press=el('div','press'),feed=el('div','feed'),mouth=el('div','mouth');
    press.setAttribute('aria-hidden','true');press.append(feed,mouth);box.append(press);
    var slip=null,timer=0;
    function busy(ms){mouth.classList.add('busy');clearTimeout(timer);timer=setTimeout(function(){mouth.classList.remove('busy');},ms);}
    return {
      print:function(html){
        var next=el('div','slip',html);
        feed.replaceChildren(next);slip=next;
        if(!still&&next.animate){next.animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:950,easing:'steps(30,end)'});busy(950);}
      },
      add:function(html,sum){
        if(!slip||!slip.querySelector('.sum'))return;
        var was=slip.offsetHeight,s=slip.querySelector('.sum');
        s.insertAdjacentHTML('beforebegin',html);s.lastChild.textContent=sum;
        var by=slip.offsetHeight-was;
        if(!still&&by>0&&slip.animate){slip.animate([{transform:'translateY('+by+'px)'},{transform:'none'}],{duration:360,easing:'steps(9,end)'});busy(380);}
      }
    };
  }

  /* Each scene builds its world and gives back what to do next when nobody is tapping. */
  var SCENES={
    restaurant:function(w,p){
      var dishes=[['Paneer tikka',240],['Butter naan',45],['Dal fry',160],['Veg biryani',190],['Jeera rice',130],['Masala papad',40]];
      var words=['Free','KOT sent','Bill printed'],floor=el('div','floor'),t=[];
      for(var i=0;i<6;i++)(function(n){
        var b=el('button','tbl');t.push({b:b,s:0,o:[]});
        b.addEventListener('click',function(){act(n);});floor.append(b);show(n);
      })(i);
      function show(n){var x=t[n];x.b.className='tbl s'+x.s;x.b.innerHTML='T'+(n+1)+'<span>'+words[x.s]+'</span>';x.b.setAttribute('aria-label','Table '+(n+1)+', '+words[x.s]);}
      function act(n){
        var x=t[n];x.s=(x.s+1)%3;
        if(x.s===1){
          var a=Math.floor(Math.random()*6);x.o=[0,1,2].map(function(k){return {d:dishes[(a+k*2+(k>2?1:0))%6],q:1+Math.floor(Math.random()*3)};});
          if(x.o[0].d===x.o[2].d)x.o.pop();
          p.print('<b>Kitchen, table '+(n+1)+'</b>'+x.o.map(function(o){return row(o.d[0],'x '+o.q);}).join(''));
        }else if(x.s===2){
          var sum=0;p.print('<b>Bill, table '+(n+1)+'</b>'+x.o.map(function(o){sum+=o.d[1]*o.q;return row(o.q+' '+o.d[0],o.d[1]*o.q);}).join('')+row('Total',rs(sum),'sum'));
        }
        show(n);
      }
      w.append(floor);var q=[1,4,1,2,4,1,5,2,4,0,5,2,0,3,5,0,3,3],k=0;
      return {hint:'Tap a table',first:2,next:function(){act(q[k++%q.length]);}};
    },
    shop:function(w,p){
      var goods=[['Atta','5 kg',245,'#a2511b'],['Tea','250 g',120,'#1d6b3a'],['Soap','4 bars',152,'#b3246b'],['Oil','1 litre',165,'#b45309'],['Biscuits','200 g',30,'#7a1f1f'],['Rice','5 kg',480,'#1f4e8c']];
      var shelf=el('div','shelf'),sum=0,n=0,b=[];
      goods.forEach(function(g,i){
        var e=el('button','pack',g[0]+'<em>'+g[1]+', '+rs(g[2])+'</em>');e.style.setProperty('--c',g[3]);
        e.setAttribute('aria-label','Scan '+g[0]+' '+g[1]);e.addEventListener('click',function(){act(i);});b.push(e);shelf.append(e);
      });
      function act(i){
        var g=goods[i],e=b[i];e.classList.remove('hit');void e.offsetWidth;e.classList.add('hit');
        if(n>=5){n=0;sum=0;}
        sum+=g[2];n++;
        if(n===1)p.print('<b>Your shop</b>'+row(g[0]+' '+g[1],g[2])+row('Total',rs(sum),'sum'));
        else p.add(row(g[0]+' '+g[1],g[2]),rs(sum));
      }
      w.append(shelf);var q=[0,4,1,3,2,5],k=0;
      return {hint:'Tap an item to scan it',first:3,pace:1600,next:function(){act(q[k++%q.length]);}};
    },
    takeaway:function(w,p){
      var names=['Cooking','Packed','On the way'],food=['Veg biryani','Paneer roll','Masala dosa','Chole kulche','Thali'],riders=['Anil','Ravi','Sunil'];
      var lanes=el('div','lanes'),col=[],bags=[],no=14;
      names.forEach(function(n){var l=el('div','lane','<h4>'+n+'</h4>');col.push(l);lanes.append(l);});w.append(lanes);
      function make(at){
        var b=el('button','bag'),x={b:b,at:at,no:no++,f:pick(food)};
        b.innerHTML='T-'+x.no+'<span>'+x.f+'</span>';b.addEventListener('click',function(){act(x);});
        bags.push(x);col[at].append(b);label(x);return x;
      }
      function label(x){x.b.setAttribute('aria-label','Order T-'+x.no+', '+x.f+', '+(names[x.at]||'delivered'));}
      function fresh(){
        var x=make(0);if(!still&&x.b.animate)x.b.animate([{transform:'scale(.6)',opacity:0},{transform:'none',opacity:1}],{duration:260});
        p.print('<b>Token T-'+x.no+'</b>'+row(x.f,'x 2')+row('Time',clock()));
      }
      function act(x){
        if(x.at===2){bags.splice(bags.indexOf(x),1);x.b.remove();fresh();return;}
        var a=x.b.getBoundingClientRect();x.at++;col[x.at].append(x.b);label(x);
        var z=x.b.getBoundingClientRect();
        if(!still&&x.b.animate)x.b.animate([{transform:'translate('+(a.left-z.left)+'px,'+(a.top-z.top)+'px)'},{transform:'none'}],{duration:680,easing:'cubic-bezier(.3,.9,.3,1)'});
        if(x.at===2)p.print('<b>Delivery T-'+x.no+'</b>'+row('Rider',pick(riders))+row('Food',380)+row('Delivery',30)+row('To collect',rs(410),'sum'));
      }
      make(2);make(1);make(0);make(0);
      return {hint:'Tap a bag to move it on',first:1,next:function(){
        var one=bags.filter(function(x){return x.at===2;})[0],two=bags.filter(function(x){return x.at===1;})[0],zero=bags.filter(function(x){return x.at===0;})[0];
        var count=function(n){return bags.filter(function(x){return x.at===n;}).length;};
        act(count(2)>1?one:count(1)>1?two:zero||two||one);
      }};
    },
    parking:function(w,p){
      var lot=el('div','lot','<span class="way"></span><span class="gate"></span>'),gate=lot.querySelector('.gate'),slots=[],cars={},hues=['#e5484d','#f2f2f2','#3b82f6','#f59e0b','#9aa3ad','#22a06b'],h=0;
      for(var i=0;i<8;i++){var s=el('span','slot '+(i<4?'up':'dn'),(i<4?'A':'B')+(i%4+1));s.style.left=(16+(i%4)*21)+'%';slots.push(s);lot.append(s);}
      w.append(lot);
      function spot(i){var s=slots[i],c=innerWidth<=640?[42,74]:[52,88];return {x:s.offsetLeft+(s.offsetWidth-c[0])/2,y:s.offsetTop+(s.offsetHeight-c[1])/2,mid:(lot.offsetHeight-c[1])/2,t:i<4?0:180};}
      function lift(){gate.classList.add('open');setTimeout(function(){gate.classList.remove('open');},1300);}
      function at(c,i){var m=spot(i);c.style.transform='translate('+m.x+'px,'+m.y+'px) rotate('+m.t+'deg)';}
      function enter(i,quiet){
        var no='JH 01 '+pick(['AB','CD','EF','GH'])+' '+(1000+Math.floor(Math.random()*8999)),c=el('button','car'),m=spot(i);
        c.style.setProperty('--c',hues[h++%hues.length]);c.setAttribute('aria-label','Car '+no+' in slot '+slots[i].textContent+'. Tap to check out');
        c.addEventListener('click',function(){leave(i);});lot.append(c);cars[i]={c:c,no:no};at(c,i);
        if(quiet)return;lift();
        if(!still&&c.animate)c.animate([{transform:'translate(-90px,'+m.mid+'px) rotate(90deg)'},{transform:'translate('+m.x+'px,'+m.mid+'px) rotate(90deg)',offset:.62},{transform:'translate('+m.x+'px,'+m.y+'px) rotate('+m.t+'deg)'}],{duration:1500,easing:'cubic-bezier(.45,.05,.3,1)'});
        p.print('<b>Parking slip</b>'+row(no)+row('Car, slot '+slots[i].textContent)+row('In',clock()));
      }
      function leave(i){
        var x=cars[i];if(!x)return;delete cars[i];var m=spot(i),hr=1+Math.floor(Math.random()*4);x.c.disabled=true;
        p.print('<b>Exit</b>'+row(x.no)+row('Parked',hr+' h '+(5+Math.floor(Math.random()*50))+' min')+row('To pay',rs(20+hr*20),'sum'));lift();
        if(still||!x.c.animate){x.c.remove();return;}
        x.c.animate([{transform:'translate('+m.x+'px,'+m.y+'px) rotate('+m.t+'deg)'},{transform:'translate('+m.x+'px,'+m.mid+'px) rotate(270deg)',offset:.4},{transform:'translate(-90px,'+m.mid+'px) rotate(270deg)'}],{duration:1400,easing:'cubic-bezier(.45,.05,.3,1)',fill:'forwards'}).onfinish=function(){x.c.remove();};
      }
      [1,6,3].forEach(function(i){enter(i,true);});
      addEventListener('resize',function(){Object.keys(cars).forEach(function(i){at(cars[i].c,+i);});});
      var q=[4,1,2,6,0,3,7,4,1,2,6,0,3,7],k=0;
      return {hint:'Tap a car to check it out',first:1,pace:3000,next:function(){var i=q[k++%q.length];cars[i]?leave(i):enter(i);}};
    },
    bus:function(w,p){
      var stops=['Ranchi','Kuru','Latehar','Palamu','Garhwa'],fare=60,line=el('div','line'),coach=el('span','coach'),seats=el('div','seats'),here=0,dots=[],s=[];
      stops.forEach(function(n,i){var d=el('span','stop','<span>'+n+'</span>');d.style.left=i*25+'%';dots.push(d);line.append(d);});line.append(coach);
      for(var i=0;i<24;i++)(function(n){var b=el('button','seat',n+1);s.push({b:b,to:0});b.addEventListener('click',function(){sell(n);});seats.append(b);mark(n);})(i);
      w.append(line,seats);
      function mark(n){var x=s[n];x.b.classList.toggle('got',!!x.to);x.b.setAttribute('aria-label','Seat '+(n+1)+(x.to?', taken to '+stops[x.to]:', free'));}
      function sell(n){
        if(s[n].to){s[n].to=0;mark(n);return;}
        if(here===4)drive();
        var to=here+1+Math.floor(Math.random()*(4-here));s[n].to=to;mark(n);
        p.print('<b>Bus ticket</b>'+row(stops[here]+' to '+stops[to])+row('Seat',n+1)+row('Fare',rs((to-here)*fare),'sum'));
      }
      function drive(){
        here=(here+1)%5;coach.style.left=here*25+'%';dots.forEach(function(d,i){d.classList.toggle('on',i<=here);});
        s.forEach(function(x,n){if(x.to&&(x.to<=here||here===0)){x.to=0;mark(n);}});
      }
      dots[0].classList.add('on');[2,9,17].forEach(function(n){s[n].to=4;mark(n);});
      var q=[4,11,-1,20,7,-1,13,1,-1,22,-1,-1],k=0;
      return {hint:'Tap a seat to give a ticket',first:2,next:function(){var n=q[k++%q.length];n<0?drive():s[n].to?sell((n+5)%24):sell(n);}};
    },
    hotel:function(w,p){
      var house=el('div','house','<p></p>'),sign=house.firstChild,wins=el('div','wins'),r=[];
      [4,3,2,1].forEach(function(f){for(var i=1;i<=4;i++)(function(no){var b=el('button','win',no),x={b:b,no:no,on:false};r.push(x);b.addEventListener('click',function(){act(x);});wins.append(b);})(f*100+i);});
      house.append(wins,el('div','door'));w.append(house);
      function show(){var n=r.filter(function(x){return x.on;}).length;sign.textContent=n+' of 16 rooms taken';r.forEach(function(x){x.b.classList.toggle('lit',x.on);x.b.setAttribute('aria-label','Room '+x.no+(x.on?', taken':', free'));});}
      function act(x){
        x.on=!x.on;show();
        if(x.on)p.print('<b>Room '+x.no+'</b>'+row('Check-in',clock())+row('Guests',2));
        else{var n=1+Math.floor(Math.random()*3);p.print('<b>Bill, room '+x.no+'</b>'+row(n+(n>1?' nights':' night'),1200*n)+row('Food',460)+row('Total',rs(1200*n+460),'sum'));}
      }
      [1,6,8,14].forEach(function(i){r[i].on=true;});show();
      var q=[3,10,6,5,12,1,0,15,8,9,3,2,14,10,5,7,12,0],k=0;
      return {hint:'Tap a room',first:2,next:function(){act(r[q[k++%q.length]]);}};
    },
    school:function(w,p){
      var board=el('div','board','<p></p>'),say=board.firstChild,rolls=el('div','rolls'),r=[],k=0;
      for(var i=1;i<=24;i++)(function(n){var b=el('button','roll',n+'<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 22l9 9L33 10"/></svg>'),x={b:b,n:n,on:false};r.push(x);b.addEventListener('click',function(){act(x);});rolls.append(b);})(i);
      board.append(rolls);w.append(board);
      function show(){say.textContent='Present today: '+r.filter(function(x){return x.on;}).length+' of 24';r.forEach(function(x){x.b.classList.toggle('here',x.on);x.b.setAttribute('aria-label','Roll number '+x.n+(x.on?', present':', not marked'));});}
      function act(x){x.on=!x.on;show();if(x.on&&k++%3===0)p.print('<b>Fee receipt</b>'+row('Roll number',x.n)+row('Tuition',800)+row('Bus',300)+row('Paid',rs(1100),'sum'));}
      [0,1,2,4,5].forEach(function(i){r[i].on=true;});show();
      return {hint:'Tap a roll number',first:3,pace:1400,next:function(){
        var off=r.filter(function(x){return !x.on&&x.n!==4&&x.n!==17;});
        if(off.length)act(off[0]);else{r.forEach(function(x){x.on=false;});show();}
      }};
    },
    dealer:function(w,p,box){
      var goods=JSON.parse(box.getAttribute('data-goods')),grid=el('div','goods'),got=[],form=document.querySelector('.tx-enq'),out=document.querySelector('.picked');
      goods.forEach(function(g){
        var b=el('button','good','<img src="'+g[1]+'" alt=""/>'+g[0]);b.setAttribute('aria-pressed','false');
        b.addEventListener('click',function(){
          var i=got.indexOf(g[0]);i<0?got.push(g[0]):got.splice(i,1);b.setAttribute('aria-pressed',String(i<0));show();
        });grid.append(b);
      });w.append(grid);
      function show(){
        p.print('<b>I want to sell</b>'+(got.length?got.map(function(x){return row(x);}).join('')+row('Rate','On call','sum'):row('Tap what you sell')));
        if(out)out.textContent=got.length?'You chose: '+got.join(', ')+'.':'';
        if(form)form.setAttribute('data-items',got.join('|'));
      }
      show();return {hint:'Tap what you want to sell'};
    }
  };

  function run(box){
    var make=SCENES[box.getAttribute('data-scene')];if(!make)return;
    box.replaceChildren();
    var world=el('div','world');box.append(world);
    var s=make(world,printer(box),box),on=false,held=false,rest=0;
    world.append(el('p','hint',s.hint));
    if(!s.next)return;
    for(var i=0;i<s.first;i++)s.next();
    if(still)return;
    var stop=el('button','hold','Pause');
    stop.addEventListener('click',function(){held=!held;stop.textContent=held?'Play':'Pause';});world.append(stop);
    world.addEventListener('pointerdown',function(){rest=Date.now()+7000;});
    world.addEventListener('focusin',function(e){if(e.target.matches(':focus-visible'))rest=Date.now()+15000;});
    new IntersectionObserver(function(e){on=e[0].isIntersecting;},{threshold:.25}).observe(box);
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
