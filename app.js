'use strict';
// Interview Command Center (development build, synthetic data). No framework, no inline script, textContent only.
(function () {
  var TZ = 'Asia/Dubai';
  var root = document.getElementById('app');
  var state = { user: null, tab: 'calendar', view: 'day', date: todayDubai(), company: '', items: [], loaded: null, drawer: null, controls: null, tabData: {}, search: '', status: '', assess: '' };
  var liveSession = 0;

  // ------------------------------------------------------------ helpers
  function h(tag, props) {
    var e = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') e.className = props[k];
      else if (k === 'text') e.textContent = props[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), props[k]);
      else if (props[k] === true) e.setAttribute(k, '');
      else if (props[k] !== false && props[k] != null) e.setAttribute(k, props[k]);
    });
    (function add(list) { list.forEach(function (c) { if (c == null || c === false) return; if (Array.isArray(c)) { add(c); return; } e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); })(kids);
    return e;
  }
  // D-75: the interviewer and the facilitator stay signed in through the working day. Their sign-in is also kept on this device (until 8 PM Dubai at the latest), so closing the tab, switching apps or a phone restarting the browser does not sign them out. Sign out clears it.
  function getToken() { var t = null; try { t = window.sessionStorage.getItem('pic_token'); } catch (e) { t = window.__pic_token || null; } if (t) return t; try { var w = JSON.parse(window.localStorage.getItem('pic_token_wd') || 'null'); if (w && w.t && w.exp > Date.now()) return w.t; if (w) window.localStorage.removeItem('pic_token_wd'); } catch (e) { /* none */ } return null; }
  function setToken(t, role) { window.__pic_token = t; try { if (t) window.sessionStorage.setItem('pic_token', t); else window.sessionStorage.removeItem('pic_token'); } catch (e) { /* kept in memory only */ }
    try { if (t && (role === 'interviewer' || role === 'approver')) { window.localStorage.setItem('pic_token_wd', JSON.stringify({ t: t, exp: Date.now() + 30 * 86400000 })); } else if (t && role === 'facilitator') { var dub = new Date(Date.now() + 4 * 3600000); var end = Date.UTC(dub.getUTCFullYear(), dub.getUTCMonth(), dub.getUTCDate(), 22, 0) - 4 * 3600000; if (end - Date.now() < 7200000) end += 86400000; window.localStorage.setItem('pic_token_wd', JSON.stringify({ t: t, exp: Math.min(end, Date.now() + 16 * 3600000) })); } else if (!t || role) window.localStorage.removeItem('pic_token_wd'); } catch (e) { /* not kept on this device */ } }
  function toast(msg, kind) {
    var box = document.querySelector('.toasts'); if (!box) { box = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(box); }
    var t = h('div', { class: 'toast' + (kind ? ' ' + kind : ''), text: msg }); box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 350); }, 2600);
  }
  function toastFor(method, path) {
    if (method === 'GET' || /\/ui\/api\/(login|logout)$/.test(path) || /\/notifications\/[0-9]+\/read$/.test(path) || /\/operational-issues\/[a-f0-9-]{36}\/read$/.test(path)) return null;
    if (/\/change-password$/.test(path) || /\/interviewer\/interview\/[^/]+\/(score|draft)$/.test(path) || /\/interviewer-score\/edit$/.test(path) || /\/ui\/api\/(company\/work|attendance|presence-conflicts\/seen)$/.test(path) || /\/ui\/api\/(chat|push)\//.test(path) || /\/booking\/[^/]+\/viewing$/.test(path)) return null;   // these show their own message
    if (/\/release/.test(path)) return 'Result released';
    if (/\/action$/.test(path)) return 'Interview updated';
    if (/controls\/freeze/.test(path)) return 'Emergency freeze is ON';
    if (/controls\/enable/.test(path)) return 'Re-enable step recorded';
    if (/links/.test(path)) return 'Link step recorded';
    if (method === 'DELETE') return 'Removed';
    return 'Saved';
  }
  // A failed or very slow load of an interview, its result design, its documents or a company list is reported (area, interview id, status, time only; never client data), so what Aira could not see can be found afterwards.
  var lastProblemAt = 0;
  function reportSlow(method, path, failed, ms) {
    if (method !== 'GET' || (!failed && ms < 12000)) return;
    var m = /^\/ui\/api\/(booking\/([0-9a-f-]{36})\/(preview|documents)|booking\/([0-9a-f-]{36})|lists\/(confirmations|offers))(\?|$)/.exec(path); if (!m) return;
    if (Date.now() - lastProblemAt < 15000) return; lastProblemAt = Date.now();
    var body = { area: m[3] || (m[4] ? 'details' : 'lists'), status: typeof failed === 'number' ? failed : (failed ? 0 : 200), ms: Math.min(Math.round(ms), 600000), note: failed ? String(failed).slice(0, 40) : 'slow' }; var bid = m[2] || m[4]; if (bid) body.booking = bid;
    try { var base = window.PIC_API_BASE || ''; var h = { 'content-type': 'application/json', 'x-pic-csrf': '1' }; var tk = base ? getToken() : null; if (tk) h.authorization = 'Bearer ' + tk;
      fetch(regional(base, '/ui/api/ui-problem'), { method: 'POST', credentials: base ? 'omit' : 'same-origin', headers: h, body: JSON.stringify(body), keepalive: true }).catch(function () {}); } catch (e) { /* reporting must never disturb the screen */ }
  }
  /* D-72: display tidy-up. Names, job titles, programs and countries are typed by sales in the company systems, often in small letters or with typos.
     Here they are shown in proper English: capital letters fixed and obvious spelling slips corrected against a word list. Display only: the company record is never changed. */
  var TIDY_WORDS = ('crane operator driver welder mechanic electrician technician engineer supervisor foreman carpenter plumber painter mason helper laborer labourer cook chef waiter waitress cleaner security guard nurse caregiver accountant manager assistant warehouse forklift heavy equipment construction steel fixer rigger scaffolder pipe fitter hvac receptionist cashier sales barista housekeeper housekeeping farm worker general kitchen bus truck delivery machine machinist factory production maintenance safety officer inspector surveyor draftsman designer tailor hairdresser massage therapist beautician baker butcher auto aircon air conditioning excavator bulldozer loader backhoe grader tractor trailer packer picker stocker storekeeper cargo loading operations operation mining miner driller blaster concrete formwork reinforcement bar bender tile tiler plasterer roofer glazier insulator ironworker sheet metal fabricator cnc lathe milling grinder assembler quality control analyst clerk secretary administrator administration coordinator executive director owner agent consultant teacher instructor trainer student cleaner janitor gardener landscaper greenhouse harvester picker fruit vegetable berry dairy poultry fisherman seaman deckhand sailor captain pilot stewardess steward attendant bartender dishwasher porter bellboy concierge lifeguard babysitter nanny maid driver chauffeur courier rider mover installer repairman electrician wireman lineman cable splicer solar panel wind turbine boiler pressure vessel nde ndt painter coater sandblaster welder fitter pipefitter shipyard marine offshore oil gas refinery plant process chemical operator laborer skilled unskilled semi professional senior junior head chief lead leadman charge hand apprentice trainee intern').split(/\s+/);
  var TIDY_COUNTRIES = ('Afghanistan Albania Algeria Andorra Angola Argentina Armenia Australia Austria Azerbaijan Bahrain Bangladesh Belarus Belgium Bosnia Brazil Brunei Bulgaria Cambodia Canada Chile China Colombia Croatia Cyprus Czechia Denmark Egypt Estonia Ethiopia Finland France Georgia Germany Ghana Greece Hungary Iceland India Indonesia Iran Iraq Ireland Israel Italy Japan Jordan Kazakhstan Kenya Korea Kuwait Latvia Lebanon Libya Liechtenstein Lithuania Luxembourg Malaysia Malta Mexico Moldova Monaco Montenegro Morocco Nepal Netherlands Zealand Nigeria Norway Oman Pakistan Philippines Poland Portugal Qatar Romania Russia Rwanda Saudi Arabia Serbia Singapore Slovakia Slovenia Spain Sweden Switzerland Syria Taiwan Thailand Tunisia Turkey Ukraine Emirates Kingdom States Uzbekistan Vietnam Yemen Zambia Zimbabwe Macedonia Kosovo Isle Man Faroe Islands Cayman Maldives Mauritius Seychelles Tanzania Uganda Sudan').split(/\s+/);
  var TIDY_VOCAB = {}; TIDY_WORDS.concat(TIDY_COUNTRIES).forEach(function (w) { TIDY_VOCAB[w.toLowerCase()] = w.toLowerCase(); });
  function tidyDist(a, b) { var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) { d[i] = [i]; } for (j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) { var c = a[i - 1] === b[j - 1] ? 0 : 1; d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
    return d[m][n]; }
  function tidyFixWord(w) {   // w is lower case letters only
    if (w.length < 4 || TIDY_VOCAB[w]) return w; var max = w.length >= 8 ? 2 : 1, best = null, bd = 99, tie = false;
    Object.keys(TIDY_VOCAB).forEach(function (v) { if (Math.abs(v.length - w.length) > max || v[0] !== w[0] && v.length < 6) return; var x = tidyDist(w, v); if (x < bd) { bd = x; best = v; tie = false; } else if (x === bd && v !== best) tie = true; });
    return best && bd <= max && !tie ? best : w; }
  function tidyCap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  function tidyText(s, spell) {   // job position, program, country: small letters to Title Case, slips corrected
    if (typeof s !== 'string' || !s.trim()) return s;
    return s.replace(/\s+/g, ' ').trim().split(' ').map(function (word) {
      if (/^[A-Z]{2,5}$/.test(word) && !/[a-z]/.test(word)) return word;   // CNC, HVAC, UAE
      return word.split(/([\/\-(),&])/).map(function (p) { if (!/^[A-Za-z]+$/.test(p)) return p; if (/[a-z]/.test(p) && /[A-Z]/.test(p.slice(1))) return p; var l = p.toLowerCase(); if (spell) l = tidyFixWord(l); return /^(and|of|the|for|in|at|to|a|an|or)$/.test(l) && p !== word ? l : tidyCap(l); }).join('');
    }).join(' ');
  }
  function tidyName(s) {   // people: Florencio Anaya Jr, Maria dela Cruz, John O'Brien, Ana-Marie Lopez
    if (typeof s !== 'string' || !s.trim()) return s;
    return s.replace(/\s+/g, ' ').trim().split(' ').map(function (word, idx) {
      if (/[a-z]/.test(word) && /[A-Z]/.test(word.slice(1))) return word;   // McDonald, DeLeon: someone typed it on purpose
      var l = word.toLowerCase().replace(/[^a-z.'\-]/g, function (c) { return c; });
      if (/^(jr|sr)\.?$/.test(l)) return tidyCap(l.replace('.', '')) + (l.slice(-1) === '.' ? '.' : '');
      if (/^(ii|iii|iv|vi|vii|viii)$/.test(l)) return l.toUpperCase();
      if (idx > 0 && /^(de|del|da|van|von|bin|bint|al|la|di|du|y)$/.test(l)) return l;
      return l.split(/([\-'])/).map(function (p) { if (!/^[a-z]/.test(p)) return p; if (/^mc[a-z]{2,}$/.test(p)) return 'Mc' + tidyCap(p.slice(2)); return tidyCap(p); }).join('');
    }).join(' ');
  }
  var TIDY_INFO = { 'job position': 'text', 'position': 'text', 'program applied': 'text', 'country applied': 'text', 'nationality': 'text' };
  function tidyPayload(j) {   // walks an API answer and tidies the display fields in place
    if (!j || typeof j !== 'object') return j;
    if (Array.isArray(j)) { j.forEach(tidyPayload); return j; }
    Object.keys(j).forEach(function (k) { var v = j[k];
      if (typeof v === 'string') { if (k === 'client_name') j[k] = tidyName(v); else if (k === 'job_position' || k === 'program_applied') j[k] = tidyText(v, true); else if (k === 'country_applied') j[k] = tidyText(v, true); }
      else if (v && typeof v === 'object') tidyPayload(v); });
    if (typeof j.label === 'string' && typeof j.value === 'string' && TIDY_INFO[j.label.trim().toLowerCase()]) j.value = tidyText(j.value, true);
    return j;
  }
  // The service answers from one region. Asking for that region in the address avoids a redirect: iPhone Safari drops the site's name on a redirect and every save or sign-in is refused.
  function regional(base, path) { return base ? base + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'forceFunctionRegion=ap-northeast-1' : path; }
  // the installed app on a phone has no browser refresh button: this one reloads the page (the sign-in is kept); it asks first when a comment box has text in it
  // D-77: passkey (Face ID, Touch ID, fingerprint, Windows Hello) for the Super Admin and the interviewer
  var canPasskey = !!(window.PublicKeyCredential && navigator.credentials);
  function b64u(buf) { var a = new Uint8Array(buf), t = ''; for (var i = 0; i < a.length; i++) t += String.fromCharCode(a[i]); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(t) { var bin = atob(t.replace(/-/g, '+').replace(/_/g, '/')); var a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function passkeySignIn() {
    return api('POST', '/ui/api/passkey/login-options', {}).then(function (o) { return navigator.credentials.get({ publicKey: { challenge: unb64u(o.challenge), rpId: o.rp_id, userVerification: 'required', timeout: 120000 } }); })
      .then(function (c) { return api('POST', '/ui/api/passkey/login', { id: b64u(c.rawId), client_data: b64u(c.response.clientDataJSON), authenticator_data: b64u(c.response.authenticatorData), signature: b64u(c.response.signature) }); });
  }
  function passkeyAdd(code, label) {
    return api('POST', '/ui/api/passkey/register-options', { totp: code }).then(function (o) {
      return navigator.credentials.create({ publicKey: { challenge: unb64u(o.challenge), rp: { id: o.rp_id, name: 'Command Center' }, user: { id: unb64u(o.user_id), name: o.user_name, displayName: o.user_name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    }).then(function (c) { var r = c.response; return api('POST', '/ui/api/passkey/register', { id: b64u(c.rawId), client_data: b64u(r.clientDataJSON), authenticator_data: b64u(r.getAuthenticatorData()), public_key: b64u(r.getPublicKey()), label: label }); }).then(function (r) { try { localStorage.setItem('pic_pk_here', '1'); } catch (e) { /* ignore */ } return r; });
  }
  var typedSso = ''; var freshCode = null;   // the code just used to sign in, kept for a few seconds so it need not be typed again to add Face ID
  function offerPasskey(typed) {
    typedSso = ''; if (!canPasskey || !state.user || ['approver', 'interviewer', 'facilitator'].indexOf(state.user.role) < 0) return; freshCode = typed ? { code: typed, at: Date.now() } : null;
    api('GET', '/ui/api/passkeys').then(function (x) { if (!x || !x.items) return; var here = false, snoozed = false; try { here = localStorage.getItem('pic_pk_here') === '1'; snoozed = Number(localStorage.getItem('pic_pk_snooze') || 0) > Date.now(); } catch (e) { /* private window */ } if (!x.items.length || (!here && !snoozed)) { try { localStorage.setItem('pic_pk_snooze', String(Date.now() + 3 * 86400000)); } catch (e) { /* ignore */ } passkeyDialog(); } }).catch(function () {});   // D-79: a passkey belongs to one device; ask again on each new device (every 3 days until added)
  }
  // every text box grows to show all of its text, so nothing has to be scrolled inside a small box
  var fitQueued = false;
  function fitText(t) { if (!t.offsetParent && !t.offsetHeight) return; t.style.height = 'auto'; if (t.scrollHeight) { t.style.height = (t.scrollHeight + t.offsetHeight - t.clientHeight) + 'px'; t.style.overflowY = 'hidden'; } }
  function fitAll() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(function () { fitQueued = false; var y = window.scrollY; var d = document.querySelector('.drawer'); var dy = d ? d.scrollTop : 0; Array.prototype.forEach.call(document.querySelectorAll('textarea'), fitText); window.scrollTo(0, y); if (d) d.scrollTop = dy; }); }
  function labelTables() { Array.prototype.forEach.call(document.querySelectorAll('table:not(.cards)'), function (t) { var heads = Array.prototype.map.call(t.querySelectorAll('thead th'), function (x) { return x.textContent; }); if (!heads.length) return; t.className = (t.className ? t.className + ' ' : '') + 'cards'; Array.prototype.forEach.call(t.querySelectorAll('tbody tr'), function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { td.setAttribute('data-label', heads[i] || ''); }); }); }); }
  var lastTab = null, enterTimer = null;
  function enterScreen() {
    var key = (state.user ? state.tab : 'login') + '|' + (document.querySelector('.hero, .accgrid') ? 'data' : ''); if (key === lastTab || !document.body) return; lastTab = key;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.body.classList.add('entering'); clearTimeout(enterTimer); enterTimer = setTimeout(function () { document.body.classList.remove('entering'); }, 1800);
    Array.prototype.forEach.call(document.querySelectorAll('.countup, .stat .num, .acctile strong'), function (el) {
      var end = Number(el.textContent); if (!(end > 0) || Math.floor(end) !== end) return; var t0 = null;
      function step(t) { if (t0 === null) t0 = t; var p = Math.min(1, (t - t0) / 900); el.textContent = String(Math.round(end * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); }
      requestAnimationFrame(step); setTimeout(function () { el.textContent = String(end); }, 1200);
    });
  }
  if (window.MutationObserver) new MutationObserver(function () { labelTables(); enterScreen(); fitAll(); }).observe(document.documentElement, { childList: true, subtree: true });
  if (typeof document !== 'undefined' && document.addEventListener) {   // (kept guarded so the code can also be evaluated without a page)
  document.addEventListener('input', function (e) { if (e.target && e.target.tagName === 'TEXTAREA') fitAll(); }, true);
  document.addEventListener('toggle', fitAll, true); window.addEventListener('resize', fitAll);
  }
  function resetInterviewerDialog(only) {
    var who = { RGOS: 'interview@resideglobal.ae', RGAB: 'interviewer@rgabureau.com' };
    var old = document.getElementById('reset-dialog'); if (old) old.remove();
    var out = h('div'); var msg = h('p', { class: 'err', role: 'alert' });
    var pick = function (co) { both.forEach(function (x) { x.disabled = true; }); msg.textContent = '';
      api('POST', '/ui/api/interviewer-reset', { company: co }).then(function (r) {
        var text = ['Hi, your interview account is ready again.', '', '1) Open ' + location.origin, '2) Choose "Login name". In Google Authenticator, first delete any old "Command Center" entry', '3) Login name: ' + r.email, '4) Temporary PIN (type it in the "Password or PIN" box): ' + r.temporary_password, '5) Leave the Authenticator code EMPTY and press Sign in', '6) The next screen sets up Google Authenticator. Then choose your own PIN (at least 6 numbers). Please finish it.', '7) When asked, add your fingerprint or Face ID. Next time just press "Sign in with fingerprint or Face ID".', '', 'After that, always sign in with your PIN and the 6-digit code. Please do not share or screenshot your PIN.'].join('\n');
        var box = h('textarea', { readonly: 'readonly', rows: '13', 'aria-label': 'Message for the interviewer', id: 'reset-text' }); box.value = text;
        var copy = function () { box.select(); (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied. Paste it in WhatsApp.', 'ok'); }).catch(function () { msg.textContent = 'Press and hold the message to copy it.'; }); };
        both.forEach(function (x) { x.remove(); }); out.appendChild(h('p', { class: 'note', text: 'Done. This message is shown only once.' })); out.appendChild(box);
        out.appendChild(h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', id: 'reset-copy', text: 'Copy message', onclick: copy }), navigator.share ? h('button', { class: 'btn secondary', type: 'button', text: 'Share to WhatsApp', onclick: function () { navigator.share({ text: text }).catch(function () {}); } }) : null));
      }).catch(function (e) { both.forEach(function (x) { x.disabled = false; }); msg.textContent = (e && e.message) || 'The reset did not work. Try again.'; });
    };
    var both = [h('button', { class: 'btn', type: 'button', id: 'reset-go-' + only, text: 'Yes, reset the ' + only + ' interviewer', onclick: function () { pick(only); } })];
    var dlg = h('dialog', { id: 'reset-dialog' }, h('h2', { text: 'Reset ' + only + ' interviewer sign-in' }), h('p', { class: 'note', text: 'Login name: ' + who[only] + '. Only this ' + only + ' account is reset. The other company\'s interviewer is not touched.' }), h('p', { class: 'note', text: 'Use this when the interviewer forgot the password or PIN. He gets a temporary PIN, chooses his own PIN and sets up Google Authenticator again. He is signed out everywhere and his fingerprint or Face ID sign-in is removed.' }), h('div', { class: 'ivsubmit' }, both[0]), out, msg,
      h('div', { class: 'ivsubmit' }, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dlg.close(); dlg.remove(); } })));
    document.body.appendChild(dlg); dlg.showModal();
  }
  function passkeyDialog() {
    var old = document.getElementById('passkey-dialog'); if (old) old.remove();
    var list = h('div'); var msg = h('p', { class: 'err', role: 'alert' });
    var code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', id: 'pk-code', 'aria-label': 'Code from your authenticator app', placeholder: 'Code from your app' });
    if (freshCode && Date.now() - freshCode.at < 45000) code.value = freshCode.code;
    var help = h('p', { class: 'note', id: 'pk-help', text: code.value ? 'Your sign-in code is already filled in. Just press the button, then use Face ID, Touch ID or Windows Hello.' : 'Do not make up a number. Open your authenticator app and type the 6 numbers it shows now for Command Center, the same code you sign in with. You do this once.' });
    var name = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Windows/.test(navigator.userAgent) ? 'Windows PC' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'This device';
    function load() { api('GET', '/ui/api/passkeys').then(function (x) { list.textContent = ''; if (!x.items.length) list.appendChild(h('p', { class: 'note', text: 'Not added yet.' }));
      x.items.forEach(function (k) { list.appendChild(h('div', { class: 'ivrow' }, h('strong', { text: k.label }), h('span', { class: 'note', text: ' added ' + localDate(k.created_at) + (k.last_used_at ? ', last used ' + localDate(k.last_used_at) : '') }), h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { api('POST', '/ui/api/passkeys/remove', { id: k.id }).then(load).catch(function (e) { msg.textContent = e.message; }); } }))); }); }).catch(function (e) { msg.textContent = e.message; }); }
    var add = h('button', { class: 'btn', type: 'button', id: 'pk-add', text: 'Add it on this ' + name, onclick: function () { if (!/^[0-9]{6}$/.test(code.value.trim())) { msg.textContent = 'Type the 6 numbers from your authenticator app first.'; return; } add.disabled = true; msg.textContent = '';
      passkeyAdd(code.value.trim(), name).then(function () { code.value = ''; freshCode = null; add.disabled = false; help.textContent = 'Done. You do not need to add it again on this device.'; toast('Added. Next time press Sign in with fingerprint or Face ID.', 'ok'); load(); }).catch(function (e) { add.disabled = false; code.value = ''; freshCode = null; help.textContent = 'Open your authenticator app and type the 6 numbers it shows now for Command Center.'; msg.textContent = e && e.name === 'NotAllowedError' ? 'Cancelled. Press the button to try again.' : (e && e.message) || 'It could not be added.'; }); } });
    var dlg = h('dialog', { id: 'passkey-dialog' }, h('h2', { text: 'Fingerprint or Face ID sign-in' }), h('p', { class: 'note', text: 'Sign in with your fingerprint, Face ID or Windows Hello. No PIN, password or code to type. Add it only on your own phone or computer.' }), list,
      canPasskey ? h('div', null, help, h('div', { class: 'ivsubmit' }, code, add)) : h('p', { class: 'err', text: 'This browser cannot do this. Open the page in Chrome or Safari.' }), msg, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dlg.close(); dlg.remove(); } }));
    document.body.appendChild(dlg); dlg.showModal(); load();
  }
  // owner, 26 Dec: the Super Admin takes over a staff screen. Kept for this browser tab only; the server accepts it from the Super Admin alone.
  function takeOver() { try { return JSON.parse(window.sessionStorage.getItem('pic_view_as') || 'null'); } catch (e) { return null; } }
  function takeOverSet(v) { try { if (v) window.sessionStorage.setItem('pic_view_as', JSON.stringify(v)); else window.sessionStorage.removeItem('pic_view_as'); } catch (e) { /* none */ } }
  function takeOverOpen(v) { takeOverSet(v); window.location.reload(); }
  function takeOverBar() {
    var v = takeOver(); if (!v || !state.user || !state.user.taken_over_by) return null;
    return h('div', { class: 'banner takeover', role: 'status', id: 'takeover-bar' },
      h('strong', { text: 'You have taken over ' + v.name + "'s screen. What you do here is real and is recorded with your name." }),
      h('button', { class: 'btn', type: 'button', id: 'takeover-exit', text: 'Back to my screen', onclick: function () { takeOverOpen(null); } }));
  }
  function takeOverDialog() {
    var list = h('div', null, h('p', { class: 'note', text: 'Loading...' }));
    var dlg = h('dialog', { id: 'takeover-dialog' }, h('h2', { text: 'Take over a staff screen' }), h('p', { class: 'note', text: 'You see their screen and can work on it. Their password, team chat, phone alerts, time record and "I have read this" stay theirs.' }), list,
      h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dlg.close(); dlg.remove(); } }));
    document.body.appendChild(dlg); dlg.showModal();
    api('GET', '/ui/api/staff-screens').then(function (x) {
      list.textContent = '';
      (x.items || []).forEach(function (u) { list.appendChild(h('div', { class: 'ivrow' }, h('strong', { text: u.name }), h('span', { class: 'note', text: ' ' + (u.role === 'interviewer' ? 'interviewer' : 'facilitator') + (u.company ? ', ' + u.company : ', both companies') }),
        h('button', { class: 'btn secondary', type: 'button', text: 'Take over', onclick: function () { takeOverOpen({ id: u.id, name: u.name }); } }))); });
      if (!(x.items || []).length) list.appendChild(h('p', { class: 'note', text: 'No staff screens.' }));
    }).catch(function (e) { list.textContent = ''; list.appendChild(h('p', { class: 'err', text: (e && e.message) || 'Could not load.' })); });
  }
  function refreshPage() { var typed = [].some.call(document.querySelectorAll('textarea'), function (t) { return !t.disabled && t.value.trim() !== ''; }); if (!typed || window.confirm('Refresh now? Anything typed and not yet saved will be lost.')) location.reload(); }
  function api(method, path, body, requestOptions) {
    var t0 = Date.now(); var failed = null;
    var requestUser = state.user; var requestSession = typeof liveSession === 'number' ? liveSession : 0;
    var base = window.PIC_API_BASE || '';
    if (state && state.showTest && method === 'GET' && /^\/ui\/api\/(calendar|results|booking|lists)/.test(path)) path += (path.indexOf('?') >= 0 ? '&' : '?') + 'test=1';   // owners only: the server ignores it for everyone else
    var opts = { method: method, credentials: base ? 'omit' : 'same-origin', headers: {} };
    if (method !== 'GET') opts.headers['x-pic-csrf'] = '1';
    if (base) { var tk = getToken(); if (tk) opts.headers.authorization = 'Bearer ' + tk; }
    var va = typeof takeOver === 'function' ? takeOver() : null; if (va && !/\/ui\/api\/(login|logout|passkey\/login)/.test(path)) opts.headers['x-view-as'] = va.id;
    if (body !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
    var controller = new AbortController(); var expired = false;
    var externalSignal = requestOptions && requestOptions.signal;
    function cancelRequest() { controller.abort(); }
    if (externalSignal) { if (externalSignal.aborted) cancelRequest(); else externalSignal.addEventListener('abort', cancelRequest, { once: true }); }
    opts.signal = controller.signal;
    var timer = setTimeout(function () { expired = true; controller.abort(); }, method === 'GET' ? (/\/live-updates/.test(path) ? 35000 : /\/preview/.test(path) ? 60000 : 25000) : 45000);
    var tracked = (method !== 'GET' && !/\/(draft|presence|logout|heartbeat|live-updates|viewing|chat\/[A-Z]+\/react|push)/.test(path)) || /\/booking\/[^/]+\/preview/.test(path);
    if (tracked) busyOn(busyText(method, path));
    return fetch(regional(base, path), opts).then(function (r) {
      return r.json().catch(function (e) { if (expired) throw e; return null; }).then(function (j) {
        if (r.ok && !(typeof isPendingActionResponse === 'function' && isPendingActionResponse(j)) && (!j || j.ok !== false) && toastFor(method, path)) toast(toastFor(method, path));
        if (j && j.token && (path === '/ui/api/login' || path === '/ui/api/login-sso' || path === '/ui/api/launch' || path === '/ui/api/passkey/login') && base) setToken(j.token, j.user && j.user.role);
        if (path === '/ui/api/logout' && base) setToken(null);
        if (r.status === 401 && path !== '/ui/api/login' && !(j && j.error && j.error.code === 'invalid_credentials') && state.user === requestUser && (typeof liveSession !== 'number' || liveSession === requestSession)) { if (typeof endSession === 'function') endSession(); else state.user = null; render(); }
        if (!r.ok) { var e = new Error((j && j.error && j.error.message) || 'Request failed'); e.code = j && j.error && j.error.code; e.status = r.status; throw e; }
        return typeof tidyPayload === 'function' ? tidyPayload(j) : j;
      });
    }).catch(function (e) {
      failed = e && e.status ? e.status : (expired ? 'timeout' : 'network');
      if (expired || (e && e.name === 'AbortError')) { var timeout = new Error(method === 'GET' ? 'This is taking too long. Check your connection and press Retry or Refresh.' : 'The response took too long. The change may have reached the company. Refresh and check its status before trying again.'); timeout.code = 'request_timeout'; throw timeout; }
      if (e && e.status) throw e;
      if (e instanceof TypeError) { var network = new Error(method === 'GET' ? 'The connection was interrupted. Check your connection and press Retry or Refresh.' : 'The connection was interrupted. The change may have reached the company. Refresh and check its status before trying again.'); network.code = 'network_error'; throw network; }
      throw e;
    }).finally(function () { if (tracked) busyOff(); clearTimeout(timer); if (externalSignal) externalSignal.removeEventListener('abort', cancelRequest); reportSlow(method, path, failed, Date.now() - t0); });
  }
  // owner, 19 Dec: every press that waits for a company shows that it is working, with the seconds counting, so nobody presses twice
  var busyN = 0, busyTimer = null, busyT0 = 0, busyWhat = '';
  function busyText(method, path) { return /\/release$/.test(path) ? 'Sending the release to the company' : /\/preview/.test(path) ? 'Getting the result design from the company' : /\/action$/.test(path) ? 'Sending to the company' : 'Working'; }
  function busyDraw() {
    var bar = document.getElementById('busybar'); if (!bar) return; var sec = Math.round((Date.now() - busyT0) / 1000);
    bar.querySelector('span').textContent = busyWhat + '... ' + sec + ' s' + (sec >= 6 ? '. This can take up to 30 seconds. Please do not press the button again.' : '');
  }
  function busyOn(what) {
    if (typeof document === 'undefined') return;   // (evaluated without a page, for example by the tests)
    busyN++; busyWhat = what;
    if (busyN === 1) { busyT0 = Date.now(); var bar = document.getElementById('busybar'); if (!bar) { bar = h('div', { id: 'busybar', role: 'status', 'aria-live': 'polite' }, h('i', { class: 'busyspin' }), h('span', { text: '' })); document.body.appendChild(bar); } bar.style.display = 'flex'; busyDraw(); busyTimer = setInterval(busyDraw, 500); }
  }
  function busyOff() { if (typeof document === 'undefined') return; busyN = Math.max(0, busyN - 1); if (busyN === 0) { clearInterval(busyTimer); busyTimer = null; var bar = document.getElementById('busybar'); if (bar) bar.style.display = 'none'; } }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayDubai() { return new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10); }
  function addDays(ds, n) { var d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dow(ds) { return new Date(ds + 'T00:00:00Z').getUTCDay(); }
  function isoStart(ds) { return ds + 'T00:00:00+04:00'; }
  function localDate(iso) { return new Date(Date.parse(iso) + 4 * 3600000).toISOString().slice(0, 10); }
  function localTime(iso) { return new Date(Date.parse(iso) + 4 * 3600000).toISOString().slice(11, 16); }
  function fmtDay(ds) { return new Date(ds + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function companyBadge(c) { return h('span', { class: 'co co-' + c, text: c }); }
  function chip(text, kind) { return h('span', { class: 'chip' + (kind ? ' ' + kind : ''), text: text }); }
  function statusLabel(s) { return ({ confirmed: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled', no_show: 'No-show', not_completed: 'Interview Not Completed' })[s] || s; }
  function statusKind(s) { return s === 'completed' ? 'ok' : s === 'not_completed' ? 'warn' : (s === 'cancelled' || s === 'no_show') ? 'bad' : ''; }
  var INCOMPLETE_EXPLANATION = 'Interview Not Completed - Client joined the scheduled Zoom interview but disconnected during the session and did not rejoin the meeting. No further response was received from the client regarding the continuation of the interview. Interview was not completed.';
  var ASSESS = { none: 'Not started', draft: 'Draft', submitted: 'Submitted', awaiting_advisor: 'Awaiting advisor', approved: 'Approved', released: 'Released' };

  // ------------------------------------------------------------ data
  // Smooth clicks: every menu click first redraws at once from what is already known (the company filter and the menus work on the loaded list, never on the network),
  // then fresh data is fetched quietly and the screen is redrawn when it arrives. Calendar ranges are cached (a bigger cached range also serves a smaller one) and the next/previous range is fetched ahead.
  var calCache = []; var resCache = {}; var calPending = {}; var calEpoch = 0;
  function uniqueBookings(items) {
    var seen = Object.create(null); var result = [];
    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (!item || typeof item.id !== 'string') return;
      var key = String(item.company || '') + ':' + item.id; var index = seen[key];
      if (index === undefined) { seen[key] = result.length; result.push(item); return; }
      var previous = result[index];
      if (Number(item.version || 0) >= Number(previous.version || 0)) result[index] = Object.assign({}, previous, item, { details: item.details || previous.details });
    });
    return result;
  }
  function rangeFor(d, view) {
    d = d || state.date; view = view || state.view;
    if (view === 'day') return [d, addDays(d, 1)];
    if (view === 'week') { var s = addDays(d, -((dow(d) + 6) % 7)); return [s, addDays(s, 7)]; }
    var first = d.slice(0, 8) + '01'; var s2 = addDays(first, -((dow(first) + 6) % 7)); return [s2, addDays(s2, 42)];
  }
  function calLookup(r) {
    var f = Date.parse(isoStart(r[0])), t = Date.parse(isoStart(r[1])), best = null;
    calCache.forEach(function (e) { if (e.from <= f && e.to >= t && (!best || e.at > best.at)) best = e; });
    if (!best) return null;
    return { items: best.items.filter(function (i) { var s = Date.parse(i.start); return s >= f && s < t; }), exact: best.from === f && best.to === t, at: best.at };
  }
  function calFetch(r) {
    var f = Date.parse(isoStart(r[0])), t = Date.parse(isoStart(r[1]));
    var epoch = calEpoch;
    var key = (limited() ? 'interviewer:' : 'full:') + f + ':' + t + ':' + epoch;
    if (calPending[key]) return calPending[key];
    calPending[key] = api('GET', (limited() ? '/ui/api/interviewer/calendar' : '/ui/api/calendar') + '?from=' + encodeURIComponent(isoStart(r[0])) + '&to=' + encodeURIComponent(isoStart(r[1]))).then(function (j) {
      if (epoch !== calEpoch) return [];
      j.items = uniqueBookings(j.items);
      calCache = calCache.filter(function (e) { return !(e.from === f && e.to === t); }); calCache.push({ from: f, to: t, items: j.items, at: Date.now() });
      if (calCache.length > 12) calCache.shift();
      return j.items;
    }).finally(function () { delete calPending[key]; });
    return calPending[key];
  }
  function loadCalendar(force) {
    if (state.tab !== 'calendar') return Promise.resolve();
    var r = rangeFor(); var key = isoStart(r[0]) + '|' + isoStart(r[1]); var hit = calLookup(r);
    if (!force && hit && hit.exact && Date.now() - hit.at < 20000) return Promise.resolve();       // fresh enough: nothing to fetch
    return calFetch(r).then(function () {
      var now = rangeFor(); if (isoStart(now[0]) + '|' + isoStart(now[1]) === key && state.tab === 'calendar') { state.items = (calLookup(r) || { items: [] }).items; state.error = null; state.calLoading = false; }
      setTimeout(prefetchCalendar, 400);
    }).catch(function (e) { var now = rangeFor(); if (state.tab === 'calendar' && isoStart(now[0]) + '|' + isoStart(now[1]) === key) { state.error = e.message; state.calLoading = false; } });
  }
  function prefetchCalendar() {
    if (state.tab !== 'calendar' || !state.user || state.drawer || document.visibilityState !== 'visible' || (navigator.connection && navigator.connection.saveData)) return;
    var step = state.view === 'day' ? 1 : state.view === 'week' ? 7 : 30;
    [step].forEach(function (n) {
      var d = state.view === 'month' ? shiftMonth(n > 0 ? 1 : -1) : addDays(state.date, n); var r = rangeFor(d, state.view);
      if (!calLookup(r)) calFetch(r).catch(function () {});
    });
  }
  function loadWide(narrow) {   // owner, 19 Dec: Today and Send results only need the last three weeks, so they ask for less and open much faster
    var from = addDays(todayDubai(), narrow ? -22 : -30), to = addDays(todayDubai(), narrow ? 2 : 62);
    return api('GET', '/ui/api/calendar?from=' + encodeURIComponent(isoStart(from)) + '&to=' + encodeURIComponent(isoStart(to)))
      .then(function (j) { state.wide = uniqueBookings(j.items); if (state.tab === 'queues' || state.tab === 'send' || state.tab === 'today') state.error = null; if (typeof updateTopClocks === 'function') updateTopClocks(); }).catch(function (e) { if (state.tab === 'queues' || state.tab === 'send') state.error = e.message; });
  }
  function resKey() { var rr = resRange(); return '/ui/api/results?from=' + encodeURIComponent(isoStart(rr[0])) + '&to=' + encodeURIComponent(isoStart(rr[1])) + (state.company ? '&company=' + state.company : ''); }
  // what can be shown immediately for the current tab (called right after a click, before any network)
  function prime() {
    if (state.tab === 'calendar') { var hit = calLookup(rangeFor()); state.items = hit ? hit.items : []; state.calLoading = !hit; }
    if (state.tab === 'results') state.tabData.results = resCache[resKey()] || null;
  }
  function loadControls() { if (limited()) return Promise.resolve(); return api('GET', '/ui/api/controls').then(function (c) { state.controls = c; }).catch(function () {}); }

  // ------------------------------------------------------------ pieces
  function eventButton(it) {
    if (limited()) return limitedEvent(it);
    var d = it.details || {};
    var title = d.client_name || (it.details_unavailable ? 'Details unavailable' : 'Loading details');
    var chips = h('div', { class: 'chips' },
      chip(statusLabel(it.status), statusKind(it.status)),
      phase(it) === 'ongoing' ? chip('Ongoing now', 'warn') : null,
      it.rescheduled ? chip('Rescheduled', 'warn') : null,
      d.documents ? chip('Docs: ' + docsLabel(d.documents), docsComplete(d.documents) ? 'ok' : 'warn') : null,
      isHistory(it) ? chip('Handled in ' + it.company + ' portal (history)', '') : chip('Assessment: ' + (ASSESS[it.assessment_status] || it.assessment_status), it.assessment_status === 'released' ? 'ok' : ''),
      d.advisor_confirmation ? chip('Advisor: ' + d.advisor_confirmation.replace('_', ' '), d.advisor_confirmation === 'confirmed' ? 'ok' : (d.advisor_confirmation === 'pending' ? 'warn' : '')) : null,
      d.verification_status ? chip('Verification: ' + d.verification_status, d.verification_status === 'verified' ? 'ok' : '') : null,
      d.result_release ? chip('Release: ' + d.result_release.replace('_', ' '), d.result_release === 'released' ? 'ok' : (d.result_release === 'ready' ? 'warn' : '')) : null);
    return h('button', { class: 'ev ' + it.company + ' ' + it.status, type: 'button', 'data-id': it.id, onclick: function () { openDrawer(it.id); },
      'aria-label': localTime(it.start) + ' ' + it.company + ' ' + title },
      h('div', { class: 'l1' }, h('strong', { text: localTime(it.start) + '-' + localTime(it.end) }), companyBadge(it.company), h('span', { text: title }),
        d.job_position ? h('span', { class: 'note', text: d.job_position }) : null, d.advisor_name ? h('span', { class: 'note', text: 'Advisor: ' + d.advisor_name }) : null),
      chips);
  }
  var STATUS_MENU = [['', 'All interviews'], ['upcoming', 'Upcoming'], ['ongoing', 'Ongoing now'], ['attended', 'Attended (completed)'], ['not_completed', 'Interview Not Completed'], ['cancelled', 'Cancelled'], ['no_show', 'No-show'], ['rescheduled', 'Rescheduled']];
  var ASSESS_MENU = [['', 'Any assessment'], ['none', 'Not started'], ['draft', 'Draft'], ['submitted', 'Submitted'], ['awaiting_advisor', 'Awaiting advisor'], ['approved', 'Approved'], ['released', 'Released']];
  function phase(it) { var now = Date.now(); return it.status === 'confirmed' ? (Date.parse(it.start) <= now && now < Date.parse(it.end) ? 'ongoing' : (Date.parse(it.start) > now ? 'upcoming' : 'overdue')) : it.status; }
  // An older interview (imported after it took place) is read-only history only while its company system supplies no Counselor or job for it;
  // as soon as the company returns them (RGAB owner's decision 2026-10-19), the normal buttons come back by themselves.
  // Documents: each company words them its own way (RGOS: "present"; the demo: "valid"). Complete = both passport and CV are on file; anything missing, expired or unclear counts as incomplete.
  var DOC_OK = ['valid', 'present', 'verified', 'complete', 'completed', 'ok', 'uploaded', 'received', 'on file', 'yes', 'true'];
  function docOk(v) { return DOC_OK.indexOf(String(v === undefined || v === null ? '' : v).toLowerCase()) >= 0; }
  function docsComplete(d) { return !!d && docOk(d.passport) && docOk(d.cv); }
  function docsLabel(d) { return d ? (docsComplete(d) ? 'complete' : 'incomplete') : '-'; }
  // ---- the Interviewer role: schedule + interview details + documents (view only). Nothing else is drawn for it, and the server refuses everything else anyway.
  function limited() { return !!(state.user && state.user.role === 'interviewer'); }
  function limitedEvent(it) {
    var d = it.details || {}; var title = d.client_name || (it.details_unavailable ? 'Details unavailable' : 'Loading details');
    return h('button', { class: 'ev ' + it.company + ' ' + it.status, type: 'button', 'data-id': it.id, onclick: function () { openDrawer(it.id); }, 'aria-label': localTime(it.start) + ' ' + title },
      h('div', { class: 'l1' }, h('strong', { text: localTime(it.start) + '-' + localTime(it.end) }), h('span', { text: title }), d.job_position ? h('span', { class: 'note', text: d.job_position }) : null, d.advisor_name ? h('span', { class: 'note', text: 'Advisor: ' + d.advisor_name }) : null),
      h('div', { class: 'chips' }, chip(statusLabel(it.status), statusKind(it.status))));
  }
  function limitedDrawer(box, dr) {
    var b = dr.b; var d = b.details || {};
    box.appendChild(h('h2', { text: d.client_name || 'Interview' }));
    var rows = [['Interview', localDate(b.start) + ' ' + localTime(b.start) + '-' + localTime(b.end) + ' (Dubai)'], ['Interview status', statusLabel(b.status)], ['Client', d.client_name || '-'], ['Job position', d.job_position || '-'], ['Advisor', d.advisor_name || '-'], ['Company', b.company]];
    (d.info || []).forEach(function (x) { rows.push([x.label, x.value]); });
    var dl = h('dl', { class: 'kv' }); rows.forEach(function (r) { dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { class: r[2] ? 'missing' : '', text: r[2] ? 'MISSING - ' + b.company + ' has not sent the program applied' : r[1] })); }); box.appendChild(dl);
    if (['confirmed', 'completed'].indexOf(b.status) >= 0) box.appendChild(h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', id: 'docs-btn', text: 'View uploaded documents side by side', onclick: function () { showDocuments(b); } })));
    box.appendChild(h('p', { class: 'note', text: 'View only. Documents are shown live, cannot be downloaded, and every opening is recorded.' }));
    return box;
  }
  function isHistory(x) { var d = x.details || {}; return !!x.pre_launch && x.company !== 'RGAB' && !d.advisor_name && !d.job_position && !d.advisor_confirmation; }
  function matches(it) {
    if (state.company && it.company !== state.company) return false;
    if (state.status) { var ph = phase(it); if (state.status === 'rescheduled' ? !it.rescheduled : state.status === 'attended' ? it.status !== 'completed' : state.status === 'upcoming' ? ph !== 'upcoming' : state.status === 'ongoing' ? ph !== 'ongoing' : it.status !== state.status) return false; }
    if (state.assess && it.assessment_status !== state.assess) return false;
    if (!state.search) return true;
    var q = state.search.toLowerCase(); var d = it.details || {};
    return [d.client_name, d.job_position, d.advisor_name, it.company, it.status].join(' ').toLowerCase().indexOf(q) >= 0;
  }

  function dayView(items, ds, marks) {
    var wrap = h('div', { class: 'card' });
    var list = items.filter(function (i) { return localDate(i.start) === ds && matches(i); }).sort(function (a, b) { return Date.parse(a.start) - Date.parse(b.start); });
    wrap.appendChild(h('h2', { text: fmtDay(ds) + ' (Dubai time)' }));
    if (!list.length) wrap.appendChild(h('p', { class: 'note', text: 'No interviews on this day for the selected filter.' }));
    var rows = list.map(function (it) { return { t: localTime(it.start), node: eventButton(it) }; });
    (marks || []).forEach(function (m) { if (m.date === ds) rows.push({ t: m.time, node: h('div', { class: 'mark', text: m.text }) }); });
    if (ds === todayDubai()) { var nd = new Date(Date.now() + 4 * 3600000); rows.push({ t: pad(nd.getUTCHours()) + ':' + pad(nd.getUTCMinutes()), node: h('div', { class: 'nowline', text: 'Now' }) }); }
    rows.sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; });
    rows.forEach(function (r) { wrap.appendChild(h('div', { class: 'dayrow' }, h('div', { class: 't', text: r.t }), r.node)); });
    return wrap;
  }
  function weekView(items) {
    var r = rangeFor(); var box = h('div', { class: 'week' });
    for (var i = 0; i < 7; i++) {
      var ds = addDays(r[0], i); var col = h('div', { class: 'col' + (ds === todayDubai() ? ' today' : '') }, h('h3', { text: DOW[dow(ds)] + ' ' + ds.slice(8) + '/' + ds.slice(5, 7) }));
      var list = items.filter(function (it) { return localDate(it.start) === ds && matches(it); });
      list.forEach(function (it) { col.appendChild(eventButton(it)); });
      if (!list.length) col.appendChild(h('p', { class: 'note', text: '-' }));
      box.appendChild(col);
    }
    return box;
  }
  function monthView(items) {
    var r = rangeFor(); var box = h('div', { class: 'month' });
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (d) { box.appendChild(h('div', { class: 'dow', text: d })); });
    for (var i = 0; i < 42; i++) {
      var ds = addDays(r[0], i);
      var list = items.filter(function (it) { return localDate(it.start) === ds && matches(it) && it.status !== 'cancelled'; });
      var cell = h('button', { class: 'cell' + (ds.slice(0, 7) !== state.date.slice(0, 7) ? ' other' : '') + (ds === todayDubai() ? ' today' : ''), type: 'button', 'aria-label': ds + ', ' + list.length + ' interviews',
        onclick: (function (d0) { return function () { state.view = 'day'; state.date = d0; refresh(); }; })(ds) },
        h('span', { class: 'd', text: ds.slice(8) }), list.length ? h('span', { class: 'n', text: String(list.length) }) : null);
      list.slice(0, 3).forEach(function (it) { cell.appendChild(h('span', { class: 'mini ' + it.company, text: localTime(it.start) + ' ' + it.company + (it.details && it.details.client_name ? ' ' + it.details.client_name : '') })); });
      box.appendChild(cell);
    }
    return box;
  }

  function calendarTab() {
    var r = rangeFor();
    var title = state.view === 'month' ? new Date(state.date + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      : state.view === 'week' ? fmtDay(r[0]) + ' - ' + fmtDay(addDays(r[1], -1)) : fmtDay(state.date);
    var step = state.view === 'day' ? 1 : state.view === 'week' ? 7 : 30;
    var bar = h('div', { class: 'toolbar' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'View' }, ['day', 'week', 'month'].map(function (v) {
        return h('button', { type: 'button', 'aria-pressed': String(state.view === v), text: v[0].toUpperCase() + v.slice(1), onclick: function () { state.view = v; refresh(); } });
      })),
      h('button', { class: 'btn secondary', type: 'button', text: 'Previous', onclick: function () { state.date = state.view === 'month' ? shiftMonth(-1) : addDays(state.date, -step); refresh(); } }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Today', onclick: function () { state.date = todayDubai(); refresh(); } }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Next', onclick: function () { state.date = state.view === 'month' ? shiftMonth(1) : addDays(state.date, step); refresh(); } }),
      h('span', { class: 'title', text: title }),
      h('input', { type: 'date', value: state.date, 'aria-label': 'Go to date', onchange: function (e) { if (e.target.value) { state.date = e.target.value; refresh(); } } }),
      limited() ? null : companyFilter(), limited() ? null : statusMenu(), searchBox());
    var body = state.view === 'day' ? dayView(state.items, state.date, breakMarks(state.date)) : state.view === 'week' ? weekView(state.items) : monthView(state.items);
    return h('div', null, limited() ? null : workflowOverview(), limited() ? null : statsStrip(), bar, state.error ? h('p', { class: 'err', text: state.error }) : null, state.calLoading ? h('p', { class: 'note', text: 'Loading interviews...' }) : null, body);
  }
  function isManualVerification(item) {
    return item.interview_type === 'manual_verification';
  }
  function assessmentTypeSummary(items, scope) {
    if (state.user.role !== 'approver' || state.calLoading || state.error) return null;
    var counts = { interview: 0, manual: 0, other: 0 };
    items.forEach(function (item) {
      if (state.company && item.company !== state.company) return;
      if (isManualVerification(item)) counts.manual++;
      else if (item.interview_type === 'interview_assessment') counts.interview++;
      else counts.other++;
    });
    return h('div', { class: 'card', role: 'group', 'aria-label': 'Assessment types' },
      h('strong', { text: 'Assessment cases ' + scope + (state.company ? ' (' + state.company + ')' : '') }),
      h('div', { class: 'actions' }, chip('Interview Assessment: ' + counts.interview, ''),
        chip('Manual Verification: ' + counts.manual, ''), counts.other ? chip('Other or missing type: ' + counts.other, '') : null));
  }
  function statsStrip() {
    var items = (state.items || []).filter(function (i) { return i.status !== 'cancelled'; });
    var by = function (c) { return items.filter(function (i) { return i.company === c; }).length; };
    var attention = items.filter(function (i) { if (isHistory(i)) return false;  return i.status === 'completed' && ['none', 'draft', 'submitted'].indexOf(i.assessment_status) >= 0 || i.assessment_status === 'awaiting_advisor' || (i.assessment_status === 'approved' && i.status === 'completed'); }).length;
    var scope = state.view === 'day' ? 'this day' : state.view === 'week' ? 'this week' : 'this month';
    function tile(cls, num, lbl, company, tip) { return h('button', { class: 'stat ' + cls, type: 'button', 'aria-pressed': String(state.company === company && cls !== 's-ATT'), title: tip,
      onclick: function () { if (cls === 's-ATT') { state.tab = 'queues'; refresh(); return; } state.company = company; refresh(); } }, h('span', { class: 'num', text: String(num) }), h('span', { class: 'lbl', text: lbl })); }
    return h('div', null, h('div', { class: 'stats' }, tile('s-ALL', items.length, 'Cases ' + scope, '', 'Show both companies'), tile('s-RGOS', by('RGOS'), 'RGOS', 'RGOS', 'Show RGOS only'), tile('s-RGAB', by('RGAB'), 'RGAB', 'RGAB', 'Show RGAB only'), tile('s-ATT', attention, 'Need your attention', '', 'Open the queues')), assessmentTypeSummary(items, scope));
  }
  // Tutorials: narrated videos, one per menu, listed in the left menu's last entry. Files live next to the page in videos/ (manifest.json lists them).
  function tutorialsTab() {
    var m = state.tabData.videos; var KEEP = ['calendar', 'interview', 'assessment', 'availability', 'links', 'results', 'grading', 'interviewer-portal'];   // owner, 19 Dec: only videos that still match the screens
    var list = ((m && m.chapters) || []).filter(function (c) { return KEEP.indexOf(c.id) >= 0; });
    if (m === undefined) return h('div', { class: 'card' }, h('h2', { text: 'Tutorials' }), h('p', { class: 'note', text: 'Loading the tutorials...' }));
    var quick = h('div', { class: 'card' }, h('h2', { text: 'Quick guide: Send results' }), h('ol', null, ['Open Send results (the first menu).', 'Each row is one finished interview. The bar shows how far it is: Interview, Score, Submitted, Confirmed, Released.', 'Press the one big button on the row. Wait up to 30 seconds and do not press twice.', 'If the row says it is waiting for the interviewer or advisor, nothing to press: that person must act first.', 'If a yellow tag shows another name, that person has the interview open: check with them first.', 'After sending, follow the result under After sending.'].map(function (t) { return h('li', { text: t }); })), h('p', { class: 'note', text: 'The videos below are the ones that still match the screens. Videos for the removed menus were taken out.' }));
    if (!list.length) return h('div', null, quick, h('p', { class: 'note', text: 'No videos to show yet.' }));
    var cur = state.tutorial && list.filter(function (c) { return c.id === state.tutorial; })[0] || list[0];
    var player = h('video', { class: 'player', controls: true, preload: 'metadata', src: 'videos/' + cur.file, 'aria-label': cur.title });
    if (cur.poster) player.setAttribute('poster', 'videos/' + cur.poster);
    var steps = list.map(function (c) {
      return h('button', { class: 'chap' + (c.id === cur.id ? ' on' : ''), type: 'button', 'data-chapter': c.id, onclick: function () { state.tutorial = c.id; state.fx = true; state.forceRender = true; renderMain(); state.forceRender = false; } },
        h('span', { class: 'chap-n', text: c.id === 'full' ? 'All' : String(list.filter(function (x) { return x.id !== 'full'; }).indexOf(c) + 1) }), h('span', { class: 'chap-t' }, h('strong', { text: c.title }), h('span', { class: 'note', text: (c.minutes ? c.minutes + ' min - ' : '') + (c.summary || '') })));
    });
    var markers = (cur.markers || []).length ? h('div', { class: 'markers', 'aria-label': 'Jump to a chapter' }, cur.markers.map(function (mk) { return h('button', { class: 'btn secondary mk', type: 'button', text: Math.floor(mk.t / 60) + ':' + (mk.t % 60 < 10 ? '0' : '') + (mk.t % 60) + ' ' + mk.title, onclick: function () { player.currentTime = mk.t; player.play().catch(function () {}); } }); })) : null;
    var learned = {}; try { learned = JSON.parse(window.localStorage.getItem('pic_learned') || '{}'); } catch (e) { learned = {}; }
    var points = (cur.points || []).length ? h('div', { class: 'points' }, h('h3', { text: 'Remember' }), (cur.points || []).map(function (pt, i) {
      var key = cur.id + ':' + i; var cb = h('input', { type: 'checkbox', id: 'pt-' + key, checked: !!learned[key], onchange: function (e) { learned[key] = e.target.checked; try { window.localStorage.setItem('pic_learned', JSON.stringify(learned)); } catch (x) { /* optional */ } } });
      return h('label', { class: 'pt', for: 'pt-' + key }, cb, h('span', { text: pt })); })) : null;
    return h('div', null, quick, h('div', { class: 'tutorials' }, h('div', null, h('div', { class: 'card' }, h('h2', { text: cur.title }), player, markers, h('p', { class: 'note', text: cur.summary || '' }), points)), h('div', { class: 'card chapters' }, h('h2', { text: 'Chapters' }), steps)));
  }
  function shiftMonth(n) { var d = new Date(state.date + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n, 1); return d.toISOString().slice(0, 10); }
  function breakMarks(ds) {
    var out = [];
    ((state.tabData.avail || {}).recurring || []).forEach(function (b) { if (b.weekdays.indexOf(dow(ds)) >= 0) out.push({ date: ds, time: b.start, text: 'Break ' + b.start + '-' + b.end + ' (' + b.label + ')' }); });
    ((state.tabData.avail || {}).unavailability || []).forEach(function (u) { if (localDate(u.start) <= ds && localDate(u.end) >= ds) out.push({ date: ds, time: localTime(u.start), text: u.kind + ': ' + (u.reason || 'unavailable') }); });
    return out;
  }
  function menu(id, label, opts, key) {
    var sel = h('select', { id: id, 'aria-label': label, title: label, onchange: function (e) { state[key] = e.target.value; refresh(); } }, opts.map(function (o) { return h('option', { value: o[0], text: o[1], selected: state[key] === o[0] }); }));
    return sel;
  }
  function statusMenu() { return h('span', { class: 'menus' }, menu('status-filter', 'Interview status', STATUS_MENU, 'status'), menu('assess-filter', 'Assessment result', ASSESS_MENU, 'assess')); }
  function companyFilter() {
    return h('div', { class: 'seg', role: 'group', 'aria-label': 'Company filter' }, [['', 'Both'], ['RGOS', 'RGOS'], ['RGAB', 'RGAB']].map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String(state.company === o[0]), text: o[1], onclick: function () { state.company = o[0]; refresh(); } });
    }));
  }
  function searchBox() {
    var inp = h('input', { type: 'search', placeholder: 'Search client, job, advisor', 'aria-label': 'Search', value: state.search, oninput: function (e) { state.search = e.target.value; clearTimeout(searchBox.t); searchBox.t = setTimeout(function () { var pos = e.target.selectionStart; renderMain(); var again = document.querySelector('input[type=search]'); if (again) { again.focus(); again.setSelectionRange(pos, pos); } }, 200); } });
    return inp;
  }

  // ------------------------------------------------------------ queues
  function queueTable(rows, empty) {
    if (!rows.length) return h('p', { class: 'note', text: empty });
    var t = h('table', null, h('thead', null, h('tr', null, ['When (Dubai)', 'Company', 'Client', 'Job', 'Advisor', 'Interview', 'Docs', 'Assessment', 'Advisor confirm', 'Release'].map(function (x) { return h('th', { text: x }); }))));
    var tb = h('tbody');
    rows.forEach(function (it) {
      var d = it.details || {};
      var tr = h('tr', { 'data-id': it.id, tabindex: '0', onclick: function () { openDrawer(it.id); }, onkeydown: function (e) { if (e.key === 'Enter') openDrawer(it.id); } },
        h('td', { text: localDate(it.start) + ' ' + localTime(it.start) }), h('td', null, companyBadge(it.company)), h('td', { text: d.client_name || '-' }), h('td', { text: d.job_position || '-' }),
        h('td', { text: d.advisor_name || '-' }), h('td', { text: statusLabel(it.status) }),
        h('td', { text: docsLabel(d.documents), title: d.documents ? 'Passport: ' + d.documents.passport + ', CV: ' + d.documents.cv : '' }),
        h('td', { text: (it.details && it.details.result_release === 'released' && it.assessment_status !== 'released') ? 'Released (company record)' : ASSESS[it.assessment_status] }), h('td', { text: d.advisor_confirmation ? d.advisor_confirmation.replace('_', ' ') : '-' }), h('td', { text: d.result_release ? d.result_release.replace('_', ' ') : '-' }));
      tb.appendChild(tr);
    });
    t.appendChild(tb); return h('div', { class: 'scroll-x' }, t);
  }

  // ---- Send results: the one page that says what to press next for every finished interview (owner, 19 Dec)
  var SEND_STEPS = ['Interview', 'Score', 'Submitted', 'Confirmed', 'Released'];
  function sendPlan(i, staged, hold, below) {
    var who = i.company === 'RGAB' ? 'counselor' : 'advisor'; var a = i.assessment_status || 'none';
    var rank = { none: 0, draft: 0, submitted: 2, awaiting_advisor: 3, approved: 4, released: 5 }[a] || 0;
    var done = rank >= 4 ? rank : rank >= 2 ? 3 : staged ? 2 : i.status === 'completed' ? 1 : 0;
    if (i.status === 'confirmed') return { group: 'now', done: 0, act: 'open', btn: 'Mark what happened', text: 'The interview time has passed. Open it and press "It took place" or "Client did not attend".' };
    if (hold) return { group: 'wait', done: 1, act: 'open', btn: 'Open', text: 'Below the pass mark (' + hold.total + '). Waiting for the video CV review before anything is sent.' + (hold.stage === 'waiting' && hold.last_date ? ' Last date for the video CV: ' + scDay(hold.last_date + 'T08:00:00Z') + (hold.extended ? ' (7 extra days asked).' : '.') : '') };
    if (staged && rank < 2) return { group: 'now', done: 2, act: 'submit', btn: 'Submit and ask the ' + who + ' to confirm', text: 'The interviewer scored ' + staged.total + '. Press the button: it sends the score to ' + i.company + ' and asks the ' + who + ' to confirm.' };
    if (a === 'submitted') return { group: 'now', done: 3, act: 'advisor', btn: 'Ask the ' + who + ' to confirm', text: 'The score is with ' + i.company + '. Now ask the ' + who + ' to confirm the details.' };
    if (a === 'awaiting_advisor') return { group: 'wait', done: 3, act: 'open', btn: 'Open', text: 'Waiting for the ' + who + ' to confirm. Nothing for you to press yet.' };
    var conf = String((i.details || {}).advisor_confirmation || '').toLowerCase();   // owner, 19 Dec: a general 'approved' from the company is NOT the advisor's or counselor's confirmation; while that is still pending nothing can be released
    if (a === 'approved' && conf && conf !== 'confirmed') return { group: 'wait', done: 3, act: 'open', btn: 'Open', text: 'The company shows this result as approved, but the ' + who + ' has NOT confirmed the client details yet (' + conf.replace('_', ' ') + '). Nothing to release until the ' + who + ' confirms. Open it to see the answer.' };
    if (below != null && below < 75 && (a === 'approved' || a === 'awaiting_advisor' || a === 'submitted')) return { group: 'wait', done: 1, act: 'open', btn: 'Open', blocked: true, text: 'BLOCKED: the score is ' + below + ' of 100, below the pass mark of 75. A result below 75 is never sent to the client. Open it: get the video CV, score the interview again so it reaches 75 or more, and confirm the new score.' };
    var ar = a === 'approved' ? autoRelDue(i.id) : null; if (ar && !ar.held) return { group: 'wait', done: 4, act: 'open', btn: 'Open', text: 'The ' + who + ' confirmed. The system releases this by itself at ' + localTime(ar.due_at) + ' (Dubai). Nothing to press.' };
    if (a === 'approved') return { group: 'now', done: 4, act: 'release', btn: 'Release the result', text: (staged && Number(staged.total) < 75 ? 'BELOW THE PASS MARK (' + staged.total + '). When you press the button you are asked to confirm that the video CV and the client photos or videos are in the Google Drive. ' : '') + 'The ' + who + ' confirmed. Press the button to release the result to the client.' };
    return { group: 'wait', done: done, act: 'open', btn: 'Take over the score', text: 'Waiting for the interviewer\'s score. If the interviewer cannot score, open it and take over.' };
  }
  function runSend(i, plan, btn, msg) {
    var b = { id: i.id, company: i.company, start: i.start, end: i.end, status: i.status, assessment_status: i.assessment_status, client_ref: i.client_ref };
    if (plan.act === 'release') { confirmRelease(b, msg); return; }
    var steps = plan.act === 'submit' ? [['submit', 'Sending the score to ' + i.company], ['request_advisor_confirmation', 'Asking for the confirmation']] : [['request_advisor_confirmation', 'Asking for the confirmation']];
    function lock(on, text) { btn.disabled = on; btn.classList.toggle('loading', on); if (text) btn.textContent = text; }
    var k = 0; var tries = 0; lock(true, steps[0][1] + '...'); msg.className = 'sendmsg'; msg.textContent = '';
    return new Promise(function (resolve) {
    function next() {
      var st = steps[k]; msg.textContent = 'Step ' + (k + 1) + ' of ' + steps.length + ': ' + st[1] + '. Please wait, this can take up to 30 seconds.'; btn.textContent = st[1] + '...';
      api('POST', '/ui/api/booking/' + i.id + '/action', { action: st[0] }).then(function () {
        k++; tries = 0; if (k < steps.length) return next();
        msg.className = 'sendmsg ok'; msg.textContent = 'Done at ' + localTime(new Date().toISOString()) + ' (Dubai). Updating the list...'; btn.textContent = 'Done'; try { var rw = btn.closest('.sendrow'); if (rw) rw.classList.add('sentdone'); } catch (x) { /* row gone */ } if (!plan.bulk) setTimeout(function () { refreshTab(true); }, 1500); resolve(true);
      }).catch(function (e) {
        if (k > 0 && tries < 4 && e && (e.code === 'invalid_transition' || e.status === 409)) { tries++; msg.textContent = 'The company is still saving the first step. Trying again (' + tries + ' of 4)...'; setTimeout(next, 4000); return; }
        lock(false, plan.btn); sendHelp(msg, i, e, b, k, function () { runSend(i, plan, btn, msg); }); resolve(false);
      });
    }
    next();
    });
  }
  // owner, 19 Dec: every error explains, inside the portal, what to do next, step by step (no need to ask anyone or any AI)
  function sendHelp(msg, i, e, b, k, retry) {
    var txt = friendlyError(e, b); var at = localTime(new Date().toISOString()); var parts = txt.split(' What to do: ');
    var code = (e && (e.code || e.status)) || 'unknown';
    var steps = ['Wait one minute. Do not press the button again straight away.', 'Press "Refresh list". The step may already have worked.', 'Press "Try again" once.'];
    if (code === 'forbidden' || code === 403) steps = ['Press "Open details" and use "Take over" if you are the Super Admin or Aira.', 'If it still says you cannot, press "Copy error details" and send it to the Super Admin in the group chat.'];
    else if (code === 'outside_hours') steps = ['Results can only be sent between 10:00 AM and 10:00 PM Dubai time.', 'Come back inside those hours and press the button.'];
    else if (code === 'invalid_transition') steps = ['Press "Refresh list": the result may already be at the next step.', 'If the row now shows a different button, press that one.'];
    else if (parts[1]) steps = [parts[1]].concat(['If it fails again, press "Copy error details" and send it to the Super Admin in the group chat.']);
    else steps.push('If it fails again, press "Copy error details" and send it to the Super Admin in the group chat.');
    var detail = 'Core error | ' + i.company + ' | ' + (i.client_name || (i.details && i.details.client_name) || 'client') + ' | booking ' + String(i.id).slice(0, 8) + ' | at ' + at + ' Dubai | code ' + code + ' | ' + (parts[0] || '');
    msg.className = 'sendmsg err'; msg.textContent = '';
    msg.appendChild(h('strong', { text: (k > 0 ? 'The score was sent, but the next step did not go. ' : 'This did not go through. ') + (parts[0] || '') }));
    msg.appendChild(h('ol', { class: 'fixsteps' }, steps.map(function (t) { return h('li', { text: t }); })));
    msg.appendChild(h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Try again', onclick: retry }), h('button', { class: 'btn secondary', type: 'button', text: 'Refresh list', onclick: function () { refreshTab(true); } }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Copy error details', onclick: function (ev) { var done = function () { ev.target.textContent = 'Copied. Paste it in the group chat.'; }; try { navigator.clipboard.writeText(detail).then(done, function () { window.prompt('Copy this:', detail); }); } catch (x) { window.prompt('Copy this:', detail); } } })));
  }
  var sendBulk = [];
  function gradeChip(id) {   // owner, 19 Dec: the interviewer's score and the result word, visible without opening anything
    var tt = state.tabData.totals && state.tabData.totals[id]; if (!tt) return null; var t = Math.round(Number(tt.total) * 10) / 10, mx = Number(tt.max) || 100; var w = ivResultWord(t, mx);
    return h('span', { class: 'gradechip ' + (w === 'Passed' ? 'gpass' : w === 'On Hold' ? 'ghold' : 'gfail'), title: 'Score out of ' + mx + '. 75 percent or more is a pass.', text: 'Score ' + t + (mx !== 100 ? ' of ' + mx : '') + ' - ' + w });
  }
  function sendRow(i, plan) {
    var who = i.company === 'RGAB' ? 'Counselor' : 'Advisor'; var msg = h('div', { class: 'sendmsg', role: 'status' }); var btn = null;
    if (plan.act === 'submit' || plan.act === 'advisor' || plan.act === 'release') btn = h('button', { class: 'btn bigbtn', type: 'button', text: plan.btn, onclick: function () { var au = autoDue(i.id); if (au && !au.held && plan.act !== 'release' && !window.confirm('The system will send this by itself at ' + localTime(au.due_at) + '. Send it now by hand instead?')) return; runSend(i, plan, btn, msg); } });
    if (btn && (plan.act === 'submit' || plan.act === 'advisor')) sendBulk.push({ i: i, plan: plan, btn: btn, msg: msg });
    var stepNo = { submit: 'Step 1 of 3: send the score', advisor: 'Step 2 of 3: ask for confirmation', release: 'Step 3 of 3: release to the client', open: plan.group === 'now' ? 'Step 0: mark what happened' : 'Waiting - nothing to press' }[plan.act];
    var pips = h('ol', { class: 'pips', 'aria-label': 'Progress' }, SEND_STEPS.map(function (t, k) { return h('li', { class: k < plan.done ? 'pdone' : k === plan.done ? 'pnow' : '', text: t }); }));
    var opn = h('button', { class: 'btn secondary', type: 'button', text: plan.act === 'open' ? plan.btn : 'Open details', onclick: function () { openDrawer(i.id); } });   // owner, 19 Dec: opens beside the list, no page change
    var vw = (state.tabData.viewing || []).filter(function (x) { return x.booking_id === i.id; });
    return h('div', { class: 'sendrow ' + plan.group, 'data-id': i.id, tabindex: '0' },
      vw.length ? h('p', { class: 'viewchip' }, vw.map(function (x) { return x.name; }).join(' and ') + ' has this open now') : null,
      h('div', { class: 'sendtop' }, companyBadge(i.company), h('strong', { text: ' ' + (i.client_name || (i.details && i.details.client_name) || 'Client') }), h('span', { class: 'note', text: ' - ' + who + ': ' + (i.advisor_name || (i.details && i.details.advisor_name) || 'not known yet') + ' - interview ' + scDay(i.start) })),
      autoNote(i.id, who.toLowerCase()), h('p', { class: 'stepno ' + plan.group, text: stepNo }), gradeChip(i.id), pips, h('p', { class: 'sendtext', text: plan.text }), h('div', { class: 'actions' }, btn, plan.act === 'open' && plan.group === 'now' ? null : null, btn ? opn : opn), msg);
  }
  // ---- owner, 19 Dec (D-86): automations. A passed result (75 or more) is sent to the company AND the advisor/counselor is asked to confirm, by the system, N minutes after the interviewer submits. Hold stops it. All OFF until the Super Admin switches them on.
  var autoTimer = null; var autoBusy = false;
  function sendNowReason() { if (!state.user || state.user.role !== 'facilitator') return ''; var r = window.prompt('Why must this result be sent right now? Write the reason (5 to 200 letters). It is kept in the record.', ''); r = r === null ? '' : String(r).trim(); return r.length >= 5 ? r.slice(0, 200) : null; }
  function canSendNow(co) { return !!(state.user && (state.user.role === 'approver' || (state.user.role === 'facilitator' && state.auto && state.auto.due && state.auto.due.facilitator_send_now === true && (!co || (state.auto.due.send_now_for || []).indexOf(co) >= 0)))); }   // owner, 21 Dec: the Super Admin can switch Send now on for the facilitator
  function autoDue(id) { var d = state.auto && state.auto.due; return d ? (d.step1 || []).filter(function (x) { return x.booking_id === id; })[0] : null; }
  function autoDone(id) { var d = state.auto && state.auto.due; return d ? (d.done || []).filter(function (x) { return x.booking_id === id; })[0] : null; }
  function autoRelDue(id) { var r = state.auto && state.auto.due && state.auto.due.release; return r && r.enabled ? (r.items || []).filter(function (x) { return x.booking_id === id; })[0] : null; }
  function autoRelDone(id) { var r = state.auto && state.auto.due && state.auto.due.release; return r ? (r.done || []).filter(function (x) { return x.booking_id === id; })[0] : null; }
  function autoNote(id, who) {
    var rd = autoRelDone(id); if (rd) return h('p', { class: 'autonote ' + (rd.ok === false ? 'hold' : 'done'), role: 'status', text: rd.ok === false ? 'NOT RELEASED. The company did not accept it, so nothing was sent to the client. Press Release once. If it fails again, do not keep pressing: tell the Super Admin.' : (rd.finished ? 'Released by the system at ' + localTime(rd.at) + ' (Dubai). Nothing to click.' : 'The system is releasing this now.') });
    var rl = autoRelDue(id); if (rl && !rl.claimed) {
      if (rl.held) return h('p', { class: 'autonote hold', role: 'status' }, 'On hold: the system will NOT release this. ', h('button', { class: 'btn secondary', type: 'button', text: 'Let the system release it', onclick: function () { api('POST', '/ui/api/automation/hold', { booking_id: id, hold: false }).then(function () { return autoPoll(); }).then(function () { softRender(); }); } }));
      var rs = Math.max(0, Math.round((Date.parse(rl.due_at) - Date.now()) / 1000));
      return h('p', { class: 'autonote wait', role: 'status' }, (rs > 0 ? 'The ' + who + ' confirmed. The system releases this result by itself at ' + localTime(rl.due_at) + ' (Dubai). Nothing to click. ' : 'The system is releasing this result now. ') , h('button', { class: 'btn secondary', type: 'button', text: 'STOP', title: 'Stop the automatic release of this one', onclick: function () { api('POST', '/ui/api/automation/hold', { booking_id: id, hold: true }).then(function () { return autoPoll(); }).then(function () { softRender(); }); } }));
    }
    var dn = autoDone(id); if (dn) return h('p', { class: 'autonote done', role: 'status', text: 'Sent to the ' + who + ' by the system at ' + localTime(dn.at) + ' (Dubai). Nothing to click.' });
    var du = autoDue(id); if (!du || du.claimed) return null;
    if (du.held) return h('p', { class: 'autonote hold', role: 'status' }, 'On hold: the system will NOT send this. ', h('button', { class: 'btn secondary', type: 'button', text: 'Let the system send it', onclick: function () { api('POST', '/ui/api/automation/hold', { booking_id: id, hold: false }).then(function () { return autoPoll(); }).then(function () { softRender(); }); } }));
    var secs = Math.max(0, Math.round((Date.parse(du.due_at) - Date.now()) / 1000)); var txt = secs > 0 ? 'The system sends this to ' + who + ' by itself at ' + localTime(du.due_at) + ' (Dubai). Nothing to click.' : 'The system is sending this to the ' + who + ' now. Nothing to click.';
    return h('p', { class: 'autonote wait', role: 'status' }, txt + ' ', h('button', { class: 'btn secondary', type: 'button', text: 'Hold', title: 'Stop the system sending this one', onclick: function () { api('POST', '/ui/api/automation/hold', { booking_id: id, hold: true }).then(function () { return autoPoll(); }).then(function () { softRender(); }); } }));
  }
  function autoPoll() { return api('GET', '/ui/api/automation/due').then(function (d) { state.auto = state.auto || {}; state.auto.due = d; return d; }); }
  function autoRunOne(it) {   // the same two calls as the button, with the same retry
    return api('POST', '/ui/api/automation/claim', { booking_id: it.booking_id }).then(function (c) {
      if (!c || !c.claimed) return false;
      function step(a, tries) { return api('POST', '/ui/api/booking/' + it.booking_id + '/action', { action: a }).catch(function (e) { if (tries < 4 && e && (e.code === 'invalid_transition' || e.status === 409)) return new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () { return step(a, tries + 1); }); throw e; }); }
      return step('submit', 0).then(function () { return step('request_advisor_confirmation', 1); }).then(function () { return api('POST', '/ui/api/automation/finish', { booking_id: it.booking_id, ok: true, detail: 'sent and asked for confirmation' }); }).then(function () { return true; })
        .catch(function (e) { return api('POST', '/ui/api/automation/finish', { booking_id: it.booking_id, ok: false, detail: String((e && e.message) || e).slice(0, 200) }).catch(function () {}).then(function () { toast('The system could not send one result by itself. Open Send results and press the button.', 'err'); return false; }); });
    });
  }
  function autoTick() {
    if (autoBusy || !state.user || (state.user.role !== 'facilitator' && state.user.role !== 'approver')) return; autoBusy = true;
    autoPoll().then(function (d) {
      var due = (d.step1 || []).filter(function (x) { return !x.held && !x.claimed && Date.parse(x.due_at) <= Date.now(); }); var changed = false;
      var chain = due.reduce(function (pr, it) { return pr.then(function () { return autoRunOne(it).then(function (ok) { if (ok) changed = true; }); }); }, Promise.resolve());
      return chain.then(function () {
        (d.late || []).forEach(function (x) { var k = 'pic_late_' + x.booking_id; var day = new Date().toISOString().slice(0, 10); try { if (window.localStorage.getItem(k) !== day) { window.localStorage.setItem(k, day); toast('A result sent to ' + x.company + ' has not been released after waiting. Open Send results.', 'err'); } } catch (e) { /* optional */ } });
        if (d.digest_due && state.user.role === 'approver') return api('POST', '/ui/api/automation/digest', {}).then(function (r) { if (r && r.created) toast('The evening summary was posted in Notices.', 'ok'); });
      }).then(function () { if (changed) return autoPoll().then(function () { return refreshTab(true); }); softRenderIfSend(); });
    }).catch(function () { /* the next tick tries again */ }).then(function () { autoBusy = false; });
  }
  function softRenderIfSend() { if (state.tab === 'send' && typeof softRender === 'function') { try { softRender(); } catch (e) { /* ignore */ } } }
  function startAutoTick() { if (autoTimer) clearInterval(autoTimer); autoTimer = setInterval(autoTick, 60000); setTimeout(autoTick, 3000); }
  function autoCard() {
    if (!state.user || state.user.role !== 'approver') return null; var s = (state.auto && state.auto.settings) || null;
    var box = h('details', { class: 'card autocard' }, h('summary', { text: 'Automations (Super Admin)' })); if (!s) { api('GET', '/ui/api/automation/settings').then(function (x) { state.auto = state.auto || {}; state.auto.settings = x; softRenderIfSend(); }).catch(function () {}); box.appendChild(h('p', { class: 'note', text: 'Loading...' })); return box; }
    function save(k, v) { var o = {}; o[k] = v; api('POST', '/ui/api/automation/settings', o).then(function (x) { state.auto.settings = x; toast('Saved.', 'ok'); softRenderIfSend(); }).catch(function (e) { toast(friendlyError(e, {}), 'err'); }); }
    function sw(label, key, on, help) { return h('label', { class: 'autosw' }, h('input', { type: 'checkbox', checked: !!on, onchange: function (e) { save(key, e.target.checked ? 1 : 0); } }), ' ' + label, h('span', { class: 'note', text: ' ' + help })); }
    box.appendChild(h('p', { class: 'note', text: 'A result below 75 is never sent by the system. The release switch below starts OFF.' }));
    box.appendChild(sw('Send passed results to the advisor/counselor automatically', 'auto_step1_enabled', s.step1_enabled, 'Score of 75 or more: the system sends it to the company and asks for confirmation ' + s.step1_minutes + ' minutes after the interviewer submits. You can Hold any row. Releasing to the client is always done by you.'));
    box.appendChild(sw('Release passed results to the client automatically', 'auto_release_enabled', s.release_enabled, 'Only after the advisor/counselor has confirmed BY HAND, score 75 or more, ' + s.release_minutes + ' minutes after the confirmation. Each row shows a STOP button. Any later score change, correction request or hold cancels it. The e-mail follows the hours below.'));
    var sel = function (key, val, opts, label) { var e = h('select', { onchange: function (ev) { save(key, parseInt(ev.target.value, 10)); } }, opts.map(function (o) { return h('option', { value: String(o[0]), selected: o[0] === val, text: o[1] }); })); return h('label', { class: 'autosw' }, label + ' ', e); };
    box.appendChild(sel('auto_release_minutes', s.release_minutes, [[2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '60 minutes']], 'Wait after the advisor/counselor confirms:'));
    box.appendChild(sel('auto_release_send_hours', s.release_send_hours, [[0, 'send now (RGOS only)'], [3, '3 hours'], [6, '6 hours'], [12, '12 hours'], [24, '24 hours (standard)'], [48, '48 hours']], 'Client e-mail goes out after:'));
    box.appendChild(sw('Allow the facilitator (Aira) to use Send now on a release', 'facilitator_send_now', s.facilitator_send_now, 'OFF by default. The company must accept it too. The advisor/counselor confirmation and the 75 pass mark still apply.'));
    box.appendChild(sw('Alert me when a result waits too long for release', 'auto_remind_enabled', s.remind_enabled, 'After ' + s.remind_hours + ' hours. An alert to you only, no message to any company.'));
    box.appendChild(sw('Evening summary in Notices', 'auto_digest_enabled', s.digest_enabled, 'Once a day at ' + s.digest_hour + ':00 Dubai, posted when you are signed in.'));
    return box;
  }
  function showPending(n) {   // menu number, browser tab title and (installed app) icon badge
    try { var b = document.querySelector('nav.tabs button[data-tab="send"]'); if (b) { b.textContent = 'Send results' + (n > 0 ? ' (' + n + ')' : ''); b.classList.toggle('hasn', n > 0); } } catch (e) { /* menu not drawn */ }
    try { document.title = (n > 0 ? '(' + n + ') ' : '') + 'Interview Command Center'; } catch (e) { /* ignore */ }
    try { if (navigator.setAppBadge) { if (n > 0) navigator.setAppBadge(n).catch(function () {}); else navigator.clearAppBadge().catch(function () {}); } } catch (e) { /* not supported */ }
  }
  function sendTab() {
    var now = Date.now(); var scores = {}; (state.tabData.scores || []).forEach(function (x) { scores[x.booking_id] = x; }); var holds = {}; (state.tabData.holds || []).forEach(function (x) { holds[x.booking_id] = x; });
    var relDone = function (i) { var d = i.details || {}; return i.assessment_status === 'released' || d.result_release === 'released'; };
    var rows = (state.wide || []).filter(matches).filter(function (i) { return !isHistory(i) && !relNow(i.id); }).filter(function (i) {
      var end = Date.parse(i.end); if (i.status === 'completed') return !relDone(i) && now - Date.parse(i.start) < 21 * 86400000;
      return i.status === 'confirmed' && end < now && now - end < 3 * 86400000;
    }).map(function (i) { return { i: i, plan: sendPlan(i, scores[i.id], holds[i.id], (state.tabData.below || {})[i.id]) }; });
    rows.sort(function (a, b) { return Date.parse(a.i.start) - Date.parse(b.i.start); });
    sendBulk = [];
    var nowRows = rows.filter(function (r) { return r.plan.group === 'now'; }); var waitRows = rows.filter(function (r) { return r.plan.group === 'wait'; });
    var cnt = function (a) { return nowRows.filter(function (r) { return r.plan.act === a; }).length; };
    state.sendNow = nowRows.length; setTimeout(function () { showPending(state.sendNow); }, 0);   // owner, 19 Dec: the number of results waiting for a press is always visible: menu, tab title and app icon
    var list = function (rs, empty) { return rs.length ? h('div', null, rs.map(function (r) { return sendRow(r.i, r.plan); })) : h('p', { class: 'note', text: empty }); };
    var bulkMsg = h('p', { class: 'note', role: 'status' });
    var bulkBtn = h('button', { class: 'btn bigbtn', type: 'button', text: 'Send all steps that are ready (' + (cnt('submit') + cnt('advisor')) + ')', onclick: function () {
      var q = sendBulk.slice(); if (!q.length) return; if (!window.confirm('Send the score and ask for confirmation for ' + q.length + ' result(s), one after the other? Releasing to clients is NOT done here: you release each result yourself.')) return;
      bulkBtn.disabled = true; var n = 0, ok = 0;
      (function go() { if (n >= q.length) { bulkBtn.disabled = false; bulkMsg.textContent = 'Finished: ' + ok + ' of ' + q.length + ' went through. ' + (ok < q.length ? 'Open the red rows and follow the steps shown.' : ''); setTimeout(function () { refreshTab(true); }, 1500); return; }
        var r = q[n]; bulkMsg.textContent = 'Working on ' + (n + 1) + ' of ' + q.length + ': ' + (r.i.client_name || 'client') + '. Do not close this page.'; r.plan.bulk = true;
        runSend(r.i, r.plan, r.btn, r.msg).then(function (g) { if (g) ok++; n++; go(); }); })();
    } });
    if (!(cnt('submit') + cnt('advisor'))) bulkBtn.disabled = true;
    var tiles = h('div', { class: 'listsum' },
      h('span', { class: 'sctile sc-warn' }, h('span', { class: 'num', text: String(cnt('submit') + cnt('advisor')) }), h('span', { class: 'lbl', text: 'to send now (step 1 or 2)' })),
      h('span', { class: 'sctile sc-ok' }, h('span', { class: 'num', text: String(cnt('release')) }), h('span', { class: 'lbl', text: 'ready to release (step 3)' })),
      h('span', { class: 'sctile' }, h('span', { class: 'num', text: String(waitRows.length) }), h('span', { class: 'lbl', text: 'waiting for someone else' })),
      h('span', { class: 'sctile sc-bad' }, h('span', { class: 'num', text: String(nowRows.filter(function (r) { return r.plan.act === 'open'; }).length) }), h('span', { class: 'lbl', text: 'interview passed: mark what happened' })));
    var relWait = (state.wide || []).filter(matches).filter(function (i) { return !isHistory(i) && relNow(i.id) && i.status === 'completed' && !relDone(i) && now - Date.parse(i.start) < 21 * 86400000; });   // owner, 19 Dec: a released result must stay findable until the e-mail is reported sent
    var relCard = relWait.length ? h('div', { class: 'card' }, h('h2', { text: 'Released, e-mail not sent yet (' + relWait.length + ')' }), h('p', { class: 'note', text: 'The result was released and the company has it queued. Open the details to see the exact time the client will receive it. The Super Admin can send it now from there.' }),
      relWait.map(function (i) { return h('div', { class: 'sendrow' }, h('div', { class: 'sendtop' }, h('strong', { text: (i.client_name || 'Client') + ' ' }), h('span', { class: 'note', text: '(' + (i.company || '') + ')' })), h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Open details', onclick: function () { openDrawer(i.id); } }))); })) : null;
    var how = h('div', { class: 'card howto' }, h('h2', { text: 'How it works: 3 steps' }), h('ol', null, h('li', { text: 'Step 1: send the interviewer\'s score to the company.' }), h('li', { text: 'Step 2: ask the advisor or counselor to confirm the client details.' }), h('li', { text: 'Step 3: release the result to the client. You always do this one yourself, one result at a time.' })), h('p', { class: 'note', text: 'If a red message appears, it tells you the steps to fix it. You never need anyone else to know what to do.' }));
    return h('div', null, how, autoCard(), tiles, h('div', { class: 'toolbar' }, companyFilter(), searchBox(), bulkBtn), bulkMsg, state.error ? h('p', { class: 'err', text: state.error }) : null,
      h('div', { class: 'card' }, h('h2', { text: 'Do these now (' + nowRows.length + ')' }), list(nowRows, 'Nothing to press right now. Everything is sent or waiting for someone else.')),
      relCard, h('div', { class: 'card' }, h('h2', { text: 'Waiting for someone else (' + waitRows.length + ')' }), h('p', { class: 'note', text: 'Nothing to press here. If an interviewer cannot score, open the row and take over the score.' }), list(waitRows, 'Nobody is waiting.')));
  }

  // ---- Today: the real command-center home (owner, 19 Dec). Big numbers, one tap to the right list, what to press next.
  function relNow(id) { return !!((state.relLocal && Date.now() - (state.relLocal[id] || 0) < 600000) || (state.tabData.relCore && state.tabData.relCore[id])); }
  function sendCompute() {
    var now = Date.now(); var scores = {}; (state.tabData.scores || []).forEach(function (x) { scores[x.booking_id] = x; }); var holds = {}; (state.tabData.holds || []).forEach(function (x) { holds[x.booking_id] = x; });
    var relDone = function (i) { var d = i.details || {}; return i.assessment_status === 'released' || d.result_release === 'released'; };
    var rows = (state.wide || []).filter(function (i) { return !isHistory(i) && !relNow(i.id); }).filter(function (i) {
      var end = Date.parse(i.end); if (i.status === 'completed') return !relDone(i) && now - Date.parse(i.start) < 21 * 86400000;
      return i.status === 'confirmed' && end < now && now - end < 3 * 86400000;
    }).map(function (i) { return { i: i, plan: sendPlan(i, scores[i.id], holds[i.id]) }; });
    rows.sort(function (a, b) { return Date.parse(a.i.start) - Date.parse(b.i.start); });
    var nowRows = rows.filter(function (r) { return r.plan.group === 'now'; }); var waitRows = rows.filter(function (r) { return r.plan.group === 'wait'; });
    var cnt = function (a) { return nowRows.filter(function (r) { return r.plan.act === a; }).length; };
    return { nowRows: nowRows, waitRows: waitRows, cnt: cnt };
  }
  function goTab(t) { state.tab = t; state.tabPicked = true; state.fx = true; refresh(); }
  function todayTab() {
    var sc = sendCompute(); var nowRows = sc.nowRows; state.sendNow = nowRows.length; setTimeout(function () { showPending(state.sendNow); }, 0);
    var hr = 12; try { hr = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Dubai' }).format(new Date())); } catch (e) { /* default */ }
    var greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    var todayStr = localDate(new Date().toISOString());
    var todays = (state.wide || []).filter(function (i) { return !isHistory(i) && i.status !== 'cancelled' && localDate(i.start) === todayStr; }).length;
    var problems = (state.conflictsUnread || 0) + (state.exceptionsPending || 0) + (state.warnDup || 0);
    function tile(num, label, cls, tab) { return h('button', { type: 'button', class: 'hometile ' + cls, onclick: function () { goTab(tab); } }, h('span', { class: 'num', 'data-to': String(num), text: String(num) }), h('span', { class: 'lbl', text: label }), h('span', { class: 'go', text: 'Open \u203a' })); }
    var toSend = sc.cnt('submit') + sc.cnt('advisor');
    var grid = h('div', { class: 'homegrid' },
      tile(toSend, 'results to send now (step 1 or 2)', toSend ? 'warn' : 'ok', 'send'),
      tile(sc.cnt('release'), 'ready to release (step 3)', sc.cnt('release') ? 'warn' : 'ok', 'send'),
      tile(sc.waitRows.length, 'waiting for someone else', 'plain', 'send'),
      tile(todays, 'interviews today', 'plain', 'calendar'),
      tile(problems, 'problems to check', problems ? 'bad' : 'ok', 'conflicts'),
      tile(state.warnAcc || 0, 'not accepted by the client', (state.warnAcc || 0) ? 'bad' : 'ok', 'acceptance'));
    var next = nowRows.slice(0, 6);
    var nextCard = next.length ? h('div', { class: 'card homenext' }, h('h2', { text: 'Do these next (' + nowRows.length + ')' }),
      h('ul', { class: 'nextlist' }, next.map(function (r) {
        var nm = r.i.client_name || (r.i.details && r.i.details.client_name) || 'Client';
        return h('li', { class: 'nextitem' }, h('div', { class: 'nwho' }, companyBadge(r.i.company), h('strong', { text: nm })), h('div', { class: 'nwhat' }, h('span', { class: 'note', text: r.plan.btn }), gradeChip(r.i.id)), h('button', { class: 'btn secondary', type: 'button', text: 'Open', onclick: function () { openDrawer(r.i.id); } }));
      })),
      h('div', { class: 'actions' }, h('button', { class: 'btn bigbtn', type: 'button', text: 'Go to Send results', onclick: function () { goTab('send'); } })))
      : h('div', { class: 'card allclear' }, h('span', { class: 'tick', 'aria-hidden': 'true', text: '\u2713' }), h('h2', { text: 'All clear' }), h('p', { class: 'note', text: 'Nothing is waiting for you to press. New results show here by themselves.' }));
    var vw = state.tabData.viewing || []; var seen = {}; var names = []; vw.forEach(function (x) { if (!seen[x.name]) { seen[x.name] = 1; names.push(x.name); } });
    var live = h('p', { class: 'note homelive', role: 'status', text: names.length ? names.join(' and ') + ' ' + (names.length > 1 ? 'have' : 'has') + ' an interview open right now.' : 'Nobody else has an interview open right now.' });
    setTimeout(function () {   // numbers count up once; none of this runs for people who asked for less motion
      try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* ignore */ }
      Array.prototype.forEach.call(document.querySelectorAll('.hometile .num'), function (el) { var to = Number(el.getAttribute('data-to')) || 0; if (to < 2) return; var t0 = performance.now(); (function step(t) { var k = Math.min(1, (t - t0) / 500); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); })(t0); });
    }, 0);
    return h('div', { class: 'homewrap' }, h('h2', { class: 'homegreet', text: greet + (state.user && state.user.display_name ? ', ' + state.user.display_name.split(' ')[0] : '') }),
      h('p', { class: 'note', text: 'Tap a number to open that list. Release to a client is always done by you, one result at a time.' }), grid, nextCard, live);
  }

  function queuesTab() {
    var all = (state.wide || []).filter(matches).filter(function (i) { return !isHistory(i); }); var now = Date.now();
    var sec = function (title, rows, empty) { return h('div', { class: 'card' }, h('h2', { text: title + ' (' + rows.length + ')' }), queueTable(rows, empty)); };
    var upcoming = all.filter(function (i) { return i.status === 'confirmed' && Date.parse(i.end) >= now; });
    var relDone = function (i) { var d = i.details || {}; return i.assessment_status === 'released' || d.result_release === 'released'; };
    var needResult = all.filter(function (i) { return i.status === 'completed' && !relDone(i) && ['none', 'draft', 'submitted'].indexOf(i.assessment_status) >= 0; });
    var pendingAdvisor = all.filter(function (i) { var d = i.details || {}; return i.assessment_status === 'awaiting_advisor' && !relDone(i) && d.advisor_confirmation !== 'confirmed'; });
    var ready = all.filter(function (i) { return i.assessment_status === 'approved' && i.status === 'completed'; });
    var done = all.filter(function (i) { return i.status === 'completed' || i.assessment_status === 'released'; });
    return h('div', null, h('div', { class: 'toolbar' }, companyFilter(), statusMenu(), searchBox()), state.error ? h('p', { class: 'err', text: state.error }) : null,
      sec('Interview queue - upcoming', upcoming, 'Nothing scheduled.'),
      h('div', { class: 'grid2' },
        sec('Assessment queue - to be written', needResult, 'Nothing waiting.'),
        sec('Pending advisor confirmations', pendingAdvisor, 'Nothing waiting for an advisor.')),
      sec('Results ready for release', ready, 'No results are ready.'),
      sec('Completed interviews', done, 'None yet.'),
      sec('Cancelled interviews', all.filter(function (i) { return i.status === 'cancelled'; }), 'None.'),
      sec('No-show records', all.filter(function (i) { return i.status === 'no_show'; }), 'None.'));
  }

  // ------------------------------------------------------------ results sent: what happened to every released assessment result
  // The core knows when a result was released; e-mail delivery, opening and the client's answer are reported by the owning company.
  var RANKS = [['released', 'Most results sent'], ['accepted', 'Most accepted'], ['rate', 'Highest acceptance rate'], ['rejlow', 'Lowest rejection rate'], ['fast', 'Fastest answer'], ['fewignored', 'Fewest ignored']];
  var RES_STATE = {
    accepted: ['Accepted', 'ok'], rejected: ['Rejected', 'bad'], ignored: ['Ignored', 'warn'], opened: ['Opened', ''], delivered: ['Delivered', ''], sent: ['Sent', ''],
    bounced: ['Not delivered', 'bad'], waiting_for_company: ['Waiting for company report', 'warn']
  };
  function resultWaitText(releasedAt, now) {
    var started = Date.parse(releasedAt); var current = now === undefined ? Date.now() : now;
    if (!Number.isFinite(started)) return 'Waiting time unavailable';
    if (started > current) return 'Release time is in the future';
    var minutes = Math.floor((current - started) / 60000);
    return 'Waiting ' + Math.floor(minutes / 60) + 'h ' + pad(minutes % 60) + 'm since release';
  }
  // Countdown to the client e-mail from the time the COMPANY says it will send (scheduled_for). Returns null when the company has not told the core.
  function resultSendCountdownText(scheduledFor, now) {
    var at = Date.parse(scheduledFor); var current = now === undefined ? Date.now() : now;
    if (!scheduledFor || !Number.isFinite(at)) return null;
    var minutes = Math.ceil((at - current) / 60000);
    if (minutes <= 0) return 'Send time reached ' + Math.floor((current - at) / 60000) + ' min ago; waiting for the company report';
    return 'Sending in ' + Math.floor(minutes / 60) + 'h ' + pad(minutes % 60) + 'm';
  }
  function updateResultWaitTimers() {
    var now = Date.now();
    document.querySelectorAll('[data-result-wait-since]').forEach(function (el) {
      el.textContent = resultWaitText(el.getAttribute('data-result-wait-since'), now);
    });
    document.querySelectorAll('[data-result-send-at]').forEach(function (el) {
      var t = resultSendCountdownText(el.getAttribute('data-result-send-at'), now); if (t) el.textContent = t;
    });
  }
  // Reporting periods in Dubai time. Weeks run Monday to Sunday; months are calendar months. Returns [first day, day after the last day].
  var RES_PRESETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['lastweek', 'Last week'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['custom', 'Custom range']];
  function resRange() {
    var t = todayDubai(); var k = state.resPreset || '30d';
    var mon = addDays(t, -((new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7)); var m1 = t.slice(0, 8) + '01';
    var prevM = function (ds) { var d = new Date(ds + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); };
    var nextM = function (ds) { var d = new Date(ds + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); };
    if (k === 'today') return [t, addDays(t, 1)];
    if (k === 'yesterday') return [addDays(t, -1), t];
    if (k === 'week') return [mon, addDays(mon, 7)];
    if (k === 'lastweek') return [addDays(mon, -7), mon];
    if (k === '7d') return [addDays(t, -6), addDays(t, 1)];
    if (k === 'month') return [m1, nextM(m1)];
    if (k === 'lastmonth') return [prevM(m1), m1];
    if (k === 'custom' && state.resFrom && state.resTo && state.resFrom <= state.resTo) return [state.resFrom, addDays(state.resTo, 1)];
    return [addDays(t, -29), addDays(t, 1)];
  }
  // CSV download of what is on the screen (same period and company filter). Every download is written to the audit trail first (who, what, how many rows).
  function csvCell(v) { var t = String(v === null || v === undefined ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }
  function downloadCsv(name, rows, what) {
    var text = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    return api('POST', '/ui/api/export-log', { what: what, rows: Math.max(0, rows.length - 1) }).then(function () {
      var url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000); toast('Downloaded ' + name);
    }).catch(function () { toast('The download could not be recorded, so it was not made. Try again.'); });
  }
  function exportSent() {
    var r = state.tabData.results; if (!r) return; var rg = resRange(); var d = function (iso) { return iso ? localDate(iso) + ' ' + localTime(iso) : ''; };
    var rows = [['Sent (Dubai)', 'Company', 'Client', 'Advisor / counselor', 'Interview (Dubai)', 'E-mail', 'Opened', 'Client answer', 'Status']].concat(r.items.map(function (i) {
      var ev = i.events || {}; var delivered = ev.email_delivered || ev.opened || ev.accepted || ev.rejected; var st = RES_STATE[i.state] || [i.state];
      return [d(i.released_at), i.company, i.history ? 'Client ' + String(i.client_ref).slice(0, 10) + ' (earlier record)' : (i.client_name || ''), i.advisor_name || '', d(i.start),
        ev.email_bounced && !delivered ? 'Not delivered' : delivered ? 'Delivered' : ev.email_sent ? 'Sent' : '', ev.opened || ev.accepted || ev.rejected ? (ev.opened ? d(ev.opened) : 'Yes') : 'No',
        ev.accepted ? 'Accepted ' + d(ev.accepted) : ev.rejected ? 'Rejected ' + d(ev.rejected) : '', st[0]];
    }));
    return downloadCsv('sent-items_' + rg[0] + '_to_' + addDays(rg[1], -1) + (state.company ? '_' + state.company : '') + '.csv', rows, 'sent_items');
  }
  function exportRanking() {
    var r = state.tabData.results; if (!r) return; var rg = resRange();
    var list = (r.by_advisor || []).filter(function (a) { return !state.company || a.company === state.company; });
    var rows = [['Company', 'Advisor / counselor', 'Sent', 'Delivered', 'Opened', 'Accepted', 'Rejected', 'Ignored', 'Answered', 'Acceptance rate % (of results that reached the client)', 'Rejection rate % (of results that reached the client)', 'Average answer time (hours)']].concat(list.map(function (a) {
      var dec = a.accepted + a.rejected; var base = Math.max(0, a.released - (a.bounced || 0) - (a.waiting_for_company || 0));
      return [a.company, a.advisor_name || (a.advisor_ref ? 'Name not yet received' : 'No counselor on record'), a.released, a.delivered, a.opened, a.accepted, a.rejected, a.ignored, dec,
        base ? Math.round(1000 * a.accepted / base) / 10 : '', base ? Math.round(1000 * a.rejected / base) / 10 : '', a.avg_answer_hours === null || a.avg_answer_hours === undefined ? '' : a.avg_answer_hours];
    }));
    return downloadCsv('ranking_' + rg[0] + '_to_' + addDays(rg[1], -1) + (state.company ? '_' + state.company : '') + '.csv', rows, 'ranking');
  }
  // ---- item by item (owner request, 31 Oct 2026): every number can be opened, and the list is counted against the number
  function resEv(i) { return i.outside_events || i.events || {}; }   // the result reports: the core's, or the company's own record for a result it sent from its own system
  function resSentOut(i) { return !!(i.released_at || i.sent_outside); }
  function resDeliv(ev) { return !!(ev.email_delivered || ev.opened || ev.accepted || ev.rejected); }
  var RES_PIPE = { completed: ['Interviews completed', function (i) { return i.status === 'completed'; }], noshow: ['No-show', function (i) { return i.status === 'no_show'; }], notcompleted: ['Interview not completed', function (i) { return i.status === 'not_completed'; }],
    written: ['Assessments written', function (i) { return ['completed', 'no_show', 'not_completed'].indexOf(i.status) >= 0 && ['submitted', 'awaiting_advisor', 'approved', 'released'].indexOf(i.assessment_status) >= 0; }],
    ready: ['Ready to send (approved, not sent from anywhere)', function (i) { return i.status === 'completed' && i.assessment_status === 'approved' && !resSentOut(i); }] };
  var RES_SENT = { sent: ['Results sent', function () { return true; }], delivered: ['Received (e-mail delivered)', function (i) { return resDeliv(resEv(i)); }], opened: ['Opened', function (i) { var e = resEv(i); return !!(e.opened || e.accepted || e.rejected); }],
    accepted: ['Accepted', function (i) { return !!resEv(i).accepted; }], rejected: ['Rejected', function (i) { return !!resEv(i).rejected; }], ignored: ['Ignored', function (i) { return i.state === 'ignored'; }],
    bounced: ['Not delivered', function (i) { return i.state === 'bounced'; }], waiting: ['Waiting for company report', function (i) { return i.state === 'waiting_for_company'; }] };
  // owner, 19 Dec: one look shows what happened to the result e-mail and when (Dubai time): released, sent, delivered, opened, answered
  function trackStrip(i, ev) {
    var t = function (iso) { return iso ? localDate(iso).slice(5) + ' ' + localTime(iso) : ''; };
    var rel = i.released_at || i.outside_released_at; var delivered = resDeliv(ev); var answered = ev.accepted || ev.rejected;
    var pill = function (label, ok, iso, cls) { return h('span', { class: 'tk' + (ok ? ' done' : '') + (cls ? ' ' + cls : ''), title: ok && iso ? label + ' ' + t(iso) + ' (Dubai)' : '' }, (ok ? '\u2713 ' : '') + label + (ok && iso ? ' ' + t(iso) : ''), ok && !iso ? ' (time not reported)' : ''); };
    var out = h('div', { class: 'trk' }, pill('Released', !!rel, rel), pill('E-mail sent', !!ev.email_sent, ev.email_sent), pill('Received', delivered, ev.email_delivered), pill('Opened', !!(ev.opened || answered), ev.opened));
    if (ev.accepted) out.appendChild(pill('ACCEPTED', true, ev.accepted, 'acc')); else if (ev.rejected) out.appendChild(pill('REJECTED', true, ev.rejected, 'rej')); else out.appendChild(pill('Client answer', false, null));
    if (ev.email_bounced && !delivered) out.appendChild(h('span', { class: 'tk rej', text: 'NOT DELIVERED' + (ev.email_bounced ? ' ' + t(ev.email_bounced) : '') }));
    return out;
  }
  function resItemRow(i) {
    var ev = resEv(i); var d = function (k) { return ev[k] ? localDate(ev[k]) + ' ' + localTime(ev[k]) : ''; }; var out = []; var at = i.released_at || i.outside_released_at;
    if (at) out.push((i.sent_outside ? 'Sent from the company\'s own system ' : 'Released ') + localDate(at) + ' ' + localTime(at));
    if (ev.email_sent) out.push('e-mail sent ' + d('email_sent')); if (ev.email_delivered || resDeliv(ev)) out.push('delivered' + (d('email_delivered') ? ' ' + d('email_delivered') : '')); if (ev.opened) out.push('opened ' + d('opened'));
    if (ev.accepted) out.push('ACCEPTED ' + d('accepted')); if (ev.rejected) out.push('REJECTED ' + d('rejected')); if (ev.email_bounced && !resDeliv(ev)) out.push('NOT DELIVERED');
    var notes = []; var now = Date.now(); var startMs = Date.parse(i.start);
    if (i.status === 'confirmed' && i.assessment_status === 'approved') notes.push('Approved before the interview was held (company reported it too early)');
    if (i.status === 'completed' && i.assessment_status === 'approved' && !resSentOut(i) && isFinite(startMs) && now - startMs > 24 * 3600000) notes.push('Ready to send for ' + Math.round((now - startMs) / 3600000) + ' h');
    if (i.released_at && !ev.email_sent && now - Date.parse(i.released_at) > 26 * 3600000) notes.push('No sent report from the company yet');
    var mixed = i.sent_outside ? 'Sent natively, not recorded as a release here' : '';
    if (mixed) notes.push(mixed);
    var who = i.client_name || (i.details_unavailable ? 'Details unavailable' : (i.history ? 'Client ' + String(i.client_ref || '').slice(0, 10) + ' (earlier record)' : '-'));
    return h('tr', null, h('td', { text: localDate(i.start) + ' ' + localTime(i.start) }), h('td', null, h('span', { class: 'co ' + i.company, text: i.company })), h('td', { text: who }), h('td', { text: i.advisor_name || (i.advisor_ref ? 'Name not yet received' : '-') }),
      h('td', { text: statusLabel(i.status || 'completed') }), h('td', { text: ASSESS[i.assessment_status] || (i.state ? 'Released' : '-') }), h('td', { class: 'trkcell' }, out.length || resSentOut(i) ? trackStrip(i, ev) : '-'), h('td', { class: notes.length ? 'warn' : '', text: notes.join('. ') }));
  }
  function resAgo(iso) { if (!iso) return 'no report yet'; var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; }
  function resFreshLine() {
    var x = state.tabData.resItems; if (!x || !x.freshness) return null; var f = x.freshness.companies || {}; var parts = [];
    ['RGOS', 'RGAB'].filter(function (co) { return !state.company || state.company === co; }).forEach(function (co) {
      var c = f[co] || {}; var last = [c.last_report_at, c.last_history_at].filter(Boolean).sort().pop();
      parts.push(co + ': last company report ' + resAgo(last) + (c.waiting_over_24h ? ', ' + c.waiting_over_24h + ' result' + (c.waiting_over_24h === 1 ? '' : 's') + ' waiting over 24 h for a sent report' : ''));
    });
    var warn = ['RGOS', 'RGAB'].some(function (co) { return (f[co] || {}).waiting_over_24h > 0; });
    var lag = { RGAB: 'RGAB: sent or not delivered about 2 minutes after the e-mail goes out. Delivered, opened, accepted and rejected only appear when the client reacts (RGAB has no delivery receipts: they are proofs, with the time of the proof), then about 15 minutes later.', RGOS: 'RGOS: each event is reported within about a minute once the result is sent, opened or answered. Results RGOS sent from its own system earlier are taken from its results history.' };
    return h('div', { class: 'freshbox' }, h('p', { class: 'note freshline' + (warn ? ' warn' : ''), role: 'status', id: 'res-fresh', text: 'Live: this page updates itself every 30 seconds (last update ' + new Date(state.resItemsAt || Date.now()).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour12: false }) + ' Dubai). ' + parts.join('. ') + '.' }),
      h('details', { class: 'note' }, h('summary', { text: 'How current are these numbers?' }), ['RGOS', 'RGAB'].filter(function (co) { return !state.company || state.company === co; }).map(function (co) { return h('p', { text: lag[co] }); }), h('p', { text: 'A number is only as current as what the company has reported. If the last company report is old, or results wait more than 24 hours for a sent report, tell the owner.' })));
  }
  function resultsTab() {
    var r = state.tabData.results;
    var preset = h('select', { id: 'res-preset', 'aria-label': 'Reporting period', onchange: function (e) { state.resPreset = e.target.value; refreshTab(); } }, RES_PRESETS.map(function (o) { return h('option', { value: o[0], text: o[1], selected: (state.resPreset || '30d') === o[0] }); }));
    var rg = resRange(); var win = h('div', { class: 'toolbar-group' }, preset);
    if ((state.resPreset || '') === 'custom') { win.appendChild(h('input', { type: 'date', id: 'res-from', value: state.resFrom || rg[0], 'aria-label': 'From', onchange: function (e) { state.resFrom = e.target.value; state.resTo = state.resTo || e.target.value; refreshTab(); } })); win.appendChild(h('input', { type: 'date', id: 'res-to', value: state.resTo || addDays(rg[1], -1), 'aria-label': 'To', onchange: function (e) { state.resTo = e.target.value; state.resFrom = state.resFrom || e.target.value; refreshTab(); } })); }
    win.appendChild(h('span', { class: 'note', text: rg[0] + (addDays(rg[1], -1) !== rg[0] ? ' to ' + addDays(rg[1], -1) : '') + ' (Dubai)' }));
    var bar = h('div', { class: 'toolbar' }, win, companyFilter(), h('button', { class: 'btn secondary', type: 'button', text: 'Refresh', onclick: function () { refreshTab(); } }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Download sent items (CSV)', onclick: exportSent }), h('button', { class: 'btn secondary', type: 'button', text: 'Download ranking (CSV)', onclick: exportRanking }));
    if (!r || !r.counts || !r.pipeline) return h('div', null, bar, state.error ? h('p', { class: 'err', text: state.error }) : h('p', { class: 'note', text: 'Loading...' }));
    var c = r.counts, p = r.pipeline;
    function pct(n) { return c.released ? Math.round(100 * n / c.released) + '% of sent' : ''; }
    function tile(cls, num, lbl, sub) { return h('div', { class: 'stat ' + cls }, h('span', { class: 'num', text: String(num) }), h('span', { class: 'lbl', text: lbl }), sub ? h('span', { class: 'note', text: sub }) : null); }
    var itx = state.tabData.resItems && Array.isArray(state.tabData.resItems.items) ? state.tabData.resItems.items : null;
    var readyN = itx ? itx.filter(RES_PIPE.ready[1]).length : p.approved_not_released;
    function tile(cls, num, lbl, sub, key) {
      var on = state.resBucket === key; var go = function () { state.resBucket = on ? '' : key; renderMain(); };
      return h('div', { class: 'stat ' + cls + (key ? ' clickable' : '') + (on ? ' selected' : ''), role: key ? 'button' : null, tabindex: key ? '0' : null, 'aria-pressed': key ? String(on) : null, 'data-bucket': key || null, title: key ? 'Show every item behind this number' : '', onclick: key ? go : null, onkeydown: key ? function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } : null },
        h('span', { class: 'num', text: String(num) }), h('span', { class: 'lbl', text: lbl }), sub ? h('span', { class: 'note', text: sub }) : null);
    }
    var tiles = h('div', { class: 'stats' },
      tile('s-ALL', p.interviews_completed, 'Interviews completed', 'tap to see each one', 'completed'),
      tile('s-ATT', p.no_show, 'No-show', '', 'noshow'), tile('s-ATT', p.not_completed, 'Not completed', '', 'notcompleted'),
      tile('s-ALL', p.assessment_submitted, 'Assessments written', p.with_advisor + ' waiting for the ' + 'advisor / counselor', 'written'),
      tile('s-ATT', readyN, 'Ready to send', 'approved, not sent from anywhere', 'ready'),
      tile('s-ALL', c.released, 'Results sent', 'released from here or by the company', 'sent'),
      tile('s-ALL', c.delivered, 'Received (e-mail delivered)', pct(c.delivered), 'delivered'),
      tile('s-ALL', c.opened, 'Opened', pct(c.opened), 'opened'),
      tile('s-RGAB', c.accepted, 'Accepted', pct(c.accepted), 'accepted'),
      tile('s-ATT', c.rejected, 'Rejected', pct(c.rejected), 'rejected'),
      tile('s-ATT', c.ignored, 'Ignored', 'no answer after ' + r.ignore_after_days + ' days', 'ignored'),
      tile('s-ATT', c.bounced, 'Not delivered', 'bounced or failed', 'bounced'),
      tile('s-ATT', c.waiting_for_company, 'Waiting for company report', 'sent, but the company has not reported yet', 'waiting'));
    var w = r.waiting_to_send || []; var waitCard = w.length ? h('div', { class: 'card scroll-x', id: 'res-waiting' }, h('h2', { text: 'Submitted, e-mail not gone yet (' + w.length + ')' }),
      h('p', { class: 'note', text: 'These are done on your side. The e-mail goes to the client at the time shown (Dubai), and the row then counts under Results sent.' }),
      h('table', null, h('thead', null, h('tr', null, ['E-mail goes', 'Company', 'Client', 'Advisor / Counselor', 'Interview'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, w.map(function (i) {
        var late = Date.parse(i.scheduled_for) < Date.now() - 1800000;
        return h('tr', null, h('td', null, localDate(i.scheduled_for) + ' ' + fmt12(i.scheduled_for) + ' ', late ? chip('Time passed, not reported sent', 'warn') : null), h('td', null, companyBadge(i.company)), h('td', { text: i.client_name || '-' }), h('td', { text: i.advisor_name || '-' }), h('td', { text: localDate(i.start) + ' ' + fmt12(i.start) }));
      })))) : null;
    // the items behind the chosen number, counted against that number (a difference is shown, never hidden)
    var bk = state.resBucket || ''; var itemsCard = null;
    if (bk && (RES_PIPE[bk] || RES_SENT[bk])) {
      var isPipe = !!RES_PIPE[bk]; var def = isPipe ? RES_PIPE[bk] : RES_SENT[bk];
      var expected = { completed: p.interviews_completed, noshow: p.no_show, notcompleted: p.not_completed, written: p.assessment_submitted, ready: readyN, sent: c.released, delivered: c.delivered, opened: c.opened, accepted: c.accepted, rejected: c.rejected, ignored: c.ignored, bounced: c.bounced, waiting: c.waiting_for_company }[bk];
      var src = isPipe ? itx : r.items; var list = src ? src.filter(def[1]) : null;
      var check = !list ? h('p', { class: 'note', text: 'Loading the items...' }) : list.length === expected ? h('p', { class: 'note ok', role: 'status', text: 'Counted: ' + list.length + ' items, the same as the number above.' })
        : h('p', { class: 'err', role: 'alert', text: 'The list shows ' + list.length + ' items but the number above says ' + expected + '. Tell the owner: one of the two is wrong.' });
      itemsCard = h('div', { class: 'card scroll-x', id: 'res-items' }, h('h2', { text: def[0] + (list ? ' (' + list.length + ')' : '') }), check,
        h('p', { class: 'note', text: 'Each row is one interview. Times are Dubai time. Tap the same number again to close this list.' }),
        list && list.length ? h('table', null, h('thead', null, h('tr', null, ['Interview', 'Company', 'Client', 'Advisor / Counselor', 'Interview', 'Assessment', 'Result e-mail', 'Notes'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, list.map(resItemRow))) : (list ? h('p', { class: 'note', text: 'Nothing in this period.' }) : null));
    }
    var steps = [['Interviews completed', p.interviews_completed], ['Assessments written', p.assessment_submitted], ['Results sent', c.released], ['Delivered', c.delivered], ['Opened', c.opened], ['Accepted', c.accepted]];
    var top = Math.max(1, p.interviews_completed, p.assessment_submitted, c.released);
    var funnel = h('div', { class: 'card' }, h('h2', { text: 'From interview to answer' }), steps.map(function (s) {
      var fill = h('span', { class: 'fill' }); fill.style.width = Math.max(s[1] ? 2 : 0, Math.round(100 * s[1] / top)) + '%';
      return h('div', { class: 'funnel-row' }, h('span', { class: 'fl', text: s[0] }), h('span', { class: 'ftrack' }, fill), h('span', { class: 'fn', text: String(s[1]) }));
    }));
    function cell(co) { var b = r.by_company[co] || {}; return [co, b.released || 0, b.delivered || 0, b.opened || 0, b.accepted || 0, b.rejected || 0, b.ignored || 0, b.bounced || 0, b.waiting_for_company || 0]; }
    var per = h('div', { class: 'card scroll-x' }, h('h2', { text: 'By company' }),
      h('table', null, h('thead', null, h('tr', null, ['Company', 'Sent', 'Delivered', 'Opened', 'Accepted', 'Rejected', 'Ignored', 'Not delivered', 'Waiting'].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, ['RGOS', 'RGAB'].filter(function (co) { return !state.company || state.company === co; }).map(function (co) { return h('tr', null, cell(co).map(function (x, i) { return h('td', { text: String(x), class: i === 0 ? 'co ' + co : '' }); })); }))));
    function rate(a, b) { return b > 0 ? Math.round(1000 * a / b) / 10 + '%' : 'N/A'; }
    // Ranking per company (each company has its own card, so a screenshot of one never shows the other). Rate-based rankings only count people with at least MIN answered results / sent results.
    var MIN = 5; var by = state.rankBy || 'released';
    function pv(x) { // [eligible, value where bigger is better]
      var a = x.a; var dec = a.accepted + a.rejected; var base = Math.max(0, a.released - (a.bounced || 0) - (a.waiting_for_company || 0));   // owner, 19 Dec: rates count every result that reached the client, so people whose clients never answer no longer show 100%
      if (by === 'released') return [true, a.released];
      if (by === 'accepted') return [true, a.accepted];
      if (by === 'rate') return [base >= MIN, base ? a.accepted / base : 0];
      if (by === 'rejlow') return [base >= MIN, base ? -(a.rejected / base) : 0];
      if (by === 'fast') return [dec >= MIN && a.avg_answer_hours !== null && a.avg_answer_hours !== undefined, -(a.avg_answer_hours || 0)];
      return [a.released >= MIN, -a.ignored];   // fewest ignored
    }
    function rankingCard(co) {
      var list = (r.by_advisor || []).filter(function (a) { return a.company === co && (state.showFormer || !a.inactive); }).map(function (a) { return { a: a, dec: a.accepted + a.rejected }; });
      list.forEach(function (x) { var p = pv(x); x.ok = p[0]; x.v = p[1]; });
      list.sort(function (p, q) { return (q.ok - p.ok) || (q.v - p.v) || (q.a.released - p.a.released) || (q.a.accepted - p.a.accepted); });
      var rank = 0, prev = null, pos = 0;
      list.forEach(function (x) { pos += 1; if (!x.ok) { x.rank = null; return; } if (prev === null || x.v !== prev) rank = pos; prev = x.v; x.rank = rank; });
      var rows = list.map(function (x) {
        var a = x.a; var decided = x.dec; var reach = Math.max(0, a.released - (a.bounced || 0) - (a.waiting_for_company || 0)); var medal = x.rank === 1 ? ' \u{1F947}' : x.rank === 2 ? ' \u{1F948}' : x.rank === 3 ? ' \u{1F949}' : '';
        var nums = [a.released, a.delivered, a.opened, a.accepted, a.rejected, a.released - decided - a.bounced - a.waiting_for_company - a.ignored, a.ignored];
        return h('tr', { class: x.rank && x.rank <= 3 ? 'top' + x.rank : '' },
          h('td', { class: 'rank', text: x.rank ? x.rank + medal : '-', title: x.rank ? '' : 'Not ranked: fewer than ' + MIN + ' results for this ranking' }),
          h('td', null, a.advisor_name || (a.advisor_ref ? 'Name not yet received' : 'No counselor on record'), a.no_results_yet && !a.released ? h('span', { class: 'chip', text: 'No result sent yet' + (a.interviews ? ' - ' + a.interviews + ' interview' + (a.interviews === 1 ? '' : 's') : ''), title: 'Listed so every ' + (co === 'RGAB' ? 'counselor' : 'advisor') + ' is visible, also new staff' }) : null),
          h('td', { text: a.interviews_done === undefined ? '-' : String(a.interviews_done), title: 'Interviews held in this period' }), h('td', { text: a.waiting === undefined || a.waiting === null ? '-' : String(a.waiting), title: a.waiting === undefined || a.waiting === null ? 'Not known: ' + co + ' sends its own result e-mails and does not tell the Command Center before sending' : 'Approved, result e-mail not released yet' }),
          nums.map(function (n) { return h('td', { text: String(n) }); }),
          h('td', { text: rate(a.delivered, a.released) }), h('td', { text: rate(a.accepted, reach) + (reach ? ' (' + a.accepted + ' of ' + reach + ')' : ''), title: 'Accepted divided by every result that reached the client, answered or not.' }), h('td', { text: rate(a.rejected, reach), title: 'Rejected divided by every result that reached the client.' }),
          h('td', { text: a.avg_answer_hours === null || a.avg_answer_hours === undefined ? 'N/A' : a.avg_answer_hours + ' h' }));
      });
      var what = co === 'RGAB' ? 'counselor' : 'advisor'; var basis = (RANKS.filter(function (o) { return o[0] === by; })[0] || RANKS[0])[1];
      return h('div', { class: 'card scroll-x rankcard brand-' + co },
        h('h2', null, companyBadge(co), ' ' + co + ' - ' + what + ' ranking'),
        h('p', { class: 'note', text: 'Ranked by: ' + basis + '. Period: ' + resRange()[0] + ' to ' + addDays(resRange()[1], -1) + ' (Dubai). Acceptance and rejection rates count every result that reached the client (accepted of all, not only of those who answered). "Sent" counts results released in the period, including interviews held earlier, so it can be higher than "Interviews held". "Opened" is what the company mail service reports and may be over-counted. Ignored = no answer after 7 days; "-" = not ranked (fewer than ' + MIN + ' for this ranking).' }),
        rows.length ? h('table', null, h('thead', null, h('tr', null, ['#', co === 'RGAB' ? 'Counselor' : 'Advisor', 'Interviews held', 'Waiting to send', 'Sent', 'Delivered', 'Opened', 'Accepted', 'Rejected', 'Pending', 'Ignored', 'Delivery rate', 'Acceptance rate', 'Rejection rate', 'Avg answer time'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, rows))
          : h('p', { class: 'note', text: 'No results were sent in this period.' }));
    }
    var rankSel = h('select', { id: 'rank-by', 'aria-label': 'Rank by', onchange: function (e) { state.rankBy = e.target.value; renderMain(); } }, RANKS.map(function (o) { return h('option', { value: o[0], text: 'Rank by: ' + o[1], selected: by === o[0] }); }));
    var cos = ['RGOS', 'RGAB'].filter(function (co) { return !state.company || state.company === co; });
    // the ranking has its own period buttons (same period as the rest of the page): daily, weekly, monthly or a custom range
    var QUICK = [['today', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['lastmonth', 'Last month'], ['30d', 'Last 30 days'], ['custom', 'Custom']];
    var curP = state.resPreset || '30d';
    var periodSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Ranking period' }, QUICK.map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String(curP === o[0]), text: o[1], onclick: function () { state.resPreset = o[0]; refresh(); } });
    }));
    var customBox = curP === 'custom' ? h('span', { class: 'toolbar-group' },
      h('input', { type: 'date', 'aria-label': 'Ranking from', value: state.resFrom || rg[0], onchange: function (e) { state.resFrom = e.target.value; state.resTo = state.resTo || e.target.value; refresh(); } }),
      h('input', { type: 'date', 'aria-label': 'Ranking until', value: state.resTo || addDays(rg[1], -1), onchange: function (e) { state.resTo = e.target.value; state.resFrom = state.resFrom || e.target.value; refresh(); } })) : null;
    var formerBox = h('label', { class: 'former-toggle' }, h('input', { type: 'checkbox', id: 'show-former', checked: !!state.showFormer, onchange: function (e) { state.showFormer = e.target.checked; renderMain(); } }), ' Show former staff');
    var advisors = h('div', { class: 'rankings' }, h('div', { class: 'toolbar' }, h('strong', { text: 'Ranking of advisors and counselors (a separate card for each company)' }), periodSeg, customBox, rankSel, formerBox), cos.map(rankingCard));
    var rows = r.items.map(function (i) {
      var st = RES_STATE[i.state] || [i.state, '']; var ev = i.events || {};
      var when = function (k) { return ev[k] ? localDate(ev[k]) + ' ' + localTime(ev[k]) : '-'; };
      var delivered = ev.email_delivered || ev.opened || ev.accepted || ev.rejected;
      return h('tr', null,
        h('td', { text: localDate(i.released_at) + ' ' + localTime(i.released_at) }), h('td', null, h('span', { class: 'co ' + i.company, text: i.company })),
        h('td', { text: (i.history ? 'Client ' + String(i.client_ref).slice(0, 10) + ' (earlier record)' : (i.client_name || (i.details_unavailable ? 'Details unavailable' : ''))) + (i.advisor_name ? ' (' + i.advisor_name + ')' : '') }), h('td', { text: i.start ? localDate(i.start) + ' ' + localTime(i.start) : '-' }),
        h('td', { text: ev.email_bounced && !delivered ? 'Not delivered' : delivered ? 'Delivered' : ev.email_sent ? 'Sent' : '-' }),
        h('td', { text: ev.opened || ev.accepted || ev.rejected ? 'Yes' + (ev.opened ? ' - ' + when('opened') : '') : 'No' }),
        h('td', { text: ev.accepted ? 'Accepted ' + when('accepted') : ev.rejected ? 'Rejected ' + when('rejected') : '-' }),
        h('td', null, h('span', { class: 'chip ' + st[1], text: st[0] }),
          i.state === 'waiting_for_company' && resultSendCountdownText(i.scheduled_for) ? h('div', null,
            h('small', { class: 'result-wait-timer', 'data-result-send-at': i.scheduled_for, title: 'Countdown to the time the company says it will send the e-mail. It is not proof of delivery.', text: resultSendCountdownText(i.scheduled_for) }),
            h('small', { class: 'note', text: 'Client receives around ' + localDate(i.scheduled_for) + ', ' + localTime(i.scheduled_for) + ' Dubai time' })) :
          i.state === 'waiting_for_company' ? h('small', { class: 'result-wait-timer', 'data-result-wait-since': i.released_at || '', title: 'Elapsed since release, not an email delivery countdown. Released: ' + (i.released_at ? localDate(i.released_at) + ' ' + localTime(i.released_at) + ' Dubai time' : 'unknown'), text: resultWaitText(i.released_at) }) : null));
    });
    var sent = h('div', { class: 'card scroll-x' }, h('h2', { text: 'Sent items (' + r.items.length + ')' }),
      h('p', { class: 'note', text: 'Times are Dubai time. "Ignored" means the client has not answered ' + r.ignore_after_days + ' days after the result was sent; it is only counted for a company whose system reports client answers' + ((r.answers_tracked_by || []).length ? ' (now: ' + r.answers_tracked_by.join(', ') + ')' : ' (none yet)') + '. "Waiting for company report" means the result was released but the company system has not reported on it yet. When the company has told the core when it will send the e-mail, you see "Sending in ..." and about when the client receives it. Otherwise the timer counts hours and minutes since release. Both update every minute; neither proves delivery.' }),
      r.items.length ? h('table', null, h('thead', null, h('tr', null, ['Sent', 'Company', 'Client', 'Interview', 'E-mail', 'Opened', 'Client answer', 'Status'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, rows))
        : h('p', { class: 'note', text: 'No results were sent in this period.' }));
    return h('div', null, bar, resFreshLine(), state.error ? h('p', { class: 'err', text: state.error }) : null, waitCard, tiles, itemsCard, h('div', { class: 'grid2' }, funnel, per), advisors, sent);
  }

  // ------------------------------------------------------------ notices (the owner writes, the facilitator reads and presses "Got it")
  function loadNotices() {
    return api('GET', '/ui/api/notices').then(function (r) { var before = JSON.stringify(state.notices); state.notices = r.items; if (JSON.stringify(r.items) !== before) updateNoticesUi(); }).catch(function () {});
  }
  // redraws only the notice bar and the gate, never the screen under them (so a playing tutorial is never rebuilt)
  function updateNoticesUi() {
    var m = document.getElementById('main'); if (!m || !state.user) return;
    var old = m.querySelector('.notices'); if (old) old.remove(); var nb = noticesBar(); if (nb) m.insertBefore(nb, m.firstChild);
    var og = document.querySelector('.gate'); var keep = og && og.dataset.id; var gate = gateOverlay();
    if (gate && gate.dataset.id === keep) return; if (og) og.remove(); if (gate) { document.body.appendChild(gate); setTimeout(gate.__check, 30); }
  }
  function noticesBar() {
    var memoRole = state.user.role === 'facilitator' || state.user.role === 'approver' || state.user.role === 'interviewer';
    var waiting = (state.notices || []).filter(function (n) { return n.active && !n.acked && n.mandatory; });
    if (state.user.role === 'approver' && state.gateSnoozed && waiting.length) return h('div', { class: 'notices memo-bar', role: 'status' }, h('span', { text: waiting.length + (waiting.length === 1 ? ' notice is' : ' notices are') + ' waiting for you. ' }), h('button', { class: 'btn', type: 'button', id: 'memo-read', text: 'Read now', onclick: function () { state.gateSnoozed = false; updateNoticesUi(); } }));
    var open = (state.notices || []).filter(function (n) { return n.active && !n.acked && (!n.mandatory || !memoRole); });
    // owner, 26 Dec: one small tidy box, never a wall of cards. The Super Admin is not asked about results the system released by itself (they stay under Notices).
    var boss = state.user.role === 'approver';
    if (boss) open = open.filter(function (n) { return n.title !== 'Released automatically'; });
    if (!open.length) return null;
    var bad = function (n) { return n.title === 'Automatic release failed'; };
    var failed = open.filter(bad); var rest = open.filter(function (n) { return !bad(n); });
    var row = function (n) {
      var auto = bad(n) || n.title === 'Released automatically';
      return h('li', { class: 'upd-row' + (bad(n) ? ' bad' : '') }, h('span', { class: 'upd-dot', 'aria-hidden': 'true' }),
        h('div', { class: 'upd-text' }, auto ? null : h('strong', { text: n.title }), h('p', { text: n.body })),
        h('time', { class: 'upd-time', text: localDate(n.created_at) + ' ' + localTime(n.created_at) }));
    };
    var clear = state.user.taken_over_by ? null : h('button', { class: 'btn secondary upd-btn', type: 'button', id: 'upd-clear', text: boss ? 'Clear' : 'Mark all as read', onclick: function (e) {
      e.target.disabled = true;
      open.reduce(function (p, n) { return p.then(function () { return api('POST', '/ui/api/notices/' + n.id + '/ack', {}).then(function () { n.acked = true; }); }); }, Promise.resolve())
        .then(loadNotices).then(renderMain).catch(function () { e.target.disabled = false; });
    } });
    var more = rest.length ? h('button', { class: 'btn secondary upd-btn', type: 'button', id: 'upd-toggle', 'aria-expanded': String(!!state.updOpen), text: state.updOpen ? 'Hide' : 'Show ' + rest.length, onclick: function () { state.updOpen = !state.updOpen; updateNoticesUi(); } }) : null;
    var count = [failed.length ? failed.length + (failed.length === 1 ? ' needs you' : ' need you') : '', rest.length ? rest.length + ' for information' : ''].filter(Boolean).join(' \u00b7 ');
    return h('section', { class: 'notices upd', 'aria-label': 'Updates' },
      h('div', { class: 'upd-head' }, h('strong', { text: 'Updates' }), h('span', { class: 'upd-count', text: count }), h('span', { class: 'upd-acts' }, more, clear)),
      failed.length ? h('ul', { class: 'upd-list' }, failed.map(row)) : null,
      failed.length ? h('div', { class: 'upd-foot' }, h('button', { class: 'btn upd-btn', type: 'button', text: 'Open Send results', onclick: function () { goTab('send'); } })) : null,
      rest.length && state.updOpen ? h('ul', { class: 'upd-list' }, rest.map(row)) : null);
  }
  function noticesTab() {   // every published notice stays here, so it can always be read again
    var all = state.notices || []; var f = state.noticeFilter || ''; var list = all.filter(function (n) { return !f || (f === 'owner' ? !n.company : n.company === f); });
    var count = function (k) { return all.filter(function (n) { return k === 'owner' ? !n.company : n.company === k; }).length; };
    var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Notice history' }, [['', 'All (' + all.length + ')'], ['RGOS', 'RGOS (' + count('RGOS') + ')'], ['RGAB', 'RGAB (' + count('RGAB') + ')'], ['owner', 'From the owner (' + count('owner') + ')']].map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String(f === o[0]), text: o[1], onclick: function () { state.noticeFilter = o[0]; renderMain(); } }); }));
    return h('div', null, h('div', { class: 'card' }, h('h2', { text: 'Notices' }), h('p', { class: 'note', text: 'Everything published for you stays here, with a separate history for RGOS, RGAB and the owner. Your acknowledgement is recorded with the date and time.' }), seg),
      list.length ? list.map(function (n) {
        var status = n.acked ? chip('Acknowledged ' + localDate(n.my_acked_at) + ' ' + localTime(n.my_acked_at), 'ok') : chip('Not acknowledged yet', 'warn');
        return h('details', { class: 'card notice-item', open: !n.acked }, h('summary', null, n.company && !limited() ? companyBadge(n.company) : null, ' ', h('strong', { text: n.title }), ' ', status, h('span', { class: 'note', text: ' - ' + (n.from || 'the owner') + ', ' + localDate(n.created_at) + ' ' + localTime(n.created_at) })),
          h('p', { class: 'notice-b', text: n.body }),
          !n.acked && !n.mandatory ? h('button', { class: 'btn', type: 'button', text: 'I acknowledge', onclick: function (e) { e.target.disabled = true; api('POST', '/ui/api/notices/' + n.id + '/ack', { read_to_end: true }).then(function () { return loadNotices(); }).then(renderMain).catch(function () { e.target.disabled = false; }); } }) : null);
      }) : h('p', { class: 'note', text: 'No notices here yet.' }));
  }
  function noticesCard() {
    var list = (state.tabData.noticesAll || { items: [] }).items; var msg = h('p', { class: 'err', id: 'noticemsg' });
    var title = h('input', { type: 'text', id: 'nt-title', maxlength: '140', placeholder: 'Title', 'aria-label': 'Notice title' });
    var body = h('textarea', { id: 'nt-body', rows: '4', maxlength: '4000', placeholder: 'What the facilitator should know or do', 'aria-label': 'Notice text' });
    var gated = h('input', { type: 'checkbox', id: 'nt-gated' });
    var aud = h('select', { id: 'nt-aud', 'aria-label': 'Who sees it' }, [['facilitator', 'The facilitator and owners'], ['all', 'Everyone who signs in'], ['interviewer', 'The interviewer only']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    return h('div', { class: 'card' }, h('h2', { text: 'Notices' }), h('p', { class: 'note', text: 'A notice shows at the top of the Command Center until the person presses "Got it". It is recorded who saw it and when.' }),
      h('div', { class: 'field' }, h('label', { text: 'Title' }), title), h('div', { class: 'field' }, h('label', { text: 'Text' }), body), h('div', { class: 'field' }, h('label', { text: 'Show to' }), aud), h('div', { class: 'field' }, h('label', { for: 'nt-gated', text: 'Gated: the person must press "Got it" before using the Command Center' }), gated),
      h('button', { class: 'btn', type: 'button', text: 'Post notice', onclick: function () { api('POST', '/ui/api/notices', { title: title.value, body: body.value, audience: aud.value, mandatory: gated.checked }).then(function () { title.value = ''; body.value = ''; return refreshTab(); }).catch(function (x) { msg.textContent = x.message; }); } }), msg,
      list.length ? h('table', null, h('thead', null, h('tr', null, ['Posted', 'Title', 'Seen by', ''].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, list.map(function (n) { var seen = (n.acked_by || []).map(function (a) { return a.name + ' ' + localDate(a.at) + ' ' + localTime(a.at) + (a.read_to_end === true ? ' (read to the end)' : ''); }).join('; ');
          return h('tr', null, h('td', { text: localDate(n.created_at) + ' ' + localTime(n.created_at) }), h('td', { text: n.title + (n.active ? '' : ' (removed)') }), h('td', { text: seen || 'Not seen yet' }),
            h('td', null, n.active ? h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { api('DELETE', '/ui/api/notices/' + n.id).then(refreshTab); } }) : null)); }))) : h('p', { class: 'note', text: 'No notices yet.' }));
  }
  // ------------------------------------------------------------ workspace functions (the company describes them; the Command Center shows and carries them)
  function askDialog(o) {   // o: { title, text, kind: confirm|confirm_reason|choice|slot, choices, reasonLabel, bookingId } -> Promise of params, or null when cancelled
    return new Promise(function (resolve) {
      var msg = h('p', { class: 'err', role: 'alert' }); var done = false; var field = null; var picked = null;
      var finish = function (v) { if (done) return; done = true; dlg.close(); dlg.remove(); resolve(v); };
      var body = [h('h3', { text: o.title }), o.text ? h('p', { text: o.text }) : null];
      if (o.kind === 'confirm_reason') { field = h('textarea', { rows: '3', maxlength: '500', 'aria-label': o.reasonLabel || 'Reason' }); body.push(h('label', { text: o.reasonLabel || 'Reason' }), field); }
      var mail1 = null; var mail2 = null;
      if (o.kind === 'recipient') {
        mail1 = h('input', { type: 'email', id: 'new-recipient', maxlength: '254', autocomplete: 'off', placeholder: 'New e-mail address', 'aria-label': 'New e-mail address' });
        mail2 = h('input', { type: 'email', id: 'new-recipient2', maxlength: '254', autocomplete: 'off', placeholder: 'Type the new e-mail address again', 'aria-label': 'Type the new e-mail address again' });
        field = h('input', { type: 'text', maxlength: '300', placeholder: o.reasonLabel || 'Why is the address changed?', 'aria-label': o.reasonLabel || 'Why is the address changed?' });
        body.push(h('p', { class: 'note', text: 'Only the result e-mail that has not been sent yet goes to the new address. Check it letter by letter: a wrong address sends the result to a stranger.' }), mail1, mail2, field);
      }
      if (o.kind === 'choice') { field = h('select', { 'aria-label': 'Choose' }, (o.choices || []).map(function (c) { return h('option', { value: String(c.value), text: c.label }); })); body.push(field); }
      if (o.kind === 'slot') {
        var slotBox = h('div', { class: 'slotbox' }, h('p', { class: 'note', text: 'Pick a day to see the free times.' }));
        var day = h('input', { type: 'date', 'aria-label': 'New day', min: todayDubai(), onchange: function (e) {
          if (!e.target.value) return; slotBox.textContent = ''; slotBox.appendChild(h('p', { class: 'note', text: 'Loading...' })); picked = null;
          api('GET', '/ui/api/booking/' + o.bookingId + '/slots?date=' + encodeURIComponent(e.target.value)).then(function (r) {
            slotBox.textContent = ''; var free = (r.slots || []).filter(function (s) { return s.state === 'available'; });
            if (!free.length) { slotBox.appendChild(h('p', { class: 'note', text: 'No free time on that day.' })); return; }
            free.forEach(function (s) { slotBox.appendChild(h('button', { type: 'button', class: 'slot', text: localTime(s.start), onclick: function (ev) { picked = s; slotBox.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); }); ev.target.setAttribute('aria-pressed', 'true'); } })); });
          }).catch(function (x) { slotBox.textContent = ''; slotBox.appendChild(h('p', { class: 'err', text: x.message || 'Could not load the times.' })); });
        } });
        var why = h('input', { type: 'text', maxlength: '300', placeholder: o.reasonLabel || 'Reason (optional)', 'aria-label': o.reasonLabel || 'Reason (optional)' }); field = why;
        body.push(day, slotBox, why);
      }
      body.push(msg, h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', text: o.kind === 'confirm' ? 'Yes' : 'Confirm', onclick: function () {
          if (o.kind === 'recipient') {
            var e1 = mail1.value.trim().toLowerCase(); var e2 = mail2.value.trim().toLowerCase();
            if (!/^[^\s@<>"',;()\[\]\\]{1,64}@[a-z0-9.-]{1,185}\.[a-z]{2,24}$/.test(e1)) { msg.textContent = 'That e-mail address is not valid.'; return; }
            if (e1 !== e2) { msg.textContent = 'The two addresses are not the same. Type them again.'; return; }
            if (!field.value || field.value.trim().length < 3) { msg.textContent = 'Write a short reason.'; return; }
            finish({ email: e1, reason: field.value.trim() });
          }
          else if (o.kind === 'confirm_reason') { if (!field.value || field.value.trim().length < 3) { msg.textContent = 'Write a short reason.'; return; } finish({ reason: field.value.trim() }); }
          else if (o.kind === 'choice') { var c = (o.choices || []).filter(function (x) { return String(x.value) === field.value; })[0]; finish({ value: c ? c.value : field.value }); }
          else if (o.kind === 'slot') { if (!picked) { msg.textContent = 'Choose a time.'; return; } var sp = { start: picked.start, end: picked.end }; if (field && field.value.trim()) sp.reason = field.value.trim(); finish(sp); }
          else finish({});
        } }),
        h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { finish(null); } })));
      var dlg = h('dialog', { class: 'ask-dialog' }, body); dlg.addEventListener('close', function () { finish(null); }); document.body.appendChild(dlg); dlg.showModal();
    });
  }
  // Amend a submitted score (addendum 0.3.21): every criterion again (whole numbers), a note, an optional reason from the list; the company keeps the old version.
  function amendDialog(b, action, form) {
    return new Promise(function (resolve) {
      var done = false; var msg = h('p', { class: 'err', role: 'alert' }); var vals = {};
      var total = h('strong', { text: '0 / ' + form.total_max }); var sum = function () { var t = 0; form.criteria.forEach(function (c) { if (typeof vals[c.id] === 'number') t += vals[c.id]; }); total.textContent = t + ' / ' + form.total_max + (form.pass_mark ? ' (pass mark ' + form.pass_mark + ')' : ''); };
      var finish = function (v) { if (done) return; done = true; dlg.close(); dlg.remove(); resolve(v); };
      var note = h('textarea', { rows: '3', maxlength: '2000', 'aria-label': 'Note' });
      var reason = h('select', { 'aria-label': 'Reason' }, [''].concat(['Scoring Error', 'Wrong Category Selected', 'Missing Information', 'Technical Error', 'Other']).map(function (r) { return h('option', { value: r, text: r || '(no reason from the list)' }); }));
      var body = [h('h3', { text: action.label }), h('p', { text: action.confirm || 'The company keeps the old score and cancels an older queued result. Release the corrected result through the normal steps afterwards.' }), h('p', { class: 'note', text: 'The scores now on record are filled in when the company sends them; change what is wrong. Nothing is sent by this form.' })];
      form.criteria.forEach(function (c) { if (typeof c.previous === 'number') vals[c.id] = c.previous; });
      form.criteria.forEach(function (c) { body.push(h('div', { class: 'field' }, h('label', { for: 'am-' + c.id, text: c.label + ' (0 to ' + c.max + ')' }), h('input', { type: 'number', id: 'am-' + c.id, min: '0', max: String(c.max), step: '1', value: typeof c.previous === 'number' ? String(c.previous) : '', oninput: function (e) { vals[c.id] = e.target.value === '' ? undefined : Number(e.target.value); sum(); } }))); });
      sum(); body.push(h('p', null, 'Total: ', total), h('div', { class: 'field' }, h('label', { text: 'Note (at least 10 characters)' }), note), h('div', { class: 'field' }, h('label', { text: 'Reason' }), reason), msg,
        h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', id: 'amend-confirm', text: 'Save the amended score', onclick: function () {
          var g = {}; for (var i = 0; i < form.criteria.length; i++) { var c = form.criteria[i]; var v = vals[c.id]; if (typeof v !== 'number' || !isFinite(v) || Math.floor(v) !== v || v < 0 || v > c.max) { msg.textContent = 'Enter a whole number from 0 to ' + c.max + ' for ' + c.label + '.'; return; } g[c.id] = v; }
          if (!note.value || note.value.trim().length < 10) { msg.textContent = 'Write a note of at least 10 characters.'; return; }
          var p = { grades: g, note: note.value.trim() }; if (reason.value) p.reason = reason.value; if (form.form_version) p.form_version = form.form_version; finish(p);
        } }), h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { finish(null); } })));
      var dlg = h('dialog', { class: 'ask-dialog', id: 'amend-dialog' }, body); dlg.addEventListener('close', function () { finish(null); }); document.body.appendChild(dlg); dlg.showModal();
    });
  }
  function workflowModel(b, dr) {
    var d = b.details || {}; var x = dr.extra || {}; var ws = dr.workspace || {}; var mail = ws.result_email || {};
    var labels = [['Job position', d.job_position || x.job_position], ['Program applied', d.program_applied], ['Country applied', d.country_applied], ['Salary', d.salary], ['Nationality', d.nationality]];
    var missing = labels.filter(function (r) { return !r[1]; }).map(function (r) { return r[0]; });
    var ranks = { none: 0, draft: 1, submitted: 2, awaiting_advisor: 3, approved: 4, released: 5 }; var rank = ranks[b.assessment_status] || 0;
    var stopped = b.status === 'cancelled' || b.status === 'no_show' || b.status === 'not_completed'; var completed = b.status === 'completed';
    var who = b.company === 'RGAB' ? 'Counselor' : 'Advisor';
    var emailState = String(mail.state || '').toLowerCase();
    var sent = ['sent', 'delivered', 'opened', 'accepted', 'rejected'].indexOf(emailState) >= 0;
    var scheduled = ['scheduled', 'queued', 'pending'].indexOf(emailState) >= 0;
    var emailText = mail.label || (rank === 5 ? 'Released to ' + b.company + '. Sending and delivery have not been confirmed here.' : 'The company supplies the sending schedule after the result is ready.');
    if (mail.scheduled_for && !isNaN(Date.parse(mail.scheduled_for))) emailText += ' Scheduled: ' + localDate(mail.scheduled_for) + ' ' + localTime(mail.scheduled_for) + ' Dubai.';
    var dd = b.details || {}; var xc = dr.extra || {}; var conf = String(dd.advisor_confirmation || '').toLowerCase(); var xconf = String(xc.confirmation || '').toLowerCase();
    var detailsConfirmed = conf === 'confirmed' || /^confirmed/.test(xconf) || rank >= 4;
    var lastAdv = null; (b.events || []).forEach(function (e) { if (e.event === 'advisor_details_confirmed' || e.event === 'advisor_details_correction_requested') lastAdv = e; });
    var corrReq = !detailsConfirmed && !!lastAdv && lastAdv.event === 'advisor_details_correction_requested';   // the Counselor flagged the details: that request is CLOSED, nobody is waiting until a new one is sent
    var detailsWaiting = !corrReq && !detailsConfirmed && (conf === 'pending' || /pending|sent|waiting/.test(xconf));
    var askAgain = dr.workspace && Array.isArray(dr.workspace.actions) && dr.workspace.actions.some(function (a) { return a.id === 'ask_again'; });
    return { missing: missing, stopped: stopped, corrReq: corrReq, corrAt: lastAdv && lastAdv.at, detailsConfirmed: detailsConfirmed, detailsWaiting: detailsWaiting, askAgain: askAgain, steps: [
      { title: 'Check client and booking details', status: missing.length ? 'needs attention' : 'details available', text: missing.length ? 'Ask ' + b.company + ' to check: ' + missing.join(', ') + '. Do not guess or copy details from another booking.' : 'Check these details against the booking before continuing.' },
      { title: who + ' confirms the client details (before the interview)', status: stopped ? 'stopped' : detailsConfirmed ? 'done' : detailsWaiting ? 'waiting for ' + who : completed ? 'needs attention' : 'needs attention',
        text: corrReq ? 'The ' + who + ' asked for a CORRECTION of the client details (' + localDate(lastAdv.at) + ' ' + localTime(lastAdv.at) + '). A flagged request is CLOSED: unless a new one was sent after it, the ' + who + ' sees no card. What to do: 1) correct the details in the ' + b.company + ' record (ask the ' + who + ' what is wrong), 2) press the button below: it sends a NEW request (or a reminder if one is already open, so it is safe), 3) do not submit the assessment before the ' + who + ' confirms.' : detailsConfirmed ? 'The ' + who + ' confirmed that the client details are correct.' : detailsWaiting ? 'The request is with the ' + who + '. Wait for the answer. Do not send this interview to the interviewer until the details are confirmed.' : 'The ' + who + ' has NOT confirmed the client details. Do not send this interview to the interviewer yet: wrong details reach the interviewer. Ask the ' + who + ' to confirm now' + (askAgain ? ' (press the button below).' : ' (tell the ' + who + ' in the company, or ask the owner).'), action: !detailsConfirmed && !detailsWaiting && !stopped && askAgain ? { id: 'ask_again', label: 'Ask the ' + who + ' to confirm the details now' } : null },
      { title: 'Hold the interview', status: completed ? 'done' : stopped ? 'stopped' : 'next', text: stopped ? 'This interview is ' + statusLabel(b.status) + '. Do not create or release another result for it.' : completed ? 'The interview is marked completed.' : 'After the interview finishes, press Mark interview completed. If the client did not attend, use Mark no-show.' },
      { title: 'Record and submit the assessment', status: rank >= 2 ? 'done' : completed && !stopped ? 'next' : 'waiting', text: dr.grading && dr.grading.supports_draft === false ? 'Enter the grades and required note, then submit. This company does not offer a separate draft step.' : 'Enter the grades and required note, save the draft, check it, then submit. If grading is not offered here, complete it in the company Interview Workspace.' },
      { title: 'Get ' + who + ' confirmation', status: stopped ? 'stopped' : rank >= 4 ? 'done' : rank === 3 ? 'waiting for ' + who : rank === 2 ? 'next' : 'waiting', text: rank === 3 && corrReq ? 'The ' + who + ' flagged the client details earlier. If no new request was sent after that, the ' + who + ' sees nothing to confirm: go to step 2 and press the button there.' : rank === 3 ? 'The request is with the ' + who + '. A "yes" said by phone, chat or WhatsApp does NOT count here: the ' + who + ' must press Confirm in the ' + b.company + ' portal. When it is pressed, this card changes by itself within about a minute (press "Refresh company details" to check at once). Use the reminder button if the ' + who + ' has not seen it. If it stays pending after the ' + who + ' says it was pressed, tell the owner the interview time.' : 'Send the submitted assessment to the owning ' + who + '. Wait for the company to confirm; correct any reported error in the company system.', action: rank === 3 && askAgain ? { id: 'ask_again', label: 'Remind the ' + who + ' to confirm' } : null },
      { title: 'Check the result design and release once', status: rank === 5 ? 'released' : stopped ? 'stopped' : rank === 4 ? 'next' : 'waiting', text: 'Open the result preview and check the recipient, company and design. Release only when the company allows it. A summary without the design is not a design preview.' },
      { title: 'Check the sending schedule and delivery', status: sent ? 'company reports ' + emailState : scheduled ? 'scheduled, not sent' : emailState === 'failed' || emailState === 'bounced' ? 'needs attention' : 'awaiting company report', text: emailText + ' Released, scheduled, sent and delivered are separate stages. Use the available sending controls below; do not release again to check progress.' }
    ] };
  }
  function workflowOverview() {
    var stages = ['Check details', 'Counselor confirms details', 'Hold the interview', 'Submit assessment', 'Get confirmation', 'Preview and release', 'Track sending'];
    var message = h('p', { class: 'workflow-overview-message', role: 'status' });
    return h('section', { class: 'workflow-overview', 'aria-label': 'Interview workflow overview' },
      h('div', { class: 'workflow-overview-header' },
        h('div', null, h('span', { class: 'workflow-overview-eyebrow', text: 'YOUR DAILY GUIDE' }), h('h2', { text: 'The facilitator\'s interview route' }), h('p', { text: 'Open an interview to see the next step, what is waiting, and which controls are ready.' })),
        h('div', { class: 'workflow-overview-actions' },
          h('button', { class: 'btn', type: 'button', text: 'Choose an interview', onclick: function () {
            var target = document.querySelector('button.ev[data-id]');
            if (!target) { message.textContent = 'Select a day or another calendar view to find an interview.'; return; }
            var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' }); target.focus({ preventScroll: true });
            message.textContent = 'Choose the interview card to open its step-by-step guide. No interview status has changed.';
          } }))),
      h('ol', { class: 'workflow-overview-stages', 'aria-label': 'Seven interview stages' }, stages.map(function (label, index) {
        return h('li', null, h('span', { class: 'workflow-overview-number', 'aria-hidden': 'true', text: ('0' + (index + 1)).slice(-2) }), h('span', { text: label }));
      })), message);
  }
  // owner, 15 Dec: when the release was pressed, how many times, and when the e-mail goes / went
  function relInfo(b) {
    var r = b && b.release_info; if (!r || (!r.requested && !r.released_at)) return null; var fmt = function (t) { return localDate(t) + ' ' + localTime(t) + ' (Dubai)'; };
    var co = b.company; var times = r.requested > 1 ? ' (pressed ' + r.requested + ' times)' : '';
    var mailed = (b.events || []).some(function (e) { return /^result_(email_sent|email_delivered|email_bounced|opened|accepted|rejected)$/.test(e.event); });
    if (r.released_at && !mailed && r.scheduled_for && Date.parse(r.scheduled_for) > Date.now()) return { done: true, pending: false, tone: 'sc-warn', title: 'Released. The client e-mail has NOT gone yet', text: 'It is set to go on ' + fmt(r.scheduled_for) + ', by itself. Released on ' + fmt(r.released_at) + '. Do not release it again.' };
    if (r.released_at) return { done: true, pending: false, tone: mailed ? 'sc-ok' : 'sc-warn', title: mailed ? 'Result released and e-mailed' : 'Released. ' + co + ' has not reported the e-mail sent', text: co + ' reported the release on ' + fmt(r.released_at) + (r.requested ? '. Release was pressed at ' + fmt(r.last_requested_at) + times : '') + '. Do not release it again.' };
    var when = r.scheduled_for ? Date.parse(r.scheduled_for) : 0;
    return { done: false, pending: true, tone: 'sc-warn', title: 'Release already requested', text: 'You pressed Release at ' + fmt(r.last_requested_at) + times + '. ' + (when ? (when > Date.now() ? 'The e-mail is scheduled for ' + fmt(r.scheduled_for) + '.' : 'The e-mail was due at ' + fmt(r.scheduled_for) + '.') : '') + ' ' + co + ' has not yet reported it sent. Press "Refresh company details" to check. Do not press Release again.' };
  }
  // the company says this result e-mail was already sent (for example from its own queue before the Command Center took over): releasing again could send a second e-mail
  function resultReleaseState(b, dr) {
    var who = b.company === 'RGAB' ? 'Counselor' : 'Advisor';
    var info = typeof relInfo === 'function' ? relInfo(b) : null;
    if (dr.seeded) return { ready: false, text: 'Checking ' + who + ' confirmation and release status…' };
    if (info) return { ready: false, text: info.text };
    var ivs = dr.ivScore; if (ivs && ivs.score) { var vv = ivs.video; var tot = vv && vv.approved_at && vv.final_total != null ? vv.final_total : ivs.score.total; if (tot < 75) return { ready: false, text: 'BLOCKED: the score is ' + tot + ' of 100, below the pass mark of 75. A result below 75 is never sent to the client. Get the video CV, score the interview again so it reaches 75 or more, and confirm the new score.' }; }
    if (mailAlreadySent(dr)) return { ready: false, text: b.company + ' already reports the result e-mail sent.' };
    if (b.status !== 'completed') return { ready: false, text: 'The interview must be completed before release.' };
    if (b.assessment_status !== 'approved') return { ready: false, text: 'Waiting for ' + who + ' confirmation.' };
    var auto = autoRelDue(b.id); if (auto && !auto.held) return { ready: false, auto: true, text: 'Automatic. The system releases this result by itself at ' + localTime(auto.due_at) + ' (Dubai). Nothing to click.' };
    var events = b.events || [];
    var waitingAt = 0;
    var answer = null;
    events.forEach(function (event) {
      if (event.event === 'assessment_status' && event.detail && event.detail.to === 'awaiting_advisor') waitingAt = Math.max(waitingAt, Date.parse(event.at) || 0);
      if (event.event === 'advisor_details_confirmed' || event.event === 'advisor_details_correction_requested') answer = event;
    });
    var confirmed = answer && waitingAt && Date.parse(answer.at) > waitingAt && answer.event === 'advisor_details_confirmed';
    return { ready: true, text: confirmed ? 'The ' + who + ' confirmed. You can release the result now.' : 'The assessment is approved. You can review and release the result.' };
  }
  function mailAlreadySent(dr) {
    var s = dr && dr.workspace && dr.workspace.result_email ? String(dr.workspace.result_email.state || '').toLowerCase() : '';
    return ['sent', 'delivered', 'opened', 'accepted', 'rejected'].indexOf(s) >= 0;
  }
  // plain words for an error, always with what to do next
  function friendlyError(x, b) {
    var m = String((x && x.message) || '').trim(); var c = (x && x.code) || ''; var st = x && x.status; var co = b && b.company ? b.company : 'The company';
    var who = b && b.company === 'RGAB' ? 'Counselor' : 'advisor';
    if (/must confirm the client details/i.test(m)) return m + ' What to do: press "Ask the ' + who + ' to confirm the details now" in the steps above and wait for the answer. If the owner already approved this send, ask the owner to record the Super Admin override first.';
    if (/already sent/i.test(m)) return m + ' What to do: use the buttons in the "Result e-mail" box (it can use the corrected e-mail address).';
    if (c === 'outside_hours' || /10:00 AM to 10:00 PM/.test(m)) return m + ' What to do: try again between 10:00 AM and 10:00 PM Dubai time.';
    if (c === 'service_unavailable' || st === 503) return co + ' did not answer in time. What to do: wait one minute, press "Refresh company details", and read the History before pressing the button again (it may have worked). If it happens three times, tell the owner the interview time.';
    if (c === 'not_applicable') return m + ' What to do: do this step in the ' + co + ' Interview Workspace; the request to allow it here has been sent.';
    if (c === 'invalid_transition') return (m || 'This step is not available now.') + ' What to do: press "Refresh company details"; the interview may already be at the next step. Read "Next step" above the buttons.';
    if (c === 'invalid_input' || st === 400) return (m || 'Something in the entry is not valid.') + ' What to do: correct the entry and try again.';
    if (st === 403 || c === 'forbidden' || c === 'access_closed') { var why = String(m || '').trim(); var generic = !why || /^(forbidden|access denied|not allowed|not permitted)\.?$/i.test(why); return (generic ? co + ' refused this step and gave no reason.' : co + ' refused this step: ' + why) + ' Nothing was sent and nothing was changed. Do not press it again. This is what to do: 1) press "Refresh company details" and do only the step shown under "Next step". 2) If no next step is shown, this step is not yours to do now: it waits for the interviewer or the advisor. The refusal is already recorded with the time, so the owner can read the reason.'; }
    if (st === 404 || c === 'not_found') return 'This interview or item was not found. What to do: press "Refresh company details". If it stays missing, tell the owner which interview it is.';
    return (m || 'Something went wrong.') + ' What to do: press "Refresh company details" and try once more. If it fails again, tell the owner what you pressed and the time.';
  }
  function problemsBlock(b, dr, model) {
    var who = b.company === 'RGAB' ? 'Counselor' : 'advisor'; var d = b.details || {}; var list = [];
    if (b.details_unavailable || (!dr.seeded && !b.details && dr.pending <= 0)) list.push(['The details of this client could not be read from ' + b.company + '.', 'Press "Refresh company details". If it fails again, tell the owner the interview time.']);
    if (model.missing.length && dr.pending <= 0) list.push(['Missing in ' + b.company + ': ' + model.missing.join(', ') + '.', 'Ask ' + b.company + ' to complete the record, then press "Refresh company details". Do not guess.']);
    if (model.corrReq && !model.stopped) list.push(['The ' + who + ' asked for a correction of the client details. Unless the details were corrected and a new request sent since, the ' + who + ' sees nothing to confirm.', 'Correct the details in ' + b.company + ', then press "Ask the ' + who + ' to confirm the details now" (step 2).']);
    else if (!model.stopped && !model.detailsConfirmed && !model.detailsWaiting && dr.pending <= 0 && !dr.seeded) list.push(['The ' + who + ' has not confirmed the client details.', 'Ask the ' + who + ' to confirm now (first button in step 2). Do not send the interview to the interviewer before this.']);
    if (d.documents && /missing|none|no/i.test(String(d.documents.cv || ''))) list.push(['The CV is not uploaded.', 'Ask the ' + who + ' to upload the CV before the interview.']);
    Object.keys(dr.loadErrors || {}).forEach(function (k) { list.push([k.charAt(0).toUpperCase() + k.slice(1) + ' could not be checked: ' + dr.loadErrors[k], 'Press "Refresh company details". If it fails again, tell the owner.']); });
    if (b.assessment_status === 'awaiting_advisor' && !model.stopped) list.push(['The ' + who + ' has not confirmed in the ' + b.company + ' portal yet (a verbal "yes" does not count).', 'Ask the ' + who + ' to press Confirm in the portal, or press "Remind the ' + who + ' to confirm" in step 5.']);
    if (b.status === 'confirmed' && b.assessment_status === 'approved') list.push(['This interview has not been held, but its assessment shows "approved". ' + b.company + ' reported it too early (no grades exist).', 'After the interview, enter the grades and check the result before you release. Never release a result without grades. Tell the owner so the company can reset it.']);
    if (mailAlreadySent(dr) && b.assessment_status === 'approved') list.push([b.company + ' says the result e-mail for this interview was ALREADY SENT (' + String((dr.workspace.result_email || {}).label || '') + '), although this card still says approved.', 'Do NOT release or resend. Tell the owner so the company records the release in the Command Center.']);
    if (!list.length) return null;
    return h('div', { class: 'workflow-problems', role: 'alert' }, h('strong', { text: 'Fix this first (' + list.length + ')' }), h('ul', null, list.map(function (p) { return h('li', null, h('span', { text: p[0] + ' ' }), h('strong', { text: 'What to do: ' }), h('span', { text: p[1] })); })));
  }
  function workflowCard(b, dr) {
    var model = workflowModel(b, dr);
    var current = model.steps.findIndex(function (step) { return step.status === 'next'; });
    if (model.missing.length) current = 0;
    if (current < 0) current = model.steps.findIndex(function (step) { return /waiting for|needs attention|scheduled|awaiting company/.test(step.status); });
    if (current < 0) current = model.steps.length - 1;
    var opened = dr.workflowOpen || {}; if (!dr.workflowOpen) opened[current] = true;
    var targets = ['.drawer .kv', '.drawer .kv', '.drawer [data-action="complete_interview"]', '.drawer .gradecard, .drawer [data-action="submit"]', '.drawer [data-action="request_advisor_confirmation"]', '.drawer #preview-btn', '.drawer .workspace'];
    var shortcuts = ['Find client details', 'Find the confirmation status', 'Find interview controls', 'Find assessment controls', 'Find confirmation controls', 'Find result preview', 'Find sending status'];
    function jump(index, message) {
      var target = document.querySelector(targets[index]);
      if (!target) { message.textContent = 'These controls are not available for this interview yet. Follow the recorded status and next-step message below.'; return; }
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      if (!target.disabled && typeof target.focus === 'function') {
        if (!target.hasAttribute('tabindex') && !/BUTTON|INPUT|SELECT|TEXTAREA/.test(target.tagName)) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
      message.textContent = target.disabled ? 'This control is waiting for an earlier step. Read its status before continuing.' : 'The relevant section is highlighted below. This guide has not performed any action.';
    }
    return h('section', { class: 'card interview-workflow workflow-' + b.company, 'aria-label': 'Step-by-step interview workflow' },
      h('div', { class: 'workflow-intro' },
        h('span', { class: 'workflow-eyebrow', text: 'YOUR INTERVIEW ROUTE · ' + b.company }),
        h('h3', { text: 'The facilitator\'s step-by-step workflow' }),
        h('p', { class: 'workflow-current', text: model.stopped ? 'This interview is stopped. Review its recorded status.' : 'Start here: ' + model.steps[current].title }),
        h('p', { class: 'note', text: 'Open a step for guidance. Status comes from the recorded interview and company reports; opening this guide does not complete a step.' })),
      problemsBlock(b, dr, model),
      model.missing.length ? h('p', { class: 'workflow-warning', role: 'status', text: (dr.pending > 0 ? 'Still checking details. ' : 'Details need checking. ') + 'Missing: ' + model.missing.join(', ') + '. Ask ' + b.company + ' to complete its existing source record, then refresh details.' }) : null,
      h('ol', { class: 'workflow-steps' }, model.steps.map(function (step, index) {
        var tone = /needs attention|stopped|failed|bounced/.test(step.status) ? 'attention' : step.status === 'next' ? 'current' : /^(done|released|company reports)/.test(step.status) ? 'recorded' : 'waiting';
        var message = h('p', { class: 'workflow-jump-message', role: 'status' });
        return h('li', { class: 'workflow-step is-' + tone + (index === current ? ' is-guided' : '') },
          h('details', { open: !!opened[index], ontoggle: function (event) { dr.workflowOpen = dr.workflowOpen || opened; dr.workflowOpen[index] = event.target.open; } },
            h('summary', { 'aria-label': 'Step ' + (index + 1) + ': ' + step.title + '. ' + step.status },
              h('span', { class: 'workflow-step-number', 'aria-hidden': 'true', text: ('0' + (index + 1)).slice(-2) }),
              h('span', { class: 'workflow-step-heading' }, h('strong', { text: step.title }), h('span', { class: 'workflow-state', text: step.status })),
              h('span', { class: 'workflow-chevron', 'aria-hidden': 'true', text: '+' })),
            h('div', { class: 'workflow-step-content' }, h('p', { class: 'note', text: step.text }),
              step.action ? h('button', { class: 'btn', type: 'button', 'data-step-action': step.action.id, text: step.action.label, onclick: function () { message.className = 'workflow-jump-message'; message.textContent = 'Asking...'; api('POST', '/ui/api/booking/' + b.id + '/action', { action: step.action.id }).then(function () { message.textContent = 'Done. The ' + (b.company === 'RGAB' ? 'Counselor' : 'advisor') + ' was asked again.'; return openDrawer(b.id); }).catch(function (x) { message.className = 'err'; message.textContent = friendlyError(x, b); }); } }) : null,
              h('button', { class: 'btn secondary workflow-jump', type: 'button', text: shortcuts[index], onclick: function () { jump(index, message); } }), message)));
      })));
  }
  // Session hints bridge drawer refreshes; fresh company workspace readback restores them after reload.
  var pendingActionState = Object.create(null); var pendingActionVersions = Object.create(null);
  function isPendingActionResponse(reply) {
    return !!reply && typeof reply === 'object' && (reply.pending === true || ['move_pending', 'recovery_pending', 'scheduling_pending'].indexOf(reply.code) >= 0 || ['pending', 'recovery_pending'].indexOf(reply.status) >= 0);
  }
  function actionOperationRef(value) { return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value) ? value : ''; }
  function pendingActionKey(booking) { return booking && ['RGOS', 'RGAB'].indexOf(booking.company) >= 0 && actionOperationRef(booking.id) ? booking.company + ':' + booking.id : ''; }
  function pendingActionVersion(booking) { return pendingActionVersions[pendingActionKey(booking)] || 0; }
  function pendingActionFor(booking) { return pendingActionState[pendingActionKey(booking)] || null; }
  function syncPendingAction(booking, workspace, readVersion) {
    var key = pendingActionKey(booking);
    if (!key || !workspace || readVersion !== pendingActionVersion(booking) || !Object.prototype.hasOwnProperty.call(workspace, 'pending_action')) return false;
    var value = workspace.pending_action;
    if (value === null) { var existed = !!pendingActionState[key]; delete pendingActionState[key]; return existed; }
    if (!value || value.kind !== 'reschedule' || ['pending', 'review'].indexOf(value.status) < 0 || !actionOperationRef(value.operation_ref)) return false;
    var previous = JSON.stringify(pendingActionState[key] || null);
    pendingActionState[key] = { kind: 'reschedule', status: value.status, operation_ref: value.operation_ref };
    return previous !== JSON.stringify(pendingActionState[key]);
  }
  function recordCompanyAction(booking, action, reply) {
    if (isPendingActionResponse(reply)) {
      var key = pendingActionKey(booking); var ref = actionOperationRef(reply.operation_ref) || actionOperationRef(reply.move_receipt);
      if (reply.operation_ref && reply.move_receipt && actionOperationRef(reply.operation_ref) !== actionOperationRef(reply.move_receipt)) ref = '';
      if (key) {
        pendingActionVersions[key] = pendingActionVersion(booking) + 1;
        pendingActionState[key] = { kind: action === 'reschedule' || reply.code === 'move_pending' ? 'reschedule' : 'company_action', status: 'pending', operation_ref: ref };
      }
      return true;
    }
    if (reply && reply.ok === false) {
      var error = new Error(reply.code === 'move_operation_closed' ? 'The company closed this reschedule request without confirming a new time. Refresh the current interview before requesting another change.' : 'The company did not confirm this change. Refresh the current interview and check its status before trying again.');
      error.code = reply.code; throw error;
    }
    return false;
  }
  function pendingActionCard(booking) {
    var pending = pendingActionFor(booking); if (!pending) return null;
    var reschedule = pending.kind === 'reschedule';
    return h('div', { class: 'notice pending-action', role: 'status', 'aria-live': 'polite' },
      h('strong', { text: pending.status === 'review' ? 'Company review is required' : reschedule ? 'Reschedule verification is pending' : 'Company verification is pending' }),
      h('p', { text: booking.company + ' has not confirmed this change. ' + (reschedule ? 'The requested new time is not confirmed. ' : '') + 'The interview below remains the last reported current appointment.' }),
      h('p', { text: 'Do not repeat the action, create a replacement, or cancel merely to clear this pending request. Coordinate a genuine cancellation with the assigned advisor/counselor and company Team Leader or Super Admin.' }),
      h('p', { class: 'note', text: pending.operation_ref ? 'Request reference: ' + pending.operation_ref : 'A valid request reference was not supplied. Ask the owning company to check the existing interview.' }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Refresh current interview', onclick: function () { openDrawer(booking.id); } }));
  }

  function workspaceCard(b, dr, msg) {
    var ws = dr.workspace; if (!ws) return null;
    var actions = Array.isArray(ws.actions) ? ws.actions.filter(function (a) { return a.id !== 'mark_not_completed'; }) : []; var mail = ws.result_email;
    if (!actions.length && !mail) return null;
    var sending = actions.filter(function (a) { return /result|email|requeue/.test(a.id); });
    var other = actions.filter(function (a) { return sending.indexOf(a) < 0; });
    return h('div', { class: 'card workspace' }, h('h3', { text: 'Sending schedule and company functions' }),
      mail ? h('div', { class: 'mail-status', role: 'status' }, h('strong', { text: 'Result e-mail: ' + (mail.label || mail.state || 'Awaiting company report') }),
        mail.scheduled_for && !isNaN(Date.parse(mail.scheduled_for)) ? h('p', { text: 'Scheduled for ' + localDate(mail.scheduled_for) + ' at ' + localTime(mail.scheduled_for) + ' Dubai time.' }) : null,
        h('p', { class: 'note', text: 'Release hands the result to ' + b.company + '. A scheduled result has not been sent yet. Check Results sent for the company\'s sending and delivery reports.' })) : null,
      !sending.length ? h('p', { class: 'note', text: b.company + ' is not offering a change to the sending schedule for this interview and account right now.' }) : h('h4', { text: 'Sending controls' }),
      (typeof state !== 'undefined' && state.user && canSendNow('RGOS') && b.company === 'RGOS' && mail && mail.scheduled_for && Date.parse(mail.scheduled_for) > Date.now() - 600000 && !/sent|deliver|bounce/i.test(String(mail.state || ''))) ? h('div', { class: 'actions' }, h('button', { class: 'btn bigbtn', type: 'button', id: 'send-queued-now', text: 'Send the e-mail now (Super Admin)', onclick: function (ev) {
        if (!window.confirm('Send the result e-mail to the client now? It goes once, to the address already on file.')) return; var bt = ev.currentTarget; bt.disabled = true; msg.className = 'note'; msg.textContent = 'Sending now...';
        var rsn = sendNowReason(); if (rsn === null) { bt.disabled = false; msg.className = 'err'; msg.textContent = 'Write why it must be sent now (at least 5 letters), then try again.'; return; }
        api('POST', '/ui/api/booking/' + b.id + '/release', { send_now: true, reason: rsn || undefined }).then(function () { msg.className = 'ok'; msg.textContent = 'Done: the company moved the e-mail to now. It is reported as sent here when the company confirms.'; return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (x) { bt.disabled = false; msg.className = 'err'; msg.textContent = friendlyError(x, b); });
      } })) : null,
      h('div', { class: 'actions' }, sending.concat(other).map(function (a) {
        return h('button', { class: 'btn secondary', type: 'button', 'data-ws': a.id, text: a.label, disabled: a.id === 'reschedule' && !!pendingActionFor(b), onclick: function () {
          if (a.id === 'reschedule' && pendingActionFor(b)) return;
          (a.id === 'score_amend' && dr.workspace && dr.workspace.score_amend_grading ? amendDialog(b, a, dr.workspace.score_amend_grading) : askDialog({ title: a.label, text: a.confirm || '', kind: a.kind, choices: a.choices, reasonLabel: a.reason_label, bookingId: b.id })).then(function (params) {
            if (!params) return; msg.className = 'err'; msg.textContent = '';
            return api('POST', '/ui/api/booking/' + b.id + '/action', { action: a.id, params: params }).then(function (reply) { if (recordCompanyAction(b, a.id, reply)) softRender(); return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (x) { msg.className = 'err'; msg.textContent = friendlyError(x, b); });
          });
        } });
      })));
  }
  function listsTab(name) {
    var data = state.tabData['list_' + name]; var title = name === 'offers' ? 'Offer follow-up' : 'Advisor confirmations';
    var bar = h('div', { class: 'toolbar' }, companyFilter(), h('button', { class: 'btn secondary', type: 'button', text: 'Refresh', onclick: function () { refreshTab(); } }));
    if (!data) return h('div', null, bar, h('p', { class: 'note', text: 'Loading...' }));
    var msg = h('p', { class: 'err', id: 'listmsg' });
    var who = function (sec) { return sec.company === 'RGAB' ? 'counselor' : 'advisor'; };
    var help = name === 'offers' ? h('div', { class: 'confnote' }, h('strong', { text: 'What this page is: ' }), h('span', { text: 'job offers that the companies are following up with clients. A row with buttons needs you; a row without buttons is finished or waiting on someone else.' })) :
      h('div', { class: 'confnote' }, h('strong', { text: 'What this page is: ' }), h('span', { text: 'before an interview, the advisor (RGOS) or immigration counselor (RGAB) must confirm the client\'s details are right. Yellow box = you must act. Green box = already done, nothing to do.' }),
        h('ul', { class: 'legend' },
          h('li', null, h('b', { text: 'Confirmed: ' }), 'the ' + 'advisor or counselor checked the details. Done.'),
          h('li', null, h('b', { text: 'Waiting for the advisor/counselor: ' }), 'we asked, no answer yet. If the interview time is near or already past, press "Ask again" or change the person.'),
          h('li', null, h('b', { text: 'Details changed: ' }), 'the client\'s details were edited after the confirmation, so it must be confirmed again.'),
          h('li', null, h('b', { text: 'Ask again: ' }), 'sends the request again to the same person.'), h('li', null, h('b', { text: 'Cancel request: ' }), 'withdraws the request; nothing more is asked.'),
          h('li', null, h('b', { text: 'Change advisor/counselor: ' }), 'sends the request to someone else.'), h('li', null, h('b', { text: 'Return to advisor/counselor: ' }), 'gives the booking back to the person who made it, to fix.')));
    return h('div', null, bar, help, msg, data.sections.map(function (sec) {
      var head = h('h2', null, companyBadge(sec.company), ' ' + (sec.title || title) + ' (' + sec.company + ')');
      if (sec.error) return h('div', { class: 'card' }, head, h('p', { class: 'note', text: sec.code === 'outside_hours' ? sec.company + ' shows this list to you only from 10:00 AM to 10:00 PM Dubai time.' : sec.error === 'unavailable' ? sec.company + ' did not answer just now, so this list is not shown. Press Refresh above in a minute. If it still does not show, tell the owner.' : sec.error === 'forbidden' ? sec.company + ' did not allow this list for your account. Tell the owner.' : sec.error === 'no_identity' ? 'Your ' + sec.company + ' account is not linked yet. Tell the owner.' : sec.company + ' has not switched this on yet.' }));
      // owner, 15 Dec: what needs an answer first; what is already done is folded away
      var need = sec.rows.filter(function (r) { return r.actions && r.actions.length; }); var done = sec.rows.filter(function (r) { return !(r.actions && r.actions.length); });
      var key = name + sec.company; var open = !!(state.listDone || {})[key];
      function table(rows, withActions) {
        return h('div', { class: 'scroll-x' }, h('table', null, h('thead', null, h('tr', null, sec.columns.map(function (c) { return h('th', { text: c.label }); }).concat(withActions ? [h('th', { text: 'What to do' })] : []))),
          h('tbody', null, rows.map(function (r) {
            var cells = sec.columns.map(function (c) { return h('td', { text: r.cells[c.id] || '' }); });
            if (withActions) cells.push(h('td', null, r.actions.map(function (a) {
              return h('button', { class: 'btn secondary', type: 'button', text: a.label, onclick: function () {
                askDialog({ title: a.label, text: a.confirm || '', kind: a.kind, choices: a.choices, reasonLabel: a.reason_label }).then(function (params) {
                  if (!params) return; msg.textContent = '';
                  return api('POST', '/ui/api/lists/' + name + '/action', { company: sec.company, row_id: r.id, action: a.id, params: params }).then(function () { return refreshTab(); }).catch(function (x) { msg.textContent = x.message; });
                });
              } });
            })));
            return h('tr', null, cells);
          }))));
      }
      return h('div', { class: 'card' }, head, sec.note ? h('p', { class: 'note', text: sec.note }) : null,
        h('div', { class: 'listsum' }, h('span', { class: 'sctile ' + (need.length ? 'sc-warn' : 'sc-ok') }, h('span', { class: 'num', text: String(need.length) }), h('span', { class: 'lbl', text: need.length ? 'need you to act' : 'nothing needs you' })),
          h('span', { class: 'sctile sc-ok' }, h('span', { class: 'num', text: String(done.length) }), h('span', { class: 'lbl', text: 'already done' }))),
        need.length ? h('div', { class: 'scsec sc-warn' }, h('h3', { text: 'Needs you now' }), table(need, true)) : h('p', { class: 'note', text: 'Nothing waiting for you here.' }),
        done.length ? h('button', { class: 'btn secondary', type: 'button', text: open ? 'Hide the ' + done.length + ' already done' : 'Show the ' + done.length + ' already done', onclick: function () { state.listDone = state.listDone || {}; state.listDone[key] = !open; renderMain(); } }) : null,
        done.length && open ? h('div', { class: 'scsec sc-ok' }, h('h3', { text: 'Already done (nothing to do)' }), table(done, false)) : null);
    }));
  }
  // a gated (mandatory) notice covers the screen until the person presses "Got it"
  function gateOverlay() {
    if (state.user && state.user.taken_over_by) return null;   // the person reads and acknowledges their own notices
    var gateRole = state.user && (state.user.role === 'facilitator' || state.user.role === 'interviewer' || (state.user.role === 'approver' && !state.gateSnoozed));   // owners see the same centred memo; "Read later" lets them reach the emergency controls first
    var pending = gateRole ? (state.notices || []).filter(function (x) { return x.active && x.mandatory && !x.acked; }) : [];
    var n = pending[0]; document.body.classList.toggle('gated', !!n); if (!n) return null;
    var reached = false, sending = false, initialized = false, disposed = false, reviewingAll = false;
    var lastHeight = 0, lastWidth = 0, resizeObserver, removalObserver;
    var message = h('p', { class: 'notice-b', text: n.body });
    var content = h('div', null, message);
    var scroller = h('div', { class: 'notice-scroll', tabindex: '0', id: 'gate-text', role: 'region', 'aria-label': 'Notice message. Scroll here to read to the end.' }, content);
    var hint = h('p', { class: 'note', id: 'gate-hint', role: 'status', 'aria-live': 'polite', text: 'Read the message below. Scroll inside the message to reach the end.' });
    var error = h('p', { class: 'err gate-error', role: 'alert' });
    var ok = h('button', { class: 'btn', type: 'button', id: 'gate-ok', text: 'I acknowledge', disabled: true, onclick: function () {
      el.__check(); if (!reached || sending || disposed) return;
      sending = true; error.textContent = ''; el.__check();
      var batch = reviewingAll ? pending : [n];
      var requests = batch.reduce(function (previous, notice) {
        return previous.then(function () {
          if (notice.acked) return;
          return api('POST', '/ui/api/notices/' + notice.id + '/ack', { read_to_end: true }).then(function () {
            notice.acked = true;
            (state.notices || []).forEach(function (current) { if (current.id === notice.id) current.acked = true; });
          });
        });
      }, Promise.resolve());
      requests.then(function () { return loadNotices(); }).then(function () { renderMain(); }).catch(function (failure) {
        if (!el.isConnected) return;
        sending = false;
        error.textContent = (failure.message || 'Acknowledgement could not be verified.') + ' Select the button again to retry any remaining notices.';
        el.__check();
      });
    } });
    var review = pending.length > 1 ? h('button', { class: 'btn secondary', type: 'button', text: 'Review all ' + pending.length + ' notices', onclick: function () {
      if (sending) return;
      reviewingAll = !reviewingAll;
      reached = false;
      if (reviewingAll) {
        content.replaceChildren.apply(content, pending.map(function (notice) {
          return h('section', null, h('h3', { text: notice.title }),
            h('p', { class: 'note', text: 'From ' + (notice.from || notice.company || 'the owner') + ', ' + localDate(notice.created_at) + ' ' + localTime(notice.created_at) }),
            h('p', { class: 'notice-b', text: notice.body }));
        }));
      } else {
        content.replaceChildren(message);
      }
      scroller.scrollTop = 0;
      scroller.setAttribute('aria-label', reviewingAll ? 'All required notices. Scroll here to read to the end.' : 'Notice message. Scroll here to read to the end.');
      review.textContent = reviewingAll ? 'Review one notice' : 'Review all ' + pending.length + ' notices';
      ok.textContent = reviewingAll ? 'Acknowledge all' : 'I acknowledge';
      if (company) {
        company.hidden = reviewingAll;
        company.classList.toggle('gate-company', !reviewingAll);
      }
      title.textContent = reviewingAll ? 'Review all required notices' : n.title;
      description.textContent = reviewingAll ? 'Read all the notices below. Your acknowledgement is recorded separately for each notice.' : singleDescription;
      error.textContent = '';
      focusMessage();
      el.__check();
    } }) : null;
    var later = state.user.role === 'approver' ? h('button', { class: 'btn secondary', type: 'button', id: 'gate-later', text: 'Read later', onclick: function () { state.gateSnoozed = true; updateNoticesUi(); } }) : null;
    var singleDescription = 'From ' + (n.from || 'the owner') + ', ' + localDate(n.created_at) + ' ' + localTime(n.created_at) + '. Read this notice before continuing. Your explicit acknowledgement is recorded with the date and time.';
    var title = h('h2', { id: 'gate-title', text: n.title });
    var description = h('p', { class: 'note', id: 'gate-description', text: singleDescription });
    var company = n.company && !limited() ? h('div', { class: 'gate-company' }, companyBadge(n.company), h('span', { class: 'note', text: ' Notice from ' + n.company })) : null;
    var header = h('header', { class: 'gate-header' }, h('div', { class: 'gate-eyebrow', text: 'Required notice' + (pending.length > 1 ? ' | ' + pending.length + ' awaiting acknowledgement' : '') }),
      company, title, description);
    var el = h('div', { class: 'gate', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'gate-title', 'aria-describedby': 'gate-description gate-hint', 'data-id': n.id },
      h('section', { class: 'gate-box', tabindex: '-1' }, header, scroller, h('footer', { class: 'gate-footer' }, hint, error, review, later, ok)));
    function focusMessage() { if (el.isConnected) scroller.focus({ preventScroll: true }); }
    function keydown(event) {
      if (!el.isConnected) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); return; }
      if (event.key !== 'Tab') return;
      var targets = Array.prototype.slice.call(el.querySelectorAll('a[href], button:not([disabled]), [tabindex="0"]')).filter(function (node) { return node.getClientRects().length; });
      var first = targets[0], last = targets[targets.length - 1];
      if (!first) { event.preventDefault(); focusMessage(); return; }
      if (!el.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus({ preventScroll: true });
      }
    }
    function focusin(event) { if (el.isConnected && !el.contains(event.target)) focusMessage(); }
    function fontsLoading() { reached = false; el.__check(); }
    function dispose() {
      if (disposed) return; disposed = true;
      if (resizeObserver) resizeObserver.disconnect(); if (removalObserver) removalObserver.disconnect();
      window.removeEventListener('resize', el.__check); document.removeEventListener('keydown', keydown, true); document.removeEventListener('focusin', focusin, true);
      if (document.fonts && document.fonts.removeEventListener) { document.fonts.removeEventListener('loadingdone', el.__check); document.fonts.removeEventListener('loading', fontsLoading); }
      if (!document.querySelector('.gate')) {
        document.body.classList.remove('gated'); var previous = document.body.__picGateReturnFocus; delete document.body.__picGateReturnFocus;
        if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
        else { var main = document.getElementById('main'); if (main) { main.setAttribute('tabindex', '-1'); main.focus({ preventScroll: true }); } }
      }
    }
    el.__check = function () {
      if (disposed || !el.isConnected) return;
      if (!initialized) {
        initialized = true;
        if (!document.body.__picGateReturnFocus) document.body.__picGateReturnFocus = document.activeElement;
        document.addEventListener('keydown', keydown, true); document.addEventListener('focusin', focusin, true); window.addEventListener('resize', el.__check);
        if (typeof ResizeObserver === 'function') { resizeObserver = new ResizeObserver(el.__check); resizeObserver.observe(scroller); resizeObserver.observe(content); }
        removalObserver = new MutationObserver(function () { if (!el.isConnected) dispose(); }); removalObserver.observe(document.body, { childList: true });
        if (document.fonts) { document.fonts.ready.then(function () { if (!disposed) el.__check(); }); if (document.fonts.addEventListener) { document.fonts.addEventListener('loadingdone', el.__check); document.fonts.addEventListener('loading', fontsLoading); } }
        focusMessage();
      }
      var remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if ((lastHeight !== scroller.scrollHeight || lastWidth !== scroller.clientWidth) && remaining > 2) reached = false;
      lastHeight = scroller.scrollHeight; lastWidth = scroller.clientWidth;
      if (scroller.clientHeight > 0 && remaining <= 2 && (!document.fonts || document.fonts.status !== 'loading')) reached = true;
      ok.disabled = sending || !reached;
      if (review) review.disabled = sending;
      if (later) later.disabled = sending;
      hint.textContent = sending ? 'Saving your acknowledgement...' : reached ? 'Select "' + ok.textContent + '" to continue.' : 'Scroll to the end to enable "' + ok.textContent + '".';
    };
    scroller.addEventListener('scroll', el.__check, { passive: true });
    return el;
  }
  // ------------------------------------------------------------ availability
  function availabilityTab() {
    var a = state.tabData.avail || { unavailability: [], recurring: [] };
    var msg = h('p', { class: 'err', id: 'availmsg' });
    var kind = h('select', { id: 'lv-kind', 'aria-label': 'Type' }, ['leave', 'holiday', 'break', 'temporary'].map(function (k) { return h('option', { value: k, text: k }); }));
    var s = h('input', { type: 'datetime-local', id: 'lv-start', 'aria-label': 'From (Dubai time)' }); var e = h('input', { type: 'datetime-local', id: 'lv-end', 'aria-label': 'Until (Dubai time)' });
    var reason = h('input', { type: 'text', id: 'lv-reason', placeholder: 'Reason (optional)', maxlength: '200', 'aria-label': 'Reason' });
    var recWd = h('input', { type: 'text', id: 'rb-days', value: '0,1,2,3,4,5,6', 'aria-label': 'Weekdays 0=Sun' });
    var recS = h('input', { type: 'time', id: 'rb-start', value: '14:00' }); var recE = h('input', { type: 'time', id: 'rb-end', value: '15:00' }); var recL = h('input', { type: 'text', id: 'rb-label', value: 'Break', maxlength: '80' });
    return h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', { text: 'Leave, holidays and temporary unavailability' }),
        h('p', { class: 'note', text: 'Times are Dubai time. Time that already has a booked interview cannot be blocked; cancel or move the interview first.' }),
        h('div', { class: 'field' }, h('label', { text: 'Type' }), kind), h('div', { class: 'field' }, h('label', { text: 'From' }), s), h('div', { class: 'field' }, h('label', { text: 'Until' }), e), h('div', { class: 'field' }, h('label', { text: 'Reason' }), reason),
        h('button', { class: 'btn', type: 'button', text: 'Add unavailable period', onclick: function () {
          if (!s.value || !e.value) { msg.textContent = 'Choose from and until.'; return; }
          api('POST', '/ui/api/availability', { start: s.value + ':00+04:00', end: e.value + ':00+04:00', kind: kind.value, reason: reason.value }).then(function () { return refreshTab(); }).catch(function (x) { msg.textContent = x.code === 'conflicts_with_bookings' ? 'Blocked: interviews are already booked in that period.' : x.message; });
        } }), msg,
        h('table', null, h('thead', null, h('tr', null, ['Type', 'From', 'Until', 'Reason', ''].map(function (x) { return h('th', { text: x }); }))),
          h('tbody', null, a.unavailability.map(function (u) {
            return h('tr', null, h('td', { text: u.kind }), h('td', { text: localDate(u.start) + ' ' + localTime(u.start) }), h('td', { text: localDate(u.end) + ' ' + localTime(u.end) }), h('td', { text: u.reason || '' }),
              h('td', null, h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { api('DELETE', '/ui/api/availability/' + u.id).then(refreshTab); } })));
          })))),
      h('div', { class: 'card' }, h('h2', { text: 'Recurring daily breaks' }),
        h('table', null, h('thead', null, h('tr', null, ['Label', 'Days', 'Time', ''].map(function (x) { return h('th', { text: x }); }))),
          h('tbody', null, a.recurring.map(function (b) {
            return h('tr', null, h('td', { text: b.label }), h('td', { text: b.weekdays.map(function (d) { return DOW[d]; }).join(' ') }), h('td', { text: b.start + '-' + b.end }),
              h('td', null, h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { api('DELETE', '/ui/api/recurring-break/' + b.id).then(refreshTab).catch(function (x) { msg.textContent = x.message; }); } })));
          }))),
        h('h3', { text: 'Add a recurring break' }),
        h('div', { class: 'field' }, h('label', { text: 'Weekdays (0 = Sunday ... 6 = Saturday, comma separated)' }), recWd),
        h('div', { class: 'field' }, h('label', { text: 'From' }), recS), h('div', { class: 'field' }, h('label', { text: 'Until' }), recE), h('div', { class: 'field' }, h('label', { text: 'Label' }), recL),
        h('button', { class: 'btn', type: 'button', text: 'Add recurring break', onclick: function () {
          var days = recWd.value.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x >= 0 && x <= 6; });
          api('POST', '/ui/api/recurring-break', { label: recL.value, weekdays: days, start: recS.value, end: recE.value }).then(refreshTab).catch(function (x) { msg.textContent = x.code === 'conflicts_with_bookings' ? 'Blocked: interviews are already booked in that window.' : x.message; });
        } })),
      scheduleCard(),
      extraCard(),
      profilesCard());
  }
  function scheduleCard() {
    var rows = (state.tabData.schedule || { items: [] }).items; var isAppr = state.user && state.user.role === 'approver'; var msg = h('p', { class: 'err', id: 'schedmsg' });
    var cur = rows[0] || { weekdays: [0, 1, 2, 3, 4, 5, 6], first_start: '10:00', last_start: '20:00' };
    var days = h('input', { type: 'text', id: 'sc-days', value: cur.weekdays.join(','), 'aria-label': 'Weekdays 0=Sunday' });
    var f = h('input', { type: 'time', id: 'sc-first', value: cur.first_start }); var l = h('input', { type: 'time', id: 'sc-last', value: cur.last_start });
    return h('div', { class: 'card' }, h('h2', { text: 'Working schedule of the facilitator' }),
      h('p', { class: 'note', text: 'Applies to both companies and takes priority over company hours: a time must be inside both. Daily breaks and leave are set above. Existing appointments are never changed by editing the schedule.' }),
      rows.length ? h('p', null, 'Days ' + cur.weekdays.map(function (d) { return DOW[d]; }).join(' ') + ', first start ' + cur.first_start + ', last start ' + cur.last_start + ' (Dubai time)') : h('p', { class: 'note', text: 'No schedule set.' }),
      isAppr ? h('div', null, h('div', { class: 'field' }, h('label', { text: 'Weekdays (0 = Sunday ... 6 = Saturday)' }), days), h('div', { class: 'field' }, h('label', { text: 'First start' }), f), h('div', { class: 'field' }, h('label', { text: 'Last start' }), l),
        h('button', { class: 'btn', type: 'button', id: 'sc-save', text: 'Save schedule', onclick: function () {
          var d = days.value.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x >= 0 && x <= 6; });
          api('PUT', '/ui/api/schedule', { weekdays: d, first_start: f.value, last_start: l.value }).then(function (r) { msg.className = 'ok'; msg.textContent = r.existing_outside ? 'Saved. ' + r.existing_outside + ' existing appointment(s) are outside the new schedule and were left untouched.' : 'Saved.'; return refreshTab(); }).catch(function (x) { msg.className = 'err'; msg.textContent = x.message; });
        } }), msg) : h('p', { class: 'note', text: 'Only an approver can change the schedule.' }));
  }
  function extraCard() {
    var items = (state.tabData.extra || { items: [] }).items; var isAppr = state.user && state.user.role === 'approver'; var msg = h('p', { class: 'err', id: 'extramsg' });
    var comp = h('select', { id: 'ex-company', 'aria-label': 'Company' }, [['', 'Both companies'], ['RGOS', 'RGOS only'], ['RGAB', 'RGAB only']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var s = h('input', { type: 'datetime-local', id: 'ex-start', 'aria-label': 'From (Dubai time)' }); var e = h('input', { type: 'datetime-local', id: 'ex-end', 'aria-label': 'Until (Dubai time)' }); var r = h('input', { type: 'text', id: 'ex-reason', placeholder: 'Reason', maxlength: '200', 'aria-label': 'Reason' });
    return h('div', { class: 'card' }, h('h2', { text: 'Extra availability outside company hours' }),
      h('p', { class: 'note', text: 'Only an approver can open time outside the normal hours of a company. It never overrides breaks, leave, the slot grid or an existing booking.' }),
      items.length ? h('table', null, h('thead', null, h('tr', null, ['Company', 'From', 'Until', 'Reason', ''].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, items.map(function (i) {
        return h('tr', null, h('td', { text: i.company || 'Both' }), h('td', { text: localDate(i.start) + ' ' + localTime(i.start) }), h('td', { text: localDate(i.end) + ' ' + localTime(i.end) }), h('td', { text: i.reason || '' }),
          h('td', null, isAppr ? h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { api('DELETE', '/ui/api/extra-availability/' + i.id).then(refreshTab).catch(function (x) { msg.textContent = x.code === 'conflicts_with_bookings' ? 'Blocked: interviews are booked in that time. Cancel or move them first.' : x.message; }); } }) : null));
      }))) : h('p', { class: 'note', text: 'None.' }),
      isAppr ? h('div', null, h('div', { class: 'field' }, comp), h('div', { class: 'field' }, s), h('div', { class: 'field' }, e), h('div', { class: 'field' }, r),
        h('button', { class: 'btn', type: 'button', id: 'ex-add', text: 'Add extra availability', onclick: function () {
          if (!s.value || !e.value) { msg.textContent = 'Choose from and until.'; return; }
          api('POST', '/ui/api/extra-availability', { company: comp.value, start: s.value + ':00+04:00', end: e.value + ':00+04:00', reason: r.value }).then(refreshTab).catch(function (x) { msg.textContent = x.message; });
        } }), msg) : h('p', { class: 'note', text: 'Read-only for your role.' }));
  }
  function daysLabel(ws) {   // 0 = Sunday ... 6 = Saturday; shown Monday first, as a range when the days run on
    var o = (ws || []).map(function (d) { return (d + 6) % 7; }).sort(function (x, y) { return x - y; }); if (!o.length) return '-';
    var names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; if (o.length === 7) return 'Every day';
    var run = o.every(function (v, i) { return i === 0 || v === o[i - 1] + 1; });
    return run && o.length > 2 ? names[o[0]] + ' - ' + names[o[o.length - 1]] : o.map(function (v) { return names[v]; }).join(', ');
  }
  function profilesCard() {
    var p = (state.tabData.profiles || {}).items || [];
    return h('div', { class: 'card wide-card' }, h('h2', { text: 'Company booking hours' }),
      h('table', null, h('thead', null, h('tr', null, ['Company', 'Slot', 'First start', 'Last start', 'Company break', 'Days'].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, p.map(function (c) { return h('tr', null, h('td', null, companyBadge(c.company)), h('td', { text: c.slot_minutes + ' min' }), h('td', { text: c.first_start }), h('td', { text: c.last_start }), h('td', { text: c.break_start ? c.break_start + ' - ' + c.break_end : 'none' }), h('td', { text: daysLabel(c.weekdays) })); }))),
      h('p', { class: 'note', text: window.PIC_ENV === 'live' ? 'Each company supplies its own hours. Interviews can only be booked inside them.' : 'Development seed values. Each company supplies its own hours; the core never assumes shared hours.' }));
  }

  // ------------------------------------------------------------ management
  function managementTab() {
    var c = state.controls || {}; var d = state.tabData;
    var msg = h('p', { class: 'err', id: 'mgmtmsg' });
    var reason = h('input', { type: 'text', id: 'fz-reason', placeholder: 'Reason (required)', maxlength: '200', 'aria-label': 'Reason' });
    var frozen = c.bookings_enabled === false || c.releases_enabled === false;
    var controls = h('div', { class: 'card' }, h('h2', { text: 'Emergency controls' }),
      h('p', null, 'New bookings: ', chip(c.bookings_enabled === false ? 'FROZEN' : 'enabled', c.bookings_enabled === false ? 'bad' : 'ok'), ' Result releases: ', chip(c.releases_enabled === false ? 'FROZEN' : 'enabled', c.releases_enabled === false ? 'bad' : 'ok')),
      h('p', { class: 'note', text: 'Freezing never deletes or changes existing appointments. Cancel, no-show and completed updates keep working.' }),
      h('div', { class: 'field' }, reason),
      h('div', { class: 'actions' },
        h('button', { class: 'btn danger', type: 'button', id: 'freeze-btn', text: 'Freeze new bookings and releases', onclick: function () { api('POST', '/ui/api/controls/freeze', { bookings: true, releases: true, reason: reason.value }).then(refreshAll).catch(function (x) { msg.textContent = x.message; }); } }),
        frozen ? h('button', { class: 'btn secondary', type: 'button', id: 'enable-req-btn', text: 'Request to re-enable (the owner approves)', onclick: function () { api('POST', '/ui/api/controls/enable-request', { reason: reason.value || 'Resume normal operation' }).then(refreshAll).catch(function (x) { msg.textContent = x.message; }); } }) : null),
      (c.pending_enable || []).map(function (p) { return h('div', null, 'Pending re-enable request (' + p.approvals + '/2 approvals): ' + p.reason + ' ', h('button', { class: 'btn', type: 'button', text: 'Approve', onclick: function () { api('POST', '/ui/api/controls/enable-approve/' + p.id).then(refreshAll).catch(function (x) { msg.textContent = x.code === 'second_approver_required' ? 'A different approver must approve.' : x.message; }); } })); }), msg);
    var inc = (d.incidents || { items: [] }).items;
    var incidents = h('div', { class: 'card' }, h('h2', { text: 'Incidents (' + inc.filter(function (i) { return i.status === 'open'; }).length + ' open)' }),
      inc.length ? h('table', null, h('thead', null, h('tr', null, ['When', 'Kind', 'Company', 'Status', ''].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, inc.slice(0, 30).map(function (i) {
        return h('tr', null, h('td', { text: localDate(i.at) + ' ' + localTime(i.at) }), h('td', { text: i.kind }), h('td', { text: i.company || '-' }), h('td', { text: i.status }),
          h('td', null, i.status === 'open' ? h('button', { class: 'btn secondary', type: 'button', text: 'Mark reviewed', onclick: function () { api('POST', '/ui/api/incidents/' + i.id + '/review', { note: 'Reviewed by approver' }).then(refreshTab); } }) : null));
      }))) : h('p', { class: 'note', text: 'No incidents.' }));
    var rep = (d.report || { rows: [] }).rows;
    var report = h('div', { class: 'card' }, h('h2', { text: 'Management report (last 30 days to next 60 days)' }),
      rep.length ? h('table', null, h('thead', null, h('tr', null, ['Company', 'Interview', 'Assessment', 'Count'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, rep.map(function (r) { return h('tr', null, h('td', null, companyBadge(r.company)), h('td', { text: statusLabel(r.status) }), h('td', { text: ASSESS[r.assessment_status] }), h('td', { text: String(r.count) })); }))) : h('p', { class: 'note', text: 'No data.' }));
    var aud = (d.audit || { items: [] }).items;
    var AUDIT_LABEL = { login: 'Signed in', login_failed: 'Sign-in refused (wrong password or code)', logout: 'Signed out', release_requested: 'Result release requested', interview_action: 'Interview action',
      result_history_import: 'Company loaded earlier results', notice_posted: 'Posted a notice', notice_acknowledged: 'Pressed "Got it" on a notice', notice_removed: 'Removed a notice', export: 'Downloaded a report', document_list: 'Looked at the list of client documents', document_view: 'Opened a client document', document_download: 'Downloaded a client document', emergency_freeze: 'Emergency stop switched on', freeze: 'Emergency stop switched on', enable_requested: 'Asked to switch bookings back on', enable_approved: 'Bookings switched back on',
      link_requested: 'Account link requested', link_approved: 'Account link approved', link_revoked: 'Account link removed', incident_reviewed: 'Incident reviewed' };
    function auditWhat(a) { return AUDIT_LABEL[a.action] || (a.action.charAt(0).toUpperCase() + a.action.slice(1).replace(/_/g, ' ')); }
    function auditDetail(a) {
      var x = a.detail || {}; var out = [];
      if (x.via) out.push('with the ' + x.via + ' account');
      if (typeof x.inserted === 'number') out.push(x.inserted + ' new, ' + x.updated + ' corrected' + (x.company ? ' (' + x.company + ')' : ''));
      if (x.action) out.push(String(x.action).replace(/_/g, ' '));
      if (x.locked) out.push('account locked');
      if (x.reason) out.push('reason: ' + x.reason);
      return out.join('; ');
    }
    var audit = h('div', { class: 'card scroll-x' }, h('h2', { text: 'Audit history' }), aud.length ? h('table', null, h('thead', null, h('tr', null, ['When', 'Who', 'What happened', 'Details'].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, aud.slice(0, 40).map(function (a) {
      return h('tr', null, h('td', { text: localDate(a.at) + ' ' + localTime(a.at) }), h('td', { text: a.actor_name || 'Unknown' }), h('td', { text: auditWhat(a) }), h('td', { text: [auditDetail(a), a.target ? 'ref ' + String(a.target).slice(0, 8) : ''].filter(Boolean).join(' - ') }));
    }))) : h('p', { class: 'note', text: 'Nothing recorded yet.' }));
    var testCard = state.user && state.user.role === 'approver' ? h('div', { class: 'card' }, h('h2', { text: 'Test records' }),
      h('p', { class: 'note', text: 'The QA employee and the QA client are hidden from every screen, for everyone. Switch this on only when you are testing: the test records then appear (marked) for you until you switch it off or sign out.' }),
      h('label', null, h('input', { type: 'checkbox', id: 'show-test', checked: !!state.showTest, onchange: function (e) { state.showTest = e.target.checked; calCache = []; resCache = {}; refreshAll(); } }), ' Show test records (owners only)')) : null;
    var rep = state.tabData.reporting; var ago = function (iso) { if (!iso) return 'never'; var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
    var reportCard = rep && state.user && state.user.role === 'approver' ? h('div', { class: 'card' }, h('h2', { text: 'Company reporting (real time)' }),
      h('p', { class: 'note', text: 'Each company must report what happens to a result (sent, delivered, opened, accepted) within minutes, and keep its staff list current. The ranking is only as exact as these reports.' }),
      rep.companies.map(function (c) {
        var issues = []; if (c.unreported_sent > 0) issues.push(c.unreported_sent + ' released result' + (c.unreported_sent === 1 ? '' : 's') + ' never reported as sent'); if (c.late_events_7d > 0) issues.push(c.late_events_7d + ' report' + (c.late_events_7d === 1 ? '' : 's') + ' came more than 10 minutes late (longest ' + c.max_lag_min_7d + ' min)'); if (c.outbox_pending_15m > 0) issues.push(c.outbox_pending_15m + ' update' + (c.outbox_pending_15m === 1 ? '' : 's') + ' waiting to be picked up for more than 15 minutes'); if (!c.roster || !c.roster.offered) issues.push('no staff list yet, so new or deactivated staff are not reflected in the ranking');
        return h('div', { class: 'card' }, h('div', null, companyBadge(c.company), ' ', chip(issues.length ? 'Needs attention' : 'Reporting well', issues.length ? 'warn' : 'ok')),
          h('p', { class: 'note', text: 'Results released in the last 14 days: ' + c.releases_14d + '. Reports received in the last 7 days: ' + c.events_7d + '. Last report: ' + ago(c.last_event_at) + '. Last full results record: ' + ago(c.last_history_at) + '. Staff list: ' + (c.roster && c.roster.offered ? c.roster.count + ' active people' : 'not offered') + '.' }),
          issues.length ? h('ul', null, issues.map(function (t) { return h('li', { text: t }); })) : h('p', { text: 'Nothing is missing.' }));
      })) : null;
    return h('div', null, controls, reportCard, testCard, h('div', { class: 'grid2' }, incidents, report), noticesCard(), audit);
  }

  // Refused bookings: a client who already has an interview in the other company (or twice in one company). Only the facilitator and the owner roles see this; the companies never receive these details (D-51).
  // D-59: requests to book a client the system refuses (the client belongs to another advisor, counselor or company); Aira (facilitator) or the Super Admin decides
  function exceptionRequesterLabel(row) {
    var name = typeof row.requested_by_name === 'string' ? row.requested_by_name.trim() : '';
    return name && name !== row.requested_by && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(name) ? name : 'Requester name unavailable';
  }
  function exceptionsTab() {
    var data = state.tabData.exceptions || { items: [], pending: 0 }; var rows = Array.isArray(data.items) ? data.items : [];
    var statusText = { pending: 'Waiting for a decision', approved: 'Approved', refused: 'Refused', revoked: 'Stopped', expired: 'Ended' };
    var msg = h('p', { class: 'note', role: 'status' });
    function dubai(t) { return t ? new Date(Date.parse(t) + 4 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' Dubai' : ''; }
    function failed(x) { msg.textContent = x && x.code === 'reason_required' ? 'Please write a reason of at least 5 characters.' : x && x.code === 'invalid_transition' ? 'This request was already decided. The list is refreshed.' : 'It could not be saved. Please try again.'; if (x && x.code === 'invalid_transition') refreshTab(); }
    // the reason in words: what the client already has, whether that still stands, and whether anything is left to decide
    function why(r) {
      var hd = r.holder || {}; var who = hd.owner_name || ''; var same = who && who === r.requested_by_name; var other = hd.holder_company && hd.holder_company !== r.company;
      var out = [h('div', { text: 'Refused because this client already has an interview' + (hd.event_date ? ' on ' + hd.event_date : '') + (other ? ' with ' + hd.holder_company : '') + (same ? ', booked by the same person' : who ? ', under ' + who : '') + '.' })];
      if (/^\s*cancel/i.test(r.record_status || '')) out.push(h('div', { text: 'That interview is now cancelled.' }));
      if (r.booked_start) out.push(h('strong', { text: 'The client is already booked for ' + dubai(r.booked_start) + (r.status === 'pending' ? '. Nothing needs approval.' : '.') }));
      if (r.reason && r.reason !== 'The portal refused booking this client. The advisor asks for approval to book.') out.push(h('div', { class: 'note', text: 'They wrote: ' + r.reason }));
      return h('td', null, out);
    }
    function actionCell(r) {
      if (r.status === 'pending') {
        var days = h('input', { type: 'number', min: '1', max: '90', value: '14', 'aria-label': 'Days the exception lasts', style: 'width:4.5em' });
        var why = h('input', { type: 'text', maxlength: '300', placeholder: 'Reason (needed to refuse)', 'aria-label': 'Reason' });
        var close = r.booked_start ? h('button', { class: 'btn', type: 'button', text: 'Close, not needed', onclick: function () { api('POST', '/ui/api/exceptions/' + r.id + '/decide', { approve: false, reason: 'Not needed: this client is already booked for ' + dubai(r.booked_start) + '.' }).then(function () { return refreshTab(); }).then(function () { if (typeof render === 'function') render(); }).catch(failed); } }) : null;
        return h('td', null, close ? h('div', null, close) : null, h('div', null, h('label', { text: 'Days ' }), days), h('div', null, why),
          h('button', { class: close ? 'btn secondary' : 'btn', type: 'button', text: 'Approve', onclick: function () { api('POST', '/ui/api/exceptions/' + r.id + '/decide', { approve: true, days: parseInt(days.value, 10) || 14, reason: why.value || undefined }).then(function () { return refreshTab(); }).then(function () { if (typeof render === 'function') render(); }).catch(failed); } }), ' ',
          h('button', { class: 'btn secondary', type: 'button', text: 'Refuse', onclick: function () { api('POST', '/ui/api/exceptions/' + r.id + '/decide', { approve: false, reason: why.value }).then(function () { return refreshTab(); }).then(function () { if (typeof render === 'function') render(); }).catch(failed); } }));
      }
      if (r.status === 'approved') {
        var stop = h('input', { type: 'text', maxlength: '300', placeholder: 'Reason to stop it', 'aria-label': 'Reason to stop' });
        return h('td', null, h('div', { text: 'Until ' + dubai(r.expires_at) }), h('div', null, stop),
          h('button', { class: 'btn secondary', type: 'button', text: 'Stop it', onclick: function () { api('POST', '/ui/api/exceptions/' + r.id + '/revoke', { reason: stop.value }).then(function () { return refreshTab(); }).then(function () { if (typeof render === 'function') render(); }).catch(failed); } }));
      }
      return h('td', { text: (r.decision_reason || r.revoked_reason || '') + (r.expires_at && r.status === 'expired' ? ' (ended ' + dubai(r.expires_at) + ')' : '') });
    }
    return h('div', { class: 'card' }, h('h2', { text: 'Client exceptions' }),
      h('p', { class: 'note', text: 'An advisor or counselor asked to book a client that the system refuses because the client already belongs to another advisor, counselor or company. Approve to let that one client be booked by the company that asked, until the end date you choose, or refuse. Nothing else changes, and you can stop an approval at any time.' }), msg,
      rows.length ? h('table', null, h('thead', null, h('tr', null, ['Client', 'Asked by', 'Why it was refused', 'Asked', 'Status', 'Decision'].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, rows.map(function (r) {
          return h('tr', null, h('td', null, h('strong', { text: r.client_name || 'Name not recorded' })), h('td', null, companyBadge(r.company), ' ' + exceptionRequesterLabel(r)), why(r), h('td', { text: dubai(r.created_at) }),
            h('td', { text: statusText[r.status] || r.status }), actionCell(r));
        }))) : h('p', { class: 'note', text: 'No requests yet.' }));
  }
  // D-61: the standing warning for Aira and the Super Admin: duplicate people that still need a decision, and results the client has not accepted
  function loadWarnings() { return api('GET', '/ui/api/warnings').then(function (x) { state.warnDup = x && Number.isInteger(x.duplicates) ? x.duplicates : 0; state.warnAcc = x && Number.isInteger(x.not_accepted) ? x.not_accepted : 0; }).catch(function () {}); }
  function warnBar() {
    return null;   // owner, 19 Dec: no red banner at the top. The numbers live on the menu (After sending, Problems to check) and on their own pages
    var u = state.user; if (!u || !(u.role === 'facilitator' || u.role === 'approver') || limited()) return null;
    var d = state.warnDup || 0; var a = state.warnAcc || 0; if (!d && !a) return null;
    var sig = todayDubai() + ':' + d + ':' + a; var hidden = state.warnHidden; try { hidden = hidden || localStorage.getItem('pic-warn-hidden'); } catch (e) { /* private window */ }
    // owner, 19 Dec: this warning stays until the problem is solved; it can no longer be closed or hide itself
    var parts = [];
    if (d) parts.push(h('button', { class: 'btn secondary', type: 'button', text: d + (d === 1 ? ' possible duplicate person needs' : ' possible duplicate people need') + ' a decision', onclick: function () { state.tab = 'duplicates'; state.fx = true; refresh(); } }));
    if (a) parts.push(h('button', { class: 'btn secondary', type: 'button', text: a + (a === 1 ? ' result is' : ' results are') + ' not accepted by the client', onclick: function () { state.tab = 'acceptance'; state.fx = true; refresh(); } }));
    return h('div', { class: 'banner warnbar', role: 'alert' }, h('strong', { text: 'Warning: ' }), parts.reduce(function (acc, p, i) { if (i) acc.push(' '); acc.push(p); return acc; }, []));
  }
  function duplicatesTab() {
    var data = state.tabData.duplicates || { items: [], open: 0 }; var rows = Array.isArray(data.items) ? data.items : [];
    var msg = h('p', { class: 'note', role: 'status' });
    function dubai(t) { return t ? new Date(Date.parse(t) + 4 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' Dubai' : ''; }
    function failed(x) { msg.textContent = x && x.code === 'reason_required' ? 'Please choose the company that keeps the client.' : 'It could not be saved. Please try again.'; }
    function again() { return refreshTab().then(loadWarnings).then(function () { if (typeof render === 'function') render(); }); }
    function side(s) { return h('td', null, companyBadge(s.company), ' ' + (s.owner || 'no owner on record'), h('div', { class: 'note', text: (s.kind === 'paid' ? 'Paid client' : s.status || '') + (s.date ? ', ' + s.date : '') + (s.at ? ' ' + new Date(Date.parse(s.at) + 4 * 3600000).toISOString().slice(11, 16) : '') })); }
    function decideCell(r) {
      if (r.decision) return h('td', { text: (r.decision === 'resolved' ? 'Decided: ' + (r.company_kept || '') + ' keeps the client' : 'Decided: not the same person') + (r.note ? '. ' + r.note : '') });
      var kept = h('select', { 'aria-label': 'Company that keeps the client' }, h('option', { value: '', text: 'Company that keeps the client' }), h('option', { value: 'RGOS', text: 'RGOS keeps it' }), h('option', { value: 'RGAB', text: 'RGAB keeps it' }));
      var note = h('input', { type: 'text', maxlength: '300', placeholder: 'Note (optional)', 'aria-label': 'Note' });
      return h('td', null, h('div', null, kept), h('div', null, note),
        h('button', { class: 'btn', type: 'button', text: 'Resolved', onclick: function () { api('POST', '/ui/api/duplicates/decide', { key: r.key, decision: 'resolved', company_kept: kept.value || undefined, note: note.value || undefined }).then(again).catch(failed); } }), ' ',
        h('button', { class: 'btn secondary', type: 'button', text: 'Not the same person', onclick: function () { api('POST', '/ui/api/duplicates/decide', { key: r.key, decision: 'not_same', note: note.value || undefined }).then(again).catch(failed); } }));
    }
    return h('div', { class: 'card' }, h('h2', { text: 'Duplicate people' }),
      h('p', { class: 'note', text: 'The same person held by both companies, or booked and still active twice inside one company. A client should belong to one company only. The warning stays on every screen until you decide: say which company keeps the client, or that they are not the same person (for example two relatives sharing a phone).' }), msg,
      rows.length ? h('table', null, h('thead', null, h('tr', null, ['What', 'One record', 'The other record', 'Same details', 'Decision'].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, rows.map(function (r) {
          return h('tr', null, h('td', { text: r.scope === 'both_companies' ? 'Same person in both companies' : 'Active twice in one company' }), side(r.a), side(r.b), h('td', { text: String(r.shared) + (r.shared === 1 ? ' detail' : ' details') + ' match' }), decideCell(r));
        }))) : h('p', { class: 'note', text: 'No duplicate people found.' }));
  }
  function acceptanceTab() {
    var data = state.tabData.acceptance || { counts: {}, by_company: {}, warnings: [], days: state.accDays || 90 }; var c = data.counts || {}; var days = data.days || 90;
    var msg = h('p', { class: 'note', role: 'status' });
    function pct(a, b) { return b > 0 ? Math.round(1000 * a / b) / 10 + '%' : 'N/A'; }
    function dateOf(t) { return t ? new Date(Date.parse(t) + 4 * 3600000).toISOString().slice(0, 10) : ''; }
    function summary(name, x) {
      var rel = x.released || 0, ac = x.accepted || 0, rj = x.rejected || 0, na = Math.max(0, rel - ac - rj);
      function part(cls, n) { var el = h('span', { class: 'accpart ' + cls }); el.style.width = (rel ? 100 * n / rel : 0) + '%'; return el; }
      function tile(cls, label, n) { return h('div', { class: 'acctile ' + cls }, h('strong', { text: String(n) }), h('span', { text: label }), h('em', { text: pct(n, rel) })); }
      return h('section', { class: 'accbox' }, h('div', { class: 'acchead' }, name === 'All' ? h('strong', { text: 'All companies' }) : companyBadge(name), h('span', { text: rel + ' results sent' })),
        h('div', { class: 'accbar', 'aria-hidden': 'true' }, part('good', ac), part('bad', rj), part('wait', na)),
        h('div', { class: 'acctiles' }, tile('good', 'Accepted', ac), tile('bad', 'Rejected', rj), tile('wait', 'No answer', na)),
        h('p', { class: 'note', text: 'Of those who answered, ' + pct(ac, ac + rj) + ' accepted.' }));
    }
    function who(w) { return w.advisor_label || (w.advisor_ref ? 'Name not yet received' : 'No advisor or counselor on record'); }
    function followCell(w) {
      var note = h('input', { type: 'text', maxlength: '300', placeholder: 'What was done (optional)', 'aria-label': 'Note' });
      return h('div', { class: 'warnact' }, note, h('button', { class: 'btn', type: 'button', text: 'Followed up', onclick: function () { api('POST', '/ui/api/acceptance/followup', { key: w.key, note: note.value || undefined }).then(function () { return refreshTab(); }).then(loadWarnings).then(function () { if (typeof render === 'function') render(); }).catch(function () { msg.textContent = 'It could not be saved. Please try again.'; }); } }));
    }
    var warnings = Array.isArray(data.warnings) ? data.warnings : [];
    return h('div', { class: 'card' }, h('h2', { text: 'Results not accepted' }),
      h('p', { class: 'note', text: 'Of the results sent in the last ' + days + ' days: how many clients accepted, rejected, or have not answered. The warning list below holds clients who rejected, and clients who have not answered after ' + (data.ignore_after_days || 7) + ' days. It stays until the client answers or you mark it followed up. The red bar at the top of every screen counts only the last 30 days.' }),
      h('div', null, [30, 90, 365].map(function (n) { return h('button', { class: 'btn' + (days === n ? '' : ' secondary'), type: 'button', text: 'Last ' + n + ' days', onclick: function () { state.accDays = n; refreshTab().then(function () { if (typeof render === 'function') render(); }); } }); })),
      h('div', { class: 'accgrid' }, summary('All', c), ['RGOS', 'RGAB'].filter(function (k) { return data.by_company && data.by_company[k]; }).map(function (k) { return summary(k, data.by_company[k]); })), msg,
      h('h3', { text: 'Warning list (' + warnings.length + (data.warning_count > warnings.length ? ' shown of ' + data.warning_count : '') + ')' }),
      warnings.length ? h('div', { class: 'warnlist' }, warnings.map(function (w) {
          var waited = w.released_at ? Math.floor((Date.now() - Date.parse(w.released_at)) / 86400000) : 0; var rejected = w.state === 'rejected';
          return h('article', { class: 'warncard ' + (rejected || waited >= 30 ? 'high' : waited >= 14 ? 'mid' : 'low') },
            h('div', { class: 'warnhead' }, companyBadge(w.company), h('span', { class: 'warnage', text: rejected ? 'Rejected' : waited + ' days, no answer' })),
            h('strong', { class: 'warnwho', text: who(w) }), h('span', { class: 'note', text: 'Result sent ' + dateOf(w.released_at) }), followCell(w));
        })) : h('p', { class: 'note', text: 'No warnings: every client who answered accepted, and nobody is overdue.' }));
  }
  // D-63: the interview report (Aira, the Super Admin and the management view): a total, then each company; per period, per advisor, per position; with filters
  function repPreset(name) {
    var t = todayDubai(); var dow = new Date(t + 'T00:00:00Z').getUTCDay(); var first = t.slice(0, 8) + '01'; var o = { preset: name, from: first, to: t, group: 'week', company: '', advisor: '', position: '', country: '' };
    if (name === 'today') { o.from = t; o.group = 'day'; }
    else if (name === 'week') { o.from = addDays(t, -((dow + 6) % 7)); o.group = 'day'; }
    else if (name === 'lastmonth') { var lastDay = addDays(first, -1); o.from = lastDay.slice(0, 8) + '01'; o.to = lastDay; }
    else if (name === '30') { o.from = addDays(t, -29); }
    else if (name === 'year') { o.from = t.slice(0, 5) + '01-01'; o.group = 'month'; }
    return o;
  }
  function interviewReportTab() {
    var f = state.rep = state.rep || repPreset('month'); var data = state.tabData.interviews; var msg = h('p', { class: 'note', role: 'status' });
    function pct(a, b) { return b > 0 ? Math.round(1000 * a / b) / 10 + '%' : 'N/A'; }
    function go(patch) { state.rep = Object.assign({}, f, patch); state.repClients = null; refreshTab(); }
    function period(p) { return f.group === 'week' ? 'Week of ' + p : f.group === 'month' ? p.slice(0, 7) : p; }
    function sel(label, value, options, onchange) { var s = h('select', { 'aria-label': label }); options.forEach(function (o) { s.appendChild(h('option', { value: o[0], text: o[1] })); }); s.value = value; s.addEventListener('change', function () { onchange(s.value); }); return s; }
    var presets = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['30', 'Last 30 days'], ['year', 'This year']];
    var opts = (data && data.options) || { advisors: [], positions: [], countries: [] };
    var seen = {}; var advisors = opts.advisors.filter(function (a) { if (f.company && a.company !== f.company) return false; if (seen[a.advisor]) return false; seen[a.advisor] = true; return true; });
    var fromIn = h('input', { type: 'date', value: f.from, 'aria-label': 'From' }); fromIn.addEventListener('change', function () { if (fromIn.value) go({ from: fromIn.value, preset: 'custom' }); });
    var toIn = h('input', { type: 'date', value: f.to, 'aria-label': 'To' }); toIn.addEventListener('change', function () { if (toIn.value) go({ to: toIn.value, preset: 'custom' }); });
    var filters = h('div', { class: 'card' },
      h('div', null, presets.map(function (p) { return h('button', { class: 'btn' + (f.preset === p[0] ? '' : ' secondary'), type: 'button', text: p[1], onclick: function () { state.rep = Object.assign(repPreset(p[0]), { company: f.company, advisor: f.advisor, position: f.position, country: f.country }); state.repClients = null; refreshTab(); } }); })),
      h('div', null, h('label', { text: 'From ' }), fromIn, ' ', h('label', { text: 'To ' }), toIn, ' ',
        h('label', { text: 'Show by ' }), sel('Show by', f.group, [['day', 'Day'], ['week', 'Week'], ['month', 'Month']], function (v) { go({ group: v }); }), ' ',
        h('label', { text: 'Company ' }), sel('Company', f.company, [['', 'Both companies'], ['RGOS', 'RGOS'], ['RGAB', 'RGAB']], function (v) { go({ company: v, advisor: '' }); }), ' ',
        h('label', { text: 'Advisor or counselor ' }), sel('Advisor or counselor', f.advisor, [['', 'Everyone']].concat(advisors.map(function (a) { return [a.advisor, a.advisor]; })), function (v) { go({ advisor: v }); }), ' ',
        h('label', { text: 'Position ' }), sel('Position', f.position, [['', 'Every position']].concat(opts.positions.map(function (p) { return [p, p]; })), function (v) { go({ position: v }); }), ' ',
        h('label', { text: 'Country applied ' }), sel('Country applied', f.country || '', [['', 'Every country']].concat((opts.countries || []).map(function (c) { return [c, c]; })), function (v) { go({ country: v }); }), ' ',
        h('button', { class: 'btn secondary', type: 'button', text: 'Show all clients', onclick: function () { openClients(f.company, ''); } }), ' ',
        h('button', { class: 'btn secondary', type: 'button', text: 'Clear filters', onclick: function () { go({ company: '', advisor: '', position: '', country: '' }); } }), ' ',
        h('button', { class: 'btn secondary', type: 'button', text: 'Download CSV', onclick: function () { exportReport(data, f); } })));
    if (!data) return h('div', { class: 'card' }, h('h2', { text: 'Interview report' }), filters, h('p', { class: 'note', text: 'Loading the report...' }));
    var m = data.meta || {};
    function metricTable(c) {
      var rows = [['Interviews', c.total, ''], ['Attended and scored', c.scored, pct(c.scored, c.total)], ['Attended', c.attended, pct(c.attended, c.total)], ['Cancelled', c.cancelled, pct(c.cancelled, c.total)], ['No show', c.no_show, pct(c.no_show, c.total)], ['Not completed', c.not_completed, pct(c.not_completed, c.total)],
        ['Upcoming', c.upcoming, pct(c.upcoming, c.total)], ['Past, outcome not recorded yet', c.unrecorded, ''], ['Moved to another date (older history only)', c.moved, ''],
        ['Rescheduled at least once (whatever the ending)', c.rescheduled_any, ''], ['Rescheduled more than once', c.rescheduled_more_than_once, ''], ['Rescheduled, then attended (already counted as attended)', c.rescheduled_then_attended, ''],
        ['Rescheduled and still waiting for the new date', c.rescheduled_waiting, '']];
      return h('table', null, h('thead', null, h('tr', null, ['', 'Number', 'Share of all interviews'].map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, rows.map(function (r) { return h('tr', null, h('td', { text: r[0] }), h('td', { text: String(r[1] || 0) }), h('td', { text: r[2] })); })));
    }
    function grid(rows, firstHead, label) {
      var heads = [firstHead, 'Interviews', 'Attended and scored', 'Attended', 'Cancelled', 'No show', 'Not completed', 'Upcoming', 'Rescheduled, then attended', 'Rescheduled, still waiting'];
      if (!rows.length) return h('p', { class: 'note', text: 'Nothing in this period.' });
      return h('table', null, h('thead', null, h('tr', null, heads.map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, rows.map(function (r) { var l = label(r); return h('tr', null, (l && l.nodeType) ? h('td', null, l) : h('td', { text: l }), [r.total, r.scored, r.attended, r.cancelled, r.no_show, r.not_completed, r.upcoming, r.rescheduled_then_attended, r.rescheduled_waiting].map(function (v) { return h('td', { text: String(v || 0) }); })); })));
    }
    function sumSeries(rows) { var by = {}; rows.forEach(function (r) { var k = r.period; var o = by[k] = by[k] || { period: k, total: 0, scored: 0, attended: 0, cancelled: 0, no_show: 0, not_completed: 0, upcoming: 0, rescheduled_then_attended: 0, rescheduled_waiting: 0 }; Object.keys(o).forEach(function (c) { if (c !== 'period') o[c] += r[c] || 0; }); }); return Object.keys(by).sort().map(function (k) { return by[k]; }); }
    function section(title, badge, c, series, byAdvisor, byPosition, byCountry) {
      return h('div', { class: 'card' }, h('h2', null, badge || '', badge ? ' ' : '', title), metricTable(c),
        h('h3', { text: 'By ' + f.group }), grid(series, 'Period', function (r) { return period(r.period); }),
        byAdvisor ? [h('h3', { text: 'By advisor or counselor (click a name to see the clients)' }), grid(byAdvisor, 'Advisor or counselor', function (r) { return h('button', { class: 'btn secondary', type: 'button', text: r.advisor, title: 'Show the clients of ' + r.advisor, onclick: function () { openClients(r.company, r.advisor); } }); })] : null,
        byPosition ? [h('h3', { text: 'By position' }), grid(byPosition, 'Position', function (r) { return r.position; })] : null,
        byCountry ? [h('h3', { text: 'By country applied' }), grid(byCountry, 'Country applied', function (r) { return r.country; })] : null);
    }
    var by = data.by_company || {}; var companies = ['RGOS', 'RGAB'].filter(function (k) { return by[k]; });
    var all = data.total || {}; var missing = Math.max(0, (all.attended || 0) - (all.scored || 0));
    function heroTile(cls, label, c) { return h('div', { class: 'herotile ' + cls }, h('span', { class: 'heroname', text: label }), h('strong', { class: 'countup', text: String((c && c.scored) || 0) }), h('span', { text: 'attended and scored' })); }
    var hero = h('div', { class: 'card hero' }, h('h2', { text: 'Interviews attended and scored' }), h('p', { class: 'heroperiod', text: (f.preset === 'month' ? 'This month, ' : '') + m.from + ' to ' + m.to }),
      h('div', { class: 'herogrid' }, f.company ? null : heroTile('total', 'Both companies', all), companies.map(function (k) { return heroTile(k, k, by[k]); })),
      missing || all.unrecorded ? h('p', { class: 'note', text: 'Not counted: ' + missing + ' attended with no score yet, and ' + (all.unrecorded || 0) + ' past interviews with nothing recorded.' }) : h('p', { class: 'note', text: 'Every attended interview has its score.' }));
    // per advisor or counselor (the one who booked): how many booked, attended, cancelled, and how many turned into an attended interview
    function advCard(r) {
      var booked = r.total || 0, ended = Math.max(0, booked - (r.upcoming || 0) - (r.moved || 0)), att = r.attended || 0, can = r.cancelled || 0, ns = r.no_show || 0;
      var conv = ended ? Math.round(100 * att / ended) : null;
      function part(cls, n) { var el = h('span', { class: 'accpart ' + cls }); el.style.width = (ended ? 100 * n / ended : 0) + '%'; return el; }
      function cell(label, n, cls) { return h('div', { class: 'advcell ' + (cls || '') }, h('strong', { text: String(n) }), h('span', { text: label })); }
      return h('article', { class: 'advcard ' + (conv === null ? '' : conv >= 70 ? 'high' : conv >= 50 ? 'mid' : 'low') },
        h('div', { class: 'advhead' }, companyBadge(r.company), h('strong', { class: 'advname', text: r.advisor }), h('div', { class: 'advconv' }, h('strong', { text: conv === null ? '-' : conv + '%' }), h('span', { text: 'conversion' }))),
        h('div', { class: 'accbar', 'aria-hidden': 'true' }, part('good', att), part('bad', can), part('wait', ns)),
        h('div', { class: 'advcells' }, cell('Booked', booked), cell('Attended', att, 'good'), cell('Cancelled', can, 'bad'), cell('No show', ns, 'wait'), cell('Upcoming', r.upcoming || 0)),
        h('button', { class: 'btn secondary', type: 'button', text: 'See the clients', onclick: function () { openClients(r.company, r.advisor); setTimeout(function () { var p = document.querySelector('main .card table'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 900); } }));
    }
    var advisorRows = (data.by_advisor || []).slice().sort(function (a, b) { return (b.attended || 0) - (a.attended || 0) || (b.total || 0) - (a.total || 0); });
    var scorecard = advisorRows.length ? h('div', { class: 'card' }, h('h2', { text: 'Advisor and counselor scorecard' }), h('p', { class: 'note', text: 'Counted for the person who booked. Conversion = attended out of the bookings that are already finished (upcoming ones are not counted against anyone).' }), h('div', { class: 'advgrid' }, advisorRows.map(advCard))) : null;
    var blocks = [hero, h('div', { class: 'card' }, h('h2', { text: 'Interview report' }),
      h('p', { class: 'note', text: 'One line per interview, counted by how it ended: a client who rescheduled and then attended counts as attended, not as rescheduled. From ' + (m.core_from || '') + ' the numbers are Core\'s own bookings; before that day they come from the history the companies sent, with their own status names and no reschedule counts. The first block is both companies together, then each company: per ' + f.group + ', per advisor or counselor and per position.' }), msg), filters,
      clientsPanel(f), scorecard, section(f.company ? f.company + ' only, all in one' : 'Both companies together', null, data.total || {}, sumSeries(data.series || []), null, null, null)];
    companies.forEach(function (k) {
      blocks.push(section('interviews', companyBadge(k), by[k], (data.series || []).filter(function (r) { return r.company === k; }), (data.by_advisor || []).filter(function (r) { return r.company === k; }), (data.by_position || []).filter(function (r) { return r.company === k; }), (data.by_country || []).filter(function (r) { return r.company === k; })));
    });
    if (!companies.length) blocks.push(h('div', { class: 'card' }, h('p', { class: 'note', text: 'No interviews match these filters.' })));
    return h('div', null, blocks);
  }
  function openClients(company, advisor) {
    var f = state.rep = state.rep || repPreset('month'); var panel = state.repClients = { company: company || '', advisor: advisor || '', data: null, error: false };
    var qs = '?from=' + f.from + '&to=' + f.to + (company ? '&company=' + company : '') + (advisor ? '&advisor=' + encodeURIComponent(advisor) : '') + (f.position ? '&position=' + encodeURIComponent(f.position) : '') + (f.country ? '&country=' + encodeURIComponent(f.country) : '');
    if (typeof renderMain === 'function') renderMain();
    return api('GET', '/ui/api/report-clients' + qs).then(function (x) { if (state.repClients === panel) panel.data = x; }).catch(function () { if (state.repClients === panel) panel.error = true; }).then(function () { if (state.repClients === panel && typeof renderMain === 'function') renderMain(); });
  }
  function clientsPanel(f) {
    var pn = state.repClients; if (!pn) return null;
    var outcomeText = { attended: 'Attended', cancelled: 'Cancelled', no_show: 'No show', not_completed: 'Not completed', upcoming: 'Upcoming', unrecorded: 'Past, outcome not recorded', other: 'Other' };
    var title = pn.advisor ? 'Clients of ' + pn.advisor : 'All clients for these filters'; var d = pn.data;
    var head = h('h2', null, pn.company ? companyBadge(pn.company) : '', pn.company ? ' ' : '', title);
    if (pn.error) return h('div', { class: 'card' }, head, h('p', { class: 'note', text: 'The client list could not be loaded. Check the dates and try again.' }), h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { state.repClients = null; if (typeof renderMain === 'function') renderMain(); } }));
    if (!d) return h('div', { class: 'card' }, head, h('p', { class: 'note', text: 'Loading the clients...' }));
    function score(c) { return c.score === null || c.score === undefined ? '' : String(c.score) + (c.score_max ? ' out of ' + c.score_max : ''); }
    var rows = d.clients || [];
    return h('div', { class: 'card' }, head,
      h('p', { class: 'note', text: d.count + (d.count === 1 ? ' client' : ' clients') + ' between ' + f.from + ' and ' + f.to + (d.count > d.shown ? ' (the first ' + d.shown + ' are shown)' : '') + '. Name, country applied, position, expected salary and score only: no e-mail, phone or passport. Opening this list is recorded.' }),
      h('div', null, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { state.repClients = null; if (typeof renderMain === 'function') renderMain(); } }), ' ',
        h('button', { class: 'btn secondary', type: 'button', text: 'Download CSV', onclick: function () { exportClients(d, f, pn); } })),
      rows.length ? h('table', null, h('thead', null, h('tr', null, [pn.company ? null : 'Company', 'Client', 'Country applied', 'Position', 'Expected salary', 'Interview date', 'What happened', 'Score', 'Result'].filter(Boolean).map(function (x) { return h('th', { text: x }); }))),
        h('tbody', null, rows.map(function (c) { var cells = [c.name, c.country, c.position, c.salary || '', c.date, outcomeText[c.outcome] || c.outcome, score(c), c.result || '']; return h('tr', null, pn.company ? null : h('td', null, companyBadge(c.company)), cells.map(function (v) { return h('td', { text: v === null || v === undefined ? '' : String(v) }); })); }))) : h('p', { class: 'note', text: 'No clients match these filters.' }));
  }
  function exportClients(d, f, pn) {
    var rows = [['Company', 'Client', 'Country applied', 'Position', 'Expected salary', 'Interview date', 'Advisor or counselor', 'What happened', 'Score', 'Score out of', 'Result']];
    (d.clients || []).forEach(function (c) { rows.push([c.company, c.name, c.country, c.position, c.salary || '', c.date, c.advisor, c.outcome, c.score === null || c.score === undefined ? '' : c.score, c.score_max === null || c.score_max === undefined ? '' : c.score_max, c.result || '']); });
    return downloadCsv('clients_' + f.from + '_to_' + f.to + (pn.company ? '_' + pn.company : '') + (pn.advisor ? '_' + pn.advisor.replace(/[^A-Za-z0-9]+/g, '-') : '') + '.csv', rows, 'report_clients');
  }
  function exportReport(data, f) {
    if (!data) return;
    var cols = [['Interviews', 'total'], ['Attended', 'attended'], ['Cancelled', 'cancelled'], ['No show', 'no_show'], ['Not completed', 'not_completed'], ['Upcoming', 'upcoming'], ['Past, outcome not recorded', 'unrecorded'], ['Moved (older history)', 'moved'], ['Rescheduled at least once', 'rescheduled_any'], ['Rescheduled more than once', 'rescheduled_more_than_once'], ['Rescheduled then attended', 'rescheduled_then_attended'], ['Rescheduled still waiting', 'rescheduled_waiting']];
    var rows = [['Section', 'Company', 'Name'].concat(cols.map(function (c) { return c[0]; }))];
    function add(section, company, name, r) { rows.push([section, company, name].concat(cols.map(function (c) { return r[c[1]] || 0; }))); }
    add('Total', 'Both', '', data.total || {});
    Object.keys(data.by_company || {}).forEach(function (k) { add('Company', k, '', data.by_company[k]); });
    (data.series || []).forEach(function (r) { add('By ' + f.group, r.company, r.period, r); });
    (data.by_advisor || []).forEach(function (r) { add('By advisor', r.company, r.advisor, r); });
    (data.by_position || []).forEach(function (r) { add('By position', r.company, r.position, r); });
    (data.by_country || []).forEach(function (r) { add('By country applied', r.company, r.country, r); });
    return downloadCsv('interview-report_' + f.from + '_to_' + f.to + (f.company ? '_' + f.company : '') + '.csv', rows, 'interview_report');
  }
  function conflictsTab() {   // owner, 15 Dec: a record only; recent first, the old ones folded away
    var rows = Array.isArray(state.tabData.conflicts) ? state.tabData.conflicts : [];
    var scopeText = { other_company: 'The client is already with the other company', active_booking: 'The client has an active booking in the other company', same_company: 'The client already has an interview in the same company' };
    var opText = { hold: 'Tried to book', check: 'Checked before booking' };
    var cutoff = Date.now() - 14 * 86400000; var recent = rows.filter(function (r) { return Date.parse(r.at) >= cutoff; }); var older = rows.filter(function (r) { return Date.parse(r.at) < cutoff; });
    var shown = state.confOld ? rows : recent;
    function when(iso) { return scDay(iso) + ', ' + fmt12(iso); }
    var card = h('div', { class: 'card' }, h('h2', { text: 'Client conflicts' }),
      h('div', { class: 'confnote', role: 'status' }, h('strong', { text: 'Nothing here needs an answer. ' }), h('span', { text: 'This is only a record of bookings the system stopped because the client already has an interview. When an employee asks for an exception, it appears under Client exceptions, and that is where a decision is needed.' })),
      h('p', { class: 'note', text: 'The employee only saw "This booking cannot be made. Please contact the Super Admin." Details here are for the facilitator and the owner only.' }));
    if (!rows.length) { card.appendChild(h('p', { class: 'note', text: 'No refusals recorded.' })); return card; }
    card.appendChild(h('p', { class: 'note', id: 'conf-count', text: recent.length ? 'Showing the last 14 days: ' + recent.length + (recent.length === 1 ? ' record.' : ' records.') : 'Nothing in the last 14 days.' }));
    if (shown.length) card.appendChild(h('div', { class: 'scroll-x' }, h('table', null, h('thead', null, h('tr', null, ['When', 'Tried in', 'What happened', 'Why', 'Client is with', 'Interview date', 'Adviser'].map(function (x) { return h('th', { text: x }); }))),
      h('tbody', null, shown.map(function (r) {
        return h('tr', null, h('td', { text: when(r.at) }), h('td', null, companyBadge(r.refusing_company)), h('td', { text: opText[r.op] || r.op || '' }), h('td', { text: scopeText[r.scope] || r.scope || '' }),
          h('td', null, r.holder_company ? companyBadge(r.holder_company) : null), h('td', { text: r.holder_date || '' }), h('td', { text: r.holder_adviser || '' }));
      })))));
    if (older.length) card.appendChild(h('button', { class: 'btn secondary', type: 'button', id: 'conf-old', text: state.confOld ? 'Hide the older records' : 'Show the older records (' + older.length + ')', onclick: function () { state.confOld = !state.confOld; renderMain(); } }));
    return card;
  }
  // owner, 15 Dec: built from the sent results by itself; staff only press what happened
  var FU_OUT = [['contacted', 'Contacted, waiting'], ['will_accept', 'Will accept'], ['needs_time', 'Needs time'], ['not_interested', 'Not interested'], ['wrong_contact', 'Wrong contact'], ['contact_fixed', 'New contact found']];
  function followupsTab() {
    var items = Array.isArray(state.tabData.fuItems) ? state.tabData.fuItems : []; var notes = state.tabData.fuNotes || {}; var now = Date.now();
    var msg = h('p', { class: 'err', id: 'fumsg' });
    var cand = items.filter(function (i) { return !i.history && (i.state === 'ignored' || i.state === 'bounced'); }).map(function (i) { return Object.assign({}, i, { age: Math.max(0, Math.floor((now - Date.parse(i.released_at)) / 86400000)), note: notes[i.booking_id] || null }); });
    var open = cand.filter(function (i) { return !i.note || i.note.outcome === 'contacted' || i.note.outcome === 'needs_time' || i.note.outcome === 'contact_fixed'; }); var closed = cand.filter(function (i) { return open.indexOf(i) < 0; });
    open.sort(function (a, b) { return (a.state === 'bounced' ? 0 : 1) - (b.state === 'bounced' ? 0 : 1) || a.age - b.age; });
    var card = h('div', { class: 'card' }, h('h2', { text: 'Follow-up clients' }), msg,
      h('div', { class: 'listsum' }, h('span', { class: 'sctile sc-bad' }, h('span', { class: 'num', text: String(open.filter(function (i) { return i.state === 'bounced'; }).length) }), h('span', { class: 'lbl', text: 'e-mail did not arrive: find a working contact' })),
        h('span', { class: 'sctile sc-warn' }, h('span', { class: 'num', text: String(open.filter(function (i) { return i.state === 'ignored'; }).length) }), h('span', { class: 'lbl', text: 'no answer: call or message' })),
        h('span', { class: 'sctile sc-ok' }, h('span', { class: 'num', text: String(closed.length) }), h('span', { class: 'lbl', text: 'already followed up' }))));
    function row(i) {
      var set = function (out) { msg.textContent = ''; return api('POST', '/ui/api/followup', { booking_id: i.booking_id, outcome: out }).then(function () { return refreshTab(); }).catch(function (x) { msg.textContent = x.message; }); };
      var cur = i.note ? (FU_OUT.filter(function (o) { return o[0] === i.note.outcome; })[0] || [])[1] : null;
      return h('div', { class: 'fu-row' }, h('span', { class: 'fu-who' }, companyBadge(i.company), ' ', h('strong', { text: i.client_name || 'Client' }), h('small', { text: (i.state === 'bounced' ? 'E-mail did not arrive' : 'No answer') + ', result sent ' + i.age + ' days ago' + (i.age > 21 ? ' (old: call first)' : '') })),
        h('span', { class: 'fu-adv' }, h('small', { text: i.company === 'RGAB' ? 'Counselor' : 'Advisor' }), i.advisor_name || '-'),
        h('span', { class: 'fu-btns' }, cur ? h('em', { text: 'Now: ' + cur }) : null, FU_OUT.map(function (o) { return h('button', { class: 'btn secondary', type: 'button', 'data-out': o[0], text: o[1], onclick: function () { set(o[0]); } }); })));
    }
    if (!open.length) card.appendChild(h('p', { class: 'note', text: 'Nobody to follow up right now.' }));
    var byAdv = {}; open.forEach(function (i) { var k = (i.advisor_name || 'No name yet') + '|' + i.company; (byAdv[k] = byAdv[k] || []).push(i); });
    Object.keys(byAdv).sort().forEach(function (k) { var list = byAdv[k]; card.appendChild(h('section', { class: 'scsec sc-warn' }, h('h3', null, list[0].advisor_name || 'No name yet', ' ', h('span', { class: 'scn', text: String(list.length) })), list.map(row))); });
    if (closed.length) { card.appendChild(h('button', { class: 'btn secondary', type: 'button', id: 'fu-closed', text: state.fuClosed ? 'Hide the already followed up' : 'Show the ' + closed.length + ' already followed up', onclick: function () { state.fuClosed = !state.fuClosed; renderMain(); } })); if (state.fuClosed) card.appendChild(h('div', { class: 'scsec sc-ok' }, closed.map(row))); }
    return card;
  }
  function linksTab() {
    var l = state.tabData.links || { identities: [], requests: [] }; var msg = h('p', { class: 'err', id: 'linkmsg' });
    var comp = h('select', { id: 'lk-company', 'aria-label': 'Company' }, ['RGOS', 'RGAB'].map(function (c) { return h('option', { value: c, text: c }); }));
    var ref = h('input', { type: 'text', id: 'lk-ref', placeholder: 'Employee reference in that company', maxlength: '128', 'aria-label': 'Employee reference' });
    var isFac = state.user && state.user.role === 'facilitator'; var isAppr = state.user && state.user.role === 'approver';
    return h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', { text: 'Linked company identities' }),
        h('p', { class: 'note', text: 'Each link is proven by a one-time code issued inside that company portal, then approved by the owner (the one approver). No company password is ever entered here.' }),
        l.identities.length ? h('table', null, h('thead', null, h('tr', null, ['Company', 'Reference', 'Linked', 'State', ''].map(function (x) { return h('th', { text: x }); }))), h('tbody', null, l.identities.map(function (i) {
          return h('tr', null, h('td', null, companyBadge(i.company)), h('td', { text: i.employee_ref }), h('td', { text: localDate(i.linked_at) }), h('td', { text: i.revoked_at ? 'revoked' : 'active' }),
            h('td', null, isAppr && !i.revoked_at ? h('button', { class: 'btn danger', type: 'button', text: 'Revoke', onclick: function () { api('POST', '/ui/api/links/identity/' + i.id + '/revoke', {}).then(refreshTab); } }) : null));
        }))) : h('p', { class: 'note', text: 'No linked identities.' })),
      h('div', { class: 'card' }, h('h2', { text: 'Link requests' }),
        l.requests.map(function (r) {
          var code = h('input', { type: 'text', placeholder: 'One-time code', 'aria-label': 'One-time code', maxlength: '12', size: '10' });
          return h('div', { class: 'card' }, h('div', null, companyBadge(r.company), ' ' + r.employee_ref + ' - ' + r.status + ' (' + r.approvals + '/2 approvals)'),
            r.status === 'pending' && (isFac || isAppr) ? h('div', { class: 'actions' }, code, h('button', { class: 'btn', type: 'button', text: 'Verify code', onclick: function () { api('POST', '/ui/api/links/' + r.id + '/verify', { code: code.value }).then(refreshTab).catch(function (x) { msg.textContent = x.message; }); } })) : null,
            r.status === 'verified' && isAppr ? h('button', { class: 'btn', type: 'button', text: 'Approve link', onclick: function () { api('POST', '/ui/api/links/' + r.id + '/approve', {}).then(refreshTab).catch(function (x) { msg.textContent = x.code === 'second_approver_required' ? 'A different approver must give the second approval.' : x.message; }); } }) : null);
        }),
        isFac ? h('div', null, h('h3', { text: 'Request a new link' }), h('div', { class: 'field' }, comp), h('div', { class: 'field' }, ref),
          h('button', { class: 'btn', type: 'button', text: 'Request link', onclick: function () { api('POST', '/ui/api/links/request', { company: comp.value, employee_ref: ref.value }).then(refreshTab).catch(function (x) { msg.textContent = x.message; }); } })) : null, msg));
  }

  // ------------------------------------------------------------ drawer
  // drafts and "continue where you left off": kept on the server for each person, so they survive closing the app and follow to another device
  var boxWait = {};
  function saveBox(kind, booking, data) { var k = kind + booking; var w = boxWait[k]; if (w) { clearTimeout(w.t); delete boxWait[k]; } return api('POST', '/ui/api/draft-box', { kind: kind, booking: booking, data: data }); }
  function queueBox(kind, booking, data, note) { var k = kind + booking; if (boxWait[k]) clearTimeout(boxWait[k].t); if (note) note.textContent = 'Unsaved changes...'; var go = function () { saveBox(kind, booking, data).then(function () { if (note) note.textContent = 'Draft saved. You can close this and continue later.'; }).catch(function () { if (note) note.textContent = 'Draft not saved. Check your connection.'; }); }; boxWait[k] = { t: setTimeout(go, 2000), go: go }; }
  function flushBoxes() { Object.keys(boxWait).forEach(function (k) { var w = boxWait[k]; clearTimeout(w.t); delete boxWait[k]; w.go(); }); if (typeof iv === 'object' && iv && iv.draftFlush) iv.draftFlush(); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && state.user) flushBoxes(); });
  function savePlace(id, b) { if (!state.user || !b) return; saveBox('place', id, { tab: limited() ? '' : state.tab, name: ((b.details || {}).client_name) || 'an interview', company: b.company, start: b.start }).then(function () { state.resume = null; }).catch(function () {}); }
  function resumeCard() {
    if (state.resume === undefined) { state.resume = null; var who = state.user; api('GET', '/ui/api/resume').then(function (x) { if (state.user !== who || !x) return; state.resume = x; if (x.place && !state.drawer) { if (limited()) ivRender(); else renderMain(); } }).catch(function () {}); }
    var r = state.resume; var p = r && r.place; if (!p || state.resumeClosed || !limited()) return null;   // owner, 19 Dec: staff do not need it; only the interviewer continues a draft
    var unsent = (r.unsent || []).indexOf(p.booking_id) >= 0;
    return h('div', { class: 'card resumecard', role: 'status' }, h('div', null, h('strong', { text: 'Continue where you left off' }), h('p', { class: 'note', text: (p.company ? p.company + ': ' : '') + p.name + (p.start ? ', interview ' + localDate(p.start) + ' ' + localTime(p.start) : '') + (unsent ? '. You have an unsent draft.' : '') })),
      h('button', { class: 'btn', type: 'button', id: 'resume-go', text: 'Continue', onclick: function () { state.resumeClosed = true; if (limited()) ivOpen(p.booking_id); else { if (p.tab) state.tab = p.tab; openDrawer(p.booking_id); } } }),
      h('button', { class: 'btn secondary', type: 'button', id: 'resume-close', 'aria-label': 'Close', text: '\u00d7', onclick: function (e) { state.resumeClosed = true; var c = e.target.closest('.resumecard'); if (c) c.remove(); } }));
  }
  function loadDrafts(dr, id) {
    api('GET', '/ui/api/booking/' + id + '/drafts').then(function (x) {
      if (state.drawer !== dr) return; dr.drafts = x || {}; var g = dr.drafts.grading;
      if (g && !gradeMemo[id]) { gradeMemo[id] = { grades: g.grades || {}, note: g.note || '' }; if (dr.grading) { dr.grades = gradeMemo[id].grades; dr.note = gradeMemo[id].note; } }
      if (g || dr.drafts.comments) softRender();
    }).catch(function () {});
  }
  var gradeMemo = Object.create(null);   // grades and note typed for an interview stay while the card is closed and opened again, until the assessment is submitted
  // owner, 19 Dec: tell the other staff member (Aira <-> Super Admin) that this interview is open here now
  var viewTimer = null;
  function viewPing() {
    var dr = state.drawer; if (!dr || limited() || !state.user || (state.user.role !== 'facilitator' && state.user.role !== 'approver')) { clearInterval(viewTimer); viewTimer = null; return; }
    var id = dr.id; api('POST', '/ui/api/booking/' + id + '/viewing', {}).then(function (x) {
      if (state.drawer !== dr) return; var items = (x && x.items) || []; if (JSON.stringify(items) !== JSON.stringify(dr.viewers || [])) { dr.viewers = items; if (!document.querySelector('dialog[open]')) softRender(); }
    }).catch(function () { /* a missed ping only hides the notice for a moment */ });
  }
  function startViewPing() { clearInterval(viewTimer); viewTimer = setInterval(viewPing, 20000); viewPing(); }
  function viewBanner(dr) {
    var v = dr.viewers; if (!v || !v.length) return null;
    return h('div', { class: 'banner viewbanner', role: 'status' }, h('strong', { text: v.map(function (x) { return x.name; }).join(' and ') + (v.length > 1 ? ' have' : ' has') + ' this interview open right now' }), h('span', { text: ' (since ' + fmt12(v[0].since) + '). Check with them before you send or change anything, so it is not done twice.' }));
  }
  function openDrawer(id) {
    var seed = limited() ? null : (state.items || []).concat(state.wide || []).filter(function (i) { return i.id === id; })[0];   // the calendar already knows the core's facts: show them at once
    var dr = { id: id, loading: !seed }; if (seed) { dr.b = Object.assign({}, seed, { events: seed.events || [] }); dr.seeded = true; } state.drawer = dr; renderMain(); if (!limited()) if (typeof startViewPing === 'function') startViewPing();
    if (seed) { loadDrawerExtras(id, dr.b); loadDupes(id, dr.b); }
    if (!limited()) autoPoll().then(function () { if (state.drawer === dr) renderMain(); }).catch(function () { /* the minute tick tries again */ });   // the release button must know at once whether the system will do it
    return api('GET', limited() ? '/ui/api/interviewer/interview/' + id : '/ui/api/booking/' + id).then(function (b) {
      if (state.drawer !== dr) return;
      dr.loading = false; dr.seeded = false; dr.b = b; renderMain();
      savePlace(id, b);
      if (limited()) return;
      loadDrafts(dr, id);
      if (!seed) { loadDrawerExtras(id, b); loadDupes(id, b); }
    }).catch(function (e) { if (state.drawer !== dr) return; dr.loading = false; dr.error = e.message; renderMain(); });
  }
  // the same client booked twice (for example an old record and a new one): shown on the card and in the release box so a second result is never released by mistake
  function loadDupes(id, b) {
    var role = state.user && state.user.role; if ((role !== 'facilitator' && role !== 'approver') || isHistory(b)) return;
    api('GET', '/ui/api/booking/' + id + '/possible-duplicates').then(function (r) { if (!(state.drawer && state.drawer.id === id)) return; var items = (r && r.items) || []; if (JSON.stringify(items) !== JSON.stringify(state.drawer.dups || [])) { state.drawer.dups = items; softRender(); } }).catch(function () {});
  }
  function dupText(x) { return localDate(x.start) + ' ' + localTime(x.start) + ' - ' + statusLabel(x.status) + (x.assessment_status && x.assessment_status !== 'none' ? ', assessment ' + String(x.assessment_status).replace('_', ' ') : ''); }
  // redraws the open interview card without wiping what is being typed
  function softRender() {
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.closest && document.activeElement.closest('.drawer, .zoomrow')) return;
    var old = document.querySelector('.drawer'); var top = old ? old.scrollTop : 0; var mainTop = window.pageYOffset;
    renderMain();
    var neu = document.querySelector('.drawer'); if (neu && top) neu.scrollTop = top; if (mainTop) window.scrollTo(0, mainTop);
  }
  // what RGAB gives only in its preview, its documents list and its counselor confirmations (its list lookup has just five fields): merged into the card, live
  function loadDrawerExtras(id, b, quiet) {
      var dr = state.drawer; if (!dr || dr.id !== id || dr.extrasLoading) return Promise.resolve();
      var pendingReadVersion = typeof pendingActionVersion === 'function' ? pendingActionVersion(b) : 0;
      dr.extrasLoading = true; var previousErrors = JSON.stringify(dr.loadErrors || {}); var documentError = dr.loadErrors && dr.loadErrors.documents;
      dr.loadErrors = quiet && documentError ? { documents: documentError } : {};
      var isFacRole = state.user && (state.user.role === 'facilitator' || state.user.role === 'approver');
      var live = ['confirmed', 'completed'].indexOf(b.status) >= 0 && !isHistory(b) && !(quiet && dr.preview404); var nreq = (live ? 1 : 0) + (isFacRole && !isHistory(b) && !quiet ? 1 : 0) + (isFacRole && b.company === 'RGAB' && !isHistory(b) ? 1 : 0);
      dr.pending = quiet ? 0 : nreq; var remaining = nreq;
      var settle = function () { remaining -= 1; if (state.drawer !== dr) return; if (dr.pending > 0) dr.pending -= 1; if (remaining <= 0) { dr.extrasLoading = false; if (!quiet || previousErrors !== JSON.stringify(dr.loadErrors)) softRender(); } };
      var failed = function (part, e) { if (state.drawer === dr) dr.loadErrors[part] = e.message || 'Could not load. Press Retry.'; };
      if (!nreq) dr.extrasLoading = false;
      // if the company offers a grading form for this interview (addendum 0.3.7), show it
      if (live) api('GET', '/ui/api/booking/' + id + '/preview').then(function (p) {
        dr.preview404 = false;
        if (!(state.drawer === dr && p)) return; var changed = false; var x = state.drawer.extra = state.drawer.extra || {};
        if (p.job_position && x.job_position !== p.job_position) { x.job_position = p.job_position; changed = true; } if (p.advisor_name && x.advisor_name !== p.advisor_name) { x.advisor_name = p.advisor_name; changed = true; }
        if (typeof p.to === 'string' && p.to.indexOf('@') > 0 && !p.placeholder && x.client_email !== p.to) { x.client_email = p.to; changed = true; }
        if (b.status === 'completed' && ['none', 'draft'].indexOf(b.assessment_status) >= 0 && p.grading && Array.isArray(p.grading.criteria) && !state.drawer.grading) { state.drawer.grading = p.grading; var gm = gradeMemo[id] || {}; var sv = p.grading.saved_grades && typeof p.grading.saved_grades === 'object' ? p.grading.saved_grades : {}; state.drawer.grades = gm.grades || sv; state.drawer.note = gm.note || (typeof p.grading.saved_note === 'string' ? p.grading.saved_note : ''); changed = true; applyIvPrefill(state.drawer); }
        var workspace = p.workspace && typeof p.workspace === 'object' && Array.isArray(p.workspace.actions) ? p.workspace : null;
        if (typeof syncPendingAction === 'function' && syncPendingAction(b, workspace, pendingReadVersion)) changed = true;
        if (JSON.stringify(dr.workspace || null) !== JSON.stringify(workspace)) { dr.workspace = workspace; changed = true; }
        if (p.branding && p.branding.name && x.branding !== p.branding.name) { x.branding = p.branding.name; changed = true; }
        if (changed) softRender();
      }).catch(function (e) { if (e && e.status === 404) { dr.preview404 = true; failed('preview', new Error(b.company + ' cannot find the details of this interview yet. It is not a problem with your screen. Tell the owner which interview it is.')); } else failed('preview', e); }).then(settle);   // a missing interview is asked about once, not every 15 seconds
      // Document listing is an audited user view. Background status refresh must not generate another view audit.
      if (isFacRole && !isHistory(b) && !quiet) api('GET', '/ui/api/booking/' + id + '/documents').then(function (dd) {
        if (state.drawer !== dr) return; var items = (dd && dd.items) || []; var x = state.drawer.extra = state.drawer.extra || {};
        var txt = items.length ? items.map(function (i) { return i.label; }).join(', ') : 'None uploaded'; state.drawer.docItems = items; x.docs = txt; softRender();
      }).catch(function (e) { failed('documents', e); }).then(settle);
      if (isFacRole && !isHistory(b) && typeof startEditPoll === 'function') startEditPoll(dr);
      if (isFacRole && !isHistory(b) && !quiet) api('GET', '/ui/api/booking/' + id + '/interviewer-score').then(function (rr) { if (state.drawer !== dr) return; dr.ivScore = rr; applyIvPrefill(dr); softRender(); }).catch(function () {});
      if (isFacRole && !isHistory(b) && ['released'].indexOf(b.assessment_status) >= 0 && !dr.recipients) api('GET', '/ui/api/booking/' + id + '/recipients').then(function (r) { if (state.drawer === dr && r) { dr.recipients = r; softRender(); } }).catch(function () {});
      if (isFacRole && b.company === 'RGAB' && !isHistory(b)) api('GET', '/ui/api/lists/confirmations?company=RGAB').then(function (r) {
        if (state.drawer !== dr) return; var sec = (r.sections || [])[0]; if (sec && sec.error) { failed('confirmations', new Error(sec.code === 'outside_hours' ? 'Confirmation details are available from 10:00 AM to 10:00 PM Dubai time.' : 'The company could not supply confirmation details. Press Retry.')); return; } var row = sec && (sec.rows || []).filter(function (q) { return q.booking_id === id; })[0]; if (!row) return;
        var x = state.drawer.extra = state.drawer.extra || {}; var st = row.cells && row.cells.state; if (st && x.confirmation !== st) { x.confirmation = st; softRender(); }
      }).catch(function (e) { failed('confirmations', e); }).then(settle);
  }
  function detailLookupNotice(booking) {
    if (!booking || !booking.details_unavailable) return null;
    var id = typeof booking.details_error_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(booking.details_error_id)
      ? booking.details_error_id : null;
    return 'Company details could not be loaded. Scheduling data below comes from the core.' + (id ? ' Support reference: ' + id + '.' : '');
  }
  function drawerEl() {
    var dr = state.drawer; if (!dr) return null;
    var close = h('button', { class: 'btn secondary', type: 'button', text: 'Close', id: 'drawer-close', onclick: function () { state.drawer = null; renderMain(); if (state.tab === 'send' || state.tab === 'today') refreshTab(true); } });
    var box = h('aside', { class: 'drawer' + (dr.shown ? ' still' : ''), role: 'dialog', 'aria-label': 'Interview details' }, close); dr.shown = true;
    if (dr.loading) { box.appendChild(h('p', { text: 'Loading...' })); return box; }
    if (dr.error) { box.appendChild(h('p', { class: 'err', role: 'alert', text: dr.error })); box.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Retry interview details', onclick: function () { openDrawer(dr.id); } })); return box; }
    if (limited()) return limitedDrawer(box, dr);
    var b = dr.b; var d = b.details || {}; var xx = dr.extra || {}; var dash = dr.pending > 0 ? 'Loading...' : '-'; var isFac = state.user.role === 'facilitator' || state.user.role === 'approver';   // facilitator and owners can act
    box.appendChild(h('h2', null, companyBadge(b.company), ' ' + (d.client_name || (dr.seeded ? 'Loading...' : 'Details unavailable'))));
    if (dr.dups && dr.dups.length) box.appendChild(h('div', { class: 'dupwarn', role: 'alert' }, h('strong', { text: 'Possible duplicate: this client has another interview with ' + b.company + '.' }),
      h('ul', null, dr.dups.map(function (x) { return h('li', { text: dupText(x) }); })), h('p', { text: 'Use ONE interview for the result. Do not release or send a second result for the same client. Tell the owner if both should stay.' })));
    var relationship = isFac && dr.workspace && dr.workspace.relationship;
    if (relationship) {
      var linked = relationship.linked_interview;
      var label = relationship.description || statusLabel(relationship.relationship);
      box.appendChild(h('div', { class: 'card' },
        h('h3', { text: 'Relationship to a previously interviewed client' }),
        h('p', { text: label }),
        linked ? h('p', { text: linked.client_name + ' was interviewed on ' + localDate(linked.interview_at) + ' at ' + localTime(linked.interview_at) + ' Dubai. Interview result: ' + (linked.result || 'Result unavailable') + '.' }) : null));
    }
    var pendingCard = pendingActionCard(b); if (pendingCard) box.appendChild(pendingCard);
    var lb = lockBanner(dr); if (lb) box.appendChild(lb);
    var vb = viewBanner(dr); if (vb) box.appendChild(vb);
    var where = whereCard(b); if (where) box.appendChild(where);
    var zm = isFac && !dr.seeded ? zoomCard(b) : null; if (zm) box.appendChild(zm);
    var steps = stepsCard(b, dr); if (steps) box.appendChild(steps);
    var ivCard = ivAiraCard(dr); if (ivCard) box.appendChild(ivCard);
    var detailNotice = detailLookupNotice(b); if (detailNotice) box.appendChild(h('p', { class: 'note', text: detailNotice }));
    var rows = [['Interview', localDate(b.start) + ' ' + localTime(b.start) + '-' + localTime(b.end) + ' (Dubai)'], ['Interview status', statusLabel(b.status)], ['Job position', d.job_position || xx.job_position || dash], ['Program applied', d.program_applied || dash, !d.program_applied && !(dr.pending > 0)], ['Country applied', d.country_applied || dash], ['Salary', d.salary || dash], ['Nationality', d.nationality || dash],
      [b.company === 'RGAB' ? 'Counselor' : 'Advisor', d.advisor_name || xx.advisor_name || dash],
      ['Client e-mail', d.client_email || xx.client_email || dash],
      ].concat(d.client_mobile ? [['Client mobile', d.client_mobile]] : [], d.client_whatsapp ? [['Client WhatsApp', d.client_whatsapp]] : [], [
      ['Documents', d.documents ? 'Passport: ' + d.documents.passport + ', CV: ' + d.documents.cv : (xx.docs || dash)], ['Assessment status', ASSESS[b.assessment_status]],
      [b.company === 'RGAB' ? 'Counselor confirmation' : 'Advisor confirmation', d.advisor_confirmation ? d.advisor_confirmation.replace('_', ' ') : (xx.confirmation || (b.assessment_status === 'approved' ? 'Confirmed' : dash))], ['Verification', d.verification_status || 'Not provided by ' + b.company], ['Result release', d.result_release ? d.result_release.replace('_', ' ') : 'Not provided by ' + b.company],
      ['Company branding', d.branding || xx.branding || dash]]);
    if (Array.isArray(d.info)) d.info.forEach(function (line) { if (line && line.label && line.value) rows.push([line.label, line.value]); });
    var dl = h('dl', { class: 'kv' }); rows.forEach(function (r) { dl.appendChild(h('dt', { text: r[0] })); dl.appendChild(h('dd', { class: r[2] ? 'missing' : '', text: r[2] ? 'MISSING - ' + b.company + ' has not sent the program applied' : r[1] })); }); box.appendChild(dl);
    if (d.assessment) box.appendChild(h('p', { class: window.PIC_ENV === 'live' ? 'note' : 'mark', text: 'Template: ' + ((d.assessment.template && (d.assessment.template.label || d.assessment.template.id)) || '-') }));
    if (isFac && !isHistory(b)) box.appendChild(docsCard(b, dr));
    var msg = h('p', { class: 'err', id: 'drawermsg', role: 'alert' });
    if (isFac && !isHistory(b)) box.appendChild(workflowCard(b, dr));
    if (dr.loadErrors && Object.keys(dr.loadErrors).length) box.appendChild(h('div', { class: 'workflow-warning', role: 'status' },
      h('strong', { text: 'Some company details could not be checked' }),
      Object.keys(dr.loadErrors).map(function (key) { return h('p', { text: key + ': ' + dr.loadErrors[key] }); })));
    box.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Refresh company details', onclick: function () { openDrawer(b.id); } }));
    var lockedByOther = !!(dr.edit && !dr.edit.mine);
    function rememberGrades() { gradeMemo[b.id] = { grades: dr.grades, note: dr.note || '' }; queueBox('grading', b.id, { grades: dr.grades, note: dr.note || '' }, document.getElementById('grade-draft-msg')); }
    function run(action) {
      var payload = { action: action };
      if (action === 'mark_not_completed') { payload.params = { disposition_code: 'client_disconnected_no_rejoin' }; payload.note = INCOMPLETE_EXPLANATION; }
      if (dr.grading && (action === 'save_draft' || action === 'submit')) {
        var gv = {}; var bad = null; dr.grading.criteria.forEach(function (c) { var v = dr.grades[c.id]; if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > c.max) bad = c; else gv[c.id] = v; });
        if (bad) { msg.className = 'err'; msg.textContent = 'Enter a number from 0 to ' + bad.max + ' for ' + bad.label + '.'; return Promise.resolve(); }
        var need = action === 'submit' ? (dr.grading.submit_note_min_length || 0) : 0;
        if (need && (!dr.note || dr.note.trim().length < need)) { msg.className = 'err'; msg.textContent = 'Write a note of at least ' + need + ' characters before you submit.'; return Promise.resolve(); }
        payload.grades = gv; if (dr.note && dr.note.trim()) payload.note = dr.note.trim();
      }
      var pre = (action === 'submit' && dr.grading && b.assessment_status === 'none' && dr.grading.supports_draft !== false) ? api('POST', '/ui/api/booking/' + b.id + '/action', { action: 'save_draft', grades: payload.grades, note: payload.note }) : Promise.resolve();   // one press: save the draft, then submit
      return pre.then(function () { return api('POST', '/ui/api/booking/' + b.id + '/action', payload); }).then(function (reply) { if (action === 'submit') { delete gradeMemo[b.id]; if (dr.drafts) delete dr.drafts.grading; saveBox('grading', b.id, null).catch(function () {}); } if (recordCompanyAction(b, action, reply)) softRender(); return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (x) {
        if (x.code === 'not_applicable' || /Interview Workspace/.test(String(x.message))) { msg.className = 'note'; msg.textContent = b.company + ' records grades in its own Interview Workspace and does not accept them from the Command Center yet. The request to allow it here has been sent to ' + b.company + '; until it is switched on, save or submit this assessment in the ' + b.company + ' Interview Workspace.'; return; }
        msg.className = 'err'; msg.textContent = friendlyError(x, b);
      });
    }
    var nextAction = '';
    function act(label, action, enabled) {
      if (dr.seeded) enabled = false;   // the company's answer has not arrived yet: nothing is pressed on a half-loaded card
      return h('button', { class: 'btn secondary' + (enabled ? (action === nextAction ? ' next' : '') : ' locked'), type: 'button', text: label, disabled: !enabled, 'aria-disabled': enabled ? null : 'true', title: enabled ? '' : (action === 'mark_not_completed' ? 'Available once the interview time has started.' : 'Not available yet. See "Next step" above the buttons.'), 'data-action': action, onclick: function () { if (action === 'request_advisor_confirmation') confirmAdvisor(b, d, function () { run(action); }); else if (action === 'mark_not_completed' && dr.pending <= 0 && !(dr.workspace && Array.isArray(dr.workspace.actions) && dr.workspace.actions.some(function (a) { return a.id === 'mark_not_completed'; }))) { msg.className = 'err'; msg.textContent = b.company + ' does not offer "Interview Not Completed" for this interview right now. What to do: press "Refresh company details" and try once more. If it still is not offered, tell the owner which interview it is (' + b.company + ' must switch it on). Do not use "Mark no-show" unless the client really did not come to the Zoom interview.'; }
          else if (action === 'mark_not_completed') askDialog({ title: 'Interview Not Completed', text: INCOMPLETE_EXPLANATION, kind: 'confirm' }).then(function (answer) { if (answer) run(action); }); else run(action); } });
    }
    var gate = isFac && !isHistory(b) ? staffSteps(b, dr) : null;
    if (dr.grading && !isHistory(b) && b.status !== 'not_completed') {
      var fixed = dr.ivScore && dr.ivScore.score && !dr.ivMismatch && dr.grading.criteria.every(function (c) { return typeof dr.ivScore.score.grades[c.id] === 'number'; }) ? dr.ivScore.score.grades : null; if (fixed) dr.grading.criteria.forEach(function (c) { dr.grades[c.id] = fixed[c.id]; });   // once the interviewer has scored, these marks are not typed again
      var gcrit = dr.grading.criteria; var gmax = dr.grading.total_max || gcrit.reduce(function (n, c) { return n + c.max; }, 0); var gtotal = h('strong', { id: 'grade-total', text: '0 / ' + gmax });
      var gsum = function () { var t = 0; gcrit.forEach(function (c) { var v = dr.grades[c.id]; if (typeof v === 'number' && isFinite(v)) t += v; }); gtotal.textContent = t + ' / ' + gmax + (dr.grading.pass_mark ? ' (pass mark ' + dr.grading.pass_mark + ')' : ''); };
      box.appendChild(h('div', { class: 'card gradecard' }, h('h3', { text: 'Assessment grades' }), fixed ? h('p', { class: 'note', id: 'grades-fixed', text: 'These are the interviewer\'s marks. They cannot be typed here. To change one, press "Amend the score" on the score card above and write the reason.' }) : null,
        gcrit.map(function (c) { return h('div', { class: 'field' }, h('label', { for: 'gr-' + c.id, text: c.label + ' (0 to ' + c.max + ')' }), h('input', { type: 'number', disabled: !!fixed || lockedByOther || !!(gate && !gate.scored), id: 'gr-' + c.id, min: '0', max: String(c.max), step: '1', value: typeof dr.grades[c.id] === 'number' ? String(dr.grades[c.id]) : '', oninput: function (e) { dr.grades[c.id] = e.target.value === '' ? undefined : Number(e.target.value); gsum(); rememberGrades(); } })); }),
        h('div', { class: 'field' }, h('label', { for: 'gr-note', text: dr.grading.submit_note_min_length ? 'Note (required to submit, at least ' + dr.grading.submit_note_min_length + ' characters)' : 'Note (optional)' }), h('textarea', { disabled: lockedByOther || !!(gate && !gate.scored), id: 'gr-note', rows: '3', maxlength: '2000', oninput: function (e) { dr.note = e.target.value; rememberGrades(); } }, dr.note || '')),
        h('p', null, 'Total: ', gtotal), h('div', { class: 'ivsubmit' }, h('button', { class: 'btn secondary', type: 'button', id: 'grade-draft', text: 'Save draft', disabled: lockedByOther, onclick: function () { rememberGrades(); flushBoxes(); } }), h('span', { class: 'note', id: 'grade-draft-msg', role: 'status' })), h('p', { class: 'note', text: 'Your grades stay while you work. "Submit assessment" also saves the draft for you, so you type them once. The company checks the grades with its own rules.' })));
      gsum();
    }
    if (isHistory(b)) {
      box.appendChild(h('p', { class: 'note history-note', text: 'Handled in the ' + b.company + ' portal, before the Command Center. Grades, the Counselor confirmation and the result e-mail for this interview stay in ' + b.company + '. Shown here as history only; nothing can be sent from here.' }));
    } else if (isFac) {
      var done = b.status === 'completed'; var sched = b.status === 'confirmed'; var adv = b.company === 'RGAB' ? 'Counselor' : 'advisor';
      var as = b.assessment_status; var nextStep = b.status === 'not_completed' ? INCOMPLETE_EXPLANATION + ' Ask the owning company to follow up or rebook; this interview cannot release an assessment.' : b.status === 'cancelled' || b.status === 'no_show' ? 'This interview was ' + (b.status === 'no_show' ? 'marked no-show' : 'cancelled') + '. Nothing more to press.'
        : sched ? 'Next step: when the interview is over, press "Mark interview completed" (or "Mark no-show"). The other buttons stay grey until then.'
        : as === 'none' ? 'Next step: enter the grades (and a note), then press "Submit assessment". It saves the draft for you, so you type the grades once.'
        : as === 'draft' ? 'Next step: check the grades (they are kept) and the note, then press "Submit assessment". "Send to ' + adv + ' for confirmation" turns on after you submit.'
        : as === 'submitted' ? 'Next step: press "Send to ' + adv + ' for confirmation".'
        : as === 'awaiting_advisor' ? 'Sent. Now waiting for the ' + adv + ' to confirm. Nothing to press until the ' + adv + ' answers; "Release result" turns on after that.'
        : as === 'approved' ? resultReleaseState(b, dr).text
        : as === 'released' ? 'The result was released to ' + b.company + '. Check the sending schedule below and Results sent for sending and delivery reports. Do not release it again.' : '';
      nextAction = sched ? 'complete_interview' : as === 'none' ? 'submit' : as === 'draft' ? 'submit' : as === 'submitted' ? 'request_advisor_confirmation' : as === 'approved' ? 'release' : '';
      var ri = relInfo(b); if (ri && as !== 'awaiting_advisor') nextStep = ri.done ? 'The result was released. Nothing more to press.' : 'The release is already requested. Wait for ' + b.company + ' to report the e-mail sent. Do not press Release again.';
      if (nextStep) box.appendChild(h('p', { class: 'nextstep', role: 'status', text: nextStep }));
      if (ri) box.appendChild(h('div', { class: 'confnote relcard', role: 'status', id: 'relcard' }, h('strong', { text: ri.title + '. ' }), h('span', { text: ri.text })));
      if (isFac && !isHistory(b)) box.appendChild(h('p', { class: 'note legend', text: 'Green outline = press this one now. Dashed grey with a lock = not available yet.' }));
      if (isFac && !isHistory(b)) box.appendChild(h('details', { class: 'btnhelp' }, h('summary', { text: 'What do these buttons do?' }), h('ul', null,
        h('li', null, h('b', { text: 'Mark interview completed / Mark no-show: ' }), 'say what happened in the interview.'),
        h('li', null, h('b', { text: 'Submit assessment: ' }), 'sends the interviewer\'s score to the company. "Save draft" only keeps it, it does not send it.'),
        h('li', null, h('b', { text: 'Send to ' + adv + ' for confirmation: ' }), 'asks the ' + adv.toLowerCase() + ' to confirm the result. Wait for their answer.'),
        h('li', null, h('b', { text: 'Release result: ' }), 'tells the company to e-mail the result to the client. Press it ONCE. The box "Where is this result?" then shows sent, delivered, opened or not delivered.'),
        h('li', null, h('b', { text: 'Resend Result: ' }), 'sends the e-mail again (use it only if it was NOT DELIVERED or the client lost it).'))));
      box.appendChild(h('div', { class: 'actions' },
        act('Mark interview completed', 'complete_interview', sched), act('Mark no-show', 'mark_no_show', sched),
        act('Interview Not Completed', 'mark_not_completed', sched && Date.parse(b.start) <= Date.now()),
        (dr.grading && dr.grading.supports_draft === false) ? null : act('Save assessment draft', 'save_draft', done && b.assessment_status === 'none' && !lockedByOther && !(gate && !gate.scored)),
        act('Submit assessment', 'submit', done && !lockedByOther && !(gate && !gate.checked) && (b.assessment_status === 'draft' || (!!dr.grading && b.assessment_status === 'none'))),
        act('Send to ' + adv + ' for confirmation', 'request_advisor_confirmation', done && b.assessment_status === 'submitted'),
        h('button', { class: 'btn' + (resultReleaseState(b, dr).ready ? ' next' : ' locked'), type: 'button', id: 'release-btn', text: 'Release result', disabled: !resultReleaseState(b, dr).ready, title: resultReleaseState(b, dr).text, onclick: function () { confirmRelease(b, msg); } })));
      box.appendChild(flagsCard(b, dr, adv, msg));
      if (b.company === 'RGOS' && !isHistory(b)) box.appendChild(salaryCard(b, msg));
    } else box.appendChild(h('p', { class: 'note', text: 'Read-only access (' + state.user.role + ').' }));
    var trk = trackingCard(b); if (trk && !isHistory(b)) box.appendChild(trk);
    if (!isHistory(b)) box.appendChild(h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', id: 'preview-btn', text: 'Preview assessment form (' + b.company + ' branding)', onclick: function () { showPreview(b, msg); } })));
    box.appendChild(msg);
    var wsCard = workspaceCard(b, dr, msg); if (wsCard) box.appendChild(wsCard);
    var histList = h('ul', { class: 'timeline' }, (b.events || []).map(function (e) { return h('li', { text: localDate(e.at) + ' ' + localTime(e.at) + ' - ' + e.event.replace(/_/g, ' ') }); }));
    box.appendChild(foldBox('History (' + (b.events || []).length + ')', [histList], false));   // owner, 19 Dec: history is folded, it only takes space when opened
    return tidyDrawer(box);
  }
  // owner, 19 Dec: the interview panel is compact: what matters is open, the rest folds. A folded part keeps its open or closed state while the panel refreshes itself.
  function foldBox(title, nodes, open) {
    state.dfold = state.dfold || {}; var det = h('details', { class: 'dfold' }, h('summary', { text: title }));
    (Array.isArray(nodes) ? nodes : [nodes]).forEach(function (n) { if (n) det.appendChild(n); });
    var key = title.replace(/\s*\(.*$/, ''); det.open = state.dfold[key] != null ? state.dfold[key] : !!open;
    det.addEventListener('toggle', function () { state.dfold[key] = det.open; });
    return det;
  }
  function tidyDrawer(box) {
    try {
      var fold = function (sel, title, open) { var n = box.querySelector(sel); if (!n || n.closest('.dfold')) return; var det = foldBox(title, [], open); n.parentNode.insertBefore(det, n); det.appendChild(n); };
      var anchor = box.querySelector(':scope > .wherecard, :scope > .stepscard, :scope > .ivaira, :scope > dl.kv');   // the next step and its buttons come first, right after the alerts
      var rb = box.querySelector(':scope > .actions #release-btn'); var acts = rb ? rb.parentNode : null;
      if (anchor) [box.querySelector(':scope > p.nextstep'), box.querySelector(':scope > #relcard'), box.querySelector(':scope > p.legend'), box.querySelector(':scope > details.btnhelp'), acts].forEach(function (n) { if (n && n !== anchor) box.insertBefore(n, anchor); });
      var dl = box.querySelector(':scope > dl.kv');
      if (dl) {   // the facts that matter stay; the rest sits under "More details"
        var keep = /^(Interview|Interview status|Job position|Program applied|Country applied|Salary|Advisor|Counselor|Documents|Assessment status|Advisor confirmation|Counselor confirmation|Client e-mail|Client mobile|Client WhatsApp)$/;
        var main = h('dl', { class: 'kv' }); var more = h('dl', { class: 'kv' }); var kids = Array.prototype.slice.call(dl.children);
        for (var i = 0; i + 1 < kids.length; i += 2) (keep.test(kids[i].textContent.trim()) ? main : more).appendChild(kids[i]), (keep.test(kids[i].textContent.trim()) ? main : more).appendChild(kids[i + 1]);
        dl.parentNode.insertBefore(main, dl); dl.remove();
        if (more.children.length) { var det = foldBox('More details (' + more.children.length / 2 + ')', [more], false); main.parentNode.insertBefore(det, main.nextSibling); }
      }
      fold('.card.tracking', 'Full tracking list with times', false);
      fold('.interview-workflow', 'Company workflow and guidance', false);
      // owner, 24 Dec: resend and change of e-mail must be in plain sight, not inside the folded section. The buttons are moved, so their handlers stay.
      var wsc = box.querySelector(':scope > .card.workspace'); var st = wsc && wsc.querySelector('.mail-status');
      if (st) {
        // owner, 26 Dec: every sending button (Send now, resend, send time, cancel, address) stays up here
        var mv = Array.prototype.filter.call(wsc.querySelectorAll('#send-queued-now, [data-ws]'), function (x) { return x.id === 'send-queued-now' || /result|email|recipient|requeue|send/.test(x.getAttribute('data-ws')); });
        var msgEl = box.querySelector('#drawermsg'); var facts = box.querySelector(':scope > dl.kv');
        // owner, 26 Dec: the plain resend names the address it goes to, so it cannot be mistaken for the corrected one
        var dt = Array.prototype.find.call(box.querySelectorAll('dl.kv dt'), function (x) { return x.textContent.trim() === 'Client e-mail'; }); var addr = dt && dt.nextElementSibling ? dt.nextElementSibling.textContent.trim() : '';
        if (/@/.test(addr)) mv.forEach(function (x) { if (x.getAttribute('data-ws') === 'result_email_resend') x.textContent = 'Resend to ' + addr; });
        var rm = h('div', { class: 'card resultmail' }, h('h3', { text: 'Result e-mail' }), h('p', null, h('strong', { text: (st.querySelector('strong') || st).textContent })),
          mv.length ? h('div', { class: 'actions' }, mv) : h('p', { class: 'note', text: 'No send or resend option is offered by the company for this interview right now.' }));
        if (mv.length && msgEl) rm.appendChild(msgEl);
        var top = mv.length ? box.querySelector(':scope > p.nextstep') || box.querySelector(':scope > #relcard') : null;   // owner, 26 Dec: the Resend buttons sit at the top, not far down the panel
        if (top) box.insertBefore(rm, top); else if (facts) box.insertBefore(rm, facts.nextSibling); else box.insertBefore(rm, wsc);
      }
      fold('.card.workspace', 'Sending schedule and company functions', false);
    } catch (e) { /* the panel stays as built */ }
    return box;
  }
  // Tolerant of what each company's system returns: missing fields show a dash; "brand_matches_company" blocks only when a company says false.
  function brandOk(p) { return !p.template || p.template.brand_matches_company !== false; }
  function disposePreviews(box) {
    Array.prototype.forEach.call(box.querySelectorAll('iframe.previewframe'), function (fr) { if (fr.__disposePreview) fr.__disposePreview(); });
  }
  function previewBlock(p) {
    if (typeof p.html === 'string' && p.html.trim() && p.html.length <= 400000) {   // company HTML stays inside the isolated, network-blocked frame
      var status = h('p', { class: 'note', role: 'status', text: 'Loading the result e-mail design...' });
      var frameUrl = 'preview-frame.html?v=20261022p2';
      var fr = h('iframe', { class: 'previewframe', src: frameUrl, sandbox: 'allow-scripts', loading: 'eager', fetchpriority: 'high', title: 'The result e-mail as it will be sent', 'data-preview-stage': 'created', 'data-preview-attempt': '1', 'data-preview-revision': '20261022p2', 'data-preview-ready': 'false', 'data-preview-loaded': 'false' });
      var timer; var disposed = false; var rendered = false; var automaticRetried = false; var attempt = 1; var stage = 'created';
      var retry = h('button', { class: 'btn secondary', type: 'button', text: 'Retry design', hidden: true, onclick: function () {
        restart(false);
      } });
      function mark(next) { stage = next; fr.setAttribute('data-preview-stage', next); }
      function fail(reason) { clearTimeout(timer); fr.setAttribute('data-preview-last-stage', stage); fr.setAttribute('data-preview-failure', reason); mark('failed'); status.className = 'err'; status.textContent = 'The design could not be displayed. Retry the design; nothing has been sent.'; retry.hidden = false; }
      function restart(automatic) {
        if (disposed) return;
        clearTimeout(timer); rendered = false; attempt++; fr.setAttribute('data-preview-attempt', String(attempt)); fr.setAttribute('data-preview-ready', 'false'); fr.setAttribute('data-preview-loaded', 'false'); fr.removeAttribute('data-preview-failure'); fr.removeAttribute('data-preview-last-stage');
        mark(automatic ? 'automatic_retry' : 'manual_retry'); status.className = 'note';
        status.textContent = automatic ? 'The preview is taking longer. Retrying once; nothing is being sent.' : 'Loading the result e-mail design...'; retry.hidden = true;
        fr.src = frameUrl + '&attempt=' + attempt + '&retry=' + Date.now(); arm();
      }
      function recover(reason) { if (!automaticRetried) { automaticRetried = true; restart(true); } else fail(reason); }
      function arm() { clearTimeout(timer); timer = setTimeout(function () { if (!disposed && !rendered) recover('timeout'); }, 10000); }
      function send() { try { fr.contentWindow.postMessage({ html: p.html, attempt: attempt }, '*'); mark('html_sent'); } catch (e) { fail('message_send_error'); } }
      function receive(ev) {
        if (disposed || ev.source !== fr.contentWindow || !ev.data) return;
        if (ev.data.attempt !== attempt || ev.data.revision !== '20261022p2') return;
        if (ev.data.preview === 'ready') { fr.setAttribute('data-preview-ready', 'true'); mark('renderer_ready'); send(); return; }
        if (ev.data.preview === 'stage' && ['parsing_html', 'sanitizing_html'].indexOf(ev.data.stage) >= 0) mark(ev.data.stage);
        if (ev.data.preview === 'error') { fail('renderer_error'); return; }
        if (ev.data.preview === 'rendered' && typeof ev.data.h === 'number' && isFinite(ev.data.h)) {
          rendered = true; mark('rendered'); fr.removeAttribute('data-preview-failure'); fr.removeAttribute('data-preview-last-stage');
          fr.style.height = Math.min(Math.max(ev.data.h + 8, 160), 1600) + 'px'; clearTimeout(timer);
          status.className = 'note'; status.textContent = 'Result e-mail design loaded. Preview only; nothing has been sent.'; retry.hidden = true;
        }
      }
      fr.addEventListener('load', function () { if (!disposed && !rendered) { fr.setAttribute('data-preview-loaded', 'true'); mark('frame_loaded'); send(); } });
      fr.addEventListener('error', function () { if (!disposed && !rendered) recover('frame_load_error'); }); window.addEventListener('message', receive); arm();
      fr.__disposePreview = function () { disposed = true; clearTimeout(timer); window.removeEventListener('message', receive); };
      return h('div', { class: 'brandbox brand-' + p.company },
        h('dl', { class: 'kv' }, h('dt', { text: 'From' }), h('dd', { text: p.from || '-' }), h('dt', { text: 'To' }), h('dd', { text: p.to || '-' }), h('dt', { text: 'Subject' }), h('dd', { text: p.subject || '-' })),
        status, retry, fr, h('p', { class: 'note', text: [(p.branding || {}).signature, p.delivery].filter(Boolean).join(' | ') }),
        brandOk(p) ? null : h('p', { class: 'err', text: 'BLOCKED: this assessment is bound to a template of another company. It cannot be sent.' }));
    }
    var tpl = p.template || {}; var br = p.branding || {}; var secs = Array.isArray(p.sections) ? p.sections : [];
    var empty = !secs.length && !tpl.label && !tpl.id;
    return h('div', { class: 'brandbox brand-' + p.company },
      h('p', { class: 'err preview-unavailable', role: 'status', text: 'Result e-mail design unavailable: ' + p.company + ' has not supplied a displayable design for this interview. The information below is an assessment summary, not the e-mail design. Ask ' + p.company + ' to check its result preview.' }),
      h('div', { class: 'brandhead' }, h('strong', { text: br.name || p.company }), br.letterhead && br.letterhead !== br.name ? h('span', { text: ' ' + br.letterhead }) : null),
      h('dl', { class: 'kv' },
        h('dt', { text: 'From' }), h('dd', { text: p.from || '-' }), h('dt', { text: 'To' }), h('dd', { text: p.to || '-' }),
        h('dt', { text: 'Client' }), h('dd', { text: p.client_name || '-' }), h('dt', { text: 'Job position' }), h('dd', { text: p.job_position || '-' }),
        h('dt', { text: 'Advisor' }), h('dd', { text: p.advisor_name || '-' }),
        h('dt', { text: 'Template' }), h('dd', { text: tpl.label || tpl.id || '-' })),
      secs.length ? h('ul', null, secs.map(function (x) { return h('li', { text: x }); })) : null,
      empty ? h('p', { class: 'note', text: 'No assessment result is recorded for this interview yet, so there is nothing to show. The company system fills this in once the result exists.' }) : null,
      h('p', { class: 'note', text: [br.signature, p.delivery].filter(Boolean).join(' | ') }),
      brandOk(p) ? null : h('p', { class: 'err', text: 'BLOCKED: this assessment is bound to a template of another company. It cannot be sent.' }));
  }
  // The client's uploaded documents, side by side. Fetched live from the owning company when opened; nothing is stored here and every view is audited.
  // 4: the documents are listed on the card itself, one button for each (CV, passport), not hidden behind one side-by-side button
  function docsCard(b, dr) {
    var items = dr.docItems; var err = dr.loadErrors && dr.loadErrors.documents;
    var kids = [h('h3', { text: 'Client documents' })];
    if (!items) kids.push(h('p', { class: 'note', text: err ? 'The documents could not be loaded. Press "Refresh company details".' : 'Loading the list of documents...' }));
    else if (!items.length) kids.push(h('p', { class: 'note', text: b.company + ' has no uploaded documents for this interview (or has not switched on document viewing from the Command Center).' }));
    else kids.push(h('div', { class: 'actions docbuttons' }, items.map(function (i) { return h('button', { class: 'btn', type: 'button', 'data-doc': i.id, text: 'Open ' + i.label, onclick: function () { showDocuments(b, i.id); } }); })));
    kids.push(h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', id: 'docs-btn', text: 'View uploaded documents side by side', onclick: function () { showDocuments(b); } })));
    return h('div', { class: 'card doccard' }, kids);
  }
  // 6: where the assessment is, in the four steps the processing team asked for, then what happened to the e-mail
  // owner, 15 Dec: one plain answer to "was the result sent, delivered, opened, did it bounce?"
  function whereCard(b) {
    if (!b || isHistory(b) || b.status !== 'completed') return null;
    var ev = b.events || []; var at = {}; ev.forEach(function (e) { if (!at[e.event]) at[e.event] = e.at; });
    var ri = b.release_info || {}; var rank = { none: 0, draft: 1, submitted: 2, awaiting_advisor: 3, approved: 4, released: 5 }[b.assessment_status] || 0;
    if (!ri.requested && !ri.released_at && !at.result_email_sent && rank < 5) return null;
    var f = function (t) { return localDate(t) + ' ' + localTime(t) + ' (Dubai)'; }; var who = b.company === 'RGAB' ? 'counselor' : 'advisor'; var now = Date.now();
    var tone, head, text, todo = null;
    var answered = at.result_accepted || at.result_rejected; var delivered = at.result_email_delivered || at.result_opened || answered; var bounced = at.result_email_bounced && !delivered;
    if (answered) { tone = at.result_accepted ? 'ok' : 'bad'; head = at.result_accepted ? 'The client ACCEPTED' : 'The client DECLINED'; text = 'Answered on ' + f(answered) + '. Nothing more to do here.'; }
    else if (bounced) { tone = 'bad'; head = 'NOT DELIVERED: the e-mail bounced'; text = 'It did not reach the client (' + f(at.result_email_bounced) + ').'; todo = 'What to do: ask the ' + who + ' for the client\'s correct e-mail or WhatsApp, then use "Correct e-mail and resend" in the "Result e-mail" box at the top. Tell the ' + who + ' so they call the client.'; }
    else if (at.result_opened) { tone = 'warn'; head = 'Opened, no answer yet'; text = 'The client opened the result on ' + f(at.result_opened) + ' but has not accepted or declined.' + (at.result_email_sent && now - Date.parse(at.result_email_sent) > 7 * 86400000 ? ' It is more than 7 days: the ' + who + ' should call the client.' : ''); }
    else if (delivered) { tone = 'warn'; head = 'Delivered, not opened yet'; text = 'The e-mail reached the client on ' + f(at.result_email_delivered) + '. The client has not opened it.' + (now - Date.parse(at.result_email_delivered) > 2 * 86400000 ? ' It is over 2 days: ask the ' + who + ' to message the client.' : ''); }
    else if (at.result_email_sent) { tone = 'warn'; head = 'E-mail SENT, delivery not confirmed yet'; text = 'The e-mail went out on ' + f(at.result_email_sent) + '. ' + b.company + ' has not yet said whether it arrived.' + (now - Date.parse(at.result_email_sent) > 24 * 3600000 ? ' More than a day with no delivery report: tell the owner.' : ''); }
    else if (ri.released_at && ri.scheduled_for && Date.parse(ri.scheduled_for) > now) { tone = 'warn'; head = 'Waiting: the e-mail has not gone yet'; text = 'It goes to the client on ' + f(ri.scheduled_for) + ', by itself. Released on ' + f(ri.released_at) + '.'; }
    else if (ri.released_at) { tone = 'warn'; head = 'Released, e-mail not reported yet'; text = 'Released on ' + f(ri.released_at) + '. ' + b.company + ' has not reported the e-mail sent.' + (now - Date.parse(ri.released_at) > 26 * 3600000 ? ' It is over a day: tell the owner.' : ''); }
    else if (ri.requested) { tone = 'warn'; head = 'Release pressed, e-mail not sent yet'; text = 'You pressed Release on ' + f(ri.last_requested_at) + '. ' + (ri.scheduled_for ? (Date.parse(ri.scheduled_for) > now ? 'The e-mail goes out about ' + f(ri.scheduled_for) + '.' : 'The e-mail was due ' + f(ri.scheduled_for) + '.') : '') + ' Do not press Release again.'; if (ri.scheduled_for && now - Date.parse(ri.scheduled_for) > 3 * 3600000) todo = 'It is more than 3 hours late: tell the owner.'; }
    else return null;
    return h('div', { class: 'card wherecard ' + tone, role: 'status', id: 'wherecard' }, h('h3', { text: 'Where is this result?' }), h('p', { class: 'whead', text: head }), h('p', { text: text }), todo ? h('p', { class: 'err', text: todo }) : null,
      h('p', { class: 'note', text: 'Stages: released, e-mail sent, delivered, opened, client answered. See the full list under "Assessment tracking" below.' }));
  }
  function trackingCard(b) {
    if (!b || (b.status !== 'completed' && (!b.assessment_status || b.assessment_status === 'none'))) return null;
    var ev = b.events || []; var at = {};
    ev.forEach(function (e) { var k = e.event === 'assessment_status' ? 'a_' + ((e.detail || {}).to || '') : e.event; if (!at[k]) at[k] = e.at; });
    var rank = { none: 0, draft: 1, submitted: 2, awaiting_advisor: 3, approved: 4, released: 5 }[b.assessment_status] || 0;
    var steps = [['Interview held', b.status === 'completed' || rank > 0, at.completed],
      ['Assessment submitted', rank >= 2, at.a_submitted],
      ['Under review (waiting for the ' + (b.company === 'RGAB' ? 'Counselor' : 'advisor') + ' to confirm)', rank >= 4, at.a_awaiting_advisor, rank === 3],
      ['Completed (confirmed, ready to release)', rank >= 4, at.a_approved],
      ['Results released', rank >= 5, at.result_released || at.a_released],
      ['E-mail sent', !!at.result_email_sent, at.result_email_sent],
      ['E-mail delivered', !!at.result_email_delivered, at.result_email_delivered],
      ['Opened by the client', !!at.result_opened, at.result_opened],
      ['Client answered (' + (at.result_rejected ? 'declined' : 'accepted') + ')', !!(at.result_accepted || at.result_rejected), at.result_accepted || at.result_rejected]];
    var rc = state.drawer && state.drawer.recipients; var ROLE = { client: 'the client', counselor: 'the Counselor', advisor: 'the advisor', team_leader: 'the Team Leader', sales_advisor: 'the client\'s sales advisor', management: 'management', other: 'others' };
    var missingRoles = rc && Array.isArray(rc.roles) ? (rc.required || []).filter(function (r) { return rc.roles.indexOf(r) < 0; }) : [];
    var rcNote = rc && rc.sent ? (Array.isArray(rc.roles) ? 'Sent to: ' + rc.roles.map(function (r) { return ROLE[r] || r; }).join(', ') + '.' : 'The company has not said who was on the e-mail yet.') : '';
    var resends = ev.filter(function (e) { return e.event === 'result_send_requested'; });
    var firstOpen = -1; steps.forEach(function (s, i) { if (!s[1] && firstOpen < 0) firstOpen = i; });
    var sum = null;   // owner, 21 Dec: Aira and the Super Admin must see at a glance: sent or not, the wait, when sent, opened, accepted / declined / no answer
    if (rank >= 5 || at.result_email_sent) {
      var rel = at.result_released || at.a_released; var sentAt = at.result_email_sent; var HR = 3600000; var lines = [];
      var plan = rel && (b.company === 'RGOS' || b.company === 'RGAB') ? null : null;
      lines.push(sentAt ? 'SENT to the client on ' + localDate(sentAt) + ' at ' + localTime(sentAt) + ' (Dubai).' : 'NOT SENT yet. ' + (b.assessment_status === 'released' ? 'It is released and waiting for its send time.' : 'It has not been released.'));
      if (rel && sentAt) { var hrs = (Date.parse(sentAt) - Date.parse(rel)) / HR; if (isFinite(hrs) && hrs >= 0) lines.push('Waited ' + (hrs < 1 ? Math.max(1, Math.round(hrs * 60)) + ' minutes' : (Math.round(hrs * 10) / 10) + ' hours') + ' between release (' + localDate(rel) + ' ' + localTime(rel) + ') and sending' + (hrs < 1 ? ' (sent right away)' : '') + '.'); }
      var rsn = ev.filter(function (e) { return e.event === 'result_send_requested' || (e.detail && e.detail.reason && e.detail.send_now); }).pop(); if (rsn && rsn.detail && rsn.detail.reason) lines.push('Sent early by a person. Reason: ' + rsn.detail.reason);
      if (sentAt) { var ans = at.result_accepted || at.result_rejected; var days = Math.floor((Date.now() - Date.parse(sentAt)) / (24 * HR));
        lines.push(at.result_email_bounced ? 'BOUNCED: the e-mail did not arrive. Tell the owner.' : at.result_email_delivered ? 'Delivered on ' + localDate(at.result_email_delivered) + ' ' + localTime(at.result_email_delivered) + '.' : 'Delivery not confirmed yet.');
        lines.push(at.result_opened ? 'OPENED by the client on ' + localDate(at.result_opened) + ' at ' + localTime(at.result_opened) + '.' : 'NOT OPENED yet' + (days >= 1 ? ' (' + days + ' day' + (days === 1 ? '' : 's') + ' since sending)' : '') + '.');
        lines.push(at.result_accepted ? 'ACCEPTED by the client on ' + localDate(at.result_accepted) + ' at ' + localTime(at.result_accepted) + '.' : at.result_rejected ? 'DECLINED (rejected) by the client on ' + localDate(at.result_rejected) + ' at ' + localTime(at.result_rejected) + '.' : (days >= 3 ? 'IGNORED so far: no answer ' + days + ' days after sending.' : 'No answer from the client yet.')); }
      sum = h('div', { style: 'padding:12px;border:2px solid #0f766e;background:#f0fdfa;border-radius:10px;margin-bottom:10px;' }, h('strong', { text: 'Result e-mail status' }), h('ul', { style: 'margin:6px 0 0 18px;' }, lines.map(function (t) { return h('li', { text: t }); })));
    }
    return h('div', { class: 'card tracking' }, h('h3', { text: 'Assessment tracking' }), sum,
      h('ol', { class: 'trackinglist' }, steps.map(function (s, i) {
        var state2 = s[1] ? 'done' : i === firstOpen ? 'current' : 'waiting';
        return h('li', { class: 'track-' + state2 }, h('strong', { text: (s[1] ? 'Done: ' : i === firstOpen ? 'Now: ' : 'Next: ') + s[0] }), s[2] ? h('span', { class: 'note', text: ' - ' + localDate(s[2]) + ' ' + localTime(s[2]) }) : null,
          s[0] === 'E-mail sent' && rcNote ? h('div', { class: 'note', text: rcNote }) : null,
          s[0] === 'E-mail sent' && resends.length ? h('div', { class: 'note', text: 'Sent again (resend, send now or correction) ' + resends.length + ' time' + (resends.length === 1 ? '' : 's') + ', last on ' + localDate(resends[resends.length - 1].at) + ' ' + localTime(resends[resends.length - 1].at) + '.' }) : null,
          s[0] === 'E-mail sent' && missingRoles.length ? h('div', { class: 'err', role: 'alert', text: 'NOT on the e-mail: ' + missingRoles.map(function (r) { return ROLE[r] || r; }).join(', ') + '. What to do: tell the owner now so the company can send it to them (this has happened before).' }) : null);
      })));
  }
  // 5 and 7: tell the company the interview is on now; ask it to verify a client another way when the client cannot attend the Zoom interview
  function salaryCard(b, msg) {   // owner, 21 Dec: the advisor asks for a salary correction; the facilitator sets the monthly salary with a reason (RGOS keeps the value and the history)
    var amt = h('input', { type: 'number', min: '1', max: '100000', step: '0.01', 'aria-label': 'Monthly salary in EUR', placeholder: 'Monthly salary, e.g. 2900' });
    var why = h('input', { type: 'text', maxlength: '200', 'aria-label': 'Reason', value: 'adviser correction' });
    var out = h('p', { class: 'note', role: 'status' });
    return h('details', { class: 'card salarycard' }, h('summary', { text: 'Correct the salary (when the advisor asks)' }),
      h('p', { class: 'note', text: 'Use this only when the advisor asks for a different salary. Type the new MONTHLY salary in EUR and a reason. The hourly rate is worked out by the company. The old and new values are kept in the history.' }),
      h('div', { class: 'ivsubmit' }, amt, why, h('button', { class: 'btn', type: 'button', id: 'salary-save', text: 'Save the salary', onclick: function () { var v = Number(amt.value); if (!(v > 0)) { out.textContent = 'Enter the monthly salary.'; return; } if (!window.confirm('Set the monthly salary to ' + v + ' EUR for this client? Reason: ' + why.value)) return; var btn = this; btn.disabled = true; out.textContent = 'Saving...'; api('POST', '/ui/api/booking/' + b.id + '/salary', { monthly_salary: v, reason: why.value }).then(function (r) { out.textContent = 'Saved: ' + (r.monthly_salary || v) + ' EUR a month' + (r.hourly_rate ? ', ' + r.hourly_rate + ' an hour' : '') + '. Now press Submit assessment and send it to the advisor again.'; toast('Salary saved.', 'ok'); btn.disabled = false; }).catch(function (e) { btn.disabled = false; out.textContent = friendlyError(e, b); }); } })), out);
  }
  function flagsCard(b, dr, adv, msg) {
    var now = Date.now(); var s = Date.parse(b.start); var e = Date.parse(b.end); var evs = b.events || [];
    var lastLive = null; var mvOpen = false; var mvDone = null;
    evs.forEach(function (x) { if (x.event === 'interview_live') lastLive = x.at; if (x.event === 'manual_verification_requested') { mvOpen = true; mvDone = null; } else if (x.event === 'manual_verification_done') { mvOpen = false; mvDone = (x.detail || {}).outcome || 'done'; } });
    var kids = [h('h3', { text: 'Interview status and manual verification' })];
    if (b.status === 'confirmed') {
      var canLive = !dr.seeded && now >= s - 15 * 60000 && now <= e + 90 * 60000;
      kids.push(h('p', { class: now >= s && now <= e ? 'nextstep' : 'note', role: 'status', text: now >= s && now <= e ? 'This interview is happening now (' + localTime(b.start) + '-' + localTime(b.end) + ' Dubai).' : now < s ? 'Starts at ' + localTime(b.start) + ' Dubai time.' : 'The scheduled time has passed. Press "Mark interview completed" or "Mark no-show".' }));
      kids.push(h('div', { class: 'actions' }, h('button', { class: 'btn' + (canLive ? '' : ' locked'), type: 'button', id: 'live-btn', disabled: !canLive, text: 'Interview is on now - tell the ' + adv, title: canLive ? '' : 'Available from 15 minutes before the interview until 90 minutes after it ends.', onclick: function () {
        msg.className = 'note'; msg.textContent = 'Telling ' + b.company + '...';
        api('POST', '/ui/api/booking/' + b.id + '/interview-live', {}).then(function (r) { msg.className = 'note'; msg.textContent = r && r.replayed ? b.company + ' was already told a few minutes ago.' : b.company + ' was told that the interview is on now.'; return openDrawer(b.id); }).catch(function (x) { msg.className = 'err'; msg.textContent = friendlyError(x, b); });
      } })));
      if (lastLive) kids.push(h('p', { class: 'note', text: b.company + ' was told at ' + localTime(lastLive) + ' that the interview is on.' }));
    }
    if (mvOpen) kids.push(h('p', { class: 'nextstep', role: 'status', text: 'Manual verification was asked of ' + b.company + '. Waiting for its answer (verified or not verified).' }));
    else if (mvDone) kids.push(h('p', { class: mvDone === 'verified' ? 'nextstep' : 'err', role: 'status', text: 'Manual verification result: ' + (mvDone === 'verified' ? 'the client was verified. ' + b.company + ' completes the interview; then enter the grades as usual.' : mvDone === 'not_verified' ? 'the client could not be verified.' : 'done.') }));
    if (!mvOpen && ['confirmed', 'no_show', 'not_completed'].indexOf(b.status) >= 0) {
      kids.push(h('div', { class: 'actions' }, h('button', { class: 'btn secondary', type: 'button', id: 'manual-btn', disabled: !!dr.seeded, text: 'Manual interview / verification (client cannot attend the Zoom interview)', onclick: function () {
        askDialog({ title: 'Manual interview / verification', text: 'Use this for a client who cannot attend the Zoom interview but still wants to go ahead. ' + b.company + ' is asked to verify the client another way. Nothing is sent to the client from here.', kind: 'choice', choices: [{ value: 'cannot_join_zoom', label: 'The client cannot join the Zoom interview' }, { value: 'poor_connection', label: 'Poor connection or Zoom fails' }, { value: 'no_device', label: 'The client has no camera or device' }, { value: 'other', label: 'Another reason' }] }).then(function (a) {
          if (!a) return; msg.className = 'note'; msg.textContent = 'Asking ' + b.company + '...';
          return api('POST', '/ui/api/booking/' + b.id + '/manual-verification', { reason_code: a.value }).then(function () { msg.className = 'note'; msg.textContent = b.company + ' was asked to verify the client manually.'; return openDrawer(b.id); }).catch(function (x) { msg.className = 'err'; msg.textContent = friendlyError(x, b); });
        });
      } })));
    }
    return h('div', { class: 'card flagscard' }, kids);
  }
  function showDocuments(b, onlyId) {
    var grid = h('div', { class: 'docgrid' }, h('p', { class: 'note', text: 'Loading documents...' })); var urls = [];
    var dlg = h('dialog', { id: 'docs-dialog', class: 'docs-dialog' },
      h('div', { class: 'docs-head' }, h('h3', { text: 'Uploaded documents - ' + (((b.details || {}).client_name) || b.company) }), h('button', { class: 'btn secondary', type: 'button', id: 'docs-close', text: 'Close', onclick: function () { dlg.close(); } })),
      h('p', { class: 'note', text: 'Shown live from ' + b.company + '. Nothing is saved in the Command Center, and every view and every download is recorded in the audit history.' }), grid);
    dlg.addEventListener('close', function () { urls.forEach(function (u) { URL.revokeObjectURL(u); }); dlg.remove(); });
    if (limited()) {   // a visible watermark with the viewer's name and the time, so a screenshot shows who took it
      var stamp = (state.user.display_name || 'Interviewer') + ' - Interviewer - ' + localDate(new Date().toISOString()) + ' ' + localTime(new Date().toISOString());
      var wm = h('div', { class: 'watermark', 'aria-hidden': 'true' }); for (var k = 0; k < 24; k++) wm.appendChild(h('span', { text: stamp })); dlg.appendChild(wm);
    }
    document.body.appendChild(dlg); dlg.showModal();
    api('GET', '/ui/api/booking/' + b.id + '/documents').then(function (l) {
      grid.textContent = '';
      if (!l.items.length) { grid.appendChild(h('p', { class: 'note', text: 'The company has no uploaded documents for this interview.' })); return; }
      if (onlyId) dlg.classList.add('single');
      l.items.filter(function (d) { return !onlyId || d.id === onlyId; }).forEach(function (d) {
        var body = h('div', { class: 'docbody' }, h('p', { class: 'note', text: 'Loading...' }));
        grid.appendChild(h('div', { class: 'docpanel' }, h('h4', { text: d.label }), body));
        api('GET', '/ui/api/booking/' + b.id + '/documents/' + encodeURIComponent(d.id)).then(function (f) {
          var bin = atob(f.data_base64); var arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          var kind = fileKind(arr, f.mime); var u = URL.createObjectURL(new Blob([arr], { type: PICTURES[kind] || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream') })); urls.push(u); body.textContent = '';
          body.appendChild(kind === 'pdf' && !limited() && !window.matchMedia('(max-width: 999px), (pointer: coarse)').matches ? h('iframe', { class: 'docframe', src: u, title: d.label }) : docView(arr, f.mime, d.label, '', 'docimg', u));
          var ext = fileSaveExt(kind, f.mime);
          if (!limited()) body.appendChild(h('div', { class: 'docactions' }, h('button', { class: 'btn secondary', type: 'button', text: 'Download', onclick: function (e) {
            var btn = e.target; btn.disabled = true;
            api('POST', '/ui/api/booking/' + b.id + '/documents/' + encodeURIComponent(d.id) + '/download', {}).then(function () { var a = document.createElement('a'); a.href = u; a.download = (d.kind || 'document').replace(/[^A-Za-z0-9_-]/g, '') + '.' + ext; document.body.appendChild(a); a.click(); a.remove(); toast('Download recorded and started'); }).catch(function () { toast('The download could not be recorded, so it was not made. Try again.'); }).then(function () { btn.disabled = false; });
          } })));
        }).catch(function () { body.textContent = ''; body.appendChild(h('p', { class: 'err', text: 'This document could not be opened.' })); });
      });
    }).catch(function (e) {
      grid.textContent = '';
      grid.appendChild(h('p', { class: 'err', text: (e.status === 404 || e.status === 403 || e.status === 409) ? b.company + ' has not switched on document viewing from the Command Center yet.' : 'The documents could not be loaded.' }));
    });
  }
  function showPreview(b, msg) {
    if (document.getElementById('preview-dialog')) return;
    var content = h('div'); var closed = false; var request = 0;
    var reload = h('button', { class: 'btn secondary', type: 'button', text: 'Reload preview', onclick: load });
    var dlg = h('dialog', { id: 'preview-dialog' }, h('h3', { text: 'Result e-mail preview - ' + b.company }), content,
      h('div', { class: 'actions' }, reload, h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dlg.close(); } })));
    function load() {
      var current = ++request; disposePreviews(content); content.textContent = '';
      content.appendChild(h('p', { class: 'note', role: 'status', text: 'Requesting the result preview from ' + b.company + '...' })); reload.disabled = true;
      api('GET', '/ui/api/booking/' + b.id + '/preview').then(function (p) {
        if (closed || current !== request) return;
        content.textContent = ''; content.appendChild(previewBlock(p));
      }).catch(function (x) {
        if (closed || current !== request) return;
        content.textContent = ''; content.appendChild(h('p', { class: 'err', role: 'alert', text: 'The preview could not be loaded. ' + x.message + ' Use Reload preview to try again. Nothing has been sent.' }));
      }).finally(function () { if (!closed && current === request) reload.disabled = false; });
    }
    document.body.appendChild(dlg); dlg.addEventListener('close', function () { closed = true; disposePreviews(content); dlg.remove(); }); dlg.showModal(); load();
  }
  // Warning before the assessment details go to the advisor: it names the company and the advisor, and says nothing reaches the other company.
  function confirmAdvisor(b, d, go) {
    var other = b.company === 'RGOS' ? 'RGAB' : 'RGOS';
    var dlg = h('dialog', { id: 'advisor-dialog' }, h('h3', { text: 'Send to the ' + b.company + ' advisor for confirmation?' }),
      h('div', { class: 'brandbox brand-' + b.company }, h('div', { class: 'brandhead' }, companyBadge(b.company), ' ' + (d.advisor_name || 'the advisor of this interview')),
        h('ul', null, h('li', { text: 'The advisor sees the interview and assessment details inside the ' + b.company + ' system only.' }), h('li', { text: 'Nothing is sent to ' + other + ', its advisors or its clients.' }),
          h('li', { text: 'The advisor confirms or reports an error there; the answer comes back here. Then you can release the result.' }))),
      h('div', { class: 'actions' }, h('button', { class: 'btn', id: 'advisor-confirm', type: 'button', text: 'Yes, send to the ' + b.company + ' advisor', onclick: function () { dlg.close(); go(); } }),
        h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { dlg.close(); } })));
    document.body.appendChild(dlg); dlg.addEventListener('close', function () { dlg.remove(); }); dlg.showModal();
  }
  // owner, 19 Dec: a result below the pass mark must not go to the client before the facilitator confirms the video CV and the client's photos or videos are saved in the Google Drive
  function confirmRelease(b, msg) {
    api('GET', '/ui/api/booking/' + b.id + '/interviewer-score').then(function (r) {
      var sc = r && r.score; var v = r && r.video; var crit = (r && r.criteria) || []; var max = crit.reduce(function (t, c) { return t + c.max; }, 0);
      var total = v && v.approved_at && v.final_total != null ? v.final_total : sc ? sc.total : null;
      if (total == null || !max || ivResultWord(total, max) === 'Passed') return confirmReleaseGo(b, msg);
      var word = ivResultWord(total, max);
      var dlg = h('dialog', { id: 'below-pass-dialog' }, h('h3', { text: 'This result cannot be released: ' + total + ' of 100 (' + word + ')' }),
        h('p', { text: 'The pass mark is 75. A result below the pass mark is never sent to the client, even after a video CV review that was closed without a video CV.' }),
        h('div', { class: 'dupwarn' }, h('strong', { text: 'What to do: ' }), 'get the client\'s video CV (and any photos or videos), check they are saved in the Google Drive, score the interview again so the result reaches 75 or more, and confirm the new score. Then the Release button opens.'),
        h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', text: 'Open the video CV review', onclick: function () { dlg.close(); dlg.remove(); openDrawer(b.id); } }), h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dlg.close(); dlg.remove(); } })));
      document.body.appendChild(dlg); dlg.showModal();
    }).catch(function () { confirmReleaseGo(b, msg); });   // if the check cannot be made, the normal release steps (preview, confirmation) still apply
  }
  function confirmReleaseGo(b, msg) {
    var wait = h('dialog', { id: 'release-wait' }, h('h3', { text: 'Getting the result ready...' }), h('div', { class: 'progbar' }, h('i')), h('p', { class: 'note', text: 'The company is preparing the result design. This can take up to 30 seconds. Please do not close this page and do not press the button again.' }));
    document.body.appendChild(wait); wait.showModal(); var closeWait = function () { if (wait.parentNode) { try { wait.close(); } catch (e) { /* already closed */ } wait.remove(); } };
    api('GET', '/ui/api/booking/' + b.id + '/preview').then(function (p) {
      closeWait();
      var rt = p.workspace && p.workspace.release_timing; var timing = null; var pick = null; var nowBox = null;
      var dupList = ((state.drawer && state.drawer.id === b.id && state.drawer.dups) || []).filter(function (x) { return x.status === 'completed' || x.status === 'confirmed'; });
      var recAct = ((p.workspace && p.workspace.actions) || []).filter(function (a) { return a.id === 'change_recipient'; })[0]; var recBtn = null;
      if (recAct) recBtn = h('button', { class: 'btn secondary', type: 'button', id: 'change-recipient-btn', text: recAct.label || 'Change recipient', onclick: function () {
        askDialog({ title: recAct.label || 'Change recipient', text: recAct.confirm || '', kind: 'recipient', reasonLabel: recAct.reason_label, bookingId: b.id }).then(function (params) {
          if (!params) return; return api('POST', '/ui/api/booking/' + b.id + '/action', { action: recAct.id, params: params }).then(function () { var old = document.getElementById('release-dialog'); if (old) { old.close(); old.remove(); } confirmReleaseGo(b, msg); }).catch(function (x) { msg.className = 'err'; msg.textContent = friendlyError(x, b); });
        }); } });
      var dupBox = dupList.length ? h('input', { type: 'checkbox', id: 'release-dup-ok', onchange: function (e) { var cb = document.getElementById('release-confirm'); if (cb) cb.disabled = !(e.target.checked && brandOk(p)); } }) : null;
      var dupNote = dupList.length ? h('div', { class: 'dupwarn' }, h('strong', { text: 'This client has another interview:' }), h('ul', null, dupList.map(function (x) { return h('li', { text: dupText(x) }); })), h('label', null, dupBox, ' I checked: this is NOT a second result for the same client.')) : null;
      if (rt && rt.options && rt.options.length) {
        var lab = function (n) { return n < 24 ? n + ' hours' : n === 24 ? '24 hours (1 day, standard)' : n % 24 === 0 ? (n / 24) + ' days' : n + ' hours'; };
        pick = h('select', { id: 'release-hours', 'aria-label': 'Send the result to the client after' }, rt.options.map(function (n) { return h('option', { value: String(n), text: lab(n), selected: n === rt.default }); }));
        nowBox = canSendNow(b.company) && (rt.send_now || state.user.role === 'facilitator') ? h('input', { type: 'checkbox', id: 'release-now', style: 'width:30px;height:30px;flex:none;', onchange: function (e) { pick.disabled = e.target.checked; } }) : null;
        timing = h('div', { class: 'card' }, h('label', { for: 'release-hours', text: 'Send the result e-mail to the client after: ' }), pick, h('p', { class: 'note', text: 'The standard is 24 hours. The shortest is 3 hours and the longest is 5 days.' }),
          nowBox ? h('div', { style: 'margin-top:14px;padding:14px;border:3px solid #b45309;background:#fff7ed;border-radius:10px;' }, h('label', { style: 'display:flex;gap:12px;align-items:center;font-size:1.15em;font-weight:700;cursor:pointer;' }, nowBox, h('span', { text: 'SEND NOW: the client gets the e-mail right away' })), h('p', { class: 'note', style: 'margin:8px 0 0 0;', text: state.user.role === 'approver' ? 'Tick this box, then press Yes, release.' : 'Tick this box, press Yes, release, then write the reason when asked. Allowed for you by the Super Admin.' })) : null);
      }
      var dlg = h('dialog', { id: 'release-dialog' }, h('h3', { text: 'Release this result in ' + p.company + ' branding?' }), previewBlock(p), recBtn, dupNote, timing,
        h('p', { text: 'Release asks ' + p.company + ' to process this result using its own checks and sending schedule. A recorded release does not prove the e-mail was sent or delivered. Recipient, template and branding are validated by that company.' }),
        h('div', { class: 'actions' }, h('button', { class: 'btn', id: 'release-confirm', type: 'button', disabled: !brandOk(p) || !!dupBox, text: 'Yes, release', onclick: function () {
          dlg.close(); var rbody = {}; if (pick) { if (nowBox && nowBox.checked) { rbody.send_now = true; var rsn2 = sendNowReason(); if (rsn2 === null) { msg.className = 'err'; msg.textContent = 'Nothing was released. Write why it must be sent now (at least 5 letters) and release again.'; return; } if (rsn2) rbody.reason = rsn2; } else rbody.send_after_hours = parseInt(pick.value, 10); } api('POST', '/ui/api/booking/' + b.id + '/release', rbody).then(function (r) { var pending = recordCompanyAction(b, 'release', r); msg.className = pending ? 'note' : 'ok'; var sendAt = r && r.scheduled_for && !isNaN(Date.parse(r.scheduled_for)) ? ' THE CLIENT WILL RECEIVE THE E-MAIL ON ' + localDate(r.scheduled_for) + ' AT ' + localTime(r.scheduled_for) + ' DUBAI TIME.' : ''; msg.textContent = pending ? 'Company verification is pending. Refresh the current interview to check its status.' : 'Release recorded by ' + b.company + '.' + sendAt + ' ' + (r.delivery || (sendAt ? '' : 'Check the company result queue for the sending status.')); if (!pending) { state.relLocal = state.relLocal || {}; state.relLocal[b.id] = Date.now(); } if (pending) softRender(); return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (x) { msg.className = 'err'; msg.textContent = x.code === 'controls_disabled' ? 'Releases are frozen by management.' : x.code === 'incorrect_template' ? 'Blocked: wrong company template. An incident was recorded.' : x.message; });
        } }), h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { dlg.close(); } })));
      document.body.appendChild(dlg); dlg.addEventListener('close', function () { disposePreviews(dlg); dlg.remove(); }); dlg.showModal();
    }).catch(function (x) { closeWait(); msg.className = 'err'; msg.textContent = friendlyError(x, b); });
  }

  // ------------------------------------------------------------ shell
  // Sign in: the person's company login (email + password go straight to that company's own login service) or the Command Center's own login name; both need the one-time code.
  // World clock (addendum-free, same list and look as the company portals): UAE first, 12-hour AM/PM, a top strip of favourites and a page with every place

  var WC_REGIONS = [
    ['GCC', [['ae-dubai', 'United Arab Emirates', 'Dubai', 'Asia/Dubai'], ['sa-riyadh', 'Saudi Arabia', 'Riyadh', 'Asia/Riyadh'], ['qa-doha', 'Qatar', 'Doha', 'Asia/Qatar'], ['kw-kuwait-city', 'Kuwait', 'Kuwait City', 'Asia/Kuwait'], ['bh-manama', 'Bahrain', 'Manama', 'Asia/Bahrain'], ['om-muscat', 'Oman', 'Muscat', 'Asia/Muscat']]],
    ['Southeast Asia', [['ph-manila', 'Philippines', 'Manila', 'Asia/Manila'], ['sg-singapore', 'Singapore', 'Singapore', 'Asia/Singapore'], ['my-kuala-lumpur', 'Malaysia', 'Kuala Lumpur', 'Asia/Kuala_Lumpur'], ['id-jakarta', 'Indonesia', 'Jakarta', 'Asia/Jakarta'], ['id-makassar', 'Indonesia', 'Makassar', 'Asia/Makassar'], ['id-jayapura', 'Indonesia', 'Jayapura', 'Asia/Jayapura'], ['th-bangkok', 'Thailand', 'Bangkok', 'Asia/Bangkok'], ['vn-hanoi', 'Vietnam', 'Hanoi', 'Asia/Ho_Chi_Minh'], ['kh-phnom-penh', 'Cambodia', 'Phnom Penh', 'Asia/Phnom_Penh'], ['la-vientiane', 'Laos', 'Vientiane', 'Asia/Vientiane'], ['mm-yangon', 'Myanmar', 'Yangon', 'Asia/Yangon'], ['bn-bandar-seri-begawan', 'Brunei', 'Bandar Seri Begawan', 'Asia/Brunei'], ['tl-dili', 'Timor-Leste', 'Dili', 'Asia/Dili']]],
    ['East Asia', [['jp-tokyo', 'Japan', 'Tokyo', 'Asia/Tokyo'], ['kr-seoul', 'South Korea', 'Seoul', 'Asia/Seoul'], ['cn-beijing', 'China', 'Beijing', 'Asia/Shanghai'], ['hk-hong-kong', 'Hong Kong', 'Hong Kong', 'Asia/Hong_Kong'], ['tw-taipei', 'Taiwan', 'Taipei', 'Asia/Taipei']]],
    ['Middle East and North Africa', [['jo-amman', 'Jordan', 'Amman', 'Asia/Amman'], ['eg-cairo', 'Egypt', 'Cairo', 'Africa/Cairo'], ['tr-istanbul', 'Turkey', 'Istanbul', 'Europe/Istanbul'], ['lb-beirut', 'Lebanon', 'Beirut', 'Asia/Beirut']]],
    ['South Asia', [['in-new-delhi', 'India', 'New Delhi', 'Asia/Kolkata'], ['pk-islamabad', 'Pakistan', 'Islamabad', 'Asia/Karachi'], ['bd-dhaka', 'Bangladesh', 'Dhaka', 'Asia/Dhaka'], ['np-kathmandu', 'Nepal', 'Kathmandu', 'Asia/Kathmandu'], ['lk-colombo', 'Sri Lanka', 'Colombo', 'Asia/Colombo']]],
    ['Europe', [['gb-london', 'United Kingdom', 'London', 'Europe/London'], ['pl-warsaw', 'Poland', 'Warsaw', 'Europe/Warsaw'], ['de-berlin', 'Germany', 'Berlin', 'Europe/Berlin'], ['fr-paris', 'France', 'Paris', 'Europe/Paris'], ['it-rome', 'Italy', 'Rome', 'Europe/Rome'], ['al-tirana', 'Albania', 'Tirana', 'Europe/Tirane'], ['fi-helsinki', 'Finland', 'Helsinki', 'Europe/Helsinki'], ['dk-copenhagen', 'Denmark', 'Copenhagen', 'Europe/Copenhagen'], ['ch-zurich', 'Switzerland', 'Zurich', 'Europe/Zurich'], ['nl-amsterdam', 'Netherlands', 'Amsterdam', 'Europe/Amsterdam'], ['es-madrid', 'Spain', 'Madrid', 'Europe/Madrid'], ['pt-lisbon', 'Portugal', 'Lisbon', 'Europe/Lisbon'], ['gr-athens', 'Greece', 'Athens', 'Europe/Athens'], ['no-oslo', 'Norway', 'Oslo', 'Europe/Oslo'], ['se-stockholm', 'Sweden', 'Stockholm', 'Europe/Stockholm'], ['hr-zagreb', 'Croatia', 'Zagreb', 'Europe/Zagreb'], ['cz-prague', 'Czechia', 'Prague', 'Europe/Prague'], ['lv-riga', 'Latvia', 'Riga', 'Europe/Riga'], ['lt-vilnius', 'Lithuania', 'Vilnius', 'Europe/Vilnius'], ['ee-tallinn', 'Estonia', 'Tallinn', 'Europe/Tallinn'], ['hu-budapest', 'Hungary', 'Budapest', 'Europe/Budapest'], ['ro-bucharest', 'Romania', 'Bucharest', 'Europe/Bucharest'], ['bg-sofia', 'Bulgaria', 'Sofia', 'Europe/Sofia'], ['rs-belgrade', 'Serbia', 'Belgrade', 'Europe/Belgrade'], ['sk-bratislava', 'Slovakia', 'Bratislava', 'Europe/Bratislava'], ['si-ljubljana', 'Slovenia', 'Ljubljana', 'Europe/Ljubljana'], ['at-vienna', 'Austria', 'Vienna', 'Europe/Vienna'], ['be-brussels', 'Belgium', 'Brussels', 'Europe/Brussels'], ['ie-dublin', 'Ireland', 'Dublin', 'Europe/Dublin'], ['mt-valletta', 'Malta', 'Valletta', 'Europe/Malta'], ['cy-nicosia', 'Cyprus', 'Nicosia', 'Asia/Nicosia'], ['is-reykjavik', 'Iceland', 'Reykjavik', 'Atlantic/Reykjavik'], ['lu-luxembourg', 'Luxembourg', 'Luxembourg', 'Europe/Luxembourg'], ['ua-kyiv', 'Ukraine', 'Kyiv', 'Europe/Kyiv'], ['ba-sarajevo', 'Bosnia and Herzegovina', 'Sarajevo', 'Europe/Sarajevo'], ['me-podgorica', 'Montenegro', 'Podgorica', 'Europe/Podgorica'], ['mk-skopje', 'North Macedonia', 'Skopje', 'Europe/Skopje']]],
    ['North America', [['ca-toronto', 'Canada', 'Toronto', 'America/Toronto'], ['ca-vancouver', 'Canada', 'Vancouver', 'America/Vancouver'], ['ca-calgary', 'Canada', 'Calgary', 'America/Edmonton'], ['ca-halifax', 'Canada', 'Halifax', 'America/Halifax'], ['us-new-york', 'United States', 'New York', 'America/New_York'], ['us-los-angeles', 'United States', 'Los Angeles', 'America/Los_Angeles'], ['us-chicago', 'United States', 'Chicago', 'America/Chicago']]],
    ['Oceania', [['au-sydney', 'Australia', 'Sydney', 'Australia/Sydney'], ['au-melbourne', 'Australia', 'Melbourne', 'Australia/Melbourne'], ['au-perth', 'Australia', 'Perth', 'Australia/Perth'], ['au-brisbane', 'Australia', 'Brisbane', 'Australia/Brisbane'], ['nz-auckland', 'New Zealand', 'Auckland', 'Pacific/Auckland']]]
  ];
  var WC_DEFAULT = ['ph-manila', 'sa-riyadh', 'jp-tokyo', 'kr-seoul', 'sg-singapore', 'gb-london', 'ca-toronto'];   // the strip: UAE always first, then the places staff work with
  var WC_ALL = []; WC_REGIONS.forEach(function (r) { r[1].forEach(function (p) { WC_ALL.push({ id: p[0], region: r[0], country: p[1], city: p[2], tz: p[3] }); }); });
  function wcPlace(id) { for (var i = 0; i < WC_ALL.length; i++) if (WC_ALL[i].id === id) return WC_ALL[i]; return null; }
  function wcFavs() { try { var v = JSON.parse(window.localStorage.getItem('pic_wc_favs') || 'null'); if (Array.isArray(v)) return v.filter(function (id) { return id !== 'ae-dubai' && wcPlace(id); }).slice(0, 12); } catch (e) { /* default list */ } return WC_DEFAULT.slice(); }
  function wcSaveFavs(list) { try { window.localStorage.setItem('pic_wc_favs', JSON.stringify(list)); } catch (e) { /* kept for this visit only */ } }
  // The time is built by hand from parts: always 12-hour with AM or PM (never a locale string), the same as the staff portals.
  function wcParts(tz, now) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'long' }); var o = {};
    f.formatToParts(now).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, wd: o.weekday };
  }
  function wcTime(pt, secs) { var h12 = pt.h % 12 === 0 ? 12 : pt.h % 12; return (h12 < 10 ? '0' : '') + h12 + ':' + (pt.mi < 10 ? '0' : '') + pt.mi + (secs ? ':' + (pt.s < 10 ? '0' : '') + pt.s : '') + ' ' + (pt.h < 12 ? 'AM' : 'PM'); }
  var WC_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function wcOffsetMin(tz, now) {
    try { var s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(now).filter(function (p) { return p.type === 'timeZoneName'; })[0].value; var m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(s); if (!m) return 0; return (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + (+m[3] || 0)); } catch (e) { return 0; }
  }
  function wcDiffText(min) { if (min === 0) return 'Same time as UAE'; var a = Math.abs(min); var hh = Math.floor(a / 60); var mm = a % 60; var amt = hh + (mm ? ' h ' + mm + ' min' : (hh === 1 ? ' hour' : ' hours')); if (mm) amt = hh + ' h ' + mm + ' min'; return amt + (min > 0 ? ' ahead of UAE' : ' behind UAE'); }
  function wcDayTag(pt, home) { var a = Date.UTC(pt.y, pt.mo - 1, pt.d), b = Date.UTC(home.y, home.mo - 1, home.d); return a === b ? 'Today' : (a < b ? 'Yesterday' : 'Tomorrow'); }
  function wcUtc(min) { var a = Math.abs(min); return 'UTC' + (min < 0 ? '-' : '+') + (Math.floor(a / 60) < 10 ? '0' : '') + Math.floor(a / 60) + ':' + (a % 60 < 10 ? '0' : '') + (a % 60); }
  // owner, 19 Dec: the top strip shows the countries the clients applied to most (from the interviews on the list), not a fixed list of cities
  function topClockIds() {
    if (!state.topAsked && state.user && !limited() && (state.user.role === 'facilitator' || state.user.role === 'approver')) { state.topAsked = true; loadTopCountries(); }
   // the list arrives a moment later and the strip is redrawn
    var cnt = {}; if (state.topCountries) Object.keys(state.topCountries).forEach(function (k) { cnt[k.toLowerCase()] = state.topCountries[k]; });
    if (!Object.keys(cnt).length) (state.wide || []).forEach(function (i) { var c = i.details && i.details.country_applied; if (c) { c = String(c).trim().toLowerCase(); cnt[c] = (cnt[c] || 0) + 1; } });
    var ids = []; var n = {}; Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }).forEach(function (c) { if (ids.length >= 7) return; var p = WC_ALL.filter(function (x) { return x.country.toLowerCase() === c && x.id !== 'ae-dubai'; })[0]; if (p) { ids.push(p.id); n[p.id] = cnt[c]; } });
    try { if (ids.length) window.localStorage.setItem('pic_wc_top', JSON.stringify({ ids: ids, n: n })); else { var v = JSON.parse(window.localStorage.getItem('pic_wc_top') || 'null'); if (v && Array.isArray(v.ids) && v.ids.length) { v.ids.forEach(function (id) { if (wcPlace(id)) { ids.push(id); n[id] = (v.n || {})[id]; } }); } } } catch (e) { /* not kept */ }
    return { ids: ids, n: n };
  }
  function loadTopCountries() {   // owner, 19 Dec: Core keeps the country each client applied to; the strip uses the last 120 days of interviews
    var to = isoStart(addDays(todayDubai(), 1)).slice(0, 10), from = isoStart(addDays(todayDubai(), -120)).slice(0, 10);
    api('GET', '/ui/api/report-interviews?from=' + from + '&to=' + to + '&group=month').then(function (x) {
      var t = {}; ((x && x.by_country) || []).forEach(function (r) { var c = String(r.country || '').trim(); if (!c || /^not recorded$/i.test(c)) return; t[c] = (t[c] || 0) + (Number(r.total) || 0); });
      if (Object.keys(t).length) { state.topCountries = t; updateTopClocks(); }
    }).catch(function () { /* the strip keeps what it had */ });
  }
  function updateTopClocks() {   // the strip is redrawn when the interview list arrives, so the most-applied countries show without a reload
    try { var old = document.querySelector('header.topbar .worldclock'); if (old && !limited()) old.replaceWith(worldClock()); } catch (e) { /* the next full draw fixes it */ }
  }
  function worldClock(ids) {
    var top = ids ? null : topClockIds(); if (top && top.ids.length) ids = top.ids;
    var now = new Date(); var home = wcParts('Asia/Dubai', now);
    var uae = h('button', { class: 'wc wc-uae', type: 'button', title: 'UAE local time. Open the World clock', onclick: function () { if (limited()) { iv.id = null; iv.page = 'clock'; ivRender(); return; } state.tab = 'worldclock'; state.fx = true; refresh(); } },
      h('span', { class: 'wc-city', text: 'UAE' }), h('span', { class: 'wc-time wc-secs', 'data-tz': 'Asia/Dubai', 'data-secs': '1', text: wcTime(home, true) }), h('span', { class: 'wc-date', 'data-tz': 'Asia/Dubai', text: home.wd + ', ' + WC_MONTHS[home.mo - 1] + ' ' + home.d }));
    var rest = (ids || wcFavs()).map(function (id) { var p = wcPlace(id); var pt = wcParts(p.tz, now); return h('div', { class: 'wc', title: top && top.n[id] ? p.country + ': ' + top.n[id] + ' interviews on the list' : p.country + ' (' + p.city + ')' }, h('span', { class: 'wc-city', text: top ? p.country : p.city }), h('span', { class: 'wc-time', 'data-tz': p.tz, text: wcTime(pt, false) })); });
    return h('div', { class: 'worldclock', role: 'group', 'aria-label': ids === IV_CLOCK ? 'World clock, UAE time first' : 'Clocks of the countries clients applied to most, UAE time first' }, [uae].concat(rest));
  }
  // owner, 15 Dec: every page says in plain words what it is and who has to do what
  var PAGE_HELP = {
    calendar: ['All interviews on a calendar (Dubai time).', 'Tap an interview to open it: see the client, write or edit the result, or move it.'],
    queues: ['The same interviews, sorted by what has to happen next.', 'Upcoming, result still to write, waiting for the advisor, ready to send. A list with 0 means nothing to do there.'],
    results: ['Every result sent to a client, and what happened after.', 'Opened, accepted, rejected or no answer. "Submitted, e-mail not gone yet" means approved but the e-mail has not been sent.'],
    followups: ['Clients who got their result but have not answered, or whose e-mail did not arrive. The list builds and cleans itself.', 'When a client accepts or rejects, they disappear by themselves. Call or message them, then press what happened. Nothing is sent to the client from here.'],
    interviews: ['Numbers about interviews: held, no-shows, cancelled and results, by week or month.', 'For reading only. Nothing to do here.'],
    exceptions: ['A company asked to book a client who already has an interview.', 'The owner decides: Approve lets it happen for the number of days you set; Refuse needs a short reason. Decided ones stay below as a record.'],
    duplicates: ['The same person seems to be registered in both companies.', 'Choose which company keeps the client and press Resolved. If it is two different people, say so. Nothing is sent to the client.'],
    acceptance: ['How clients answered the results they were sent.', 'Accepted, rejected or no answer, with percentages. Use it to see who needs a follow-up. Opening it changes nothing.'],
    availability: ['Times when a person cannot take interviews: leave, holiday, break.', 'No interview can be booked in those times. Add or remove them here.'],
    notices: ['Messages from the owner to the staff.', 'A required notice must be read to the end and acknowledged. Old notices stay here so they can be read again.'],
    worldclock: ['The time in other countries, for calling clients.', 'Star a place to keep it on top. Everything else in Core uses Dubai time.'],
    links: ['Connects a person\'s Core login to their account in RGOS or RGAB.', 'The person gets a one-time code inside their company portal; the owner approves the link. No company password is typed here.'],
    management: ['Owner controls.', 'The emergency switches stop new bookings or results for everyone, so use them only when needed. Each use asks for a reason and is recorded.']
  };
  function pageHelp(tab) { var x = PAGE_HELP[tab]; return h('div', { class: 'confnote', role: 'note' }, h('strong', { text: x[0] + ' ' }), h('span', { text: x[1] })); }
  function worldClockTab() {
    var now = new Date(); var home = wcParts('Asia/Dubai', now); var homeOff = wcOffsetMin('Asia/Dubai', now); var favs = wcFavs(); var q = (state.wcQuery || '').toLowerCase();
    var search = h('input', { type: 'search', id: 'wc-search', placeholder: 'Search country, city or time zone', 'aria-label': 'Search the world clock', value: state.wcQuery || '', oninput: function (e) { state.wcQuery = e.target.value; var pos = e.target.selectionStart; renderMain(); var again = document.getElementById('wc-search'); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } } } });
    function card(p) {
      var pt = wcParts(p.tz, now); var off = wcOffsetMin(p.tz, now); var day = pt.h >= 6 && pt.h < 18; var fav = favs.indexOf(p.id) >= 0; var isUae = p.id === 'ae-dubai';
      return h('div', { class: 'card wc-card' + (day ? ' day' : ' night') },
        h('div', { class: 'wc-head' }, h('div', null, h('strong', { text: p.city }), h('span', { class: 'note', text: ' ' + p.country })),
          isUae ? h('span', { class: 'chip', text: 'Reference' }) : h('button', { class: 'btn secondary wc-star', type: 'button', 'aria-pressed': String(fav), 'aria-label': (fav ? 'Remove ' : 'Add ') + p.city + (fav ? ' from' : ' to') + ' the top strip', title: fav ? 'Remove from the top strip' : 'Show in the top strip', text: fav ? '\u2605' : '\u2606', onclick: function () { var l = wcFavs(); var i = l.indexOf(p.id); if (i >= 0) l.splice(i, 1); else l.push(p.id); wcSaveFavs(l); renderMain(); } })),
        h('div', { class: 'wc-time wc-big', 'data-tz': p.tz, text: wcTime(pt, isUae) + '' }),
        h('div', { class: 'note', text: pt.wd + ', ' + WC_MONTHS[pt.mo - 1] + ' ' + pt.d + (isUae ? '' : ' (' + wcDayTag(pt, home) + ')') }),
        h('div', { class: 'note', text: wcDiffText(off - homeOff) + ' - ' + wcUtc(off) + ' - ' + (day ? 'Daytime' : 'Nighttime') }));
    }
    var sections = WC_REGIONS.map(function (r) {
      var list = WC_ALL.filter(function (p) { return p.region === r[0] && (!q || (p.country + ' ' + p.city + ' ' + p.tz).toLowerCase().indexOf(q) >= 0); });
      return list.length ? h('section', { class: 'wc-region' }, h('h3', { text: r[0] }), h('div', { class: 'wc-grid' }, list.map(card))) : null;
    });
    return h('div', null, h('div', { class: 'card' }, h('h2', { text: 'World clock' }), h('p', { class: 'note', text: 'The UAE is always the reference (the Command Center works in Dubai time). Star a place to show it in the top strip. 12-hour time with AM and PM, the same as the company portals.' }), search),
      sections.filter(Boolean).length ? sections : h('p', { class: 'note', text: 'No place matches your search.' }));
  }
  setInterval(function () { var now = new Date(); var els = document.querySelectorAll('.wc-time'); for (var i = 0; i < els.length; i++) { var tz = els[i].getAttribute('data-tz'); var t = wcTime(wcParts(tz, now), els[i].getAttribute('data-secs') === '1' || els[i].classList.contains('wc-big') && tz === 'Asia/Dubai'); if (els[i].textContent !== t) els[i].textContent = t; } var dates = document.querySelectorAll('.wc-date'); for (var j = 0; j < dates.length; j++) { var pt = wcParts('Asia/Dubai', now); var d = pt.wd + ', ' + WC_MONTHS[pt.mo - 1] + ' ' + pt.d; if (dates[j].textContent !== d) dates[j].textContent = d; } }, 1000);

  function loginView() {
    var methods = [['local', 'Login name']].concat(Object.keys(window.PIC_SSO || {}).map(function (c) { return [c, (window.PIC_SSO[c].label || c) + ' account']; }));
    var method = state.loginMethod && methods.some(function (m) { return m[0] === state.loginMethod; }) ? state.loginMethod : (methods.length > 1 ? methods[1][0] : 'local');
    var err = h('p', { class: 'err', id: 'login-err', role: 'alert' });
    var email = h('input', { type: 'email', id: 'email', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', required: true }); var pw = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', required: true });
    var totp = h('input', { type: 'text', id: 'totp', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6' });
    var status = h('p', { class: 'note login-status', id: 'login-status', role: 'status' });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Sign in' }); var stage = '';
    // visible progress while signing in (the first request can take a few seconds when the service wakes up), and clear reasons when it fails
    function busy(on, text) { btn.disabled = on; [email, pw, totp].forEach(function (x) { x.disabled = on; }); btn.textContent = on ? 'Signing in...' : 'Sign in'; btn.classList.toggle('loading', on); status.textContent = on ? text : ''; }
    function fail(e) {
      busy(false); totp.value = '';
      var lockNote = ' Take care: after 5 wrong tries the account is locked for 10 minutes, so wait the full 10 minutes before trying again.';
      err.textContent = e && e.status === 429 ? 'Too many attempts. Wait a few minutes and try again.'
        : e instanceof TypeError || (e && (e.code === 'network_error' || e.code === 'request_timeout')) ? 'Could not reach the service. Check your internet connection and try again.'
        : e && e.code === 'access_closed' ? 'This account is not open at this hour. Sign in during your allowed hours, or ask the Super Admin to open it.'
        : e && e.status === 403 ? 'The service refused this request. Close this page, open it again and sign in.'
        : stage === 'company' ? 'Your e-mail or password was not accepted by the company login. Check them and try again.'
        : stage === 'companycode' ? 'The two-step code was not accepted. Type the newest code from your authenticator app.'
        : method === 'local' ? 'Login name or password not accepted. Signing in for the first time? Leave the code empty and type the temporary PIN or password exactly as sent, without spaces. Otherwise type the newest code from your authenticator app.' + lockNote
        : 'Your login is correct, but the 6-digit code was not accepted. In your authenticator app use the entry "Scheduling Hub", make sure the phone clock is set to automatic, and type the newest code.' + lockNote;
      (stage === 'company' ? pw : totp).focus();
    }
    var form = h('form', { class: 'login', onsubmit: function (ev) {
      ev.preventDefault(); err.textContent = ''; stage = method === 'local' ? 'core' : 'company'; busy(true, method === 'local' ? 'Signing in...' : 'Checking your login...');
      if (method === 'local') { var typed = totp.value.trim(); api('POST', '/ui/api/login', { email: email.value, password: pw.value, totp: totp.value }).then(function () { return init(); }).then(function () { offerPasskey(typed); }).catch(fail); return; }
      var cfg = window.PIC_SSO[method];
      // password goes only to the company's own login service, never to this application's server
      var H = { apikey: cfg.key, 'content-type': 'application/json' };
      var step = fetch(cfg.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: H, body: JSON.stringify({ email: email.value.trim(), password: pw.value }) })
        .then(function (r) { return r.ok ? r.json() : Promise.reject({ status: r.status }); });
      if (cfg.mfa) {   // this company requires its own second factor: get a second-factor (aal2) session with the code from the company's authenticator app
        step = step.then(function (j) {
          stage = 'companycode'; status.textContent = 'Checking your two-step code...';
          var A = { apikey: cfg.key, 'content-type': 'application/json', authorization: 'Bearer ' + j.access_token };
          return fetch(cfg.url + '/auth/v1/user', { headers: A }).then(function (r) { return r.ok ? r.json() : Promise.reject({ status: r.status }); }).then(function (u) {
            var f = (u.factors || []).filter(function (x) { return x.factor_type === 'totp' && x.status === 'verified'; })[0]; if (!f) return { access_token: j.access_token, password_only: true };   // an account without a company second factor: our own code is used instead
            return fetch(cfg.url + '/auth/v1/factors/' + f.id + '/challenge', { method: 'POST', headers: A, body: '{}' }).then(function (r) { return r.ok ? r.json() : Promise.reject({ status: r.status }); })
              .then(function (c) { return fetch(cfg.url + '/auth/v1/factors/' + f.id + '/verify', { method: 'POST', headers: A, body: JSON.stringify({ challenge_id: c.id, code: totp.value.trim() }) }); })
              .then(function (r) { return r.ok ? r.json() : Promise.reject({ status: r.status }); });
          });
        });
      }
      step.then(function (j) { var own = !cfg.mfa || j.password_only; stage = 'core'; status.textContent = 'Your login is accepted. Opening the Command Center...'; typedSso = own ? totp.value.trim() : ''; return api('POST', '/ui/api/login-sso', { company: method, token: j.access_token, totp: own ? totp.value : undefined }); })
        .then(function () { return init(); }).then(function () { offerPasskey(typedSso); }).catch(fail);
    } }, h('h1', { text: 'Interview Command Center' }), h('p', { text: 'Private. Authorised facilitator and management only.' }),
      canPasskey ? h('button', { class: 'btn pkbtn', type: 'button', id: 'pk-login', text: 'Sign in with fingerprint or Face ID', onclick: function (ev) { var x = ev.currentTarget; x.disabled = true; err.textContent = ''; passkeySignIn().then(function () { return init(); }).catch(function (e) { x.disabled = false; err.textContent = e && e.name === 'NotAllowedError' ? 'Passkey sign-in was cancelled.' : e && e.status === 401 ? 'This fingerprint or Face ID is not accepted. Sign in with your PIN or password and the code, then add it again.' : (e && e.message) || 'Passkey sign-in did not work.'; }); } }) : null,
      canPasskey ? h('p', { class: 'note', text: 'Works after you have added it once on this device: sign in below, then use the button at the top.' }) : null,
      methods.length > 1 ? h('div', { class: 'seg login-methods', role: 'group', 'aria-label': 'Sign in with' }, methods.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(method === m[0]), text: m[1], onclick: function () { state.loginMethod = m[0]; render(); } }); })) : null,
      h('div', { class: 'field' }, h('label', { for: 'email', text: method === 'local' ? 'Login name' : 'E-mail (your ' + ((window.PIC_SSO[method] || {}).label || method) + ' login)' }), email), h('div', { class: 'field' }, h('label', { for: 'password', text: 'Password or PIN' }), h('div', { class: 'pwwrap' }, pw, h('button', { type: 'button', class: 'pwtoggle', 'aria-pressed': 'false', 'aria-label': 'Show password', text: 'Show', onclick: function (e) { var on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', String(on)); e.target.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); pw.focus(); } }))),
      h('div', { class: 'field' }, h('label', { for: 'totp', text: 'Authenticator code' }), totp, h('p', { class: 'note', text: 'Interviewer or new account: choose "Login name" above. Signing in for the first time with a temporary PIN or password? Leave the code empty: the next screen sets up Google Authenticator for you.' })), btn, status, err,
      window.PIC_ENV === 'live' ? null : h('p', { class: 'note', text: 'Development build: synthetic test identities only.' }));
    if (window.PIC_ENV !== 'live') fetch((window.PIC_API_BASE || '') + '/ui/api/login-mode', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) { if (m && m.demo === true && method === 'local') { totp.required = false; totp.parentNode.hidden = true; totp.parentNode.style.display = 'none'; form.insertBefore(h('p', { class: 'note', id: 'demo-note', text: 'DEMO environment: sign in with the demo login name and password only. No code is asked for here.' }), form.querySelector('.field')); } }).catch(function () {});   // the real service never says demo
    return form;
  }
  var TABS = [['today', 'Today'], ['send', 'Send results'], ['calendar', 'Calendar'], ['zoom', 'Zoom links'], ['queues', 'Queues'], ['work', 'RGOS work'], ['confirmations', 'Confirmations'], ['scores', 'Interviewer scores'], ['results', 'Results history'], ['followups', 'Follow-up clients'], ['offers', 'Offers'], ['acceptance', 'Not accepted'], ['interviews', 'Interview report'], ['conflicts', 'Client conflicts'], ['exceptions', 'Client exceptions'], ['duplicates', 'Duplicate people'], ['availability', 'Leave and availability'], ['notices', 'Notices'], ['worldclock', 'World clock'], ['links', 'Linked identities'], ['management', 'Management'], ['tutorials', 'Tutorials']];
  var TAB_GROUPS = {};
  // owner, 19 Dec: five clear menus. A group is one menu with a small strip of pages inside it; nothing was deleted.
  var MENU_GROUPS = { sendg: ['Send results', ['send', 'scores']], after: ['After sending', ['results', 'followups', 'acceptance']], problems: ['Problems to check', ['conflicts', 'exceptions', 'duplicates']], admin: ['Admin', ['management', 'interviews', 'offers', 'availability', 'links']], help: ['Clock and help', ['worldclock', 'tutorials']] };
  var MENU_ORDER = ['today', 'sendg', 'calendar', 'zoom', 'after', 'problems', 'notices', 'admin', 'help'];
  var HIDE_FOR_STAFF = ['queues', 'work', 'confirmations'];   // owner, 19 Dec: covered by Send results and Calendar; one menu for both companies   // the world clock is already at the top and the tour is a button
  function visibleTabIds() { var u = state.user; if (!u) return []; return TABS.filter(function (t) { if (u.company_scope) return ['today', 'send', 'calendar', 'zoom', 'notices'].indexOf(t[0]) >= 0; if (t[0] === 'send' || t[0] === 'today' || t[0] === 'zoom') return u.role === 'facilitator' || u.role === 'approver'; if (t[0] === 'work') return false; if (['confirmations', 'offers', 'conflicts', 'exceptions', 'duplicates', 'acceptance', 'scores', 'followups'].indexOf(t[0]) >= 0) return u.role === 'facilitator' || u.role === 'approver'; return t[0] !== 'management' || u.role === 'approver' || u.role === 'viewer'; }).map(function (t) { return t[0]; }); }
  function groupOf(tab) { var g = null; Object.keys(MENU_GROUPS).forEach(function (k) { if (MENU_GROUPS[k][1].indexOf(tab) >= 0) g = k; }); return g; }
  function tourSeen() { try { return window.localStorage.getItem('pic_tour_done') === '1'; } catch (e) { return true; } }
  // One visible-tab long poll. A revision invalidates data, but never replaces an open form or card.
  var live = { run: 0, timer: null, controller: null, revision: '', fingerprint: '', items: [], unread: 0, failures: 0, dirty: false, drawerPending: false, status: 'Connecting', unsupported: false };
  function stopLive() {
    live.run++; clearTimeout(live.timer); live.timer = null;
    if (live.controller) live.controller.abort(); live.controller = null;
  }
  function endSession() {
    if (typeof setToken === 'function' && typeof getToken === 'function' && getToken()) setToken(null);
    stopLive(); if (conflictsTimer) { clearTimeout(conflictsTimer); conflictsTimer = null; } state.conflictsUnread = 0; state.exceptionsPending = 0; state.resume = undefined; state.resumeClosed = false; boxWait = {}; alertPrev = { conflicts: null, exceptions: null, scores: null }; state.scoresWaiting = 0; (function () { var b = document.querySelector('.aira-alerts'); if (b) b.parentNode.removeChild(b); })(); state.warnDup = 0; state.warnAcc = 0; liveSession++; if (typeof autoTimer !== "undefined" && autoTimer) { clearInterval(autoTimer); autoTimer = null; } state.auto = null; setToken(null); pendingActionState = Object.create(null); pendingActionVersions = Object.create(null); state.user = null; state.drawer = null; state.items = []; state.tabData = {}; state.wide = null; state.controls = null; state.notices = null; state.loaded = null; state.error = null;
    calEpoch++; calCache = []; resCache = {}; calPending = {};
    ivCloseView(); ivKeepAlive(false); iv.items = null; iv.id = null; iv.detail = null; iv.forms = {}; iv.docs = null; iv.mode = 'today'; iv.page = ''; iv.guideShown = false;
    live.revision = ''; live.fingerprint = ''; live.items = []; live.unread = 0; live.dirty = false; live.drawerPending = false;
    var dialog = document.getElementById('notifications-dialog'); if (dialog) { dialog.close(); dialog.remove(); }
  }
  function isReleaseApproval(item) {
    return item.event === 'advisor_details_confirmed' || (item.event === 'assessment_status' && item.assessment_status === 'approved');
  }
  function refreshDrawerOnApproval(items, previous) {
    var dr = state.drawer;
    if (!dr || !dr.b || dr.seeded || dr.refreshing || dr.b.assessment_status !== 'awaiting_advisor' ||
        document.querySelector('dialog[open]')) return;
    var active = document.activeElement;
    if (active && (active.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(active.tagName))) return;
    var fresh = items.some(function (item) {
      return item.booking_id === dr.id && isReleaseApproval(item) &&
        !previous.some(function (old) { return old.id === item.id && isReleaseApproval(old); });
    });
    if (!fresh) return;
    dr.refreshing = true;
    api('GET', '/ui/api/booking/' + dr.id).then(function (booking) {
      if (state.drawer !== dr || booking.assessment_status !== 'approved') return;
      dr.b = booking;
      live.drawerPending = false;
      softRender();
      updateLiveButton();
    }).catch(function () {}).finally(function () { dr.refreshing = false; });
  }
  function liveSafe() {
    var active = document.activeElement; var video = document.querySelector('video');
    return !!state.user && document.visibilityState === 'visible' && !state.drawer && !document.body.classList.contains('touring') && !document.querySelector('dialog[open], .gate') && !(active && (active.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(active.tagName) || (active.closest && active.closest('#main')))) && !(video && !video.paused && !video.ended);
  }
  function flushLiveRefresh() {
    if (!live.dirty || !liveSafe() || live.refreshing) return;
    live.dirty = false; live.refreshing = true;
    var session = liveSession;
    refreshTab(true).then(function () { if (session === liveSession && state.error) live.dirty = true; }).catch(function () { if (session === liveSession) live.dirty = true; }).finally(function () { if (session === liveSession) { live.refreshing = false; updateLiveButton(); } });
  }
  function updateLiveButton() {
    var button = document.getElementById('notifications-btn'); if (!button) return;
    button.textContent = ''; button.appendChild(h('span', { text: 'Updates' + (live.unread ? ' (' + live.unread + ')' : '') }));
    var statusText = live.drawerPending || live.dirty ? 'Updates waiting' : live.status === 'Connecting' ? 'Connecting…' : live.status === 'Live updates connected' ? '' : live.unsupported ? 'Periodic refresh active' : 'Reconnecting…';
    if (statusText) button.appendChild(h('span', { class: 'floating-live-state', text: statusText }));
    button.setAttribute('aria-label', 'Interview updates' + (live.unread ? ', ' + live.unread + ' unread' : '') + '. ' + live.status);
    button.classList.toggle('has-unread', live.unread > 0);
    button.title = live.status;
    var hint = document.getElementById('notifications-connection'); if (hint) hint.textContent = live.status + '. New updates appear when you refresh this list.';
    var empty = document.getElementById('notifications-empty'); if (empty && !live.items.length) empty.textContent = liveEmptyText(false);
    var inbox = document.getElementById('notifications-dialog'); if (empty && live.items.length && inbox && inbox.__refresh) inbox.__refresh();
    var drawer = document.querySelector('.drawer'); var waiting = document.getElementById('interview-updates-waiting');
    if (waiting && (!drawer || !live.drawerPending)) waiting.remove();
    if (drawer && live.drawerPending && !waiting) drawer.insertBefore(h('div', { id: 'interview-updates-waiting', class: 'interview-updates-waiting', role: 'status' }, h('p', { text: 'Updates waiting. Finish your edits, then refresh this interview to see its latest status.' }), h('button', { class: 'btn secondary', type: 'button', text: 'Refresh interview', onclick: function () { var id = state.drawer && state.drawer.id; if (id) { live.drawerPending = false; openDrawer(id); } } })), drawer.firstChild);
  }
  function liveEmptyText(showAll) {
    if (!live.revision && live.status !== 'Live updates connected') return live.failures ? 'Unable to load interview updates. Check your connection and press Retry updates.' : 'Loading interview updates…';
    return showAll ? 'No interview updates are available.' : 'You have no unchecked updates in this list.';
  }
  // D-51: unread refusals on the Client conflicts tab (facilitator and owner roles only); checked every 60 s and when the tab is opened
  var conflictsTimer = null;
  function pollConflicts() {
    if (!state.user || !(state.user.role === 'facilitator' || state.user.role === 'approver')) return;
    var pollSession = liveSession;   // a late answer from before a sign-out must not feed the next session's alerts
    api('GET', '/ui/api/warnings').then(function (x) { var d = x && Number.isInteger(x.duplicates) ? x.duplicates : 0; var a = x && Number.isInteger(x.not_accepted) ? x.not_accepted : 0; if (d !== state.warnDup || a !== state.warnAcc) { state.warnDup = d; state.warnAcc = a; if (typeof render === 'function') render(); } }).catch(function () {});
    api('GET', '/ui/api/exceptions/pending').then(function (x) { var n = x && Number.isInteger(x.pending) ? x.pending : 0; if (pollSession === liveSession && state.user) alertOnRise('exceptions', n); if (n !== state.exceptionsPending) { state.exceptionsPending = n; if (typeof render === 'function') render(); } }).catch(function () {});
    pollScores();
    api('GET', '/ui/api/presence-conflicts/unread').then(function (x) { var n = x && Number.isInteger(x.unread) ? x.unread : 0; if (pollSession === liveSession && state.user) alertOnRise('conflicts', n); if (state.tab === 'conflicts') n = 0; if (n !== state.conflictsUnread) { state.conflictsUnread = n; if (typeof render === 'function') render(); } }).catch(function () {});
  }
  // D-66 (owner 7 Dec: "ALL OF IT"): alert Aira and the Super Admin the moment a NEW refused booking or a NEW exception request arrives.
  // A sticky card on the page (stays until closed or opened) plus, if the person allowed it once, a system notification (works while the Command Center is open, also in another tab or the installed app).
  // The first check after sign-in only sets the starting point: nothing old is announced. Text names no client, company or person.
  var alertPrev = { conflicts: null, exceptions: null, scores: null };
  function alertOnRise(kind, n) {
    var before = alertPrev[kind]; alertPrev[kind] = n;
    if (before === null || !(n > before)) return;
    var more = n - before;
    var msg = kind === 'conflicts' ? (more === 1 ? 'A booking was just refused: the client is already with a company.' : more + ' bookings were just refused: the clients are already with a company.')
      : kind === 'scores' ? (more === 1 ? 'The interviewer submitted a new score. It is waiting for you.' : more + ' new interviewer scores are waiting for you.')
      : (more === 1 ? 'A new request to book a refused client is waiting for approval.' : more + ' new requests to book refused clients are waiting for approval.');
    showAlertCard(kind, msg); systemAlert(kind, msg);
  }
  function showAlertCard(kind, msg) {
    var box = document.querySelector('.aira-alerts'); if (!box) { box = h('div', { class: 'aira-alerts', role: 'alert', 'aria-live': 'assertive' }); document.body.appendChild(box); }
    var old = box.querySelector('[data-kind="' + kind + '"]'); if (old) old.parentNode.removeChild(old);
    var card = h('div', { class: 'aira-alert', 'data-kind': kind },
      h('strong', { text: kind === 'conflicts' ? 'Client conflict' : kind === 'scores' ? 'Interviewer score' : 'Client exception' }), h('span', { text: msg }),
      h('div', { class: 'aira-alert-actions' },
        h('button', { type: 'button', class: 'primary', text: 'Open', onclick: function () { if (card.parentNode) card.parentNode.removeChild(card); state.tab = kind; state.fx = true; refresh(); } }),
        ('Notification' in window && Notification.permission === 'default') ? h('button', { type: 'button', text: 'Also alert me outside this page', onclick: function (e) { var b = e.currentTarget; Notification.requestPermission().then(function () { if (b.parentNode) b.parentNode.removeChild(b); }).catch(function () {}); } }) : null,
        h('button', { type: 'button', class: 'ghost', text: 'Close', onclick: function () { if (card.parentNode) card.parentNode.removeChild(card); } })));
    box.appendChild(card);
  }
  function systemAlert(kind, msg) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      var title = kind === 'conflicts' ? 'Client conflict' : kind === 'scores' ? 'Interviewer score' : 'Client exception', opts = { body: msg, tag: 'core-' + kind, icon: '/assets/core-icon-192.png', data: { url: '/' } };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(function (r) { if (r && r.showNotification) r.showNotification(title, opts); else new Notification(title, opts); }).catch(function () {});
      else new Notification(title, opts);
    } catch (e) { /* alerts are a convenience; the page card always shows */ }
  }
  function startConflictsPoll() { if (conflictsTimer) return; (function again() { pollConflicts(); conflictsTimer = setTimeout(again, 60000); })(); }
  function startLive(reset) {
    stopLive();
    if (reset) { live.revision = ''; live.fingerprint = ''; live.items = []; live.unread = 0; live.failures = 0; live.dirty = false; live.drawerPending = false; live.refreshing = false; live.unsupported = false; }
    if (!state.user || limited() || live.unsupported || document.visibilityState !== 'visible') return;
    var run = live.run; var session = liveSession;
    function current() { return run === live.run && session === liveSession && !!state.user && document.visibilityState === 'visible'; }
    function poll() {
      if (!current()) return;
      var controller = new AbortController(); live.controller = controller;
      var query = live.revision ? '?revision=' + encodeURIComponent(live.revision) + '&wait=1' : '';
      var delay = 250;
      api('GET', '/ui/api/live-updates' + query, undefined, { signal: controller.signal }).then(function (snapshot) {
        if (!current()) return;
        if (!snapshot || !/^[0-9a-f]{32}$/.test(snapshot.revision) || !Array.isArray(snapshot.items)) throw new Error('Updates temporarily unavailable');
        var fingerprint = JSON.stringify(snapshot.items.map(function (item) { return [item.id, item.booking_id, item.company, item.event, item.at, item.start, item.end, item.status, item.assessment_status, item.disposition_code, item.record_type, item.kind, item.issue_id]; }).sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])); }));
        var changed = live.fingerprint && live.fingerprint !== fingerprint;
        var previousItems = live.items;
        live.fingerprint = fingerprint;
        live.revision = snapshot.revision; live.items = snapshot.items; live.unread = Math.max(0, Number(snapshot.unread) || 0); live.failures = 0; live.status = 'Live updates connected';
        if (changed) { calEpoch++; calCache = []; resCache = {}; live.dirty = true; if (state.drawer) live.drawerPending = true; }
        if (changed) refreshDrawerOnApproval(snapshot.items, previousItems);
        updateLiveButton(); flushLiveRefresh();
      }).catch(function (error) {
        if (!current()) return;
        live.failures++; delay = Math.min(30000, 1000 * Math.pow(2, Math.min(live.failures - 1, 5)));
        live.status = 'Updates reconnecting';
        if (error.status === 403 || error.status === 404) { live.unsupported = true; live.status = 'Updates unavailable; periodic refresh active'; }
        updateLiveButton();
      }).finally(function () {
        if (!current()) return;
        if (live.controller === controller) live.controller = null;
        if (!live.unsupported) live.timer = setTimeout(poll, delay);
      });
    }
    live.status = 'Connecting'; updateLiveButton(); poll();
  }
  var LIVE_LABELS = { confirmed: 'Interview scheduled', rescheduled: 'Interview rescheduled', cancelled: 'Interview cancelled', completed: 'Interview completed', no_show: 'Client did not attend', not_completed: 'Interview Not Completed', assessment_status: 'Assessment updated', advisor_details_confirmed: 'Advisor confirmed AR assessment details', advisor_details_correction_requested: 'Advisor requested corrections to AR assessment details', result_released: 'Result released', result_email_sent: 'Result e-mail sent', result_email_delivered: 'Result e-mail delivered', result_email_bounced: 'Result e-mail bounced', result_opened: 'Result opened', result_accepted: 'Result accepted', result_rejected: 'Result rejected' };
  function notificationIdentity(item) {
    var result = { client: '', advisor: '' };
    if (!item || ['RGOS', 'RGAB'].indexOf(item.company) < 0 || typeof item.booking_id !== 'string') return result;
    var dr = state.drawer; var current = dr && dr.b && dr.id === item.booking_id && dr.b.company === item.company ? dr : null;
    var candidates = (current ? [current.b] : []).concat(state.items || [], state.wide || []);
    function label(value) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160) : ''; }
    candidates.forEach(function (booking) {
      if (!booking || booking.id !== item.booking_id || booking.company !== item.company) return;
      var details = booking.details || {};
      if (!result.client) result.client = label(details.client_name);
      if (!result.advisor) result.advisor = label(details.advisor_name);
    });
    if (!result.advisor && current && current.extra) result.advisor = label(current.extra.advisor_name);
    return result;
  }
  function operationalGuidance(item) {
    var uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    if (!item || item.record_type !== 'operational_issue' || item.event !== 'operational_issue' || ['RGOS', 'RGAB'].indexOf(item.company) < 0 || !uuid.test(item.issue_id || '') || item.id !== 'issue:' + item.issue_id) return null;
    var catalog = {
      duplicate_booking: { title: 'Possible duplicate appointment', what: 'More than one appointment may represent the same intended interview. This alert does not decide which appointment is extra.', steps: ['Open the existing records and compare their booking references, dates and statuses. A matching client name alone is not proof of a duplicate.', 'Preserve the original completed interview and every released assessment.', 'Ask the assigned advisor/counselor and interview coordinator to verify the extra appointment.', 'Only after verification, an authorized coordinator may archive or cancel the extra appointment through the company controls, recording a reason. Do not deactivate the client account.'] },
      failed_sync: { title: 'Scheduling records need reconciliation', what: 'The company and shared calendar have not confirmed the same state. This alert is not proof that a booking failed or was lost.', steps: ['Check the existing company interview and shared calendar for their current date and status.', 'Keep the original request reference. Ask the company coordinator and technical support to reconcile the records.', 'Do not submit a replacement booking or cancel an appointment merely because a reply was lost.'] },
      scheduling_unavailable: { title: 'Scheduling service needs review', what: 'The scheduling service reported an availability problem. Existing appointment status still needs to be checked.', steps: ['Check the existing interview or current request before trying again.', 'Use the booking backup guide to prepare a request for review if the calendar remains unavailable. A prepared request is not a confirmed appointment.', 'Ask the company coordinator and technical support to verify service availability. Do not delete or cancel appointments to work around the outage.'] },
      booking_recovery_pending: { title: 'Booking recovery is pending', what: 'The booking may still be reconciling. This alert does not prove that no booking exists.', steps: ['Check the current interview and its confirmation status using the same request reference.', 'Ask the company coordinator and technical support to verify recovery before repeating a write.', 'Keep the same booking identity. Do not cancel locally, create another booking or deactivate the client account while the outcome is uncertain.'] }
    };
    if (!Object.prototype.hasOwnProperty.call(catalog, item.kind)) return null;
    var entry = catalog[item.kind];
    return { title: entry.title, what: entry.what, steps: entry.steps.slice(0), reference: item.issue_id, company: item.company,
      coordinator: item.company === 'RGAB' ? 'Coordinate with the assigned Immigration Counselor and Team Leader or Management. The Super Admin handles access and technical issues.' : 'Coordinate with the assigned advisor and Team Leader or Super Admin. The Super Admin handles access and technical issues.',
      bookingId: uuid.test(item.booking_id || '') ? item.booking_id : null };
  }
  function notificationReadPath(item) {
    if (item && item.record_type === 'operational_issue') {
      var guidance = operationalGuidance(item); return guidance ? '/ui/api/operational-issues/' + guidance.reference + '/read' : '';
    }
    return item && /^[1-9][0-9]{0,18}$/.test(String(item.id)) ? '/ui/api/notifications/' + item.id + '/read' : '';
  }
  function operationalInstructions(guidance) {
    return h('div', { class: 'operational-guidance' },
      h('p', { text: guidance.what }),
      h('p', null, h('strong', { text: 'Who to coordinate with: ' }), guidance.coordinator),
      h('h4', { text: 'Next steps' }), h('ol', null, guidance.steps.map(function (step) { return h('li', { text: step }); })),
      h('p', { class: 'note', text: 'Issue reference: ' + guidance.reference }),
      h('p', { class: 'note', text: 'Marking this alert as read means you have seen it. It does not resolve the issue or deactivate any record.' }));
  }

  function notificationsDialog() {
    if (document.getElementById('notifications-dialog')) return;
    var opener = document.activeElement; var session = liveSession;
    var list = h('div', { class: 'notification-list' });
    var showAll = false; var unreadFilter; var allFilter;
    var message = h('p', { class: 'note', role: 'status', 'aria-live': 'polite' });
    var dialog = h('dialog', { id: 'notifications-dialog', class: 'notifications-dialog', 'aria-labelledby': 'notifications-title' });
    function draw() {
      list.textContent = ''; message.textContent = '';
      unreadFilter.setAttribute('aria-pressed', String(!showAll)); allFilter.setAttribute('aria-pressed', String(showAll));
      var visible = live.items.filter(function (item) { return showAll || !item.read; });
      visible.forEach(function (item) {
        var issue = operationalGuidance(item);
        if (item.record_type === 'operational_issue' && !issue) return;
        var identity = issue && !issue.bookingId ? { client: '', advisor: '' } : notificationIdentity(item);
        var mark = h('button', { class: 'btn secondary', type: 'button', text: item.read ? 'Read' : 'Mark as read', disabled: !!item.read });
        var row = h('article', { class: 'notification-item' + (issue ? ' notification-operational' : '') + (item.read ? ' is-read' : '') },
          h('div', { class: 'notification-heading' }, ['RGAB', 'RGOS'].indexOf(item.company) >= 0 ? companyBadge(item.company) : null, h('h3', { text: issue ? issue.title : (item.event === 'assessment_status' && item.assessment_status === 'approved' ? 'Assessment approved. Check release status.' : LIVE_LABELS[item.event] || 'Interview updated') })),
          h('p', { class: 'notification-identity', text: identity.client || (issue && !issue.bookingId ? 'Company-level alert; no interview attached.' : 'Details available in interview') }),
          identity.advisor ? h('p', { class: 'note notification-advisor', text: 'Assigned advisor/counselor: ' + identity.advisor }) : null,
          h('p', { class: 'note', text: Number.isFinite(Date.parse(item.at)) ? new Date(item.at).toLocaleString('en-GB', { timeZone: TZ }) + ' Dubai time' : 'Recent interview update' }),
          Number.isFinite(Date.parse(item.start)) ? h('p', { class: 'note', text: 'Appointment: ' + fmtDay(localDate(item.start)) + ' at ' + localTime(item.start) + ' Dubai time' }) : null,
          issue ? operationalInstructions(issue) : null,
          item.event === 'not_completed' ? h('p', { class: 'notification-explanation', text: INCOMPLETE_EXPLANATION }) : null,
          item.event === 'assessment_status' && ASSESS[item.assessment_status] ? h('p', { class: 'note', text: 'Assessment: ' + ASSESS[item.assessment_status] + '. View the interview for its available next step.' }) : null,
          h('div', { class: 'notification-actions' }, mark, (issue && !issue.bookingId) ? null : h('button', { class: 'btn secondary', type: 'button', text: 'View interview', onclick: function () { dialog.close(); openDrawer(item.booking_id); } })));
        mark.addEventListener('click', function () {
          var readPath = notificationReadPath(item); if (!readPath) return;
          mark.disabled = true; mark.textContent = 'Saving…';
          api('POST', readPath, {}).then(function () {
            if (session !== liveSession || !state.user) return;
            live.items.forEach(function (existing) { if (String(existing.id) === String(item.id)) { if (!existing.read) live.unread = Math.max(0, live.unread - 1); existing.read = true; } }); item.read = true;
            if (showAll) { row.classList.add('is-read'); mark.textContent = 'Read'; } else { draw(); unreadFilter.focus(); }
            updateLiveButton(); message.textContent = issue ? 'Alert marked as read. This does not resolve the issue.' : 'Update marked as read.';
          }).catch(function (error) { if (session === liveSession) { mark.disabled = false; mark.textContent = 'Mark as read'; message.textContent = error.message; } });
        });
        list.appendChild(row);
      });
      if (!visible.length) list.appendChild(h('p', { id: 'notifications-empty', class: 'note', text: liveEmptyText(showAll) }));
      if (live.items.length >= 50) list.appendChild(h('p', { class: 'note', text: 'Showing up to 50 updates. After marking items as read, refresh the list to see more unchecked updates.' }));
    }
    var close = h('button', { class: 'btn secondary', type: 'button', text: 'Close', onclick: function () { dialog.close(); } });
    dialog.__refresh = draw;
    dialog.appendChild(h('div', { class: 'notification-dialog-heading' }, h('h2', { id: 'notifications-title', text: 'Interview updates' }), close));
    dialog.appendChild(h('p', { class: 'note', text: 'Unchecked updates stay unread until you mark them as read. Opening this menu does not acknowledge them. Company delivery and advisor notifications remain separate.' }));
    dialog.appendChild(h('p', { id: 'notifications-connection', class: 'note', text: live.status + '. New updates appear when you refresh this list.' }));
    dialog.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Refresh list', onclick: draw }));
    dialog.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Retry updates', onclick: function () { live.unsupported = false; live.failures = 0; startLive(false); draw(); } }));
    unreadFilter = h('button', { class: 'btn secondary', type: 'button', text: 'Unread', onclick: function () { showAll = false; draw(); } });
    allFilter = h('button', { class: 'btn secondary', type: 'button', text: 'All updates', onclick: function () { showAll = true; draw(); } });
    dialog.appendChild(h('div', { class: 'notification-filters', role: 'group', 'aria-label': 'Filter updates' }, unreadFilter, allFilter));
    dialog.appendChild(message); dialog.appendChild(list); draw();
    dialog.addEventListener('close', function () { dialog.remove(); if (opener && opener.isConnected) opener.focus(); flushLiveRefresh(); });
    document.body.appendChild(dialog); dialog.showModal(); close.focus();
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'visible') stopLive(); else { startLive(false); flushLiveRefresh(); } });
  document.addEventListener('focusout', function () { if (live.dirty) setTimeout(flushLiveRefresh, 0); });
  document.addEventListener('click', function () { if (live.dirty) setTimeout(flushLiveRefresh, 0); });
  // ---- D-68 Interviewer workspace (owner, 11 Dec 2026): today's and past interviews of both companies (no company shown), client details, documents beside a viewer, the five-criteria score, an internal note and feedback for the client.
  // After submit the score is locked for the interviewer; Aira edits it from her side (history by name). Typed values are kept in memory while the page stays open.
  var IV_CLOCK = ['gb-london', 'pt-lisbon', 'fr-paris', 'de-berlin', 'es-madrid', 'it-rome', 'pl-warsaw', 'gr-athens'];   // the European places the interviewer sees side by side, UAE first
  var iv = { blocked: null, dirty: false, hb: null, poll: null, page: '', mode: 'today', items: null, loading: false, error: '', id: null, detail: null, detailErr: '', docs: null, docsErr: '', view: null, forms: {}, busy: false, msg: '', lastActive: Date.now(), ka: null, urls: [] };
  function fmt12(iso) { var t = localTime(iso); var hh = parseInt(t.slice(0, 2), 10); var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12; if (hh === 0) hh = 12; return hh + ':' + t.slice(3) + ' ' + ap; }
  function initials(n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function ivResultWord(total, max) { var pct = max ? total * 100 / max : 0; return pct >= 75 ? 'Passed' : pct >= 50 ? 'On Hold' : 'Failed'; }
  function ivChipKind(w) { return w === 'Passed' ? 'ok' : w === 'On Hold' ? 'warn' : 'bad'; }
  function ivLoad() {
    if (iv.loading) return; iv.loading = true; loadNotices();
    var from = new Date(Date.now() - 31 * 86400000).toISOString(), to = new Date(Date.now() + 9 * 86400000).toISOString();
    if (typeof getToken === 'function' && getToken()) setToken(getToken(), 'interviewer'); api('GET', '/ui/api/interviewer/calendar?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)).then(function (c) { iv.items = c.items || []; iv.error = ''; })
      .catch(function () { iv.error = 'The interviews could not be loaded. Try again.'; if (!iv.items) iv.items = []; }).then(function () { iv.loading = false; ivRender(); });
  }
  function ivRender() { var m = document.getElementById('main'); if (!m) return; m.textContent = ''; var nb = noticesBar(); if (nb) m.appendChild(nb); var rc = !iv.id && !iv.page ? resumeCard() : null; if (rc) m.appendChild(rc); m.appendChild(iv.page === 'clock' && !iv.id ? ivClockPage() : iv.page === 'guide' && !iv.id ? ivGuidePage() : iv.id ? ivWorkspace() : ivHome());
    document.querySelectorAll('nav.ivnav button').forEach(function (b) { b.setAttribute('aria-selected', String((b.getAttribute('data-page') || '') === (iv.id ? '' : iv.page))); }); }
  // D-71: the interviewer's own guide (narrated video + the same steps in writing). Shown first on the very first visit, then always one tap away in the menu (left on a computer, bottom on a phone).
  function ivGuideSeen() { try { return window.localStorage.getItem('pic_iv_guide_seen') === '1'; } catch (e) { return false; } }
  function ivHelpClosed() { try { return window.localStorage.getItem('pic_iv_help_closed') === '1'; } catch (e) { return false; } }
  function ivGuideMark() { try { window.localStorage.setItem('pic_iv_guide_seen', '1'); } catch (e) { /* kept for this visit */ } }
  function ivGo(page) { if (iv.id) ivClose(); iv.page = page; ivRender(); }
  function ivNav() {
    return h('nav', { class: 'tabs ivnav', role: 'tablist', 'aria-label': 'Menu' }, [['', 'My clients'], ['guide', 'Tutorial'], ['clock', 'World clock']].map(function (t) {
      return h('button', { role: 'tab', type: 'button', 'data-page': t[0], 'aria-selected': String(iv.page === t[0]), text: t[1], onclick: function () { ivGo(t[0]); } });
    }));
  }
  var IV_STEPS = [
    ['Sign in the first time', 'Use the temporary PIN or password and leave the code empty. Install Google Authenticator, add the setup key, type the 6-digit code, and choose your own.'],
    ['Your day', 'The Interviews page lists today\'s interviews with the time in Dubai and in the client\'s country. Past interviews are one tap away.'],
    ['Open an interview', 'You see the client name, position, country applied and salary, plus a large live clock for the client\'s country, so you can answer "what time is it there?" at once.'],
    ['Documents', 'Press View beside a document. It opens on the right, view only, and cannot be downloaded.'],
    ['Score', 'Score each of the five criteria from 0 to 20. The total and result word appear by themselves. Write the internal note (staff only). The feedback for the client is optional.'],
    ['Submit', 'Press Submit score and note. The score is then locked. The facilitator reviews it and sends the result. If something is wrong, tell the facilitator.'],
    ['If the facilitator is editing', 'You will see a message and the form locks. It unlocks by itself when the facilitator is done, so nobody scores twice.'],
    ['World clock and password', 'Open World clock to compare time zones. Change password is in the top bar.']
  ];
  function ivGuidePage() {
    var first = !ivGuideSeen(); var msg = h('p', { class: 'ivlocked', role: 'status', hidden: true });
    var video = h('video', { class: 'player', controls: true, preload: 'metadata', src: 'videos/interviewer-guide.mp4', poster: 'videos/interviewer-guide.png', 'aria-label': 'Interviewer guide' });
    video.addEventListener('ended', function () { ivGuideMark(); msg.hidden = false; msg.textContent = 'Well done. You can watch this again any time under Tutorial in the menu.'; });
    return h('div', { class: 'ivguide' },
      h('div', { class: 'card' }, h('h2', { text: first ? 'Welcome. Please watch this short guide first' : 'Tutorial' }),
        h('p', { class: 'note', text: 'About 3 minutes, in English. It shows every step of your work in this portal.' }), video, msg,
        h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', id: 'iv-start', text: first ? 'I watched it, start working' : 'Back to my interviews', onclick: function () { ivGuideMark(); iv.page = ''; ivRender(); } }),
          first ? h('button', { class: 'btn secondary', type: 'button', text: 'Skip for now', onclick: function () { ivGuideMark(); iv.page = ''; ivRender(); } }) : null)),
      h('div', { class: 'card' }, h('h3', { text: 'Working together with the facilitator' }), h('p', { class: 'note', text: 'A short, friendly video: you score the interview, the facilitator checks it and sends the result. About 2 minutes.' }), h('video', { class: 'player', controls: true, preload: 'metadata', src: 'videos/interviewer-and-facilitator.mp4', poster: 'videos/interviewer-and-facilitator.png', 'aria-label': 'Interviewer and facilitator together' })),
      h('div', { class: 'card' }, h('h3', { text: 'Step by step' }), h('ol', { class: 'pwsteps' }, IV_STEPS.map(function (x) { return h('li', null, h('strong', { text: x[0] + '. ' }), x[1]); }))));
  }
  function ivClockPage() { return h('div', { class: 'ivw' }, h('button', { class: 'btn secondary', type: 'button', text: 'Back to my interviews', onclick: function () { iv.page = ''; ivRender(); } }), worldClockTab()); }
  function ivPlace(d) {   // the client's country (as the company reports it) -> a place in the world clock
    var cands = []; if (d && d.country_applied) cands.push(String(d.country_applied)); ((d && d.info) || []).forEach(function (x) { if (/country/i.test(x.label)) cands.push(String(x.value || '')); });
    for (var i = 0; i < cands.length; i++) { var c = cands[i].trim().toLowerCase(); if (!c) continue; for (var k = 0; k < WC_ALL.length; k++) if (WC_ALL[k].country.toLowerCase() === c) return WC_ALL[k]; for (var k2 = 0; k2 < WC_ALL.length; k2++) if (c.indexOf(WC_ALL[k2].country.toLowerCase()) >= 0 || WC_ALL[k2].city.toLowerCase() === c) return WC_ALL[k2]; }
    return null;
  }
  function ivNowBox(d) {   // the time in the client's country, right now, big and ticking: the interviewer can answer "what time is it there?" at once
    var pl = ivPlace(d); if (!pl) return h('div', { class: 'ivnow none' }, h('small', { text: 'Client country time' }), h('b', { text: 'Country not provided' }));
    var pt = wcParts(pl.tz, new Date());
    return h('div', { class: 'ivnow', 'aria-live': 'off' }, h('small', { text: 'Time now in ' + pl.country + ' (' + pl.city + ')' }),
      h('b', { class: 'wc-time ivnow-time', 'data-tz': pl.tz, 'data-secs': '1', text: wcTime(pt, true) }), h('span', { class: 'ivnow-date', 'data-tz': pl.tz, text: pt.wd + ', ' + WC_MONTHS[pt.mo - 1] + ' ' + pt.d }));
  }
  function ivClientTime(iso, d) { var pl = ivPlace(d); if (!pl) return ''; return wcTime(wcParts(pl.tz, new Date(iso)), false) + ' in ' + pl.country; }
  function ivTouch() { iv.lastActive = Date.now(); }
  // D-70: the lock on the interview he is scoring. It starts with his first input, is refreshed every 15 s, and ends on submit, back or leave. Aira sees it live and cannot score or edit meanwhile.
  function ivLockPing() {
    var id = iv.id; if (!id) return;
    api('POST', '/ui/api/interviewer/interview/' + id + '/editing', {}).then(function (r) { if (iv.id !== id) return; var was = !!iv.blocked; iv.blocked = r.ok ? null : { reason: r.reason, staff: !!r.staff }; if (was !== !!iv.blocked) ivRender(); }).catch(function () {});
  }
  function ivDirty() { if (iv.dirty || !iv.id) return; iv.dirty = true; ivLockPing(); if (!iv.hb) iv.hb = setInterval(function () { if (!state.user || !iv.id) { clearInterval(iv.hb); iv.hb = null; return; } ivLockPing(); }, 15000); }
  function ivWatch(on) {   // while the workspace is open: is the facilitator editing this score right now?
    if (iv.poll) { clearInterval(iv.poll); iv.poll = null; } if (!on) return;
    iv.poll = setInterval(function () { var id = iv.id; if (!state.user || !id) { clearInterval(iv.poll); iv.poll = null; return; } if (iv.dirty) return;
      api('GET', '/ui/api/interviewer/interview/' + id + '/editing').then(function (r) { if (iv.id !== id) return; var now = r.lock && r.lock.staff && !r.lock.mine ? { reason: 'held', staff: true } : null; if (!!now !== !!iv.blocked) { iv.blocked = now; ivRender(); } }).catch(function () {}); }, 8000);
  }
  function ivKeepAlive(on) {   // the account signs out after 10 idle minutes; while the person is working on a score the session is kept alive, nothing else is changed
    if (iv.ka) { clearInterval(iv.ka); iv.ka = null; }
    if (on) iv.ka = setInterval(function () { if (!state.user || !iv.id) { clearInterval(iv.ka); iv.ka = null; return; } if (Date.now() - iv.lastActive < 25 * 60000 && document.visibilityState === 'visible') api('GET', '/ui/api/me').catch(function () {}); }, 240000);
  }
  function ivHome() {
    var today = todayDubai(); var all = (iv.items || []).filter(function (item) { return !isManualVerification(item); });
    var list = all.filter(function (i) { var d = localDate(i.start); return iv.mode === 'today' ? d === today : d < today; }).sort(function (a, b) { return iv.mode === 'today' ? Date.parse(a.start) - Date.parse(b.start) : Date.parse(b.start) - Date.parse(a.start); });
    var wrap = h('div', { class: 'ivhome' },
      h('p', { class: 'note', text: 'Signed in as ' + state.user.email + '. You can view interviews and documents and add scores. Nothing else.' }),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Interviews' }, [['today', 'Today'], ['past', 'Past interviews']].map(function (t) { return h('button', { type: 'button', 'aria-pressed': String(iv.mode === t[0]), text: t[1], onclick: function () { iv.mode = t[0]; ivRender(); } }); })));
    if (iv.error) wrap.appendChild(h('p', { class: 'err', text: iv.error }));
    var card = h('div', { class: 'card' }, h('h2', { text: iv.mode === 'today' ? fmtDay(today) + ' (Dubai time)' : 'Past interviews (last 30 days)' }));
    if (iv.loading && !all.length) card.appendChild(h('p', { class: 'note', text: 'Loading interviews...' }));
    else if (!list.length) card.appendChild(h('p', { class: 'note', text: iv.mode === 'today' ? 'No interviews today.' : 'No past interviews in the last 30 days.' }));
    var lastDay = '';
    list.forEach(function (it) {
      var d = it.details || {}; var day = localDate(it.start);
      if (iv.mode === 'past' && day !== lastDay) { lastDay = day; card.appendChild(h('h3', { class: 'ivday', text: fmtDay(day) })); }
      var name = d.client_name || (it.details_unavailable ? 'Details unavailable' : 'Loading details');
      var canOpen = true;
      card.appendChild(h('div', { class: 'ivrow' },
        h('span', { class: 'ivt' }, fmt12(it.start), h('small', { class: 'ivct', text: ivClientTime(it.start, d) || ' ' }), it.join_url ? h('small', { class: 'zoomready', text: 'Zoom link ready' }) : null),
        h('span', { class: 'ivwho' }, h('strong', { text: name }), d.job_position ? h('span', { class: 'note', text: ' - ' + d.job_position }) : null),
        chip(statusLabel(it.status), statusKind(it.status)), it.scored ? chip('Scored', 'ok') : null,
        canOpen ? h('button', { class: 'btn secondary', type: 'button', text: 'Open', onclick: function () { ivOpen(it.id); } }) : null));
    });
    wrap.appendChild(card);
    wrap.appendChild(h('button', { class: 'btn secondary', type: 'button', text: 'Refresh list', onclick: function () { ivLoad(); } }));
    return wrap;
  }
  // Phones cannot show a PDF inside a page, so its pages are drawn here (free viewer "pdf.js", kept in /pdfjs). Nothing is downloaded to the device.
  var pdfLib = null;
  function pdfAsset(p) { return new URL('pdfjs/' + p, document.baseURI).href; }
  function pdfPages(bytes, title, stamp) {
    var box = h('div', { class: 'pdfpages', role: 'document', 'aria-label': title }, h('p', { class: 'note', text: 'Opening the pages...' }));
    if (!pdfLib) pdfLib = import(pdfAsset('pdf.min.mjs')).then(function (lib) { lib.GlobalWorkerOptions.workerSrc = pdfAsset('pdf.worker.min.mjs'); return lib; });
    pdfLib.then(function (lib) {
      return lib.getDocument({ data: bytes, useWasm: false, useSystemFonts: false, wasmUrl: pdfAsset('wasm/'), cMapUrl: pdfAsset('cmaps/'), cMapPacked: true, standardFontDataUrl: pdfAsset('standard_fonts/') }).promise;
    }).then(function (doc) {
      var total = Math.min(doc.numPages, 40);
      box.textContent = '';
      box.appendChild(h('p', { class: 'note', text: total + (total === 1 ? ' page' : ' pages') + '. Tap a page to make it bigger or smaller.' }));
      function draw(n) {
        if (n > total) return null;
        return doc.getPage(n).then(function (pg) {
          var vp = pg.getViewport({ scale: 1 }); vp = pg.getViewport({ scale: 1400 / vp.width });
          var cv = h('canvas', { class: 'pdfpage', onclick: function () { box.classList.toggle('big'); } });
          cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
          box.appendChild(cv);
          return pg.render({ canvas: cv, viewport: vp }).promise.then(function () {
            stampCanvas(cv, stamp);
            return draw(n + 1);
          });
        });
      }
      return draw(1);
    }).catch(function () { box.textContent = ''; box.appendChild(h('p', { class: 'err', text: 'This document could not be opened. Refresh the page and try again.' })); });
    return box;
  }
  // Any uploaded file type. The type is read from the file itself; only a PDF or a picture is ever handed to the browser as a link, everything else is drawn here and nothing leaves the device.
  var viewerLibs = {};
  function viewerLib(file) {
    if (!viewerLibs[file]) viewerLibs[file] = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = new URL('viewers/' + file, document.baseURI).href; s.onload = ok; s.onerror = function () { delete viewerLibs[file]; s.remove(); no(new Error('load')); }; document.head.appendChild(s); });
    return viewerLibs[file];
  }
  function fileKind(b, mime) {
    var head = String.fromCharCode.apply(null, b.subarray(0, 1024)); var at = function (i, s) { return head.substr(i, s.length) === s; };
    if (head.indexOf('%PDF-') >= 0) return 'pdf';
    if (at(0, '\xFF\xD8\xFF')) return 'jpg';
    if (at(0, '\x89PNG')) return 'png';
    if (at(0, 'GIF8')) return 'gif';
    if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
    if (at(0, 'BM')) return 'bmp';
    if (at(0, 'II*\x00') || at(0, 'MM\x00*')) return 'tiff';
    if (at(4, 'ftyp')) return /^(avif|avis)/.test(head.substr(8, 4)) ? 'avif' : /^(hei|hev|mif1|msf1)/.test(head.substr(8, 4)) ? 'heic' : 'other';
    if (at(0, 'PK\x03\x04')) return 'zip';
    if (at(0, '\xD0\xCF\x11\xE0')) return 'oldoffice';
    if (at(0, '{\\rtf')) return 'rtf';
    if (mime === 'image/svg+xml' || /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'svg';
    for (var i = 0; i < Math.min(b.length, 4000); i++) if (b[i] < 9 || (b[i] > 13 && b[i] < 32 && b[i] !== 27)) return 'other';
    return 'text';
  }
  var PICTURES = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' };
  var SAVE_AS = { pdf: 'pdf', jpg: 'jpg', png: 'png', gif: 'gif', webp: 'webp', bmp: 'bmp', avif: 'avif', svg: 'svg', tiff: 'tif', heic: 'heic', rtf: 'rtf', text: 'txt' };
  function fileSaveExt(kind, mime) { return SAVE_AS[kind] || ({ 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.oasis.opendocument.text': 'odt' })[mime] || 'bin'; }
  // Old Word files (.doc): the text is read out of the file here.
  function oldWordText(b) {
    var v = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = function (o) { return v.getUint16(o, true); }, u32 = function (o) { return v.getUint32(o, true); };
    var ss = 1 << u16(30), per = ss / 4, i, j;
    var at = function (n) { return (n + 1) * ss; };
    var fatSecs = []; for (i = 0; i < 109; i++) { var s0 = u32(76 + i * 4); if (s0 < 0xFFFFFFFA) fatSecs.push(s0); }
    var dif = u32(68); for (i = 0; dif < 0xFFFFFFFA && i < 100; i++) { for (j = 0; j < per - 1; j++) { var s1 = u32(at(dif) + j * 4); if (s1 < 0xFFFFFFFA) fatSecs.push(s1); } dif = u32(at(dif) + (per - 1) * 4); }
    var fat = []; fatSecs.forEach(function (s) { for (var k = 0; k < per; k++) fat.push(u32(at(s) + k * 4)); });
    function chain(start, table, size, unit, off) { var out = new Uint8Array(size), pos = 0, s = start, guard = 0; while (s < 0xFFFFFFFA && pos < size && guard++ < 200000) { var o = off(s); out.set(o.subarray(0, Math.min(unit, size - pos)), pos); pos += unit; s = table[s]; } return out; }
    var big = function (start, size) { return chain(start, fat, size, ss, function (s) { return b.subarray(at(s), at(s) + ss); }); };
    var dirLen = 0; for (var d = u32(48); d < 0xFFFFFFFA && dirLen < 1000 * ss; d = fat[d]) dirLen += ss;
    var dir = big(u32(48), dirLen), dv = new DataView(dir.buffer), ent = {};
    for (i = 0; i + 128 <= dir.length; i += 128) { var nl = dv.getUint16(i + 64, true); if (!nl) continue; var name = new TextDecoder('utf-16le').decode(dir.subarray(i, i + nl - 2)); ent[name] = { type: dir[i + 66], start: dv.getUint32(i + 116, true), size: dv.getUint32(i + 120, true) }; }
    var root = ent['Root Entry'], mini = root ? big(root.start, root.size) : null;
    var mfatLen = u32(64) * ss, mfatB = mfatLen ? big(u32(60), mfatLen) : new Uint8Array(0), mfat = []; var mv = new DataView(mfatB.buffer); for (i = 0; i + 4 <= mfatB.length; i += 4) mfat.push(mv.getUint32(i, true));
    var stream = function (n) { var e = ent[n]; if (!e) throw new Error('missing'); if (e.size > b.length) throw new Error('bad'); return e.size < u32(56) ? chain(e.start, mfat, e.size, 64, function (s) { return mini.subarray(s * 64, s * 64 + 64); }) : big(e.start, e.size); };
    var doc = stream('WordDocument'), w = new DataView(doc.buffer, doc.byteOffset, doc.byteLength), flags = w.getUint16(10, true);
    if (flags & 0x100) throw new Error('protected');
    var tbl = stream(flags & 0x200 ? '1Table' : '0Table'), t = new DataView(tbl.buffer, tbl.byteOffset, tbl.byteLength);
    var p = w.getUint32(0x1A2, true), end = p + w.getUint32(0x1A6, true), ccp = w.getUint32(0x4C, true);
    while (p < end && tbl[p] === 1) p += 3 + t.getUint16(p + 1, true);
    if (tbl[p] !== 2) throw new Error('bad');
    var n = (t.getUint32(p + 1, true) - 4) / 12, cps = p + 5, pcds = cps + (n + 1) * 4, text = '';
    var one = new TextDecoder('windows-1252'), two = new TextDecoder('utf-16le');
    for (i = 0; i < n; i++) {
      var len = t.getUint32(cps + (i + 1) * 4, true) - t.getUint32(cps + i * 4, true), fc = t.getUint32(pcds + i * 8 + 2, true);
      if (fc & 0x40000000) { var o1 = (fc & 0x3FFFFFFF) / 2; text += one.decode(doc.subarray(o1, o1 + len)); } else text += two.decode(doc.subarray(fc, fc + len * 2));
      if (text.length >= ccp || text.length > 300000) break;
    }
    return text.slice(0, Math.min(ccp, 200000)).replace(/\x13[^\x13\x14\x15]*\x14?/g, '').replace(/\r|\x0B|\x0C/g, '\n').replace(/\x07/g, '\t').replace(/[\x00-\x08\x0E-\x1F]/g, '');
  }
  // Word, Excel, PowerPoint and OpenDocument files are all packed files; open the pack and show what is inside.
  function packedView(bytes, sheet) {
    return viewerLib('jszip.min.js').then(function () { return window.JSZip.loadAsync(bytes.slice().buffer); }).then(function (zip) {
      var has = function (n) { return !!zip.file(n); };
      var xml = function (n) { var f = zip.file(n); return f ? f.async('string').then(function (s) { if (s.length > 8000000) throw new Error('large'); return new DOMParser().parseFromString(s, 'application/xml'); }) : Promise.resolve(null); };
      var all = function (node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', name)); };
      var numbered = function (re) { return Object.keys(zip.files).filter(function (n) { return re.test(n); }).sort(function (a, b) { return a.match(/(\d+)\.xml$/)[1] - b.match(/(\d+)\.xml$/)[1]; }).slice(0, 40); };
      if (has('word/document.xml')) return viewerLib('mammoth.browser.min.js').then(function () { return window.mammoth.convertToHtml({ arrayBuffer: bytes.slice().buffer }); }).then(function (r) { cleanNodes(new DOMParser().parseFromString(r.value, 'text/html').body, sheet()); });
      if (has('xl/workbook.xml')) return Promise.all([xml('xl/sharedStrings.xml'), Promise.all(numbered(/^xl\/worksheets\/sheet\d+\.xml$/).map(xml))]).then(function (r) {
        var shared = r[0] ? all(r[0], 'si').map(function (si) { return all(si, 't').map(function (x) { return x.textContent; }).join(''); }) : [];
        var el = sheet();
        r[1].forEach(function (ws, n) {
          el.appendChild(h('h4', { text: 'Sheet ' + (n + 1) }));
          var table = document.createElement('table');
          all(ws, 'row').slice(0, 500).forEach(function (row) {
            var tr = document.createElement('tr'), col = 0;
            all(row, 'c').forEach(function (c) {
              var letters = (c.getAttribute('r') || '').replace(/\d+/g, ''), want = 0; for (var k = 0; k < letters.length; k++) want = want * 26 + letters.charCodeAt(k) - 64;
              while (col < want - 1 && col < 40) { tr.appendChild(document.createElement('td')); col++; }
              if (col >= 40) return;
              var v = all(c, 'v')[0], val = c.getAttribute('t') === 's' && v ? shared[Number(v.textContent)] : c.getAttribute('t') === 'inlineStr' ? all(c, 't').map(function (x) { return x.textContent; }).join('') : v ? v.textContent : '';
              var td = document.createElement('td'); td.textContent = val || ''; tr.appendChild(td); col++;
            });
            table.appendChild(tr);
          });
          el.appendChild(table);
        });
      });
      if (has('ppt/presentation.xml')) return Promise.all(numbered(/^ppt\/slides\/slide\d+\.xml$/).map(xml)).then(function (slides) {
        var el = sheet(); slides.forEach(function (s, n) { el.appendChild(h('h4', { text: 'Slide ' + (n + 1) })); all(s, 'p').forEach(function (p) { var t = all(p, 't').map(function (x) { return x.textContent; }).join(''); if (t.trim()) el.appendChild(h('p', { text: t })); }); });
      });
      if (has('content.xml')) return xml('content.xml').then(function (d) { var el = sheet(); Array.prototype.forEach.call(d.getElementsByTagName('*'), function (p) { if (p.localName === 'p' || p.localName === 'h') el.appendChild(h('p', { text: p.textContent })); }); });
      // any other packed file: say what is inside
      var el2 = sheet(); el2.appendChild(h('p', { text: 'This is a packed (zip) file. It holds:' })); Object.keys(zip.files).slice(0, 200).forEach(function (n) { el2.appendChild(h('p', { text: n })); });
    });
  }
  // Rich text: walk the file and keep only the words, skipping the font, colour, style and picture blocks.
  function rtfText(src) {
    var out = '', skip = 0, depth = 0, i = 0, m, re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-z'])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
    var HIDE = /^(fonttbl|colortbl|stylesheet|info|pict|listtable|listoverridetable|rsidtbl|themedata|colorschememapping|datastore|latentstyles|object|fldinst|header|footer|generator|xmlnstbl)$/;
    var cp = new TextDecoder('windows-1252'), skipChars = 0;
    while ((m = re.exec(src)) && out.length < 200000) {
      if (m[5] === '{') { depth++; continue; }
      if (m[5] === '}') { if (skip === depth) skip = 0; depth--; continue; }
      if (skip) continue;
      if (m[4] === '*') { skip = depth; continue; }
      if (m[1]) {
        var w = m[1];
        if (HIDE.test(w)) skip = depth; else if (w === 'par' || w === 'line' || w === 'row') out += '\n'; else if (w === 'tab' || w === 'cell') out += '\t';
        else if (w === 'u') { out += String.fromCharCode((Number(m[2]) + 65536) % 65536); skipChars = 1; }
      } else if (m[3]) { if (skipChars) skipChars--; else out += cp.decode(new Uint8Array([parseInt(m[3], 16)])); }
      else if (m[4]) { if (m[4] === '~') out += ' '; else if ('\\{}'.indexOf(m[4]) >= 0) out += m[4]; }
      else if (m[6]) { var t = m[6]; if (skipChars) { t = t.slice(skipChars); skipChars = 0; } out += t; }
    }
    return out;
  }
  function stampLayer(stamp) { if (!stamp) return null; var w = h('div', { class: 'docstamp', 'aria-hidden': 'true' }); for (var i = 0; i < 6; i++) w.appendChild(h('span', { text: stamp })); return w; }
  // Keep only plain text structure from a converted Word file: no links, scripts, styles or outside pictures.
  function cleanNodes(from, to) {
    var OK = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1, LI: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, STRONG: 1, EM: 1, U: 1, S: 1, SUP: 1, SUB: 1, BR: 1, IMG: 1 };
    Array.prototype.forEach.call(from.childNodes, function (n) {
      if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.nodeValue)); return; }
      if (n.nodeType !== 1) return;
      if (!OK[n.tagName]) { cleanNodes(n, to); return; }
      if (n.tagName === 'IMG') { var src = n.getAttribute('src') || ''; if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i.test(src)) { var im = document.createElement('img'); im.src = src; to.appendChild(im); } return; }
      var el = document.createElement(n.tagName); ['colspan', 'rowspan'].forEach(function (a) { var v = n.getAttribute(a); if (/^\d{1,3}$/.test(v || '')) el.setAttribute(a, v); });
      cleanNodes(n, el); to.appendChild(el);
    });
  }
  function canvasPage(box, w, h2, stamp) {
    var cv = h('canvas', { class: 'pdfpage', onclick: function () { box.classList.toggle('big'); } }); cv.width = w; cv.height = h2; box.appendChild(cv); return cv;
  }
  function stampCanvas(cv, stamp) {   // the viewer's name and the time on every page, so a screenshot shows who took it
    if (!stamp) return;
    var c = cv.getContext('2d'); var u = cv.width / 1400; c.save(); c.globalAlpha = 0.14; c.fillStyle = '#000'; c.font = 'bold ' + Math.max(14, Math.round(40 * u)) + 'px sans-serif'; c.textAlign = 'center';
    for (var y = 220 * u; y < cv.height; y += 460 * u) { c.save(); c.translate(cv.width / 2, y); c.rotate(-0.4); c.fillText(stamp, 0, 0); c.restore(); }
    c.restore();
  }
  function docView(bytes, mime, label, stamp, imgClass, url) {
    var kind = fileKind(bytes, mime);
    if (PICTURES[kind]) { var img = h('img', { class: imgClass, src: url, alt: label }); return stamp ? h('div', { class: 'docwrap' }, img, stampLayer(stamp)) : img; }
    if (kind === 'pdf') return pdfPages(bytes, label, stamp);
    var box = h('div', { class: 'pdfpages', role: 'document', 'aria-label': label }, h('p', { class: 'note', text: 'Opening...' }));
    var fail = function (msg) { box.textContent = ''; box.appendChild(h('p', { class: 'err', text: msg || 'This document could not be opened. Refresh the page and try again.' })); };
    var cannot = 'This type of file cannot be shown on screen. Please ask for it as a PDF, a Word file or a photo.';
    var sheet = function () { var el = h('div', { class: 'docsheet' }); box.textContent = ''; box.appendChild(h('div', { class: 'docwrap' }, el, stampLayer(stamp))); return el; };
    var decoder = new TextDecoder(bytes[0] === 0xFF && bytes[1] === 0xFE ? 'utf-16le' : 'utf-8');
    if (kind === 'text') { var t = decoder.decode(bytes); sheet().appendChild(h('pre', { text: t.slice(0, 200000) })); }
    else if (kind === 'rtf') {
      var plain = rtfText(decoder.decode(bytes));
      sheet().appendChild(h('pre', { text: plain.trim().slice(0, 200000) }));
    } else if (kind === 'zip') { packedView(bytes, sheet).catch(function () { fail(cannot); });
    } else if (kind === 'oldoffice') {
      try { var words = oldWordText(bytes); sheet().appendChild(h('pre', { text: words })); } catch (e) { fail(cannot); }
    } else if (kind === 'heic') {   // iPhone photo
      viewerLib('libheif.js').then(function () {
        var lib = window.libheif(); return Promise.resolve(lib.ready || lib).then(function () {
          var images = new lib.HeifDecoder().decode(bytes); if (!images.length) throw new Error('empty');
          var im = images[0], w = im.get_width(), h2 = im.get_height(); box.textContent = '';
          var cv = canvasPage(box, w, h2, stamp), c = cv.getContext('2d');
          return new Promise(function (ok, no) { im.display(c.createImageData(w, h2), function (data) { if (!data) return no(new Error('decode')); c.putImageData(data, 0, 0); stampCanvas(cv, stamp); ok(); }); });
        });
      }).catch(function () { fail(); });
    } else if (kind === 'tiff') {   // scanner pictures
      viewerLib('UTIF.js').then(function () {
        var buf = bytes.slice().buffer; var pages = window.UTIF.decode(buf).filter(function (p) { return p.t256; }).slice(0, 40); if (!pages.length) throw new Error('empty');
        box.textContent = '';
        pages.forEach(function (p) {
          window.UTIF.decodeImage(buf, p); var rgba = window.UTIF.toRGBA8(p);
          var cv = canvasPage(box, p.width, p.height, stamp), c = cv.getContext('2d'); var data = c.createImageData(p.width, p.height); data.data.set(rgba.subarray(0, data.data.length)); c.putImageData(data, 0, 0); stampCanvas(cv, stamp);
        });
      }).catch(function () { fail(); });
    } else fail(cannot);
    return box;
  }
  function ivForm(id) { if (!iv.forms[id]) iv.forms[id] = { grades: {}, touched: {}, note: '', fb: '' }; return iv.forms[id]; }
  function ivOpen(id) {
    iv.id = id; iv.draftSavedAt = null; iv.detail = null; iv.detailErr = ''; iv.docs = null; iv.docsErr = ''; ivCloseView(); iv.msg = ''; iv.blocked = null; iv.dirty = false; ivKeepAlive(true); ivWatch(true); ivRender();
    api('GET', '/ui/api/interviewer/interview/' + id + '/editing').then(function (r) { if (iv.id === id && r.lock && r.lock.staff && !r.lock.mine) { iv.blocked = { reason: 'held', staff: true }; ivRender(); } }).catch(function () {});
    api('GET', '/ui/api/interviewer/interview/' + id).then(function (b) { if (iv.id !== id) return; iv.detail = b; savePlace(id, b); if (b.score) { var f = ivForm(id); f.grades = b.score.grades; f.note = b.score.note; f.fb = b.score.client_feedback || ''; } else if (b.draft) { var fd = ivForm(id); if (!Object.keys(fd.touched).length && !fd.note && !fd.fb) { Object.keys(b.draft.grades || {}).forEach(function (k) { fd.grades[k] = b.draft.grades[k]; fd.touched[k] = true; }); fd.note = b.draft.note || ''; fd.fb = b.draft.client_feedback || ''; iv.draftSavedAt = b.draft.saved_at; } } ivRender(); })
      .catch(function () { if (iv.id === id) { iv.detailErr = 'This interview could not be opened.'; ivRender(); } });
    api('GET', '/ui/api/booking/' + id + '/documents').then(function (l) { if (iv.id !== id) return; iv.docs = l.items || []; ivRender(); }).catch(function (e) { if (iv.id === id) { iv.docsErr = e && (e.status === 403 || e.status === 404) ? 'The documents are not available for this interview right now. The company opens them from 2 hours before until 2 hours after the interview.' : 'The documents could not be loaded. Try again.'; ivRender(); } });
  }
  function ivClose() { if (iv.draftFlush) iv.draftFlush(); var id = iv.id; if (id && iv.dirty) api('POST', '/ui/api/interviewer/interview/' + id + '/editing', { release: true }).catch(function () {}); if (iv.hb) { clearInterval(iv.hb); iv.hb = null; } ivWatch(false); iv.dirty = false; iv.blocked = null; ivCloseView(); iv.id = null; iv.detail = null; ivKeepAlive(false); ivLoad(); ivRender(); }
  function ivCloseView() { iv.urls.forEach(function (u) { URL.revokeObjectURL(u); }); iv.urls = []; iv.view = null; }
  function ivShowDoc(d) {
    var id = iv.id; ivCloseView(); iv.view = { id: d.id, label: d.label, loading: true }; ivRender();
    api('GET', '/ui/api/booking/' + id + '/documents/' + encodeURIComponent(d.id)).then(function (f) {
      if (iv.id !== id || !iv.view || iv.view.id !== d.id) return;
      var bin = atob(f.data_base64); var arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var kind = fileKind(arr, f.mime); var u = URL.createObjectURL(new Blob([arr], { type: PICTURES[kind] || 'application/octet-stream' })); iv.urls.push(u); iv.view = { id: d.id, label: d.label };
      iv.view.node = docView(arr, f.mime, d.label, (state.user.display_name || 'Interviewer') + ' - ' + localDate(new Date().toISOString()) + ' ' + fmt12(new Date().toISOString()), 'ivimg', u);
      ivRender();
    }).catch(function () { if (iv.view && iv.view.id === d.id) { iv.view = { id: d.id, label: d.label, err: true }; ivRender(); } });
  }
  function ivWorkspace() {
    var b = iv.detail; var wrap = h('div', { class: 'ivw', id: 'ivw' }, h('button', { class: 'btn secondary', type: 'button', text: 'Back to my interviews', onclick: ivClose }));
    if (iv.detailErr) { wrap.appendChild(h('p', { class: 'err', text: iv.detailErr })); return wrap; }
    if (!b) { wrap.appendChild(h('p', { class: 'note', text: 'Loading interview...' })); return wrap; }
    if (isManualVerification(b)) {
      wrap.appendChild(h('p', { class: 'note', text: 'Manual Verification is handled by Aira in Command Center.' }));
      return wrap;
    }
    var d = b.details || {}; var name = d.client_name || 'Interview';
    var facts = [['Position applied', d.job_position || '-']]; if (d.country_applied) facts.push(['Country applied', d.country_applied]); if (d.salary) facts.push(['Salary', d.salary]); (d.info || []).forEach(function (x) { facts.push([x.label, x.value]); });
    wrap.appendChild(h('div', { class: 'card ivhead' },
      h('div', { class: 'ivavatar', 'aria-hidden': 'true', text: initials(name) }),
      h('div', { class: 'ivtitle' }, h('h2', { text: name }), h('p', { class: 'note', text: fmtDay(localDate(b.start)) + ' - ' + fmt12(b.start) + ' to ' + fmt12(b.end) + ' (Dubai)' + (ivClientTime(b.start, d) ? '  |  Client time: ' + ivClientTime(b.start, d) : '') })),
      ivNowBox(d), chip(statusLabel(b.status), statusKind(b.status)),
      h('div', { class: 'zoomjoin' }, b.join_url ? h('a', { class: 'btn bigbtn', href: b.join_url, target: '_blank', rel: 'noopener noreferrer', text: 'Join the Zoom call' }) : h('p', { class: 'note', text: 'No Zoom link yet. It appears here by itself once it is added.' })),
      h('div', { class: 'ivfacts' }, facts.map(function (f) { return h('div', { class: 'ivfact' }, h('small', { text: f[0] }), h('b', { text: f[1] })); }))));
    wrap.appendChild(h('details', { class: 'card ivhelp', open: !ivHelpClosed() },
      h('summary', { text: 'How to use this page (tap to open or close)', onclick: function () { try { window.localStorage.setItem('pic_iv_help_closed', ivHelpClosed() ? '0' : '1'); } catch (e) { /* ignore */ } } }),
      h('ol', { class: 'pwsteps' },
        h('li', null, h('strong', { text: 'Client time. ' }), 'The big clock at the top is the time right now in the country the client applied to. The line under the name shows what time this interview is there.'),
        h('li', null, h('strong', { text: 'Details. ' }), 'Position, country applied, salary per hour and per month, and the other facts are in the boxes under the name.'),
        h('li', null, h('strong', { text: 'Documents. ' }), 'Press View beside a document. It opens on the right, view only. It cannot be downloaded.'),
        h('li', null, h('strong', { text: 'Step 1, scores. ' }), 'Below the documents, move each of the five sliders from 0 to 20. The total out of 100 and the result appear by themselves.'),
        h('li', null, h('strong', { text: 'Step 2, note. ' }), 'Opens after all five scores. The internal note is required; the feedback for the client is optional.'),
        h('li', null, h('strong', { text: 'Step 3, submit. ' }), 'Opens after the note. Press Submit score and note. Then you are finished: the facilitator does the rest.')),
      h('button', { class: 'btn secondary', type: 'button', text: 'Watch the video tutorial', onclick: function () { iv.page = 'guide'; ivRender(); } })));
    var list = h('div', { class: 'ivdocs' }, h('h3', { text: 'Documents' }));
    if (iv.docsErr) list.appendChild(h('p', { class: 'err', text: iv.docsErr }));
    else if (!iv.docs) list.appendChild(h('p', { class: 'note', text: 'Loading...' }));
    else if (!iv.docs.length) list.appendChild(h('p', { class: 'note', text: 'No uploaded documents.' }));
    (iv.docs || []).forEach(function (dc) { list.appendChild(h('div', { class: 'ivdoc' + (iv.view && iv.view.id === dc.id ? ' on' : '') }, h('span', { text: dc.label }), h('button', { class: 'btn secondary', type: 'button', text: 'View', onclick: function () { ivShowDoc(dc); } }))); });
    var pane = h('div', { class: 'ivview' }, h('h3', { text: iv.view ? iv.view.label : 'Viewer' }));
    var page = h('div', { class: 'ivpage' });
    if (!iv.view) page.appendChild(h('p', { class: 'note', text: 'Press View on a document. It opens here, view only: no download.' }));
    else if (iv.view.loading) page.appendChild(h('p', { class: 'note', text: 'Opening...' }));
    else if (iv.view.err) page.appendChild(h('p', { class: 'err', text: 'This document could not be opened.' }));
    else { page.appendChild(iv.view.node); }
    var stamp = (state.user.display_name || 'Interviewer') + ' - ' + localDate(new Date().toISOString()) + ' ' + fmt12(new Date().toISOString());
    page.appendChild(h('div', { class: 'ivwm', 'aria-hidden': 'true', text: stamp }));
    pane.appendChild(page);
    if (iv.view) { var v = iv.view; page.addEventListener('scroll', function () { v.top = page.scrollTop; }); if (v.top) setTimeout(function () { page.scrollTop = v.top; }, 0); }
    wrap.appendChild(h('div', { class: 'card ivsplit' }, list, pane));
    wrap.appendChild(ivScoreCard(b));
    if (iv.view && window.matchMedia('(min-width: 1000px)').matches) {
      pane.insertBefore(h('button', { class: 'btn secondary ivviewclose', type: 'button', text: 'Close document', onclick: function () { ivCloseView(); ivRender(); } }), pane.firstChild);
      var main = h('div', { class: 'ivleft' }); while (wrap.firstChild) main.appendChild(wrap.firstChild); wrap.appendChild(main); wrap.appendChild(pane); wrap.classList.add('has-view');
    }
    return wrap;
  }
  function stepBox(n, title, help) { return h('section', { class: 'stepbox', 'data-step': String(n) }, h('h4', { class: 'stephead' }, h('span', { class: 'stepnum', text: String(n) }), h('span', { text: 'Step ' + n + ': ' + title }), h('span', { class: 'stepmark' })), h('p', { class: 'note stepwhy', text: help || '' })); }
  function stepSet(el, st, lockText) { el.className = 'stepbox ' + st; var mark = el.querySelector('.stepmark'), why = el.querySelector('.stepwhy'); if (why.dataset.help === undefined) why.dataset.help = why.textContent; mark.textContent = st === 'done' ? '\u2713 Done' : st === 'now' ? 'Do this now' : '\ud83d\udd12 Locked'; why.textContent = st === 'wait' ? (lockText || 'Finish the step before this one first.') : why.dataset.help; }
  var scoreChecked = {};   // booking id -> the score version the facilitator has confirmed she checked
  var ASSESS_RANK = { none: 0, draft: 1, submitted: 2, awaiting_advisor: 3, approved: 4, released: 5 };
  function staffSteps(b, dr) {   // D-76: null = no step rule for this interview (the server still enforces the take-over rule)
    var r = dr.ivScore; if (!r || ['confirmed', 'completed'].indexOf(b.status) < 0 || isHistory(b) || (!r.score && !r.takeover_required)) return null;
    var rank = ASSESS_RANK[b.assessment_status] || 0; var boss = state.user.role === 'approver'; var tk = r.takeover; var s = r.score; var key = s ? 'v' + s.version : 'own';
    var held = b.status === 'completed' || rank > 0; var scored = rank > 0 || (held && (!!s || boss || !!(tk && tk.status === 'approved')));
    var checked = rank > 1 || (scored && scoreChecked[b.id] === key);
    return { rank: rank, boss: boss, tk: tk, score: s, key: key, held: held, scored: scored, checked: checked };
  }
  function reloadScore(dr) { return api('GET', '/ui/api/booking/' + dr.b.id + '/interviewer-score').then(function (rr) { dr.ivScore = rr; dr.ivApplied = false; applyIvPrefill(dr); softRender(); }); }
  function takeoverButtons(dr, msg) {
    function decide(ok) { return function () { api('POST', '/ui/api/booking/' + dr.b.id + '/takeover/decision', { approve: ok }).then(function () { toast(ok ? 'Take-over approved.' : 'Take-over refused.', 'ok'); return reloadScore(dr); }).catch(function (e) { msg.textContent = (e && e.message) || 'This could not be saved.'; }); }; }
    return h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', id: 'tk-approve', text: 'Approve take-over', onclick: decide(true) }), h('button', { class: 'btn secondary', type: 'button', id: 'tk-refuse', text: 'Refuse', onclick: decide(false) }));
  }
  // owner, 22 Dec: the Zoom link is pasted once here. The interviewer sees it; the company is asked to show it to the advisor / counselor and e-mail the client; a broken link is replaced the same way.
  function zoomMessages(b, url, replaced) {
    var d = b.details || {}; var co = b.company === 'RGAB' ? 'Residency and Global Advisory Bureau' : 'Reside Global'; var name = d.client_name || 'Client'; var when = fmtDay(localDate(b.start)) + ' at ' + fmt12(b.start) + ' (Dubai time)';
    return {
      client: 'Subject: Your interview is set - this is your moment\n\nDear ' + name + ',\n\n' + (replaced ? 'IMPORTANT: please use this NEW Zoom link. The earlier link no longer works.\n\n' : '') + 'Congratulations! You have reached the interview stage, an important step towards the future you are working for. Many people dream of working abroad; you are taking action.\n\nYOUR INTERVIEW\nDate and time: ' + when + '\nJoin here: ' + url + '\n\nMAKE A STRONG FIRST IMPRESSION\n- Join 10 minutes early\n- Wear formal dress\n- Make sure your internet connection is good\n- Stay in a quiet, well lit place without noise\n- Check that your camera and microphone work\n\nSHOW WHY YOU ARE THE RIGHT PERSON\n- Speak clearly and with confidence\n- Share your real work experience with examples\n- Explain why you want this opportunity and why you are ready for it\n\nWHAT HAPPENS NEXT\nYour interview is assessed and your result is sent to you by e-mail. Your ' + (b.company === 'RGAB' ? 'counselor' : 'advisor') + ' stays with you for the next steps, so reply at once with any question or if the link does not open.\n\nPrepare today and give it your best. We are cheering for you.\n\nWarm regards,\n' + co + '\n\n(Please CC your ' + (b.company === 'RGAB' ? 'counselor' : 'advisor') + '.)',
      advisor: (replaced ? 'NEW Zoom link (the earlier one no longer works)' : 'Zoom link') + ' - ' + name + '\n' + when + '\n' + url + '\nPlease make sure your client has it.' };
  }
  function zoomCopy(text, what) { var fail = function () { window.prompt('Copy this:', text); }; try { navigator.clipboard.writeText(text).then(function () { toast(what + ' copied. Paste it in WhatsApp or e-mail.', 'ok'); }, fail); } catch (e) { fail(); } }
  function zoomCard(b) {
    var l = b.meeting_link || null; var open = b.status === 'confirmed' && Date.parse(b.end) > Date.now() - 6 * 3600000; if (!open && !l) return null;
    var who = b.company === 'RGAB' ? 'counselor' : 'advisor'; state.zoomDraft = state.zoomDraft || {}; var msg = h('p', { class: 'err', role: 'alert' });
    var box = h('div', { class: 'card zoomcard' }, h('h3', { text: 'Zoom link' }));
    if (l) {
      box.appendChild(h('p', { class: 'zoomurl' }, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', text: l.url })));
      var auto = l.company_state === 'sent' && l.client_emailed;
      box.appendChild(h('p', { class: 'autonote ' + (auto ? 'done' : 'hold'), role: 'status', text: 'The interviewer can see it. ' + (auto ? b.company + ' e-mailed it to the client' + (l.advisor_shown ? ', with the ' + who + ' on CC and notified in the app.' : ', but did NOT confirm the ' + who + ' was copied and notified: send the ' + who + ' message yourself.') : 'NOT sent to the client or the ' + who + ' automatically' + (l.company_state === 'not_connected' ? ' (' + b.company + ' is not connected for this yet).' : l.company_state === 'failed' ? ' (' + b.company + ' did not answer).' : '.') + ' Copy the messages below and send them yourself.') }));
      var t = zoomMessages(b, l.url, l.version > 1);
      box.appendChild(h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Copy message for the client', onclick: function () { zoomCopy(t.client, 'Client message'); } }), h('button', { class: 'btn secondary', type: 'button', text: 'Copy message for the ' + who, onclick: function () { zoomCopy(t.advisor, 'Message'); } })));
    }
    if (open) {
      var input = h('input', { type: 'url', maxlength: '500', 'aria-label': 'Zoom link', placeholder: l ? 'Paste the NEW link here to replace it' : 'Paste the Zoom link here', value: state.zoomDraft[b.id] || '', oninput: function (e) { state.zoomDraft[b.id] = e.target.value; } });
      var save = h('button', { class: 'btn', type: 'button', text: l ? 'Replace link' : 'Save link', onclick: function () {
        var url = String(input.value || '').trim(); if (!url) { msg.textContent = 'Paste the Zoom link first.'; return; }
        save.disabled = true; msg.textContent = ''; save.textContent = 'Saving...';
        api('POST', '/ui/api/booking/' + b.id + '/meeting-link', { url: url }).then(function (r) { delete state.zoomDraft[b.id]; b.meeting_link = r; toast(r.replaced ? 'Link replaced.' : 'Link saved.', 'ok'); renderMain(); }).catch(function (e) { save.disabled = false; save.textContent = l ? 'Replace link' : 'Save link'; msg.textContent = friendlyError(e, b); });
      } });
      box.appendChild(h('div', { class: 'zoomrow' }, input, save)); box.appendChild(msg);
    }
    return box;
  }
  // owner, 22 Dec: one menu for the links: every booked interview of the next two weeks
  function zoomTab() {
    var items = state.tabData.zoom; if (!items) return h('p', { class: 'note', text: 'Loading...' });
    var missing = items.filter(function (i) { return !i.meeting_link; }).length;
    var page = h('div', { class: 'zoompage' }, h('h2', { text: 'Zoom links' }), h('p', { class: 'note', text: items.length ? (missing ? missing + ' of ' + items.length + ' booked interviews still have no link.' : 'Every booked interview has a link.') + ' Paste the link once. If it is broken, paste the new one and press Replace link.' : 'No booked interviews in the next two weeks.' }));
    var day = '';
    items.forEach(function (i) {
      var dd = fmtDay(localDate(i.start)); if (dd !== day) { day = dd; page.appendChild(h('h3', { class: 'zoomday', text: dd })); }
      var d = i.details || (i.details = {}); if (!d.client_name && i.client_name) d.client_name = i.client_name;
      var card = zoomCard(i); if (!card) return; var title = card.querySelector('h3'); title.textContent = ''; title.appendChild(companyBadge(i.company)); title.appendChild(document.createTextNode(' ' + fmt12(i.start) + '  ' + (d.client_name || 'Client') + (d.advisor_name ? '  -  ' + d.advisor_name : '') + (i.meeting_link ? '' : '  -  NO LINK YET')));
      page.appendChild(card);
    });
    return page;
  }
  function stepsCard(b, dr) {
    // an interview that did not take place has no steps left: say so instead of leaving a half-done list
    if (dr.ivScore && !isHistory(b) && ['no_show', 'not_completed', 'cancelled'].indexOf(b.status) >= 0) {
      var who0 = b.company === 'RGAB' ? 'counselor' : 'advisor';
      return h('div', { class: 'card stepscard' }, h('h3', { text: 'This interview did not take place' }), h('p', { class: 'nextstep', role: 'status', text: (b.status === 'no_show' ? 'The client did not attend.' : b.status === 'not_completed' ? 'It started but was not finished.' : 'It was cancelled.') + ' No score and no result are needed. It is not counted as attended.' }), h('p', { class: 'note', text: 'If the client wants another time, the ' + who0 + ' books it in ' + b.company + '.' }));
    }
    var st = staffSteps(b, dr); if (!st) return null; var adv = b.company === 'RGAB' ? 'Counselor' : 'advisor'; var msg = h('p', { class: 'err', role: 'alert' });
    var card = h('div', { class: 'card stepscard' }, h('h3', { text: 'What to do, step by step' }), autoNote(b.id, adv.toLowerCase()));
    var rinfo = relInfo(b); var release = resultReleaseState(b, dr); var done = [st.held, st.scored, st.checked, st.rank >= 2, st.rank >= 3, st.rank >= 5 || !!(rinfo && (rinfo.pending || rinfo.done) && st.rank >= 4)]; var now = done.indexOf(false);
    var boxes = [stepBox(1, st.held ? 'The interview took place' : 'What happened in the interview?', st.held ? 'Marked completed.' : 'Press one, after the interview time.'),
      stepBox(2, 'Get the score', st.score ? 'The interviewer has sent the score.' : st.tk && st.tk.status === 'approved' ? 'You took over the scoring. Enter the grades in the grading form below.' : st.boss ? 'No score from the interviewer yet. As Super Admin you may enter the grades yourself.' : 'The interviewer gives the score. If the interviewer cannot, press "Take over scoring" and write why.'),
      stepBox(3, 'Check the score and note', 'Read the grades and the note below, correct them if needed, then confirm.'),
      stepBox(4, 'Submit the assessment', 'Press "Submit assessment" below.'),
      stepBox(5, 'Send to the ' + adv + ' for confirmation', 'Press "Send to ' + adv + ' for confirmation" below, then wait for the answer.'),
      stepBox(6, 'Release the result', st.rank >= 3 ? release.text : 'Opens when the ' + adv + ' has confirmed.')];
    var notYet = now === 0 && Date.parse(b.start) > Date.now();
    boxes.forEach(function (bx, i) { stepSet(bx, done[i] ? 'done' : i === now && !notYet && (i !== 5 || release.ready) ? 'now' : 'wait', i === 0 && notYet ? 'Not yet. The interview is on ' + localDate(b.start) + ' at ' + localTime(b.start) + ' (Dubai). The choices appear then.' : i === 5 && now === 5 ? release.text : 'Finish step ' + (now + 1) + ' first.'); card.appendChild(bx); });
    function toButton(i, action, label) { var me = h('button', { class: 'btn', type: 'button', text: label, onclick: function () {
      var x = document.querySelector('.drawer [data-action="' + action + '"]') || document.querySelector('.drawer #' + action); if (x && !x.disabled) { x.click(); return; }
      if (me.disabled) return; me.disabled = true; me.textContent = 'Working...'; msg.className = 'note'; msg.textContent = 'Sending. Please wait, this can take up to 30 seconds.';
      api('POST', '/ui/api/booking/' + b.id + '/action', { action: action }).then(function () { return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (e) { me.disabled = false; me.textContent = label; msg.className = 'err'; msg.textContent = friendlyError(e, b); });
    } }); boxes[i].appendChild(me); }
    if (now === 0 && !notYet) {
      var press = function (action) { var x = document.querySelector('.drawer [data-action="' + action + '"]'); if (x && !x.disabled) { x.click(); return; } msg.className = 'note'; msg.textContent = 'Sending...'; api('POST', '/ui/api/booking/' + b.id + '/action', action === 'mark_not_completed' ? { action: action, params: { disposition_code: 'client_disconnected_no_rejoin' }, note: INCOMPLETE_EXPLANATION } : { action: action }).then(function () { return refreshAll(); }).then(function () { openDrawer(b.id); }).catch(function (e) { msg.className = 'err'; msg.textContent = friendlyError(e, b); }); };
      var started = function () { if (Date.parse(b.start) <= Date.now()) return true; msg.textContent = 'The interview time has not started yet.'; return false; };
      boxes[0].appendChild(h('div', { class: 'outcomes' },
        h('button', { class: 'btn', type: 'button', id: 'step-completed', text: 'It took place: mark completed', onclick: function () { if (started()) press('complete_interview'); } }),
        h('button', { class: 'btn secondary', type: 'button', id: 'step-noshow', text: 'Client did not attend', onclick: function () { if (!started()) return; askDialog({ title: 'Client did not attend', text: 'Mark this interview as no-show? No score or result will be made for it.', kind: 'confirm' }).then(function (ok) { if (ok) press('mark_no_show'); }); } }),
        h('button', { class: 'btn secondary', type: 'button', id: 'step-unfinished', text: 'Started but not finished', onclick: function () { if (started()) press('mark_not_completed'); } })));
      boxes[0].appendChild(h('p', { class: 'note', text: 'Cancelled or moved to another time? The ' + adv.toLowerCase() + ' does that in ' + b.company + ', and it changes here by itself. Client cannot use Zoom? Use "Manual interview / verification" further down.' }));
    }
    if (now === 1) {
      if (st.tk && st.tk.status === 'pending') { boxes[1].appendChild(h('p', { class: 'note', text: 'Waiting for the Super Admin. Asked by ' + st.tk.by + ': ' + st.tk.reason })); }
      else if (!st.boss) {
        if (st.tk && st.tk.status === 'refused') boxes[1].appendChild(h('p', { class: 'err', text: 'The last request was refused by ' + st.tk.decided_by + '.' }));
        var why = h('input', { type: 'text', maxlength: '300', id: 'tk-reason', placeholder: 'Why can the interviewer not score?', 'aria-label': 'Reason for the take-over' });
        boxes[1].appendChild(h('div', { class: 'ivsubmit' }, why, h('button', { class: 'btn', type: 'button', id: 'tk-ask', text: 'Take over scoring', onclick: function () { if (why.value.trim().length < 5) { msg.textContent = 'Write the reason first.'; return; } api('POST', '/ui/api/booking/' + b.id + '/takeover', { reason: why.value.trim() }).then(function () { toast('You are scoring this interview now.', 'ok'); return reloadScore(dr); }).catch(function (e) { msg.textContent = (e && e.message) || 'This could not be sent.'; }); } })));
      }
    }
    if (st.boss && st.tk && st.tk.status === 'pending' && !st.score) { boxes[1].appendChild(h('p', { class: 'note', text: st.tk.by + ' asks to take over: ' + st.tk.reason })); boxes[1].appendChild(takeoverButtons(dr, msg)); }
    if (now === 2) boxes[2].appendChild(h('button', { class: 'btn', type: 'button', id: 'step-checked', text: 'I have checked the score and note', onclick: function () {
      if (dr.grading && dr.grading.criteria.some(function (c) { return typeof dr.grades[c.id] !== 'number'; })) { msg.textContent = 'Enter all the grades in the grading form below first.'; return; }
      if (dr.grading && (dr.grading.submit_note_min_length || 0) > 0 && (!dr.note || dr.note.trim().length < dr.grading.submit_note_min_length)) { msg.textContent = 'Write the note in the grading form below first.'; return; }
      scoreChecked[b.id] = st.key; softRender(); } }));
    if (now === 3) toButton(3, 'submit', 'Submit assessment');
    if (now === 4) toButton(4, 'request_advisor_confirmation', 'Send to ' + adv);
    if (now === 5 && release.ready) boxes[5].appendChild(h('button', { class: 'btn', type: 'button', text: 'Release result', onclick: function () { confirmRelease(b, msg); } }));
    card.appendChild(msg); return card;
  }
  function ivScoreCard(b) {
    var crit = b.criteria || []; var f = ivForm(b.id); var locked = !!b.score; var blocked = !locked && !!iv.blocked; var max = crit.reduce(function (s, c) { return s + c.max; }, 0);
    var started = new Date(b.start).getTime() <= Date.now() + 3600000; var scorable = ['confirmed', 'completed'].indexOf(b.status) >= 0;
    var card = h('div', { class: 'card ivscore' }, h('h3', { text: 'Your score, in 3 steps' }));
    var taken = !locked && !!b.taken_over; if (taken) blocked = true;
    if (taken) card.appendChild(h('p', { class: 'ivblock', role: 'alert', text: 'The facilitator is scoring this interview, with the Super Admin\'s approval. There is nothing to enter here.' }));
    var sec1 = stepBox(1, 'Give the five scores', 'Move each slider from 0 to 20. All five are needed.'), sec2 = stepBox(2, 'Write your note', 'The internal note is required, at least 10 characters.'), sec3 = stepBox(3, 'Submit', 'Check your scores and note, then submit. After that they are locked.');
    if (blocked) card.appendChild(h('p', { class: 'ivblock', role: 'alert', text: iv.blocked.reason === 'already_scored' ? 'This interview already has a score. Nothing to enter.' : 'The facilitator is scoring or editing this interview right now. You can keep reading the documents. This page unlocks by itself when she is done.' }));
    if (!scorable) { card.appendChild(h('p', { class: 'note', text: 'This interview is ' + statusLabel(b.status).toLowerCase() + ', so there is nothing to score.' })); return card; }
    if (!started && !locked) { card.appendChild(h('p', { class: 'note', text: 'Scoring opens when the interview starts.' })); return card; }
    var missEl = h('p', { class: 'ivmiss', role: 'status' }); var totalEl = h('strong', { text: '0' }); var wordEl = h('span', { class: 'chip' }); var msg = h('p', { class: 'err', role: 'alert' });
    var dmsg = h('span', { class: 'note ivdraftmsg', id: 'iv-draft-msg', role: 'status', text: iv.draftSavedAt ? 'Draft saved ' + fmt12(iv.draftSavedAt) : '' });
    function hasWork() { return Object.keys(f.touched).length > 0 || (f.note || '').trim() !== '' || (f.fb || '').trim() !== ''; }
    function saveDraft(manual) { clearTimeout(iv.draftT); iv.draftT = null; if (locked || iv.blocked || iv.busy) return Promise.resolve(); if (!hasWork()) { if (manual) dmsg.textContent = 'Nothing to save yet.'; return Promise.resolve(); } var g = {}; Object.keys(f.touched).forEach(function (k) { g[k] = f.grades[k]; }); dmsg.textContent = 'Saving draft...';
      return api('POST', '/ui/api/interviewer/interview/' + b.id + '/draft', { grades: g, note: f.note || '', client_feedback: f.fb || '' }).then(function (r) { iv.draftSavedAt = (r && r.saved_at) || new Date().toISOString(); dmsg.textContent = 'Draft saved ' + fmt12(iv.draftSavedAt) + '. You can close this page and come back.'; })
        .catch(function (e) { dmsg.textContent = e && e.status === 409 ? 'This interview already has a score.' : 'Draft not saved. Check your connection and press Save draft.'; }); }
    function queueDraft() { dmsg.textContent = 'Unsaved changes...'; clearTimeout(iv.draftT); iv.draftT = setTimeout(function () { saveDraft(false); }, 4000); iv.draftFlush = function () { if (iv.draftT) saveDraft(false); iv.draftFlush = null; }; }
    function recalc() { var t = 0, all = true; crit.forEach(function (c) { if (typeof f.grades[c.id] === 'number') t += f.grades[c.id]; if (!f.touched[c.id] && !locked) all = false; }); totalEl.textContent = String(t); var w = ivResultWord(t, max); var miss = locked ? [] : crit.filter(function (c) { return !f.touched[c.id]; }); wordEl.textContent = all ? 'Result: ' + w : miss.length === 1 ? '1 score missing' : miss.length + ' scores missing'; wordEl.className = 'chip ' + (all ? ivChipKind(w) : ''); missEl.textContent = miss.length ? 'Still to score: ' + miss.map(function (c) { return c.label; }).join(', ') + '. Move its slider, or tap the slider to keep the number shown.' : ''; gate(); }
    var note = null, fb = null, btn = null;
    function gate() { if (!note || (!locked && !btn)) return; var one = locked || crit.every(function (c) { return f.touched[c.id]; }); var two = one && (locked || (f.note || '').trim().length >= 10);
      stepSet(sec1, one ? 'done' : 'now'); stepSet(sec2, !one ? 'wait' : two ? 'done' : 'now', 'Finish step 1 first. ' + missEl.textContent); stepSet(sec3, !two ? 'wait' : locked ? 'done' : 'now', 'Finish step ' + (one ? 2 : 1) + ' first.');
      note.disabled = fb.disabled = locked || blocked || !one; if (btn) btn.disabled = blocked || !two; }
    crit.forEach(function (c) {
      var cur = typeof f.grades[c.id] === 'number' ? f.grades[c.id] : 0;
      var num = h('input', { type: 'number', min: '0', max: String(c.max), step: '1', value: String(cur), 'aria-label': c.label, disabled: locked || blocked });
      var rng = h('input', { type: 'range', min: '0', max: String(c.max), step: '1', value: String(cur), 'aria-label': c.label + ' slider', disabled: locked || blocked });
      function set(v) { v = Math.max(0, Math.min(c.max, Math.round(Number(v) || 0))); f.grades[c.id] = v; f.touched[c.id] = true; row.classList.remove('missing'); num.value = String(v); rng.value = String(v); msg.textContent = ''; recalc(); queueDraft(); }
      rng.addEventListener('input', function () { set(rng.value); }); ['click', 'pointerup'].forEach(function (ev) { rng.addEventListener(ev, function () { if (!f.touched[c.id] && !rng.disabled) set(rng.value); }); }); num.addEventListener('change', function () { set(num.value); });
      var row = h('div', { class: 'ivcrit' + (!locked && !f.touched[c.id] ? ' missing' : '') }, h('span', null, c.label + ' (0 to ' + c.max + ')', h('em', { class: 'ivnot', text: 'Not scored yet' })), rng, num); sec1.appendChild(row);
    });
    sec1.appendChild(h('div', { class: 'ivtotal' }, h('span', null, 'Total ', totalEl, ' / ' + max), wordEl));
    sec1.appendChild(missEl);
    card.appendChild(sec1); card.appendChild(sec2); card.appendChild(sec3);
    note = h('textarea', { 'aria-label': 'Internal note', placeholder: 'At least 10 characters', disabled: locked || blocked }); note.value = f.note || ''; note.addEventListener('input', function () { f.note = note.value; msg.textContent = ''; queueDraft(); gate(); });
    fb = h('textarea', { 'aria-label': 'Feedback for the client', placeholder: 'One or two polite, factual sentences', disabled: locked || blocked }); fb.value = f.fb || ''; fb.addEventListener('input', function () { f.fb = fb.value; queueDraft(); });
    sec2.appendChild(h('div', { class: 'ivnotes' },
      h('div', { class: 'ivnote internal' }, h('h4', { text: 'Internal note' }), h('p', { class: 'note', text: 'For staff only: what you really observed. The client never sees this. Required.' }), note, bigButton(note, 'Internal note (staff only)'), aiHelp(note, 'internal')),
      h('div', { class: 'ivnote client' }, h('h4', { text: 'Feedback for the client' }), h('p', { class: 'note', text: 'Words for the client: polite, what was good and what to improve. Do not copy the internal note. Optional.' }), fb, bigButton(fb, 'Feedback for the client'), aiHelp(fb, 'client', note))));
    sec2.appendChild(copyWatch(note, fb));
    if (locked) sec3.appendChild(h('p', { class: 'ivlocked', text: 'Submitted and locked. The facilitator reviews it and sends the result. If something is wrong, tell the facilitator.' }));
    else {
      btn = h('button', { class: 'btn', type: 'button', id: 'iv-submit', text: 'Submit score and note', disabled: blocked, onclick: function () {
        if (iv.busy || iv.blocked) return;
        for (var i = 0; i < crit.length; i++) if (!f.touched[crit[i].id]) { msg.textContent = 'Score ' + crit[i].label + ' first.'; return; }
        if ((f.note || '').trim().length < 10) { msg.textContent = 'Add an internal note of at least 10 characters.'; return; }
        if (sameText(f.note, f.fb)) { msg.textContent = COPY_WARNING; return; }
        iv.busy = true; btn.textContent = 'Submitting...';
        clearTimeout(iv.draftT); iv.draftT = null; iv.draftFlush = null; api('POST', '/ui/api/interviewer/interview/' + b.id + '/score', { grades: f.grades, note: f.note.trim(), client_feedback: (f.fb || '').trim() }).then(function () { iv.busy = false; toast('Score submitted and locked.', 'ok'); ivOpen(b.id); })
          .catch(function (e) { iv.busy = false; btn.textContent = 'Submit score and note'; msg.textContent = e && e.status === 409 ? 'This interview already has a score. Reload it.' : (e && e.message) || 'The score could not be saved. Try again.'; });
      } });
      var dbtn = h('button', { class: 'btn secondary', type: 'button', id: 'iv-draft', text: 'Save draft', disabled: blocked, onclick: function () { saveDraft(true); } });
      sec3.appendChild(h('div', { class: 'ivsubmit' }, msg, btn)); card.appendChild(h('div', { class: 'ivsubmit' }, dbtn, dmsg));
      card.appendChild(h('p', { class: 'note', text: 'After you submit, the score is locked. Only the facilitator can change it, and every change is recorded with a name.' }));
    }
    recalc(); gate(); return card;
  }
  // ---- D-68 Aira's side of the interviewer score: edit everything (reason + history by name), use it in the company's grading form, see who changed what.
  function ivDiffText(before, after, crit) {
    var parts = []; before = before || {}; after = after || {}; var bg = before.grades || {}, ag = after.grades || {};
    (crit || []).forEach(function (c) { if (bg[c.id] !== ag[c.id]) parts.push(c.label + ' ' + (bg[c.id] === undefined ? '-' : bg[c.id]) + ' to ' + (ag[c.id] === undefined ? '-' : ag[c.id])); });
    if ((before.note || '') !== (after.note || '')) parts.push('internal note changed'); if ((before.client_feedback || '') !== (after.client_feedback || '')) parts.push('client feedback changed');
    return parts.join('; ');
  }
  function applyIvPrefill(dr) {   // the staged score fills the company's own grading form, only when every criterion id matches
    var sc = dr.ivScore && dr.ivScore.score; if (!sc || !dr.grading || dr.ivApplied || sc.sent_to_company) return;
    var memo = gradeMemo[dr.b.id]; if (memo && memo.grades && Object.keys(memo.grades).length) { dr.ivApplied = true; return; }
    var ids = dr.grading.criteria.map(function (c) { return c.id; }); var have = Object.keys(sc.grades);
    if (ids.length !== have.length || ids.some(function (i) { return typeof sc.grades[i] !== 'number'; })) { dr.ivMismatch = true; dr.ivApplied = true; return; }
    dr.grades = {}; ids.forEach(function (i) { dr.grades[i] = sc.grades[i]; }); dr.note = sc.note; dr.ivApplied = true; gradeMemo[dr.b.id] = { grades: dr.grades, note: dr.note };
  }
  function lockBanner(dr) {   // D-70: someone else is scoring or editing this interview right now
    var e = dr.edit; if (!e || e.mine) return null;
    return h('div', { class: 'banner lockbanner', role: 'alert' }, h('strong', { text: e.role === 'interviewer' ? 'The interviewer is scoring this interview right now' : (e.by || 'Someone') + ' is editing this score right now' }), h('span', { text: ' (since ' + fmt12(e.since) + '). Do not score or edit it: the page updates by itself and unlocks when they finish.' }));
  }
  var COPY_WARNING = 'The client feedback is a copy of the internal note. Write it for the client in your own words, or leave it empty.';
  function sameText(a, b) { var n = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, ''); }; return !!n(a) && n(a) === n(b); }
  // Improve with AI: a suggestion the person accepts or ignores; shown only when the helper is set up on the server
  var aiState = null;
  function aiAvailable() { if (!aiState) aiState = api('GET', '/ui/api/ai/status').then(function (x) { return !!(x && x.on); }).catch(function () { aiState = null; return false; }); return aiState; }
  function aiHelp(area, kind, fallback) {
    var wrap = h('div', { class: 'aihelp' }); if (area.disabled) return wrap;
    var out = h('div', { class: 'aiout', 'aria-live': 'polite' });
    var btn = h('button', { class: 'btn secondary aibtn', type: 'button', text: '\u2728 Improve with AI', onclick: function () {
      var text = (area.value || '').trim(); if (text.length < 10 && fallback) text = (fallback.value || '').trim();
      out.textContent = ''; if (text.length < 10) { out.appendChild(h('p', { class: 'err', text: 'Write a few words first, then press the button.' })); return; }
      btn.disabled = true; btn.textContent = 'Writing a suggestion...';
      var done = function () { btn.disabled = false; btn.textContent = '\u2728 Improve with AI'; };
      api('POST', '/ui/api/ai/improve', { text: text, kind: kind }).then(function (r) {
        done(); if (!r || !r.text) { out.appendChild(h('p', { class: 'err', text: 'The AI helper is busy. Try again in a minute. Your text is unchanged.' })); return; }
        out.appendChild(h('div', { class: 'aisuggest' }, h('strong', { text: 'Suggestion (check it before using)' }), h('p', { text: r.text }), h('div', { class: 'ivsubmit' },
          h('button', { class: 'btn', type: 'button', text: 'Use this', onclick: function () { area.value = r.text; area.dispatchEvent(new Event('input', { bubbles: true })); out.textContent = ''; } }),
          h('button', { class: 'btn secondary', type: 'button', text: 'Keep mine', onclick: function () { out.textContent = ''; } }))));
      }).catch(function (e) { done(); out.appendChild(h('p', { class: 'err', text: (e && e.message) || 'The AI helper did not answer.' })); });
    } });
    btn.hidden = true; aiAvailable().then(function (on) { btn.hidden = !on; });
    wrap.appendChild(btn); wrap.appendChild(out); return wrap;
  }
  // a full-screen page for reading or writing one comment
  function bigButton(area, title) {
    return h('button', { class: 'btn secondary bigbtn', type: 'button', text: area.disabled ? 'Read on big screen' : 'Write on big screen', onclick: function () {
      var big = h('textarea', { class: 'bigarea', 'aria-label': title }); big.value = area.value; big.readOnly = !!area.disabled;
      var dlg = h('dialog', { class: 'bigdlg' }, h('h2', { text: title }), big, h('button', { class: 'btn', type: 'button', text: area.disabled ? 'Close' : 'Done', onclick: function () { if (!area.disabled) { area.value = big.value; area.dispatchEvent(new Event('input', { bubbles: true })); } dlg.close(); dlg.remove(); } }));
      document.body.appendChild(dlg); dlg.showModal(); if (!area.disabled) big.focus();
    } });
  }
  function copyWatch(note, fb) { var w = h('p', { class: 'err copywarn', role: 'alert' }); function check() { w.textContent = sameText(note.value, fb.value) ? COPY_WARNING : ''; } note.addEventListener('input', check); fb.addEventListener('input', check); check(); return w; }
  // On Hold: the facilitator tells the advisor and asks the client for a video CV; the Core only records that it was done, nothing is sent
  function holdBox(b, dr, word) {
    if (word !== 'On Hold') return null; var r = dr.ivScore || {}; var adv = b.company === 'RGAB' ? 'Counselor' : 'advisor'; var d = b.details || {};
    var box = h('div', { class: 'holdbox' }, h('h4', { text: 'Result is On Hold: follow up' }));
    if (r.hold) { box.appendChild(h('p', { text: 'Done by ' + r.hold.by + ' on ' + localDate(r.hold.at) + '.' })); return box; }
    var text = 'Hello, the interview result for ' + (d.client_name || 'your client') + (d.job_position ? ' (' + d.job_position + ')' : '') + ' is On Hold. Please ask the client to send a video CV, and let me know when it is in.';
    box.appendChild(h('ol', null, h('li', { text: 'Tell the ' + adv + (d.advisor_name ? ', ' + d.advisor_name : '') + '.' }), h('li', { text: 'Ask the client for a video CV through the ' + adv + '.' }), h('li', { text: 'Press Done below.' })));
    var msg = h('p', { class: 'err', role: 'alert' });
    box.appendChild(h('div', { class: 'ivsubmit' }, h('button', { class: 'btn secondary', type: 'button', text: 'Copy message for the ' + adv, onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Copied. Paste it to the ' + adv + '.', 'ok'); }).catch(function () { msg.textContent = text; }); else msg.textContent = text; } }),
      h('button', { class: 'btn', type: 'button', id: 'hold-done', text: 'Done: video CV requested', onclick: function () { api('POST', '/ui/api/booking/' + b.id + '/hold-followup', {}).then(function () { return api('GET', '/ui/api/booking/' + b.id + '/interviewer-score'); }).then(function (rr) { dr.ivScore = rr; softRender(); }).catch(function (e) { msg.textContent = (e && e.message) || 'This could not be saved.'; }); } })));
    box.appendChild(msg); return box;
  }
  // owner, 14 Dec: below the pass mark (75) a video CV review is needed. The company's advisor or counselor is told in their portal; nothing goes to the client;
  // Aira records that the video CV came in and scores again and confirms the final result.
  var VIDEO_CHECKS = [['speaking', 'Speaks clearly'], ['presentation', 'Presentation and appearance'], ['confidence', 'Confidence'], ['experience', 'Explains experience for the job']];
  function videoBox(b, dr) {
    var r = dr.ivScore || {}; var v = r.video; if (!v || !r.score) return null;
    var adv = b.company === 'RGAB' ? 'counselor' : 'advisor'; var d = b.details || {}; var crit = r.criteria || []; var max = crit.reduce(function (a, c) { return a + c.max; }, 0);
    var box = h('div', { class: 'holdbox videobox' }, h('h4', { text: v.approved_at ? 'Video CV review: finished' : 'Below the pass mark: video CV review' }));
    var msg = h('p', { class: 'err', role: 'alert' });
    var reload = function () { return api('GET', '/ui/api/booking/' + b.id + '/interviewer-score').then(function (rr) { dr.ivScore = rr; dr.videoDraft = null; dr.ivApplied = false; delete gradeMemo[b.id]; applyIvPrefill(dr); softRender(); }); };
    var send = function (path, body, btn) { if (btn) btn.disabled = true; msg.textContent = ''; return api('POST', '/ui/api/booking/' + b.id + '/video/' + path, body).then(reload).catch(function (e) { if (btn) btn.disabled = false; msg.textContent = (e && e.message) || 'This could not be saved.'; }); };
    if (v.approved_at) { box.appendChild(h('p', { text: (v.outcome === 'no_video' ? 'Closed without a video CV' : 'Reassessed') + ' and confirmed by ' + v.approved_name + ' on ' + localDate(v.approved_at) + '. Score ' + v.first_total + ' before, ' + v.final_total + ' now: ' + ivResultWord(v.final_total, max) + '.' })); return box; }
    box.appendChild(h('p', { class: 'note', text: 'Nothing goes to the client until the final result is confirmed in step 4.' }));
    var text = 'The interview result of ' + (d.client_name || 'your client') + (d.job_position ? ' (' + d.job_position + ')' : '') + ' did not reach the pass mark. Please ask the client for a video CV and send it to the leads group for further checking. Do not tell the client a result yet.';
    box.appendChild(h('div', { class: 'vstep' }, h('strong', { text: '1. Tell the ' + adv + (d.advisor_name ? ', ' + d.advisor_name : '') }), h('p', { class: 'note', text: v.notified_at ? 'A notice was sent to their portal on ' + localDate(v.notified_at) + ' ' + fmt12(v.notified_at) + '.' : 'Their portal cannot show this notice yet. Copy the message and send it to them yourself.' }),
      h('button', { class: 'btn secondary', type: 'button', text: 'Copy message for the ' + adv, onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Copied. Paste it to the ' + adv + '.', 'ok'); }).catch(function () { msg.textContent = text; }); else msg.textContent = text; } })));
    var s2 = h('div', { class: 'vstep' }, h('strong', { text: '2. Video CV received' }));
    if (v.received_at) s2.appendChild(h('p', { class: 'note', text: 'Recorded by ' + v.received_name + ' on ' + localDate(v.received_at) + ' ' + fmt12(v.received_at) + ' (' + ({ client_upload: 'uploaded by the client', sent_to_team: 'sent to us', leads_group: 'received in the leads group' })[v.source] + ').' }));
    else {
      var src = h('select', { 'aria-label': 'How the video CV came in' }, h('option', { value: 'leads_group', text: 'Received in the leads group' }), h('option', { value: 'client_upload', text: 'Uploaded by the client' }), h('option', { value: 'sent_to_team', text: 'Sent to us' }));
      s2.appendChild(h('div', { class: 'ivsubmit' }, src, h('button', { class: 'btn', type: 'button', id: 'video-received', text: 'Tick: video CV received', onclick: function () { send('received', { source: src.value }, this); } })));
    }
    box.appendChild(s2);
    if (v.received_at && !v.watched_at) {   // owner, 21 Dec: the system asks first
      box.appendChild(h('div', { class: 'vstep' }, h('strong', { text: '3. Did you watch the video CV, or did you assess it already?' }), h('p', { class: 'note', text: 'You can score again only after you answer. Your name and the time are recorded.' }),
        h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', id: 'video-watched', text: 'Yes, I watched the video CV', onclick: function () { send('watched', { kind: 'watched' }, this); } }), h('button', { class: 'btn secondary', type: 'button', id: 'video-assessed', text: 'I already assessed it', onclick: function () { send('watched', { kind: 'assessed' }, this); } }))));
    }
    if (v.received_at && v.watched_at) {
      var s3 = h('div', { class: 'vstep' }, h('strong', { text: '3. Score again (' + (v.watched_kind === 'assessed' ? 'already assessed' : 'video watched') + ' by ' + (v.watched_name || 'staff') + ')' })); var draft = dr.videoDraft = dr.videoDraft || { grades: {}, checks: {} }; var grades = {}; var checks = {};
      var tot = h('p', { class: 'ivtotal' });
      var sum = function () { var t = 0; crit.forEach(function (c) { t += grades[c.id] || 0; }); tot.textContent = 'New total ' + t + ' / ' + max + ': ' + ivResultWord(t, max) + ' (first score ' + v.first_total + ')'; };
      VIDEO_CHECKS.forEach(function (k) { var sel = h('select', { 'aria-label': k[1] }, h('option', { value: '', text: 'Choose' }), h('option', { value: 'good', text: 'Good' }), h('option', { value: 'fair', text: 'Fair' }), h('option', { value: 'weak', text: 'Weak' })); sel.value = draft.checks[k[0]] || (v.checks && v.checks[k[0]]) || ''; checks[k[0]] = sel.value; sel.addEventListener('change', function () { checks[k[0]] = draft.checks[k[0]] = sel.value; }); s3.appendChild(h('div', { class: 'ivcrit' }, h('span', { text: k[1] }), sel)); });
      s3.appendChild(h('p', { class: 'note', text: 'Assessment scores (these are what go into the result):' }));
      crit.forEach(function (c) { grades[c.id] = typeof draft.grades[c.id] === 'number' ? draft.grades[c.id] : r.score.grades[c.id]; var n = h('input', { type: 'number', min: '0', max: String(c.max), step: '1', value: String(grades[c.id]), 'aria-label': 'New score: ' + c.label }); n.addEventListener('input', function () { grades[c.id] = draft.grades[c.id] = Math.max(0, Math.min(c.max, Math.round(Number(n.value) || 0))); sum(); }); s3.appendChild(h('div', { class: 'ivcrit' }, h('span', { text: c.label + ' (0 to ' + c.max + ')' }), n)); });
      sum(); s3.appendChild(tot);
      if (v.rescored_at) s3.appendChild(h('p', { class: 'note', text: 'Scored again by ' + v.rescored_name + ': ' + v.rescored_total + '.' }));
      s3.appendChild(h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', id: 'video-rescore', text: 'Save the new score', onclick: function () { if (VIDEO_CHECKS.some(function (k) { return !checks[k[0]]; })) { msg.textContent = 'Answer the four video CV checks.'; return; } send('rescore', { grades: grades, checks: checks }, this); } })));
      box.appendChild(s3);
    }
    var canConfirm = state.user && (state.user.role === 'facilitator' || state.user.role === 'approver');
    var s4 = h('div', { class: 'vstep' }, h('strong', { text: '4. Confirm the final result' }));
    if (!canConfirm) s4.appendChild(h('p', { class: 'note', text: 'The facilitator confirms the final result.' }));
    else s4.appendChild(h('div', { class: 'ivsubmit' }, v.rescored_at ? h('button', { class: 'btn', type: 'button', id: 'video-approve', text: 'Confirm: ' + ivResultWord(v.rescored_total, max) + ' (' + v.rescored_total + ')', onclick: function () { send('approve', { outcome: 'reassessed' }, this); } }) : null,
      h('button', { class: 'btn secondary', type: 'button', id: 'video-none', text: 'Close: no video CV, keep the score', onclick: function () { if (window.confirm('Keep the score as it is and close without a video CV?')) send('approve', { outcome: 'no_video' }, this); } })));
    box.appendChild(s4); box.appendChild(msg); return box;
  }
  function ivAiraCard(dr) {
    var r = dr.ivScore; if (!r || !r.score) return null; var s = r.score; var crit = r.criteria || []; var gs = staffSteps(dr.b, dr); var sent = !!s.sent_to_company || !!(dr.edit && !dr.edit.mine) || !!(gs && !gs.held); var max = crit.reduce(function (a, c) { return a + c.max; }, 0);
    var card = h('div', { class: 'card ivaira' }, h('div', { class: 'ivaira-head' }, h('h3', { text: "Interviewer's score" }), chip(sent ? 'Sent to the company' : (s.version > 1 ? 'Edited - waiting for you' : 'Waiting for you'), sent ? 'ok' : 'warn')),
      h('p', { class: 'note', text: 'Scored by ' + (s.by || 'the interviewer') + ' on ' + localDate(s.submitted_at) + ' ' + fmt12(s.submitted_at) + ' (Dubai). Locked. The marks cannot be typed over: to change one, press "Amend the score" and write the reason. Every change is recorded with your name.' }));
    var vals = {}; var inputs = {}; var amending = !sent && dr.amending === dr.b.id;
    crit.forEach(function (c) { vals[c.id] = s.grades[c.id]; var n = h('input', { type: 'number', min: '0', max: String(c.max), step: '1', value: String(s.grades[c.id]), 'aria-label': c.label, disabled: sent || !amending }); n.addEventListener('change', function () { var v = Math.max(0, Math.min(c.max, Math.round(Number(n.value) || 0))); n.value = String(v); vals[c.id] = v; tot(); }); inputs[c.id] = n; card.appendChild(h('div', { class: 'ivcrit' }, h('span', { text: c.label + ' (0 to ' + c.max + ')' }), n)); });
    var totEl = h('strong', { text: String(s.total) }); var wordEl = h('span', { class: 'chip' });
    function tot() { var t = 0; crit.forEach(function (c) { t += vals[c.id] || 0; }); totEl.textContent = String(t); var w = ivResultWord(t, max); wordEl.textContent = 'Result: ' + w; wordEl.className = 'chip ' + ivChipKind(w); }
    card.appendChild(h('div', { class: 'ivtotal' }, h('span', null, 'Total ', totEl, ' / ' + max), wordEl)); tot();
    var others = !!(dr.edit && !dr.edit.mine); var note = h('textarea', { 'aria-label': 'Internal note', disabled: others }); note.value = s.note || ''; var fb = h('textarea', { 'aria-label': 'Feedback for the client', disabled: others }); fb.value = s.client_feedback || '';
    card.appendChild(h('div', { class: 'ivnotes' }, h('div', { class: 'ivnote internal' }, h('h4', { text: 'Internal note (staff only)' }), note, bigButton(note, 'Internal note (staff only)'), aiHelp(note, 'internal')), h('div', { class: 'ivnote client' }, h('h4', { text: 'Feedback for the client' }), h('p', { class: 'note', text: 'Kept here for you. It reaches the client only if the company\'s result e-mail supports it.' }), fb, bigButton(fb, 'Feedback for the client'), aiHelp(fb, 'client', note))));
    card.appendChild(copyWatch(note, fb));
    var saved = dr.drafts && dr.drafts.comments; if (saved && saved.version === s.version && !others) { note.value = saved.note; fb.value = saved.fb; if (amending && saved.grades) { crit.forEach(function (c) { if (typeof saved.grades[c.id] === 'number') { vals[c.id] = saved.grades[c.id]; inputs[c.id].value = String(saved.grades[c.id]); } }); tot(); } }
    if (!others) {
      var dmsg = h('span', { class: 'note', role: 'status', text: saved && saved.version === s.version ? 'Your saved draft is shown. It is not sent until you press Save.' : '' });
      var keep = function () { dr.drafts = dr.drafts || {}; dr.drafts.comments = { version: s.version, note: note.value, fb: fb.value, grades: vals }; queueBox('comments', dr.b.id, dr.drafts.comments, dmsg); };
      note.addEventListener('input', keep); fb.addEventListener('input', keep); crit.forEach(function (c) { inputs[c.id].addEventListener('change', keep); });
      card.appendChild(h('div', { class: 'ivsubmit' }, h('button', { class: 'btn secondary', type: 'button', id: 'comments-draft', text: 'Save draft', onclick: function () { keep(); flushBoxes(); } }), dmsg));
    }
    var hb = videoBox(dr.b, dr) || holdBox(dr.b, dr, ivResultWord(s.total, max)); if (hb) card.appendChild(hb);
    if (sent && !others) {
      var why2 = h('input', { type: 'text', maxlength: '200', placeholder: 'Reason for the change (optional, recorded)', 'aria-label': 'Reason for the comment change' }); var msg2 = h('p', { class: 'err', role: 'alert' });
      card.appendChild(h('p', { class: 'note', text: 'The scores are locked because they were sent. You can still correct the two comments here. This changes the Command Center copy only, not the text already sent to the company.' }));
      card.appendChild(h('div', { class: 'ivsubmit' }, why2, h('button', { class: 'btn', type: 'button', id: 'save-comments', text: 'Save comments', onclick: function () {
        if ((note.value || '').trim().length < 10) { msg2.textContent = 'The internal note needs at least 10 characters.'; return; }
        if (sameText(note.value, fb.value)) { msg2.textContent = COPY_WARNING; return; }
        api('POST', '/ui/api/booking/' + dr.b.id + '/interviewer-score/comments', { note: note.value.trim(), client_feedback: (fb.value || '').trim(), reason: why2.value.trim() }).then(function () { toast('Comments saved. The change is in the history.', 'ok'); if (dr.drafts) delete dr.drafts.comments; saveBox('comments', dr.b.id, null).catch(function () {}); return api('GET', '/ui/api/booking/' + dr.b.id + '/interviewer-score'); }).then(function (rr) { dr.ivScore = rr; softRender(); }).catch(function (e) { msg2.textContent = (e && e.message) || 'The change could not be saved.'; });
      } }))); card.appendChild(msg2);
    }
    if (!sent) {
      var reason = h('input', { type: 'text', maxlength: '200', id: 'amend-reason', placeholder: 'Why is the score changed? (required, at least 10 characters)', 'aria-label': 'Reason for the change' }); reason.value = amending ? (dr.amendReason || '') : ''; reason.addEventListener('input', function () { dr.amendReason = reason.value; }); var msg = h('p', { class: 'err', role: 'alert' });
      var save = h('button', { class: 'btn', type: 'button', id: 'score-save', text: amending ? 'Save the amended score' : 'Save notes', onclick: function () {
        if (amending && crit.some(function (c) { return vals[c.id] !== s.grades[c.id]; }) && reason.value.trim().length < 10) { msg.textContent = 'Write why the score is changed (at least 10 characters).'; return; }
        if ((note.value || '').trim().length < 10) { msg.textContent = 'The internal note needs at least 10 characters.'; return; }
        if (sameText(note.value, fb.value)) { msg.textContent = COPY_WARNING; return; }
        save.disabled = true; api('POST', '/ui/api/booking/' + dr.b.id + '/interviewer-score/edit', { grades: vals, note: note.value.trim(), client_feedback: (fb.value || '').trim(), reason: reason.value.trim() }).then(function () { toast('Saved. The change is in the history.', 'ok'); dr.amending = null; dr.amendReason = ''; if (dr.drafts) delete dr.drafts.comments; saveBox('comments', dr.b.id, null).catch(function () {}); dr.ivApplied = false; delete gradeMemo[dr.b.id]; return api('GET', '/ui/api/booking/' + dr.b.id + '/interviewer-score'); })
          .then(function (rr) { dr.ivScore = rr; applyIvPrefill(dr); softRender(); }).catch(function (e) { save.disabled = false; msg.textContent = (e && e.message) || 'The change could not be saved.'; });
      } });
      var amendBtn = h('button', { class: 'btn secondary', type: 'button', id: 'score-amend', text: amending ? 'Cancel the amendment' : 'Amend the score', disabled: others, onclick: function () { if (amending) { dr.amending = null; dr.amendReason = ''; if (dr.drafts && dr.drafts.comments) delete dr.drafts.comments.grades; } else dr.amending = dr.b.id; softRender(); } });
      card.appendChild(h('div', { class: 'ivsubmit' }, amending ? reason : null, save, amendBtn)); card.appendChild(msg);
      if (dr.ivMismatch) card.appendChild(h('p', { class: 'err', text: 'The company\'s grading form uses different criteria from this score, so it was not copied. Enter the grades in the company form by hand.' }));
      else if (dr.grading) card.appendChild(h('p', { class: 'note', text: 'The grading form below shows this score and cannot be typed over. Check it, then submit as usual.' }));
    }
    var hist = r.history || []; var hbox = h('div', { class: 'ivhist' }, h('h4', { text: 'Activity history' }));
    var LAB = { interviewer_submitted: 'submitted the score', edited: 'edited', sent_to_company: 'submitted the grades to the company', seen: 'opened it' };
    hist.slice().reverse().forEach(function (x) { var diff = x.action === 'edited' ? ivDiffText(x.before, x.after, crit) : ''; hbox.appendChild(h('div', { class: 'ivhrow' }, h('span', { class: 'ivt', text: localDate(x.at) + ' ' + fmt12(x.at) }), h('span', null, h('strong', { text: x.who }), ' (' + x.role + ') ' + (LAB[x.action] || x.action) + (diff ? ': ' + diff : '') + (x.reason ? ' - reason: ' + x.reason : '')))); });
    card.appendChild(hbox); return card;
  }
  function startEditPoll(dr) {   // live: who is scoring this interview; Aira's own lock while she types
    if (dr.editTimer) return; var tick = 0;
    dr.editTimer = setInterval(function () {
      if (state.drawer !== dr || !state.user) { clearInterval(dr.editTimer); dr.editTimer = null; if (dr.iHold) { dr.iHold = false; api('POST', '/ui/api/booking/' + dr.b.id + '/editing', { release: true }).catch(function () {}); } return; }
      tick++; var id = dr.b.id;
      var p = dr.iHold && tick % 3 === 0 ? api('POST', '/ui/api/booking/' + id + '/editing', {}).then(function (r) { return r.ok ? api('GET', '/ui/api/booking/' + id + '/editing') : { lock: { by: r.by, role: r.role, since: r.since, mine: false } }; }) : api('GET', '/ui/api/booking/' + id + '/editing');
      p.then(function (r) { if (state.drawer !== dr) return; var nl = r.lock || null; if (JSON.stringify(nl) !== JSON.stringify(dr.edit || null)) { dr.edit = nl; softRender(); } }).catch(function () {});
      if (tick % 2 === 0 && !dr.iHold && !dr.ivMismatch) api('GET', '/ui/api/booking/' + id + '/interviewer-score').then(function (rr) { if (state.drawer !== dr || dr.iHold) return; var ae = document.activeElement; if (ae && ae.closest && ae.closest('.ivaira, .gradecard') && ae.tagName !== 'BODY') return; var before = JSON.stringify(dr.ivScore && [dr.ivScore.takeover && dr.ivScore.takeover.status, dr.ivScore.score && dr.ivScore.score.version, dr.ivScore.score && dr.ivScore.score.sent_to_company, (dr.ivScore.history || []).length]); var after = JSON.stringify([rr.takeover && rr.takeover.status, rr.score && rr.score.version, rr.score && rr.score.sent_to_company, (rr.history || []).length]); if (before !== after) { dr.ivScore = rr; dr.ivApplied = false; applyIvPrefill(dr); softRender(); } }).catch(function () {});   // the interviewer's score card appears (or updates) in an open interview by itself, unless she is typing
    }, 5000);
  }
  function ivAdvisor(r) { return h('span', { class: 'ivadv' }, h('small', { text: r.company === 'RGAB' ? 'Counselor' : 'Advisor' }), h('span', { text: r.advisor_name || 'Name not yet received' })); }
  // owner, 15 Dec: one clear list, grouped by what has to happen, oldest interview first inside each group
  var SC_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']; var SC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function scDay(iso) { var d = new Date(Date.parse(iso) + 4 * 3600000); return SC_DAYS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + SC_MONTHS[d.getUTCMonth()]; }
  var SC_GROUPS = [
    ['passed', 'Passed: ready to submit', 'sc-ok', 'Open it, check the grades, press "Submit assessment".'],
    ['confirm', 'Confirm the final result', 'sc-warn', 'The new score after the video CV is saved. Open it and press Confirm.'],
    ['rescore', 'Video CV is in: score again', 'sc-warn', 'Open it, watch the video CV, save the new score.'],
    ['waiting', 'Below pass mark: waiting for the video CV', 'sc-bad', 'The advisor or counselor must get the video CV. Nothing goes to the client yet.'],
    ['done', 'Video CV review finished: ready to submit', 'sc-ok', 'The final result is confirmed. Open it and press "Submit assessment".']];
  function scoresTab() {
    try { return scoresTabDraw(); } catch (err) { return h('div', { class: 'card' }, h('h2', { text: 'Interviewer scores' }), h('p', { class: 'err', role: 'alert', text: 'This list could not be drawn (' + String(err && err.message || err).slice(0, 120) + '). Press Retry. If it stays like this, send the owner a screenshot of this message.' }), h('button', { class: 'btn', type: 'button', text: 'Retry', onclick: function () { refreshTab(); } })); }
  }
  function scoresTabDraw() {
    var rows = Array.isArray(state.tabData.scores) ? state.tabData.scores : [];
    var live = Array.isArray(state.tabData.editing) ? state.tabData.editing : [];
    var holds = Array.isArray(state.tabData.holds) ? state.tabData.holds : []; var asks = Array.isArray(state.tabData.takeovers) ? state.tabData.takeovers : [];
    var by = {}; var all = [];
    rows.forEach(function (r) { by[r.booking_id] = Object.assign({}, r); });
    holds.forEach(function (r) { by[r.booking_id] = Object.assign({}, by[r.booking_id] || {}, r, { hold: r.stage }); });
    Object.keys(by).forEach(function (k) { var r = by[k]; r.group = r.hold ? (r.hold === 'confirm' ? 'confirm' : r.hold === 'rescore' ? 'rescore' : 'waiting') : Number(r.total) >= 75 ? 'passed' : 'done'; all.push(r); });
    all.sort(function (a, b) { return Date.parse(a.start) - Date.parse(b.start); });
    var pick = state.scGroup || ''; var counts = {}; SC_GROUPS.forEach(function (g) { counts[g[0]] = all.filter(function (r) { return r.group === g[0]; }).length; });
    var errBox = state.tabData.scoresErr ? h('div', { class: 'notice', role: 'alert' }, h('p', { text: 'The newest list could not be loaded: ' + state.tabData.scoresErr + (rows.length ? ' Showing the last list that loaded.' : '') }), h('button', { class: 'btn secondary', type: 'button', text: 'Retry', onclick: function () { refreshTab(); } })) : null;
    var card = h('div', { class: 'card ivlist scores' }, live.length ? h('div', { class: 'banner lockbanner', role: 'status' }, h('strong', { text: 'Being scored now: ' }), live.map(function (x) { return h('span', { class: 'lockitem' }, (x.client_name || 'An interview') + ' (' + x.company + ') by ' + (x.role === 'interviewer' ? 'the interviewer' : x.by) + ' since ' + fmt12(x.since) + '  '); })) : null,
      errBox, h('h2', { text: 'Interviewer scores' }), h('p', { class: 'note', text: 'Scores the interviewer has sent that are not yet sent to the company. 75 or more passes; 50 to 74 is On Hold; below 50 is Failed. Tap a box to show only that group.' }));
    card.appendChild(h('div', { class: 'scsum' }, SC_GROUPS.filter(function (g) { return counts[g[0]] > 0 || pick === g[0]; }).map(function (g) {
      return h('button', { class: 'sctile ' + g[2] + (pick === g[0] ? ' on' : ''), type: 'button', 'data-group': g[0], 'aria-pressed': String(pick === g[0]), onclick: function () { state.scGroup = pick === g[0] ? '' : g[0]; renderMain(); } },
        h('span', { class: 'num', text: String(counts[g[0]]) }), h('span', { class: 'lbl', text: g[1] }));
    })));
    asks.forEach(function (r) { card.appendChild(h('div', { class: 'ivrow' }, h('span', { class: 'ivt', text: scDay(r.start) + ' ' + fmt12(r.start) }), h('span', { class: 'ivwho' }, companyBadge(r.company), ' ', h('strong', { text: r.client_name || 'Client' }), h('span', { class: 'note', text: ' - ' + r.by + ' took over: ' + r.reason })), ivAdvisor(r), h('button', { class: 'btn secondary', type: 'button', text: 'Open', onclick: function () { state.tab = 'calendar'; openDrawer(r.booking_id); } }))); });
    if (!all.length && !asks.length) card.appendChild(h('p', { class: 'note', text: 'Nothing waiting.' }));
    SC_GROUPS.forEach(function (g) {
      var list = all.filter(function (r) { return r.group === g[0]; }); if (!list.length || (pick && pick !== g[0])) return;
      var sec = h('section', { class: 'scsec ' + g[2], 'data-group': g[0] }, h('h3', null, g[1] + ' ', h('span', { class: 'scn', text: String(list.length) })), h('p', { class: 'note', text: g[3] }));
      list.forEach(function (r) {
        var word = ivResultWord(Number(r.total), 100); var tone = word === 'Passed' ? 'sc-ok' : word === 'On Hold' ? 'sc-warn' : 'sc-bad';
        sec.appendChild(h('div', { class: 'scrow' },
          h('span', { class: 'scwhen' }, h('strong', { text: scDay(r.start) }), h('small', { text: fmt12(r.start) })),
          h('span', { class: 'scscore ' + tone }, h('b', { text: String(r.total) }), h('small', { text: word })),
          h('span', { class: 'scwho' }, h('span', null, companyBadge(r.company), ' ', h('strong', { text: r.client_name || 'Client' })), r.edited ? chip('Edited', 'warn') : null, r.unseen ? chip('New', 'warn') : null, r.hold === 'waiting' && r.last_date ? chip('Video CV by ' + scDay(r.last_date + 'T08:00:00Z') + (r.extended ? ' (extended)' : ''), 'warn') : null, r.hold === 'waiting' && !r.notified ? chip('Tell the ' + (r.company === 'RGAB' ? 'counselor' : 'advisor'), 'warn') : null),
          ivAdvisor(r), h('button', { class: 'btn secondary', type: 'button', text: 'Open', onclick: function () { state.tab = 'calendar'; openDrawer(r.booking_id); } })));
      });
      card.appendChild(sec);
    });
    return card;
  }
  function pollScores() {
    if (!state.user || !(state.user.role === 'facilitator' || state.user.role === 'approver')) return; var ps = liveSession;
    api('GET', '/ui/api/interviewer-scores/queue').then(function (x) { var n = (x && Array.isArray(x.items) ? x.items.length : 0) + (state.user && state.user.role === 'approver' && x && Array.isArray(x.takeovers) ? x.takeovers.length : 0); if (ps === liveSession && state.user) alertOnRise('scores', n); if (n !== state.scoresWaiting) { state.scoresWaiting = n; var b = document.querySelector('nav.tabs button[data-tab="scores"]'); if (b) b.textContent = n > 0 ? 'Interviewer scores (' + n + ')' : 'Interviewer scores'; } }).catch(function () {});
  }
  // ---- D-69 change password: forced for a temporary password (the interview@ login), otherwise from the top bar
  function passwordView(forced) {
    var setup = !!(state.user && state.user.needs_totp_setup);
    var ssoSetup = !!(setup && state.user && !state.user.must_change_password);   // signed in with the company login: only the authenticator is missing, no password to change
    var pin = !!(state.user && state.user.role === 'interviewer');   // D-72: the interviewer signs in with a PIN of at least 6 numbers
    var word = pin ? 'PIN' : 'password';
    var cur = h('input', { type: 'password', id: 'pw-cur', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', autocomplete: 'current-password', 'aria-label': 'Current password' });
    var n1 = h('input', { type: 'password', id: 'pw-new', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', autocomplete: 'new-password', 'aria-label': 'New ' + word, inputmode: pin ? 'numeric' : 'text', maxlength: pin ? '12' : '200' });
    var n2 = h('input', { type: 'password', id: 'pw-new2', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', autocomplete: 'new-password', 'aria-label': 'Repeat the new ' + word, inputmode: pin ? 'numeric' : 'text', maxlength: pin ? '12' : '200' });
    var code = h('input', { type: 'text', id: 'pw-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', 'aria-label': '6-digit code from the authenticator app' });
    var msg = h('p', { class: 'err', role: 'alert', id: 'pw-msg' });
    var keyBox = h('code', { class: 'pwkey', id: 'pw-key', text: 'Loading your setup key...' });
    var btn = h('button', { class: 'btn', type: 'button', id: 'pw-save', text: setup ? 'Finish setup' : 'Save new ' + word, onclick: function () {
      if (ssoSetup) {
        if (!/^[0-9]{6}$/.test(code.value.trim())) { msg.textContent = 'Type the 6-digit code that the app shows now.'; return; }
        btn.disabled = true; msg.textContent = '';
        api('POST', '/ui/api/totp-confirm', { totp: code.value.trim() }).then(function () { state.user.needs_totp_setup = false; state.changingPassword = false; toast('Setup finished. From now on sign in with your company login and the code from the app.', 'ok'); render(); })
          .catch(function (e) { btn.disabled = false; msg.textContent = e && e.code === 'invalid_credentials' ? 'That code was not accepted. Check that the key was typed exactly, that the phone clock is set to automatic, and type the newest code.' : (e && e.message) || 'This could not be saved.'; });
        return;
      }
      if (cur.value === '' || code.value.trim() === '') { msg.textContent = setup ? 'Enter the temporary ' + word + ' and the 6-digit code from the app.' : 'Enter your current password and the 6-digit code.'; return; }
      if (pin ? !/^[0-9]{6,12}$/.test(n1.value) : n1.value.length < 12) { msg.textContent = pin ? 'The PIN needs 6 to 12 numbers.' : 'The new password needs at least 12 characters.'; return; }
      if (n1.value !== n2.value) { msg.textContent = 'The two new ' + word + 's do not match.'; return; }
      btn.disabled = true; msg.textContent = '';
      api('POST', '/ui/api/change-password', { current_password: cur.value, new_password: n1.value, totp: code.value.trim() }).then(function () { state.user.must_change_password = false; state.user.needs_totp_setup = false; state.changingPassword = false; toast(setup ? 'Setup finished. Use your new ' + word + ' and the app code from now on.' : (pin ? 'PIN changed.' : 'Password changed.'), 'ok'); render(); if (setup) offerPasskey(code.value.trim()); })
        .catch(function (e) { btn.disabled = false; msg.textContent = e && e.code === 'invalid_credentials' ? 'Not saved: the current ' + (setup ? 'temporary ' + word : word + ' or password') + ' or the 6-digit code was not accepted. You are still signed in. Type them again with the newest code.' : (e && e.message) || 'This could not be saved.'; });
    } });
    var steps = setup ? h('ol', { class: 'pwsteps' },
      h('li', null, h('strong', { text: 'Install Google Authenticator' }), ' on your phone (free): search "Google Authenticator" in the App Store or Google Play. Microsoft Authenticator also works.'),
      h('li', null, 'Open the app, tap ', h('strong', { text: '+' }), ', then ', h('strong', { text: 'Enter a setup key' }), '. Account name: ', h('strong', { text: 'Command Center' }), '. Key: the code below. Type of key: ', h('strong', { text: 'Time based' }), '. Tap Add. BEST: press "Copy key" below and paste it into the app. If you type it, note the key has only capital letters A to Z and the numbers 2 to 7: a character that looks like 1 is the letter I, and one that looks like 0 is the letter O.'),
      h('li', null, 'The app now shows a 6-digit code that changes every 30 seconds. Type the current one in the box below.')) : null;
    var kids = [h('h1', { text: setup ? 'Set up your sign-in' : (forced ? 'Set your own password' : 'Change password') }),
      h('p', { class: 'note', text: ssoSetup ? 'First sign-in. One quick step: add this key to the code app on your phone, then type the first code. Your company login stays as it is.' : setup ? 'First sign-in. Two quick steps, then you can work: set up the code app, and choose your own ' + word + '.' : (forced ? 'You signed in with a temporary ' + word + '. Choose your own now. You cannot use the Command Center until you do.' : 'Enter your current password and a code from the authenticator app.') }), steps,
      setup ? h('div', { class: 'pwkeybox' }, h('small', { text: 'Your setup key' }), keyBox, h('button', { class: 'btn secondary', type: 'button', text: 'Copy key', onclick: function () { var t = keyBox.getAttribute('data-key') || ''; if (t && navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Key copied.', 'ok'); }, function () {}); } })) : null,
      h('label', { for: 'pw-code', text: setup ? 'Current 6-digit code shown in the app' : 'Code from the authenticator app' }), code,
      ssoSetup ? null : h('label', { for: 'pw-cur', text: setup ? 'Temporary ' + word + ' you were given' : 'Current ' + word }), ssoSetup ? null : cur, ssoSetup ? null : h('label', { for: 'pw-new', text: pin ? 'Your new PIN (at least 6 numbers)' : 'Your new password (at least 12 characters)' }), ssoSetup ? null : n1, ssoSetup ? null : h('label', { for: 'pw-new2', text: 'Repeat the new ' + word }), ssoSetup ? null : n2,
      msg, h('div', { class: 'ivsubmit' }, btn,
        forced ? h('button', { class: 'btn secondary', type: 'button', text: 'Sign out', onclick: function () { pushOff().then(function () { return api('POST', '/ui/api/logout', {}); }).finally(function () { endSession(); render(); }); } }) : h('button', { class: 'btn secondary', type: 'button', text: 'Cancel', onclick: function () { state.changingPassword = false; render(); } }))];
    if (setup) api('GET', '/ui/api/totp-setup').then(function (r) { keyBox.setAttribute('data-key', r.secret); keyBox.textContent = r.secret.replace(/(.{4})/g, '$1 ').trim(); }).catch(function () { keyBox.textContent = 'The key could not be loaded. Reload the page.'; });
    return h('div', { class: 'card pwcard' }, kids);
  }
  function d68Listeners() {   // started once at the end of the file (kept out of the code the live-update tests evaluate)
  document.addEventListener('click', ivTouch); document.addEventListener('input', ivTouch); document.addEventListener('keydown', ivTouch);
  document.addEventListener('input', function (e) { if (iv.id && e.target && e.target.closest && e.target.closest('.ivscore')) ivDirty(); });
  document.addEventListener('input', function (e) {   // Aira starts typing in the grading form or the interviewer-score panel: take the lock
    var dr = state.drawer; if (!dr || !dr.b || !state.user || limited() || !e.target || !e.target.closest || !e.target.closest('.gradecard, .ivaira') || dr.iHold) return;
    dr.iHold = true; api('POST', '/ui/api/booking/' + dr.b.id + '/editing', {}).then(function (r) { if (!r.ok) { dr.iHold = false; dr.edit = { by: r.by, role: r.role, since: r.since, mine: false }; softRender(); } else { dr.edit = { by: state.user.display_name, role: state.user.role, since: new Date().toISOString(), mine: true }; } }).catch(function () { dr.iHold = false; });
  });
  setInterval(function () {   // the Scores tab follows live who is scoring what
    if (!state.user || limited() || state.tab !== 'scores' || state.drawer || document.visibilityState !== 'visible') return;
    api('GET', '/ui/api/editing-now').then(function (x) { var n = x.items || []; if (JSON.stringify(n) !== JSON.stringify(state.tabData.editing || [])) { state.tabData.editing = n; if (state.tab === 'scores' && !state.drawer) renderMain(); } }).catch(function () {});
  }, 6000);
  }
  // owner, 19 Dec: Tour, Passkey, Reset interviewer, Refresh, Change password and Sign out sit in one Menu, not along the top bar
  function acctMenu(u) {
    var item = function (id, text, fn, extra) { return h('button', { class: 'btn secondary acct-item' + (extra || ''), type: 'button', id: id, text: text, role: 'menuitem', onclick: function (ev) { var d = ev.currentTarget.closest('details'); if (d) d.open = false; fn(); } }); };
    var items = [];
    if (u.taken_over_by) { items.push(item('takeover-back', 'Back to my screen', function () { takeOverOpen(null); }), item('reload', '\u21bb Refresh the page', refreshPage)); return h('details', { class: 'acct' }, h('summary', { class: 'btn secondary', text: '\u2630 Menu' }), h('div', { class: 'acct-panel', role: 'menu' }, items)); }
    if (u.role === 'approver') items.push(item('takeover-btn', 'Take over a staff screen', takeOverDialog));
    if (limited()) items.push(item('pw-open', 'Change password', function () { state.changingPassword = true; render(); }));
    else items.push(item('tour-btn', 'Tour (two-minute guide)', function () { if (window.PICTour) window.PICTour.start(); }, tourSeen() ? '' : ' hint'));
    if (u.role === 'approver' || u.role === 'interviewer' || u.role === 'facilitator') items.push(item('passkey-btn', limited() ? 'Fingerprint / Face ID' : 'Passkey (fingerprint, Face ID, Windows Hello)', passkeyDialog));
    if (u.role === 'approver') items.push(item('reset-btn', 'Reset RGOS interviewer PIN', function () { resetInterviewerDialog('RGOS'); }), item('reset-btn-rgab', 'Reset RGAB interviewer PIN', function () { resetInterviewerDialog('RGAB'); }));
    items.push(item('reload', '\u21bb Refresh the page', refreshPage));
    items.push(item('logout', 'Sign out', function () { stopLive(); pushOff().then(function () { return api('POST', '/ui/api/logout', {}); }).finally(function () { endSession(); render(); }); }, ' acct-out'));
    var det = h('details', { class: 'acct' }, h('summary', { class: 'btn secondary', 'aria-label': 'Menu: tour, passkey, refresh, sign out', text: '\u2630 Menu' }), h('div', { class: 'acct-panel', role: 'menu' }, items));
    if (!window.__acctClose) { window.__acctClose = true; document.addEventListener('click', function (e) { var d = document.querySelector('details.acct[open]'); if (d && !d.contains(e.target)) d.open = false; }); document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var d = document.querySelector('details.acct[open]'); if (d) d.open = false; } }); }
    return det;
  }
  function mainShell() {
    var u = state.user; var frozen = state.controls && (state.controls.bookings_enabled === false || state.controls.releases_enabled === false);
    var tabs = limited() ? [] : TABS.filter(function (t) { if (u.company_scope) return ['today', 'send', 'calendar', 'zoom', 'notices'].indexOf(t[0]) >= 0; if (t[0] === 'send' || t[0] === 'today' || t[0] === 'zoom') return u.role === 'facilitator' || u.role === 'approver'; if (t[0] === 'work') return u.role === 'facilitator'; if (['confirmations', 'offers', 'conflicts', 'exceptions', 'duplicates', 'acceptance', 'scores', 'followups'].indexOf(t[0]) >= 0) return u.role === 'facilitator' || u.role === 'approver'; return t[0] !== 'management' || u.role === 'approver' || u.role === 'viewer'; });
    function mkTab(t) { return h('button', { role: 'tab', type: 'button', 'aria-selected': String(state.tab === t[0]), 'data-tab': t[0], text: (t[0] === 'conflicts' && state.conflictsUnread > 0) ? t[1] + ' (' + state.conflictsUnread + ')' : (t[0] === 'scores' && state.scoresWaiting > 0) ? t[1] + ' (' + state.scoresWaiting + ')' : (t[0] === 'exceptions' && state.exceptionsPending > 0) ? t[1] + ' (' + state.exceptionsPending + ')' : (t[0] === 'duplicates' && state.warnDup > 0) ? t[1] + ' (' + state.warnDup + ')' : (t[0] === 'acceptance' && state.warnAcc > 0) ? t[1] + ' (' + state.warnAcc + ')' : t[1], onclick: function () { state.tab = t[0]; state.tabPicked = true; state.fx = true; refresh(); } }); }
    return h('div', null,
      takeOverBar(),
      frozen ? h('div', { class: 'banner', role: 'alert', text: 'EMERGENCY FREEZE ACTIVE: new bookings' + (state.controls.releases_enabled === false ? ' and result releases are' : ' are') + ' disabled. Existing appointments are unaffected.' }) : null,
      warnBar(),
      window.PIC_ENV === 'live' ? null : h('div', { class: 'synth', text: 'DEVELOPMENT BUILD - synthetic data only. Assessment templates shown are clearly marked placeholders, not approved templates.' }),
      h('header', { class: 'topbar' }, h('h1', { text: limited() ? 'Interviews' : 'Interview Command Center' }), limited() ? worldClock(IV_CLOCK) : worldClock(), h('span', { class: 'badge', text: limited() ? u.display_name : u.display_name + ' - ' + u.role + (u.company_scope ? ' (' + u.company_scope + ' only)' : '') }),
        acctMenu(u)),
      limited() ? ivNav() : h('nav', { class: 'tabs', role: 'tablist' }, (function () {
        var staff = u.role === 'facilitator' || u.role === 'approver'; var byId = {}; tabs.forEach(function (t) { byId[t[0]] = t; });
        var used = {}; var out = [];
        MENU_ORDER.forEach(function (id) {
          if (MENU_GROUPS[id]) {
            var mem = MENU_GROUPS[id][1].filter(function (m) { return byId[m]; }); if (!mem.length) return; mem.forEach(function (m) { used[m] = true; });
            var cnt = id === 'problems' ? (state.conflictsUnread || 0) + (state.exceptionsPending || 0) + (state.warnDup || 0) : id === 'sendg' ? (typeof state.sendNow === 'number' ? state.sendNow : (state.scoresWaiting || 0)) : id === 'after' ? (state.warnAcc || 0) : 0;
            out.push(h('button', { role: 'tab', type: 'button', 'aria-selected': String(mem.indexOf(state.tab) >= 0), 'data-tab': mem[0], class: cnt > 0 ? 'hasn' : '', text: MENU_GROUPS[id][0] + (cnt > 0 ? ' (' + cnt + ')' : ''), onclick: function () { state.tab = mem.indexOf(state.tab) >= 0 ? state.tab : mem[0]; state.tabPicked = true; state.fx = true; refresh(); } }));
          } else if (byId[id]) { used[id] = true; out.push(mkTab(byId[id])); }
        });
        var rest = tabs.filter(function (t) { return !used[t[0]] && !(staff && HIDE_FOR_STAFF.indexOf(t[0]) >= 0); });
        if (rest.length && !staff) out.push(h('details', { class: 'moremenu', open: rest.some(function (t) { return t[0] === state.tab; }) }, h('summary', { text: 'More menus (' + rest.length + ')' }), rest.map(mkTab)));
        return out;
      })()),
      h('main', { id: 'main', class: limited() ? 'ivmain' : '' }),
      limited() || u.role === 'approver' ? null : h('button', { class: 'btn floating-updates' + (live.unread ? ' has-unread' : ''), type: 'button', id: 'notifications-btn', text: 'Updates' + (live.unread ? ' (' + live.unread + ')' : ''), 'aria-haspopup': 'dialog', 'aria-label': 'Interview updates' + (live.unread ? ', ' + live.unread + ' unread' : ''), onclick: notificationsDialog }));
  }
  // Time In / Time Out: the facilitator only (owner, 14 Dec). RGOS keeps the record; her RGOS portal is closed to her.
  function attLoad() { var box = state.att; box.loading = true; box.error = ''; api('POST', '/ui/api/attendance', { action: 'status' }).then(function (r) { box.data = r; }).catch(function (e) { box.error = (e && e.message) || 'Could not check your time record.'; }).then(function () { box.loading = false; box.at = Date.now(); attDraw(); }); }
  function attDraw() { var old = document.getElementById('attendance'); if (old) old.replaceWith(attCard()); }
  function attWhere() { return new Promise(function (resolve) { if (!navigator.geolocation) return resolve({ status: 'unavailable' }); navigator.geolocation.getCurrentPosition(function (p) { resolve({ status: 'shared', lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }); }, function (e) { resolve({ status: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable' }); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); }); }
  function attPress(action) {
    var box = state.att; if (box.busy) return; if (action === 'time_out' && !window.confirm('Time out now? Your day is then closed.')) return;
    box.busy = true; box.note = 'Getting your location...'; attDraw();
    attWhere().then(function (loc) {
      if (loc.status !== 'shared') { box.note = loc.status === 'denied' ? 'Location is blocked. Allow location for this page (the icon next to the address), then press the button again.' : 'Your location could not be read. Turn location on and press the button again.'; box.bad = true; return; }
      return api('POST', '/ui/api/attendance', { action: action, location: loc }).then(function (r) { box.data = r; box.bad = !r.ok; box.note = r.message || (r.ok ? 'Saved.' : 'This was not saved.'); });
    }).catch(function (e) { box.bad = true; box.note = (e && e.message) || 'This was not saved. Try again.'; }).then(function () { box.busy = false; attDraw(); });
  }
  function attCard() {
    var u = state.user; if (!state.att || state.att.user !== u.id) state.att = { user: u.id }; var box = state.att; var d = box.data;
    if (!box.loading && (!box.at || Date.now() - box.at > 300000) && !box.busy) attLoad();
    var line = !d ? (box.error || 'Checking...') : d.ready === false ? 'Not ready yet: RGOS is still switching this on. Nothing is recorded here yet.' : d.status === 'completed' ? 'Done for today: in ' + (d.time_in_text || '-') + ', out ' + (d.time_out_text || '-') : d.status === 'timed_in' ? 'You are timed in since ' + (d.time_in_text || '-') : 'You have not timed in today.';
    var again = !d || d.ready === false ? h('button', { class: 'btn secondary', type: 'button', id: 'att-again', text: 'Check again', disabled: !!box.loading, onclick: function () { attLoad(); attDraw(); } }) : null;
    return h('div', { class: 'card attcard', id: 'attendance' }, h('div', null, h('strong', { text: 'Time in / Time out' }), h('p', { class: 'note', text: line }), d && d.schedule_label ? h('p', { class: 'note', text: d.schedule_label }) : null, box.note ? h('p', { class: box.bad ? 'err' : 'note', role: 'status', text: box.note }) : null),
      d && d.can_time_in ? h('button', { class: 'btn', type: 'button', id: 'att-in', text: 'Time In', disabled: !!box.busy, onclick: function () { attPress('time_in'); } }) : null,
      d && d.can_time_out ? h('button', { class: 'btn', type: 'button', id: 'att-out', text: 'Time Out', disabled: !!box.busy, onclick: function () { attPress('time_out'); } }) : null, again);
  }
  // owner, 14 Dec: the facilitator's daily RGOS lists. RGOS holds the records and decides; nothing is stored here.
  var WORK_PARTS = [['queue', 'Interview queue'], ['verification', 'Manual verification'], ['access', 'Portal access'], ['completed', 'Completed'], ['tasks', 'Follow-ups'], ['batch', 'Advisor confirmations']];
  function workState() { return state.work || (state.work = { part: 'queue', view: 'upcoming', day: 'today', from: '', to: '', rows: {}, error: '', form: null, said: '', skipped: [] }); }
  function workAsk(body) { return api('POST', '/ui/api/company/work', body); }
  function workKey() { var w = workState(); return w.part + ':' + (w.part === 'queue' ? w.view : w.part === 'batch' ? w.day : w.part === 'completed' ? w.from + '/' + w.to : ''); }
  function workLoad() {
    var w = workState(); w.error = ''; var key = workKey(); var q = { op: w.part };
    if (w.part === 'queue') q.view = w.view;
    if (w.part === 'batch') q.day = w.day;
    if (w.part === 'completed') { if (w.from) q.from = w.from; if (w.to) q.to = w.to; }
    var fail = function (e) { if (key === workKey()) w.error = (e && e.message) || 'RGOS did not answer. Press Refresh.'; };
    return workAsk(q).then(function (r) { if (r.ok) w.rows[key] = r.rows || []; else fail(r); }).catch(fail).then(function () { if (state.tab === 'work' && !state.drawer) renderMain(); });
  }
  function workGo() { var w = workState(); w.form = null; w.said = ''; w.skipped = []; w.error = ''; renderMain(); workLoad(); }
  // send a change to RGOS once; the answer is shown in RGOS's own words
  function workDo(body, after) {
    var w = workState(); var f = w.form; f.busy = true; f.error = ''; renderMain();
    workAsk(body).then(function (r) {
      if (!r.ok) { f.busy = false; f.error = r.message || 'RGOS did not accept this.'; renderMain(); return; }
      w.form = null; w.said = r.message || 'Saved in RGOS.'; if (after) after(r); renderMain(); workLoad();
    }).catch(function (e) { f.busy = false; f.error = (e && e.message) || 'This could not be saved. Refresh before pressing again.'; renderMain(); });
  }
  function workForm(title, hint, buttons, days) {
    var w = workState(); var f = w.form;
    var ta = h('textarea', { rows: 2, maxlength: 500, 'aria-label': hint, placeholder: hint }); ta.value = f.text || ''; ta.addEventListener('input', function () { f.text = ta.value; });
    var num = null; if (days) { num = h('input', { type: 'number', min: 1, max: 30, id: 'work-days', 'aria-label': 'Number of days (1 to 30)' }); num.value = f.days || days; num.addEventListener('input', function () { f.days = num.value; }); }
    var msg = h('p', { class: 'err', role: 'alert', text: f.error || '' });
    return h('div', { class: 'vstep' }, h('strong', { text: title }), num ? h('label', null, 'Days ', num) : null, ta, h('div', { class: 'ivsubmit' }, buttons.map(function (b) {
      return h('button', { class: 'btn' + (b.quiet ? ' secondary' : ''), type: 'button', id: b.id, text: b.label, disabled: !!f.busy, onclick: function () {
        var t = (ta.value || '').trim(); if (t.length < 5) { msg.textContent = 'Write at least a few words first.'; return; }
        var n = num ? Number(num.value) : null; if (num && !(n >= 1 && n <= 30 && n === Math.floor(n))) { msg.textContent = 'Choose 1 to 30 days.'; return; }
        workDo(b.body(t, n));
      } });
    }), h('button', { class: 'btn secondary', type: 'button', text: 'Back', onclick: function () { w.form = null; renderMain(); } })), msg);
  }
  function workOpen(key) { return function () { var w = workState(); w.form = { key: key, text: '' }; w.said = ''; renderMain(); }; }
  function workRow(when, name, bits, chips, buttons) {
    return h('div', { class: 'ivrow' }, h('span', { class: 'ivt', text: when || '-' }),
      h('span', { class: 'ivwho' }, h('strong', { text: name || 'Client' }), h('span', { class: 'note', text: bits.filter(Boolean).map(function (x, n) { return (n ? ', ' : ' - ') + x; }).join('') })), chips, buttons);
  }
  function workChoice(list, value, pick, prefix) {
    return list.map(function (v) { return h('button', { class: 'btn' + (value === v[0] ? '' : ' secondary'), type: 'button', id: prefix + v[0], 'aria-pressed': String(value === v[0]), text: v[1], onclick: function () { pick(v[0]); workGo(); } }); });
  }
  var WORK_DRAW = {
    queue: function (card, rows, w) {
      rows.forEach(function (r, i) {
        var key = 'q:' + (r.core_booking_id || i); var acts = r.can_act && r.core_booking_id; var who = r.client_name || 'the client';
        card.appendChild(workRow((r.date_text || '-') + ' ' + (r.time_text || ''), r.client_name, [r.position, r.country, r.program, r.advisor_name],
          [chip(r.facilitator_status || r.status || '-', ''), r.kind === 'request' ? chip('Request', 'warn') : null],
          acts ? [h('button', { class: 'btn secondary', type: 'button', 'data-act': 'return', text: 'Return to advisor', onclick: workOpen(key + ':return') }), h('button', { class: 'btn secondary', type: 'button', 'data-act': 'cancel', text: 'Cancel', onclick: workOpen(key + ':cancel') })] : null));
        ['return', 'cancel'].forEach(function (a) {
          if (!w.form || w.form.key !== key + ':' + a) return;
          card.appendChild(workForm(a === 'cancel' ? 'Cancel this interview for ' + who + '?' : 'Return ' + who + ' to the advisor?', 'Write the reason',
            [{ id: 'work-do', label: a === 'cancel' ? 'Yes, cancel this interview' : 'Return to advisor', body: function (t) { return { op: 'queue_action', core_booking_id: r.core_booking_id, action: a, reason: t }; } }]));
        });
      });
    },
    verification: function (card, rows, w) {
      card.appendChild(h('p', { class: 'note', text: 'An answer cannot be changed after you save it.' }));
      rows.slice().sort(function (a, b) { return (a.outcome ? 1 : 0) - (b.outcome ? 1 : 0); }).forEach(function (r) {
        var key = 'm:' + r.id;
        card.appendChild(workRow(r.interview_at, r.client_name, [r.reason, r.advisor_name, r.outcome && r.note ? 'note: ' + r.note : null], r.outcome ? chip(r.outcome === 'verified' ? 'Verified' : 'Not verified', r.outcome === 'verified' ? '' : 'warn') : null,
          r.outcome ? null : h('button', { class: 'btn secondary', type: 'button', 'data-act': 'decide', text: 'Answer', onclick: workOpen(key) })));
        if (!r.outcome && w.form && w.form.key === key) card.appendChild(workForm('Your answer for ' + (r.client_name || 'the client'), 'Write what you checked', [
          { id: 'work-yes', label: 'Verified', body: function (t) { return { op: 'verification_decide', id: r.id, outcome: 'verified', note: t }; } },
          { id: 'work-no', label: 'Not verified', quiet: true, body: function (t) { return { op: 'verification_decide', id: r.id, outcome: 'not_verified', note: t }; } }]));
      });
    },
    access: function (card, rows, w) {
      card.appendChild(h('p', { class: 'note', text: 'Approving can send the client an invitation. No code is shown here.' }));
      rows.forEach(function (r) {
        var key = 'a:' + r.id; var ext = r.kind === 'extend'; var who = r.client_name || 'the client';
        card.appendChild(workRow(r.requested_text, r.client_name, [r.case_ref, r.reason, r.advisor_name || r.requested_by, r.deadline_text ? 'deadline ' + r.deadline_text : null],
          [chip(ext ? 'More days' + (r.days ? ' (' + r.days + ')' : '') : r.kind === 'reissue' ? 'New access' : r.kind || 'Request', ''), r.period_ended ? chip('Period ended', 'warn') : null],
          h('button', { class: 'btn secondary', type: 'button', 'data-act': 'access', text: 'Decide', onclick: workOpen(key) })));
        if (w.form && w.form.key === key) card.appendChild(workForm('Approve or refuse portal access for ' + who + '?', 'Write your note', [
          { id: 'work-approve', label: 'Approve (the client may get an invitation)', body: function (t, n) { var b = { op: 'access_decide', id: r.id, decision: 'approve', note: t }; if (ext) b.days = n; return b; } },
          { id: 'work-deny', label: 'Refuse', quiet: true, body: function (t) { return { op: 'access_decide', id: r.id, decision: 'deny', note: t }; } }], ext ? (Number(r.days) >= 1 && Number(r.days) <= 30 ? r.days : 7) : null));
      });
    },
    completed: function (card, rows) {
      rows.forEach(function (r) {
        card.appendChild(workRow((r.date_text || '-') + ' ' + (r.time_text || ''), r.client_name, [r.position, r.country, r.program, r.advisor_name, r.email_sent_text ? 'e-mail ' + r.email_sent_text : null],
          [r.score ? chip('Score ' + r.score, '') : null, chip(r.verdict || r.result || r.facilitator_status || r.status || '-', ''), chip(r.released ? 'Released' : 'Not released', r.released ? '' : 'warn'), r.email_status ? chip(r.email_status, '') : null], null));
      });
    },
    tasks: function (card, rows) {
      card.appendChild(h('p', { class: 'note', text: 'For your information. Nothing to press here.' }));
      rows.forEach(function (r) {
        card.appendChild(workRow(r.due_text, r.client_name, [r.reason, r.next_action ? 'next: ' + r.next_action : null], [chip(r.type || 'Task', ''), r.status ? chip(r.status, '') : null, r.priority ? chip(r.priority, '') : null, r.overdue ? chip('Overdue', 'warn') : null], null));
      });
    },
    batch: function (card, rows, w) {
      card.appendChild(h('p', { class: 'note', text: 'Check the list first. Nothing is sent until you press the button under it and confirm. The advisors are notified.' }));
      rows.forEach(function (r) {
        card.appendChild(workRow(r.country, r.client_name, [r.job, r.advisor_name, r.problem], [chip(r.attended ? 'Attended' : 'Not attended', r.attended ? '' : 'warn'), r.already_sent ? chip('Already sent', '') : null, r.confirmation_status ? chip(r.confirmation_status, '') : null, r.problem ? chip('Problem', 'warn') : null], null));
      });
      (w.skipped || []).forEach(function (s) { card.appendChild(h('p', { class: 'err', text: 'Skipped: ' + (s.client_name || 'Client') + ' - ' + (s.message || '') })); });
      if (w.form && w.form.key === 'batch') {
        card.appendChild(h('div', { class: 'vstep' }, h('strong', { text: 'Send ' + w.day + "'s list to the advisors now?" }), h('div', { class: 'ivsubmit' },
          h('button', { class: 'btn', type: 'button', id: 'work-send-yes', text: 'Yes, send', disabled: !!w.form.busy, onclick: function () {
            workDo({ op: 'batch_send', day: w.day }, function (r) { w.said = 'Sent ' + (r.label || w.day) + ': ' + r.requested + ' requested, ' + r.already_waiting + ' already waiting, ' + r.already_confirmed + ' already confirmed, ' + r.not_attended + ' not attended.'; w.skipped = r.skipped || []; });
          } }), h('button', { class: 'btn secondary', type: 'button', text: 'Back', onclick: function () { w.form = null; renderMain(); } })), h('p', { class: 'err', role: 'alert', text: w.form.error || '' })));
      } else if (rows.length) card.appendChild(h('div', { class: 'ivsubmit' }, h('button', { class: 'btn', type: 'button', id: 'work-send', text: 'Send to advisors for confirmation', onclick: workOpen('batch') })));
    }
  };
  function workTab() {
    var w = workState(); var rows = w.rows[workKey()]; var title = WORK_PARTS.filter(function (p) { return p[0] === w.part; })[0][1];
    var parts = h('div', { class: 'ivsubmit', id: 'work-parts' }, workChoice(WORK_PARTS, w.part, function (v) { w.part = v; }, 'work-part-'));
    var tools = w.part === 'queue' ? workChoice([['upcoming', 'Upcoming'], ['pending', 'Pending']], w.view, function (v) { w.view = v; }, 'work-')
      : w.part === 'batch' ? workChoice([['today', 'Today'], ['tomorrow', 'Tomorrow']], w.day, function (v) { w.day = v; }, 'work-')
      : w.part === 'completed' ? [['from', 'From'], ['to', 'To']].map(function (d) { var i = h('input', { type: 'date', id: 'work-' + d[0], 'aria-label': d[1] }); i.value = w[d[0]]; i.addEventListener('change', function () { w[d[0]] = i.value; workGo(); }); return h('label', null, d[1] + ' ', i); }) : [];
    var card = h('div', { class: 'card ivlist', id: 'work-card' }, h('h2', { text: title + (rows ? ' (' + rows.length + ')' : '') }),
      h('div', { class: 'ivsubmit' }, tools, h('button', { class: 'btn secondary', type: 'button', text: 'Refresh', onclick: function () { w.said = ''; workLoad(); } })));
    if (!rows) card.appendChild(h('p', { class: 'note', text: w.error ? '' : 'Loading...' }));
    else { if (!rows.length) card.appendChild(h('p', { class: 'note', text: 'Nothing here.' })); WORK_DRAW[w.part](card, rows, w); }
    return h('div', null, parts, w.error ? h('p', { class: 'err', role: 'alert', text: w.error }) : null, w.said ? h('p', { class: 'note ok', role: 'status', text: w.said }) : null, card);
  }
  function pageFail(ex) {   // owner, 19 Dec: a page that cannot be drawn must say so and offer a way out, never a blank screen
    try { console.error('page draw failed', ex && ex.stack || ex); } catch (e) { /* ignore */ }
    return h('div', { class: 'card', role: 'alert' }, h('h2', { text: 'This page could not be shown' }), h('p', { class: 'note', text: 'The information is probably still loading or one part of it is missing. Nothing was changed.' }),
      h('ol', { class: 'fixsteps' }, h('li', { text: 'Press "Try again".' }), h('li', { text: 'If it is still empty, press Menu, then "Refresh the page".' }), h('li', { text: 'If it keeps happening, press "Copy error details" and send it to the Super Admin in the group chat.' })),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: 'Try again', onclick: function () { refreshTab(); } }),
        h('button', { class: 'btn secondary', type: 'button', text: 'Copy error details', onclick: function (ev) { var d = 'Command Center page error | ' + state.tab + ' | ' + String(ex && ex.message || ex).slice(0, 200); try { navigator.clipboard.writeText(d).then(function () { ev.target.textContent = 'Copied'; }, function () { window.prompt('Copy this:', d); }); } catch (x) { window.prompt('Copy this:', d); } } })));
  }
  function renderMain() {
    var m = document.getElementById('main'); if (!m) return;
    document.body.classList.toggle('splitview', !!state.drawer && !limited());   // wide screens: list on the left, details on the right
    if (limited()) { if (iv.items === null) { if (!ivGuideSeen() && !iv.guideShown) { iv.page = 'guide'; iv.guideShown = true; } ivLoad(); } if (!(iv.id && document.getElementById('ivw'))) ivRender(); updateNoticesUi(); return; }   // D-68: the interviewer has his own screens; a background refresh never rebuilds the workspace he is typing in
    if (state.tab === 'tutorials' && !state.forceRender) { var pv = m.querySelector('video'); if (pv && !pv.paused && !pv.ended) { updateNoticesUi(); return; } }
    m.textContent = '';
    var body; try { body = state.tab === 'today' ? todayTab() : state.tab === 'send' ? sendTab() : state.tab === 'calendar' ? calendarTab() : state.tab === 'zoom' ? zoomTab() : state.tab === 'queues' ? queuesTab() : state.tab === 'work' ? workTab() : (state.tab === 'confirmations' || state.tab === 'offers') ? listsTab(state.tab) : state.tab === 'notices' ? noticesTab() : state.tab === 'results' ? resultsTab() : state.tab === 'conflicts' ? conflictsTab() : state.tab === 'scores' ? scoresTab() : state.tab === 'followups' ? followupsTab() : state.tab === 'exceptions' ? exceptionsTab() : state.tab === 'interviews' ? interviewReportTab() : state.tab === 'duplicates' ? duplicatesTab() : state.tab === 'acceptance' ? acceptanceTab() : state.tab === 'worldclock' ? worldClockTab() : state.tab === 'availability' ? availabilityTab() : state.tab === 'links' ? linksTab() : state.tab === 'tutorials' ? tutorialsTab() : managementTab(); } catch (ex) { body = pageFail(ex); }
    if (PAGE_HELP[state.tab]) body = h('div', null, pageHelp(state.tab), body);
    var gk = state.user && !limited() ? groupOf(state.tab) : null;
    if (gk) {
      var names = { send: 'To send', scores: 'Interviewer scores and video CV', results: 'Results history', followups: 'Follow-up clients', acceptance: 'Not accepted', conflicts: 'Client conflicts', exceptions: 'Client exceptions', duplicates: 'Duplicate people', management: 'Management', interviews: 'Interview report', offers: 'Offers', availability: 'Leave and availability', links: 'Linked identities', worldclock: 'World clock', tutorials: 'Tutorials' };
      var cn = { conflicts: state.conflictsUnread, exceptions: state.exceptionsPending, duplicates: state.warnDup, acceptance: state.warnAcc, scores: state.scoresWaiting };
      var strip = h('div', { class: 'substrip', role: 'tablist', 'aria-label': MENU_GROUPS[gk][0] }, MENU_GROUPS[gk][1].filter(function (m) { return visibleTabIds().indexOf(m) >= 0; }).map(function (m) { return h('button', { type: 'button', role: 'tab', class: 'subtab', 'aria-selected': String(state.tab === m), text: names[m] + (cn[m] > 0 ? ' (' + cn[m] + ')' : ''), onclick: function () { state.tab = m; state.tabPicked = true; state.fx = true; refresh(); } }); }));
      body = h('div', null, strip, body);
    }
    if (state.fx) { body.classList.add('enter'); state.fx = false; }
    var nb = noticesBar(); if (nb) m.appendChild(nb);
    if (state.user && state.user.role === 'facilitator' && !state.user.taken_over_by) m.appendChild(attCard());
    var rc = resumeCard(); if (rc) m.appendChild(rc);
    if (state.error) m.appendChild(h('div', { class: 'notice', role: 'alert' }, ['calendar', 'queues', 'results'].indexOf(state.tab) < 0 ? h('p', { text: state.error }) : null, h('button', { class: 'btn secondary', type: 'button', text: 'Retry loading', onclick: function () { refreshTab(); } })));
    var oldGate = document.querySelector('.gate'); if (oldGate) oldGate.remove(); var gate = gateOverlay(); if (gate) { document.body.appendChild(gate); setTimeout(gate.__check, 30); }
    m.appendChild(body); var d = drawerEl(); if (d) m.appendChild(d);
    document.querySelectorAll('nav.tabs > button, nav.tabs details button').forEach(function (b) { var dt = b.getAttribute('data-tab'); var g = groupOf(dt); b.setAttribute('aria-selected', String(dt === state.tab || (g && MENU_GROUPS[g][1].indexOf(state.tab) >= 0 && MENU_GROUPS[g][1].filter(function (m) { return visibleTabIds().indexOf(m) >= 0; })[0] === dt))); });
  }
  function render() {
    root.textContent = '';
    if (!state.user) { root.appendChild(loginView()); return; }
    if (state.user.must_change_password || state.user.needs_totp_setup || state.changingPassword) { root.appendChild(passwordView(!!(state.user.must_change_password || state.user.needs_totp_setup))); return; }
    root.appendChild(mainShell()); renderMain();
  }
  function snap() { return JSON.stringify([state.items, state.work && [state.work.rows, state.work.error], state.wide, state.tabData.results, (state.tabData.resItems || {}).items, state.tabData.resItems && state.tabData.resItems.freshness ? Math.floor(Date.parse(state.tabData.resItems.freshness.checked_at) / 60000) : 0, state.tabData.incidents, state.tabData.audit, state.tabData.report, state.notices, state.tabData.noticesAll, state.tabData.list_confirmations, state.tabData.list_offers]); }
  var refreshGeneration = 0;
  function refreshTab(quiet) {
    var generation = quiet ? refreshGeneration : ++refreshGeneration;
    if (!quiet) state.error = null;
    var before = quiet ? snap() : null; var t = state.tab; var jobs = []; loadNotices();   // notices load on their own and never hold a screen back
    var rng = encodeURIComponent(isoStart(addDays(todayDubai(), -30))) + '&to=' + encodeURIComponent(isoStart(addDays(todayDubai(), 62)));
    if (t === 'calendar') { jobs.push(loadCalendar(!!quiet)); if (!limited()) jobs.push(api('GET', '/ui/api/availability?from=' + rng).then(function (a) { state.tabData.avail = a; }).catch(function () {})); }
    if (t === 'queues') jobs.push(loadWide());
    if (t === 'zoom') jobs.push(Promise.all([api('GET', '/ui/api/calendar?from=' + encodeURIComponent(isoStart(todayDubai())) + '&to=' + encodeURIComponent(isoStart(addDays(todayDubai(), 15)))), api('GET', '/ui/api/meeting-links')]).then(function (x) { state.tabData.zoom = uniqueBookings(x[0].items).filter(function (i) { return i.status === 'confirmed'; }).map(function (i) { i.meeting_link = x[1][i.id] || null; return i; }).sort(function (a, b) { return Date.parse(a.start) - Date.parse(b.start); }); }));
    if (t === 'send' || t === 'today') { jobs.push(api('GET', '/ui/api/viewing-now').then(function (x) { state.tabData.viewing = x.items || []; }).catch(function () { /* optional */ })); jobs.push(loadWide(true)); jobs.push(api('GET', '/ui/api/interviewer-scores/queue').then(function (x) { state.tabData.scores = x.items || []; state.tabData.holds = x.holds || []; state.tabData.totals = {}; (x.totals || []).forEach(function (t) { state.tabData.totals[t.booking_id] = t; }); state.tabData.relCore = {}; (x.released || []).forEach(function (id) { state.tabData.relCore[id] = 1; }); }).catch(function () { /* the list still works without the staged scores */ })); jobs.push(api('GET', '/ui/api/below-pass').then(function (x) { var m = {}; ((x && x.items) || []).forEach(function (r) { m[r.booking_id] = r.total; }); state.tabData.below = m; }).catch(function () { /* the server still refuses the release */ })); }
    if (t === 'work') jobs.push(workLoad());
    if (t === 'confirmations' || t === 'offers') jobs.push(api('GET', '/ui/api/lists/' + t + (state.company ? '?company=' + state.company : '')).then(function (x) { state.tabData['list_' + t] = x; }).catch(function (e) { if (state.tab === t && generation === refreshGeneration) state.error = e.message; }));
    if (t === 'results') { var rr = resRange(); var rq = '/ui/api/results?from=' + encodeURIComponent(isoStart(rr[0])) + '&to=' + encodeURIComponent(isoStart(rr[1])) + (state.company ? '&company=' + state.company : ''); jobs.push(api('GET', '/ui/api/result-items?from=' + encodeURIComponent(isoStart(rr[0])) + '&to=' + encodeURIComponent(isoStart(rr[1])) + (state.company ? '&company=' + state.company : '')).then(function (x) { state.tabData.resItems = x; state.resItemsAt = Date.now(); }).catch(function () {}));
      jobs.push(api('GET', rq).then(function (x) { resCache[rq] = x; if (state.tab === t && generation === refreshGeneration && rq === resKey()) { state.tabData.results = x; state.error = ''; } }).catch(function (e) { if (state.tab === t && generation === refreshGeneration && rq === resKey()) state.error = e.message || 'Could not load.'; })); }
    if (t === 'availability') { jobs.push(api('GET', '/ui/api/schedule').then(function (x) { state.tabData.schedule = x; }).catch(function () {})); jobs.push(api('GET', '/ui/api/extra-availability?from=' + rng).then(function (x) { state.tabData.extra = x; }).catch(function () {})); jobs.push(api('GET', '/ui/api/availability?from=' + rng).then(function (a) { state.tabData.avail = a; })); jobs.push(api('GET', '/ui/api/profiles').then(function (p) { state.tabData.profiles = p; })); }
    if (t === 'tutorials') jobs.push(fetch('videos/manifest.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) { state.tabData.videos = m; }).catch(function () { state.tabData.videos = null; }));
    if (t === 'interviews') { var rp = state.rep = state.rep || repPreset('month'); var rq2 = '/ui/api/report-interviews?from=' + rp.from + '&to=' + rp.to + '&group=' + rp.group + (rp.company ? '&company=' + rp.company : '') + (rp.advisor ? '&advisor=' + encodeURIComponent(rp.advisor) : '') + (rp.position ? '&position=' + encodeURIComponent(rp.position) : '') + (rp.country ? '&country=' + encodeURIComponent(rp.country) : ''); jobs.push(api('GET', rq2).then(function (x) { if (state.rep === rp) state.tabData.interviews = x; }).catch(function () { state.tabData.interviews = null; state.error = 'The interview report could not be loaded. Check the dates and try again.'; })); }
    if (t === 'duplicates') jobs.push(api('GET', '/ui/api/duplicates').then(function (x) { state.tabData.duplicates = x; state.warnDup = x && Number.isInteger(x.open) ? x.open : 0; }).catch(function () { state.tabData.duplicates = { items: [], open: 0 }; state.error = 'The duplicate people list could not be loaded.'; }));
    if (t === 'acceptance') jobs.push(api('GET', '/ui/api/acceptance?days=' + (state.accDays || 90)).then(function (x) { state.tabData.acceptance = x; }).catch(function () { state.tabData.acceptance = { counts: {}, by_company: {}, warnings: [] }; state.error = 'The results overview could not be loaded.'; }));
    if (t === 'exceptions') jobs.push(api('GET', '/ui/api/exceptions').then(function (x) { state.tabData.exceptions = x; state.exceptionsPending = x && Number.isInteger(x.pending) ? x.pending : 0; }).catch(function () { state.tabData.exceptions = { items: [], pending: 0 }; state.error = 'The client exceptions list could not be loaded.'; }));
    if (t === 'scores') { jobs.push(api('GET', '/ui/api/interviewer-scores/queue').then(function (x) { state.tabData.scoresErr = null; state.tabData.scores = x.items || []; state.tabData.takeovers = x.takeovers || []; state.tabData.holds = x.holds || []; state.scoresWaiting = state.tabData.scores.length + (state.user && state.user.role === 'approver' ? state.tabData.takeovers.length : 0); }).catch(function (e) { state.tabData.scoresErr = (e && e.message) || 'The list could not be loaded.'; if (!Array.isArray(state.tabData.scores)) state.tabData.scores = []; })); jobs.push(api('GET', '/ui/api/editing-now').then(function (x) { state.tabData.editing = x.items || []; }).catch(function () { state.tabData.editing = []; })); }
    if (t === 'followups') jobs.push(Promise.all([api('GET', '/ui/api/results?from=' + encodeURIComponent(isoStart(addDays(todayDubai(), -75))) + '&to=' + encodeURIComponent(isoStart(addDays(todayDubai(), 1)))), api('GET', '/ui/api/followups')]).then(function (x) { state.tabData.fuItems = (x[0] && x[0].items) || []; state.tabData.fuNotes = x[1] || {}; }).catch(function (e) { state.error = e.message; }));
    if (t === 'conflicts') jobs.push(api('GET', '/ui/api/presence-conflicts').then(function (x) { state.tabData.conflicts = x; state.conflictsUnread = 0; api('POST', '/ui/api/presence-conflicts/seen', {}).catch(function () {}); }).catch(function () { state.tabData.conflicts = []; state.error = 'The client conflicts list could not be loaded.'; }));
    if (t === 'links') jobs.push(api('GET', '/ui/api/links').then(function (l) { state.tabData.links = l; }));
    if (t === 'management') {
      jobs.push(api('GET', '/ui/api/incidents').then(function (i) { state.tabData.incidents = i; }).catch(function () {}));
      if (state.user && state.user.role === 'approver') jobs.push(api('GET', '/ui/api/reporting-health').then(function (h2) { state.tabData.reporting = h2; }).catch(function () {}));
      jobs.push(api('GET', '/ui/api/audit').then(function (a) { state.tabData.audit = a; }).catch(function () { state.tabData.audit = { items: [] }; }));
      jobs.push(api('GET', '/ui/api/report?from=' + rng).then(function (r) { state.tabData.report = r; }).catch(function () {}));
      jobs.push(api('GET', '/ui/api/notices?all=1').then(function (r) { state.tabData.noticesAll = r; }).catch(function () {}));
    }
    return Promise.all(jobs).catch(function (e) { if (state.tab === t && generation === refreshGeneration) state.error = e.message; }).then(function () { if (state.tab !== t || generation !== refreshGeneration || !state.user) return; if (quiet && (snap() === before || document.querySelector('dialog[open]') || (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)))) return; if (quiet || state.drawer) softRender(); else renderMain(); });
  }
  function refreshAll() { return loadControls().then(function () { return refreshTab(); }).then(function () { var shell = document.querySelector('.banner'); if (state.user) { var scroll = window.scrollY; root.textContent = ''; root.appendChild(mainShell()); renderMain(); window.scrollTo(0, scroll); } }); }
  function refresh() {
    prime();
    try { renderMain(); } catch (e) { var m = document.getElementById('main'); if (m) { m.textContent = ''; m.appendChild(h('p', { class: 'note', text: 'Loading...' })); } }   // this tab's data is not loaded yet: it is drawn when it arrives
    if ((state.tab === 'send' || state.tab === 'today') && state.wide && Date.now() - (state.sendAt || 0) < 40000) return Promise.resolve();
    return refreshTab().then(function () { if (state.tab === 'send' || state.tab === 'today') state.sendAt = Date.now(); });
  }
  // Opened from a company's own app: the address carries a one-time signed assertion in the part after #, which is removed from the address bar at once
  function takeLaunch() {
    var h = window.location.hash || ''; if (h.indexOf('#launch=') !== 0) return Promise.resolve();
    var a = h.slice(8); try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* address bar left as is */ }
    return api('POST', '/ui/api/launch', { assertion: a }).catch(function () { /* not accepted: the normal sign-in page is shown */ });
  }
  function m_taken() { return !!(state.user && state.user.taken_over_by); }
  function init() {
    stopLive(); var session = ++liveSession;
    return takeLaunch().then(function () { return api('GET', '/ui/api/me'); }).then(function (m) { if (session !== liveSession) return; state.user = m.user; if (m.user.taken_over_by) iv.guideShown = true; if (state.tab === 'calendar' && !state.tabPicked && (m.user.role === 'facilitator' || m.user.role === 'approver')) state.tab = 'today'; return loadControls(); }).then(function () { if (session !== liveSession || !state.user) return; render(); startLive(true); startConflictsPoll(); if (!m_taken()) startAutoTick(); return refreshTab(); }).catch(function (e) { if (session !== liveSession) return; if (e && e.status !== 401) console.error('init failed', e && e.stack || e); if (takeOver() && e && e.status !== 401) { takeOverOpen(null); return; } takeOverSet(null); endSession(); render(); });
  }
  document.addEventListener('keydown', function (e) {
    if (!state.user || e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('touring') || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '') || document.querySelector('dialog[open]')) return;
    var k = e.key; var step = state.view === 'day' ? 1 : state.view === 'week' ? 7 : 30;
    if (state.tab === 'calendar') {
      if (k === 'd' || k === 'w' || k === 'm') { state.view = k === 'd' ? 'day' : k === 'w' ? 'week' : 'month'; refresh(); }
      else if (k === 't') { state.date = todayDubai(); refresh(); }
      else if (k === 'ArrowRight') { state.date = state.view === 'month' ? shiftMonth(1) : addDays(state.date, step); refresh(); }
      else if (k === 'ArrowLeft') { state.date = state.view === 'month' ? shiftMonth(-1) : addDays(state.date, -step); refresh(); }
    }
    if (k === '?' && window.PICTour) window.PICTour.start();
    if (k === 'Escape' && state.drawer) { state.drawer = null; renderMain(); }
  });
  init();
  // Keep controls and interviewer/older-server fallback fresh without duplicating the live feed.
  function quietDrawer() {
    var dr = state.drawer; if (!dr || !dr.b || dr.refreshing || dr.extrasLoading || limited() || document.visibilityState !== 'visible') return;
    if (document.querySelector('dialog[open]') || (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) return;
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.drawer, .zoomrow')) return;
    dr.refreshing = true;
    return api('GET', '/ui/api/booking/' + dr.id).then(function (nb) {
      if (state.drawer !== dr) return; var changed = JSON.stringify(nb) !== JSON.stringify(state.drawer.b);
      if (changed) { state.drawer.b = nb; softRender(); }
      live.drawerPending = false; updateLiveButton();
      dr.cycles = (dr.cycles || 0) + 1; if (changed || dr.cycles % 6 === 0) loadDrawerExtras(dr.id, nb, true);
    }).catch(function (e) { if (state.drawer === dr) { dr.loadErrors = dr.loadErrors || {}; dr.loadErrors.interview = e.message; softRender(); } }).finally(function () { dr.refreshing = false; });
  }
  // a new version of this page: noticed within a minute; reloaded by itself when nothing is being typed or played
  var pageSig = null; function sigOf(t) { var n = 0; for (var i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) | 0; return t.length + ':' + n; }
  function checkVersion() {
    fetch('app.js?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
      if (!t) return; var sg = sigOf(t); if (pageSig === null) { pageSig = sg; return; } if (sg === pageSig) return;
      if (!document.getElementById('newver')) { var bar = h('div', { class: 'banner', id: 'newver', role: 'status' }, 'A new version of the Command Center is ready. It will reload in a moment. ', h('button', { class: 'btn secondary', type: 'button', text: 'Reload now', onclick: function () { location.reload(); } })); document.body.insertBefore(bar, document.body.firstChild); }
      var v = document.querySelector('video'); var busy = (v && !v.paused && !v.ended) || document.querySelector('dialog[open], .gate') || (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName));
      if (!busy) setTimeout(function () { location.reload(); }, 4000);
    }).catch(function () {});
  }
  checkVersion(); setInterval(checkVersion, 60000);
  setInterval(updateResultWaitTimers, 60000);
  d68Listeners();
  var backgroundBusy = false;
  setInterval(function () {
    if (state.user && state.drawer) { quietDrawer(); return; }
    if (backgroundBusy || !liveSafe()) return;
    flushLiveRefresh();
    var before = JSON.stringify(state.controls); backgroundBusy = true;
    var session = liveSession;
    loadControls().then(function () {
      if (session !== liveSession || !liveSafe()) return;
      if (JSON.stringify(state.controls) !== before) return refreshAll();
      if (state.tab === 'results' && !state.drawer && Date.now() - (state.resItemsAt || 0) > 30000) return refreshTab(true);   // the reporting page keeps itself current (every 30 s)
      if ((limited() || live.unsupported) && ['calendar', 'queues', 'results', 'management'].indexOf(state.tab) >= 0) return refreshTab(true);
    }).catch(function () {}).finally(function () { backgroundBusy = false; });
  }, 15000);
  setInterval(function () {
    if (!state.user || state.tab !== 'send' || state.drawer || document.visibilityState !== 'visible' || (state.user.role !== 'facilitator' && state.user.role !== 'approver')) return;
    api('GET', '/ui/api/viewing-now').then(function (x) { var n = (x && x.items) || []; if (JSON.stringify(n) !== JSON.stringify(state.tabData.viewing || [])) { state.tabData.viewing = n; if (state.tab === 'send' && !state.drawer && !document.querySelector('dialog[open]') && !busyN) renderMain(); } }).catch(function () {});
  }, 20000);
  // ---- keyboard and swipe on Send results, and a calm background refresh (owner, 19 Dec)
  document.addEventListener('keydown', function (e) {
    if (!state.user || limited() || state.tab !== 'send' || document.querySelector('dialog[open]')) return;
    var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === 'Escape' && state.drawer) { var c = document.getElementById('drawer-close'); if (c) c.click(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
    var rows = Array.prototype.slice.call(document.querySelectorAll('.sendrow[data-id]')); if (!rows.length) return;
    var cur = t && t.closest ? t.closest('.sendrow') : null; var at = cur ? rows.indexOf(cur) : (state.drawer ? rows.map(function (r) { return r.getAttribute('data-id'); }).indexOf(state.drawer.id) : -1);
    if (e.key === 'Enter') { if (t === cur && cur) { e.preventDefault(); openDrawer(cur.getAttribute('data-id')); } return; }
    e.preventDefault(); var to = rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]; if (!to) return;
    var id = to.getAttribute('data-id'); if (state.drawer) { openDrawer(id); setTimeout(function () { var r = document.querySelector('.sendrow[data-id="' + id + '"]'); if (r) r.focus({ preventScroll: true }); }, 150); } else { to.focus(); }
  });
  (function () { var x0 = 0, y0 = 0, row = null;
    document.addEventListener('touchstart', function (e) { var t = e.touches && e.touches[0]; row = t && e.target.closest ? e.target.closest('.sendrow[data-id]') : null; if (t) { x0 = t.clientX; y0 = t.clientY; } }, { passive: true });
    document.addEventListener('touchend', function (e) { var t = e.changedTouches && e.changedTouches[0]; if (!row || !t || !state.user || limited()) { row = null; return; } var dx = t.clientX - x0, dy = t.clientY - y0; var r = row; row = null; if (dx < -90 && Math.abs(dy) < 40) openDrawer(r.getAttribute('data-id')); }, { passive: true });
  })();
  setInterval(function () {   // Today and Send results follow the live data by themselves
    if (!state.user || limited() || (state.tab !== 'today' && state.tab !== 'send') || state.drawer || document.visibilityState !== 'visible' || document.querySelector('dialog[open]') || busyN) return;
    if (document.querySelector('.sendmsg.err, .sendrow .loading')) return;
    refreshTab(true);
  }, 30000);
  // ---- owner, 23 Dec: staff group chat, one room per company, like a messaging app: emoji, reactions, attachments, paste, phone notifications. The name is the sign-in name; only members can open a room.
  var chat = { rooms: [], room: null, busy: false, stamp: '', file: null, files: {} };
  var CHAT_EMOJI = '😀 😂 🤣 😊 😍 😘 😉 😎 🤔 😅 😢 😭 😡 😮 😴 🙄 👍 👎 👌 🙏 👏 💪 🤝 👋 ✌️ ❤️ 💯 🔥 🎉 ✅ ❌ ⚠️ ⏰ 📌 📎 📞 💬 📅 🚀 ⭐'.split(' ');
  var CHAT_REACT = ['👍', '❤️', '😂', '😮', '😢', '🙏', '✅'];
  function chatLabel(c) { return c === 'RGOS' ? 'Reside Global' : 'RGAB'; }
  function chatButton() {
    var b = document.getElementById('chat-btn'); var total = chat.rooms.reduce(function (n, r) { return n + (r.unread || 0); }, 0);
    if (!state.user || !chat.rooms.length) { if (b) b.parentNode.removeChild(b); var d = document.getElementById('chat-dialog'); if (d && !state.user) { d.close(); d.remove(); } return; }
    if (!b) { b = h('button', { class: 'btn floating-chat', type: 'button', id: 'chat-btn', onclick: chatOpen }); document.body.appendChild(b); }
    b.textContent = '💬'; b.setAttribute('aria-label', 'Team chat' + (total ? ', ' + total + ' unread' : '')); b.title = 'Team chat';
    if (total) b.appendChild(h('span', { class: 'chatbadge', text: total > 99 ? '99+' : String(total) })); b.classList.toggle('has-unread', total > 0);
    var want = /[#&?]chat=(RGOS|RGAB)/.exec(location.hash || ''); if (want) { chat.room = want[1]; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; } chatOpen(); }
  }
  function chatRooms() {
    if (!state.user) { chat.rooms = []; chat.room = null; chatButton(); return Promise.resolve(); }
    var who = state.user;
    return api('GET', '/ui/api/chat').then(function (x) { if (state.user !== who) return; chat.rooms = x.rooms || []; var n = chatUnread(); if (chat.heard === who && n > chat.total) chatDing(); chat.heard = who; chat.total = n; chatButton(); }).catch(function () {});
  }
  function chatUnread() { return chat.rooms.reduce(function (n, r) { return n + (r.unread || 0); }, 0); }
  // ---- the sound of a new message; a phone only lets a page make sound after it has been touched once
  var chatAudio = null;
  function chatUnlock() { try { var C = window.AudioContext || window.webkitAudioContext; if (!C) return; if (!chatAudio) chatAudio = new C(); if (chatAudio.state !== 'running') chatAudio.resume(); } catch (e) { chatAudio = null; } }
  ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, chatUnlock, true); });
  function chatDing() {
    if (!chatAudio || chatAudio.state !== 'running') return;
    // three short bright bell notes in the style of a phone alert (our own notes, not a copy of any maker's sound)
    [[1175, 0], [932, 0.13], [1568, 0.26]].forEach(function (n) { [[1, 0.28], [2.76, 0.05]].forEach(function (part) { var o = chatAudio.createOscillator(), g = chatAudio.createGain(), t = chatAudio.currentTime + n[1]; o.type = 'sine'; o.frequency.value = n[0] * part[0]; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(part[1], t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32 / part[0] + 0.08); o.connect(g); g.connect(chatAudio.destination); o.start(t); o.stop(t + 0.45); }); });
  }
  // ---- phone notifications
  function pushCan() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function pushBytes(k) { var s = atob(k.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - k.length % 4) % 4)); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function pushSave(sub) { var j = sub.toJSON(); return api('POST', '/ui/api/push/subscribe', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }); }
  function pushOn() {   // only from a tap: the phone asks the person itself
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in the phone settings, then press again.');
      return api('GET', '/ui/api/push/key').then(function (k) { return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription().then(function (old) { return old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushBytes(k.key) }); }); }); }).then(pushSave);
    });
  }
  function pushSync() { if (!pushCan() || Notification.permission !== 'granted') return; navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { if (s && window.localStorage.getItem('pic_push') === '1') return pushSave(s); }).catch(function () {}); }
  function pushOff() { if (!pushCan()) return Promise.resolve(); return navigator.serviceWorker.getRegistration().then(function (reg) { return reg && reg.pushManager.getSubscription(); }).then(function (s) { if (!s) return null; return api('POST', '/ui/api/push/unsubscribe', { endpoint: s.endpoint }).catch(function () {}).then(function () { return s.unsubscribe(); }); }).catch(function () {}); }
  function pushLine() {   // a bell in the chat header; what happened is said in the line above the message box
    var el = document.getElementById('chat-push'); if (!el) return; el.textContent = '';
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent); var installed = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var can = pushCan(); var on = can && Notification.permission === 'granted' && window.localStorage.getItem('pic_push') === '1';
    var say = function (t) { var m = document.getElementById('chat-err'); if (m) m.textContent = t; };
    var label = on ? 'Phone alerts are on. Tap to turn off.' : 'Phone alerts are off. Tap to turn on.';
    el.appendChild(h('button', { class: 'chatbell', type: 'button', id: 'chat-push-btn', 'aria-label': label, title: label, text: on ? '🔔' : '🔕', onclick: function (ev) {
      var btn = ev.currentTarget; say('');
      if (!can) { say(ios && !installed ? 'For iPhone alerts: press Share in Safari, then "Add to Home Screen", open the app from that icon, and come back here.' : 'This browser cannot show alerts.'); return; }
      btn.disabled = true;
      (on ? pushOff().then(function () { window.localStorage.removeItem('pic_push'); }) : pushOn().then(function () { window.localStorage.setItem('pic_push', '1'); })).then(function () { pushLine(); if (!on) chatDing(); say(on ? 'Phone alerts turned off.' : 'Phone alerts turned on.'); setTimeout(function () { say(''); }, 3000); }, function (e) { btn.disabled = false; say(e && e.message || 'Not turned on.'); });
    } }));
  }
  // ---- attachments
  function chatPick(f) {
    var err = document.getElementById('chat-err'); if (!f || !err) return; err.textContent = '';
    var done = function (name, blob) {
      if (blob.size > 3 * 1024 * 1024) { err.textContent = 'That file is larger than 3 MB.'; return; }
      var r = new FileReader(); r.onload = function () { chat.file = { name: name, data: String(r.result).split(',')[1] || '' }; chatPending(); }; r.readAsDataURL(blob);
    };
    var name = f.name || ('pasted-' + Date.now() + '.png');
    if (/^image\/(png|jpeg|webp)$/.test(f.type) && f.size > 700 * 1024 && window.createImageBitmap) {   // big photos are made smaller
      createImageBitmap(f).then(function (im) { var k = Math.min(1, 1600 / Math.max(im.width, im.height)); var c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(function (b) { done(name.replace(/\.\w+$/, '') + '.jpg', b); }, 'image/jpeg', 0.85); }).catch(function () { done(name, f); });
    } else done(name, f);
  }
  function chatPending() {
    var el = document.getElementById('chat-pending'); if (!el) return; el.textContent = '';
    if (chat.file) el.appendChild(h('div', { class: 'chatpend' }, h('span', { text: '📎 ' + chat.file.name }), h('button', { class: 'btn secondary', type: 'button', text: 'Remove', onclick: function () { chat.file = null; chatPending(); } })));
  }
  function chatFile(room, f) {
    if (!chat.files[f.id]) chat.files[f.id] = api('GET', '/ui/api/chat/' + room + '/file/' + f.id).then(function (x) { var s = atob(x.data); var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return URL.createObjectURL(new Blob([a], { type: x.type })); });
    return chat.files[f.id].catch(function (e) { delete chat.files[f.id]; throw e; });
  }
  function chatAttachment(room, f) {
    if (/^image\//.test(f.type)) {
      var img = h('img', { class: 'chatimg', alt: f.name });
      chatFile(room, f).then(function (u) { img.src = u; img.onload = function () { var log = document.getElementById('chat-log'); if (log && chat.toEnd) log.scrollTop = log.scrollHeight; }; }).catch(function () { img.alt = 'Picture could not load'; });
      img.addEventListener('click', function () { if (!img.src) return; var v = h('dialog', { class: 'chatview' }, h('button', { class: 'btn', type: 'button', text: 'Close', onclick: function () { v.close(); v.remove(); } }), h('img', { src: img.src, alt: f.name })); document.body.appendChild(v); v.showModal(); });
      return img;
    }
    return h('button', { class: 'btn secondary chatdoc', type: 'button', text: '📄 ' + f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB)', onclick: function (ev) { var b = ev.target; b.disabled = true; chatFile(room, f).then(function (u) { var a = h('a', { href: u, download: f.name }); document.body.appendChild(a); a.click(); a.remove(); b.disabled = false; }, function () { b.disabled = false; }); } });
  }
  // ---- the window
  function chatEmojiPanel(box) {
    var el = document.getElementById('chat-emoji'); if (!el) return; if (el.firstChild) { el.textContent = ''; return; }
    CHAT_EMOJI.forEach(function (e) { el.appendChild(h('button', { type: 'button', class: 'chatemo', text: e, onclick: function () { var a = box.selectionStart, b = box.selectionEnd; box.value = box.value.slice(0, a) + e + box.value.slice(b); box.focus(); box.selectionStart = box.selectionEnd = a + e.length; } })); });
  }
  function chatOpen() {
    if (!chat.rooms.length || document.getElementById('chat-dialog')) return;
    if (!chat.rooms.some(function (r) { return r.room === chat.room; })) chat.room = (chat.rooms.filter(function (r) { return r.unread; })[0] || chat.rooms[0]).room;
    chat.file = null; chat.sel = null;
    var box = h('textarea', { id: 'chat-text', rows: '1', maxlength: '2000', 'aria-label': 'Message', placeholder: 'Message' });
    function grow() { box.style.height = 'auto'; box.style.height = Math.min(120, box.scrollHeight + 2) + 'px'; }
    var send = h('button', { class: 'chatgo', type: 'button', id: 'chat-send', 'aria-label': 'Send', title: 'Send', text: '➤' });
    var pick = h('input', { type: 'file', id: 'chat-file', hidden: 'hidden', accept: '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.mp3,.m4a,.ogg,.mp4,.zip' });
    pick.addEventListener('change', function () { chatPick(pick.files && pick.files[0]); pick.value = ''; });
    var err = h('p', { class: 'err', id: 'chat-err', role: 'alert' });
    var dlg = h('dialog', { id: 'chat-dialog', class: 'chatdlg', tabindex: '-1' },
      h('div', { class: 'chathead' },
        h('button', { class: 'chatback', type: 'button', 'aria-label': 'Close', title: 'Close', text: '‹', onclick: function () { dlg.close(); } }),
        h('div', { class: 'chattitle' }, h('h2', { id: 'chat-title', text: 'Team chat' }), h('p', { id: 'chat-members' })),
        h('div', { id: 'chat-push' })),
      h('div', { class: 'chatrooms', id: 'chat-rooms' }), h('div', { class: 'chatlog', id: 'chat-log', 'aria-live': 'polite' }), err,
      h('div', { id: 'chat-emoji', class: 'chatemojis' }), h('div', { id: 'chat-pending' }), pick,
      h('div', { class: 'chatsend' },
        h('div', { class: 'chatpill' },
          h('button', { class: 'chattool', type: 'button', id: 'chat-emoji-btn', 'aria-label': 'Emoji', title: 'Emoji', text: '😊', onclick: function () { chatEmojiPanel(box); } }),
          box,
          h('button', { class: 'chattool', type: 'button', id: 'chat-attach-btn', 'aria-label': 'Attach a file', title: 'Attach a file', text: '📎', onclick: function () { pick.click(); } })),
        send));
    function post() {
      var text = box.value.trim(); var room = chat.room; var file = chat.file; if ((!text && !file) || send.disabled) return; send.disabled = true; err.textContent = '';
      api('POST', '/ui/api/chat/' + room, file ? { body: text, file: file } : { body: text }).then(function () { box.value = ''; grow(); chat.file = null; chatPending(); var em = document.getElementById('chat-emoji'); if (em) em.textContent = ''; return chatLoad(true); }).catch(function (e) { err.textContent = 'Not sent. ' + (e && e.message || '') + ' Your message is still here.'; }).then(function () { send.disabled = false; });
    }
    send.addEventListener('click', post);
    box.addEventListener('input', grow);
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); post(); } });
    dlg.addEventListener('paste', function (e) { var f = e.clipboardData && e.clipboardData.files && e.clipboardData.files[0]; if (f) { e.preventDefault(); chatPick(f); } });   // Ctrl+V of a picture or file; text pastes normally
    dlg.addEventListener('dragover', function (e) { e.preventDefault(); });
    dlg.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; e.preventDefault(); if (f) chatPick(f); });
    dlg.addEventListener('close', function () { dlg.remove(); chatRooms(); });
    document.body.appendChild(dlg); dlg.showModal(); dlg.focus(); chat.stamp = ''; pushLine(); chatLoad(true);
  }
  function chatTabs() {
    var el = document.getElementById('chat-rooms'); if (!el) return; el.textContent = '';
    el.hidden = chat.rooms.length < 2;
    chat.rooms.forEach(function (r) { el.appendChild(h('button', { class: 'chattab' + (r.room === chat.room ? ' on' : ''), type: 'button', 'data-room': r.room, 'aria-pressed': String(r.room === chat.room), text: chatLabel(r.room) + (r.unread && r.room !== chat.room ? ' (' + r.unread + ')' : ''), onclick: function () { chat.room = r.room; chat.stamp = ''; chat.sel = null; chat.file = null; chatPending(); var log = document.getElementById('chat-log'); if (log) log.textContent = ''; chatLoad(true); } })); });
    var cur = chat.rooms.filter(function (r) { return r.room === chat.room; })[0]; var m = document.getElementById('chat-members'); if (m && cur) m.textContent = (cur.members || []).join(', ');
    var t = document.getElementById('chat-title'); if (t && cur) t.textContent = chatLabel(cur.room) + ' team';
  }
  function chatReact(room, id, emoji) { api('POST', '/ui/api/chat/' + room + '/react', { id: id, emoji: emoji }).then(function () { chat.sel = null; return chatLoad(false); }).catch(function () {}); }
  function chatWhen(iso) { var d = localDate(iso); return (d === localDate(new Date().toISOString()) ? '' : d + ' ') + fmt12(iso); }
  // one tick = sent, two = reached everyone, two blue = everyone read it
  function chatTicks(rc) {
    var read = rc.length > 0 && rc.every(function (r) { return r.seen; }); var got = read || (rc.length > 0 && rc.every(function (r) { return r.delivered || r.seen; }));
    return h('span', { class: 'chatticks' + (read ? ' read' : ''), title: read ? 'Read by everyone' : got ? 'Delivered to everyone' : 'Sent', 'aria-label': read ? 'Read' : got ? 'Delivered' : 'Sent', text: got ? '✓✓' : '✓' });
  }
  // some but not all have read it: say how many, so one tick is not taken for "nobody"
  function chatSeen(rc) { var n = rc.filter(function (r) { return r.seen; }).length; return n && n < rc.length ? h('span', { class: 'chatseen', text: 'Seen ' + n + '/' + rc.length }) : null; }
  function chatInfo(rc) {
    return h('div', { class: 'chatinfo' }, rc.map(function (r) {
      return h('div', null, h('strong', { text: r.name }), h('span', { text: r.seen ? 'Read' + (r.read ? ' ' + chatWhen(r.read) : '') + (r.delivered && r.delivered !== r.read ? ' · delivered ' + chatWhen(r.delivered) : '') : r.delivered ? 'Delivered ' + chatWhen(r.delivered) : 'Not delivered yet' }));
    }));
  }
  function chatColor(n) { var x = 0; for (var i = 0; i < n.length; i++) x = (x * 31 + n.charCodeAt(i)) % 360; return 'hsl(' + x + ', 65%, var(--chat-name))'; }
  function chatBubble(room, i, first) {
    var rc = i.receipts || [];
    var more = h('div', { class: 'chatmore' },
      h('div', { class: 'chatreactbar' }, CHAT_REACT.map(function (e) { return h('button', { type: 'button', class: 'chatemo', text: e, onclick: function () { chatReact(room, i.id, e); } }); })),
      i.body ? h('button', { type: 'button', class: 'chatmini', text: 'Copy', onclick: function (ev) { var b = ev.target; navigator.clipboard.writeText(i.body).then(function () { b.textContent = 'Copied'; }, function () { window.prompt('Copy this:', i.body); }); } }) : null,
      i.mine && rc.length ? chatInfo(rc) : null);
    more.hidden = chat.sel !== i.id;
    var who = null; if (!i.mine && first) { who = h('small', { class: 'chatwho', text: i.name }); who.style.color = chatColor(i.name || ''); }
    var bubble = h('div', { class: 'chatmsg' + (i.mine ? ' mine' : '') + (first ? ' first' : ''), tabindex: '0' },
      who,
      i.file ? chatAttachment(room, i.file) : null,
      i.body ? h('span', { class: 'chattext', text: i.body }) : null,
      h('span', { class: 'chatmeta' }, h('span', { text: fmt12(i.at) }), i.mine ? chatTicks(rc) : null, i.mine ? chatSeen(rc) : null),
      (i.reactions || []).length ? h('div', { class: 'chatfoot' }, i.reactions.map(function (r) { return h('button', { type: 'button', class: 'chatchip' + (r.mine ? ' mine' : ''), title: (r.names || []).join(', '), text: r.emoji + ' ' + r.n, onclick: function () { chatReact(room, i.id, r.emoji); } }); })) : null,
      more);
    function toggle(e) {   // a tap on the message opens react, copy and who read it
      if (e.target.closest('button, a, img') || String(window.getSelection ? window.getSelection() : '') !== '') return;
      var open = more.hidden; var log = document.getElementById('chat-log'); if (log) log.querySelectorAll('.chatmore').forEach(function (m) { m.hidden = true; });
      more.hidden = !open; chat.sel = open ? i.id : null; if (open && more.scrollIntoView) more.scrollIntoView({ block: 'nearest' });
    }
    bubble.addEventListener('click', toggle);
    bubble.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target === bubble) toggle(e); });
    return bubble;
  }
  function chatDay(d) { var t = localDate(new Date().toISOString()), y = localDate(new Date(Date.now() - 86400000).toISOString()); return d === t ? 'Today' : d === y ? 'Yesterday' : d; }
  function chatLoad(toEnd) {
    chatTabs(); var room = chat.room;
    return api('GET', '/ui/api/chat/' + room).then(function (x) {
      var log = document.getElementById('chat-log'); if (!log || room !== chat.room) return;
      var items = x.items || []; var stamp = room + ':' + items.map(function (i) { return i.id + JSON.stringify(i.reactions || []) + JSON.stringify(i.receipts || []); }).join('|');
      chat.rooms.forEach(function (r) { if (r.room === room) r.unread = 0; }); chat.total = chatUnread(); chatButton(); chatTabs();
      if (stamp === chat.stamp) return;
      if (!toEnd && window.getSelection && String(window.getSelection()) !== '' && log.contains(window.getSelection().anchorNode)) return;   // text being selected to copy stays selected
      var low = log.scrollHeight - log.scrollTop - log.clientHeight < 60; var was = log.scrollTop; chat.toEnd = toEnd || low; chat.stamp = stamp; log.textContent = '';
      if (!items.length) log.appendChild(h('p', { class: 'chatday', text: 'No messages yet.' }));
      var day = '', last = '';
      items.forEach(function (i) {
        var d = localDate(i.at); if (d !== day) { log.appendChild(h('p', { class: 'chatday', text: chatDay(d) })); day = d; last = ''; }
        var who = i.mine ? '*' : i.name; log.appendChild(chatBubble(room, i, who !== last)); last = who;
      });
      log.scrollTop = chat.toEnd ? log.scrollHeight : was;
    }).catch(function () {});
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'CORE_OPEN_CHAT' && /^(RGOS|RGAB)$/.test(e.data.room)) { chat.room = e.data.room; var d = document.getElementById('chat-dialog'); if (d) { chat.stamp = ''; chatLoad(true); } else chatRooms().then(chatOpen); } });
  setInterval(function () {
    if (!state.user) { if (document.getElementById('chat-btn') || document.getElementById('chat-dialog')) { chat.rooms = []; chatButton(); } chat.who = null; return; }
    if (document.visibilityState !== 'visible' || chat.busy) return;
    var open = !!document.getElementById('chat-dialog'); var now = Date.now();
    if (chat.who === state.user && now - (chat.at || 0) < (open ? 5000 : 20000)) return;
    if (chat.who !== state.user) pushSync();
    chat.who = state.user; chat.at = now; chat.busy = true;
    (open ? chatRooms().then(function () { return chatLoad(false); }) : chatRooms()).then(function () { chat.busy = false; }, function () { chat.busy = false; });
  }, 2000);

})();
