(function(){
  if(window.self!==window.top)return;
  var CHAT='https://wa.me/917070372411?text=',SERVER='https://billops360.thermoxsolutions.workers.dev/';
  function ready(){chat();form();magnet();}

  function chat(){
    if(/^\/(shop\/(cart|checkout|payment|address|confirm)|web|my)/.test(location.pathname))return;
    var a=document.createElement('a');
    a.className='tx-chat';a.target='_blank';a.rel='noopener';
    a.href=CHAT+encodeURIComponent('Hello ThermoX, I have a question about: '+document.title.split('|')[0].trim());
    a.setAttribute('aria-label','Chat with ThermoX on WhatsApp');
    a.innerHTML='<i class="fa fa-whatsapp" aria-hidden="true"></i>';
    document.body.appendChild(a);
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
