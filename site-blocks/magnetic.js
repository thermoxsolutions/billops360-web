(function(){
  if(window.self!==window.top)return;
  if(!window.matchMedia||!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  var REACH=70,list=[],near=null,x=0,y=0,due=false;
  function find(){
    if(document.body.classList.contains('editor_enable'))return [];
    return [].slice.call(document.querySelectorAll('#wrap .btn-primary,#wrap .btn-outline-primary,#wrap .tx-dot')).filter(function(b){return !b.closest('.o_not_editable .modal,form');});
  }
  function rest(b){b.style.transform='';b.classList.remove('is-near');}
  function move(){
    due=false;var best=null,gap=REACH,box=null;
    list.forEach(function(b){
      var r=b.getBoundingClientRect();
      if(!r.width||r.bottom<0||r.top>innerHeight)return;
      var dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=Math.sqrt(dx*dx+dy*dy);
      if(d<gap){gap=d;best=b;box=r;}
    });
    if(near&&near!==best)rest(near);
    near=best;
    if(!best)return;
    var m=new DOMMatrixReadOnly(getComputedStyle(best).transform);
    var cx=box.left+box.width/2-m.m41,cy=box.top+box.height/2-m.m42;
    var tx=Math.max(-14,Math.min(14,(x-cx)*.3)),ty=Math.max(-12,Math.min(12,(y-cy)*.35));
    best.classList.add('tx-mag','is-near');
    best.style.transform='translate('+tx.toFixed(1)+'px,'+ty.toFixed(1)+'px)';
  }
  function start(){
    if(!document.querySelector('#business'))return;
    list=find();
    document.addEventListener('pointermove',function(e){x=e.clientX;y=e.clientY;if(!due){due=true;requestAnimationFrame(move);}},{passive:true});
    document.documentElement.addEventListener('pointerleave',function(){if(near){rest(near);near=null;}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
