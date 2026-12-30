/* The photographed TX103 with paper that behaves like paper. The sheet is a
   path-traced picture of a curled 58 mm strip; what is printed on it is drawn at
   the printer's own dots and laid along the curl, row by row. Built by real.py. */
window.TXR=(function(){
  var A=/*ASSETS*/{},still=matchMedia('(prefers-reduced-motion:reduce)').matches,FACE='"Noto Sans","Noto Sans Devanagari",Inter,Arial,sans-serif';
  var QR='8u5wu7.4jdxdt.6gs38d.6h50f1.6gj68t.4id741.8tz2pr.w0e8.6cyde3.baanl.8affzq.3n7qep.2b5h58.4x7alj.6vdzxz.1sznaq.4uki3e.2ijkmm.5dar6s.1j3pfo.3tvpx8.17di7.8u95qy.4j7wuy.6gitit.6h3e6y.6h7eed.4ieroq.8u9phm'.split('.').map(function(r){return ('0000000000000000000000000000000'+parseInt(r,36).toString(2)).slice(-29);});
  function el(t,c){var e=document.createElement(t);if(c)e.className=c;return e;}
  function pic(u){var i=new Image();i.src=u;return i;}
  var SHEET=pic(A.sheet),SHADE=A.shade.map(function(s){return {at:s[0],im:pic(s[1])};}),ready=Promise.all([SHEET].concat(SHADE.map(function(s){return s.im;})).map(function(i){return i.decode?i.decode().catch(function(){}):1;}));
  var DOTS=384,EDGE=40,ROLL=464,UNIT=800;                 /* 8 dots to the millimetre, 58 mm of paper */

  /* d: {name, left, right, head:[..], rows:[[a,b,c]], sums:[[a,b]], total:[a,b], note:[..], qr} */
  function burn(d){
    var c=el('canvas'),g=c.getContext('2d',{willReadFrequently:true}),y=0,H=1500,Z=d.fast?1.32:1,D=DOTS/Z;c.width=DOTS;c.height=H;
    function font(px,w){g.font=(w||600)+' '+px+'px '+FACE;}
    function fit(t,w){while(g.measureText(t).width>w&&t.length>2)t=t.slice(0,-1);return t;}
    function mid(t,px,w,lead){font(px,w);g.textAlign='center';g.fillText(fit(t,D-6),D/2,y);y+=lead||px*1.3;}
    function rule(){for(var x=6;x<D-6;x+=9)g.fillRect(x,y+4,5,2);y+=15;}
    g.fillStyle='#fff';g.fillRect(0,0,DOTS,H);g.scale(Z,Z);g.fillStyle='#000';g.textBaseline='top';y=d.lead||66;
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

  /* The picture of the printer is 1250 by 1140; its mouth runs from 330 to 762 at a height of 378. */
  var P=A.geo.pts,x0=P[0][1]*A.geo.w/100,x1=P[0][3]*A.geo.w/100,K=432/(x1-x0),OX=330-x0*K,OY=378-P[0][2]*A.geo.h/100*K;
  var CURVE=P.map(function(p){return [p[0],OX+p[1]*A.geo.w/100*K,OY+(p[2]+p[4])/2*A.geo.h/100*K,OX+p[3]*A.geo.w/100*K];});
  var MAX=CURVE[CURVE.length-1][0]*UNIT;

  function rig(box){
    var r=el('div','rig'),lid=el('img','prn'),sh=el('canvas','cast'),hang=el('div','hang'),cv=el('canvas','sheet');
    lid.src=box.getAttribute('data-printer');lid.alt='Portable bill printer TX103';lid.width=1000;lid.height=912;
    hang.append(cv);r.append(lid,sh,hang);box.replaceChildren(r);
    var ink=null,long=0,run=0,job=0,wait=null;
    /* the canvas covers the picture, and as much again above it */
    var UP=760;
    function paint(){
      var w=r.clientWidth;if(!w||!ink)return;
      var dpr=Math.min(2,window.devicePixelRatio||1),u=w/1250*dpr,W=Math.round(1250*u),H=Math.round((UP+400)*u);
      [cv,sh].forEach(function(c){if(c.width!==W||c.height!==H){c.width=W;c.height=H;}});
      var g=cv.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);var L=long/UNIT;if(L<=.004){sh.getContext('2d').clearRect(0,0,W,H);return;}
      g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
      var tw=Math.round(432*u*DOTS/ROLL),big=ink.big;
      if(!big||big.width!==tw){big=ink.big=el('canvas');big.width=tw;big.height=Math.round(ink.height*tw/DOTS);var b=big.getContext('2d');b.imageSmoothingQuality='high';b.drawImage(ink,0,0,big.width,big.height);}
      var per=tw/DOTS;
      g.drawImage(SHEET,OX*u,(OY+UP)*u,A.geo.w*K*u,A.geo.h*K*u);
      g.globalCompositeOperation='source-atop';
      var i=0,tip=0;
      for(var row=Math.floor((CURVE[0][2]+UP)*u);row>=0;row--){
        var y=row/u-UP;while(i<CURVE.length-2&&CURVE[i+1][2]>y)i++;
        var a=CURVE[i],c=CURVE[i+1],t=(a[2]-y)/Math.max(.001,a[2]-c[2]),s=a[0]+(c[0]-a[0])*t;tip=row;if(s>=L||i>=CURVE.length-2&&t>1)break;
        var ds=(c[0]-a[0])/Math.max(.001,(a[2]-c[2])*u)*UNIT,from=(L-s)*UNIT-ds;
        if(from<ink.height&&from+ds>0){var l=a[1]+(c[1]-a[1])*t,rr=a[3]+(c[3]-a[3])*t,m=(rr-l)*EDGE/ROLL,sy=Math.max(0,from*per),hh=Math.min(ds*per,big.height-sy);if(hh>0)g.drawImage(big,0,sy,tw,hh,(l+m)*u,row,(rr-l-2*m)*u,1);}
      }
      /* the end of the paper: cut off, torn, and a little darker where it bends away */
      g.globalCompositeOperation='destination-out';g.fillStyle='#000';g.fillRect(0,0,W,tip);g.beginPath();var z=8.5*u;
      for(var q=0;q<W;q+=z){g.moveTo(q,tip-1);g.lineTo(q+z/2,tip+4.2*u);g.lineTo(q+z,tip-1);}g.fill();
      g.globalCompositeOperation='source-atop';var f=g.createLinearGradient(0,tip,0,tip+60*u);f.addColorStop(0,'rgba(70,60,50,.20)');f.addColorStop(1,'rgba(70,60,50,0)');g.fillStyle=f;g.fillRect(0,tip,W,60*u);
      var base=(378+UP)*u;f=g.createLinearGradient(0,base,0,base-34*u);f.addColorStop(0,'rgba(12,10,9,.72)');f.addColorStop(.25,'rgba(12,10,9,.30)');f.addColorStop(1,'rgba(12,10,9,0)');g.fillStyle=f;g.fillRect(0,base-34*u,W,36*u);
      g.globalCompositeOperation='source-over';
      var v=sh.getContext('2d');v.clearRect(0,0,W,H);
      for(var n=0;n<SHADE.length;n++){var lo=n?SHADE[n-1].at:0,hi=SHADE[n].at,nx=n<SHADE.length-1?SHADE[n+1].at:99,al=L<=lo||L>=nx?0:L<=hi?(L-lo)/(hi-lo):1-(L-hi)/(nx-hi);if(n===SHADE.length-1&&L>=hi)al=1;if(al>0){v.globalAlpha=al;v.drawImage(SHADE[n].im,OX*u,(OY+UP)*u,A.geo.w*K*u,A.geo.h*K*u);}}
      v.globalAlpha=1;
    }
    function set(d){wait=null;ink=burn(d);long=Math.min(MAX,ink.height);paint();}
    function print(d){
      wait=null;cancelAnimationFrame(run);var me=++job;
      return ready.then(function(){
        if(me!==job)return;
        if(still){set(d);return;}
        var go=function(){if(me!==job)return;
          ink=burn(d);var all=Math.min(MAX,ink.height),LINE=24,each=d.fast?30:50,t0=0,n=Math.ceil(all/LINE);long=0;paint();lid.classList.add('work');box.classList.add('busy');
          return new Promise(function(done){(function tick(t){
            if(me!==job)return done();if(!t0)t0=t||.001;var k=(t-t0)/each,r=Math.floor(k),f=Math.min(1,(k-r)*1.6);long=Math.min(all,(r+f*f*(3-2*f))*LINE);
            if(r<n){paint();run=requestAnimationFrame(tick);return;}
            long=all;paint();lid.classList.remove('work');box.classList.remove('busy');
            if(hang.animate)hang.animate([{transform:'skewX(0) scaleY(1)'},{transform:'skewX(.7deg) scaleY(1.008)'},{transform:'skewX(-.4deg) scaleY(.997)'},{transform:'skewX(.15deg)'},{transform:'none'}],{duration:1100,easing:'ease-out'});if(wait)set(wait);done();
          })(performance.now());});};
        if(long>40&&hang.animate)return new Promise(function(done){hang.animate([{transform:'none',opacity:1},{transform:'translate(5%,-9%) rotate(6deg)',opacity:0}],{duration:240,easing:'cubic-bezier(.5,0,.9,.5)'}).onfinish=function(){done(go());};});
        return go();
      });
    }
    addEventListener('resize',paint);
    return {print:print,set:function(d){ready.then(function(){if(lid.classList.contains('work'))wait=d;else set(d);});},get busy(){return lid.classList.contains('work');},el:r};
  }
  return {rig:rig,still:still};
})();
