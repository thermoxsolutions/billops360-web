import re,shutil,os,subprocess
R='/home/claude/billops360-web'
base=open(R+'/demo/build/seed.js').read(); tail0=open(R+'/demo/build/engine-tail.js').read()
def cut(s,a,b):
    i=s.index(a); j=s.index(b,i+1); return s[:i]+s[j:]
for k,name,typ,mods in (('retail','Your Shop','RETAIL',['retail']),('restaurant','Your Restaurant','RESTAURANT',['retail','dining']),('parking','Your Parking','PARKING',['parking']),('bus','Your Bus Service','BUS',['bus'])):
    d='k-'+k
    if not os.path.exists(d): shutil.copytree(R,d,ignore=shutil.ignore_patterns('.git','android','site-blocks','docs','node_modules','site','out','verify'))
    s=base.replace("business_name: 'Sharma Food & Mart', business_type: 'ALL_IN_ONE'",f"business_name: '{name}', business_type: '{typ}'").replace("modules: ['retail', 'dining', 'parking']",'modules: '+repr(mods)); t=tail0
    dining='dining' in mods; retail='retail' in mods
    if not dining:
        s=cut(s,"  const menu = {};","  for (const [full_name, role, pin]").replace("['Ravi', 'WAITER', '2468'], ['Meena', 'WAITER', '1357'], ","").replace(", ['Imran', 'DELIVERY', '8642']","")
        s=re.sub(r"  must\('settings_update', \{ settings: \{ 'dining.*\n","",s).replace(", dishes = Object.keys(menu)","")
        s=cut(s,"    if (day % 2 === 0) {","    at(day, 21, 50);").replace("count = 5 +","count = 10 +")
        for q in ("const menu = must('menu_list'","const tables = must('tables_list'","const dish = ","const table = "): t=re.sub(r"  "+re.escape(q)+r".*\n","",t)
        t=cut(t,"  const seat = (min","  for (const [min, no, kind] of")
    if 'parking' not in mods: t=cut(t,"  for (const [min, no, kind] of","  return must('login'") if k!='parking' else t
    if not retail:
        s=cut(s,"  const goods = {};","  for (const [full_name, role, pin]"); s=cut(s,"  const people = [","  clockSkew = 0;")
        t=re.sub(r"  const (goods|good|price) = .*\n","",t); t=cut(t,"  /* This morning's bills","  for (const [min, no, kind] of" if k=='parking' else "  return must('login'")
    if k=='parking':
        s=s.replace("  clockSkew = 0;","""  const letters = ['AB','CD','EF','GH','JK','MN'];
  for (let day = 14; day >= 1; day--) {
    at(day, 8, 0); t = must('login', { email: DEMO.email, password: DEMO.password }).session_token;
    must('shift_open', { opening_cash: 500 }, t);
    const inside = [];
    for (let n = 0; n < 9 + Math.floor(rnd() * 8); n++) { at(day, 9 + Math.floor(n / 2), (n % 2) * 30); const e = must('parking_entry', { vehicle_no: 'JH0' + (1 + Math.floor(rnd() * 5)) + pick(letters) + (1000 + Math.floor(rnd() * 8999)), category_code: rnd() < .6 ? '2W' : '4W' }, t); inside.push((e.ticket || e).ticket_id); }
    for (let n = 0; n < inside.length; n++) { at(day, 18 + Math.floor(n / 6), (n % 6) * 9); must('parking_exit', { ticket_id: inside[n], payment_mode: pick(['CASH', 'UPI', 'UPI']) }, t); }
    at(day, 21, 50); must('shift_close', { physical_cash: must('shift_current', {}, t).expected_cash }, t);
  }
  clockSkew = 0;""",1)
        t=re.sub(r"\[\[96, 'JH01AB1234', '4W'\].*?\]\]\)","[[214, 'JH05GH3410', '4W'], [168, 'JH02MN8821', '2W'], [131, 'JH01CD4507', '4W'], [96, 'JH01AB1234', '4W'], [73, 'JH03EF6612', '2W'], [41, 'JH03CD5678', '2W'], [27, 'JH10AB2290', '2W'], [12, 'JH01EF9012', '4W']])",t)
    if k=='bus':
        t=t.replace("  return must('login'","""  const stops = [['Ranchi', 0], ['Mandar', 28], ['Kuru', 57], ['Latehar', 105], ['Palamu', 165]];
  const fares = []; for (let a = 1; a <= 5; a++) for (let b = a + 1; b <= 5; b++) fares.push({ from_stage: a, to_stage: b, fare_type: 'ADULT', amount: (b - a) * 45 });
  const mk = (name, code, list) => { const r = must('bus_route_save', { route_name: name, route_code: code, stops: list.map(([stop_name, km], i) => ({ stop_name, stage_no: i + 1, km_from_start: km, minutes_from_start: km * 2 })), fares: fares.filter((f) => f.to_stage <= list.length) }, t).routes; return r.find((x) => x.route_name === name) || r[0]; };
  const one = mk('Ranchi - Palamu', 'RP1', stops), two = mk('Ranchi - Gumla', 'RG1', [['Ranchi', 0], ['Bero', 35], ['Sisai', 72], ['Gumla', 96]]);
  const b1 = must('bus_save', { reg_no: 'JH01AB4521', bus_type: 'SEATER', seat_layout: '2+2', seat_rows: 9, conductor_name: 'Suresh', driver_name: 'Ramesh' }, t).bus;
  const b2 = must('bus_save', { reg_no: 'JH01CD7788', bus_type: 'SEATER', seat_layout: '2+2', seat_rows: 9, conductor_name: 'Kavita', driver_name: 'Dinesh' }, t).bus;
  const day0 = new RealDate(RealDate.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const trip = (r, b, at, who) => must('bus_trip_save', { route_id: r.route_id, bus_id: b.bus_id, service_date: day0, depart_at: at, conductor_name: who, opening_km: 42100 }, t).trip;
  const t1 = trip(one, b1, '07:30', 'Suresh'), t2 = trip(two, b2, '09:00', 'Kavita'), t3 = trip(one, b2, '15:00', 'Kavita');
  let key = 0; const sell = (tr, from, to, seats, name, mode) => must('bus_ticket_issue', { trip_id: tr.trip_id, source: 'COUNTER', from_stop: from, to_stop: to, adults: seats.length, seat_nos: seats, passenger_name: name, mobile: '9000000021', payment_mode: mode, idempotency_key: 'demo-' + (++key) }, t);
  sell(t1, 'Ranchi', 'Palamu', ['1A', '1B'], 'Priya', 'UPI'); sell(t1, 'Ranchi', 'Latehar', ['2C'], 'Vikram', 'CASH'); sell(t1, 'Mandar', 'Palamu', ['3A', '3B', '3C'], 'Lakshmi', 'UPI'); sell(t1, 'Ranchi', 'Kuru', ['4D'], 'Gopal', 'CASH');
  sell(t1, 'Ranchi', 'Palamu', ['5A'], 'Farhan', 'UPI'); sell(t1, 'Ranchi', 'Palamu', ['6C', '6D'], 'Meena', 'UPI'); sell(t1, 'Kuru', 'Palamu', ['7B'], 'Ravi', 'CASH'); sell(t1, 'Ranchi', 'Latehar', ['8A', '8B'], 'Neha', 'UPI');
  sell(t2, 'Ranchi', 'Gumla', ['1A', '1B', '2A'], 'Arjun', 'UPI'); sell(t2, 'Ranchi', 'Sisai', ['3C'], 'Asha', 'CASH'); sell(t2, 'Bero', 'Gumla', ['4A', '4B'], 'Kiran', 'UPI');
  return must('login'""",1)
    open(d+'/demo/build/seed.js','w').write(s); open(d+'/demo/build/engine-tail.js','w').write(t)
    r=subprocess.run(['node','demo/build/build.cjs'],cwd=d,env=dict(os.environ,ESBUILD_FROM='/home/claude/rig'),capture_output=True,text=True); print(k,r.stdout.strip(),r.stderr[-700:])
