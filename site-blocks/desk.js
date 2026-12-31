/* The dispatch desk. The owner's own Odoo sign-in reads the orders; the parcel book keeps the steps. */
(function(){
  var root=document.querySelector('.dsk');if(!root)return;
  var SERVER='https://billops360.thermoxsolutions.workers.dev/__parcel',TOWNS=["abohar", "achalpur", "adilabad", "adoni", "agartala", "agra", "ahmadnagar", "ahmedabad", "airoli", "aizawl", "ajmer", "akola", "akot", "alandur", "alappuzha", "aligarh", "alipur duar", "allahabad", "alwar", "amalner", "amarnath", "ambajogai", "ambala", "ambattur", "ambikapur", "ambur", "amravati", "amreli", "amritsar", "amroha", "anakapalle", "anand", "anantapur", "anantnag", "anjar", "ankleshwar", "arakkonam", "arambagh", "araria", "arni", "arrah", "aruppukkottai", "asansol", "ashoknagar", "ashoknagar kalyangarh", "attili", "auraiya", "aurangabad", "avadi", "azamgarh", "badagara", "badlapur", "bagaha", "bagalkot", "bahadurgarh", "baharampur", "baheri", "bahraigh", "baidyabati", "baj baj", "balaghat", "balangir", "balasore", "bali", "ballalpur", "balotra", "balrampur", "balurghat", "banda", "bangalore", "bangaon", "bankura", "bansbaria", "banswara", "bapatla", "barakpur", "baramula", "baran", "baranagar", "barasat", "baraut", "barddhaman", "bareilly", "bargarh", "barmer", "barnala", "barsi", "baruni", "basavakalyan", "basmat", "basoda", "basti", "batala", "bathinda", "beawar", "begusarai", "bela", "belgaum", "bellampalli", "bellary", "bengaluru", "bettiah", "betul", "beypore", "bhadohi", "bhadrakh", "bhadravati", "bhadreswar", "bhagalpur", "bhandara", "bharatpur", "bharuch", "bhatpara", "bhavnagar", "bhawanipatna", "bhayandar", "bhilai", "bhilwara", "bhimavaram", "bhind", "bhiwandi", "bhiwani", "bhopal", "bhubaneshwar", "bhuj", "bhusaval", "bidar", "bihar sharif", "bijapur", "bijnor", "bikaner", "bilaspur", "bilimora", "bisalpur", "bishnupur", "bodhan", "bodinayakkanur", "bokaro", "bolpur", "bongaigaon", "borivli", "borsad", "botad", "brahmapur", "brajarajnagar", "budaun", "bulandshahr", "buldana", "bundi", "burhanpur", "buxar", "chaibasa", "chalisgaon", "chamrajnagar", "chanda", "chandannagar", "chandigarh", "chandpur", "chanduasi", "channapatna", "chapra", "chas", "chennai", "chhatarpur", "chhindwara", "chikmagalur", "chilakalurupet", "chingleput", "chinnachowk", "chintamani", "chirala", "chitradurga", "chittaurgarh", "chopda", "churu", "closepet", "cochin", "coimbatore", "contai", "cuddalore", "cuddapah", "cumbum", "cuttack", "dabra", "dabwali", "dadri", "daltonganj", "dam dam", "damoh", "darbhanga", "darjiling", "datia", "dausa", "davangere", "dehra dun", "dehri", "delhi", "deoband", "deoli", "deoria", "dewas", "dhamtari", "dhanbad", "dhar", "dharapuram", "dharmapuri", "dharmavaram", "dhaulpur", "dhenkanal", "dhoraji", "dhrangadhra", "dhuburi", "dhulia", "dhulian", "dibrugarh", "dimapur", "dinapore", "dindigul", "disa", "dod ballapur", "dohad", "dombivli", "durg", "durgapur", "ellore", "emmiganur", "erode", "etawah", "faridabad", "faridkot", "faridpur", "farrukhabad", "fatehabad", "fatehpur", "fazilka", "ferozepore", "firozabad", "fyzabad", "gadag", "gadag-betageri", "gajuwaka", "gandhidham", "gandhinagar", "ganganagar", "gangapur", "gangarampur", "gangawati", "gaya", "ghaziabad", "ghazipur", "godhra", "gokak", "gonda city", "gondal", "gondia", "gopalganj", "gorakhpur", "gosaba", "goyerkata", "greater noida", "gudivada", "gudiyatham", "gudur", "gulbarga", "guna", "guntakal junction", "guntur", "gurgaon", "gurugram", "guwahati", "gwalior", "habra", "hajipur", "haldia", "haldwani", "halisahar", "hansi", "hanumangarh", "haora", "hapur", "harda khas", "hardoi", "haridwar", "harihar", "hassan", "hathras", "haveri", "hazaribagh", "himatnagar", "hindaun", "hindupur", "hinganghat", "hingoli", "hisar", "hoshangabad", "hoshiarpur", "hospet", "hosur", "hubli", "hugli", "hyderabad", "ichalkaranji", "imphal", "indore", "ingraj bazar", "itarsi", "jabalpur", "jagadhri", "jagdalpur", "jagraon", "jagtial", "jahanabad", "jaigaon", "jaipur", "jaisalmer", "jalandhar", "jalgaon", "jalna", "jalpaiguri", "jamalpur", "jamkhandi", "jammu", "jamnagar", "jamshedpur", "jamui", "jamuria", "jangipur", "jaora", "jaunpur", "jetpur", "jeypore", "jhansi", "jharia", "jharsuguda", "jhunjhunun", "jind", "jodhpur", "jorhat", "jumri tilaiya", "junagadh", "kadayanallur", "kadiri", "kairana", "kaithal", "kakinada", "kalamassery", "kalyan", "kalyani", "kamareddi", "kamarhati", "kamthi", "kanchipuram", "kanchrapara", "kannangad", "kannauj", "kannur", "kanpur", "kapurthala", "karaikal", "karaikkudi", "karanja", "karauli", "karimnagar", "karnal", "karol bagh", "karur", "karwar", "kasganj", "kashipur", "katihar", "katoya", "kavali", "kayankulam", "keshod", "khadki", "khambhat", "khamgaon", "khammam", "khandwa", "khanna", "kharagpur", "khardah", "khargone", "khatauli", "khopoli", "khurja", "kiratpur", "kishanganj", "kishangarh", "koch bihar", "kohima", "kolar", "kolhapur", "kolkata", "kollam", "konnagar", "kopargaon", "koppal", "koratla", "korba", "kota", "kotkapura", "kottagudem", "kovilpatti", "kozhikode", "krishnagiri", "krishnanagar", "kukatpalli", "kultali", "kulti", "kumbakonam", "kundla", "kunnamkulam", "kurnool", "ladnun", "lakhimpur", "lal bahadur nagar", "lalitpur", "latur", "loni", "luckeesarai", "lucknow", "ludhiana", "machilipatnam", "madanapalle", "madgaon", "madhubani", "madhyamgram", "madurai", "mahbubnagar", "mahoba", "mainpuri", "makrana", "malappuram", "malaut", "malegaon", "maler kotla", "malkajgiri", "malkapur", "mancheral", "mandamarri", "mandsaur", "mandya", "mangalore", "manjeri", "manmad", "mannargudi", "mansa", "markapur", "mathura", "mau", "mawana", "mayiladuthurai", "medininagar", "medinipur", "meerut", "mettupalayam", "mirialguda", "mirzapur", "moga", "mohali", "monghyr", "moradabad", "morbi", "morena", "mormugao", "mothihari", "mughal sarai", "muktsar", "mumbai", "munnar", "muradnagar", "murwara", "muzaffarnagar", "muzaffarpur", "mysore", "nabha", "nadiad", "nagaur", "nagda", "nagercoil", "nagina", "nagpur", "naihati", "najafgarh", "najibabad", "nalgonda", "nanded", "nandurbar", "nandyal", "nangi", "nangloi jat", "narasaraopet", "narela", "narnaul", "nashik", "navadwip", "navi mumbai", "navsari", "nawabganj", "nawada", "negapatam", "nellore", "new delhi", "neyyattinkara", "nipani", "nirmal", "nizamabad", "noida", "nowrangapur", "ongole", "ooty", "orai", "osmanabad", "palani", "palanpur", "palasa", "palghar", "palghat", "pali", "pallavaram", "paloncha", "palwal", "palwancha", "panaji", "panchkula", "pandharpur", "panihati", "panipat", "panki", "panvel", "paradip garh", "paramagudi", "parbhani", "parli vaijnath", "patan", "pathankot", "patiala", "patna", "pattukkottai", "payyannur", "phagwara", "pilibhit", "pilkhua", "pimpri", "pithampur", "pollachi", "ponnani", "porbandar", "port blair", "prayagraj", "proddatur", "puducherry", "pudukkottai", "puliyangudi", "punasa", "pune", "puri", "purnia", "puruliya", "pusad", "quthbullapur", "rabkavi", "raebareli", "raghogarh", "raichur", "raiganj", "raigarh", "raipur", "raj-nandgaon", "rajahmundry", "rajapalaiyam", "rajkot", "rajpura", "rajsamand", "ramagundam", "ramanathapuram", "ramgarh", "ramgundam", "rampur", "ranaghat", "ranchi", "ranibennur", "raniganj", "ratangarh", "rath", "ratlam", "ratnagiri", "raurkela", "rayachoti", "renukut", "rewa", "rewari", "rishikesh", "rishra", "robertsonpet", "roha", "rohini", "rohtak", "roorkee", "saharanpur", "saharsa", "sahaswan", "sahibganj", "salem", "sambalpur", "sambhal", "sangamner", "sangli", "sangrur", "sardarshahr", "satara", "satna", "saugor", "savarkundla", "sawai madhopur", "secunderabad", "sehore", "seoni", "serilingampalle", "shahabad", "shahdol", "shahjanpur", "shamli", "shantipur", "sheopur", "shikohabad", "shillong", "shimla", "shimoga", "shirpur", "shivaji nagar", "shivpuri", "shrirampur", "shyamnagar", "sibsagar", "siddipet", "sikandarabad", "sikar", "silchar", "siliguri", "sindhnur", "singrauli", "sirhind", "sirsa", "sirsi", "sirsilla", "sitapur", "siuri", "sivakasi", "siwan", "solapur", "sonipat", "sopur", "soyibug", "srikakulam", "srinagar", "srivilliputhur", "sujangarh", "sultanpur", "supaul", "surat", "suratgarh", "surendranagar", "suriapet", "tadepallegudem", "tadpatri", "talipparamba", "tambaram", "tanda", "tandur", "tanjore", "tanuku", "tellicherry", "teni", "thane", "thanesar", "thenkasi", "thiruvananthapuram", "thoothukudi", "thrissur", "tikamgarh", "tindivanam", "tinsukia", "tiptur", "tiruchengode", "tiruchirappalli", "tirunelveli", "tirupati", "tiruppur", "tiruvannamalai", "tiruvottiyur", "titagarh", "tonk", "tumkur", "tura", "udaipur", "udgir", "udhampur", "udupi", "ujjain", "ulhasnagar", "unnao", "uppal kalan", "vadodara", "valparai", "valsad", "vaniyambadi", "vapi", "varanasi", "vasco da gama", "vejalpur", "vellore", "veraval", "vidisha", "vijayawada", "villupuram", "vinukonda", "virar", "virudunagar", "visakhapatnam", "visnagar", "vizianagaram", "vriddhachalam", "vrindavan", "warangal", "wardha", "washim", "yadgir", "yamunanagar", "yavatmal", "yelahanka"],KEY='',orders=[],book={},tab='new',old=false,find='';
  var CO=[['Delhivery','https://www.delhivery.com/track-v2/package/{n}'],['DTDC','https://www.dtdc.com/track-your-shipment/'],['Blue Dart','https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo={n}'],['Xpressbees','https://www.xpressbees.com/shipment/tracking?awbNo={n}'],['Ekart','https://ekartlogistics.com/shipmenttrack/{n}'],['Amazon Shipping','https://track.amazon.in/tracking/{n}'],['India Post','https://www.indiapost.gov.in/'],['Other','']];
  var SAY={packed:'Packed',sent:'On the way',place:'Reached',out:'Out for delivery',fail:'Could not deliver',done:'Delivered',back:'Coming back'};
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function btn(x,c,f){var b=el('button',c||'',x);b.type='button';b.addEventListener('click',f);return b;}
  function rs(n){return '\u20b9'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:0});}
  function day(t,h){var d=new Date(t);return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})+(h?', '+d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');}
  function kw(model,method,args,kwargs){return fetch('/web/dataset/call_kw/'+model+'/'+method,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method:'call',params:{model:model,method:method,args:args,kwargs:kwargs||{}}})}).then(function(r){return r.json();}).then(function(j){if(j.error)throw new Error((j.error.data&&j.error.data.message)||'Odoo said no');return j.result;});}
  function ask(o){return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(Object.assign({key:KEY},o))}).then(function(r){return r.json();}).then(function(r){if(!r.ok)throw new Error(r.message);return r.data;});}
  function note(t,bad){var n=root.querySelector('.dk-note');if(!n){n=el('p','dk-note');n.setAttribute('role','status');root.append(n);}n.textContent=t;n.classList.toggle('bad',!!bad);n.classList.add('on');clearTimeout(note.t);note.t=setTimeout(function(){n.classList.remove('on');},bad?6000:2600);}

  /* the key that opens the book: made once, kept where only the owner's Odoo can read it */
  function unlock(){
    return kw('ir.config_parameter','get_param',['thermox.desk_key']).then(function(k){
      if(k)return k;var a=new Uint8Array(32);crypto.getRandomValues(a);k=Array.from(a,function(b){return b.toString(16).padStart(2,'0');}).join('');
      return kw('ir.config_parameter','set_param',['thermox.desk_key',k]).then(function(){return k;});
    }).then(function(k){KEY=k;return ask({a:'claim'});});
  }
  function load(){
    var f=['name','partner_shipping_id','partner_id','date_order','amount_total','state','transaction_ids'];
    return Promise.all([kw('sale.order','search_read',[[['state','in',['sent','sale']]],f],{limit:120,order:'date_order desc'}),ask({a:'list'})]).then(function(r){
      book={};r[1].forEach(function(p){book[p.ref]=p;});var os=r[0],ids=os.map(function(o){return o.id;}),ps=[],tx=[];
      os.forEach(function(o){ps.push(o.partner_shipping_id[0],o.partner_id[0]);tx=tx.concat(o.transaction_ids);});
      return Promise.all([kw('res.partner','read',[ps.filter(function(x,i){return ps.indexOf(x)===i;}),['name','street','street2','state_id','city','zip','phone','mobile','email']]),kw('sale.order.line','search_read',[[['order_id','in',ids],['is_delivery','=',false],['display_type','=',false]],['order_id','product_id','product_uom_qty','product_type']]),tx.length?kw('payment.transaction','read',[tx,['state','provider_id']]):[]]).then(function(q){
        var P={},L={},X={};q[0].forEach(function(p){P[p.id]=p;});q[1].forEach(function(l){(L[l.order_id[0]]=L[l.order_id[0]]||[]).push(l);});q[2].forEach(function(t){X[t.id]=t;});
        orders=os.map(function(o){
          var s=P[o.partner_shipping_id[0]]||{},b=P[o.partner_id[0]]||{},ls=(L[o.id]||[]).filter(function(l){return l.product_type!=='service';}),ts=o.transaction_ids.map(function(i){return X[i];}).filter(Boolean);
          var paid=ts.some(function(t){return t.state==='done';}),cod=ts.some(function(t){return /cash/i.test(t.provider_id[1]);});
          return {id:o.id,ref:o.name.toUpperCase(),mail:s.email||b.email||'',ad:{name:s.name||b.name||'',addr:[s.street||b.street,s.street?s.street2:b.street2].filter(Boolean).join(', '),state:((s.state_id||b.state_id||[])[1]||'').replace(/\s*\(.*\)$/,''),phone:String(s.mobile||s.phone||b.mobile||b.phone||'')},name:s.name||b.name||'',city:s.city||b.city||'',pin:s.zip||b.zip||'',phone:String(s.mobile||s.phone||b.mobile||b.phone||'').replace(/\D/g,'').slice(-10),at:+new Date(o.date_order.replace(' ','T')+'Z'),total:o.amount_total,pay:paid?'Paid':cod?'COD':o.state==='sale'?'Confirmed':'Not paid',goods:ls.map(function(l){return (l.product_uom_qty>1?l.product_uom_qty+' x ':'')+String(l.product_id[1]).replace(/^\[[^\]]*\]\s*/,'');}).join(', '),has:ls.length>0};
        }).filter(function(o){return o.has||book[o.ref];});
        var known={};orders.forEach(function(o){known[o.ref]=1;});
        Object.keys(book).forEach(function(r){if(!known[r]){var p=book[r];var z=p.amazon;orders.push({ref:r,name:z?z.name||p.name:p.name,city:p.city,pin:p.pin,phone:'',at:p.placed,goods:p.items||'',pay:z?'Amazon':'',hand:true,amz:z||null,ad:null});}});
      });
    });
  }
  function kind(o){var p=book[o.ref];return p&&p.steps.length?p.steps[p.steps.length-1].kind:'';}
  function group(o){var k=kind(o);return !k?'new':k==='packed'?'packed':k==='done'||k==='back'?'end':'way';}
  function pageOf(o){return location.origin+'/track?o='+encodeURIComponent(o.ref)+'&k='+book[o.ref].k;}
  function facts(o){
    var p=book[o.ref],k=kind(o),l=p.steps[p.steps.length-1],cod=o.pay==='COD'&&(k==='sent'||k==='place'||k==='out')?' Please keep '+rs(o.total)+' ready for the courier.':'';
    return {k:k,place:l.place,hi:(o.name||'').trim().split(/\s+/)[0],
      head:{packed:'Your order is packed',sent:'Your order is on the way',place:'Your order has reached '+l.place,out:'Out for delivery today',fail:'We missed you today',done:'Your order is delivered',back:'Your order is coming back to us'}[k],
      say:{packed:'It is packed and ready. The courier picks it up next, and we will send you the tracking number.',sent:'We have handed it to '+p.courier+'. It usually takes 3 to 7 working days.'+cod,place:'It is moving towards you with '+p.courier+'.'+cod,out:'The courier brings it to you today. Please keep your phone near you.'+cod,fail:'The courier could not deliver it. They will try again on the next working day.',done:'Thank you for buying from ThermoX Solutions. If anything is not right, tell us and we will help.',back:'The courier is returning it to us. Please contact us and we will sort it out.'}[k],
      rows:[['Order number',o.ref],['Item',o.goods],['Deliver to',[o.city,o.pin].filter(Boolean).join(' ')],['Courier',p.courier],['Tracking number',p.awb]].filter(function(r){return r[1];}),
      link:pageOf(o),far:p.url,courier:p.courier};
  }
  function words(o){
    var f=facts(o);
    return '*ThermoX Solutions*\n\nHello '+f.hi+',\n\n*'+f.head+'.*\n'+f.say+'\n\n'+f.rows.filter(function(r){return r[0]!=='Deliver to';}).map(function(r){return r[0]+': '+(r[0]==='Item'?r[1]:'*'+r[1]+'*');}).join('\n')+'\n\nTrack your order:\n'+f.link+'\n\nFor any help, reply to this message.';
  }
  function safe(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  /* mail programs only understand tables and inline styles */
  function letter(o,more,q){
    var f=q||facts(o),F='font-family:Arial,Helvetica,sans-serif;',at={packed:1,sent:2,place:2,fail:3,out:3,done:4,back:0}[f.k],c=f.k==='done'?'#128c4b':'#c93206';
    var bar=['Packed','On the way','Out for delivery','Delivered'].map(function(t,i){var on=i<at;return '<td width="25%" valign="top" style="padding:0 3px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="6" style="height:6px;line-height:6px;font-size:0;border-radius:3px;background:'+(on?c:'#e3e3df')+';">&nbsp;</td></tr><tr><td style="'+F+'font-size:12px;line-height:16px;padding-top:8px;color:'+(on?'#15171c':'#6b717c')+';font-weight:'+(i===at-1?'bold':'normal')+';">'+t+'</td></tr></table></td>';}).join('');
    var rows=f.rows.map(function(r,i){return '<tr><td valign="top" width="38%" style="'+F+'font-size:14px;line-height:21px;color:#525863;padding:12px 12px 12px 0;'+(i?'border-top:1px solid #e3e3df;':'')+'">'+r[0]+'</td><td valign="top" style="'+F+'font-size:14px;line-height:21px;color:#15171c;font-weight:bold;padding:12px 0;'+(i?'border-top:1px solid #e3e3df;':'')+'">'+safe(r[1])+'</td></tr>';}).join('');
    return '<div style="display:none;max-height:0;overflow:hidden;">'+safe(f.say)+'</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f1ef;"><tr><td align="center" style="padding:24px 12px;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;">'+
      '<tr><td style="padding:24px 32px 18px;border-bottom:1px solid #e3e3df;"><img src="'+location.origin+'/web/content/5449/thermox-logo.png?unique=b1d7da26" alt="ThermoX Solutions" width="110" height="84" style="width:110px;height:84px;display:block;border:0;"></td></tr>'+
      '<tr><td style="padding:30px 32px 0;"><h1 style="'+F+'margin:0 0 14px;font-size:27px;line-height:33px;color:'+(f.k==='done'?'#128c4b':'#15171c')+';">'+safe(f.head)+'</h1><p style="'+F+'margin:0 0 8px;font-size:16px;line-height:25px;color:#15171c;">Hello '+safe(f.hi)+',</p><p style="'+F+'margin:0;font-size:16px;line-height:25px;color:#15171c;">'+safe(f.say)+'</p>'+(more?'<p style="'+F+'margin:12px 0 0;font-size:16px;line-height:25px;color:#15171c;">'+safe(more)+'</p>':'')+'</td></tr>'+
      (at?'<tr><td style="padding:26px 29px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'+bar+'</tr></table></td></tr>':'')+
      '<tr><td style="padding:26px 32px 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#c93206;border-radius:28px;"><a href="'+safe(f.link)+'" style="'+F+'display:inline-block;padding:15px 34px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;">'+(f.go||'Track your order')+'</a></td></tr></table>'+(f.far&&f.k!=='done'?'<p style="'+F+'margin:14px 0 0;font-size:14px;line-height:21px;"><a href="'+safe(f.far)+'" style="color:#15171c;">See it on the '+safe(f.courier)+' website</a></p>':'')+'</td></tr>'+
      '<tr><td style="padding:22px 32px 26px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3e3df;">'+rows+'</table></td></tr>'+
      '<tr><td style="'+F+'padding:22px 32px 26px;background:#15171c;border-radius:0 0 14px 14px;font-size:14px;line-height:22px;color:#d9dade;"><b style="color:#ffffff;">Need help?</b><br>WhatsApp <a href="https://wa.me/917070372411" style="color:#ffffff;">70703 72411</a> or reply to this email.<br><br>ThermoX Solutions, Panki, Jharkhand 822122<br><a href="'+location.origin+'" style="color:#ffffff;">www.thermoxsolutions.in</a></td></tr></table></td></tr></table>';
  }
  /* sent straight to the address, then looked up, so the desk says what really happened */
  function post(o,to,more,q){
    var f=q||facts(o),v={subject:f.head+' ('+o.ref+')',body_html:letter(o,more,q),body:'<p>'+safe(f.head)+'. '+safe(f.say)+(more?' '+safe(more):'')+'</p>',email_to:to,auto_delete:false,message_type:'email_outgoing'};
    if(o.id){v.model='sale.order';v.res_id=o.id;}
    return kw('mail.mail','create',[v]).then(function(c){var id=Array.isArray(c)?c[0]:c;return kw('mail.mail','send',[[id]]).then(function(){return kw('mail.mail','read',[[id],['state','failure_reason']]);});}).then(function(r){if(r[0].state!=='sent')throw new Error('The email did not go. '+(r[0].failure_reason||'Please try again in a while.'));});
  }
  function save(o,x){
    return ask(Object.assign({a:'save',ref:o.ref,name:o.name,city:o.city,pin:o.pin,last4:o.phone.slice(-4),items:o.goods,placed:o.at},x)).then(function(p){book[o.ref]=p;if(!orders.some(function(q){return q.ref===o.ref;}))orders.unshift(o);draw();note(o.ref+': '+SAY[x.step]);if(p.amazon){if(x.step==='sent')atAmazon(o);}else tell(o);});
  }
  function quick(o,k){save(o,{step:k}).catch(function(e){note(e.message,true);});}

  /* a sheet over the page */
  function sheet(title,fill){
    var d=el('dialog','dk-sheet'),h=el('div','dk-top');h.append(el('h2','',title),btn('Close','dk-x',function(){d.close();}));d.append(h);fill(d);root.append(d);d.addEventListener('close',function(){d.remove();});d.addEventListener('click',function(e){if(e.target===d)d.close();});d.showModal();return d;
  }
  function field(t,v,o){var l=el('label'),i=el('input');l.append(el('span','',t),i);i.value=v||'';for(var k in o||{})i.setAttribute(k,o[k]);l.box=i;return l;}
  function send(o){
    var p=book[o.ref]||{},pick=p.courier||'';
    sheet('Send '+o.ref,function(d){
      var f=el('form'),g=el('div','dk-co'),n=field('Tracking number',p.awb,{autocomplete:'off',autocapitalize:'characters',maxlength:40}),w=field('Courier\u2019s name',CO.some(function(c){return c[0]===pick;})?'':pick,{maxlength:40}),u=field('Courier\u2019s tracking link',p.url,{inputmode:'url',placeholder:'https://'}),m=el('p','dk-err'),go=el('button','big','Save, it is on the way'),mob=o.phone.length===10?null:field('Customer\u2019s mobile number','',{inputmode:'numeric',maxlength:14});
      if(pick&&!CO.some(function(c){return c[0]===pick;}))pick='Other';
      function line(){var c=CO.filter(function(c){return c[0]===pick;})[0];w.hidden=pick!=='Other';if(c&&c[1])u.box.value=c[1].replace('{n}',encodeURIComponent(n.box.value.trim()));else if(pick==='Other'&&!p.url)u.box.value='';[].forEach.call(g.children,function(b){b.setAttribute('aria-pressed',String(b.textContent===pick));});}
      CO.forEach(function(c){g.append(btn(c[0],'',function(){pick=c[0];line();(pick==='Other'?w:n).box.focus();}));});
      n.box.addEventListener('input',line);go.type='submit';m.setAttribute('role','alert');
      f.append(el('p','dk-q','Which courier?'),g,w,n);if(mob&&!book[o.ref])f.append(mob);f.append(u,m,go);d.append(f);line();
      f.addEventListener('submit',function(e){e.preventDefault();var name=pick==='Other'?w.box.value.trim():pick;m.textContent='';if(!name){m.textContent='Choose the courier.';return;}if(!n.box.value.trim()){m.textContent='Write the tracking number.';n.box.focus();return;}
        if(mob&&!book[o.ref]){o.phone=mob.box.value.replace(/\D/g,'').slice(-10);if(o.phone.length!==10){m.textContent='Write the 10 digit mobile number.';return;}}
        go.disabled=true;save(o,{step:'sent',courier:name,awb:n.box.value.trim(),url:u.box.value.trim()}).then(function(){d.close();}).catch(function(x){go.disabled=false;m.textContent=x.message;});});
    });
  }
  function reach(o){sheet('Where has '+o.ref+' reached?',function(d){
    var f=el('form'),n=field('Town','',{list:'dk-towns',autocomplete:'off'}),dl=el('datalist'),m=el('p','dk-err'),go=el('button','big','Save');dl.id='dk-towns';TOWNS.forEach(function(t){var x=el('option');x.value=t.replace(/\b\w/g,function(c){return c.toUpperCase();});dl.append(x);});go.type='submit';
    f.append(el('p','dk-say','Look on the courier\u2019s page, and write the town it shows. The customer sees it on the map.'),n,dl,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();go.disabled=true;save(o,{step:'place',place:n.box.value.trim()}).then(function(){d.close();}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
  /* tell the customer: nothing goes out until one of these is pressed */
  function tell(o){sheet('Tell the customer',function(d){
    d.classList.add('wide');
    var seg=el('div','dk-seg'),a=el('div'),b=el('form'),t=el('textarea'),A=btn('WhatsApp','',function(){pick(true);}),B=btn('Email','',function(){pick(false);});
    seg.append(A,B);function pick(w){a.hidden=!w;b.hidden=w;A.setAttribute('aria-pressed',String(w));B.setAttribute('aria-pressed',String(!w));if(!w)show();}
    t.rows=13;t.value=words(o);t.setAttribute('aria-label','Message');
    a.append(t,btn('Send on WhatsApp','big wa',function(){window.open('https://wa.me/'+(o.phone?'91'+o.phone:'')+'?text='+encodeURIComponent(t.value),'_blank','noopener');}));
    var to=field('Customer\u2019s email',o.mail,{type:'email',autocomplete:'off',maxlength:120}),n=field('Add your own line, if you want','',{maxlength:300}),v=el('iframe','dk-see'),m=el('p','dk-err'),go=el('button','big','Send email');
    v.title='What the customer gets';v.setAttribute('sandbox','');m.setAttribute('role','alert');go.type='submit';b.noValidate=true;
    function show(){v.srcdoc='<body style="margin:0">'+letter(o,n.box.value.trim())+'</body>';}
    n.box.addEventListener('change',show);b.append(to,n,v,m,go);
    b.addEventListener('submit',function(e){e.preventDefault();var x=to.box.value.trim();m.textContent='';if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(x)){m.textContent='Write the customer\u2019s email address.';to.box.focus();return;}
      go.disabled=true;go.textContent='Sending';o.mail=x;post(o,x,n.box.value.trim()).then(function(){note('Email sent');go.textContent='Email sent';}).catch(function(e){go.disabled=false;go.textContent='Send email';m.textContent=e.message;});});
    d.append(seg,a,b,btn('Done','dk-later',function(){d.close();}));pick(true);});}
  /* ---- Amazon: its own order report, never its customers' inbox ---- */
  function pageAt(o){return 'https://sellercentral.amazon.in/orders-v3/order/'+encodeURIComponent(o.ref);}
  function atAmazon(o){sheet('Now tell Amazon',function(d){
    var p=book[o.ref],a=el('a','big','Open this order on Amazon');a.href=pageAt(o);a.target='_blank';a.rel='noopener';
    d.append(el('p','dk-say','Write the same courier and tracking number on Amazon, or it counts as a late order. Amazon then tells the customer by itself.'),el('p','dk-code',p.courier+' '+p.awb),a,btn('Copy the tracking number','big wa',function(){copy(p.awb);}),btn('Done','dk-later',function(){d.close();}));});}
  function copy(t){navigator.clipboard.writeText(t).then(function(){note('Copied');}).catch(function(){note('Could not copy. Select it and copy.',true);});}
  function home(o){return o.amz||o.ad||{};}
  function digits(o){var d=String(home(o).phone||'').replace(/\D/g,'');if(d.length!==10)d=d.replace(/^(91|0)/,'');return d;}
  function good(o){return /^[6-9]\d{9}$/.test(digits(o));}
  function lines(o){var z=home(o);return [z.name,z.addr,[o.city,z.state].filter(Boolean).join(', ')+' '+o.pin,z.phone?'Phone: '+z.phone:''].filter(function(x){return x&&x.trim();});}
  /* ---- a question before it is sent ---- */
  var ASK=[['number','The mobile number is not complete','The mobile number we got is not complete. Please send us the full 10 digit number, so that the courier can reach you.'],
    ['address','The address is not clear','The address we got is not complete. Please send us the house number, street, a landmark and the PIN code.'],
    ['both','Number and address, both','To send it, we need your full address with a landmark and PIN code, and your 10 digit mobile number, so that the courier can find you.']];
  function question(o){sheet('Ask the customer',function(d){
    var g=el('div','dk-co one'),t=el('textarea'),m=el('p','dk-err'),n=(o.name||'').trim().split(/\s+/)[0],pick=good(o)?'address':'number',f;
    m.setAttribute('role','alert');t.rows=8;t.setAttribute('aria-label','Message');
    function text(){
      var a=ASK.filter(function(x){return x[0]===pick;})[0];
      t.value=o.amz?'Hello '+n+',\n\nThank you for your order '+o.ref+'. '+a[2]+'\n\nPlease reply to this message today, so that your parcel is not late.\n\nThermoX Solutions'
        :'*ThermoX Solutions*\n\nHello '+n+',\n\nThank you for your order *'+o.ref+'*. '+a[2]+'\n\nWe have this now:\n'+lines(o).join('\n')+'\n\nPlease reply here.';
      [].forEach.call(g.children,function(b,i){b.setAttribute('aria-pressed',String(ASK[i][0]===pick));});
      f={k:'ask',hi:n,head:pick==='number'?'Please send us your mobile number':'Please check your address',say:a[2],rows:[['Order number',o.ref],['Item',o.goods],['We have this now',lines(o).join(', ')]].filter(function(r){return r[1];}),link:'https://wa.me/917070372411?text='+encodeURIComponent('Order '+o.ref+': '),go:'Reply on WhatsApp'};
    }
    ASK.forEach(function(x){g.append(btn(x[1],'',function(){pick=x[0];text();}));});text();d.append(g,t);
    if(o.amz){
      var s=el('ol','dk-steps');s.append(el('li','','Press the button. The message is copied, and Amazon opens on this order.'),el('li','','Choose \u201cConfirm order details\u201d, paste the message and send.'),el('li','','When the answer comes, press Correct the address here.'));
      d.append(btn('Copy the message and open Amazon','big',function(){copy(t.value);window.open('https://sellercentral.amazon.in/messaging/contact?orderID='+encodeURIComponent(o.ref)+'&marketplaceID=A21TJRUUN4KGV','_blank','noopener');}),s,el('p','dk-say','Amazon wants its customers to be asked only through Amazon, not on WhatsApp.'));
    }else{
      var r=el('div','dk-two');if(good(o))r.append(btn('Send on WhatsApp','big wa',function(){window.open('https://wa.me/91'+digits(o)+'?text='+encodeURIComponent(t.value),'_blank','noopener');}));
      if(o.mail)r.append(btn('Send by email','big',function(){var b=this;b.disabled=true;m.textContent='';post(o,o.mail,'',f).then(function(){note('Email sent');b.textContent='Email sent';}).catch(function(e){b.disabled=false;m.textContent=e.message;});}));
      if(!r.children.length)m.textContent='There is no working number and no email for this order.';d.append(r,m);
    }
    d.append(btn('Done','dk-later',function(){d.close();}));});}
  /* the "Ship to" box of an Amazon order page, copied as it is */
  function shipTo(t){
    var L=t.replace(/\u00a0/g,' ').split(/\r?\n/).map(function(x){return x.trim();}).filter(function(x){return x&&!/^(ship to|contact buyer:?|delivery address)$/i.test(x);}),v={},ph=t.match(/Phone:?\s*([+\d][\d\s-]*)/i),k=-1;
    L.forEach(function(x,i){if(k<0&&/\b\d{6}$/.test(x)&&i>0)k=i;});if(k<1)return null;
    var m=L[k].match(/^(.*?)[,\s]*(\d{6})$/),c=m[1].split(',');v.pin=m[2];v.city=c[0].trim();v.state=c.slice(1).join(',').trim();v.name=L[0];v.addr=L.slice(1,k).join(', ');v.phone=ph?ph[1].trim():'';return v;
  }
  function correct(o){sheet(o.amz.addr?'Correct the address':'Add the address',function(d){
    var z=o.amz,f=el('form'),a=field('Name',z.name,{maxlength:80}),b=field('House, street, landmark',z.addr,{maxlength:300}),c=field('Town',o.city,{maxlength:40}),s=field('State',z.state,{maxlength:40}),p=field('PIN code',o.pin,{inputmode:'numeric',maxlength:6}),h=field('Mobile number',good(o)?digits(o):'',{inputmode:'tel',maxlength:16,placeholder:'10 digits'}),m=el('p','dk-err'),go=el('button','big','Save');
    go.type='submit';m.setAttribute('role','alert');
    if(!z.addr){
      var q=el('label'),t=el('textarea'),l=el('a','','Open the order on Amazon');l.href=pageAt(o);l.target='_blank';l.rel='noopener';l.className='dk-out';t.rows=4;q.append(el('span','','Paste the \u201cShip to\u201d box here'),t);d.append(l,q);
      t.addEventListener('input',function(){var v=shipTo(t.value);if(!v)return;a.box.value=v.name;b.box.value=v.addr;c.box.value=v.city;s.box.value=v.state;p.box.value=v.pin;var n=v.phone.replace(/\D/g,'');if(n.length!==10)n=n.replace(/^91/,'');h.box.value=n;m.textContent=/^[6-9]\d{9}$/.test(n)?'':n?'Filled. The number has only '+n.length+' digits.':'Filled. Write the mobile number.';});
    }
    f.append(a,b,c,s,p,h,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();m.textContent='';go.disabled=true;ask({a:'fix',ref:o.ref,name:a.box.value,addr:b.box.value,city:c.box.value,state:s.box.value,pin:p.box.value,phone:h.box.value}).then(function(v){book[o.ref]=v;o.amz=v.amazon;o.name=v.amazon.name;o.city=v.city;o.pin=v.pin;d.close();draw();note('Saved');}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
  /* a slip for the parcel: to, from, and what is in it */
  function slipPage(o){
    var L=lines(o);
    return '<!doctype html><meta charset="utf-8"><title>'+safe(o.ref)+'</title><style>@page{size:100mm 150mm;margin:5mm}body{font-family:Arial,sans-serif;margin:0;color:#000}h1{font-size:12pt;margin:0 0 2mm}.to{border:.5mm solid #000;padding:4mm;margin:0 0 4mm;overflow-wrap:anywhere}.to b{font-size:17pt;display:block;margin:0 0 1mm}.to p{font-size:13pt;line-height:1.35;margin:0}.fr{font-size:10pt;line-height:1.4;margin:0 0 4mm}.it{border-top:.3mm solid #000;padding:3mm 0 0;font-size:10pt;line-height:1.4}</style><div class="to"><h1>To</h1><b>'+safe(L[0])+'</b>'+L.slice(1).map(function(x){return '<p>'+safe(x)+'</p>';}).join('')+'</div><div class="fr"><b>From</b><br>ThermoX Solutions<br>Plot No 2772, Old Block Road, Ambedkar Chowk<br>Panki 822122, Palamu, Jharkhand<br>Phone: 99344 08002</div><div class="it">Order '+safe(o.ref)+'<br>'+safe(o.goods)+'</div>';
  }
  function slip(o){
    var f=el('iframe');f.title='Address slip';f.style.cssText='position:fixed;width:0;height:0;border:0';
    f.addEventListener('load',function(){f.contentWindow.focus();f.contentWindow.print();setTimeout(function(){f.remove();},60000);});f.srcdoc=slipPage(o);document.body.append(f);
  }
  /* the report is a text file with tabs, or commas when it was saved from Excel; one line for each item */
  function cells(t){
    t=t.replace(/^\uFEFF/,'');
    if(t.split(/\r?\n/)[0].indexOf('\t')>-1)return t.split(/\r?\n/).filter(function(l){return l.trim();}).map(function(l){return l.split('\t').map(function(c){return c.trim().replace(/^"(.*)"$/,'$1').replace(/""/g,'"');});});
    var out=[],row=[],c='',q=false;
    for(var i=0;i<t.length;i++){var h=t[i];if(q){if(h==='"'){if(t[i+1]==='"'){c+='"';i++;}else q=false;}else c+=h;}else if(h==='"')q=true;else if(h===','){row.push(c.trim());c='';}else if(h==='\n'){row.push(c.trim());out.push(row);row=[];c='';}else if(h!=='\r')c+=h;}
    if(c||row.length){row.push(c.trim());out.push(row);}return out.filter(function(r){return r.join('');});
  }
  function report(t){
    var T=cells(t),H=(T[0]||[]).map(function(h){return h.toLowerCase().replace(/[\s_]+/g,'-');}),by={},list=[];
    function at(r,names){for(var i=0;i<names.length;i++){var j=H.indexOf(names[i]);if(j>-1&&r[j])return r[j];}return '';}
    if(H.indexOf('order-id')<0&&H.indexOf('amazon-order-id')<0)throw new Error('This is not an Amazon order report. Take the file from Orders, Order reports, FBM Orders.');
    if(H.indexOf('ship-address-1')<0)throw new Error('This report has no address in it. Take the one under FBM Orders.');
    T.slice(1).forEach(function(r){
      var ref=at(r,['order-id','amazon-order-id']),n=Number(at(r,['quantity-purchased','quantity-to-ship','quantity']))||0,o=by[ref],pn=at(r,['product-name','title','sku']);
      if(!/^\d{3}-\d{7}-\d{7}$/.test(ref)||/cancel/i.test(at(r,['order-status']))||n<1)return;
      if(!o){o=by[ref]={ref:ref,name:at(r,['recipient-name','buyer-name']),addr:['ship-address-1','ship-address-2','ship-address-3'].map(function(k){return at(r,[k]);}).filter(Boolean).join(', '),phone:at(r,['ship-phone-number','buyer-phone-number']),city:at(r,['ship-city']),state:at(r,['ship-state']),pin:at(r,['ship-postal-code']),placed:Date.parse(at(r,['purchase-date']))||Date.now(),shipby:Date.parse(at(r,['latest-ship-date','promise-date','ship-by-date']))||null,qty:0,items:[]};list.push(o);}
      o.qty+=n;o.items.push(n+' x '+(pn.length>90?pn.slice(0,90).replace(/\s+\S*$/,''):pn));
    });
    list.forEach(function(o){o.items=o.items.join(', ');});return list;
  }
  var SCRIPT="/**\n * Amazon orders to the ThermoX dispatch desk.\n *\n * Every five minutes it looks for Amazon's own \"Sold, ship now\" mail and\n * hands its text to the desk, which reads the order number, the item, the\n * quantity and the last day to send it. It can only read mail, and it asks\n * for nothing but those mails.\n *\n * Run start() once. The pairing code works one time, for a day; the key it\n * is exchanged for is kept in this project's Script Properties.\n */\nconst DESK = 'https://billops360.thermoxsolutions.workers.dev/__parcel';\nconst PAIR = '{{PAIR}}';\nconst FIND = 'from:seller-notification@amazon.in subject:\"Sold, ship now\"';\n\nfunction start() {\n  const props = PropertiesService.getScriptProperties();\n  if (!props.getProperty('INBOX_KEY')) props.setProperty('INBOX_KEY', desk_({ a: 'join', code: PAIR }).key);\n  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));\n  ScriptApp.newTrigger('look').timeBased().everyMinutes(5).create();\n  look();\n}\n\nfunction look() {\n  const props = PropertiesService.getScriptProperties();\n  const key = props.getProperty('INBOX_KEY');\n  if (!key) throw new Error('Run start() first.');\n  const seen = JSON.parse(props.getProperty('SEEN') || '[]');\n  const found = (Gmail.Users.Messages.list('me', { q: FIND + (seen.length ? ' newer_than:3d' : ' newer_than:7d'), maxResults: 50 }).messages || []).map((m) => m.id);\n  const fresh = found.filter((id) => seen.indexOf(id) < 0).reverse();\n  let bad = '';\n  fresh.forEach((id) => {\n    try {\n      desk_({ a: 'mail', key: key, text: words_(Gmail.Users.Messages.get('me', id, { format: 'full' }).payload).slice(0, 5000) });\n      seen.push(id);\n    } catch (err) { bad = err.message; }\n  });\n  props.setProperty('SEEN', JSON.stringify(seen.slice(-200)));\n  if (!fresh.length) desk_({ a: 'mail', key: key, text: '' });\n  if (bad) throw new Error(bad);\n}\n\nfunction desk_(ask) {\n  const reply = UrlFetchApp.fetch(DESK, { method: 'post', contentType: 'text/plain', payload: JSON.stringify(ask), muteHttpExceptions: true });\n  const said = JSON.parse(reply.getContentText());\n  if (!said.ok) throw new Error(said.message);\n  return said.data;\n}\n\n/* the plain text of a mail, or its page with the tags taken off */\nfunction words_(part) {\n  const all = [];\n  (function walk(p) { all.push(p); (p.parts || []).forEach(walk); })(part);\n  const of = (type) => all.filter((p) => p.mimeType === type && p.body && p.body.data)\n    .map((p) => Utilities.newBlob(typeof p.body.data === 'string' ? Utilities.base64DecodeWebSafe(p.body.data) : p.body.data).getDataAsString('UTF-8')).join('\\n');\n  const plain = of('text/plain');\n  if (/Order ID/i.test(plain)) return plain;\n  return of('text/html').replace(/<(style|script|head)[\\s\\S]*?<\\/\\1>/gi, ' ').replace(/<\\/(p|div|tr|td|li|h\\d)>|<br[^>]*>/gi, '\\n').replace(/<[^>]+>/g, ' ')\n    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, \"'\").replace(/&quot;/g, '\"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');\n}\n",SETTINGS="{\n  \"timeZone\": \"Asia/Kolkata\",\n  \"exceptionLogging\": \"STACKDRIVER\",\n  \"runtimeVersion\": \"V8\",\n  \"dependencies\": { \"enabledAdvancedServices\": [{ \"userSymbol\": \"Gmail\", \"serviceId\": \"gmail\", \"version\": \"v1\" }] },\n  \"oauthScopes\": [\n    \"https://www.googleapis.com/auth/gmail.readonly\",\n    \"https://www.googleapis.com/auth/script.external_request\",\n    \"https://www.googleapis.com/auth/script.scriptapp\"\n  ]\n}\n";
  /* the free Google script that reads Amazon's order mails */
  function auto(d){
    var x=el('div','dk-auto'),h=el('p','dk-q','Looking');x.append(h);d.append(x);
    ask({a:'inbox'}).then(function(v){
      var ok=v.on&&v.at&&Date.now()-v.at<3600000;x.classList.toggle('on',!!ok);
      h.textContent=ok?'New orders come by themselves. Last looked: '+day(v.at,1)+'.':v.on?'The mail reader has stopped. It last looked '+(v.at?day(v.at,1):'never')+'.':'New orders can come here by themselves, from Amazon\u2019s \u201cSold, ship now\u201d mail. It is free.';
      if(ok){x.append(el('p','dk-say','The mail has no address. Add it with \u201cAdd the address\u201d on the order, or bring the file below.'));return;}
      var s=el('ol','dk-steps'),a=el('a','','Open Google Apps Script'),one=el('li');a.href='https://script.google.com/home/projects/create';a.target='_blank';a.rel='noopener';one.append(a,' with the Google account that gets Amazon\u2019s mails.');
      s.append(one,el('li','','Project Settings: tick \u201cShow appsscript.json\u201d. In that file put the settings from the second button.'),el('li','','In Code.gs put the script from the first button.'),el('li','','Choose start, press Run, and allow it to read the mail.'));
      x.append(s,btn('Copy the script','',function(){ask({a:'pair'}).then(function(c){copy(SCRIPT.replace('{{PAIR}}',c.code));}).catch(function(e){note(e.message,true);});}),btn('Copy the settings','',function(){copy(SETTINGS);}));
    }).catch(function(e){h.textContent=e.message;});
  }
  function bring(){sheet('Orders from Amazon',function(d){
    auto(d);d.append(el('h3','dk-h3','Bring the address and number from a file'));
    var l=el('label','dk-file'),i=el('input'),m=el('p','dk-err'),a=el('a','','Open Amazon order reports'),s=el('ol','dk-steps'),one=el('li');
    i.type='file';i.accept='.txt,.csv,.tsv,text/plain,text/csv';m.setAttribute('role','alert');a.href='https://sellercentral.amazon.in/order-reports-and-feeds/reports/fbmOrders';a.target='_blank';a.rel='noopener';
    one.append(a,'. Stay on FBM Orders.');s.append(one,el('li','','Choose the days, press Request, wait a minute, press Refresh, then Download.'),el('li','','Choose that file here. An order that is already on the desk is not added twice.'));
    l.append(el('span','','Choose the file'),i);d.append(s,l,m,el('p','dk-say','The address and number are for the parcel only. They are wiped from here a month after delivery.'));
    i.addEventListener('change',function(){
      var f=i.files[0];if(!f)return;m.textContent='';if(f.size>5e6){m.textContent='This file is too big for an order report.';return;}
      f.text().then(function(t){
        var L=report(t),add=0,had=0;if(!L.length)throw new Error('There is no order in this file.');i.disabled=true;
        function go(n){return n>=L.length?null:ask({a:'amazon',orders:L.slice(n,n+4)}).then(function(r){add+=r.added;had+=r.known;return go(n+4);});}
        return Promise.resolve(go(0)).then(load).then(function(){tab='new';draw();d.close();note(add+(add===1?' order':' orders')+' added'+(had?', '+had+' already here':''));});
      }).catch(function(e){i.disabled=false;i.value='';m.textContent=e.message;});
    });});}
  function hand(){sheet('Add a parcel',function(d){
    var f=el('form'),a=field('Order number','',{placeholder:'Any number of your own',maxlength:24}),b=field('Customer\u2019s name',''),c=field('Mobile number','',{inputmode:'numeric',maxlength:14}),e1=field('Town',''),p=field('PIN code','',{inputmode:'numeric',maxlength:6}),i=field('What is in it',''),m=el('p','dk-err'),go=el('button','big','Next, choose the courier');go.type='submit';f.append(a,b,c,e1,p,i,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();var r=a.box.value.trim().toUpperCase().replace(/\s/g,''),ph=c.box.value.replace(/\D/g,'').slice(-10);if(!r||!b.box.value.trim()||ph.length!==10||!e1.box.value.trim()){m.textContent='Fill the order number, name, 10 digit mobile and town.';return;}
      d.close();send({ref:r,name:b.box.value.trim(),phone:ph,city:e1.box.value.trim(),pin:p.box.value,goods:i.box.value,at:Date.now(),hand:true});});});}

  function card(o){
    var c=el('article','dk-card'),p=book[o.ref],k=kind(o),h=el('div','dk-h'),t=el('div');
    t.append(el('h3','',o.ref+'  '+(o.name||'')),el('p','',[o.city?o.city+(o.pin?' '+o.pin:''):'',day(o.at),o.total?rs(o.total):''].filter(Boolean).join(', ')));h.append(t);
    if(o.pay)h.append(el('span','dk-pay '+o.pay.toLowerCase().replace(/\s/g,''),o.pay));c.append(h);if(o.goods)c.append(el('p','dk-goods',o.goods));
    if(o.amz){var by=o.amz.shipby;if(!k&&by)c.append(el('p',by<Date.now()+43200000?'dk-old':'dk-goods',(by<Date.now()?'It was to go by ':'Send by ')+day(by)));
}
    if(o.amz&&!o.amz.addr&&group(o)!=='end'){var na=el('div','dk-ad none');na.append(el('p','','The address is on Amazon.'),btn('Add the address','',function(){correct(o);}));c.append(na);}
    if(home(o).addr){
      if(!good(o)&&group(o)!=='end')c.append(el('p','dk-old',digits(o)?'The mobile number is not complete: '+digits(o).length+' digits.':'There is no mobile number.'));
      var ad=el('details','dk-ad');ad.append(el('summary','','Address and number'));lines(o).forEach(function(x){ad.append(el('p','',x));});ad.append(btn('Print address slip','',function(){slip(o);}),btn('Copy','',function(){copy(lines(o).join('\n'));}));if(o.amz)ad.append(btn('Correct the address','',function(){correct(o);}));c.append(ad);}
    if(p&&k){var l=p.steps[p.steps.length-1],s=el('p','dk-at '+k);s.append(el('b','',SAY[k]+(l.place?' '+l.place:'')),' '+day(l.at,1)+(p.awb?', '+p.courier+' '+p.awb:''));c.append(s);
      if(group(o)==='way'&&Date.now()-l.at>3*86400000)c.append(el('p','dk-old','No news for '+Math.floor((Date.now()-l.at)/86400000)+' days. Look at the courier\u2019s page.'));}
    var r=el('div','dk-do'),add=function(x,q,f){r.append(btn(x,q,f));};
    if(!k){add('Packed','one',function(){if(!o.amz&&o.phone.length!==10){note('This order has no mobile number. Use Send with courier.',true);return;}quick(o,'packed');});add('Send with courier','',function(){send(o);});}
    if(k==='packed')add('Send with courier','one',function(){send(o);});
    if(k==='sent'||k==='place'||k==='fail'){add('Out for delivery','one',function(){quick(o,'out');});add('Reached a town','',function(){reach(o);});add('Delivered','',function(){quick(o,'done');});}
    if(k==='out'){add('Delivered','one',function(){quick(o,'done');});add('Could not deliver','',function(){quick(o,'fail');});}
    if(group(o)!=='end'&&home(o).addr)add('Ask the customer','',function(){question(o);});
    c.append(r);
    if(p){var m=el('div','dk-more');if(o.amz){var am=el('a','','Order on Amazon');am.href=pageAt(o);am.target='_blank';am.rel='noopener';m.append(am);}if(p.url){var a=el('a','',p.courier+' page');a.href=p.url;a.target='_blank';a.rel='noopener';m.append(a);}
      var v=el('a','','What the customer sees');v.href=pageOf(o);v.target='_blank';if(!o.amz)m.append(v,btn('Message again','',function(){tell(o);}));
      if(p.awb&&group(o)==='way')m.append(btn('Change courier or number','',function(){send(o);}));if(k==='fail')m.append(btn('Coming back to us','',function(){quick(o,'back');}));
      if(!k)m.append(btn('Remove from desk','',function(){ask({a:'drop',ref:o.ref}).then(function(){delete book[o.ref];orders=orders.filter(function(q){return q.ref!==o.ref;});draw();note(o.ref+' removed');}).catch(function(e){note(e.message,true);});}));
      if(k)m.append(btn('Undo last step','',function(){ask({a:'undo',ref:o.ref}).then(function(n){if(n)book[o.ref]=n;else delete book[o.ref];draw();note(o.ref+': last step taken back');}).catch(function(e){note(e.message,true);});}));c.append(m);}
    return c;
  }
  var list=el('div','dk-list'),tabs=el('div','dk-tabs');tabs.setAttribute('role','group');
  function draw(){
    var near=Date.now()-14*86400000,all=orders.filter(function(o){return book[o.ref]||old||o.at>near;}),by={new:[],packed:[],way:[],end:[]};all.forEach(function(o){by[group(o)].push(o);});
    tabs.replaceChildren.apply(tabs,[['new','To pack'],['packed','To send'],['way','On the way'],['end','Finished']].map(function(t){var b=btn(t[1],'',function(){tab=t[0];draw();});b.append(el('i','',String(by[t[0]].length)));b.setAttribute('aria-pressed',String(tab===t[0]));return b;}));
    var q=find.trim().toLowerCase(),show=q?all.filter(function(o){return [o.ref,o.name,o.city,o.phone,(book[o.ref]||{}).awb].join(' ').toLowerCase().indexOf(q)>-1;}):by[tab];
    list.replaceChildren.apply(list,show.map(card));if(!show.length)list.append(el('p','dk-none',q?'Nothing matches that.':{new:'No new orders to pack.',packed:'Nothing is waiting for the courier.',way:'Nothing is on the way.',end:'Nothing finished yet.'}[tab]));
    if(tab==='new'&&!old&&!q)list.append(btn('Show older orders','dk-later',function(){old=true;draw();}));
  }
  function heads(){var b=el('div','dk-heads');b.append(btn('Orders from Amazon','',bring),btn('Add a parcel','one',hand));return b;}
  function start(){
    var h=el('header','dk-head'),s=el('input','dk-find');s.type='search';s.placeholder='Order, name, town or tracking number';s.setAttribute('aria-label','Find an order');s.addEventListener('input',function(){find=s.value;draw();});
    h.append(el('h1','','Dispatch desk'),heads());root.replaceChildren(h,s,tabs,list);list.append(el('p','dk-none','Bringing your orders'));
    unlock().then(load).then(draw).then(function(){setInterval(function(){if(document.hidden||root.querySelector('dialog,.dk-ad[open]')||document.activeElement&&document.activeElement.classList.contains('dk-find'))return;load().then(draw).catch(function(){});},180000);}).catch(function(e){list.replaceChildren(el('p','dk-none',/session|access|not allowed|denied/i.test(e.message)?'Sign in as the owner to open the desk.':'It did not open: '+e.message));var a=el('a','dk-sign','Sign in');a.href='/web/login?redirect=/dispatch';list.append(a);});
    setInterval(function(){if(!document.hidden&&KEY&&!root.querySelector('dialog'))load().then(draw).catch(function(){});},180000);
  }
  if(window.DESKTEST)window.DESKTEST(function(o,b){orders=o;book=b;var h=el('header','dk-head');h.append(el('h1','','Dispatch desk'),heads());root.replaceChildren(h,tabs,list);draw();return {send:send,tell:tell,report:report,bring:bring,atAmazon:atAmazon,question:question,shipTo:shipTo,correct:correct,letter:letter,slipPage:slipPage,tab:function(t){tab=t;draw();}};});else start();
})();
