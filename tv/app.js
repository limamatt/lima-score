/* Lima TV — tela inicial estilo tvOS com os apps e o Brasileirão do Lima Score.
 * Desenvolvido por MLima. Usa tv.js do Free My TV (MIT) para listar e abrir os apps da TV Samsung. */
(function () {
  'use strict';

  var DATA = 'https://raw.githubusercontent.com/limamatt/lima-score/main/data/';
  var MEU_TIME = 0;   // sempre modo geral

  // Apps do menu, na ordem desejada. "match" acha o app instalado pelo nome.
  var APPS = [
    {key: 'globoplay', name: 'Globoplay', match: /globo/i, bg: 'linear-gradient(135deg,#ff7a2f,#ff2350)', fg: '#fff'},
    {key: 'tv', name: 'TV Aberta', source: 'source:TV:1', bg: 'linear-gradient(135deg,#2a93ff,#0b5bd6)', fg: '#fff'},
    {key: 'youtube', name: 'YouTube', match: /youtube/i, bg: 'linear-gradient(135deg,#ff2a3d,#d4001b)', fg: '#fff'},
    {key: 'sky', name: 'Sky+', match: /sky/i, bg: 'linear-gradient(135deg,#23232e,#14141b)', fg: '#ff3346', ring: true},
    {key: 'prime', name: 'Prime Video', match: /prime|amazon/i, bg: 'linear-gradient(135deg,#1fb0f2,#0d6fa3)', fg: '#fff'},
    {key: 'hbo', name: 'HBO Max', match: /hbo|^max$/i, bg: 'linear-gradient(135deg,#5b2cf5,#1a0a6b)', fg: '#fff'},
    {key: 'disney', name: 'Disney+', match: /disney/i, bg: 'linear-gradient(135deg,#113ccf,#0a1f6b)', fg: '#fff'}
  ];

  // Canal de transmissão -> app que abre. yt: abre o vídeo ao vivo do Lima Score no YouTube, se houver.
  var CHANNELS = {
    'premiere': {app: 'globoplay', sub: 'no Globoplay'},
    'sportv': {app: 'globoplay', sub: 'no Globoplay'},
    'ge tv': {app: 'youtube', yt: true},
    'cazétv': {app: 'youtube', yt: true},
    'cazetv': {app: 'youtube', yt: true},
    'prime video': {app: 'prime'},
    'amazon prime video': {app: 'prime'},
    'globo': {app: 'tv', sub: 'na TV Aberta'},
    'record': {app: 'tv', sub: 'na TV Aberta'},
    'tnt': {app: 'sky', sub: 'no Sky+'},
    'sbt': {app: 'tv', sub: 'na TV Aberta'},
    'band': {app: 'tv', sub: 'na TV Aberta'},
    'disney+': {app: 'disney'},
    'espn': {app: 'disney', sub: 'no Disney+'},
    'max': {app: 'hbo'},
    'hbo max': {app: 'hbo'}
  };

  var COLORS = {FLA: '#c4161c', PAL: '#006437', CRU: '#0033a0', FLU: '#7a1a35', CAP: '#c8102e', BAH: '#0055a4',
    CAM: '#444444', RBB: '#d1001f', SAN: '#555555', VAS: '#333333', SAO: '#c8102e', CFC: '#00704a', VIT: '#d50000',
    BOT: '#3a3a3a', GRE: '#0d80bf', MIR: '#f2c200', COR: '#4a4a4a', INT: '#e30613', REM: '#1b2a6b', CHA: '#00843d'};

  var LIVE = {IN_PLAY: 1, PAUSED: 1, LIVE: 1};
  var site = null, teams = {}, installed = {}, rows = [], cur = {row: 0, col: 0}, modalOpen = false, modalSel = 0;
  var memory = {};   // última coluna focada em cada fileira
  var HL = 5;        // fileira dos melhores momentos (0 topo, 1 apps, 2 Brasileirão, 3 Carioca, 4 Paulistão, 5, 6 tabela)

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }

  // ---------- Relógio ----------
  function tick() { var d = new Date(); $('clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // ---------- Toast ----------
  var toastT;
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(function () { t.className = ''; }, 2600); }

  // ---------- Apps ----------
  // Acha o app instalado certo: nome exato primeiro; entre empatados, o app da loja antes da cópia embutida
  // do sistema (org.tizen.*), que em algumas TVs abre com erro.
  var EXACT = {globoplay: /^globoplay$/i, youtube: /^youtube$/i, sky: /^sky\+?$/i, prime: /^(amazon )?prime video$/i, hbo: /^(hbo )?max$/i};
  function loadApps(done) {
    TV.apps(function (list) {
      APPS.forEach(function (a) {
        if (a.source) { installed[a.key] = {id: a.source, title: a.name, icon: ''}; return; }
        var best = null, bestScore = -1;
        list.forEach(function (x) {
          if (!(a.match.test(x.title) || a.match.test(x.id))) return;
          var sc = (EXACT[a.key] && EXACT[a.key].test(String(x.title).trim()) ? 10 : 0) + (/^org\.tizen\./.test(x.id) ? 0 : 5);
          if (sc > bestScore) { best = x; bestScore = sc; }
        });
        if (best) installed[a.key] = best;
      });
      done();
    });
  }

  // Ícone de cada app, nesta ordem:
  // 1) arquivo oficial em tv/icons/<chave>.png no GitHub (se existir, tem prioridade);
  // 2) o ícone que o próprio app instalou na TV (tentando também com "file://");
  // 3) a cor e o nome do app.
  var ICONS = 'https://raw.githubusercontent.com/limamatt/lima-score/main/tv/icons/';
  function iconCandidates(a, app) {
    var list = [];
    if (window.PREVIEW_ICONS && window.PREVIEW_ICONS[a.key]) list.push(window.PREVIEW_ICONS[a.key]);
    list.push(ICONS + a.key + '.png?v=' + Math.floor(Date.now() / 86400000));
    if (app && app.icon && !a.source && TV.name === 'tizen') {
      var ic = String(app.icon);
      list.push(ic);
      if (ic.charAt(0) === '/') list.push('file://' + ic);
    }
    return list;
  }
  function drawDock() {
    // A fileira de apps saiu da tela: os botões "Assistir no..." de cada jogo abrem o app certo.
    var dock = $('dock'); dock.innerHTML = ''; dock.style.display = 'none';
    if (!SHOW_DOCK) return;
    APPS.forEach(function (a) {
      var t = el('div', 'tile' + (a.ring ? ' ring' : ''));
      var app = installed[a.key];
      function fallback() {
        t.style.background = a.bg;
        var w = el('div', 'word', esc(a.name)); w.style.color = a.fg; t.insertBefore(w, t.firstChild);
      }
      var srcs = iconCandidates(a, app), i = 0;
      var img = new Image(); img.className = 'full';
      img.onload = function () { t.style.background = '#1c1d22'; t.className = t.className.replace(' ring', ''); };
      img.onerror = function () {
        i++;
        if (i < srcs.length) { img.src = srcs[i]; return; }
        if (img.parentNode) img.parentNode.removeChild(img);
        fallback();
      };
      t.appendChild(img);
      img.src = srcs[0];
      t.appendChild(el('div', 'label', esc(a.name)));
      if (!app) t.className += ' missing';
      t.onclick = function () { openApp(a.key); };
      t._act = function () { openApp(a.key); };
      dock.appendChild(t);
    });
  }

  // Abre o app do YouTube direto num vídeo. Tenta, em ordem:
  // 1) app control "view" com o endereço do vídeo e PAYLOAD "v=ID" (o formato que o YouTube da TV lê);
  // 2) o servidor DIAL da TV (porta 8080 e depois 8001), como faz o celular ao transmitir;
  // 3) só abrir o YouTube.
  function openYouTubeVideo(appId, vid) {
    var url = 'https://www.youtube.com/watch?v=' + vid;
    function dial(port, next) {
      var x = new XMLHttpRequest(), over = false;
      try {
        x.open('POST', 'http://127.0.0.1:' + port + '/ws/apps/YouTube', true);
        x.timeout = 6000;
        x.onreadystatechange = function () {
          if (x.readyState !== 4 || over) return; over = true;
          if (!(x.status === 200 || x.status === 201)) next();
        };
        x.ontimeout = x.onerror = function () { if (!over) { over = true; next(); } };
        x.setRequestHeader('Content-Type', 'text/plain; charset=utf-8');
        x.send('v=' + encodeURIComponent(vid));
      } catch (e) { next(); }
    }
    function plain() { TV.launch(appId, null, function () {}); }
    try {
      var control = new window.tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', url, null, null,
        [new window.tizen.ApplicationControlData('PAYLOAD', ['v=' + vid])]);
      window.tizen.application.launchAppControl(control, appId, function () {},
        function () { dial(8080, function () { dial(8001, plain); }); });
    } catch (e) {
      dial(8080, function () { dial(8001, plain); });
    }
  }

  function openApp(key, ytVideo) {
    var app = installed[key];
    var a = APPS.filter(function (x) { return x.key === key; })[0];
    if (!app) { toast((a ? a.name : key) + ' não está instalado nesta TV'); return; }
    if (ytVideo && TV.name === 'tizen') { openYouTubeVideo(app.id, ytVideo); return; }
    TV.launch(app.id, null, function (ok) { if (!ok) toast('Não consegui abrir ' + (a ? a.name : '')); });
  }

  // ---------- Dados do Lima Score ----------
  function getJSON(url, done) {
    var x = new XMLHttpRequest();
    x.open('GET', url + '?t=' + Math.floor(Date.now() / 60000), true);
    x.timeout = 15000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status === 200) { try { done(JSON.parse(x.responseText)); return; } catch (e) {} }
      done(null);
    };
    x.ontimeout = function () { done(null); };
    x.send();
  }

  function loadData() {
    getJSON(DATA + 'site.json', function (d) {
      if (!d) { if (!site) $('heroTag').textContent = 'Sem conexão com o Lima Score'; schedule(); return; }
      site = d; teams = {};
      d.times.forEach(function (t) { teams[t.id] = t; });
      try { localStorage.setItem('limatv.site', JSON.stringify(d)); } catch (e) {}
      drawAll(); schedule();
      // artilharia e assistências do mesmo arquivo da aba Jogadores do site (assistências oficiais do Cartola)
      getJSON(DATA + 'jogadores.json', function (pj) {
        if (pj && pj.jogadores && pj.jogadores.length) { jogs = pj.jogadores; drawAll(); }
      });
      getJSON(DATA + 'estaduais.json', function (e) {
        if (e && e.campeonatos) { estB = e.campeonatos; setEstaduais(); drawAll(); schedule(); }
      });
      getJSON(DATA + 'europa.json', function (e) {
        if (e && e.campeonatos) { estE = e.campeonatos; setEstaduais(); drawAll(); schedule(); }
      });
    });
  }

  // ---------- Estaduais (Carioca e Paulistão) ----------
  // Cada jogo vem com os dois times embutidos; eles entram no mesmo mapa de times do Brasileirão
  // (com id "e<número>"), e assim todo o resto da tela funciona igual.
  // (a Europa — Champions, Premier League e LaLiga — vem em outro arquivo, no mesmo formato)
  var est = [], shownEst = [], estB = [], estE = [];
  function setEstaduais() {
    est = estB.concat(estE);
    est.forEach(function (c) { (c.jogos || []).forEach(function (j) {
      if (typeof j.casa === 'object') { j.casa_t = j.casa; j.casa = j.casa.id; }
      if (typeof j.fora === 'object') { j.fora_t = j.fora; j.fora = j.fora.id; }
    }); });
  }
  function regTeams() {
    est.forEach(function (c) { (c.jogos || []).forEach(function (j) {
      if (j.casa_t) teams[j.casa] = j.casa_t;
      if (j.fora_t) teams[j.fora] = j.fora_t;
    }); });
  }
  // Jogos de um estadual para a fileira: resultados das últimas 36 h, ao vivo e os dos próximos 10 dias.
  function estGames(c) {
    var now = Date.now();
    var list = (c.jogos || []).filter(function (j) {
      var t = Date.parse(j.data);
      if (LIVE[j.status]) return true;
      if (j.status === 'FINISHED') return now - t < 36 * 3600000;
      if (j.status === 'POSTPONED') return false;
      return t - now < 10 * 86400000 && now - t < 3 * 3600000;
    });
    list.sort(function (a, b) { return Date.parse(a.data) - Date.parse(b.data); });
    return list.slice(0, 24);
  }
  function allEstGames() { var out = []; est.forEach(function (c) { out = out.concat(estGames(c)); }); return out; }
  function label(j) { return j.camp ? j.camp + (j.fase ? ' · ' + j.fase : '') : 'Brasileirão · Rodada ' + j.rodada; }

  var SHOW_DOCK = false;

  // ---------- Pré-tela: escolha da região e do campeonato ----------
  // Cada cartão tem uma ilustração própria (desenhada no código). Se existir a arte oficial em
  // tv/campeonatos/<chave>.png no GitHub, ela entra no lugar da ilustração.
  var ARTES = 'https://raw.githubusercontent.com/limamatt/lima-score/main/tv/campeonatos/';
  var ART = {"brasil": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><g opacity=\".35\"><rect x=\"0\" y=\"70\" width=\"400\" height=\"16\" fill=\"#0d5a2e\"/><rect x=\"0\" y=\"90\" width=\"400\" height=\"16\" fill=\"#0b4a26\"/><rect x=\"0\" y=\"110\" width=\"400\" height=\"16\" fill=\"#0d5a2e\"/><rect x=\"0\" y=\"130\" width=\"400\" height=\"16\" fill=\"#0b4a26\"/></g><path d=\"M0 40 Q200 80 400 40\" fill=\"none\" stroke=\"rgba(255,255,255,.7)\" stroke-width=\"2\"/><polygon points=\"8,47 32,47 20,71\" fill=\"#ffd21f\"/><polygon points=\"46,58 70,58 58,82\" fill=\"#1f4bd1\"/><polygon points=\"84,66 108,66 96,90\" fill=\"#ffffff\"/><polygon points=\"122,72 146,72 134,96\" fill=\"#ffd21f\"/><polygon points=\"160,75 184,75 172,99\" fill=\"#1f4bd1\"/><polygon points=\"198,76 222,76 210,100\" fill=\"#ffffff\"/><polygon points=\"236,74 260,74 248,98\" fill=\"#ffd21f\"/><polygon points=\"274,69 298,69 286,93\" fill=\"#1f4bd1\"/><polygon points=\"312,62 336,62 324,86\" fill=\"#ffffff\"/><polygon points=\"350,52 374,52 362,76\" fill=\"#ffd21f\"/><rect x=\"0\" y=\"150\" width=\"400\" height=\"60\" fill=\"#14a04f\"/><rect x=\"0\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"50\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"100\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"150\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"200\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"250\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"300\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><rect x=\"350\" y=\"150\" width=\"25\" height=\"60\" fill=\"#18b35a\"/><line x1=\"0\" y1=\"153\" x2=\"400\" y2=\"153\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/><circle cx=\"300\" cy=\"140\" r=\"46\" fill=\"#fff\"/><line x1=\"300.0\" y1=\"122.5\" x2=\"300.0\" y2=\"94.0\" stroke=\"#1d1d1f\" stroke-width=\"3.2\"/><line x1=\"316.6\" y1=\"134.6\" x2=\"343.7\" y2=\"125.8\" stroke=\"#1d1d1f\" stroke-width=\"3.2\"/><line x1=\"310.3\" y1=\"154.1\" x2=\"327.0\" y2=\"177.2\" stroke=\"#1d1d1f\" stroke-width=\"3.2\"/><line x1=\"289.7\" y1=\"154.1\" x2=\"273.0\" y2=\"177.2\" stroke=\"#1d1d1f\" stroke-width=\"3.2\"/><line x1=\"283.4\" y1=\"134.6\" x2=\"256.3\" y2=\"125.8\" stroke=\"#1d1d1f\" stroke-width=\"3.2\"/><polygon points=\"300.0,122.5 316.6,134.6 310.3,154.1 289.7,154.1 283.4,134.6\" fill=\"#1d1d1f\"/><circle cx=\"300\" cy=\"140\" r=\"44.5\" fill=\"none\" stroke=\"rgba(0,0,0,.15)\" stroke-width=\"3\"/><rect x=\"252\" y=\"184\" width=\"96\" height=\"8\" rx=\"4\" fill=\"rgba(0,0,0,.18)\"/></svg>", "asul": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><polygon points=\"0,170 70,60 120,120 180,30 250,130 300,80 400,170\" fill=\"#7a4a05\" opacity=\".55\"/><polygon points=\"160,62 180,30 200,62 190,56 180,66 170,56\" fill=\"#fff\"/><polygon points=\"58,80 70,60 82,80 74,76 66,82\" fill=\"#fff\"/><polygon points=\"290,96 300,80 310,96 304,92 296,98\" fill=\"#fff\"/><circle cx=\"335\" cy=\"45\" r=\"22\" fill=\"#ffe27a\" opacity=\".9\"/><rect x=\"0\" y=\"165\" width=\"400\" height=\"45\" fill=\"#2f9a48\"/><rect x=\"0\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"50\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"100\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"150\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"200\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"250\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"300\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><rect x=\"350\" y=\"165\" width=\"25\" height=\"45\" fill=\"#38ad53\"/><line x1=\"0\" y1=\"168\" x2=\"400\" y2=\"168\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/><circle cx=\"120\" cy=\"160\" r=\"30\" fill=\"#fff\"/><line x1=\"120.0\" y1=\"148.6\" x2=\"120.0\" y2=\"130.0\" stroke=\"#1d1d1f\" stroke-width=\"2.1\"/><line x1=\"130.8\" y1=\"156.5\" x2=\"148.5\" y2=\"150.7\" stroke=\"#1d1d1f\" stroke-width=\"2.1\"/><line x1=\"126.7\" y1=\"169.2\" x2=\"137.6\" y2=\"184.3\" stroke=\"#1d1d1f\" stroke-width=\"2.1\"/><line x1=\"113.3\" y1=\"169.2\" x2=\"102.4\" y2=\"184.3\" stroke=\"#1d1d1f\" stroke-width=\"2.1\"/><line x1=\"109.2\" y1=\"156.5\" x2=\"91.5\" y2=\"150.7\" stroke=\"#1d1d1f\" stroke-width=\"2.1\"/><polygon points=\"120.0,148.6 130.8,156.5 126.7,169.2 113.3,169.2 109.2,156.5\" fill=\"#1d1d1f\"/><circle cx=\"120\" cy=\"160\" r=\"28.5\" fill=\"none\" stroke=\"rgba(0,0,0,.15)\" stroke-width=\"3\"/></svg>", "europa": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><circle cx=\"40\" cy=\"30\" r=\"2\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"90\" cy=\"60\" r=\"1.5\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"150\" cy=\"20\" r=\"2\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"260\" cy=\"40\" r=\"1.5\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"350\" cy=\"25\" r=\"2\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"380\" cy=\"70\" r=\"1.5\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"210\" cy=\"55\" r=\"1.2\" fill=\"#fff\" opacity=\".8\"/><polygon points=\"70,40 230,210 110,210\" fill=\"#fff\" opacity=\".12\"/><rect x=\"67\" y=\"40\" width=\"6\" height=\"110\" fill=\"#0d1d55\"/><rect x=\"53\" y=\"28\" width=\"34\" height=\"16\" rx=\"3\" fill=\"#fff\"/><polygon points=\"330,40 170,210 290,210\" fill=\"#fff\" opacity=\".12\"/><rect x=\"327\" y=\"40\" width=\"6\" height=\"110\" fill=\"#0d1d55\"/><rect x=\"313\" y=\"28\" width=\"34\" height=\"16\" rx=\"3\" fill=\"#fff\"/><path d=\"M10 210 L30 120 Q200 90 370 120 L390 210 Z\" fill=\"#0d1d55\"/><path d=\"M40 130 Q200 104 360 130\" fill=\"none\" stroke=\"#ffd34d\" stroke-width=\"3\" stroke-dasharray=\"2 8\" stroke-linecap=\"round\"/><path d=\"M60 150 Q200 128 340 150\" fill=\"none\" stroke=\"#ffd34d\" stroke-width=\"3\" stroke-dasharray=\"2 8\" stroke-linecap=\"round\" opacity=\".7\"/><ellipse cx=\"200\" cy=\"200\" rx=\"150\" ry=\"30\" fill=\"#2f9a48\"/><ellipse cx=\"200\" cy=\"200\" rx=\"40\" ry=\"8\" fill=\"none\" stroke=\"#fff\" stroke-width=\"2\" opacity=\".7\"/></svg>", "outros": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><circle cx=\"210\" cy=\"140\" r=\"78\" fill=\"#2b5ea8\"/><path d=\"M160 90 q30 10 25 40 q-5 25 20 35 q10 20 -5 40 M240 80 q-20 25 5 45 q30 5 25 35\" fill=\"none\" stroke=\"#3fbf6a\" stroke-width=\"12\" stroke-linecap=\"round\" opacity=\".8\"/><ellipse cx=\"210\" cy=\"140\" rx=\"78\" ry=\"26\" fill=\"none\" stroke=\"rgba(255,255,255,.25)\" stroke-width=\"2\"/><ellipse cx=\"210\" cy=\"140\" rx=\"30\" ry=\"78\" fill=\"none\" stroke=\"rgba(255,255,255,.25)\" stroke-width=\"2\"/><ellipse cx=\"210\" cy=\"140\" rx=\"150\" ry=\"40\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\" stroke-dasharray=\"6 10\" transform=\"rotate(-14 210 140)\"/><circle cx=\"348\" cy=\"104\" r=\"20\" fill=\"#fff\"/><line x1=\"348.0\" y1=\"96.4\" x2=\"348.0\" y2=\"84.0\" stroke=\"#1d1d1f\" stroke-width=\"1.4\"/><line x1=\"355.2\" y1=\"101.7\" x2=\"367.0\" y2=\"97.8\" stroke=\"#1d1d1f\" stroke-width=\"1.4\"/><line x1=\"352.5\" y1=\"110.1\" x2=\"359.8\" y2=\"120.2\" stroke=\"#1d1d1f\" stroke-width=\"1.4\"/><line x1=\"343.5\" y1=\"110.1\" x2=\"336.2\" y2=\"120.2\" stroke=\"#1d1d1f\" stroke-width=\"1.4\"/><line x1=\"340.8\" y1=\"101.7\" x2=\"329.0\" y2=\"97.8\" stroke=\"#1d1d1f\" stroke-width=\"1.4\"/><polygon points=\"348.0,96.4 355.2,101.7 352.5,110.1 343.5,110.1 340.8,101.7\" fill=\"#1d1d1f\"/><circle cx=\"348\" cy=\"104\" r=\"18.5\" fill=\"none\" stroke=\"rgba(0,0,0,.15)\" stroke-width=\"3\"/></svg>", "serieA": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><line x1=\"200\" y1=\"80\" x2=\"295\" y2=\"80\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"282\" y2=\"128\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"248\" y2=\"162\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"200\" y2=\"175\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"153\" y2=\"162\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"118\" y2=\"128\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"105\" y2=\"80\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"118\" y2=\"32\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"152\" y2=\"-2\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"200\" y2=\"-15\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"248\" y2=\"-2\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><line x1=\"200\" y1=\"80\" x2=\"282\" y2=\"32\" stroke=\"#ffd34d\" stroke-width=\"4\" opacity=\".35\" stroke-linecap=\"round\"/><polygon points=\"200.0,18.0 215.3,59.0 259.0,60.8 224.7,88.0 236.4,130.2 200.0,106.0 163.6,130.2 175.3,88.0 141.0,60.8 184.7,59.0\" fill=\"#ffc81f\" stroke=\"#fff3b0\" stroke-width=\"4\" stroke-linejoin=\"round\"/><rect x=\"0\" y=\"160\" width=\"400\" height=\"50\" fill=\"#14a04f\"/><rect x=\"0\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"50\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"100\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"150\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"200\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"250\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"300\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><rect x=\"350\" y=\"160\" width=\"25\" height=\"50\" fill=\"#18b35a\"/><line x1=\"0\" y1=\"163\" x2=\"400\" y2=\"163\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/><ellipse cx=\"200\" cy=\"190\" rx=\"60\" ry=\"14\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\" opacity=\".7\"/></svg>", "serieB": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><rect x=\"0\" y=\"178\" width=\"400\" height=\"32\" fill=\"#3f9a3a\"/><rect x=\"0\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"50\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"100\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"150\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"200\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"250\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"300\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><rect x=\"350\" y=\"178\" width=\"25\" height=\"32\" fill=\"#4aa944\"/><line x1=\"0\" y1=\"181\" x2=\"400\" y2=\"181\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/><rect x=\"60\" y=\"152\" width=\"62\" height=\"26\" fill=\"#7fd36b\"/><rect x=\"116\" y=\"126\" width=\"62\" height=\"52\" fill=\"#6cc55a\"/><rect x=\"172\" y=\"100\" width=\"62\" height=\"78\" fill=\"#7fd36b\"/><rect x=\"228\" y=\"74\" width=\"62\" height=\"104\" fill=\"#6cc55a\"/><rect x=\"284\" y=\"48\" width=\"62\" height=\"130\" fill=\"#7fd36b\"/><path d=\"M70 150 L330 30\" stroke=\"#fff\" stroke-width=\"10\" stroke-linecap=\"round\"/><polygon points=\"342,22 310,26 330,52\" fill=\"#fff\"/><circle cx=\"92\" cy=\"120\" r=\"16\" fill=\"#fff\"/><line x1=\"92.0\" y1=\"113.9\" x2=\"92.0\" y2=\"104.0\" stroke=\"#1d1d1f\" stroke-width=\"1.1\"/><line x1=\"97.8\" y1=\"118.1\" x2=\"107.2\" y2=\"115.1\" stroke=\"#1d1d1f\" stroke-width=\"1.1\"/><line x1=\"95.6\" y1=\"124.9\" x2=\"101.4\" y2=\"132.9\" stroke=\"#1d1d1f\" stroke-width=\"1.1\"/><line x1=\"88.4\" y1=\"124.9\" x2=\"82.6\" y2=\"132.9\" stroke=\"#1d1d1f\" stroke-width=\"1.1\"/><line x1=\"86.2\" y1=\"118.1\" x2=\"76.8\" y2=\"115.1\" stroke=\"#1d1d1f\" stroke-width=\"1.1\"/><polygon points=\"92.0,113.9 97.8,118.1 95.6,124.9 88.4,124.9 86.2,118.1\" fill=\"#1d1d1f\"/><circle cx=\"92\" cy=\"120\" r=\"14.5\" fill=\"none\" stroke=\"rgba(0,0,0,.15)\" stroke-width=\"3\"/></svg>", "copa": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><rect x=\"20\" y=\"40\" width=\"70\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.18)\"/><rect x=\"20\" y=\"80\" width=\"70\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.18)\"/><rect x=\"20\" y=\"120\" width=\"70\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.18)\"/><rect x=\"20\" y=\"160\" width=\"70\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.18)\"/><path d=\"M90 49 H120 V89 H90 M120 69 H150\" fill=\"none\" stroke=\"#ffd34d\" stroke-width=\"4\"/><path d=\"M90 129 H120 V169 H90 M120 149 H150\" fill=\"none\" stroke=\"#ffd34d\" stroke-width=\"4\"/><rect x=\"150\" y=\"60\" width=\"60\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.25)\"/><rect x=\"150\" y=\"140\" width=\"60\" height=\"18\" rx=\"5\" fill=\"rgba(255,255,255,.25)\"/><path d=\"M210 69 H240 V149 H210 M240 109 H262\" fill=\"none\" stroke=\"#ffd34d\" stroke-width=\"4\"/><path d=\"M280 50 H360 V70 Q360 120 320 130 Q280 120 280 70 Z\" fill=\"#ffc81f\"/><path d=\"M280 62 Q256 62 260 84 Q264 100 284 102\" fill=\"none\" stroke=\"#ffc81f\" stroke-width=\"7\"/><path d=\"M360 62 Q384 62 380 84 Q376 100 356 102\" fill=\"none\" stroke=\"#ffc81f\" stroke-width=\"7\"/><rect x=\"312\" y=\"128\" width=\"16\" height=\"26\" fill=\"#e0a91a\"/><rect x=\"292\" y=\"152\" width=\"56\" height=\"16\" rx=\"3\" fill=\"#8a5a07\"/><rect x=\"286\" y=\"166\" width=\"68\" height=\"14\" rx=\"3\" fill=\"#6b4505\"/><path d=\"M296 60 Q300 100 320 112\" fill=\"none\" stroke=\"#fff3b0\" stroke-width=\"5\" opacity=\".7\" stroke-linecap=\"round\"/></svg>", "carioca": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><circle cx=\"330\" cy=\"50\" r=\"24\" fill=\"#ffb27a\" opacity=\".85\"/><path d=\"M0 150 Q40 120 80 128 Q110 70 140 125 L190 150 Z\" fill=\"#7a1d1d\" opacity=\".6\"/><path d=\"M170 150 Q200 140 230 120 Q260 20 300 40 Q330 60 330 150 Z\" fill=\"#8f2222\"/><path d=\"M120 100 L265 45\" stroke=\"#fff\" stroke-width=\"2\"/><rect x=\"186\" y=\"74\" width=\"20\" height=\"14\" rx=\"3\" fill=\"#fff\"/><line x1=\"196\" y1=\"68\" x2=\"196\" y2=\"75\" stroke=\"#fff\" stroke-width=\"2\"/><rect x=\"0\" y=\"148\" width=\"400\" height=\"22\" fill=\"#2a6fb0\" opacity=\".85\"/><path d=\"M20 158 h30 M90 162 h40 M200 157 h30 M300 161 h40\" stroke=\"#fff\" stroke-width=\"2\" opacity=\".6\"/><rect x=\"0\" y=\"170\" width=\"400\" height=\"40\" fill=\"#14a04f\"/><rect x=\"0\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"50\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"100\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"150\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"200\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"250\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"300\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><rect x=\"350\" y=\"170\" width=\"25\" height=\"40\" fill=\"#18b35a\"/><line x1=\"0\" y1=\"173\" x2=\"400\" y2=\"173\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/></svg>", "paulista": "<svg viewBox=\"0 0 400 210\" preserveAspectRatio=\"xMidYMax meet\" xmlns=\"http://www.w3.org/2000/svg\"><rect x=\"0\" y=\"90\" width=\"40\" height=\"90\" fill=\"#4a4d57\"/><rect x=\"6\" y=\"102\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"18\" y=\"102\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"30\" y=\"102\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"6\" y=\"120\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"18\" y=\"120\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"30\" y=\"120\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"6\" y=\"138\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"18\" y=\"138\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"30\" y=\"138\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"6\" y=\"156\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"18\" y=\"156\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"30\" y=\"156\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"6\" y=\"174\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"18\" y=\"174\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"30\" y=\"174\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"44\" y=\"60\" width=\"30\" height=\"120\" fill=\"#4a4d57\"/><rect x=\"50\" y=\"72\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"72\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"50\" y=\"90\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"90\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"50\" y=\"108\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"108\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"50\" y=\"126\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"126\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"50\" y=\"144\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"144\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"50\" y=\"162\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"62\" y=\"162\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"78\" y=\"110\" width=\"46\" height=\"70\" fill=\"#4a4d57\"/><rect x=\"84\" y=\"122\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"96\" y=\"122\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"108\" y=\"122\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"84\" y=\"140\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"96\" y=\"140\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"108\" y=\"140\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"84\" y=\"158\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"96\" y=\"158\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"108\" y=\"158\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"128\" y=\"40\" width=\"34\" height=\"140\" fill=\"#4a4d57\"/><rect x=\"134\" y=\"52\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"52\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"70\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"70\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"88\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"88\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"106\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"106\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"124\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"124\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"142\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"142\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"134\" y=\"160\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"146\" y=\"160\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"166\" y=\"80\" width=\"40\" height=\"100\" fill=\"#4a4d57\"/><rect x=\"172\" y=\"92\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"184\" y=\"92\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"196\" y=\"92\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"172\" y=\"110\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"184\" y=\"110\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"196\" y=\"110\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"172\" y=\"128\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"184\" y=\"128\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"196\" y=\"128\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"172\" y=\"146\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"184\" y=\"146\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"196\" y=\"146\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"172\" y=\"164\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"184\" y=\"164\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"196\" y=\"164\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"300\" y=\"70\" width=\"30\" height=\"110\" fill=\"#4a4d57\"/><rect x=\"306\" y=\"82\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"82\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"306\" y=\"100\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"100\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"306\" y=\"118\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"118\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"306\" y=\"136\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"136\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"306\" y=\"154\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"154\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"306\" y=\"172\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"318\" y=\"172\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"334\" y=\"100\" width=\"40\" height=\"80\" fill=\"#4a4d57\"/><rect x=\"340\" y=\"112\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"352\" y=\"112\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"364\" y=\"112\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"340\" y=\"130\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"352\" y=\"130\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"364\" y=\"130\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"340\" y=\"148\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"352\" y=\"148\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"364\" y=\"148\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"340\" y=\"166\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"352\" y=\"166\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"364\" y=\"166\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"378\" y=\"50\" width=\"30\" height=\"130\" fill=\"#4a4d57\"/><rect x=\"384\" y=\"62\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"62\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"80\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"80\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"98\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"98\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"116\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"116\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"134\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"134\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"152\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"152\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"384\" y=\"170\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><rect x=\"396\" y=\"170\" width=\"5\" height=\"7\" fill=\"#ffd34d\" opacity=\".55\"/><path d=\"M235 175 L262 30 L289 175\" fill=\"none\" stroke=\"#e9e9ee\" stroke-width=\"9\" stroke-linejoin=\"round\"/><line x1=\"258\" y1=\"50\" x2=\"150\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"266\" y1=\"50\" x2=\"370\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"256\" y1=\"64\" x2=\"162\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"268\" y1=\"64\" x2=\"358\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"253\" y1=\"78\" x2=\"174\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"271\" y1=\"78\" x2=\"346\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"250\" y1=\"92\" x2=\"186\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"274\" y1=\"92\" x2=\"334\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"248\" y1=\"106\" x2=\"198\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"276\" y1=\"106\" x2=\"322\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"245\" y1=\"120\" x2=\"210\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><line x1=\"279\" y1=\"120\" x2=\"310\" y2=\"160\" stroke=\"#e9e9ee\" stroke-width=\"1.6\"/><path d=\"M120 160 Q262 150 400 160\" stroke=\"#e9e9ee\" stroke-width=\"6\" fill=\"none\"/><rect x=\"0\" y=\"178\" width=\"400\" height=\"32\" fill=\"#14a04f\"/><rect x=\"0\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"50\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"100\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"150\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"200\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"250\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"300\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><rect x=\"350\" y=\"178\" width=\"25\" height=\"32\" fill=\"#18b35a\"/><line x1=\"0\" y1=\"181\" x2=\"400\" y2=\"181\" stroke=\"rgba(255,255,255,.55)\" stroke-width=\"3\"/></svg>"};
  var HUB = {
    regioes: {crumb: 'Bem-vindo', title: 'O que você quer ver?', cards: [
      {key: 'brasil', nome: 'Brasil', bg: 'linear-gradient(150deg,#109a4c,#0a5a2e)', abre: 'brasil'},
      {key: 'asul', nome: 'América do Sul', bg: 'linear-gradient(150deg,#e0a21b,#8a5a07)', breve: true},
      {key: 'europa', nome: 'Europa', bg: 'linear-gradient(150deg,#2f5bd8,#162f7a)', abre: 'europa'},
      {key: 'outros', nome: 'Resto do mundo', bg: 'linear-gradient(150deg,#5a5f6e,#2a2d36)', breve: true}
    ]},
    brasil: {crumb: 'Brasil', title: 'Escolha o campeonato', cards: [
      {key: 'serieA', nome: 'Brasileirão Série A', bar: '#18b35a', comp: 'serieA'},
      {key: 'serieB', nome: 'Brasileirão Série B', bar: '#7fd36b', breve: true},
      {key: 'copa', nome: 'Copa do Brasil', bar: '#e8b923', breve: true},
      {key: 'carioca', nome: 'Campeonato Carioca', bar: '#e23b3b', comp: 'carioca'},
      {key: 'paulista', nome: 'Paulistão', bar: '#d9d9d9', comp: 'paulista'}
    ]},
    europa: {crumb: 'Europa', title: 'Escolha o campeonato', cards: [
      {key: 'ucl', nome: 'Champions League', bar: '#2f5bd8', comp: 'ucl'},
      {key: 'premier', nome: 'Premier League', bar: '#7b2cbf', comp: 'premier'},
      {key: 'laliga', nome: 'LaLiga', bar: '#ff4b44', comp: 'laliga'}
    ]}
  };
  // de qual tela de escolha cada campeonato faz parte (para o Voltar)
  function levelOf(comp) {
    for (var k in HUB) if (k !== 'regioes') for (var i = 0; i < HUB[k].cards.length; i++) if (HUB[k].cards[i].comp === comp) return k;
    return 'brasil';
  }
  var COMP = null, hubLevel = null, hubSel = 0;
  try { COMP = localStorage.getItem('limatv.comp') || null; } catch (e) {}
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function compGames(comp) {
    if (comp === 'serieA') return site ? site.jogos : [];
    for (var i = 0; i < est.length; i++) if (est[i].id === comp) return est[i].jogos || [];
    return [];
  }
  function compInfo(card) {
    // devolve {desc, st, on}: texto de apoio e situação (ao vivo, próximo jogo, em breve)
    if (card.breve) return {desc: card.desc || '', st: 'Em breve', on: false};
    var comps = card.abre ? HUB[card.abre].cards.map(function (x) { return x.comp; }).filter(Boolean) : [card.comp];
    var now = Date.now(), live = false, next = null;
    comps.forEach(function (c) { compGames(c).forEach(function (j) {
      if (LIVE[j.status]) live = true;
      var t = Date.parse(j.data);
      if (j.status !== 'FINISHED' && j.status !== 'POSTPONED' && t > now - 3 * 3600000 && (!next || t < Date.parse(next.data))) next = j;
    }); });
    var desc = card.desc || '';
    if (card.comp === 'serieA' && site) {
      var acabou = site.jogos.length && site.jogos.every(function (j) { return j.status === 'FINISHED'; });
      var lider = site.times.slice().sort(function (x, y) { return x.pos - y.pos; })[0];
      desc = acabou && lider ? 'Campeão: ' + lider.nome : (next ? 'Rodada ' + next.rodada : '');
    } else if (card.comp) desc = next && next.fase ? next.fase : '';
    if (live) return {desc: desc, st: '● Ao vivo agora', on: true};
    if (next) { var d = new Date(Date.parse(next.data)); return {desc: desc, st: 'Próximo jogo: ' + d.getDate() + ' ' + MESES[d.getMonth()], on: false}; }
    return {desc: desc, st: card.comp === 'serieA' ? 'Temporada encerrada' : 'Sem jogos marcados', on: false};
  }
  function showHub(level, selKey) {
    hubLevel = level;
    var L = HUB[level], box = $('hubGrid');
    $('hubCrumb').textContent = L.crumb; $('hubTitle').textContent = L.title;
    $('hub').className = 'on ' + level;
    document.body.classList.add('hubon');
    $('hubHint').innerHTML = level === 'regioes' ? 'Use <b>◀ ▶</b> para escolher e <b>OK</b> para entrar' :
      '<b>OK</b> abre o campeonato · <b>Voltar</b> retorna às regiões';
    box.innerHTML = '';
    hubSel = 0;
    L.cards.forEach(function (c, i) {
      if (c.key === selKey) hubSel = i;
      var info = compInfo(c);
      var el2 = el('div', 'hcard' + (c.breve ? ' soon' : ''));
      if (c.bg) el2.style.background = c.bg;
      el2.innerHTML = (c.bar ? '<div class="bar" style="background:' + c.bar + '"></div>' : '') +
        '<h3>' + esc(c.nome) + '</h3>' + (info.desc ? '<p>' + esc(info.desc) + '</p>' : '') +
        '<div class="st' + (info.on ? ' on' : '') + '">' + esc(info.st) + '</div>' +
        '<div class="art">' + (ART[c.key] || '') + '</div>';
      // arte oficial, se você colocar o arquivo na pasta tv/campeonatos
      var img = new Image();
      // com arte oficial, o cartão fica só com o nome e a arte ao fundo (o "Ao vivo agora" continua aparecendo)
      img.onload = function () { var a = el2.querySelector('.art'); a.innerHTML = ''; img.className = 'logo'; a.appendChild(img); el2.className += ' oficial'; };
      img.src = ARTES + c.key + '.png?v=' + Math.floor(Date.now() / 86400000);
      el2._card = c;
      box.appendChild(el2);
    });
    paintHub();
  }
  function paintHub() {
    [].forEach.call($('hubGrid').children, function (e, i) {
      e.className = e.className.replace(/ ?focus/g, '') + (i === hubSel ? ' focus' : '');
    });
  }
  function hubOk() {
    var c = $('hubGrid').children[hubSel]._card;
    if (c.breve) { toast(c.nome + ': em breve na Lima TV'); return; }
    if (c.abre) { showHub(c.abre, COMP); return; }
    COMP = c.comp;
    try { localStorage.setItem('limatv.comp', COMP); } catch (e) {}
    hubLevel = null; $('hub').className = ''; document.body.classList.remove('hubon');
    cur = {row: 0, col: 0}; memory = {};
    drawAll();
  }
  function hubKey(k, K) {
    var n = $('hubGrid').children.length;
    if (k === K.left) hubSel = Math.max(0, hubSel - 1);
    else if (k === K.right) hubSel = Math.min(n - 1, hubSel + 1);
    else if (k === K.ok) { hubOk(); return true; }
    else if (k === K.back || k === 27 || k === 8) {
      if (hubLevel !== 'regioes') showHub('regioes', hubLevel); else TV.back();
      return true;
    } else return false;
    paintHub(); return true;
  }

  var refreshT;
  function schedule() {
    clearTimeout(refreshT);
    var soon = false, now = Date.now();
    if (site) site.jogos.concat(allEstGames()).forEach(function (j) {
      var t = Date.parse(j.data);
      if (LIVE[j.status] || (t - now < 30 * 60000 && now - t < 150 * 60000)) soon = true;
    });
    refreshT = setTimeout(loadData, soon ? 60000 : 10 * 60000);
  }

  // Jogos para mostrar: resultados das últimas 36 horas + todos os jogos ainda não encerrados
  // (inclusive adiados de rodadas anteriores), em ordem de data. A rodada seguinte só entra quando a atual acabou.
  // Rodada atual = a mais alta que já começou (algum jogo já passou do horário).
  function currentRound() {
    var now = Date.now(), r = 1;
    site.jogos.forEach(function (j) { if ((j.status !== 'TIMED' && j.status !== 'SCHEDULED') || Date.parse(j.data) <= now) r = Math.max(r, j.rodada); });
    return r;
  }

  // Próximos jogos: tudo o que ainda não acabou (inclusive adiados), em ordem de data.
  function roundGames() {
    var r = currentRound();
    var pend = site.jogos.filter(function (j) { return j.status !== 'FINISHED' && j.rodada <= r + 1; });
    pend.sort(function (a, b) { return Date.parse(a.data) - Date.parse(b.data); });
    var all = site.jogos.filter(function (j) { return j.rodada >= r - 1; });
    return {rodada: r, jogos: pend, todos: all};
  }

  // Melhores momentos: jogos encerrados da rodada anterior e da atual (e adiados jogados desde o início da anterior).
  // A rodada anterior só sai quando a próxima começa.
  function highlightGames() {
    // estadual: jogos encerrados dos últimos 10 dias
    if (COMP !== 'serieA') {
      var now = Date.now(), out = [];
      shownEst.forEach(function (c) { (c.jogos || []).forEach(function (j) {
        if (j.status === 'FINISHED' && now - Date.parse(j.data) < 10 * 86400000) out.push(j);
      }); });
      return out.sort(function (a, b) { return Date.parse(b.data) - Date.parse(a.data); });
    }
    var r = currentRound();
    var prev = site.jogos.filter(function (j) { return j.rodada === r - 1; });
    var since = prev.length ? Math.min.apply(null, prev.map(function (j) { return Date.parse(j.data); })) : 0;
    var list = site.jogos.filter(function (j) {
      return j.status === 'FINISHED' && (j.rodada >= r - 1 || Date.parse(j.data) >= since);
    });
    // do mais recente (esquerda) para o mais antigo (direita)
    list.sort(function (a, b) { return Date.parse(b.data) - Date.parse(a.data); });
    return list;
  }

  function hlScroll(col) {
    var n = $('highlights').children.length;
    var max = Math.max(0, n * 486 - 26 - 1728);
    var shift = Math.max(0, Math.min(max, (col - 2) * 486));
    $('highlights').style.transform = 'translateX(' + (-shift) + 'px)';
  }

  function drawHighlights() {
    var box = $('highlights'); box.innerHTML = '';
    // só a prévia do vídeo (sem placar nem escudos); jogo sem vídeo postado ainda não aparece
    var list = highlightGames().filter(function (j) { return j.video; });
    list.forEach(function (j) {
      var c = el('div', 'hl');
      c.innerHTML = '<div class="th"><img src="https://i.ytimg.com/vi/' + esc(j.video) + '/hqdefault.jpg"><span class="play">▶</span></div>';
      c._act = function () { if (j.video) openApp('youtube', j.video); else toast('Vídeo ainda não foi postado'); };
      c.onclick = c._act;
      box.appendChild(c);
    });
    // começa no mais recente, à esquerda; ▶ vai para os mais antigos
    if (memory[HL] == null || memory[HL] >= list.length) memory[HL] = 0;
    if (cur.row !== HL) hlScroll(memory[HL]);
    var r = currentRound();
    $('hlTitle').textContent = COMP === 'serieA' ? 'Melhores momentos · Rodadas ' + (r - 1) + ' e ' + r : 'Melhores momentos';
    // sem vídeo nenhum, a fileira some
    box.parentNode.style.display = list.length ? '' : 'none';
  }

  function featured(list) {
    var live = list.filter(function (j) { return LIVE[j.status]; })[0];
    if (live) return live;
    var next = list.filter(function (j) { return j.status !== 'FINISHED'; })[0];
    if (next) return next;
    return list[list.length - 1];
  }

  var DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function when(j) {
    var d = new Date(j.data), now = new Date();
    var day = d.toDateString() === now.toDateString() ? 'Hoje' :
      new Date(now.getTime() + 86400000).toDateString() === d.toDateString() ? 'Amanhã' :
      DOW[d.getDay()] + ', ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
    return day + ' · ' + pad(d.getHours()) + 'h' + pad(d.getMinutes());
  }

  // Opções de "onde assistir" de um jogo: [{label, sub, act}]
  function options(j) {
    var out = [];
    if (j.status === 'FINISHED') {
      if (j.video) out.push({label: 'Melhores momentos', sub: 'YouTube', act: function () { openApp('youtube', j.video); }});
      return out;
    }
    var lives = j.lives || {};
    (j.canais || []).forEach(function (c) {
      var m = CHANNELS[String(c).toLowerCase()];
      if (!m) return;
      var vid = m.yt ? (lives[c] || null) : null;
      out.push({label: c, sub: m.sub || '', act: function () { openApp(m.app, vid); }});
    });
    return out;
  }

  function teamLine(id, goals) {
    var t = teams[id] || {nome: '?', escudo: ''};
    return '<div class="line"><img src="' + esc(t.escudo) + '"><span class="nm">' + esc(t.nome) + '</span><span class="g">' +
      (goals == null ? '' : goals) + '</span></div>';
  }

  // Entre temporadas: sem jogos pela frente. Mostra o campeão (ou a data de início da próxima, quando já houver jogos marcados).
  // Estadual sem jogo nos próximos dias (ou temporada ainda não divulgada)
  function drawEstEmpty() {
    var c = shownEst[0], nome = c ? c.nome : (COMP === 'carioca' ? 'Campeonato Carioca' : 'Paulistão');
    var now = Date.now(), next = null;
    (c ? c.jogos : []).forEach(function (j) { var t = Date.parse(j.data); if (t > now && (!next || t < Date.parse(next.data))) next = j; });
    $('heroTag').textContent = nome;
    $('heroMatch').innerHTML = '';
    if (next) { var d = new Date(Date.parse(next.data)); $('heroInfo').textContent = 'Próximo jogo em ' + d.getDate() + ' de ' + MESES[d.getMonth()] + '.'; }
    else $('heroInfo').textContent = 'A tabela de jogos ainda não foi divulgada.';
    $('heroBtns').innerHTML = '';
    document.documentElement.style.setProperty('--c1', {carioca: '#6b1d1d', ucl: '#1b2f6b', premier: '#3d1a6b', laliga: '#6b1d1d'}[COMP] || '#3a3d48');
    document.documentElement.style.setProperty('--c2', '#2a2140');
  }

  function drawOffSeason() {
    var list = site.times.slice().sort(function (x, y) { return x.pos - y.pos; });
    var ano = String(site.temporada.inicio || '').slice(0, 4);
    var all = site.jogos.slice().sort(function (x, y) { return Date.parse(x.data) - Date.parse(y.data); });
    var acabou = all.length && all.every(function (j) { return j.status === 'FINISHED'; });
    var c = list[0] || {};
    if (acabou) {
      $('heroTag').textContent = 'Fim do Brasileirão ' + ano;
      $('heroMatch').innerHTML = '<div class="team"><img src="' + esc(c.escudo) + '">' + esc(c.nome) + '</div>';
      $('heroInfo').textContent = 'Campeão com ' + c.pts + ' pontos · Até a próxima temporada!';
    } else {
      $('heroTag').textContent = 'Brasileirão ' + ano;
      $('heroMatch').innerHTML = '';
      $('heroInfo').textContent = 'A tabela de jogos ainda não foi divulgada.';
    }
    $('heroBtns').innerHTML = '';
    document.documentElement.style.setProperty('--c1', COLORS[c.sigla] || '#1d3b2a');
    document.documentElement.style.setProperty('--c2', '#2a2140');
  }

  function drawHero(j) {
    var h = teams[j.casa] || {}, a = teams[j.fora] || {};
    var live = LIVE[j.status], fin = j.status === 'FINISHED';
    $('heroTag').innerHTML = live ? '<span class="live">Ao vivo</span> · ' + esc(label(j)) :
      (fin ? 'Encerrado · ' : 'Próximo jogo · ') + esc(label(j));
    var mid = (live || fin) ? '<div class="score">' + (j.gols_casa == null ? 0 : j.gols_casa) + ' – ' + (j.gols_fora == null ? 0 : j.gols_fora) + '</div>' : '<div class="vs">×</div>';
    $('heroMatch').innerHTML = '<div class="team"><img src="' + esc(h.escudo) + '">' + esc(h.nome) + '</div>' + mid +
      '<div class="team">' + esc(a.nome) + '<img src="' + esc(a.escudo) + '"></div>';
    var info = fin ? 'Resultado final' : when(j);
    if (j.canais && j.canais.length && !fin) info += ' · ' + j.canais.join(', ');
    $('heroInfo').textContent = info;
    var btns = $('heroBtns'); btns.innerHTML = '';
    options(j).forEach(function (o) {
      var b = el('div', 'btn', '▶ ' + esc(o.label) + (o.sub ? ' <span class="sub">' + esc(o.sub) + '</span>' : ''));
      b._act = o.act; b.onclick = o.act; btns.appendChild(b);
    });
    document.documentElement.style.setProperty('--c1', COLORS[h.sigla] || '#1d3b2a');
    document.documentElement.style.setProperty('--c2', COLORS[a.sigla] || '#2a2140');
  }

  function drawMatches(r) {
    $('roundTitle').textContent = 'Próximos jogos';
    drawMatchRow('matches', COMP === 'serieA' ? r.jogos : []);
    for (var i = 0; i < 2; i++) {
      var c = shownEst[i], box = $('est' + i);
      if (!c) { box.innerHTML = ''; box.parentNode.style.display = 'none'; continue; }
      $('est' + i + 'Title').textContent = 'Jogos';
      drawMatchRow('est' + i, estGames(c));
    }
  }

  function drawMatchRow(id, jogos) {
    var box = $(id); box.innerHTML = '';
    box.parentNode.style.display = jogos.length ? '' : 'none';
    jogos.forEach(function (j) {
      var live = LIVE[j.status], fin = j.status === 'FINISHED';
      var c = el('div', 'match');
      var right = live ? '<span class="live">● AO VIVO</span>' : fin ? 'Encerrado' : '';
      c.innerHTML = '<div class="rd">' + esc(j.camp ? (j.fase || j.camp) : 'Rodada ' + j.rodada) + '</div><div class="when"><span>' + (fin || live ? (fin ? when(j).split(' · ')[0] : 'Agora') : when(j)) + '</span>' + right + '</div>' +
        teamLine(j.casa, (fin || live) ? (j.gols_casa == null ? 0 : j.gols_casa) : null) +
        teamLine(j.fora, (fin || live) ? (j.gols_fora == null ? 0 : j.gols_fora) : null) +
        '<div class="chips">' + (fin ? ((j.video ? '<span class="chip hl">▶ Melhores momentos</span>' : '')) :
          (j.canais || []).map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('')) + '</div>';
      c._act = function () { chooseFor(j); }; c.onclick = c._act;
      box.appendChild(c);
    });
  }

  function chooseFor(j) {
    var o = options(j);
    if (!o.length) { toast(j.status === 'FINISHED' ? 'Melhores momentos ainda não disponíveis' : 'Transmissão ainda não divulgada'); return; }
    if (o.length === 1) { o[0].act(); return; }
    var h = teams[j.casa] || {}, a = teams[j.fora] || {};
    $('modalTitle').textContent = h.nome + ' × ' + a.nome + ' — onde assistir';
    var box = $('modalBtns'); box.innerHTML = '';
    o.forEach(function (x) {
      var b = el('div', 'btn', esc(x.label) + (x.sub ? ' <span class="sub">' + esc(x.sub) + '</span>' : ''));
      b._act = function () { closeModal(); x.act(); }; b.onclick = b._act; box.appendChild(b);
    });
    modalOpen = true; modalSel = 0; $('modal').className = 'on'; paintModal();
  }
  function paintModal() { var b = $('modalBtns').children; for (var i = 0; i < b.length; i++) b[i].className = 'btn' + (i === modalSel ? ' focus' : ''); }
  function closeModal() { modalOpen = false; $('modal').className = ''; }

  function zone(pos) { return pos <= 4 ? 'lib' : pos <= 6 ? 'pre' : pos <= 12 ? 'sul' : pos >= 17 ? 'reb' : ''; }

  // Classificação do estadual na tela: [{grupo, times}] (vazia antes do primeiro jogo)
  function estTable() { var c = shownEst[0]; return c && c.tabela ? c.tabela : []; }

  function drawTable() {
    var br = COMP === 'serieA';
    var list = site.times.slice().sort(function (a, b) { return a.pos - b.pos; });
    var head = '<div class="tr head"><span class="p">#</span><span class="t" style="margin-left:50px">Clube</span><span class="n">P</span><span class="n">J</span><span class="n">V</span><span class="n">SG</span><span class="f">Últimos</span></div>';
    function col(part, titulo) {
      return '<div class="col">' + (titulo ? '<div class="grp">' + esc(titulo) + '</div>' : '') + head + part.map(function (t) {
        var forma = String(t.forma || '').slice(-5).split('').map(function (r) { return '<b class="' + r + '"></b>'; }).join('');
        return '<div class="tr ' + (br ? zone(t.pos) : '') + '"><span class="p"><i></i>' + t.pos + '</span><img src="' + esc(t.escudo) + '"><span class="t">' + esc(t.nome) +
          '</span><span class="n pts">' + t.pts + '</span><span class="n">' + t.j + '</span><span class="n">' + t.v + '</span><span class="n">' + t.sg +
          '</span><span class="f">' + forma + '</span></div>';
      }).join('') + '</div>';
    }
    if (br) { $('table').innerHTML = col(list.slice(0, 10)) + col(list.slice(10)); $('tableWrap').parentNode.style.display = ''; }
    else {
      // estadual: um grupo por coluna; tabela única é dividida ao meio, como a do Brasileirão
      var g = estTable(), html = '';
      if (g.length === 1) { var ts = g[0].times, m = Math.ceil(ts.length / 2); html = col(ts.slice(0, m)) + col(ts.slice(m)); }
      else g.forEach(function (x) { html += col(x.times, x.grupo); });
      $('table').innerHTML = html;
      $('tableWrap').parentNode.style.display = html ? '' : 'none';
    }
    $('table')._act = function () {};
    var up = new Date(site.atualizado);
    $('foot').textContent = 'Dados do Lima Score · atualizado às ' + pad(up.getHours()) + 'h' + pad(up.getMinutes()) + ' · Desenvolvido por MLima';
  }

  function lastAndNext(id) {
    var mine = site.jogos.filter(function (j) { return j.casa === id || j.fora === id; });
    mine.sort(function (x, y) { return Date.parse(x.data) - Date.parse(y.data); });
    var last = null, next = null, live = null;
    mine.forEach(function (j) {
      if (LIVE[j.status]) live = j;
      else if (j.status === 'FINISHED') last = j;
      else if (!next) next = j;
    });
    return {last: last, next: next, live: live};
  }

  function vsLine(j, id) {
    var oth = teams[j.casa === id ? j.fora : j.casa] || {};
    return '· × <img src="' + esc(oth.escudo) + '">' + esc(oth.nome) + (j.casa === id ? '' : ' <span style="opacity:.6">(fora)</span>');
  }

  var jogs = null;
  // líderes de um quesito; empatados aparecem juntos (até 2 nomes)
  function lideres(campo) {
    var base = jogs ? jogs.map(function (x) { return {nome: x.nome, time: x.clube, v: campo === 'gols' ? x.gols : x.assist}; })
      : (site.jogadores || []).map(function (x) { return {nome: x.nome, time: x.time, v: campo === 'gols' ? x.gols : x.assistencias}; });
    var max = 0;
    base.forEach(function (x) { if ((x.v || 0) > max) max = x.v; });
    if (!max) return null;
    return {v: max, quem: base.filter(function (x) { return x.v === max; }).sort(function (a, b) { return a.nome < b.nome ? -1 : 1; })};
  }
  function linhaLider(rotulo, l, sufixo) {
    if (!l) return '';
    var q = l.quem, mostra = q.slice(0, 2);
    var imgs = mostra.map(function (x) { return '<img src="' + esc((teams[x.time] || {}).escudo) + '">'; }).join('');
    var nomes = mostra.map(function (x) { return esc(x.nome); }).join(' e ') + (q.length > 2 ? ' e mais ' + (q.length - 2) : '');
    return '<div class="ln"><div class="k">' + rotulo + '</div><div class="v">' + imgs + nomes + ' · <b>' + l.v + ' ' + sufixo + '</b></div></div>';
  }

  // Resumo do estadual: o líder (de cada grupo, quando houver grupos)
  function drawEstSummary() {
    var box = $('myteam'), g = estTable(), c = shownEst[0];
    if (!g.length || !c) { box.innerHTML = ''; box.style.display = 'none'; return; }
    var html = '<div class="hd"><img src="logo-marca.svg"><div><div class="lbl">Resumo</div><div class="nm">' + esc(c.curto || c.nome) + ' agora</div></div></div>';
    g.forEach(function (x) {
      var l = x.times[0];
      html += '<div class="ln"><div class="k">Líder' + (x.grupo ? ' do ' + esc(x.grupo) : '') + '</div><div class="v"><img src="' + esc(l.escudo) + '">' +
        esc(l.nome) + ' · <b>' + l.pts + ' pts</b></div></div>';
    });
    box.innerHTML = html; box.style.display = '';
  }

  function drawGeneral() {
    var box = $('myteam');
    var list = site.times.slice().sort(function (x, y) { return x.pos - y.pos; });
    var lider = list[0];
    var html = '<div class="hd"><img src="logo-marca.svg"><div><div class="lbl">Resumo</div><div class="nm">Brasileirão agora</div></div></div>';
    html += '<div class="ln"><div class="k">Líder</div><div class="v"><img src="' + esc(lider.escudo) + '">' + esc(lider.nome) + ' · <b>' + lider.pts + ' pts</b></div></div>';
    var g = lideres('gols'), a = lideres('assist');
    html += linhaLider(g && g.quem.length > 1 ? 'Artilheiros' : 'Artilheiro', g, 'gols');
    html += linhaLider(a && a.quem.length > 1 ? 'Líderes em assistências' : 'Líder em assistências', a, 'assist.');
    box.innerHTML = html; box.style.display = '';
  }

  function drawMyTeam() {
    var t = teams[MEU_TIME]; var box = $('myteam');
    if (!t) { drawGeneral(); return; }
    var ln = lastAndNext(MEU_TIME);
    var forma = String(t.forma || '').slice(-5).split('').map(function (r) { return '<i class="' + r + '"></i>'; }).join('');
    var html = '<div class="hd"><img src="' + esc(t.escudo) + '"><div><div class="lbl">Meu time</div><div class="nm">' + esc(t.nome) + '</div></div></div>' +
      '<div class="st"><span><b>' + t.pos + 'º</b> lugar</span><span><b>' + t.pts + '</b> pts</span><span class="fm">' + forma + '</span></div>';
    function score(j) {
      var h = teams[j.casa] || {}, a = teams[j.fora] || {};
      return '<img src="' + esc(h.escudo) + '">' + esc(h.sigla) + ' <b>' + (j.gols_casa || 0) + ' × ' + (j.gols_fora || 0) + '</b> ' + esc(a.sigla) + '<img src="' + esc(a.escudo) + '">';
    }
    if (ln.live) html += '<div class="ln"><div class="k"><span class="live">● Ao vivo agora</span></div><div class="v">' + score(ln.live) + '</div></div>';
    else if (ln.last) html += '<div class="ln"><div class="k">Último jogo</div><div class="v">' + score(ln.last) + '</div></div>';
    if (ln.next) html += '<div class="ln"><div class="k">Próximo jogo · Rodada ' + ln.next.rodada + '</div><div class="v">' + when(ln.next) + ' ' + vsLine(ln.next, MEU_TIME) +
      '</div><div class="v">' + (ln.next.canais || []).map(function (c) { return '<span class="chip">' + esc(c) + '</span>'; }).join('') + '</div></div>';
    html += '<div class="pick btn" id="pickBtn">Trocar time</div>';
    box.innerHTML = html; box.style.display = '';
    $('pickBtn')._act = openPicker;
  }

  // ---------- Escolha do time ----------
  var picking = false, pickSel = 0, pickItems = [];
  function openPicker() {
    var list = site.times.slice().sort(function (x, y) { return x.nome < y.nome ? -1 : 1; });
    var g = $('pickGrid'); g.innerHTML = ''; pickItems = [];
    var none = el('div', 'pt none', '<span>Nenhum time<br><small>modo geral</small></span>'); none._id = 0; g.appendChild(none); pickItems.push(none);
    list.forEach(function (t) {
      var c = el('div', 'pt', '<img src="' + esc(t.escudo) + '"><span>' + esc(t.nome) + '</span>'); c._id = t.id; g.appendChild(c); pickItems.push(c);
    });
    pickSel = 0;
    for (var i = 0; i < pickItems.length; i++) if (pickItems[i]._id === MEU_TIME) pickSel = i;
    picking = true; $('picker').className = 'on'; paintPicker();
  }
  function paintPicker() { pickItems.forEach(function (e, i) { e.className = e.className.replace(/ ?focus/g, '') + (i === pickSel ? ' focus' : ''); }); }
  function choose(id) {
    MEU_TIME = id; TEAM_SET = true;
    try { localStorage.setItem('limatv.time', String(id)); } catch (e) {}
    picking = false; $('picker').className = ''; drawAll();
    toast(id ? 'Meu time: ' + teams[id].nome : 'Modo geral, sem time');
  }

  // Dois ou mais jogos ao vivo: o topo vira o placar da rodada ao vivo.
  function drawLive(list) {
    var live = list.filter(function (j) { return LIVE[j.status]; });
    var board = $('liveBoard'); board.innerHTML = '';
    if (live.length < 2) { document.body.className = document.body.className.replace(/ ?live/g, ''); return false; }
    if (document.body.className.indexOf('live') < 0) document.body.className += ' live';
    live.sort(function (x, y) { return (y.casa === MEU_TIME || y.fora === MEU_TIME) - (x.casa === MEU_TIME || x.fora === MEU_TIME); });
    $('heroTag').innerHTML = '<span class="live">Ao vivo agora</span> · ' + live.length + ' jogos';
    live.slice(0, 6).forEach(function (j) {
      var h = teams[j.casa] || {}, a = teams[j.fora] || {};
      var mine = j.casa === MEU_TIME || j.fora === MEU_TIME;
      var c = el('div', 'lv' + (mine ? ' mine' : ''));
      c.innerHTML = '<div class="r"><img src="' + esc(h.escudo) + '"><span class="n">' + esc(h.nome) + '</span><span class="g">' + (j.gols_casa || 0) + '</span></div>' +
        '<div class="r"><img src="' + esc(a.escudo) + '"><span class="n">' + esc(a.nome) + '</span><span class="g">' + (j.gols_fora || 0) + '</span></div>' +
        '<div class="f"><span class="on">● AO VIVO</span><span>' + esc((j.canais || []).join(' · ')) + '</span></div>';
      c._act = function () { chooseFor(j); }; c.onclick = c._act;
      board.appendChild(c);
    });
    var c1 = COLORS[(teams[live[0].casa] || {}).sigla], c2 = COLORS[(teams[live[0].fora] || {}).sigla];
    document.documentElement.style.setProperty('--c1', c1 || '#1d3b2a');
    document.documentElement.style.setProperty('--c2', c2 || '#2a2140');
    return true;
  }

  function drawAll() {
    if (!site) return;
    regTeams();
    if (hubLevel) showHub(hubLevel, ($('hubGrid').children[hubSel] || {})._card ? $('hubGrid').children[hubSel]._card.key : null);
    var showBR = COMP === 'serieA';
    shownEst = est.filter(function (c) { return c.id === COMP; });
    document.body.classList[showBR ? 'remove' : 'add']('estview');
    var r = roundGames();
    var eg = [];
    shownEst.forEach(function (c) { eg = eg.concat(estGames(c)); });
    var pool = showBR ? r.jogos.slice() : eg.filter(function (j) { return j.status !== 'FINISHED'; });
    pool.sort(function (a, b) { return Date.parse(a.data) - Date.parse(b.data); });
    var fj = featured(pool);
    if (fj) drawHero(fj); else if (showBR) drawOffSeason(); else drawEstEmpty();
    drawLive(showBR ? r.jogos : eg);
    if (showBR) drawMyTeam(); else drawEstSummary();
    drawMatches(r);
    drawHighlights();
    // Ao descer para os jogos, o foco começa no próximo jogo (os resultados recentes ficam à esquerda).
    drawTable();
    collect(); paint();
  }

  // ---------- Navegação pelo controle ----------
  function collect() {
    rows = [
      [].slice.call((document.body.className.indexOf('live') >= 0 ? $('liveBoard') : $('heroBtns')).children),
      [].slice.call($('dock').children),
      [].slice.call($('matches').children),
      [].slice.call($('est0').children),
      [].slice.call($('est1').children),
      [].slice.call($('highlights').children),
      [$('table')]
    ];
    // fileiras escondidas (sem vídeos ou sem tabela) não recebem o foco
    if (!$('highlights').children.length) rows[5] = [];
    if (!$('table').children.length) rows[6] = [];
    if (!rows[cur.row] || !rows[cur.row].length) cur.row = topRow();
    if (cur.col >= rows[cur.row].length) cur.col = rows[cur.row].length - 1;
  }

  function topRow() { for (var i = 0; i < rows.length; i++) if (rows[i].length) return i; return 0; }

  var focused = null;
  function paint() {
    // Rolagem vertical: o topo fica parado até sair do dock.
    var tgt = [null, null, $('matches'), $('est0'), $('est1'), $('highlights'), $('table')][cur.row];
    // a primeira fileira com foco não rola a página (o destaque do topo continua à vista)
    var first = cur.row === topRow();
    var y = tgt && cur.row >= 2 && !first ? -(tgt.parentNode.offsetTop - 70) : 0;
    var el = rows[cur.row] && rows[cur.row][cur.col];
    if (focused !== el || (el && el.className.indexOf(' focus') < 0)) {
      if (focused) focused.className = focused.className.replace(/ ?focus/g, '');
      if (el && el.className.indexOf(' focus') < 0) el.className += ' focus';
      focused = el;
    }
    $('page').style.transform = 'translateY(' + y + 'px)';
    $('brand').style.opacity = cur.row >= 2 && !first ? 0 : 1;
    // Rolagem horizontal dos jogos
    if (cur.row === HL) hlScroll(cur.col);
    if (cur.row >= 2 && cur.row <= 4) {
      var shift = Math.max(0, cur.col - 2) * 486;
      tgt.style.transform = 'translateX(' + (-shift) + 'px)';
    }
  }

  function move(dr, dc) {
    if (dc) {
      var n = rows[cur.row].length;
      cur.col = Math.max(0, Math.min(n - 1, cur.col + dc));
    } else {
      var r = cur.row + dr;
      while (r >= 0 && r < rows.length && !rows[r].length) r += dr;
      if (r < 0 || r >= rows.length) return;
      memory[cur.row] = cur.col;
      cur.row = r;
      cur.col = Math.min(memory[r] != null ? memory[r] : 0, rows[r].length - 1);
    }
    paint();
  }

  // Segurar a seta do controle dispara dezenas de teclas por segundo; a TV não acompanha
  // e a navegação "engasga". Aceita no máximo uma seta a cada 90 ms.
  var lastArrow = 0;
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, K = TV.keys;
    if (k === K.left || k === K.right || k === K.up || k === K.down) {
      var agora = Date.now();
      if (agora - lastArrow < 90) { e.preventDefault(); return; }
      lastArrow = agora;
    }
    if (hubLevel) { if (hubKey(k, K)) e.preventDefault(); return; }
    if (picking) {
      var cols = 7, n2 = pickItems.length;
      if (k === K.left) pickSel = Math.max(0, pickSel - 1);
      else if (k === K.right) pickSel = Math.min(n2 - 1, pickSel + 1);
      else if (k === K.up) pickSel = Math.max(0, pickSel - cols);
      else if (k === K.down) pickSel = Math.min(n2 - 1, pickSel + cols);
      else if (k === K.ok) { choose(pickItems[pickSel]._id); e.preventDefault(); return; }
      else if ((k === K.back || k === 27 || k === 8) && TEAM_SET) { picking = false; $('picker').className = ''; }
      else return;
      paintPicker(); e.preventDefault(); return;
    }
    if (modalOpen) {
      var n = $('modalBtns').children.length;
      if (k === K.left) modalSel = Math.max(0, modalSel - 1);
      else if (k === K.right) modalSel = Math.min(n - 1, modalSel + 1);
      else if (k === K.ok) { $('modalBtns').children[modalSel]._act(); return; }
      else if (k === K.back || k === 27 || k === 8) closeModal();
      else return;
      paintModal(); e.preventDefault(); return;
    }
    if (k === K.left) move(0, -1);
    else if (k === K.right) move(0, 1);
    else if (k === K.up) move(-1, 0);
    else if (k === K.down) move(1, 0);
    else if (k === K.ok) { var t = rows[cur.row][cur.col]; if (t && t._act) t._act(); }
    else if (k === K.back || k === 27 || k === 8) {
      var top = topRow();
      if (cur.row !== top) { cur.row = top; cur.col = memory[top] || 0; paint(); } else showHub(levelOf(COMP), COMP);
    } else return;
    e.preventDefault();
  });

  // ---------- Encaixe na tela ----------
  // Desenhada em 1920x1080 e ampliada/reduzida para o tamanho real que a TV dá ao app (720p, 1080p ou 4K).
  function fit() {
    var w = window.innerWidth || document.documentElement.clientWidth || 1920;
    var h = window.innerHeight || document.documentElement.clientHeight || 1080;
    var s = Math.min(w / 1920, h / 1080);
    var st = $('stage');
    st.style.transform = 'translate(' + Math.round((w - 1920 * s) / 2) + 'px,' + Math.round((h - 1080 * s) / 2) + 'px) scale(' + s + ')';
  }
  fit(); window.addEventListener('resize', fit); setTimeout(fit, 500); setTimeout(fit, 2000);

  // ---------- Início ----------
  tick(); setInterval(tick, 5000);
  try { var cached = localStorage.getItem('limatv.site'); if (cached) { site = JSON.parse(cached); site.times.forEach(function (t) { teams[t.id] = t; }); } } catch (e) {}
  // Ao abrir, mostra a pré-tela com a última escolha já selecionada.
  showHub('regioes', COMP ? levelOf(COMP) : 'brasil');
  loadApps(function () { drawDock(); collect(); paint(); drawAll(); loadData(); });
  // Ao voltar de um app, atualiza na hora.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { tick(); loadData(); } });
})();
