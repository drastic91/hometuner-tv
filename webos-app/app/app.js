var $ = function (id) { return document.getElementById(id); };
var video = $('video');
var SLOT = 30 * 60000, SPAN = 4 * SLOT, ROWS = 6;
var TABS = ['All', 'Favorites', 'Antenna', 'Philo', 'HD', 'News', 'Sports', 'Movies']
  .filter(function (t) { return PHILO_URL || (t !== 'Philo' && t !== 'Antenna'); });
var CATEGORY = { News: /^news/i, Sports: /^sport/i, Movies: /^movie/i };   // labels used in the guide files
var philo = [], philoEpg = {}, philoNote = PHILO_URL ? 'Loading Philo listings' : '';
var channels = SAVED_LINEUP, epg = {}, guideNote = 'Loading show listings';
var favorites = load('favorites', []);
var hidden = load('hidden', []), reminders = load('reminders', []);
var upDown = load('updown', 'flip'), startAt = load('start', 'home');
var panel = null, popup = null;
var current = load('current', ''), last = load('last', null);
var tab = 0, row = 0, top_ = 0, area = 'grid';   // area: grid or tabs
var onStation = false, cursor = 0, windowStart = 0;
var hideTimer, tuneTimer, status = '';

function load(k, d) { try { var v = JSON.parse(localStorage.getItem('hometuner-' + k)); return v === null ? d : v; } catch (e) { return d; } }
function save(k, v) { try { localStorage.setItem('hometuner-' + k, JSON.stringify(v)); } catch (e) {} }
function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function time(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function every() { return channels.concat(philo); }
function listing(n) { return epg[n] || philoEpg[n] || []; }
function isPhilo(n) { return String(n).indexOf('p:') === 0; }
function numberOf(c) { return isPhilo(c.GuideNumber) ? 'Philo' : c.GuideNumber; }
function find(n) { return every().filter(function (c) { return c.GuideNumber === n; })[0]; }
function list() {
  var now = Date.now();
  return visible().filter(function (c) {
    var name = TABS[tab];
    if (name === 'All') return true;
    if (name === 'Favorites') return favorites.indexOf(c.GuideNumber) >= 0;
    if (name === 'Antenna') return !c.philo;
    if (name === 'Philo') return !!c.philo;
    if (name === 'HD') return c.HD;
    var p = showAt(c.GuideNumber, now);      // category tabs: what is on right now
    return p && CATEGORY[name].test(p.category || '');
  });
}
function visible() { return every().filter(function (c) { return hidden.indexOf(c.GuideNumber) < 0; }); }
function nameOf(c) { return CHANNEL_NAMES[c.GuideNumber] || c.GuideName || ''; }
function percent(p) { return p ? Math.max(0, Math.min(100, (Date.now() - p.s) / (p.e - p.s) * 100)) : 0; }
function setBar(id, p) { $(id).style.visibility = p ? 'visible' : 'hidden'; $(id).firstChild.style.width = percent(p) + '%'; }
function atFullScreen() { return $('guide').hidden && $('home').hidden && !panel; }
function showAt(n, t) {
  return listing(n).filter(function (p) { return p.s <= t && p.e > t; })[0] || null;
}
function nextAfter(n, t) {
  return listing(n).filter(function (p) { return p.s > t; })[0] || null;
}

/* ---------- playback ---------- */
function stop() {
  video.pause();
  while (video.firstChild) video.removeChild(video.firstChild);
  video.removeAttribute('src');
  video.load();
}
function play() {
  stop();
  var source = el('source');
  source.src = 'http://' + HDHR + ':5004/auto/v' + current;
  source.type = 'video/mp2t';
  source.onerror = function () { setStatus('Could not play this channel'); };
  video.appendChild(source);
  video.load();
  var p = video.play();
  if (p) p.catch(function () {});
}
function tune(n) {
  if (isPhilo(n)) return openPhilo(n);
  if (!find(n)) return;
  if (n !== current) { last = current; save('last', last); current = n; save('current', n); }
  clearTimeout(tuneTimer);
  status = 'Loading';
  tuneTimer = setTimeout(play, 300);   // lets you press Up/Down quickly
  rememberSoon();
  if (atFullScreen()) showInfo();
}
// A channel counts as "recent" after 10 seconds, so surfing past it does not add it.
var recent = load('recent', []), recentTimer;
function rememberSoon() {
  clearTimeout(recentTimer);
  var n = current;
  recentTimer = setTimeout(function () {
    recent = [n].concat(recent.filter(function (x) { return x !== n; })).slice(0, 5);
    save('recent', recent);
  }, 10000);
}
function step(d) {
  var all = antenna(), i = all.indexOf(find(current));
  if (!all.length) return;
  if (i < 0) i = d > 0 ? -1 : 0;
  tune(all[(i + d + all.length) % all.length].GuideNumber);
}
function setStatus(s) { status = s; if (atFullScreen()) showInfo(); }
video.addEventListener('playing', function () { setStatus('Playing'); });
video.addEventListener('error', function () { if (video.error) setStatus('Playback error ' + video.error.code); });

/* ---------- Philo ---------- */
function antenna() { return visible().filter(function (c) { return !c.philo; }); }
var toastTimer, bridge;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { $('toast').hidden = true; }, 6000);
}
// Opens the Philo app. There is no known way to ask it for a particular channel.
function openPhilo(n) {
  var c = find(n), name = c ? nameOf(c) : 'the channel';
  toast('Opening Philo. Pick ' + name + ' there.');
  if (typeof PalmServiceBridge === 'undefined') return toast('Philo can only be opened on the TV.');
  bridge = new PalmServiceBridge();
  bridge.onservicecallback = function (msg) {
    var r = {};
    try { r = JSON.parse(msg); } catch (e) {}
    if (!r.returnValue) toast('Could not open Philo: ' + (r.errorText || 'the TV refused'));
  };
  bridge.call('luna://com.webos.applicationManager/launch', JSON.stringify({ id: PHILO_APP }));
}

/* ---------- info box ---------- */
function showInfo() {
  var c = find(current) || {}, now = Date.now(), p = showAt(current, now), n = nextAfter(current, now);
  $('iChannel').textContent = current + '  ' + nameOf(c) + '   ' + time(now);
  $('iTitle').textContent = p ? p.title : 'No listing';
  $('iNext').textContent = n ? 'Next at ' + time(n.s) + ': ' + n.title : '';
  $('iStatus').textContent = status === 'Playing' ? '' : status;
  setBar('iBar', p);
  $('info').hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(function () { if (status === 'Playing') $('info').hidden = true; }, 5000);
}

/* ---------- guide ---------- */
var guideFromHome = false;
function openGuide() {
  guideFromHome = !$('home').hidden;
  $('home').hidden = true;
  windowStart = Math.floor(Date.now() / SLOT) * SLOT;
  cursor = Date.now();
  area = 'grid'; onStation = false;
  row = Math.max(0, list().indexOf(find(current)));
  $('info').hidden = true; $('guide').hidden = false;
  document.body.className = 'windowed';
  drawGuide();
}
function closeGuide() { fullScreen(); }
function fullScreen() {
  $('guide').hidden = true; $('home').hidden = true; document.body.className = '';
  showInfo();
}
function drawGuide() {
  var rows = list(), now = Date.now();
  row = Math.max(0, Math.min(row, rows.length - 1));
  if (row < top_) top_ = row;
  if (row >= top_ + ROWS) top_ = row - ROWS + 1;
  top_ = Math.max(0, Math.min(top_, rows.length - ROWS));

  $('clock').textContent = time(now);
  $('tabs').textContent = '';
  $('tabs').style.display = 'flex';
  $('tabs').style.gap = '8px';
  TABS.forEach(function (name, i) {
    var b = el('div', 'tab' + (i === tab ? ' on' : '') + (area === 'tabs' && i === tab ? ' focus' : ''), name);
    b.onclick = function () { tab = i; row = 0; area = 'grid'; onStation = false; drawGuide(); };
    $('tabs').appendChild(b);
  });

  var grid = $('grid'); grid.textContent = '';
  var head = el('div', 'row head'); head.appendChild(el('div', 'station', ''));
  var times = el('div', 'track');
  for (var i = 0; i < 4; i++) {
    var h = el('span', '', time(windowStart + i * SLOT));
    h.style.cssText = 'position:absolute;left:' + (i * 25) + '%';
    times.appendChild(h);
  }
  head.appendChild(times); grid.appendChild(head);

  rows.slice(top_, top_ + ROWS).forEach(function (c, k) {
    var index = top_ + k, selected = area === 'grid' && index === row, n = c.GuideNumber;
    var line = el('div', 'row');
    var st = el('div', 'station' + (selected && onStation ? ' focus' : ''));
    st.appendChild(el('b', isPhilo(n) ? 'ph' : '', numberOf(c)));
    st.appendChild(el('span', '', (favorites.indexOf(n) >= 0 ? '★ ' : '') + nameOf(c)));
    st.onclick = function () { row = index; onStation = true; toggleFavorite(n); };
    line.appendChild(st);
    var track = el('div', 'track'), end = windowStart + SPAN;
    var shows = listing(n).filter(function (p) { return p.e > windowStart && p.s < end; });
    if (!shows.length) shows = [{ s: windowStart, e: end, title: 'No listing' }];
    shows.forEach(function (p) {
      var a = Math.max(p.s, windowStart), b = Math.min(p.e, end);
      var focused = selected && !onStation && p.s <= cursor && p.e > cursor;
      var cell = el('div', 'show' + (focused ? ' focus' : ''));
      cell.appendChild(el('div', 't', p.title));
      if (p.title !== 'No listing') cell.appendChild(el('div', 's', (hasReminder(n, p.s) ? '\u25cf Reminder  \u00b7  ' : '') + time(p.s) + ' \u2013 ' + time(p.e) + (p.subtitle ? '  \u00b7  ' + p.subtitle : '')));
      // Pointing at a show updates the details panel without redrawing the grid.
      cell.onmousemove = function () {
        if (cell.classList.contains('focus')) return;
        var old = grid.querySelector('.focus'); if (old) old.classList.remove('focus');
        cell.classList.add('focus');
        row = index; area = 'grid'; onStation = false; cursor = Math.max(p.s, windowStart);
        showDetail();
      };
      cell.style.left = ((a - windowStart) / SPAN * 100) + '%';
      cell.style.width = 'calc(' + ((b - a) / SPAN * 100) + '% - 6px)';
      cell.onclick = function () {
        row = index;
        if (p.s > Date.now() && p.title !== 'No listing') { toggleReminder(n, p); return drawGuide(); }
        if (isPhilo(n)) return openPhilo(n);
        closeGuide(); tune(n);
      };
      track.appendChild(cell);
    });
    line.appendChild(track); grid.appendChild(line);
  });

  showDetail();
  $('foot').textContent = 'OK: watch, or set a reminder for a later show  ·  OK on a channel name: favorite  ·  Back: ' + (guideFromHome ? 'home' : 'full screen') +
    (guideNote ? '  ·  ' + guideNote : '') + (philoNote ? '  ·  ' + philoNote : '');
}
function showDetail() {
  var now = Date.now(), sel = list()[row];
  var p = sel ? showAt(sel.GuideNumber, cursor) : null;
  $('dMeta').textContent = sel ? numberOf(sel) + '  ' + nameOf(sel) + (p ? '  ·  ' + time(p.s) + ' – ' + time(p.e) : '') : '';
  $('dTitle').textContent = sel ? (p ? p.title : 'No listing') : (tab === 1 ? 'No favorites yet' : 'Nothing in ' + TABS[tab] + ' right now');
  $('dDesc').textContent = p ? [p.subtitle, p.description].filter(Boolean).join(' — ')
    : (sel ? (isPhilo(sel.GuideNumber) ? philoNote : guideNote) : (tab === 1 ? 'In the All tab, press Left to reach the channel name, then OK.' : (TABS[tab] === 'Philo' ? philoNote : 'Pick another tab above.')));
  setBar('dBar', p && p.s <= now ? p : null);
}
function toggleFavorite(n) {
  var i = favorites.indexOf(n);
  if (i >= 0) favorites.splice(i, 1); else favorites.push(n);
  save('favorites', favorites);
  drawGuide();
}
function guideKey(k) {
  var rows = list(), sel = rows[row];
  if (k === 461) return guideFromHome ? openHome() : closeGuide();
  if (area === 'tabs') {
    if (k === 37) { tab = Math.max(0, tab - 1); row = 0; }
    if (k === 39) { tab = Math.min(TABS.length - 1, tab + 1); row = 0; }
    if ((k === 40 || k === 13) && list().length) { area = 'grid'; onStation = false; }
    return drawGuide();
  }
  if (k === 38) { if (row === 0) area = 'tabs'; else row--; }
  else if (k === 40) row++;
  else if (k === 33) row -= ROWS;
  else if (k === 34) row += ROWS;
  else if (k === 13 && sel) {
    if (onStation) return toggleFavorite(sel.GuideNumber);
    var later = showAt(sel.GuideNumber, cursor);
    if (later && later.s > Date.now()) { toggleReminder(sel.GuideNumber, later); return drawGuide(); }
    if (isPhilo(sel.GuideNumber)) return openPhilo(sel.GuideNumber);
    closeGuide(); return tune(sel.GuideNumber);
  } else if (k === 39 && sel) {
    if (onStation) onStation = false;
    else {
      var p = showAt(sel.GuideNumber, cursor);
      cursor = p ? p.e : cursor + SLOT;
      while (cursor >= windowStart + SPAN) windowStart += SLOT;
    }
  } else if (k === 37 && sel && !onStation) {
    var q = showAt(sel.GuideNumber, cursor);
    var t = (q ? q.s : cursor) - 1;
    var floor = Math.floor(Date.now() / SLOT) * SLOT;
    if (t < floor) onStation = true;
    else { cursor = t; while (cursor < windowStart) windowStart -= SLOT; }
  }
  drawGuide();
}

/* ---------- home ---------- */
var CARDS = 5, homeRow = 0, homeCol = [0, 0, 0], homeStart = [0, 0, 0];
function homeRows() {
  var recents = recent.map(find).filter(function (c) { return c && hidden.indexOf(c.GuideNumber) < 0; });
  if (!recents.length) recents = [find(current)];
  var favs = visible().filter(function (c) { return favorites.indexOf(c.GuideNumber) >= 0; });
  return [
    { title: '', items: ['Watch full screen', 'Guide', 'Search', 'Reminders', 'Tuners', 'Settings'] },
    { title: 'Recent channels', items: recents },
    { title: favs.length ? 'On now: your favorites' : 'On now', items: favs.length ? favs : visible() }
  ];
}
function openHome() {
  $('guide').hidden = true; $('info').hidden = true; $('home').hidden = false;
  document.body.className = 'windowed';
  homeRow = 0; homeCol = [0, 0, 0]; homeStart = [0, 0, 0];
  drawHome();
}
function drawHome() {
  var rows = homeRows(), now = Date.now();
  homeCol[homeRow] = Math.max(0, Math.min(homeCol[homeRow], rows[homeRow].items.length - 1));
  var top = $('homeTop'); top.textContent = '';
  var logo = el('div'); logo.id = 'logo'; logo.appendChild(document.createTextNode('HomeTuner '));
  logo.appendChild(el('b', '', 'TV')); top.appendChild(logo);
  rows[0].items.forEach(function (label, i) {
    var b = el('div', 'tab' + (homeRow === 0 && homeCol[0] === i ? ' on focus' : ''), label);
    b.onclick = function () { homeRow = 0; homeCol[0] = i; activateHome(); };
    top.appendChild(b);
  });
  var clock = el('div', '', time(now)); clock.style.cssText = 'margin-left:auto;font-size:32px'; top.appendChild(clock);

  var shelves = $('shelves'); shelves.textContent = '';
  [1, 2].forEach(function (r) {
    var items = rows[r].items, col = Math.min(homeCol[r], items.length - 1);
    if (col < homeStart[r]) homeStart[r] = col;
    if (col >= homeStart[r] + CARDS) homeStart[r] = col - CARDS + 1;
    var shelf = el('div', 'shelf'); shelf.appendChild(el('h2', '', rows[r].title));
    var line = el('div', 'cards');
    items.slice(homeStart[r], homeStart[r] + CARDS).forEach(function (c, k) {
      var i = homeStart[r] + k, p = showAt(c.GuideNumber, now);
      var card = el('div', 'card' + (homeRow === r && col === i ? ' focus' : ''));
      card.appendChild(el('div', 'ch', channelText(c)));
      card.appendChild(el('div', 'ti', p ? p.title : 'No listing'));
      if (p) {
        var bar = el('div', 'bar'), fill = el('i'); fill.style.width = percent(p) + '%';
        bar.appendChild(fill); card.appendChild(bar);
        card.appendChild(el('div', 'left', Math.max(1, Math.round((p.e - now) / 60000)) + ' min left'));
      }
      card.onmousemove = function () {
        if (homeRow === r && homeCol[r] === i) return;
        homeRow = r; homeCol[r] = i; drawHome();
      };
      card.onclick = function () { homeRow = r; homeCol[r] = i; activateHome(); };
      line.appendChild(card);
    });
    shelf.appendChild(line); shelves.appendChild(shelf);
  });

  // Details follow the highlighted card; otherwise they describe what is playing.
  var c = homeRow ? rows[homeRow].items[homeCol[homeRow]] : find(current);
  var p = showAt(c.GuideNumber, now), next = nextAfter(c.GuideNumber, now);
  $('hMeta').textContent = channelText(c) + (p ? '  \u00b7  ' + time(p.s) + ' \u2013 ' + time(p.e) : '');
  $('hTitle').textContent = p ? p.title : 'No listing';
  setBar('hBar', p);
  $('hDesc').textContent = p ? [p.subtitle, p.description].filter(Boolean).join(' \u2014 ') : guideNote;
  $('hNext').textContent = next ? 'Next at ' + time(next.s) + ': ' + next.title : '';
}
function activateHome() {
  if (homeRow === 0) return [fullScreen, openGuide, openSearch, openReminders, openTuners, openSettings][homeCol[0]]();
  var c = homeRows()[homeRow].items[homeCol[homeRow]];
  if (c.philo) return openPhilo(c.GuideNumber);
  fullScreen();
  tune(c.GuideNumber);
}
function homeKey(k) {
  var rows = homeRows();
  if (k === 461) { stop(); return window.close(); }
  if (k === 13) return activateHome();
  if (k === 38) homeRow = Math.max(0, homeRow - 1);
  if (k === 40) homeRow = Math.min(rows.length - 1, homeRow + 1);
  if (k === 37) homeCol[homeRow] = Math.max(0, homeCol[homeRow] - 1);
  if (k === 39) homeCol[homeRow] = Math.min(rows[homeRow].items.length - 1, homeCol[homeRow] + 1);
  drawHome();
}

/* ---------- lists: channel list, search, reminders, settings ---------- */
// A panel is a title plus rows. build() returns the rows: {main, sub, ok}.
function openPanel(options) {
  panel = options;
  panel.index = options.index || 0;
  panel.first = 0;
  $('info').hidden = true;
  $('panel').hidden = false;
  $('panel').className = options.side ? 'side' : '';
  $('pTitle').textContent = options.title;
  $('pHint').textContent = options.hint;
  $('pSearch').hidden = !options.search;
  drawPanel();
}
function closePanel() {
  $('pSearch').blur();
  panel = null;
  $('panel').hidden = true;
  if (!$('home').hidden) drawHome(); else if (!$('guide').hidden) drawGuide();
}
function drawPanel() {
  var items = panel.build(), size = panel.search ? 8 : 9;
  panel.items = items;
  panel.index = Math.max(0, Math.min(panel.index, items.length - 1));
  if (panel.index < panel.first) panel.first = panel.index;
  if (panel.index >= panel.first + size) panel.first = panel.index - size + 1;
  var box = $('pList'); box.textContent = '';
  items.slice(panel.first, panel.first + size).forEach(function (item, k) {
    var i = panel.first + k;
    var line = el('div', 'item' + (i === panel.index && document.activeElement !== $('pSearch') ? ' focus' : ''));
    line.appendChild(el('div', 'm', item.main));
    line.appendChild(el('div', 'u', item.sub || ''));
    line.onmousemove = function () { if (panel.index !== i) { panel.index = i; drawPanel(); } };
    line.onclick = function () { panel.index = i; choose(); };
    box.appendChild(line);
  });
  if (!items.length) box.appendChild(el('div', 'empty', panel.empty || ''));
}
function choose() {
  var item = panel.items[panel.index];
  if (item && item.ok) item.ok();
}
function panelKey(k, e) {
  if (k === 461) return panel.back ? panel.back() : closePanel();
  if (document.activeElement === $('pSearch')) {
    if (k === 40 || k === 13) { e.preventDefault(); $('pSearch').blur(); panel.index = 0; drawPanel(); }
    return;
  }
  if (k === 38) {
    if (panel.search && panel.index === 0) $('pSearch').focus(); else panel.index--;
  } else if (k === 40) panel.index++;
  else if (k === 33) panel.index -= 8;
  else if (k === 34) panel.index += 8;
  else if (k === 13) { e.preventDefault(); return choose(); }
  drawPanel();
}
function watch(n) { if (isPhilo(n)) return openPhilo(n); closePanel(); fullScreen(); tune(n); }
function nowTitle(n) { var p = showAt(n, Date.now()); return p ? p.title : 'No listing'; }
function channelText(c) { return numberOf(c) + '  ' + nameOf(c); }

function openChannelList() {
  openPanel({
    title: 'Channels', hint: 'OK: watch  \u00b7  Back: close', side: true,
    index: Math.max(0, antenna().indexOf(find(current))),
    build: function () {
      return antenna().map(function (c) {
        return { main: channelText(c), sub: nowTitle(c.GuideNumber), ok: function () { watch(c.GuideNumber); } };
      });
    }
  });
}
function dayTime(t) {
  var d = new Date(t);
  return (d.toDateString() === new Date().toDateString() ? 'Today ' : d.toLocaleDateString([], { weekday: 'short' }) + ' ') + time(t);
}
function results() {
  var q = $('pSearch').value.trim().toLowerCase(), now = Date.now(), found = [], shows = [];
  if (q.length < 2 && !/^[0-9]/.test(q)) return [];
  visible().forEach(function (c) {
    var n = c.GuideNumber;
    if ((!c.philo && n.indexOf(q) === 0) || nameOf(c).toLowerCase().indexOf(q) >= 0 || c.GuideName.toLowerCase().indexOf(q) >= 0) {
      found.push({ main: channelText(c), sub: 'Channel  \u00b7  Now: ' + nowTitle(n), ok: function () { watch(n); } });
    }
    listing(n).forEach(function (p) {
      if (p.e > now && p.title.toLowerCase().indexOf(q) >= 0) shows.push({ n: n, c: c, p: p });
    });
  });
  shows.sort(function (x, y) { return x.p.s - y.p.s; });
  return found.concat(shows.slice(0, 60).map(function (r) {
    var live = r.p.s <= Date.now();
    return {
      main: r.p.title,
      sub: (live ? 'On now' : dayTime(r.p.s)) + '  \u00b7  ' + channelText(r.c) +
        (hasReminder(r.n, r.p.s) ? '  \u00b7  \u25cf Reminder set' : ''),
      ok: function () { if (live) watch(r.n); else { toggleReminder(r.n, r.p); drawPanel(); } }
    };
  }));
}
function openSearch() {
  $('pSearch').value = '';
  openPanel({
    title: 'Search', search: true, build: results,
    empty: 'Type a show or channel name.',
    hint: 'OK: watch, or set a reminder for a later show  \u00b7  Up from the top result: edit search  \u00b7  Back: close'
  });
  $('pSearch').focus();
}
$('pSearch').addEventListener('input', function () { panel.index = 0; panel.first = 0; drawPanel(); });

/* ---------- reminders ---------- */
function hasReminder(n, s) { return reminders.some(function (r) { return r.n === n && r.s === s; }); }
function toggleReminder(n, p) {
  if (hasReminder(n, p.s)) reminders = reminders.filter(function (r) { return !(r.n === n && r.s === p.s); });
  else reminders.push({ n: n, s: p.s, title: p.title });
  reminders.sort(function (x, y) { return x.s - y.s; });
  save('reminders', reminders);
}
function openReminders() {
  openPanel({
    title: 'Reminders', hint: 'OK: remove  \u00b7  Back: close  \u00b7  Reminders appear only while HomeTuner TV is open',
    empty: 'No reminders. In the guide, press OK on a show that has not started.',
    build: function () {
      return reminders.map(function (r) {
        var c = find(r.n) || { GuideNumber: r.n };
        return { main: r.title, sub: dayTime(r.s) + '  \u00b7  ' + channelText(c),
          ok: function () { toggleReminder(r.n, r); drawPanel(); } };
      });
    }
  });
}
function checkReminders() {
  var now = Date.now();
  var keep = reminders.filter(function (r) { return r.s > now - 5 * 60000; });
  if (!popup && keep.length && keep[0].s - now <= 60000) {
    popup = keep.shift();
    var c = find(popup.n) || { GuideNumber: popup.n };
    $('popTitle').textContent = popup.title;
    $('popMeta').textContent = time(popup.s) + '  \u00b7  ' + channelText(c);
    $('popup').hidden = false;
  }
  if (keep.length !== reminders.length) { reminders = keep; save('reminders', reminders); }
}
function closePopup(go) {
  var r = popup;
  if (go) closeTuners();
  popup = null;
  $('popup').hidden = true;
  if (go) { if (isPhilo(r.n)) return openPhilo(r.n); if (panel) closePanel(); fullScreen(); tune(r.n); }
}
$('popWatch').onclick = function () { closePopup(true); };
$('popDismiss').onclick = function () { closePopup(false); };

/* ---------- tuners and signal ---------- */
var TUNER_EVERY = 2000, tunerData = null, tunerPick = null, tunerHistory = {};
var tunerTimer, tunerRequest = null, tunerError = '';

function openTuners() {
  tunerData = null; tunerPick = null; tunerHistory = {}; tunerError = '';
  $('tuners').hidden = false;
  drawTuners();
  pollTuners();
}
function closeTuners() {
  stopTunerPolling();
  $('tuners').hidden = true;
}
function stopTunerPolling() {
  clearTimeout(tunerTimer);
  if (tunerRequest) { var x = tunerRequest; tunerRequest = null; x.abort(); }
}
// One request at a time; the next one is scheduled when this one ends.
function pollTuners() {
  stopTunerPolling();
  var x = tunerRequest = new XMLHttpRequest();
  function done(data) {
    if (tunerRequest !== x) return;
    tunerRequest = null;
    if (data) readTuners(data);
    else tunerError = 'Could not read the tuner at ' + HDHR;
    drawTuners();
    tunerTimer = setTimeout(pollTuners, TUNER_EVERY);
  }
  x.open('GET', 'http://' + HDHR + '/status.json?t=' + Date.now()); x.timeout = 4000;
  x.onload = function () {
    var data = null;
    try { data = JSON.parse(x.responseText); } catch (e) {}
    done(x.status === 200 && Array.isArray(data) ? data : null);
  };
  x.onerror = x.ontimeout = function () { done(null); };
  x.send();
}
function inUse(t) { return !!(t.VctNumber || t.Frequency); }
function readTuners(data) {
  var now = Date.now();
  tunerData = data; tunerError = '';
  data.forEach(function (t, i) {
    var h = tunerHistory[i];
    var id = t.VctNumber || t.Frequency;
    if (!inUse(t)) { delete tunerHistory[i]; return; }
    if (!h || h.id !== id) h = tunerHistory[i] = { id: id, points: [] };
    if (typeof t.SignalQualityPercent === 'number') h.points.push({ at: now, v: t.SignalQualityPercent });
    h.points = h.points.filter(function (p) { return now - p.at <= 60000; });
  });
  if (tunerPick === null) {
    var mine = myTuner(), busy = data.map(inUse).indexOf(true);
    if (mine >= 0) tunerPick = mine; else if (busy >= 0) tunerPick = busy;
  }
}
// The tuner sending this TV's current channel.
function myTuner() {
  var found = -1;
  (tunerData || []).forEach(function (t, i) { if (t.TargetIP === TV_IP && t.VctNumber === current) found = i; });
  return found;
}
function tunerChannel(t) {
  var c = find(t.VctNumber);
  return (c && nameOf(c)) || t.VctName || '';
}
function percentText(v) { return typeof v === 'number' ? v + '%' : '\u2013'; }
function meter(label, v) {
  var box = el('div', 'meter'), line = el('div', 'ml');
  line.appendChild(el('span', '', label)); line.appendChild(el('b', '', percentText(v)));
  var bar = el('div', 'mb'), fill = el('i'); fill.style.width = (v || 0) + '%';
  bar.appendChild(fill); box.appendChild(line); box.appendChild(bar);
  return box;
}
function signalWord(t) {
  var q = t.SignalQualityPercent, s = t.SymbolQualityPercent;
  if (typeof q !== 'number' || typeof s !== 'number') return 'Not reported';
  if (s >= 99 && q >= 70) return 'Good';
  return s >= 90 && q >= 50 ? 'Fair' : 'Weak';
}
function drawTuners() {
  var data = tunerData || [], busy = data.filter(inUse).length, mine = myTuner();
  $('tSum').textContent = tunerError || (tunerData ? busy + ' of ' + data.length + ' tuners in use' : 'Reading the tuner\u2026');
  $('tClock').textContent = time(Date.now());
  var cards = $('tCards'); cards.textContent = '';
  data.forEach(function (t, i) {
    var on = inUse(t), card = el('div', 'tc' + (on ? ' busy' : '') + (i === tunerPick ? ' focus' : ''));
    var head = el('div', 'th'); head.appendChild(el('span', '', 'TUNER ' + (i + 1)));
    head.appendChild(el('span', on ? 'use' : '', on ? 'IN USE' : 'FREE')); card.appendChild(head);
    card.appendChild(el('div', 'tn', on ? t.VctNumber || 'Tuning' : 'Idle'));
    card.appendChild(el('div', 'tm', on ? tunerChannel(t) : 'Ready to use'));
    if (on) {
      card.appendChild(el('div', 'tw', DEVICE_NAMES[t.TargetIP] || t.TargetIP || ''));
      card.appendChild(meter('Quality', t.SignalQualityPercent));
    }
    card.onclick = function () { tunerPick = i; drawTuners(); };
    cards.appendChild(card);
  });
  drawSignal(data[tunerPick], mine);
}
function drawSignal(t, mine) {
  var box = $('tNow'); box.textContent = '';
  if (!t || !inUse(t)) {
    box.appendChild(el('div', 'tk', tunerPick === null ? 'SIGNAL' : 'TUNER ' + (tunerPick + 1)));
    box.appendChild(el('div', 'tt', tunerData ? 'Not in use' : '\u2013'));
    drawGraph([]);
    return;
  }
  box.appendChild(el('div', 'tk', tunerPick === mine ? 'NOW WATCHING' : 'TUNER ' + (tunerPick + 1)));
  box.appendChild(el('div', 'tt', (t.VctNumber || '') + '  ' + tunerChannel(t)));
  box.appendChild(el('div', 'ts', 'Signal: ' + signalWord(t)));
  box.appendChild(meter('Signal strength', t.SignalStrengthPercent));
  box.appendChild(meter('Signal quality', t.SignalQualityPercent));
  box.appendChild(meter('Symbol quality', t.SymbolQualityPercent));
  box.appendChild(el('div', 'tf', 'Tuner ' + (tunerPick + 1) + (t.Frequency ? '  \u00b7  ' + t.Frequency / 1e6 + ' MHz' : '')));
  drawGraph((tunerHistory[tunerPick] || { points: [] }).points);
}
function drawGraph(points) {
  var W = 940, H = 320, now = Date.now();
  var values = points.map(function (p) { return p.v; });
  var low = values.length ? Math.min.apply(null, values) : 100;
  var floor = low >= 60 ? 60 : 0, step = (100 - floor) / 4;
  var labels = $('tY'); labels.textContent = '';
  var lines = '';
  for (var k = 0; k <= 4; k++) {
    labels.appendChild(el('span', '', (100 - k * step) + '%'));
    lines += '<line x1="0" x2="' + W + '" y1="' + (k * H / 4 + 4) + '" y2="' + (k * H / 4 + 4) + '" stroke="#364359"/>';
  }
  var path = points.map(function (p) {
    return Math.round(W - (now - p.at) / 60000 * W) + ',' + Math.round((100 - p.v) / (100 - floor) * H + 4);
  }).join(' ');
  if (points.length) lines += '<polyline points="' + path + '" fill="none" stroke="#f45459" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>';
  $('tSvg').innerHTML = lines;
  $('tRange').textContent = values.length ? 'Lowest ' + low + '%  \u00b7  Now ' + values[values.length - 1] + '%' : 'No readings yet';
}
function tunerKey(k) {
  if (k === 461) return closeTuners();
  var n = (tunerData || []).length;
  if (!n) return;
  if (k === 37) tunerPick = Math.max(0, (tunerPick || 0) - 1);
  if (k === 39) tunerPick = tunerPick === null ? 0 : Math.min(n - 1, tunerPick + 1);
  drawTuners();
}

/* ---------- settings ---------- */
var START_NAMES = { home: 'Home', live: 'Live TV', guide: 'Guide' };
function openSettings(index) {
  openPanel({
    title: 'Settings', hint: 'OK: change  \u00b7  Back: close', index: index || 0,
    build: function () {
      return [
        { main: 'Up / Down while watching', sub: upDown === 'flip' ? 'Changes the channel' : 'Opens a channel list',
          ok: function () { upDown = upDown === 'flip' ? 'list' : 'flip'; save('updown', upDown); drawPanel(); } },
        { main: 'Open the app to', sub: START_NAMES[startAt],
          ok: function () { startAt = { home: 'live', live: 'guide', guide: 'home' }[startAt]; save('start', startAt); drawPanel(); } },
        { main: 'Hide channels', sub: hidden.length ? hidden.length + ' hidden' : 'None hidden', ok: openHidden }
      ];
    }
  });
}
function openHidden() {
  openPanel({
    title: 'Hide channels', hint: 'OK: hide or show  \u00b7  CH+ / CH-: page  \u00b7  Back: settings',
    back: function () { openSettings(2); },
    build: function () {
      return every().map(function (c) {
        var n = c.GuideNumber, off = hidden.indexOf(n) >= 0;
        return { main: channelText(c), sub: off ? 'Hidden' : 'Shown', ok: function () {
          if (off) hidden.splice(hidden.indexOf(n), 1);
          else if (visible().length > 1) hidden.push(n);
          save('hidden', hidden);
          drawPanel();
        } };
      });
    }
  });
}

document.addEventListener('keydown', function (e) {
  var k = e.keyCode;
  if (popup) {
    if (k === 13) { e.preventDefault(); closePopup(true); } else if (k === 461) closePopup(false);
    return;
  }
  if (!$('tuners').hidden) return tunerKey(k);
  if (panel) return panelKey(k, e);
  if (!$('guide').hidden) return guideKey(k);
  if (!$('home').hidden) return homeKey(k);
  if ((k === 38 || k === 40) && upDown === 'list') openChannelList();
  else if (k === 38 || k === 33) step(1);
  else if (k === 40 || k === 34) step(-1);
  else if (k === 37) { if (last) tune(last); }
  else if (k === 13) openGuide();
  else if (k === 461) openHome();
});
// Magic Remote scroll wheel moves the guide up and down.
var lastWheel = 0;
document.addEventListener('wheel', function (e) {
  if (popup || atFullScreen() || !e.deltaY) return;
  if (!$('tuners').hidden) return tunerKey(e.deltaY > 0 ? 39 : 37);
  e.preventDefault();
  if (Date.now() - lastWheel < 80) return;
  lastWheel = Date.now();
  if (panel) { panel.index += e.deltaY > 0 ? 1 : -1; return drawPanel(); }
  if (!$('home').hidden) {
    if (!homeRow) homeRow = 2;
    return homeKey(e.deltaY > 0 ? 39 : 37);
  }
  var max = list().length - 1;
  if (max < 0) return;
  var d = e.deltaY > 0 ? 1 : -1;
  area = 'grid';
  // Move the visible rows and the highlight together.
  top_ = Math.max(0, Math.min(top_ + d, Math.max(0, max + 1 - ROWS)));
  row = Math.max(0, Math.min(row + d, max));
  drawGuide();
}, { passive: false });
video.addEventListener('click', function () { if (panel) closePanel(); else if (atFullScreen()) openGuide(); else if (!$('home').hidden) fullScreen(); });
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { clearTimeout(tuneTimer); stop(); stopTunerPolling(); } else { play(); if (!$('tuners').hidden) pollTuners(); }
});

/* ---------- data ---------- */
function getJSON(url, ok, fail) {
  var x = new XMLHttpRequest();
  x.open('GET', url); x.timeout = 20000;
  x.onload = function () { try { ok(JSON.parse(x.responseText)); } catch (e) { fail(); } };
  x.onerror = x.ontimeout = fail;
  x.send();
}
function redraw() { if (!$('guide').hidden) drawGuide(); else if (!$('home').hidden) drawHome(); else if (!$('info').hidden) showInfo(); }
function loadGuide() {
  getJSON(GUIDE_URL + '?t=' + Date.now(), function (data) {
    var next = {}, now = Date.now(), count = 0;
    (data.channels || []).forEach(function (c) {
      next[c.number] = (c.programmes || []).map(function (p) {
        return { s: Date.parse(p.start), e: Date.parse(p.end), title: p.title, subtitle: p.subtitle, description: p.description, category: p.category };
      }).filter(function (p) { if (p.e > now) count++; return p.e > now; })
        .sort(function (a, b) { return a.s - b.s; });
    });
    epg = next;
    guideNote = count ? '' : 'The guide file has no current listings';
    redraw();
  }, function () { guideNote = 'Could not load listings: check GUIDE_URL in config.js'; redraw(); });
}
// XMLTV time, for example 20261125200000 -0500
function xmlTime(t) {
  var m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d)(\d\d))?/.exec(t || '');
  if (!m) return NaN;
  var utc = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7]) utc -= (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60000;
  return utc;
}
function childText(node, tag) {
  var c = node.getElementsByTagName(tag)[0];
  return c ? c.textContent.trim() : '';
}
function readPhilo(text) {
  var doc = new DOMParser().parseFromString(text, 'text/xml');
  var found = [], next = {}, now = Date.now(), count = 0, i, node, key;
  var nodes = doc.getElementsByTagName('channel');
  for (i = 0; i < nodes.length; i++) {
    key = 'p:' + nodes[i].getAttribute('id');
    if (next[key]) continue;
    next[key] = [];
    found.push({ GuideNumber: key, GuideName: childText(nodes[i], 'display-name') || nodes[i].getAttribute('id'), HD: false, philo: true });
  }
  nodes = doc.getElementsByTagName('programme');
  for (i = 0; i < nodes.length; i++) {
    node = nodes[i];
    key = 'p:' + node.getAttribute('channel');
    var s = xmlTime(node.getAttribute('start')), e = xmlTime(node.getAttribute('stop'));
    if (!next[key] || !(e > now) || !(s < e)) continue;
    next[key].push({ s: s, e: e, title: childText(node, 'title') || 'Untitled', subtitle: childText(node, 'sub-title'),
      description: childText(node, 'desc'), category: childText(node, 'category') });
    count++;
  }
  if (!found.length) throw new Error('no channels');
  found.forEach(function (c) { next[c.GuideNumber].sort(function (a, b) { return a.s - b.s; }); });
  philo = found;
  philoEpg = next;
  philoNote = count ? '' : 'The Philo file has no current listings';
}
function loadPhilo() {
  var x = new XMLHttpRequest();
  function fail() { philoNote = 'Could not load Philo listings'; redraw(); }
  x.open('GET', PHILO_URL + '?t=' + Date.now()); x.timeout = 30000;
  x.onload = function () { try { readPhilo(x.responseText); redraw(); } catch (e) { fail(); } };
  x.onerror = x.ontimeout = fail;
  x.send();
}
getJSON('http://' + HDHR + '/lineup.json', function (data) {
  if (data && data.length) { channels = data; if (!find(current)) tune(channels[0].GuideNumber); redraw(); }
}, function () {});
loadGuide();
setInterval(loadGuide, 3600000);
if (PHILO_URL) { loadPhilo(); setInterval(loadPhilo, 3600000); }
setInterval(redraw, 60000);
if (isPhilo(current) || !find(current)) current = channels[0].GuideNumber;
status = 'Loading';
play();
rememberSoon();
if (startAt === 'live') showInfo(); else if (startAt === 'guide') openGuide(); else openHome();
setInterval(checkReminders, 10000);
checkReminders();
