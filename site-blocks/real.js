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
     Each printer is a photograph: its size, the left end of its slot, and where
     "across", "away" and "up" go in that photograph for one dot of paper. */
  var UP=960,BELOW=22;
  function geo(k,w,d,h){var m=function(v){return [v[0]*k,v[1]*k];};return {w:m(w),d:m(d),h:m(h),wide:ROLL,dots:DOTS,v:[.848,.530]};}
  var MODEL={
    tx103:{W:1250,H:1140,x:328,y:371,right:150,geo:geo(432/ROLL,[1,.004],[.33,-.67],[.07,-.86]),alt:'Portable bill printer TX103'},
    tx501:{W:1000,H:1423,x:470,y:322,right:60,geo:geo(292/ROLL,[1,.0175],[.50,-.40],[-.17,-.93]),alt:'Handheld POS TX501'},
    tx101:{W:2276,H:2380,x:566,y:712,right:0,below:215,big:1.7,geo:Object.assign(geo(640/ROLL,[.462,.294],[1,-.43],[-.10,-.90]),{v:[.614,.789]}),alt:'3 inch counter printer TX101'}};
  /* The paper is a chain of short pieces. It has weight, it does not stretch, it resists a sharp bend, it remembers the
     roll it was wound on, and it lies down on the printer. Feeding it out line by line does the rest: it rises, leans,
     falls over behind and folds into waves. Lengths are in dots. */
  var BIT=13,GRAV=.05,FLOOR=6;
  /* where it comes to rest: up from the slot, over in a wide bend, down behind, and a wave where it folds.
     Each part is a length and how fast it turns, for a paper one unit wide. */
  function way(tall){
    var up=Math.max(.34,tall/ROLL-.30),q=[[up,-.10/up],[.92,-2.85],[.24,-.12],[.22,7.6],[.26,-4]],all=0,i,k,s,th=1.40,d=0,h=0,o={d:[0],h:[0]},n;
    for(i=0;i<q.length;i++)all+=q[i][0];n=Math.round(all*ROLL/BIT);
    for(k=0;k<n*4;k++){
      var t=0,g;for(i=-3;i<=3;i++){s=Math.max(0,(k+.5)*BIT/4/ROLL+i*.013);for(g=0;g<q.length-1&&s>=q[g][0];g++)s-=q[g][0];t+=q[g][1];}
      th+=t/7*BIT/4/ROLL;d+=Math.cos(th)*BIT/4;h+=Math.sin(th)*BIT/4;if(k%4===3){o.d.push(d);o.h.push(h);}
    }
    o.long=n*BIT;return o;
  }
  function strip(rest){return {d:[0,0],h:[0,BIT],pd:[0,0],ph:[0,BIT],out:BIT,tick:0,rest:rest,pull:0,air:1};}
  function feed(c,len){
    while(c.out<len){
      var step=Math.min(len-c.out,4);c.out+=step;
      /* the first piece grows at the slot; when it is long enough another begins */
      var dx=c.d[1]-c.d[0],dy=c.h[1]-c.h[0],l=Math.hypot(dx,dy)||1,ux=.16,uy=.987;
      for(var i=1;i<c.d.length;i++){var f=Math.max(0,1-i/26);c.d[i]+=ux*step*f;c.h[i]+=uy*step*f;}
      if(l+step>=BIT*1.9){c.d.splice(1,0,ux*(l+step-BIT));c.h.splice(1,0,uy*(l+step-BIT));c.pd.splice(1,0,c.d[1]-ux*step);c.ph.splice(1,0,c.h[1]-uy*step);}
      move(c);
    }
  }
  function move(c){
    var d=c.d,h=c.h,n=d.length,i,k;c.tick++;
    for(i=1;i<n;i++){
      var vd=(d[i]-c.pd[i])*.982,vh=(h[i]-c.ph[i])*.982,m=Math.hypot(vd,vh);if(m>9){vd*=9/m;vh*=9/m;}
      c.pd[i]=d[i];c.ph[i]=h[i];d[i]+=vd;h[i]+=vh-GRAV*(1-c.pull*20);
      /* a wave runs up the free part while the head pushes line after line */
      var loose=Math.min(1,i/30),puff=Math.sin(c.tick*.11-i*.21)*.075*loose*c.air;d[i]+=puff;h[i]+=puff*.45;
      if(c.rest&&c.pull&&i<c.rest.d.length){d[i]+=(c.rest.d[i]-d[i])*c.pull;h[i]+=(c.rest.h[i]-h[i])*c.pull;}
    }
    var first=c.out-(n-2)*BIT;
    for(k=0;k<26;k++){
      d[0]=0;h[0]=0;
      /* the slot holds the foot of the paper upright */
      d[1]+=(.16*first-d[1])*.8;h[1]+=(.987*first-h[1])*.8;
      for(i=1;i<n-1;i++){                               /* stiffness: each joint wants the gentle curl of the roll */
        var ax=d[i]-d[i-1],ay=h[i]-h[i-1],bx=d[i+1]-d[i],by=h[i+1]-h[i],w=BIT*(.040+.018*Math.sin(i*.33))*(1-c.pull*20),mx=(d[i-1]+d[i+1])/2,my=(h[i-1]+h[i+1])/2,tx=d[i+1]-d[i-1],ty=h[i+1]-h[i-1],tl=Math.hypot(tx,ty)||1;
        /* a piece bent by its own curl stands off the line between its neighbours, away from the printer's front */
        var ox=mx-ty/tl*w*.5,oy=my+tx/tl*w*.5,ex=(ox-d[i])*.30,ey=(oy-h[i])*.30;
        d[i]+=ex;h[i]+=ey;d[i-1]-=ex*.5;h[i-1]-=ey*.5;d[i+1]-=ex*.5;h[i+1]-=ey*.5;
      }
      for(i=0;i<n-1;i++){
        var lx=d[i+1]-d[i],ly=h[i+1]-h[i],len=Math.hypot(lx,ly)||.001,want=i?BIT:first,g=(len-want)/len,p=i?.5:0;
        d[i]+=lx*g*p;h[i]+=ly*g*p;d[i+1]-=lx*g*(1-p);h[i+1]-=ly*g*(1-p);
      }
      for(i=2;i<n;i++){
        if(h[i]<FLOOR&&d[i]>4){h[i]=FLOOR;c.pd[i]=d[i]-(d[i]-c.pd[i])*.35;}
        if(d[i]<-30)d[i]=-30;
      }
    }
  }
  function still_(c){var m=0;for(var i=1;i<c.d.length;i++)m=Math.max(m,Math.abs(c.d[i]-c.pd[i])+Math.abs(c.h[i]-c.ph[i]));return m<.012;}
  /* the chain as a smooth line of points for drawing */
  function line(c,G){
    var n=c.d.length,p=[],s=0,last=null;
    for(var i=0;i<n-1;i++)for(var j=0;j<(i===n-2?5:4);j++){
      var t=j/4,a=Math.max(0,i-1),e=Math.min(n-1,i+2),f=function(v){var A=v[a],B=v[i],C=v[i+1],D=v[e];return .5*(2*B+(C-A)*t+(2*A-5*B+4*C-D)*t*t+(3*B-A-3*C+D)*t*t*t);};
      var d=f(c.d),h=f(c.h);if(last)s+=Math.hypot(d-last[0],h-last[1]);last=[d,h];
      p.push({x:d*G.d[0]+h*G.h[0],y:d*G.d[1]+h*G.h[1],s:s,z:d*G.v[0]-h*G.v[1],d:d,h:h});
    }
    for(i=0;i<p.length;i++){var u=p[Math.max(0,i-1)],w=p[Math.min(p.length-1,i+1)];p[i].t=Math.atan2(w.h-u.h,w.d-u.d);}
    return p;
  }
  function tone(v,c){return 'rgb('+Math.round(c[0]*v)+','+Math.round(c[1]*v)+','+Math.round(c[2]*v)+')';}
  /* one sheet of paper, its foot at ox, oy */
  function sheet(g,u,ox,oy,ink,long,chain,G){
    var unit=Math.hypot(G.w[0],G.w[1]),tw=Math.round(G.dots*unit*u),big=ink.big,edge=(G.wide-G.dots)/2;
    if(!big||big.width!==tw){big=ink.big=el('canvas');big.width=tw;big.height=Math.round(ink.height*tw/G.dots);var b=big.getContext('2d');b.imageSmoothingQuality='high';b.drawImage(ink,0,0,big.width,big.height);}
    var per=tw/G.dots,P=line(chain,G),n=P.length-1,X=function(p){return ox+p.x*u;},Y=function(p){return oy+p.y*u;},wx=G.wide*G.w[0]*u,wy=G.wide*G.w[1]*u,ax=G.w[0]/unit,ay=G.w[1]/unit;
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
    var M=MODEL[box.getAttribute('data-model')]||MODEL.tx103,GEO=Object.assign({},M.geo),LOW=M.below||BELOW;     /* how far the slot runs down the picture */
    var r=el('div','rig'),lid=el('img','prn'),sh=el('canvas','cast'),hang=el('div','hang'),cv=el('canvas','sheet');
    lid.src=box.getAttribute('data-printer');lid.alt=M.alt;lid.width=1000;lid.height=Math.round(1000*M.H/M.W);lid.onload=function(){if(!busy)paint();};
    [sh,hang].forEach(function(e){e.style.width=100*(M.W+M.right)/M.W+'%';e.style.aspectRatio=(M.W+M.right)+'/'+(UP+LOW+M.y);e.style.bottom=100*(1-(M.y+LOW)/M.H)+'%';});
    /* the shadow keeps the shape of the picture, so it stays on the machine */
    if(M!==MODEL.tx103){sh.style.height='auto';sh.style.clipPath='none';sh.style.webkitMask=sh.style.mask='none';}
    hang.append(cv);r.append(lid,sh,hang);box.replaceChildren(r);
    var ink=null,long=0,run=0,job=0,wait=null,busy=false,chain=null;
    function paint(){
      var w=r.clientWidth;if(!w||!ink)return;
      var fine=Math.max(1.5,Math.min(3,(window.devicePixelRatio||1)*1.5)),u=w/M.W*fine,W=Math.round((M.W+M.right)*u),H=Math.round((UP+LOW+M.y)*u);
      if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
      var g=cv.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);
      if(long<4){shade(null,u);return;}
      var P=sheet(g,u,M.x*u,(M.y+UP)*u,ink,long,chain,GEO);
      shade(P,u);
    }
    /* its shadow on the lid of the printer */
    function shade(P,u){
      if(sh.width!==cv.width||sh.height!==cv.height){sh.width=cv.width;sh.height=cv.height;}
      var g=sh.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,sh.width,sh.height);if(!P||P.length<2)return;
      var far=sh.width*2,z=M.big||1;
      [[34,20,26,.40],[12,8,10,.45]].forEach(function(q){
        g.save();g.shadowColor='rgba(0,0,0,'+q[3]+')';g.shadowBlur=q[2]*u*z;g.shadowOffsetX=far+q[0]*u*z;g.shadowOffsetY=q[1]*u*z;g.fillStyle='#000';g.beginPath();
        P.forEach(function(p,i){g[i?'lineTo':'moveTo'](P.ox+p.x*u-far,P.oy+p.y*u);});for(var i=P.length-1;i>=0;i--)g.lineTo(P.ox+P[i].x*u+P.wx-far,P.oy+P[i].y*u);g.closePath();g.fill();g.restore();
      });
      /* only on the printer itself */
      if(lid.complete&&lid.naturalWidth){g.globalCompositeOperation='destination-in';g.drawImage(lid,0,UP*u,M.W*u,M.H*u);g.globalCompositeOperation='source-over';}
    }
    var rest=null;function size(){rest=way(ink.height);GEO.loop=rest.long-ink.height;return rest.long;}
    function lay(){chain=strip(rest);feed(chain,long);chain.pull=.05;chain.air=0;for(var i=0;i<260;i++)move(chain);}
    function set(d){wait=null;var was=long;ink=burn(d);long=size();if(!chain||Math.abs(was-long)>90)lay();else{long=chain.out;GEO.loop=long-ink.height;}paint();}
    function print(d){
      wait=null;cancelAnimationFrame(run);var me=++job;
      if(still){set(d);return Promise.resolve();}
      function go(){
        if(me!==job)return;
        ink=burn(d);var all=size(),LINE=24,each=d.fast?26:38,t0=0,n=Math.ceil(all/LINE);long=BIT;chain=strip(rest);paint();lid.classList.add('work');box.classList.add('busy');busy=true;
        return new Promise(function(done){(function tick(t){
          if(me!==job)return done();if(!t0)t0=t||.001;var k=(t-t0)/each,r=Math.floor(k),f=Math.min(1,(k-r)*1.6);long=Math.min(all,(r+f*f*(3-2*f))*LINE);
          if(r<n){long=Math.max(BIT,long);var gone=long/all;chain.pull=gone>.72?.010*(gone-.72)/.28:0;feed(chain,long);move(chain);paint();run=requestAnimationFrame(tick);return;}
          long=all;feed(chain,long);lid.classList.remove('work');box.classList.remove('busy');busy=false;if(wait)set(wait);
          /* printed: the paper goes on moving until it has settled */
          var s0=t,was=t;(function rest(q){if(me!==job)return;var k=Math.max(1,Math.min(6,Math.round((q-was)/4)));was=q;var g=Math.min(1,(q-s0)/1500);chain.pull=.010+.030*g*g;chain.air=1-g;while(k--)move(chain);paint();if(q-s0<5200&&!still_(chain))run=requestAnimationFrame(rest);})(t);done();
        })(performance.now());});
      }
      if(long>40&&hang.animate)return new Promise(function(done){hang.animate([{transform:'none',opacity:1},{transform:'translate(6%,-10%) rotate(7deg)',opacity:0}],{duration:240,easing:'cubic-bezier(.5,0,.9,.5)'}).onfinish=function(){done(go());};});
      return Promise.resolve(go());
    }
    addEventListener('resize',function(){paint();});
    return {print:print,set:function(d){if(busy)wait=d;else set(d);},get busy(){return busy;},el:r};
  }
  return {rig:rig,still:still,sheet:sheet,burn:burn,strip:strip,feed:feed,move:move};
})();
