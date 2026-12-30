/* The photographed TX103 with paper that behaves like paper. The sheet is a
   path-traced picture of a curled 58 mm strip; what is printed on it is drawn at
   the printer's own dots and laid along the curl, row by row. Built by real.py. */
window.TXR=(function(){
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches,FACE='"Noto Sans","Noto Sans Devanagari",Inter,Arial,sans-serif';
  var QR='8u5wu7.4jdxdt.6gs38d.6h50f1.6gj68t.4id741.8tz2pr.w0e8.6cyde3.baanl.8affzq.3n7qep.2b5h58.4x7alj.6vdzxz.1sznaq.4uki3e.2ijkmm.5dar6s.1j3pfo.3tvpx8.17di7.8u95qy.4j7wuy.6gitit.6h3e6y.6h7eed.4ieroq.8u9phm'.split('.').map(function(r){return ('0000000000000000000000000000000'+parseInt(r,36).toString(2)).slice(-29);});
  function el(t,c){var e=document.createElement(t);if(c)e.className=c;return e;}
  var DOTS=384,ROLL=464;               /* 8 dots to the millimetre, 58 mm of paper */

  /* d: {name, left, right, head:[..], rows:[[a,b,c]], sums:[[a,b]], total:[a,b], note:[..], qr} */
  function burn(d){
    var c=el('canvas'),g=c.getContext('2d',{willReadFrequently:true}),y=0,H=1500,Z=d.fast?1.32:1,D=DOTS/Z;c.width=DOTS;c.height=H;
    function font(px,w){g.font=(w||600)+' '+px+'px '+FACE;}
    function fit(t,w){while(g.measureText(t).width>w&&t.length>2)t=t.slice(0,-1);return t;}
    function mid(t,px,w,lead){font(px,w);g.textAlign='center';g.fillText(fit(t,D-6),D/2,y);y+=lead||px*1.3;}
    function rule(){for(var x=6;x<D-6;x+=9)g.fillRect(x,y+4,5,2);y+=15;}
    g.fillStyle='#fff';g.fillRect(0,0,DOTS,H);g.scale(Z,Z);g.fillStyle='#000';g.textBaseline='top';y=d.lead||30;
    var words=d.name.split(' '),line='',lines=[],px=d.name.length>30?28:d.name.length>20?34:42;font(px,800);
    words.forEach(function(w){var n=line?line+' '+w:w;if(line&&g.measureText(n).width>D-16){lines.push(line);line=w;}else line=n;});lines.push(line);
    lines.slice(0,2).forEach(function(l){mid(l,px,800,px*1.16);});y+=6;
    (d.sub||[]).forEach(function(l){mid(l,20,600);});
    if(d.left||d.right){y+=4;font(20,600);g.textAlign='left';g.fillText(d.left||'',6,y);g.textAlign='right';g.fillText(d.right||'',D-6,y);y+=29;}
    rule();
    if(d.head){font(19,700);g.textAlign='left';g.fillText(d.head[0],6,y);g.textAlign='right';if(d.head[1])g.fillText(d.head[1],D*.656,y);g.fillText(d.head[2],D-6,y);y+=27;rule();}
    (d.rows||[]).forEach(function(r){font(23,600);g.textAlign='left';g.fillText(fit(r[0],r[1]?D*.53:r[2]?D-20-g.measureText(r[2]).width:D-12),6,y);g.textAlign='right';if(r[1])g.fillText(r[1],D*.656,y);g.fillText(r[2]||'',D-6,y);y+=33;});
    if(d.rows&&d.rows.length)rule();
    (d.sums||[]).forEach(function(r){font(21,600);g.textAlign='left';g.fillText(r[0],6,y);g.textAlign='right';g.fillText(r[1],D-6,y);y+=30;});
    if(d.total){var tp=38;font(tp,800);while(tp>20&&g.measureText(d.total[0]+'  '+d.total[1]).width>D-14)font(--tp,800);g.textAlign='left';g.fillText(d.total[0],6,y);g.textAlign='right';g.fillText(d.total[1],D-6,y);y+=54;rule();}
    if(d.qr){y+=8;var q=4,x0=(D-29*q)/2;QR.forEach(function(r,i){for(var k=0;k<29;k++)if(r[k]==='1')g.fillRect(x0+k*q,y+i*q,q,q);});y+=29*q+10;mid('Scan to see TX360',18,600);}
    (d.note||[]).forEach(function(l){y+=2;mid(l,21,700);});y+=d.tail||26;
    H=Math.min(1500,Math.ceil(y*Z));
    var im=g.getImageData(0,0,DOTS,H),a=im.data,seed=9;
    for(var r=0;r<H;r++){seed=(seed*16807)%2147483647;var heat=.88+(seed%100)/900;
      for(var x=0;x<DOTS;x++){var i=(r*DOTS+x)*4,on=a[i]<150;a[i]=34;a[i+1]=32;a[i+2]=40;a[i+3]=on?255*heat*(x%61===7?.82:1):0;}}
    var out=el('canvas');out.width=DOTS;out.height=H;out.getContext('2d').putImageData(im,0,0);return out;
  }

  /* The paper. It comes off a small roll and remembers it: the free end always
     bends back into a loop, and the rest stands behind it. The sheet is worked out
     as a curve, a few dots at a time, and drawn from the far side to the near one.
     The picture of the printer is 1250 by 1140; its mouth runs from 330 to 762 at
     a height of 378, and everything here is in those units. */
  var K=432/ROLL,OX=330,OY=378,UP=960,RIGHT=150,STEP=3;
  /* where "across", "away" and "up" go in the picture, for one dot of paper */
  var GEO={w:[K,0],d:[.56*K,-.50*K],h:[.03*K,-.80*K],lean:1.40,wide:ROLL,dots:DOTS,v:[.848,.530]};
  /* the way the paper takes: up from the slot, over in a wide bend, down behind the printer, and a small wave where it folds.
     Each part is a length and how fast it turns, both for a paper one unit wide. */
  function way(tall){
    var up=Math.max(.34,tall/ROLL-.30),over=.38;
    return [[up,-.10/up],[over*2.62,-1/over],[.30,-.12],[.2665,1/.13],[.3875,-4],[.16,-.3]];
  }
  function far(path){return path.reduce(function(t,q){return t+q[0];},0)*ROLL;}
  function turn(path,s){for(var i=0;i<path.length;i++){if(s<path[i][0])return path[i][1];s-=path[i][0];}return path[path.length-1][1];}
  function curve(L,sway,G){
    var n=Math.max(2,Math.ceil(L/STEP)),ds=L/n,th=G.lean+sway*.05,d=0,h=0,p=[{x:0,y:0,t:th,s:0,z:0}];
    for(var i=1;i<=n;i++){
      var s=(i-.5)*ds/G.wide,k=0;for(var j=-3;j<=3;j++)k+=turn(G.path,Math.max(0,s+j*.013));
      th+=k/7/G.wide*(1+sway*.10)*ds;d+=Math.cos(th)*ds;h+=Math.sin(th)*ds;
      p.push({x:d*G.d[0]+h*G.h[0],y:d*G.d[1]+h*G.h[1],t:th,s:i*ds,z:d*G.v[0]-h*G.v[1]});
    }
    return p;
  }
  function tone(v,c){return 'rgb('+Math.round(c[0]*v)+','+Math.round(c[1]*v)+','+Math.round(c[2]*v)+')';}
  /* one sheet of paper, its foot at ox, oy */
  function sheet(g,u,ox,oy,ink,long,sway,G){
    var unit=Math.hypot(G.w[0],G.w[1]),tw=Math.round(G.dots*unit*u),big=ink.big,edge=(G.wide-G.dots)/2;
    if(!big||big.width!==tw){big=ink.big=el('canvas');big.width=tw;big.height=Math.round(ink.height*tw/G.dots);var b=big.getContext('2d');b.imageSmoothingQuality='high';b.drawImage(ink,0,0,big.width,big.height);}
    var per=tw/G.dots,P=curve(long,sway,G),n=P.length-1,X=function(p){return ox+p.x*u;},Y=function(p){return oy+p.y*u;},wx=G.wide*G.w[0]*u,wy=G.wide*G.w[1]*u,ax=G.w[0]/unit,ay=G.w[1]/unit;
    var order=[],inks=[];for(var i=0;i<n;i++)order.push(i);order.sort(function(a,b){return P[b].z-P[a].z;});
    g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    order.forEach(function(i){
      var a=P[i],c=P[i+1],t=(a.t+c.t)/2,front=Math.sin(t)*G.v[0]+Math.cos(t)*G.v[1]>0,x0=X(a),y0=Y(a),vx=X(c)-x0,vy=Y(c)-y0,len=Math.hypot(vx,vy)||1,ex=vx/len*.9,ey=vy/len*.9;
      var lam=Math.sin(t)*.42+Math.cos(t)*.80,root=1-.42*Math.exp(-a.s/9)-.10*Math.exp(-a.s/60);
      g.setTransform(1,0,0,1,0,0);g.beginPath();g.moveTo(x0-ex,y0-ey);g.lineTo(x0+vx+ex,y0+vy+ey);g.lineTo(x0+vx+ex+wx,y0+vy+ey+wy);g.lineTo(x0-ex+wx,y0-ey+wy);g.closePath();
      if(front){
        var v=(.845+.155*Math.max(0,Math.min(1,lam*1.12)))*root,q=g.createLinearGradient(x0,y0,x0+wx,y0+wy);
        q.addColorStop(0,tone(v*.965,[251,251,250]));q.addColorStop(.12,tone(v,[251,251,250]));q.addColorStop(.7,tone(v,[251,251,250]));q.addColorStop(1,tone(v*.95,[249,250,252]));g.fillStyle=q;g.fill();
        inks.push([i,x0,y0,vx,vy]);
      }else{                                             /* the back of the paper, seen into the loop */
        var deep=.70+.17*Math.max(0,-lam)+.05*Math.max(0,lam),o=g.createLinearGradient(x0,y0,x0+wx,y0+wy);
        o.addColorStop(0,tone(deep*.80,[236,239,247]));o.addColorStop(.6,tone(deep*.93,[240,242,249]));o.addColorStop(1,tone(Math.min(1,deep*1.08),[246,247,251]));g.fillStyle=o;g.fill();
      }
    });
    inks.forEach(function(q){
      var a=P[q[0]],c=P[q[0]+1],x0=q[1],y0=q[2],vx=q[3],vy=q[4];
      var top=(long-c.s-G.loop)*per,rows=(c.s-a.s)*per;
      if(top+rows>0&&top<big.height){
        var sy=Math.max(0,top),sb=Math.min(big.height,top+rows),f0=(sy-top)/rows,f1=(sb-top)/rows,px=x0+vx*(1-f0)+edge*G.w[0]*u,py=y0+vy*(1-f0)+edge*G.w[1]*u,hh=sb-sy;
        if(hh>.01){g.setTransform(ax,ay,-vx*(f1-f0)/hh,-vy*(f1-f0)/hh,px,py);g.drawImage(big,0,sy,tw,hh,0,0,tw,hh);}
      }
    });
    /* the cut edge catches the light all the way round */
    g.setTransform(1,0,0,1,0,0);g.lineJoin='round';g.lineCap='butt';
    for(var i=0;i<n;i++){var a=P[i],c=P[i+1],t=(a.t+c.t)/2;if(Math.sin(t)*G.v[0]+Math.cos(t)*G.v[1]>.25&&a.s<long-G.loop*.7)continue;g.beginPath();g.moveTo(X(a)+wx,Y(a)+wy);g.lineTo(X(c)+wx,Y(c)+wy);g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=Math.max(1,1.7*unit*u);g.stroke();}
    P.wx=wx;P.wy=wy;P.ox=ox;P.oy=oy;return P;
  }
  function rig(box){
    var r=el('div','rig'),lid=el('img','prn'),sh=el('canvas','cast'),hang=el('div','hang'),cv=el('canvas','sheet');
    lid.src=box.getAttribute('data-printer');lid.alt='Portable bill printer TX103';lid.width=1000;lid.height=912;
    hang.append(cv);r.append(lid,sh,hang);box.replaceChildren(r);
    var ink=null,long=0,run=0,job=0,wait=null,busy=false;
    function paint(sway){
      var w=r.clientWidth;if(!w||!ink)return;
      var fine=Math.max(1.5,Math.min(3,(window.devicePixelRatio||1)*1.5)),u=w/1250*fine,W=Math.round((1250+RIGHT)*u),H=Math.round((UP+400)*u);
      if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
      var g=cv.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
      if(long<4){shade(null,u);return;}
      var P=sheet(g,u,OX*u,(OY+UP)*u,ink,long,sway||0,GEO);
      shade(P,u);
    }
    /* its shadow on the lid of the printer */
    function shade(P,u){
      if(sh.width!==cv.width||sh.height!==cv.height){sh.width=cv.width;sh.height=cv.height;}
      var g=sh.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,sh.width,sh.height);if(!P)return;
      var far=sh.width*2;
      [[34,20,26,.40],[12,8,10,.45]].forEach(function(q){
        g.save();g.shadowColor='rgba(0,0,0,'+q[3]+')';g.shadowBlur=q[2]*u;g.shadowOffsetX=far+q[0]*u;g.shadowOffsetY=q[1]*u;g.fillStyle='#000';g.beginPath();
        P.forEach(function(p,i){g[i?'lineTo':'moveTo'](P.ox+p.x*u-far,P.oy+p.y*u);});for(var i=P.length-1;i>=0;i--)g.lineTo(P.ox+P[i].x*u+P.wx-far,P.oy+P[i].y*u);g.closePath();g.fill();g.restore();
      });
    }
    function size(){GEO.path=way(ink.height);var all=far(GEO.path);GEO.loop=all-ink.height;return all;}
    function set(d){wait=null;ink=burn(d);long=size();paint();}
    function print(d){
      wait=null;cancelAnimationFrame(run);var me=++job;
      if(still){set(d);return Promise.resolve();}
      function go(){
        if(me!==job)return;
        ink=burn(d);var all=size(),LINE=24,each=d.fast?20:30,t0=0,n=Math.ceil(all/LINE);long=0;paint();lid.classList.add('work');box.classList.add('busy');busy=true;
        return new Promise(function(done){(function tick(t){
          if(me!==job)return done();if(!t0)t0=t||.001;var k=(t-t0)/each,r=Math.floor(k),f=Math.min(1,(k-r)*1.6);long=Math.min(all,(r+f*f*(3-2*f))*LINE);
          if(r<n){paint(Math.sin(t/90)*.10);run=requestAnimationFrame(tick);return;}
          long=all;lid.classList.remove('work');box.classList.remove('busy');busy=false;if(wait)set(wait);
          var s0=t;(function rest(q){if(me!==job)return;var p=(q-s0)/1500;paint(p<1?Math.exp(-p*4.2)*Math.cos(p*17)*.9:0);if(p<1)run=requestAnimationFrame(rest);})(t);done();
        })(performance.now());});
      }
      if(long>40&&hang.animate)return new Promise(function(done){hang.animate([{transform:'none',opacity:1},{transform:'translate(6%,-10%) rotate(7deg)',opacity:0}],{duration:240,easing:'cubic-bezier(.5,0,.9,.5)'}).onfinish=function(){done(go());};});
      return Promise.resolve(go());
    }
    addEventListener('resize',function(){paint();});
    return {print:print,set:function(d){if(busy)wait=d;else set(d);},get busy(){return busy;},el:r};
  }
  return {rig:rig,still:still,sheet:sheet,burn:burn};
})();
