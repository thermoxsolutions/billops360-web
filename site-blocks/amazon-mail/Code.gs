/**
 * Amazon orders to the ThermoX dispatch desk.
 *
 * Every five minutes it looks for Amazon's own "Sold, ship now" mail and
 * hands its text to the desk, which reads the order number, the item, the
 * quantity and the last day to send it. It can only read mail, and it asks
 * for nothing but those mails.
 *
 * Run start() once. The pairing code works one time, for a day; the key it
 * is exchanged for is kept in this project's Script Properties.
 */
const DESK = 'https://billops360.thermoxsolutions.workers.dev/__parcel';
const PAIR = '{{PAIR}}';
const FIND = 'from:seller-notification@amazon.in subject:"Sold, ship now"';

function start() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('INBOX_KEY')) props.setProperty('INBOX_KEY', desk_({ a: 'join', code: PAIR }).key);
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('look').timeBased().everyMinutes(5).create();
  look();
}

function look() {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('INBOX_KEY');
  if (!key) throw new Error('Run start() first.');
  const seen = JSON.parse(props.getProperty('SEEN') || '[]');
  const found = (Gmail.Users.Messages.list('me', { q: FIND + (seen.length ? ' newer_than:3d' : ' newer_than:7d'), maxResults: 50 }).messages || []).map((m) => m.id);
  const fresh = found.filter((id) => seen.indexOf(id) < 0).reverse();
  let bad = '';
  fresh.forEach((id) => {
    try {
      desk_({ a: 'mail', key: key, text: words_(Gmail.Users.Messages.get('me', id, { format: 'full' }).payload).slice(0, 5000) });
      seen.push(id);
    } catch (err) { bad = err.message; }
  });
  props.setProperty('SEEN', JSON.stringify(seen.slice(-200)));
  if (!fresh.length) desk_({ a: 'mail', key: key, text: '' });
  if (bad) throw new Error(bad);
}

function desk_(ask) {
  const reply = UrlFetchApp.fetch(DESK, { method: 'post', contentType: 'text/plain', payload: JSON.stringify(ask), muteHttpExceptions: true });
  const said = JSON.parse(reply.getContentText());
  if (!said.ok) throw new Error(said.message);
  return said.data;
}

/* the plain text of a mail, or its page with the tags taken off */
function words_(part) {
  const all = [];
  (function walk(p) { all.push(p); (p.parts || []).forEach(walk); })(part);
  const of = (type) => all.filter((p) => p.mimeType === type && p.body && p.body.data)
    .map((p) => Utilities.newBlob(typeof p.body.data === 'string' ? Utilities.base64DecodeWebSafe(p.body.data) : p.body.data).getDataAsString('UTF-8')).join('\n');
  const plain = of('text/plain');
  if (/Order ID/i.test(plain)) return plain;
  return of('text/html').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|tr|td|li|h\d)>|<br[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
