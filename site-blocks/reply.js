/* The page behind the link in our messages: one tap tells us if somebody wants a call. */
(function(){
  var root=document.querySelector('.txr');if(!root)return;
  var SERVER='https://billops360.thermoxsolutions.workers.dev/__parcel',q=new URLSearchParams(location.search),who=q.get('k')?{k:q.get('k')}:{c:q.get('c')||'',t:q.get('t')||''},WA='https://wa.me/917070372411?text='+encodeURIComponent('Hello ThermoX, I have a question.');
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function send(o){return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(Object.assign({},who,o))}).then(function(r){return r.json();}).then(function(r){if(!r.ok)throw new Error(r.message);return r.data;});}
  function wa(t){var a=el('a','r-b w',t);a.href=WA;a.target='_blank';a.rel='noopener';return a;}
  function page(h,p){var d=el('div','r-in');d.append(el('h1','',h));if(p)d.append(el('p','r-p',p));root.replaceChildren(d);return d;}
  var A=[['call','Yes, please call me'],['price','Send me the price on WhatsApp'],['later','I will buy later'],['no','I am not interested']];
  function ask(){
    var d=page('How can we help you?','Press one. We do only that.'),l=el('div','r-l'),m=el('p','r-e');m.setAttribute('role','alert');
    A.forEach(function(a){var b=el('button','',a[1]);b.type='button';b.addEventListener('click',function(){if(a[0]==='call')when();else done(a[0],'',l,m);});l.append(b);});d.append(l,m);
  }
  function when(){
    var d=page('When shall we call?'),l=el('div','r-l'),m=el('p','r-e');m.setAttribute('role','alert');
    [['morning','In the morning'],['noon','In the afternoon'],['evening','In the evening'],['','Any time']].forEach(function(a){var b=el('button','',a[1]);b.type='button';b.addEventListener('click',function(){done('call',a[0],l,m);});l.append(b);});
    var k=el('button','r-t','Go back');k.type='button';k.addEventListener('click',ask);d.append(l,m,k);d.querySelector('button').focus();
  }
  function done(say,part,l,m){
    [].forEach.call(l.children,function(b){b.disabled=true;});m.textContent='';
    send({a:'answer',say:say,part:part}).then(function(){thanks(say);}).catch(function(e){[].forEach.call(l.children,function(b){b.disabled=false;});m.textContent=/fetch|network/i.test(e.message)?'It did not go. Please check your internet and press again.':e.message;});
  }
  function thanks(say){
    var d=page({call:'Thank you. We will call you.',price:'Thank you. The price is coming.',later:'All right. We are here when you need us.',no:'All right. We will not message you again.'}[say]||'Thank you.',{call:'Our number is 99344 08002, so you know it is us.',price:'We send it to you on WhatsApp.',later:'You can also look at the prices yourself.',no:'Thank you for telling us.'}[say]);
    var g=el('div','r-g');if(say!=='no'){g.append(wa('Message us on WhatsApp'));var s=el('a','r-b','See the prices');s.href='/billing-machine-in-india';g.append(s);}d.append(g);
    var c=el('button','r-t','Change my answer');c.type='button';c.addEventListener('click',ask);d.append(c);
  }
  root.replaceChildren(el('p','r-p','Opening'));
  send({a:'hello'}).then(function(v){if(v.said)thanks(v.said);else ask();}).catch(function(e){var d=page('We could not open this link',e.message&&!/fetch|network/i.test(e.message)?e.message:'Please check your internet and open it again.'),g=el('div','r-g');g.append(wa('Message us on WhatsApp'));d.append(g);});
})();
