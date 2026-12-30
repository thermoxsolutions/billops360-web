(function(){
  var root=document.querySelector('.txc'),bar=document.querySelector('.txs');if(!root||!bar||window.self!==window.top)return;
  var HOME='https://www.thermoxsolutions.in/c/',boxes=[].slice.call(root.querySelectorAll('input[type=checkbox]'));
  var q=function(s){return bar.querySelector(s);},num=q('[name=mobile]'),who=q('[name=person]'),lang=q('[name=lang]'),text=q('textarea'),err=q('.er'),edited=false;
  var SAY={
    hinglish:['Namaste{n}, ThermoX Solutions se.','Ye rahi aapki catalogue:','Ye rahi aapki {c} catalogue:','Koi sawaal ho to isi number par message ya call karein.'],
    hindi:['\u0928\u092e\u0938\u094d\u0924\u0947{n}, ThermoX Solutions \u0938\u0947\u0964','\u092f\u0939 \u0930\u0939\u0940 \u0906\u092a\u0915\u0940 \u0915\u0948\u091f\u0932\u0949\u0917:','\u092f\u0947 \u0930\u0939\u0940\u0902 \u0906\u092a\u0915\u0940 {c} \u0915\u0948\u091f\u0932\u0949\u0917:','\u0915\u094b\u0908 \u0938\u0935\u093e\u0932 \u0939\u094b \u0924\u094b \u0907\u0938\u0940 \u0928\u0902\u092c\u0930 \u092a\u0930 \u092e\u0948\u0938\u0947\u091c \u092f\u093e \u0915\u0949\u0932 \u0915\u0930\u0947\u0902\u0964'],
    english:['Hello{n}, this is ThermoX Solutions.','Here is the catalogue you asked for:','Here are the {c} catalogues you asked for:','If you have a question, message or call us on this number.']};
  function picked(){return boxes.filter(function(b){return b.checked;});}
  function words(){
    var p=picked(),s=SAY[lang.value],n=who.value.trim();
    return [s[0].replace('{n}',n?' '+n+(lang.value==='english'?'':lang.value==='hindi'?' \u091c\u0940':' ji'):''),'',p.length===1?s[1]:s[2].replace('{c}',p.length),''].concat(p.map(function(b){return '*'+b.getAttribute('data-name')+'*\n'+HOME+b.value+'\n';}),[s[3]]).join('\n');
  }
  function draw(){
    var p=picked();bar.classList.toggle('on',p.length>0);
    q('.ct').textContent=p.length===1?'1 catalogue chosen':p.length+' catalogues chosen';
    if(!edited)text.value=words();err.textContent='';
  }
  function mobile(){
    var d=num.value.replace(/\D/g,'').replace(/^0+/,'');if(!d)return '';
    if(d.length===12&&d.slice(0,2)==='91')d=d.slice(2);
    return /^[6-9]\d{9}$/.test(d)?'91'+d:null;
  }
  boxes.forEach(function(b){b.addEventListener('change',function(){edited=false;draw();});});
  who.addEventListener('input',draw);num.addEventListener('input',function(){err.textContent='';});
  lang.addEventListener('change',function(){edited=false;try{localStorage.setItem('txc-lang',lang.value);}catch(e){}draw();});
  text.addEventListener('input',function(){edited=true;});
  try{var l=localStorage.getItem('txc-lang');if(l&&SAY[l])lang.value=l;}catch(e){}
  q('.see').addEventListener('click',function(){text.hidden=!text.hidden;this.textContent=text.hidden?'See or change the message':'Hide the message';});
  q('.clr').addEventListener('click',function(){boxes.forEach(function(b){b.checked=false;});num.value='';who.value='';edited=false;draw();});
  q('form').addEventListener('submit',function(e){
    e.preventDefault();var m=mobile();
    if(m===null){err.textContent='Check the number. It should have 10 digits.';num.focus();return;}
    err.textContent='';
    window.open('https://wa.me/'+m+'?text='+encodeURIComponent(text.value),'_blank','noopener');
  });
  /* On a phone the PDF files themselves can go too. */
  var files=q('.pdf');
  try{if(navigator.canShare&&navigator.canShare({files:[new File([new Blob(['x'],{type:'application/pdf'})],'x.pdf',{type:'application/pdf'})]}))files.hidden=false;}catch(e){}
  var ready=null,key='';
  files.addEventListener('click',function(){
    var p=picked(),k=p.map(function(b){return b.value;}).join();
    if(ready&&key===k){navigator.share({files:ready}).catch(function(){});return;}
    files.disabled=true;files.textContent='Getting the PDF';
    Promise.all(p.map(function(b){return fetch('/c/'+b.value).then(function(r){if(!r.ok)throw 0;return r.blob();}).then(function(x){return new File([x],'ThermoX '+b.getAttribute('data-name')+'.pdf',{type:'application/pdf'});});}))
    .then(function(f){ready=f;key=k;files.disabled=false;files.textContent='Tap again to share the PDF';return navigator.share({files:f}).then(function(){files.textContent='Share the PDF files';},function(){});})
    .catch(function(){files.disabled=false;files.textContent='Share the PDF files';err.textContent='The PDF did not load. Try again, or send the link.';});
  });
  boxes.forEach(function(b){b.checked=false;});draw();
})();
