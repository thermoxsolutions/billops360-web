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
    var z=o.amz,f=el('form'),a=field('Name',z.name,{maxlength:80}),b=field('House, street, landmark',z.addr,{maxlength:300}),c=field('Town',o.city,{maxlength:40}),s=field('State',z.state,{maxlength:40}),p=field('PIN code',o.pin,{inputmode:'numeric',maxlength:6}),h=field('Mobile number',good(o)?digits(o):'',{inputmode:'tel',maxlength:16,placeholder:'10 digits'}),m=el('p','dk-err'),go=el('button','big','Save'),pw=z.pay||'',pb=el('div','dk-chips');
    [['Paid','Paid on Amazon'],['COD','Cash on delivery']].forEach(function(x){var b=btn(x[1],'',function(){pw=x[0];[].forEach.call(pb.children,function(y,i){y.setAttribute('aria-pressed',String((i?'COD':'Paid')===pw));});});b.setAttribute('aria-pressed',String(pw===x[0]));pb.append(b);});
    go.type='submit';m.setAttribute('role','alert');
    if(!z.addr){
      var q=el('label'),t=el('textarea'),l=el('a','','Open the order on Amazon');l.href=pageAt(o);l.target='_blank';l.rel='noopener';l.className='dk-out';t.rows=4;q.append(el('span','','Paste the \u201cShip to\u201d box here'),t);d.append(l,q);
      t.addEventListener('input',function(){var v=shipTo(t.value);if(!v)return;a.box.value=v.name;b.box.value=v.addr;c.box.value=v.city;s.box.value=v.state;p.box.value=v.pin;var n=v.phone.replace(/\D/g,'');if(n.length!==10)n=n.replace(/^91/,'');h.box.value=n;m.textContent=/^[6-9]\d{9}$/.test(n)?'':n?'Filled. The number has only '+n.length+' digits.':'Filled. Write the mobile number.';});
    }
    f.append(a,b,c,s,p,h,pb,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();m.textContent='';go.disabled=true;ask({a:'fix',ref:o.ref,name:a.box.value,addr:b.box.value,city:c.box.value,state:s.box.value,pin:p.box.value,phone:h.box.value,pay:pw}).then(function(v){book[o.ref]=v;o.amz=v.amazon;o.name=v.amazon.name;o.city=v.city;o.pin=v.pin;d.close();draw();note('Saved');}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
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
      if(!o){o=by[ref]={ref:ref,name:at(r,['recipient-name','buyer-name']),addr:['ship-address-1','ship-address-2','ship-address-3'].map(function(k){return at(r,[k]);}).filter(Boolean).join(', '),phone:at(r,['ship-phone-number','buyer-phone-number']),city:at(r,['ship-city']),state:at(r,['ship-state']),pin:at(r,['ship-postal-code']),placed:Date.parse(at(r,['purchase-date']))||Date.now(),total:0,pay:/cod|cash/i.test(at(r,['payment-method','payment-method-details']))||Number(at(r,['cod-collectible-amount']))>0?'COD':at(r,['payment-method','payment-method-details','already-paid'])?'Paid':'',shipby:Date.parse(at(r,['latest-ship-date','promise-date','ship-by-date']))||null,qty:0,items:[]};list.push(o);}
      o.total+=['item-price','item-tax','shipping-price','shipping-tax'].reduce(function(a,k){return a+(Number(at(r,[k]))||0);},0);o.qty+=n;o.items.push(n+' x '+(pn.length>90?pn.slice(0,90).replace(/\s+\S*$/,''):pn));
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
    t.append(el('h3','',o.ref+'  '+(o.name||'')),el('p','',[o.city?o.city+(o.pin?' '+o.pin:''):'',day(o.at),money(o)?rs(money(o)):''].filter(Boolean).join(', ')));h.append(t);
    var bd=el('div','dk-bs'),pw=pays(o);bd.append(el('span','dk-pay'+(o.amz?' amazon':''),o.amz?'Amazon':o.id?'Website':'By hand'));if(pw&&pw!=='Amazon')bd.append(el('span','dk-pay '+pw.toLowerCase().replace(/\s/g,''),pw));h.append(bd);c.append(h);if(o.goods)c.append(el('p','dk-goods',o.goods));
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
    if(p&&pays(o)==='COD'&&k&&k!=='packed'&&k!=='back')add(p.got?'COD money came '+day(p.got):'COD money came',p.got?'on':'',function(){ask({a:'money',ref:o.ref,got:!p.got}).then(function(v){book[o.ref]=v;draw();note(v.got?rs(money(o))+' received':'Taken back');}).catch(function(e){note(e.message,true);});});
    if(unpaid(o)&&good(o))add('Ask to pay','one',function(){window.open('https://wa.me/91'+digits(o)+'?text='+encodeURIComponent('Hello '+(o.name||'').split(/\s+/)[0]+', this is ThermoX Solutions. Your order '+o.ref+' for '+rs(o.total)+' is saved, but the payment did not go through. Shall I help you to pay, or do you want cash on delivery?'),'_blank','noopener');});
    c.append(r);
    if(p){var m=el('div','dk-more');if(o.amz){var am=el('a','','Order on Amazon');am.href=pageAt(o);am.target='_blank';am.rel='noopener';m.append(am);}if(p.url){var a=el('a','',p.courier+' page');a.href=p.url;a.target='_blank';a.rel='noopener';m.append(a);}
      var v=el('a','','What the customer sees');v.href=pageOf(o);v.target='_blank';if(!o.amz)m.append(v,btn('Message again','',function(){tell(o);}));
      if(p.awb&&group(o)==='way')m.append(btn('Change courier or number','',function(){send(o);}));if(k==='fail')m.append(btn('Coming back to us','',function(){quick(o,'back');}));
      if(!k)m.append(btn('Remove from desk','',function(){ask({a:'drop',ref:o.ref}).then(function(){delete book[o.ref];orders=orders.filter(function(q){return q.ref!==o.ref;});draw();note(o.ref+' removed');}).catch(function(e){note(e.message,true);});}));
      if(k)m.append(btn('Undo last step','',function(){ask({a:'undo',ref:o.ref}).then(function(n){if(n)book[o.ref]=n;else delete book[o.ref];draw();note(o.ref+': last step taken back');}).catch(function(e){note(e.message,true);});}));c.append(m);}
    return c;
  }
  /* ---- people to call: every place a number or a message is left, one row for each person ---- */
  var people=[],view='today',from='all',lt='new',DAYMS=86400000,HOUR=3600000;
  /* our own numbers are not leads */
  var OURS=['7070372411','9934408002','7488003493','thermoxsolutions@gmail.com'];
  /* ---- repairs: booked on the website, collected, repaired, sent back ---- */
  var REP=[],rt='new';
  var RS={booked:'New booking',pick:'Pickup is booked',in:'Reached us',price:'Waiting for the yes',yes:'Said yes to the price',no:'Said no to the price',fixed:'Repaired',out:'On the way back',done:'Back with the customer',off:'Cancelled'};
  var RT=[['new','New',['booked']],['come','Coming',['pick']],['here','With us',['in','yes','no','fixed']],['ask','Waiting for yes',['price']],['way','Going back',['out']],['end','Finished',['done','off']]];
  function rl(x){return x.steps[x.steps.length-1];}
  function repIn(t){var k=RT.filter(function(a){return a[0]===t;})[0][2];return REP.filter(function(x){return k.indexOf(rl(x).kind)>-1;}).sort(function(a,b){return t==='end'?b.changed-a.changed:a.changed-b.changed;});}
  function loadRepairs(){return ask({a:'repairs'}).then(function(l){REP=l;});}
  function repLink(x){return location.origin+'/repair?r='+x.ref+'&k='+x.k;}
  function repWords(x){
    var l=rl(x),what=({'PCB or board':'board','Something else':'machine'}[x.kind]||x.kind.toLowerCase())+(x.model?' ('+x.model+')':''),t={
      booked:'We have your repair booking for the '+what+'.\nFault: '+x.fault+'\n\nPlease send a photo or a short video of the fault here. Often it is only a setting. If it has to come to us, we tell you the courier charge and the day of the pickup.',
      pick:'The courier comes to you on *'+day(l.day)+'*'+(l.courier?' ('+l.courier+(l.awb?', '+l.awb:'')+')':'')+'.\nPlease keep the box packed, and write *'+x.ref+'* on it.\n\nHow to pack it:\n'+location.origin+'/repair#pack',
      in:'Your '+what+' has reached us. We check it now and tell you the price before we repair anything.',
      price:'We have checked your '+what+'.\nWhat is wrong: '+l.note+'\nPrice of the repair: *'+(l.cost?rs(l.cost):'Free')+'*\n\nPlease say yes or no on your repair page:',
      yes:'Thank you. We have your yes, and the work starts now.',no:'As you wished, we do not repair it. We send it back to you.',
      fixed:'Your '+what+' is repaired. We are packing it for the way back.',
      out:'Your '+what+' is on the way back to you with '+l.courier+'.\nTracking number: *'+l.awb+'*'+(l.url?'\n'+l.url:''),
      done:'Your '+what+' is back with you. If anything is not right, please write to us here.',off:'Your repair booking is cancelled.'}[l.kind];
    return '*ThermoX Solutions*\n\nHello '+(x.hi||'')+', your repair number is *'+x.ref+'*.\n\n'+t+(l.kind==='off'?'':(l.kind==='price'?'\n':'\n\nSee how far it is:\n')+repLink(x));
  }
  function repTell(x){if(!x.phone){note('The number was wiped a month after the repair.',true);return;}sheet('Tell '+(x.hi||'the customer'),function(d){var w=repWords(x),a=el('a','big wa','Open WhatsApp');a.href='https://wa.me/91'+x.phone+'?text='+encodeURIComponent(w);a.target='_blank';a.rel='noopener';a.addEventListener('click',function(){setTimeout(function(){d.close();},300);});d.append(el('p','dk-letter',w),a);});}
  function repPut(v){REP=REP.map(function(x){return x.ref===v.ref?v:x;});draw();}
  function repStep(x,o,quiet){return ask(Object.assign({a:'repair-step',ref:x.ref},o)).then(function(v){repPut(v);note(x.ref+': '+RS[o.step]);if(!quiet)repTell(v);});}
  function repQuick(x,k){repStep(x,{step:k}).catch(function(e){note(e.message,true);});}
  function repForm(x,title,fill){sheet(title,function(d){var f=el('form'),m=el('p','dk-err'),go=el('button','big','Save');go.type='submit';m.setAttribute('role','alert');d.append(el('p','dk-say',[x.ref,x.name,x.kind+(x.model?' '+x.model:'')].filter(Boolean).join(', ')));var read=fill(f);f.append(m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();m.textContent='';var o=read();if(typeof o==='string'){m.textContent=o;return;}go.disabled=true;repStep(x,o,true).then(function(){d.close();repTell(REP.filter(function(q){return q.ref===x.ref;})[0]);}).catch(function(y){go.disabled=false;m.textContent=y.message;});});});}
  function repPick(x){repForm(x,'Book the pickup',function(f){var t=new Date(Date.now()+DAYMS),iso=new Date(t-t.getTimezoneOffset()*60000).toISOString().slice(0,10),a=field('Day of the pickup',iso,{type:'date'}),c=choose('Courier','Not decided yet',CO.map(function(q){return q[0];}),''),n=field('Pickup or tracking number','',{maxlength:40,autocomplete:'off'});
    f.append(el('p','dk-say','Book the pickup on your courier\u2019s own website first. The customer wants it: '+(x.time||'any time').toLowerCase()+'.'),a,c,n);return function(){return a.box.value?{step:'pick',day:+new Date(a.box.value+'T10:00:00'),courier:c.box.value,awb:n.box.value}:'Choose the day.';};});}
  function repPrice(x){var old=x.steps.filter(function(s){return s.kind==='price';}).pop();repForm(x,'Tell the price',function(f){var a=field('What is wrong with it?',old?old.note:'',{maxlength:300,placeholder:'For example: the print head is worn'}),b=field('Price of the repair, with everything (\u20b9)',old?old.cost:'',{inputmode:'numeric',maxlength:7});
    f.append(a,b,el('p','dk-say','Count the way back in the price, so that nothing is added later. Write 0 if it is free.'));return function(){var v=b.box.value.replace(/[^\d]/g,'');return !a.box.value.trim()?'Write what is wrong with it.':v===''?'Write the price.':{step:'price',note:a.box.value,cost:Number(v)};};});}
  function repOut(x){repForm(x,'Send it back',function(f){var c=choose('Courier','Choose',CO.map(function(q){return q[0];}),''),o=field('Courier\u2019s name','',{maxlength:40}),n=field('Tracking number','',{maxlength:40,autocomplete:'off',autocapitalize:'characters'});o.hidden=true;c.box.addEventListener('change',function(){o.hidden=c.box.value!=='Other';});f.append(c,o,n);
    return function(){var k=CO.filter(function(q){return q[0]===c.box.value;})[0],w=n.box.value.trim(),name=c.box.value==='Other'?o.box.value.trim():c.box.value;return !name?'Choose the courier.':!w?'Write the tracking number.':{step:'out',courier:name,awb:w,url:k&&k[1]?k[1].replace('{n}',encodeURIComponent(w)):''};};});}
  function repCard(x){
    var c=el('article','dk-card'),l=rl(x),k=l.kind,h=el('div','dk-h'),t=el('div'),r=el('div','dk-do'),m=el('div','dk-more'),pr=x.steps.filter(function(s){return s.kind==='price';}).pop();
    t.append(el('h3','',x.ref+'  '+(x.name||x.hi||'')),el('p','',[x.city+(x.pin?' '+x.pin:''),day(x.at)].join(', ')));h.append(t,el('span','dk-pay',x.kind));c.append(h,el('p','dk-goods',(x.model?x.model+'. ':'')+x.fault));
    if(x.addr){var ad=el('details','dk-ad'),L=[x.name,x.addr,x.city+' '+x.pin,x.phone,'Best time: '+(x.time||'Any time')];ad.append(el('summary','','Address and number'));L.forEach(function(q){ad.append(el('p','',q));});ad.append(btn('Copy','',function(){copy(L.slice(0,4).join('\n'));}));c.append(ad);}
    var s=el('p','dk-at '+({done:'done',yes:'done',no:'fail',off:'back'}[k]||''));s.append(el('b','',RS[k]),' '+(k==='pick'?'for '+day(l.day):day(l.at,1))+(l.courier?', '+l.courier+(l.awb?' '+l.awb:''):''));c.append(s);if(pr)c.append(el('p','dk-note1','Price told: '+(pr.cost?rs(pr.cost):'free')+'. '+pr.note));
    function add(q,z,f){r.append(btn(q,z,f));}
    if(k==='booked'){if(x.phone)add('Write to the customer','wa1',function(){repTell(x);});add('Book the pickup','one',function(){repPick(x);});add('It is already here','',function(){repQuick(x,'in');});}
    if(k==='pick'){add('It has reached us','one',function(){repQuick(x,'in');});add('Another day','',function(){repPick(x);});}
    if(k==='in')add('Tell the price','one',function(){repPrice(x);});
    if(k==='price'){add('Ask again','wa1',function(){repTell(x);});add('Said yes on the phone','',function(){repQuick(x,'yes');});add('Said no','',function(){repQuick(x,'no');});}
    if(k==='yes'){add('It is repaired','one',function(){repQuick(x,'fixed');});}
    if(k==='fixed'||k==='no')add('Send it back','one',function(){repOut(x);});
    if(k==='out')add('It is back with the customer','one',function(){repQuick(x,'done');});
    if(x.phone){var ca=el('a','','Call');ca.href='tel:+91'+x.phone;r.append(ca);}c.append(r);
    var v=el('a','','What the customer sees');v.href=repLink(x);v.target='_blank';m.append(v);if(k!=='booked'&&k!=='price'&&x.phone)m.append(btn('Message again','',function(){repTell(x);}));
    if(k==='price'||k==='yes')m.append(btn('Change the price','',function(){repPrice(x);}));if(k==='booked'||k==='pick')m.append(btn('Cancel it','',function(){repQuick(x,'off');}));
    if(k!=='booked')m.append(btn('Undo last step','',function(){ask({a:'repair-undo',ref:x.ref}).then(function(q){repPut(q);note(x.ref+': last step taken back');}).catch(function(e){note(e.message,true);});}));
    if(k==='off')m.append(btn('Delete','',function(){ask({a:'repair-drop',ref:x.ref}).then(function(){REP=REP.filter(function(q){return q.ref!==x.ref;});draw();note(x.ref+' deleted');}).catch(function(e){note(e.message,true);});}));
    c.append(m);return c;
  }
  function eod(n){var d=new Date();d.setHours(23,59,59,0);return +d+(n||0)*DAYMS;}
  function ten(v){var d=String(v||'').replace(/\D/g,'');if(d.length>10)d=d.slice(-10);return /^[6-9]\d{9}$/.test(d)?d:'';}
  function odoo(t){return t?+new Date(String(t).replace(' ','T')+'Z'):0;}
  function money(o){return o.amz?Number(o.amz.total)||0:o.total||0;}
  function pays(o){return o.amz?o.amz.pay||'':o.pay;}
  function unpaid(o){return o.pay==='Not paid'&&!kind(o);}
  function inTime(o){return book[o.ref]||old||o.at>Date.now()-14*DAYMS;}
  function loadPeople(){
    var since=new Date(Date.now()-90*DAYMS).toISOString().slice(0,10);
    return Promise.all([ask({a:'leads'}),ask({a:'crm'}),
      kw('mail.mail','search_read',[[['email_from','ilike','form submission'],['create_date','>=',since]],['body_html','create_date']],{limit:60,order:'id desc'}),
      kw('sale.order','search_read',[[['state','=','draft'],['website_id','!=',false],['order_line','!=',false],['date_order','>=',new Date(Date.now()-30*DAYMS).toISOString().slice(0,10)]],['name','partner_id','amount_total','date_order','access_token','cart_recovery_email_sent']],{limit:60,order:'id desc'})
    ]).then(function(r){
      var ids=r[3].map(function(c){return c.partner_id[0];}).filter(function(x,i,a){return a.indexOf(x)===i;}),li=r[3].map(function(c){return c.id;});
      return Promise.all([ids.length?kw('res.partner','read',[ids,['name','phone','mobile','email','active']]):[],li.length?kw('sale.order.line','search_read',[[['order_id','in',li],['is_delivery','=',false],['display_type','=',false]],['order_id','product_id']]):[]]).then(function(q){
        gather(r[0],r[1],r[2],r[3],q[0],q[1]);
        /* answers given from the cart mail: real only when the token is that order's own */
        var A=r[1].cart||[];if(!A.length)return null;var refs=A.map(function(x){return x.ref;});
        return kw('sale.order','search_read',[[['name','in',refs]],['name','access_token','partner_id']]).then(function(S){
          var pid=S.map(function(o){return o.partner_id[0];});return (pid.length?kw('res.partner','read',[pid,['phone','mobile','email']]):Promise.resolve([])).then(function(PP){
            return A.reduce(function(w,x){return w.then(function(){var o=S.filter(function(y){return y.name.toUpperCase()===x.ref&&y.access_token&&y.access_token===x.t;})[0],p=o&&PP.filter(function(y){return y.id===o.partner_id[0];})[0],t=p&&ten(p.mobile||p.phone);return ask({a:'cart-done',n:x.n,id:t?'p:'+t:p&&p.email?'e:'+String(p.email).trim().toLowerCase():''});});},Promise.resolve());
          });}).then(function(){return ask({a:'crm'});}).then(function(C){C.cart=[];gather(r[0],C,r[2],r[3],q[0],q[1]);});
      }).then(function(){
        var ids=people.filter(function(p){return !p.k;}).map(function(p){return p.id;}).slice(0,150);if(!ids.length)return null;
        return ask({a:'links',ids:ids}).then(function(k){Object.keys(k).forEach(function(i){LINK[i]=k[i];});});
      });
    });
  }
  var LINK={};
  function gather(L,C,forms,carts,partners,cl){
    var by={},P={},G={},bought={};
    orders.forEach(function(o){var t=ten(o.phone);if(t&&!o.amz&&!unpaid(o))bought[t]=Math.max(bought[t]||0,o.at);});
    /* the same person from two places is one row; the newest thing they did is on top */
    function put(phone,mail,x){
      var t=ten(phone),e=String(mail||'').trim().toLowerCase(),id=t?'p:'+t:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)?'e:'+e:'';if(!id||OURS.indexOf(t||e)>-1)return;
      var p=by[id]||(by[id]={id:id,phone:t,email:e,name:'',did:[],at:0,stage:'new',due:null,said:[]});
      if(x.name&&!p.name)p.name=x.name;if(e&&!p.email)p.email=e;if(x.lead){p.lead=x.lead;p.was=x.was||'';}if(x.stage)p.stage=x.stage;
      p.did.push({hand:!!x.hand,item:x.item||'',src:x.src,want:x.want||'',at:x.at||0,hot:!!x.hot});if(x.mailed)p.mailed=true;p.guess=Math.max(p.guess||0,x.worth||0);p.at=Math.max(p.at,x.at||0);
    }
    L.leads.forEach(function(l){
      /* marked not interested, and then in the demo again: that is a new lead */
      var back=l.status==='NOT_INTERESTED'&&+new Date(l.last_at)>+new Date(l.updated_at)+HOUR;
      var w=String(l.looked_at||'').split(/\s*,\s*/).filter(Boolean),site=w.filter(function(x){return /^website/i.test(x);}).length>0;var booked=w.some(function(x){return /^Repair booking/.test(x);});w=w.filter(function(x){return !/^(website|repair booking)/i.test(x);});if(booked&&!w.length&&!l.bills_made)return;
      put(l.mobile,'',{src:l.asked?'Enquiry':'Demo',hot:l.asked,at:+new Date(l.last_at),want:[back||l.visits>1&&l.bills_made?'Came back to the demo':'',w.join(', '),l.bills_made?'made '+l.bills_made+(l.bills_made===1?' bill':' bills')+' in the demo':!site?'opened the demo'+(l.visits>1?' '+l.visits+' times':''):''].filter(Boolean).join('. '),lead:l.lead_id,was:l.note,stage:{CALLED:'talk',SOLD:'won',NOT_INTERESTED:back?'':'lost'}[l.status]||''});
    });
    L.shops.forEach(function(s){
      var made=+new Date(s.created_at)||0,d=Number(s.days_left),live=/ACTIVE/.test(s.status);if(live&&d>15||!live&&made<Date.now()-90*DAYMS)return;
      put(s.mobile,s.email,{src:live?'Plan ends soon':d>0?'Free trial':'Trial over',hot:d<=2,at:live?Date.now():made,name:s.owner||s.name,want:[s.name,s.city].filter(Boolean).join(', ')+(d>0?'. '+d+(d===1?' day left':' days left'):'. TX360 has stopped')});
    });
    forms.forEach(function(m){
      var v={};String(m.body_html||'').split(/<br\s*\/?>|<\/p>|<\/div>/i).forEach(function(l){var x=l.replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim(),k=x.match(/^(name|phone|email|company|subject|description)\s*:\s*(.*)$/i);if(k)v[k[1].toLowerCase()]=k[2].trim();});
      put(v.phone,v.email,{src:'Message',hot:true,at:odoo(m.create_date),name:v.name,want:[v.company,v.subject,v.description].filter(Boolean).join('. ').slice(0,400)});
    });
    partners.forEach(function(p){P[p.id]=p;});cl.forEach(function(l){(G[l.order_id[0]]=G[l.order_id[0]]||[]).push(String(l.product_id[1]).replace(/^\[[^\]]*\]\s*/,''));});
    carts.forEach(function(c){var p=P[c.partner_id[0]],at=odoo(c.date_order);if(!p||p.active===false||at>Date.now()-3600000)return;put(p.mobile||p.phone,p.email,{src:'Left in cart',at:at,name:p.name,want:(G[c.id]||[]).join(', ')+(c.amount_total?'. '+rs(c.amount_total):''),worth:c.amount_total,mailed:!!c.cart_recovery_email_sent&&at>Date.UTC(2026,11,31,8)});});
    orders.filter(unpaid).forEach(function(o){if(o.at>Date.now()-30*DAYMS)put(o.phone,o.mail,{src:'Did not pay',hot:true,at:o.at,name:o.name,want:o.ref+', '+o.goods+'. '+rs(o.total),worth:o.total});});
    C.person.forEach(function(p){put(p.id.slice(0,2)==='p:'?p.id.slice(2):'',p.id.slice(0,2)==='e:'?p.id.slice(2):'',{src:p.src||'Added by you',item:p.item||'',hand:true,hot:true,at:p.at,name:p.name,want:[p.item,p.city,p.want].filter(Boolean).join('. ')});if(by[p.id])by[p.id].own=p;});
    C.said.forEach(function(n){if(by[n.id])by[n.id].said.push(n);});
    C.state.forEach(function(s){var p=by[s.id];if(!p)return;p.stage=s.stage;p.due=s.due;p.touched=s.changed;p.why=s.why||'';p.worth=s.worth||0;p.ans=s.said||'';
      /* came back after it was closed: that is new again */
      if(s.stage==='lost'&&p.at>s.changed+HOUR&&(p.ans!=='no'||p.at>s.changed+DAYMS)){p.stage='new';p.ans='';}});
    people=Object.keys(by).map(function(k){var p=by[k];p.did.sort(function(a,b){return b.at-a.at;});p.hot=p.did.some(function(d){return d.hot;});
      if(p.phone&&bought[p.phone]&&p.stage!=='won'&&p.stage!=='lost'&&bought[p.phone]>=p.at-DAYMS)p.stage='won';return p;}).sort(function(a,b){return b.hot-a.hot||b.at-a.at;});
  }
  var OPEN={msg:1,ok:1,talk:1,quote:1};
  function late(p){return !!OPEN[p.stage]&&!!p.due&&p.due<=eod();}
  var LT=[['due','Call today'],['new','New'],['msg','Messaged'],['ok','Verified'],['talk','Talking'],['quote','Price sent'],['won','Bought'],['lost','Dropped']];
  var STEP={new:'New',msg:'Messaged',ok:'Verified',talk:'Talking',quote:'Price sent',won:'Bought',lost:'Dropped'},SAID={call:'Wants a call',price:'Wants the price',later:'Will buy later',no:'Not interested'};
  function leadIn(t){return people.filter(function(p){return t==='due'?late(p):p.stage===t;});}
  function keep(p,x){return ask(Object.assign({a:'crm-save',id:p.id,lead_id:p.lead||'',was:p.was||''},x)).then(function(){p.stage=x.stage;p.due=x.due||null;p.why=x.why||'';if(x.worth)p.worth=x.worth;p.touched=Date.now();if(x.note)p.said.unshift({at:Date.now(),note:x.note});});}
  function ten10(n){var d=new Date();d.setHours(10,0,0,0);return +d+n*DAYMS;}
  function linkOf(p){return LINK[p.id]?location.origin+'/reply?k='+LINK[p.id]:'';}
  function hello(p){
    var n=(p.name||'').trim().split(/\s+/)[0],s=p.did[0],t={'Demo':'You tried the TX360 billing demo on our website. Shall I show you how it works for your shop?','Enquiry':'You asked us about our billing machine and software on our website'+(s.want?' ('+s.want.replace(/\. .*$/,'').replace(/,\s*(both|printer|software)$/i,'')+')':'')+'. How can I help you?','Message':'Thank you for your message on our website. How can I help you?','Free trial':'You are using the free trial of TX360. Is everything working well in your shop?','Trial over':'Your free trial of TX360 has ended. Shall we go on? Your data is safe.','Plan ends soon':'Your TX360 plan ends soon. Shall I renew it for you?','Left in cart':'You left something in your cart on our website: '+s.want+'. Do you have a question about it?','Did not pay':'Your order '+s.want.split(',')[0]+' is saved, but the payment did not go through. Shall I help you to pay, or do you want cash on delivery?'}[s.hand?'':s.src]||(s.item?'You asked us about '+s.item+'. ':'')+'How can I help you?';
    return 'Hello'+(n?' '+n:'')+', this is ThermoX Solutions. '+t+(linkOf(p)?'\n\nAnswer in one tap:\n'+linkOf(p):'');
  }
  function wrote(p,first){sheet('What happened?',function(d){
    var f=el('form'),g=el('div','dk-co four'),t=el('textarea'),w=el('div','dk-when'),q=el('p','dk-q','When do you call next?'),c=el('div','dk-chips'),i=el('input'),v=field('How much is it for? (\u20b9)',p.worth||p.guess||'',{inputmode:'numeric',maxlength:9}),y=el('div','dk-why'),yc=el('div','dk-chips'),m=el('p','dk-err'),go=el('button','big','Save'),stage=first||(p.stage==='quote'?'quote':'talk'),due=1,why='';
    d.prepend(el('p','dk-say',[p.name,p.phone||p.email].filter(Boolean).join(', ')));d.prepend(d.querySelector('.dk-top'));
    t.rows=3;t.placeholder='For example: wants a 3 inch printer';t.setAttribute('aria-label','What was said');i.type='date';i.setAttribute('aria-label','Another day');go.type='submit';m.setAttribute('role','alert');
    var W=[['Tomorrow',1],['In 3 days',3],['In a week',7],['In a month',30]],ST=[['talk','Talking'],['quote','Price sent'],['won','Bought'],['lost','Drop it']],WHY=['Price is high','Does not pick up','Wrong number','Only looking','Bought from somebody else','We do not have it'];
    function paint(){[].forEach.call(g.children,function(b,k){b.setAttribute('aria-pressed',String(ST[k][0]===stage));});w.hidden=stage==='won'||stage==='lost';v.hidden=stage!=='quote'&&stage!=='won';y.hidden=stage!=='lost';[].forEach.call(c.querySelectorAll('button'),function(b,k){b.setAttribute('aria-pressed',String(due===W[k][1]));});[].forEach.call(yc.children,function(b,k){b.setAttribute('aria-pressed',String(WHY[k]===why));});}
    ST.forEach(function(x){g.append(btn(x[1],'',function(){stage=x[0];paint();}));});
    W.forEach(function(x){c.append(btn(x[0],'',function(){due=x[1];i.value='';paint();}));});c.append(i);i.addEventListener('input',function(){due=null;paint();});
    WHY.forEach(function(x){yc.append(btn(x,'',function(){why=x;paint();}));});y.append(el('p','dk-q','Why do you drop it?'),yc);
    w.append(q,c);f.append(g,t,v,w,y,m,go);d.append(f);
    if(p.said.length||p.was){var h=el('div','dk-said');h.append(el('p','dk-q','Before this'));p.said.slice(0,8).forEach(function(n){h.append(el('p','',day(n.at,1)+': '+n.note));});if(p.was&&!p.said.some(function(n){return n.note===p.was;}))h.append(el('p','',p.was));d.append(h);}
    paint();
    f.addEventListener('submit',function(e){e.preventDefault();var when=null;m.textContent='';
      if(!w.hidden){when=i.value?+new Date(i.value+'T10:00:00'):due!==null?ten10(due):null;if(!when){m.textContent='Choose the day of the next call.';return;}}
      if(stage==='lost'&&!why){m.textContent='Choose why.';return;}
      go.disabled=true;keep(p,{stage:stage,due:when,note:t.value.trim(),why:why,worth:v.hidden?0:Number(v.box.value.replace(/\D/g,''))||0}).then(function(){d.close();draw();note('Saved');}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
  /* the first message: WhatsApp opens with the words and the link; the lead moves on and comes back in two days if nobody answers */
  function first(p,then){
    if(p.phone)window.open('https://wa.me/91'+p.phone+'?text='+encodeURIComponent(hello(p)),'_blank','noopener');
    else window.open('mailto:'+p.email+'?subject='+encodeURIComponent('ThermoX Solutions')+'&body='+encodeURIComponent(hello(p)));
    (p.stage==='new'?keep(p,{stage:'msg',due:ten10(2),note:'Message sent'}):Promise.resolve()).then(then||draw).catch(function(e){note(e.message,true);});
  }
  function round(){sheet('Message the new leads',function(d){
    var L=leadIn('new').slice(),n=0,box=el('div');d.append(box);
    function next(){
      if(n>=L.length){box.replaceChildren(el('p','dk-say','Done. Everybody has a message. Who does not answer comes back in \u201cCall today\u201d after 2 days.'),btn('Close','big',function(){d.close();draw();}));return;}
      var p=L[n],t=el('p','dk-letter',hello(p));
      box.replaceChildren(el('p','dk-q',(n+1)+' of '+L.length+': '+(p.name||p.phone||p.email)+', '+p.did[0].src),t,btn(p.phone?'Send on WhatsApp':'Send by email','big wa',function(){first(p,function(){n++;next();});}),btn('Not this one','dk-later',function(){n++;next();}));
    }
    next();d.addEventListener('close',draw);});}
  /* what we sell, as it stands in the shop now; spare parts last */
  var MODELS=[],FROM=['Facebook','Instagram','WhatsApp','Phone call','Google','YouTube','IndiaMART','Justdial','Amazon','Came to the shop','Friend or old customer','Other'];
  function loadModels(){return Promise.all([kw('product.template','search_read',[[['sale_ok','=',true],['is_published','=',true]],['name','public_categ_ids']],{order:'name',limit:300}),kw('product.public.category','search_read',[[],['name']],{order:'sequence,id'})]).then(function(r){models(r[0],r[1]);});}
  function models(P,C){
    var G=C.map(function(c){return [c.name,[]];}),rest=['More',[]];
    P.forEach(function(p){var at=-1;C.forEach(function(c,i){if(at<0&&p.public_categ_ids.indexOf(c.id)>-1)at=i;});(at<0?rest:G[at])[1].push(p.name);});
    G.forEach(function(g){if(/software/i.test(g[0]))g[1].push('School software','Hotel software');});
    MODELS=G.concat([rest]).filter(function(g){return g[1].length;}).sort(function(a,b){return /spare/i.test(a[0])-/spare/i.test(b[0]);});
  }
  function choose(t,first,list,v){
    var l=el('label'),s=el('select');function opt(x,val){var o=el('option','',x);o.value=val===undefined?x:val;return o;}
    s.append(opt(first,''));var has=!v;
    list.forEach(function(g){if(typeof g==='string'){s.append(opt(g));has=has||g===v;}else{var q=el('optgroup');q.label=g[0];g[1].forEach(function(x){q.append(opt(x));has=has||x===v;});s.append(q);}});
    if(!has)s.append(opt(v));s.value=v||'';l.append(el('span','',t),s);l.box=s;return l;
  }
  function addLead(p){var o=p&&p.own||null;sheet(o?'Change the lead':'Add a lead',function(d){
    var f=el('form'),b=field('Mobile number',o?p.phone:'',{type:'tel',inputmode:'tel',maxlength:16,autocomplete:'off'}),a=field('Name',o?o.name:'',{maxlength:80,autocomplete:'off',placeholder:'Optional'}),
      s=choose('Where did they come from?','Choose',FROM,o?o.src:''),i=choose('Which model do they want?','Not decided yet',MODELS.concat(['Something else']),o?o.item:''),k=field('Write the model','',{maxlength:120}),
      y=field('City',o?o.city:'',{maxlength:60,autocomplete:'off'}),c=field('Anything else',o?o.want:'',{maxlength:300,placeholder:'For example: wants 2, for a medical shop'}),m=el('p','dk-err'),go=el('button','big',o?'Save':'Add'),two=el('div','dk-two');
    go.type='submit';m.setAttribute('role','alert');k.hidden=true;i.box.addEventListener('change',function(){k.hidden=i.box.value!=='Something else';if(!k.hidden)k.box.focus();});
    two.append(a,y);f.append(b,s,i,k,two,c,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();m.textContent='';
      if(!ten(b.box.value)){m.textContent='The mobile number has 10 digits.';b.box.focus();return;}
      if(!s.box.value){m.textContent='Choose where they came from.';s.box.focus();return;}
      go.disabled=true;ask({a:'person',was:o?p.id:'',phone:b.box.value,name:a.box.value,src:s.box.value,item:k.hidden?i.box.value:k.box.value,city:y.box.value,want:c.box.value}).then(loadPeople).then(function(){d.close();view='leads';if(!o)lt='new';find=o?find:'';draw();note(o?'Saved':'Added');}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
  function leadCard(p){
    var c=el('article','dk-card'),h=el('div','dk-h'),t=el('div'),s=p.did[0],seen={};
    t.append(el('h3','',p.name||(p.phone?p.phone.slice(0,5)+' '+p.phone.slice(5):p.email)),el('p','',[p.name&&p.phone?p.phone.slice(0,5)+' '+p.phone.slice(5):'',p.at?day(p.at,1):''].filter(Boolean).join(', ')));h.append(t);
    var bd=el('div','dk-bs');bd.append(el('span','dk-pay '+(s.hot?'cod':''),s.src));if(late(p)||find)bd.append(el('span','dk-pay',STEP[p.stage]));h.append(bd);c.append(h);
    p.did.slice(0,3).forEach(function(x,i){var k=x.src+x.want;if(seen[k]||!x.want&&i)return;seen[k]=1;if(x.want)c.append(el('p','dk-goods',(i&&x.src!==s.src?x.src+': ':'')+x.want));});
    if(p.ans)c.append(el('p','dk-ans '+(p.ans==='no'?'no':''),'Verified by the customer: '+SAID[p.ans]));else if(p.mailed&&(p.stage==='new'||p.stage==='msg'))c.append(el('p','dk-note1','The cart email has gone.'));
    if(p.stage==='lost'&&p.why)c.append(el('p','dk-at','Dropped: '+p.why));if(p.worth&&(p.stage==='quote'||p.stage==='won'))c.append(el('p','dk-goods',(p.stage==='won'?'Bought for ':'Price sent: ')+rs(p.worth)));
    if(OPEN[p.stage]&&p.due)c.append(el('p','dk-at'+(late(p)?' fail':''),(late(p)?(p.due<eod(-1)?'Call was due ':'Call today, '):'Next call ')+(p.due?day(p.due):'')));
    var last=p.said[0]?p.said[0].note:p.was;if(last)c.append(el('p','dk-note1','\u201c'+last+'\u201d'));
    var r=el('div','dk-do');
    if(p.ans!=='no')r.append(btn(p.stage==='new'?'Send message':p.phone?'WhatsApp':'Email','wa1',function(){first(p);}));
    if(p.phone){var a=el('a','','Call');a.href='tel:+91'+p.phone;r.append(a);}
    r.append(btn('What happened?','',function(){wrote(p);}));if(p.stage!=='lost'&&p.stage!=='won')r.append(btn('Drop','',function(){wrote(p,'lost');}));c.append(r);
    if(p.own){var m=el('div','dk-more');m.append(btn('Change','',function(){addLead(p);}),btn('Remove','',function(){ask({a:'forget',id:p.id}).then(loadPeople).then(function(){draw();note('Removed');}).catch(function(x){note(x.message,true);});}));c.append(m);}
    return c;
  }
  /* ---- today: the few things that matter, most urgent first ---- */
  function codLeft(){return orders.filter(function(o){var p=book[o.ref];return p&&pays(o)==='COD'&&kind(o)&&kind(o)!=='packed'&&kind(o)!=='back'&&!p.got;});}
  function todo(){
    var T=[];function add(rank,tone,title,why,go,f){T.push({r:rank,tone:tone,title:title,why:why,go:go,f:f});}
    function open(o){return function(){view='orders';find=o.ref;draw();};}
    orders.filter(inTime).forEach(function(o){
      var g=group(o),k=kind(o),who=o.ref+(o.name?', '+o.name.split(/\s+/)[0]:''),by=o.amz&&o.amz.shipby;if(unpaid(o))return;
      if(g==='new'||g==='packed'){
        if(home(o).addr&&!good(o))add(0,'bad',who,'The mobile number is not complete.','Ask',function(){question(o);});
        if(by&&by<=eod(1))add(by<Date.now()?-2:by<=eod()?-1:1,by<=eod()?'bad':'soon',who,by<Date.now()?'It was to go by '+day(by)+'.':by<=eod()?'Amazon wants it sent today.':'Amazon wants it sent by '+day(by)+'.','Open',open(o));
        else if(o.at<Date.now()-2*DAYMS)add(1,'soon',who,(g==='packed'?'Packed, but not sent. ':'Not packed yet. ')+'Ordered '+day(o.at)+'.','Open',open(o));
        else add(4,'',who,(g==='packed'?'Packed. Give it to the courier.':'New order to pack.'),'Open',open(o));
      }else if(g==='way'){var s=book[o.ref].steps,l=s[s.length-1];if(k==='fail')add(0,'bad',who,'The courier could not deliver it.','Open',open(o));else if(Date.now()-l.at>3*DAYMS)add(3,'soon',who,'No news for '+Math.floor((Date.now()-l.at)/DAYMS)+' days.','Open',open(o));}
    });
    REP.forEach(function(x){var l=rl(x),k=l.kind,old=Date.now()-l.at>2*DAYMS,w={booked:['Repair to collect. '+x.kind+': '+x.fault,1],pick:l.day&&l.day<eod(-1)?['The pickup was for '+day(l.day)+'. Has it reached us?',1]:null,in:['Check it, and tell the price.',1],price:old?['No answer to the price since '+day(l.at)+'.',2]:null,yes:['Said yes. Repair it.',1],no:['Said no. Send it back.',1],fixed:['Repaired. Send it back.',1],out:Date.now()-l.at>7*DAYMS?['On the way back since '+day(l.at)+'.',2]:null}[k];
      if(w)add(w[1],old?'bad':'soon',x.ref+(x.hi?', '+x.hi:''),w[0],'Open',function(){view='repairs';find=x.ref;draw();});});
    people.forEach(function(p){
      var n=p.name||p.phone||p.email,s=p.did[0];
      if(late(p))add(p.ans&&p.stage==='ok'?-1:p.due<eod(-1)?0:1,p.ans&&p.stage==='ok'?'bad':'soon',n,p.stage==='ok'&&p.ans?SAID[p.ans]+(p.said[0]&&/ in the /.test(p.said[0].note)?p.said[0].note.replace(/^.*( in the \w+)$/,'$1'):'')+'.':p.stage==='msg'?'Has not answered the message. Call today.':'Call today.'+(p.said[0]?' '+p.said[0].note:''),'Open',function(){view='leads';find=p.phone||p.email;draw();});
      else if(p.stage==='new'&&(p.hot||s.src==='Demo')&&p.at>Date.now()-14*DAYMS)add(2,'',n,s.src+(s.want?': '+s.want:''),'Open',function(){view='leads';find=p.phone||p.email;draw();});
    });
    return T.sort(function(a,b){return a.r-b.r;});
  }
  function sums(){
    var m=new Date();m.setDate(1);m.setHours(0,0,0,0);var M=people.filter(function(p){return p.at>=+m||(p.touched||0)>=+m;}),won=M.filter(function(p){return p.stage==='won';}),asked=people.filter(function(p){return p.said.some(function(n){return n.note==='Message sent';})||p.mailed;}),ans=people.filter(function(p){return p.ans;}),q=leadIn('quote').reduce(function(a,p){return a+(p.worth||0);},0),box=el('div','dk-sums');
    function one(a,b){var x=el('p');x.append(el('b','',a),' '+b);box.append(x);}
    one(String(M.length),'leads this month');one(String(won.length),'bought'+(won.some(function(p){return p.worth;})?', '+rs(won.reduce(function(a,p){return a+(p.worth||0);},0)):''));one(rs(q),'waiting for a yes');if(asked.length||ans.length)one(ans.length+' of '+Math.max(asked.length,ans.length),'answered our message');
    /* which place brings people: the first place each of them came from */
    var F={};M.forEach(function(p){var d=p.did[p.did.length-1],n=d.hand?d.src:/^(Free trial|Trial over|Plan ends soon)$/.test(d.src)?'TX360 app':'Website';F[n]=(F[n]||0)+1;});var fk=Object.keys(F).sort(function(a,b){return F[b]-F[a];});if(fk.length)box.append(el('p','why','From: '+fk.map(function(x){return x+' '+F[x];}).join(', ')));
    if(lt==='lost'){var W={};leadIn('lost').forEach(function(p){W[p.why||'No reason written']=(W[p.why||'No reason written']||0)+1;});var k=Object.keys(W).sort(function(a,b){return W[b]-W[a];});if(k.length)box.append(el('p','why','Why: '+k.slice(0,5).map(function(x){return x+' '+W[x];}).join(', ')));}
    return box;
  }
  function today(){
    var box=el('div','dk-today'),tiles=el('div','dk-tiles'),A=orders.filter(inTime).filter(function(o){return !unpaid(o);}),cod=codLeft(),sum=cod.reduce(function(a,o){return a+money(o);},0);
    function tile(n,label,f,hot){var b=btn('',hot?'hot':'',f);b.append(el('b','',String(n)),el('span','',label));tiles.append(b);}
    function go(v,t){return function(){view=v;if(v==='orders')tab=t;else lt=t;find='';draw();};}
    var pack=A.filter(function(o){return group(o)==='new';}).length,sendN=A.filter(function(o){return group(o)==='packed';}).length;
    tile(pack,'To pack',go('orders','new'),pack>0);tile(sendN,'To send',go('orders','packed'),sendN>0);tile(A.filter(function(o){return group(o)==='way';}).length,'On the way',go('orders','way'));
    tile(leadIn('new').length,'New leads',go('leads','new'),leadIn('new').length>0);tile(leadIn('due').length,'Calls today',go('leads','due'),leadIn('due').length>0);tile(rs(sum),'COD to come, '+cod.length+(cod.length===1?' order':' orders'),go('orders','cod'));
    var T=todo(),ol=el('ul','dk-todo');T.slice(0,old2?200:12).forEach(function(x){var li=el('li',x.tone),d=el('div');d.append(el('b','',x.title),el('p','',x.why));li.append(d,btn(x.go,'',x.f));ol.append(li);});
    box.append(tiles,el('h2','dk-h2',T.length?'Do these now':'Nothing is waiting'));if(T.length)box.append(ol);else box.append(el('p','dk-none','Every order is on its way, and nobody is waiting for a call.'));
    if(T.length>12&&!old2)box.append(btn('Show all '+T.length,'dk-later',function(){old2=true;draw();}));
    return box;
  }
  var old2=false;

  var nav=el('nav','dk-nav'),list=el('div','dk-list'),tabs=el('div','dk-tabs'),srcs=el('div','dk-from'),head=el('header','dk-head'),search=el('input','dk-find'),tops=el('div','dk-heads');
  nav.setAttribute('aria-label','Desk');tabs.setAttribute('role','group');srcs.setAttribute('role','group');
  search.type='search';search.placeholder='Name, number, order or tracking number';search.setAttribute('aria-label','Find an order or a person');search.addEventListener('input',function(){find=search.value;if(view==='today'&&find)view='orders';draw();});
  function chips(box,all,now,pick){box.replaceChildren.apply(box,all.map(function(t){var b=btn(t[1],'',function(){pick(t[0]);find='';draw();});if(t[2]!==undefined)b.append(el('i','',String(t[2])));b.setAttribute('aria-pressed',String(now===t[0]));return b;}));}
  function draw(){
    if(document.activeElement!==search)search.value=find;
    var all=orders.filter(inTime).filter(function(o){return from==='all'||(from==='amz')===!!o.amz;}),by={new:[],packed:[],way:[],end:[],unpaid:[],cod:[]},q=find.trim().toLowerCase(),d=q.replace(/\s/g,'');
    all.forEach(function(o){by[unpaid(o)?'unpaid':group(o)].push(o);});by.cod=codLeft().filter(function(o){return from==='all'||(from==='amz')===!!o.amz;});
    var due=leadIn('due').length,fresh=leadIn('new').length,jobs=todo().length;
    nav.replaceChildren.apply(nav,[['today','Today',jobs],['orders','Orders',orders.filter(inTime).filter(function(o){return !unpaid(o)&&(group(o)==='new'||group(o)==='packed');}).length],['repairs','Repairs',REP.filter(function(x){return ['booked','in','yes','no','fixed'].indexOf(rl(x).kind)>-1;}).length],['leads','Leads',due+fresh]].map(function(t){var b=btn(t[1],'',function(){view=t[0];find='';draw();});if(t[2])b.append(el('i','',String(t[2])));if(view===t[0])b.setAttribute('aria-current','page');return b;}));
    tops.replaceChildren.apply(tops,view==='repairs'?[btn('Copy the booking link','',function(){copy(location.origin+'/repair');})]:view==='leads'?[btn('Add a lead','one',function(){addLead();})]:view==='today'?[btn('Add a parcel','',hand),btn('Add a lead','one',function(){addLead();})]:[btn('Orders from Amazon','',bring),btn('Add a parcel','one',hand)]);
    tabs.hidden=view==='today'||!!q;srcs.hidden=view!=='orders'||!!q;list.className=view==='today'&&!q?'':'dk-list';
    if(q){
      var O=orders.filter(function(o){return [o.ref,o.name,o.city,o.phone,home(o).phone,(book[o.ref]||{}).awb].join(' ').toLowerCase().indexOf(q)>-1;}),L=people.filter(function(p){return [p.name,p.phone,p.email,p.did.map(function(x){return x.src+' '+x.want;}).join(' ')].join(' ').toLowerCase().indexOf(/^\d+$/.test(d)?d:q)>-1;});
      var X=REP.filter(function(x){return [x.ref,x.name,x.phone,x.city,x.kind,x.model,x.fault].join(' ').toLowerCase().indexOf(q)>-1;}).map(repCard);
      list.replaceChildren.apply(list,(view==='repairs'?X:[]).concat(view==='leads'?L.map(leadCard).concat(O.map(card)):O.map(card).concat(L.map(leadCard)),view==='repairs'?[]:X));if(!O.length&&!L.length&&!X.length)list.append(el('p','dk-none','Nothing matches that.'));list.append(btn('Clear the search','dk-later',function(){find='';draw();}));return;
    }
    if(view==='today'){list.replaceChildren(today());return;}
    if(view==='repairs'){
      chips(tabs,RT.map(function(t){return [t[0],t[1],repIn(t[0]).length];}),rt,function(t){rt=t;});
      var Y=repIn(rt);list.replaceChildren.apply(list,Y.map(repCard));if(!Y.length)list.append(el('p','dk-none',REP.length?'Nothing here.':'No repair is booked yet. Send customers the booking link.'));return;
    }
    if(view==='leads'){
      chips(tabs,LT.map(function(t){return [t[0],t[1],leadIn(t[0]).length];}),lt,function(t){lt=t;});
      var S=leadIn(lt);if(lt==='due'||lt==='talk')S=S.slice().sort(function(a,b){return a.due-b.due;});
      list.replaceChildren.apply(list,S.slice(0,120).map(leadCard));if(lt==='new'&&S.length>1){var rb=el('div','dk-bar');rb.append(el('p','',S.length+' new leads have no message yet.'),btn('Message them one by one','',round));list.prepend(rb);}list.prepend(sums());if(!S.length)list.append(el('p','dk-none',{msg:'Nobody is waiting to answer.',ok:'Nobody has answered yet.',quote:'No price is waiting for a yes.',new:'No new leads.',due:'No calls for today.',talk:'You are not talking with anyone now.',won:'Nobody here yet.',lost:'Nobody here.'}[lt]));return;
    }
    chips(tabs,[['new','To pack',by.new.length],['packed','To send',by.packed.length],['way','On the way',by.way.length],['end','Finished',by.end.length],['cod','COD to come',by.cod.length],['unpaid','Not paid',by.unpaid.length]],tab,function(t){tab=t;});
    chips(srcs,[['all','All'],['site','Website'],['amz','Amazon']],from,function(t){from=t;});
    var show=by[tab];list.replaceChildren.apply(list,show.map(card));if(!show.length)list.append(el('p','dk-none',{new:'No new orders to pack.',packed:'Nothing is waiting for the courier.',way:'Nothing is on the way.',end:'Nothing finished yet.',cod:'No cash is left to come.',unpaid:'Every order is paid or cash on delivery.'}[tab]));
    if((tab==='new'||tab==='unpaid')&&!old)list.append(btn('Show older orders','dk-later',function(){old=true;draw();}));
  }
  function busy(){return document.hidden||!KEY||root.querySelector('dialog,.dk-ad[open]')||document.activeElement===search;}
  function lay(){head.replaceChildren(el('h1','','My desk'),tops);root.replaceChildren(head,nav,search,tabs,srcs,list);}
  function start(){
    lay();list.append(el('p','dk-none','Bringing your orders and leads'));tabs.hidden=true;srcs.hidden=true;
    unlock().then(load).then(function(){draw();loadModels().catch(function(){});loadRepairs().then(draw).catch(function(e){note('The repairs did not come: '+e.message,true);});return loadPeople().then(draw).catch(function(e){note('The leads did not come: '+e.message,true);});}).then(function(){setInterval(function(){if(!busy())load().then(loadPeople).then(loadRepairs).then(draw).catch(function(){});},180000);})
      .catch(function(e){list.replaceChildren(el('p','dk-none',/session|access|not allowed|denied/i.test(e.message)?'Sign in as the owner to open the desk.':'It did not open: '+e.message));var a=el('a','dk-sign','Sign in');a.href='/web/login?redirect=/dispatch';list.append(a);});
  }
  if(window.DESKTEST)window.DESKTEST(function(o,b,l){orders=o;book=b;if(l)gather.apply(null,l);lay();draw();return {send:send,tell:tell,report:report,bring:bring,atAmazon:atAmazon,question:question,shipTo:shipTo,correct:correct,letter:letter,slipPage:slipPage,people:function(){return people;},wrote:wrote,round:round,setLink:function(x){LINK=x;},models:models,addLead:addLead,repairs:function(l){REP=l;draw();},rtab:function(t){view='repairs';rt=t;find='';draw();},view:function(v,t){view=v;if(v==='orders')tab=t||'new';if(v==='leads')lt=t||'new';find='';draw();},tab:function(t){view='orders';tab=t;draw();}};});else start();
})();
