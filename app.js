/* Lima Score — app */
(function () {
  'use strict';

  const DATA_URL = 'data/site.json';
  const TZ = 'America/Sao_Paulo';
  let D = null;           // dados do site
  let N = null;           // notícias
  let T = {};             // times por id
  let E = null;           // estatísticas e lances dos jogos
  let P = null;           // jogadores (números da temporada, ESPN)
  let JAN = null;         // janela de transferências (data/janela.json)
  let FICM = null;        // fichas dos jogadores de outras ligas sugeridos na Janela
  let FIC = null;         // ficha estilo scout de cada jogador (data/fichas.json)
  let HL = null;          // vídeo de highlights de cada jogador (data/highlights.json)
  let FOTOS = {};         // fotos com licença livre (Wikimedia Commons): data/fotos.json
  let estado = { rodada: null, artilharia: 'clube', tabela: 'classificacao', clubeNoticias: 'todos', arb: 'arbitros', arbClube: null, arbAberto: null, cen: null, pano: 'titulo' };

  // ---------- utilidades
  const $ = (s, r = document) => r.querySelector(s);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(k));
    return e;
  }
  const pct = (v) => {
    if (v == null) return '—';
    // 100% só quando é certeza matemática (o robô manda 100 só nesse caso); perto disso, sem arredondar para cima
    if (v >= 100) return '100%';
    if (v > 99) return (Math.floor(v * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
    if (v <= 0) return '0%';
    if (v < 0.05) return '<0,1%';
    return (Math.floor(v * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  };
  const n1 = (v) => (+v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dataHora = (iso) => {
    const d = new Date(iso);
    const dia = d.toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' });
    const h = d.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
    return `${dia.replace('.', '')} · ${h}`;
  };
  const sgTxt = (v) => (v > 0 ? '+' + v : String(v));

  function escudo(id, size) {
    const t = T[id];
    const cls = 'crest' + (size ? ' ' + size : '');
    if (!t) return el('span', { class: cls });
    const img = el('img', { class: cls, src: t.escudo, alt: '', loading: 'lazy', width: 24, height: 24 });
    img.addEventListener('error', () => {
      const fb = el('span', { class: cls + ' crest-fb', 'aria-hidden': 'true', text: t.sigla });
      img.replaceWith(fb);
    });
    return img;
  }
  function timeLink(id, size) {
    const t = T[id];
    return el('a', { class: 'team', href: '#clube-' + id }, escudo(id, size), el('span', { text: t ? t.nome : '?' }));
  }
  function timeLinkSigla(id) {
    const t = T[id];
    return el('a', { class: 'team sigla', href: '#clube-' + id, 'aria-label': t ? t.nome : '', title: t ? t.nome : '' },
      escudo(id, 'tb'), el('span', { class: 'sigla-time', text: t ? t.sigla : '' }), D ? placarAoVivo(id) : null);
  }
  // altura da barra do topo, para o que fica fixo logo abaixo dela
  function alturaTopo() {
    const tb = document.querySelector('.topbar');
    if (tb) document.documentElement.style.setProperty('--topo-h', tb.offsetHeight + 'px');
  }
  // vagas de hoje (mudam com a final da Liberta e com o rebaixamento do Grêmio): vêm de data/vagas.json pelo robô
  const VG = () => (D && D.vagas) || { grupos: 4, pre: 2, sul: 6, excluido: null };
  const ord = (n) => n + 'º';
  function zona(pos) {
    const v = VG();
    if (pos >= 17) return 'reb';
    return pos <= v.grupos ? 'lib' : pos <= v.grupos + v.pre ? 'pre' : pos <= v.grupos + v.pre + v.sul ? 'sul' : 'mid';
  }
  // zona de cada clube numa lista já ordenada: o clube com vaga pela Copa do Brasil é pulado na contagem
  function zonasDaLista(lista) {
    const v = VG(), m = {};
    let k = 0;
    lista.forEach((id, i) => {
      if (i + 1 >= 17) { m[id] = 'reb'; return; }
      if (id === v.excluido) { m[id] = 'lib'; return; }
      m[id] = zona(++k);
    });
    return m;
  }
  function textoVagas() {
    const v = VG(), g = v.grupos, p = v.pre, s = v.sul;
    const partes = [`Hoje: ${ord(1)} ao ${ord(g)} na fase de grupos da Liberta, ${ord(g + 1)}${p > 1 ? ' e ' + ord(g + p) : ''} na Pré-Liberta e ${ord(g + p + 1)} ao ${ord(g + p + s)} na Sula (G-${g + p}).`];
    const ex = v.excluido && T[v.excluido];
    if (v.copa && v.copa.time && T[v.copa.time]) {
      const n = T[v.copa.time].nome;
      partes.push(v.copa.rebaixado_hoje
        ? `O ${n} está no Z4: se cair, perde a vaga da Copa do Brasil e ela desce para a tabela (já contado acima).`
        : v.copa.chance_cair === 0
          ? `O ${n} tem vaga na fase de grupos pela Copa do Brasil (escapou do rebaixamento) e é pulado na contagem.`
          : `O ${n} tem vaga pela Copa do Brasil e é pulado na contagem; se cair, a vaga desce para a tabela.`);
    }
    const L = v.libertadores;
    if (L && L.time && T[L.time]) {
      const n = T[L.time].nome;
      if (L.resultado === true) partes.push(`O ${n} foi campeão da Liberta: a vaga de campeão desceu para a tabela (já contado acima).`);
      else if (L.resultado == null) partes.push(`Se o ${n} for campeão da Liberta (${L.data ? L.data.split('-').reverse().slice(0, 2).join('/') : 'final'}), abre mais uma vaga na fase de grupos e a linha desce uma posição.`);
    }
    if (v.dist) {
      const d = Object.entries(v.dist).filter(([, x]) => x >= 0.5).map(([k, x]) => `${k.replace('G', 'G-')} ${pct(x)}`);
      if (d.length > 1) partes.push('Chance de cada cenário no fim: ' + d.join(' · ') + '.');
    }
    return partes.filter(Boolean).join(' ');
  }
  function heat(v, cor) {
    const s = el('span', { class: 'heat num', text: pct(v) });
    if (v > 0) s.style.background = `color-mix(in srgb, ${cor} ${Math.round(6 + v * 0.45)}%, transparent)`;
    return s;
  }
  function forma(str) {
    return el('span', { class: 'forma', 'aria-label': 'Últimos jogos: ' + str.split('').map((c) => ({ V: 'vitória', E: 'empate', D: 'derrota' })[c]).join(', ') },
      str.split('').map((c) => el('i', { class: c, text: c })));
  }
  function secHead(eyebrow, titulo, texto, h = 'h2') {
    return el('header', { class: 'sec-head' },
      eyebrow && el('div', { class: 'eyebrow', text: eyebrow }),
      el(h, { text: titulo }),
      texto && el('p', { text: texto }));
  }
  const encerrado = (j) => j.status === 'FINISHED';
  // minuto do jogo: usa a hora em que o tempo atual começou (vinda da ESPN); sem ela, estima pelo horário do jogo
  function minuto(j) {
    if (j.status === 'PAUSED' || j.intervalo) return 'Intervalo';
    if (j.ancora && (j.periodo === 1 || j.periodo === 2)) {
      const dec = Math.floor((Date.now() - new Date(j.ancora).getTime()) / 60000) + 1;
      if (j.periodo === 1) return dec <= 45 ? dec + "'" : "45+" + Math.min(dec - 45, 15) + "'";
      return 45 + dec <= 90 ? (45 + dec) + "'" : "90+" + Math.min(45 + dec - 90, 15) + "'";
    }
    const m = (Date.now() - new Date(j.data).getTime()) / 60000;
    if (m < 1) return "1'";
    if (m <= 45) return Math.ceil(m) + "'";
    if (m <= 62) return 'Intervalo';
    const s2 = Math.ceil(m - 17);
    return s2 <= 90 ? s2 + "'" : "90+'";
  }
  function placarAoVivo(id) {
    const j = D.jogos.find((x) => aoVivo(x) && (x.casa === id || x.fora === id));
    if (!j || j.gols_casa == null) return null;
    const meu = j.casa === id ? j.gols_casa : j.gols_fora, dele = j.casa === id ? j.gols_fora : j.gols_casa;
    const res = meu > dele ? 'V' : meu === dele ? 'E' : 'D';
    const adv = T[j.casa === id ? j.fora : j.casa];
    return el('span', { class: 'mini-live ' + res, title: `Ao vivo contra ${adv ? adv.nome : ''}`, text: `${meu}-${dele}` });
  }
  const aoVivo = (j) => j.status === 'IN_PLAY' || j.status === 'PAUSED';
  // rodada vigente: a menor rodada que ainda tem jogo por acontecer.
  // Jogo adiado para mais de 7 dias depois da data típica da rodada não segura a rodada.
  function rodadaAtual() {
    const tipica = {};
    D.jogos.forEach((j) => { (tipica[j.rodada] = tipica[j.rodada] || []).push(new Date(j.data).getTime()); });
    Object.keys(tipica).forEach((r) => { const v = tipica[r].sort((a, b) => a - b); tipica[r] = v[Math.floor(v.length / 2)]; });
    const pend = D.jogos.filter((j) => !encerrado(j) && new Date(j.data).getTime() <= tipica[j.rodada] + 7 * 864e5);
    if (!pend.length) return 38;
    return Math.min(...pend.map((j) => j.rodada));
  }
  const rebaixadoMatematicamente = (t) => {
    const restam = D.jogos.filter((j) => !encerrado(j) && (j.casa === t.id || j.fora === t.id)).length;
    const corte = D.times.map((x) => x.pts).sort((a, b) => b - a)[15];
    return t.pts + 3 * restam < corte;
  };

  // ---------- cartão de jogo
  function cartaoJogo(j, opts = {}) {
    const p = j.previsao;
    const top = el('div', { class: 'game-top' },
      el('span', { text: dataHora(j.data) }),
      aoVivo(j) ? el('span', { class: 'live-wrap' }, el('span', { class: 'minuto num', 'data-min': j.id, text: minuto(j) }), el('span', { class: 'tag live-tag' }, el('i', { class: 'dot' }), 'Ao vivo'))
        : encerrado(j) ? el('span', { text: 'Encerrado' })
          : opts.destaque ? el('span', { class: 'tag y', text: opts.destaque }) : null);
    let placar;
    if (encerrado(j)) placar = el('div', { class: 'sc final num', text: `${j.gols_casa} × ${j.gols_fora}` });
    else if (aoVivo(j) && j.gols_casa != null) placar = el('div', { class: 'sc live num', text: `${j.gols_casa} × ${j.gols_fora}` });
    else placar = el('div', { class: 'sc vs', 'aria-hidden': 'true', text: '×' });
    const timeCartao = (id) => { const t = T[id]; return el('span', { class: 'team' }, escudo(id, 'md'), el('span', { class: opts.curto ? 'sigla-time' : null, title: opts.curto && t ? t.nome : null, text: t ? (opts.curto ? t.sigla : t.nome) : '?' })); };
    const card = el('article', { class: 'card game clicavel' + (aoVivo(j) ? ' is-live' : ''), tabindex: '0', role: 'link',
      'aria-label': `${T[j.casa] ? T[j.casa].nome : ''} x ${T[j.fora] ? T[j.fora].nome : ''}: ver detalhes do jogo`,
      onclick: (e) => { if (!e.target.closest('a')) location.hash = '#jogo-' + j.id; },
      onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) location.hash = '#jogo-' + j.id; } }, top,
      el('div', { class: 'game-row' + (opts.curto ? ' curto' : '') }, timeCartao(j.casa), placar, timeCartao(j.fora)));
    // vídeos dos gols: só na página da partida
    if (encerrado(j) && j.video) {
      card.append(el('a', { class: 'btn-video', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(j.video), target: '_blank', rel: 'noopener' },
        el('span', { class: 'play', 'aria-hidden': 'true' }), 'Melhores momentos'));
    }
    if (p && !encerrado(j) && !aoVivo(j)) {
      const bar = el('div', { class: 'bar3', role: 'img', 'aria-label': `Mandante ${pct(p.casa)}, empate ${pct(p.empate)}, visitante ${pct(p.fora)}` },
        el('span', { style: `width:${p.casa}%;background:var(--good)` }),
        el('span', { style: `width:${p.empate}%;background:var(--muted)` }),
        el('span', { style: `width:${p.fora}%;background:var(--bad)` }));
      const pr = el('div', { class: 'probs' },
        el('span', null, 'Casa ', el('b', { class: 'num', text: pct(p.casa) })),
        el('span', null, 'Empate ', el('b', { class: 'num', text: pct(p.empate) })),
        el('span', null, 'Fora ', el('b', { class: 'num', text: pct(p.fora) })));
      card.append(bar, pr);
    }
    if (encerrado(j) || aoVivo(j)) card.append(el('a', { class: 'ver-jogo', href: '#jogo-' + j.id }, 'Estatísticas e lances ›'));
    else if (j.provavel) card.append(el('a', { class: 'ver-jogo', href: '#jogo-' + j.id }, 'Escalações ›'));
    if (!encerrado(j)) {
      const tv = el('div', { class: 'tv' }, el('span', { class: 'tv-k', text: 'Onde assistir' }));
      if (j.canais && j.canais.length) j.canais.forEach((c) => {
        const vid = j.lives && j.lives[c];
        const yt = vid ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(vid) : canalYouTube(c);
        tv.append(yt && !encerrado(j)
          ? el('a', { class: 'chip chip-yt', href: yt, target: '_blank', rel: 'noopener', 'aria-label': `Assistir no YouTube (${c})` }, '▶ ' + c)
          : el('span', { class: 'chip', text: c }));
      });
      else tv.append(el('span', { class: 'small', text: 'A definir' }));
      card.append(tv);
    }
    return card;
  }
  const sobrenome = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : p[0] || ''; };
  // canais que transmitem no YouTube: o link /live abre a transmissão que estiver no ar
  const CANAIS_YT = { 'cazetv': 'CazeTV', 'ge tv': 'getv', 'getv': 'getv' };
  function canalYouTube(nome) {
    const k = (nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    return CANAIS_YT[k] ? `https://www.youtube.com/@${CANAIS_YT[k]}/live` : null;
  }
  function chipGol(g, i) {
    const id = typeof g === 'string' ? g : g.id;
    const txt = typeof g === 'object' && g.minuto ? `▶ ${g.minuto} ${sobrenome(g.jogador)}`.trim() : `▶ Gol ${i + 1}`;
    const quem = typeof g === 'object' && g.jogador ? ` de ${g.jogador}` : ` ${i + 1}`;
    return el('a', { class: 'chip chip-gol', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(id), target: '_blank', rel: 'noopener', 'aria-label': `Ver gol${quem} no YouTube` }, txt);
  }

  // ---------- página do jogo
  const ESTAT_LINHAS = [
    ['posse', 'Posse de bola', '%'], ['finalizacoes', 'Finalizações'], ['no_alvo', 'Chutes no gol'],
    ['escanteios', 'Escanteios'], ['faltas', 'Faltas'], ['amarelos', 'Cartões amarelos'], ['vermelhos', 'Cartões vermelhos'],
    ['impedimentos', 'Impedimentos'], ['defesas', 'Defesas do goleiro'], ['passes', 'Passes'], ['precisao_passes', 'Precisão dos passes', '%'],
  ];
  function telaJogo(app, id) {
    const j = D.jogos.find((x) => x.id === id);
    if (!j) { app.append(el('p', { class: 'erro', text: 'Jogo não encontrado.' })); return; }
    const e = E && E.jogos ? E.jogos[String(id)] : null;
    app.append(el('a', { class: 'back', href: '#rodadas', text: '← Voltar',
      onclick: (ev) => { if (history.length > 1) { ev.preventDefault(); history.back(); } } }));
    if (estado.rodada == null) estado.rodada = j.rodada;

    // placar
    const st = aoVivo(j) ? el('span', { class: 'live-wrap' }, el('span', { class: 'minuto num', 'data-min': j.id, text: minuto(j) }), el('span', { class: 'tag live-tag' }, el('i', { class: 'dot' }), 'Ao vivo'))
      : encerrado(j) ? el('span', { class: 'small', text: 'Encerrado' }) : el('span', { class: 'small', text: 'Não começou' });
    const sc = encerrado(j) || (aoVivo(j) && j.gols_casa != null)
      ? el('div', { class: 'sc num ' + (aoVivo(j) ? 'live' : 'final'), text: `${j.gols_casa} × ${j.gols_fora}` })
      : el('div', { class: 'sc vs', text: '×' });
    const lado = (tid) => el('a', { class: 'jg-time', href: '#clube-' + tid }, escudo(tid, 'lg'), el('b', { text: T[tid] ? T[tid].nome : '?' }));
    app.append(el('section', { class: 'card jg-head' + (aoVivo(j) ? ' is-live' : '') },
      el('div', { class: 'small', text: `${j.rodada}ª rodada · ${dataHora(j.data)}` }),
      el('div', { class: 'jg-placar' }, lado(j.casa), el('div', { class: 'jg-meio' }, sc, st), lado(j.fora)),
      el('div', { class: 'small jg-arb' }, 'Árbitro: ', arbitroDoJogo(j) ? el('a', { href: '#arbitragem', text: arbitroDoJogo(j),
        onclick: () => { estado.arb = 'arbitros'; estado.arbAberto = arbitroDoJogo(j); } }) : el('span', { text: 'a definir' }),
        j.arbitro_uf ? el('span', { text: ` (${j.arbitro_uf})` }) : null,
        j.arbitro_var ? el('span', { text: ` · VAR: ${j.arbitro_var}` }) : null)));

    if (encerrado(j) && j.video) {
      app.append(el('a', { class: 'btn-video', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(j.video), target: '_blank', rel: 'noopener' },
        el('span', { class: 'play', 'aria-hidden': 'true' }), 'Melhores momentos'));
    }

    if (!encerrado(j) && !aoVivo(j)) {
      const card = cartaoJogo(j); card.classList.remove('clicavel'); card.removeAttribute('role'); card.removeAttribute('tabindex');
      app.append(el('section', null, secHead('Antes do jogo', 'Palpite e onde assistir', null), legendaJogo(), card));
      const esc = secaoEscalacoes(j, e);
      if (esc) app.append(esc);
      return;
    }

    // lances: gols e cartões
    const vids = (j.gols_video || []).filter((g) => typeof g === 'object');
    const lances = e && e.lances ? e.lances : [];
    const lista = el('div', { class: 'card lances' });
    const videosGol = []; // [vídeo, lance]
    if (lances.length) {
      const usados = new Set();
      lances.forEach((l) => {
        let v = null;
        if (l.tipo === 'gol') {
          v = vids.find((g) => !usados.has(g.id) && g.lado === l.lado && g.minuto === l.minuto) || vids.find((g) => !usados.has(g.id) && g.lado === l.lado && !g.minuto);
          if (v) usados.add(v.id);
        }
        const ic = { gol: '⚽', amarelo: '', vermelho: '' }[l.tipo];
        const extra = l.contra ? ' (contra)' : l.penalti ? ' (pênalti)' : '';
        lista.append(el('div', { class: 'lance ' + l.lado },
          el('span', { class: 'lc-min num', text: l.minuto || '' }),
          el('span', { class: 'lc-ic ' + l.tipo, 'aria-label': { gol: 'Gol', amarelo: 'Cartão amarelo', vermelho: 'Cartão vermelho' }[l.tipo] }, ic),
          el('span', { class: 'lc-txt' }, el('b', { text: (l.jogador || (l.tipo === 'gol' ? 'Gol' : 'Cartão')) + extra }),
            el('span', { class: 'small', text: ' ' + (T[j[l.lado]] ? T[j[l.lado]].nome : '') }),
            l.assistencia ? el('span', { class: 'lc-ast', text: 'Assistência: ' + l.assistencia }) : null),
          v ? el('a', { class: 'chip chip-gol', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id), target: '_blank', rel: 'noopener', 'aria-label': `Assistir ao gol de ${l.jogador || ''} no YouTube` }, '▶ Assistir') : null));
      });
      vids.forEach((g) => { if (!usados.has(g.id)) videosGol.push([g, null]); });
    } else if (j.gols_video && j.gols_video.length) {
      (j.gols_video || []).forEach((g) => videosGol.push([g, null]));
    } else {
      lista.append(el('p', { class: 'pad small', style: 'margin:0', text: E ? 'Ainda sem lances para mostrar.' : 'Carregando…' }));
    }
    // vídeos de gol que não casaram com nenhum lance entram no fim da mesma lista
    videosGol.forEach(([g], i) => {
      const id = typeof g === 'string' ? g : g.id;
      const lado = typeof g === 'object' ? g.lado : null;
      const quem = (typeof g === 'object' && g.jogador) || `Gol ${i + 1}`;
      lista.append(el('div', { class: 'lance ' + (lado || '') },
        el('span', { class: 'lc-min num', text: (typeof g === 'object' && g.minuto) || '' }),
        el('span', { class: 'lc-ic gol', 'aria-label': 'Gol' }, '⚽'),
        el('span', { class: 'lc-txt' }, el('b', { text: quem }), lado && T[j[lado]] ? el('span', { class: 'small', text: ' ' + T[j[lado]].nome }) : null),
        el('a', { class: 'chip chip-gol', href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(id), target: '_blank', rel: 'noopener', 'aria-label': `Assistir ao gol de ${quem} no YouTube` }, '▶ Assistir')));
    });
    app.append(el('section', null, secHead('Lances', 'Gols e cartões', null), lista));
    const escJ = secaoEscalacoes(j, e);
    if (escJ) app.append(escJ);

    // destaque do jogo
    if (e && e.destaque) {
      const d = e.destaque;
      const ini = d.nome.split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
      app.append(el('section', null, secHead('Destaque', 'Melhor do jogo', null),
        el('div', { class: 'card destaque' },
          el('div', { class: 'dq-av av-wrap', 'aria-hidden': 'true' }, avatar(d.nome, T[j[d.lado]] ? T[j[d.lado]].nome : '', d.camisa, 64), escudo(j[d.lado], 'md')),
          el('div', { class: 'dq-txt' },
            el('b', { text: d.nome }),
            el('span', { class: 'small', text: [T[j[d.lado]] ? T[j[d.lado]].nome : '', d.posicao].filter(Boolean).join(' · ') }),
            d.motivo ? el('span', { class: 'dq-mot', text: d.motivo }) : null),
          d.nota != null && d.nota <= 10 ? el('div', { class: 'dq-nota num', title: 'Nota de 3 a 10' }, String(d.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })), el('small', { text: 'nota' })) : null),
        d.outros && d.outros.length ? el('p', { class: 'small dq-outros' }, 'Também se destacaram: ',
          d.outros.map((o, i) => [i ? ' · ' : '', el('b', { text: o.nome }), ` ${o.nota.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}`]).flat()) : null,
        el('p', { class: 'small dq-como', text: 'Nota na escala do Sofascore (3 a 10; todos começam em 6,5): gols, assistências, chances criadas (xG e xA), passes para finalização, defesas, gols sofridos em campo, jogo sem sofrer gol, cartões e o resultado do time.' })));
    }

    // estatísticas, em grupos (como nos apps de futebol)
    app.append(secaoEstatJogo(j, e));
  }

  // linha de estatística: valor do mandante, rótulo, valor do visitante e barra proporcional.
  // menos = 'menos é melhor' (faltas, cartões); fmt = formatação; v = [casa, fora]; txt = textos opcionais
  function linhaEstat(rot, v, { suf = '', dec = 0, menos = false, txt = null, nota = null } = {}) {
    const [a, b] = v.map((x) => +x || 0);
    const tot = a + b;
    const fmt = (x) => (dec ? x.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : Math.round(x)) + suf;
    const melhorA = menos ? a < b : a > b, melhorB = menos ? b < a : b > a;
    const pa = tot ? (a / tot) * 100 : 50;
    return el('div', { class: 'es-l' },
      el('div', { class: 'es-top' },
        el('b', { class: 'num' + (melhorA ? ' lider' : ''), text: txt ? txt[0] : fmt(a) }),
        el('span', null, rot, nota ? el('small', { class: 'es-nota', text: ' ' + nota }) : null),
        el('b', { class: 'num' + (melhorB ? ' lider' : ''), text: txt ? txt[1] : fmt(b) })),
      el('div', { class: 'es-bar', role: 'img', 'aria-label': `${rot}: ${txt ? txt[0] : fmt(a)} a ${txt ? txt[1] : fmt(b)}` },
        el('span', { class: 'c', style: `width:${tot ? pa : 0}%` }), el('span', { class: 'f', style: `width:${tot ? 100 - pa : 0}%` })));
  }
  function secaoEstatJogo(j, e) {
    const c = (e && e.casa) || {}, f = (e && e.fora) || {};
    const fc = (e && e.fin && e.fin.casa) || null, ff = (e && e.fin && e.fin.fora) || null;
    const tem = (k) => c[k] != null || f[k] != null;
    const par = (k) => [c[k], f[k]];
    const fin = (k) => [fc ? fc[k] : 0, ff ? ff[k] : 0];
    const razao = (cert, tot) => {
      const t = (x) => (x[tot] ? `${x[cert] || 0}/${x[tot]} (${Math.round(100 * (x[cert] || 0) / x[tot])}%)` : '–');
      return [t(c), t(f)];
    };
    const pctDe = (cert, tot) => [c[tot] ? 100 * (c[cert] || 0) / c[tot] : 0, f[tot] ? 100 * (f[cert] || 0) / f[tot] : 0];
    if (!e || !Object.keys(c).length) {
      return el('section', null, secHead('Estatísticas', 'Números da partida', null),
        el('div', { class: 'card estat' }, el('p', { class: 'pad small', style: 'margin:0', text: E ? 'As estatísticas deste jogo ainda não estão disponíveis. Elas costumam aparecer poucos minutos depois do início.' : 'Carregando estatísticas…' })));
    }
    const grupo = (titulo, linhas) => {
      const l = linhas.filter(Boolean);
      return l.length ? el('div', { class: 'card estat es-grupo' }, el('div', { class: 'es-gt' }, el('b', { text: titulo })), l) : null;
    };
    const head = el('div', { class: 'es-head card' }, el('span', { class: 'es-hl' }, escudo(j.casa), el('b', { text: T[j.casa] ? T[j.casa].nome : '' })),
      el('span', { class: 'small', text: aoVivo(j) ? 'Atualiza sozinho durante o jogo' : '' }),
      el('span', { class: 'es-hl' }, el('b', { text: T[j.fora] ? T[j.fora].nome : '' }), escudo(j.fora)));
    const geral = grupo('Visão geral', [
      tem('posse') && linhaEstat('Posse de bola', par('posse'), { suf: '%' }),
      fc && linhaEstat('Gols esperados (xG)', fin('xg'), { dec: 2, nota: 'estimado' }),
      fc && linhaEstat('Grandes chances', fin('grandes')),
      tem('finalizacoes') && linhaEstat('Finalizações', par('finalizacoes')),
      tem('defesas') && linhaEstat('Defesas do goleiro', par('defesas')),
      tem('escanteios') && linhaEstat('Escanteios', par('escanteios')),
      tem('faltas') && linhaEstat('Faltas', par('faltas'), { menos: true }),
      tem('passes') && linhaEstat('Passes', par('passes')),
      tem('desarmes') && linhaEstat('Desarmes', par('desarmes')),
      tem('amarelos') && linhaEstat('Cartões amarelos', par('amarelos'), { menos: true }),
      tem('vermelhos') && linhaEstat('Cartões vermelhos', par('vermelhos'), { menos: true }),
      tem('impedimentos') && linhaEstat('Impedimentos', par('impedimentos'), { menos: true }),
    ]);
    const finaliz = grupo('Finalizações', [
      tem('finalizacoes') && linhaEstat('Finalizações', par('finalizacoes')),
      tem('no_alvo') && linhaEstat('Finalizações no gol', par('no_alvo')),
      fc && linhaEstat('Gols esperados (xG)', fin('xg'), { dec: 2, nota: 'estimado' }),
      fc && linhaEstat('Finalizações na trave', fin('trave')),
      fc && linhaEstat('Finalizações para fora', fin('para_fora')),
      (fc || tem('chutes_bloqueados')) && linhaEstat('Chutes bloqueados', fc ? fin('bloqueados') : par('chutes_bloqueados')),
      fc && linhaEstat('De dentro da área', fin('dentro')),
      fc && linhaEstat('De fora da área', fin('fora_area')),
      fc && linhaEstat('De cabeça', fin('cabeca')),
    ]);
    const ataque = fc ? grupo('Ataque', [
      linhaEstat('Grandes chances marcadas', fin('grandes_gol')),
      linhaEstat('Grandes chances perdidas', [fc.grandes - fc.grandes_gol, ff.grandes - ff.grandes_gol], { menos: true }),
      tem('impedimentos') && linhaEstat('Impedimentos', par('impedimentos'), { menos: true }),
      tem('penaltis') && linhaEstat('Pênaltis (gols/cobrados)', [c.penaltis_gols || 0, f.penaltis_gols || 0], { txt: [`${c.penaltis_gols || 0}/${c.penaltis || 0}`, `${f.penaltis_gols || 0}/${f.penaltis || 0}`] }),
    ]) : null;
    const passes = grupo('Passes', [
      tem('passes_certos') && linhaEstat('Passes certos', par('passes_certos')),
      tem('precisao_passes') && linhaEstat('Precisão dos passes', par('precisao_passes'), { suf: '%' }),
      tem('bolas_longas') && linhaEstat('Bolas longas', pctDe('bolas_longas_certas', 'bolas_longas'), { txt: razao('bolas_longas_certas', 'bolas_longas') }),
      tem('cruzamentos') && linhaEstat('Cruzamentos', pctDe('cruzamentos_certos', 'cruzamentos'), { txt: razao('cruzamentos_certos', 'cruzamentos') }),
    ]);
    const defesa = grupo('Defendendo', [
      tem('desarmes') && linhaEstat('Desarmes ganhos', pctDe('desarmes_certos', 'desarmes'), { txt: razao('desarmes_certos', 'desarmes') }),
      tem('desarmes') && linhaEstat('Total de desarmes', par('desarmes')),
      tem('interceptacoes') && linhaEstat('Interceptações', par('interceptacoes')),
      tem('cortes') && linhaEstat('Cortes', par('cortes')),
    ]);
    const goleiro = grupo('Goleiro', [
      tem('defesas') && linhaEstat('Defesas do goleiro', par('defesas')),
      fc && linhaEstat('Gols evitados', fin('gols_evitados'), { dec: 2, nota: 'estimado' }),
    ]);
    return el('section', null, secHead('Estatísticas', 'Números da partida', null), head,
      el('div', { class: 'es-grade' }, geral, finaliz, ataque, passes, defesa, goleiro),
      fc ? el('p', { class: 'small', text: 'xG e gols evitados são estimativas do Lima Score a partir de cada finalização (zona, cabeça, pênalti, contra-ataque). Grande chance = finalização com xG acima de 0,30.' }) : null);
  }

  // escalações: prováveis até 1h antes do jogo; depois, as oficiais (quando divulgadas)
  function secaoEscalacoes(j, e) {
    const falta = (new Date(j.data).getTime() - Date.now()) / 60000;
    const oficial = e && e.escalacao && e.escalacao.casa && e.escalacao.fora ? e.escalacao : null;
    const usarOficial = oficial && falta <= 60;
    const prov = j.provavel;
    if (!usarOficial && (!prov || encerrado(j))) return null;
    const coluna = (lado) => {
      const tid = j[lado];
      const d = usarOficial ? oficial[lado] : (prov && prov[lado]);
      const box = el('div', { class: 'esc-col' }, el('div', { class: 'esc-time' }, escudo(tid), el('b', { text: T[tid] ? T[tid].nome : '' }),
        usarOficial && d && d.formacao ? el('span', { class: 'small', text: d.formacao }) : null));
      if (!d) { box.append(el('p', { class: 'small', text: 'Sem informação.' })); return box; }
      const linha = (p, banco) => el('li', { class: p.novo ? 'novo' : '' },
        el('span', { class: 'esc-num num', text: p.c || '' }),
        el('span', { class: 'esc-n' }, el('span', { text: p.n }), usarOficial ? marcas(p, lado, banco) : null),
        el('span', { class: 'small esc-p', text: p.p || '' }));
      const ul = el('ul', { class: 'esc-lista' });
      (d.titulares || []).forEach((p) => ul.append(linha(p, false)));
      box.append(ul);
      if (usarOficial && d.reservas && d.reservas.length) {
        const entraram = d.reservas.filter((p) => p.ent != null), banco = d.reservas.filter((p) => p.ent == null);
        if (entraram.length) {
          const ue = el('ul', { class: 'esc-lista' });
          entraram.sort((a, b) => a.ent - b.ent).forEach((p) => ue.append(linha(p, true)));
          box.append(el('div', { class: 'small esc-sub', text: 'Entraram' }), ue);
        }
        if (banco.length) box.append(el('div', { class: 'small esc-res' }, el('b', { text: 'No banco: ' }), banco.map((p) => p.n).join(', ')));
      }
      if (!usarOficial && d.desfalques && d.desfalques.length) {
        box.append(el('div', { class: 'small esc-res' }, el('b', { text: 'Suspensos: ' }), d.desfalques.map((p) => p.n).join(', ')));
      }
      return box;
    };
    // gols, assistências e cartões de cada jogador (pelos lances do jogo)
    const nrm = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const lances = (e && e.lances) || [];
    const mesmo = (a, b) => { a = nrm(a); b = nrm(b); return !!a && !!b && (a === b || a.endsWith(' ' + b) || b.endsWith(' ' + a) || a.startsWith(b + ' ') || b.startsWith(a + ' ')); };
    const marcas = (p, lado, banco) => {
      const out = el('span', { class: 'esc-m' });
      const meus = lances.filter((l) => l.lado === lado);
      const gols = meus.filter((l) => l.tipo === 'gol' && !l.contra && mesmo(l.jogador, p.n)).length;
      const contra = lances.filter((l) => l.tipo === 'gol' && l.contra && l.lado !== lado && mesmo(l.jogador, p.n)).length;
      const ast = meus.filter((l) => l.tipo === 'gol' && mesmo(l.assistencia, p.n)).length;
      const am = meus.filter((l) => l.tipo === 'amarelo' && mesmo(l.jogador, p.n)).length;
      const vm = meus.filter((l) => l.tipo === 'vermelho' && mesmo(l.jogador, p.n)).length;
      const tag = (txt, cls, tit) => out.append(el('span', { class: 'esc-t ' + cls, title: tit, 'aria-label': tit, text: txt }));
      if (gols) tag('⚽' + (gols > 1 ? '×' + gols : ''), 'g', `${gols} gol${gols > 1 ? 's' : ''}`);
      if (contra) tag('⚽ contra', 'gc', 'gol contra');
      if (ast) tag('A' + (ast > 1 ? '×' + ast : ''), 'a', `${ast} assistência${ast > 1 ? 's' : ''}`);
      if (am) out.append(el('i', { class: 'cart am', title: 'Cartão amarelo', 'aria-label': 'Cartão amarelo' }));
      if (vm) out.append(el('i', { class: 'cart vm', title: 'Cartão vermelho', 'aria-label': 'Cartão vermelho' }));
      if (p.les) tag('✚', 'les', 'Saiu machucado');
      if (banco && p.ent != null) tag(`↑${p.ent}'`, 'ent', `Entrou aos ${p.ent} minutos`);
      if (!banco && p.sai != null && !vm) tag(`↓${p.sai}'`, 'sai', `Saiu aos ${p.sai} minutos`);
      return out.childNodes.length ? out : null;
    };
    const titulo = usarOficial ? 'Escalações oficiais' : 'Prováveis escalações';
    const nota = usarOficial ? null
      : (falta <= 60 && !encerrado(j) ? 'A escalação oficial aparece aqui assim que for divulgada. ' : '') +
        (['casa', 'fora'].every((l) => prov && prov[l] && prov[l].fonte === 'ge')
          ? 'Prováveis escalações publicadas pelo ge.'
          : ['casa', 'fora'].some((l) => prov && prov[l] && prov[l].fonte === 'ge')
            ? 'Provável do ge para um dos times; para o outro, os titulares do último jogo sem os suspensos.'
            : 'Provável: os titulares do último jogo, sem os suspensos (no lugar entra quem mais foi titular no setor). Lesões e decisões do técnico não entram.');
    const fonte = usarOficial ? oficial : prov;
    if (!fonte || !fonte.casa || !fonte.fora) return null;
    // suspensos aparecem antes e durante o jogo (vêm da provável, que considera cartões e expulsões)
    const suspensos = prov ? { casa: (prov.casa && prov.casa.desfalques) || [], fora: (prov.fora && prov.fora.desfalques) || [] } : {};
    // com a escalação oficial, quem foi relacionado não está suspenso (tira da lista)
    if (usarOficial) ['casa', 'fora'].forEach((l) => {
      const rel = new Set(((oficial[l].titulares || []).concat(oficial[l].reservas || [])).map((p) => p.n));
      suspensos[l] = (suspensos[l] || []).filter((x) => !rel.has(x.n));
    });
    // banco de reservas (só na escalação oficial): quem entrou, quando e no lugar de quem
    let banco = null;
    if (usarOficial && ((oficial.casa.reservas || []).length || (oficial.fora.reservas || []).length)) {
      const col = (lado) => {
        const d = oficial[lado];
        const res = (d.reservas || []).slice().sort((a, b) => (a.ent == null) - (b.ent == null) || (a.ent || 0) - (b.ent || 0));
        const ul = el('ul', { class: 'bc-lista' });
        res.forEach((p) => {
          const saiu = (d.titulares || []).concat(d.reservas || []).find((x) => x.por === p.n);
          const m = marcas(Object.assign({}, p, { ent: undefined, sai: undefined }), lado, true);
          ul.append(el('li', { class: 'bc-j' + (p.ent != null ? ' entrou' : '') },
            el('span', { class: 'bc-num num', text: p.c || '' }),
            el('span', { class: 'bc-txt' },
              el('span', { class: 'bc-nome' }, el('span', { text: p.n }), m),
              p.ent != null ? el('span', { class: 'bc-sub' }, el('i', { class: 'cp-sub-ic', 'aria-hidden': 'true' }),
                el('b', { class: 'num', text: `${p.ent}'` }), saiu ? ` no lugar de ${saiu.n}` : ' entrou') : null)));
        });
        const usados = res.filter((p) => p.ent != null).length;
        return el('div', { class: 'bc-col' }, el('div', { class: 'esc-time' }, escudo(j[lado]), el('b', { text: T[j[lado]] ? T[j[lado]].nome : '' }),
          el('span', { class: 'small', text: `${usados} de ${res.length} entraram` })), ul);
      };
      banco = el('section', null, secHead('Reservas', 'Banco de reservas', null), el('div', { class: 'card esc' }, col('casa'), col('fora')));
    }
    return el('div', null, el('section', null, secHead('Escalações', titulo, null),
      campinho(j, fonte, { marcas: usarOficial ? marcas : null, suspensos }),
      nota ? el('p', { class: 'small', text: nota }) : null), banco);
  }

  // campinho: o mandante embaixo, o visitante em cima, cada um em linhas pela posição
  function campinho(j, fonte, extra = {}) {
    const linhaDe = (pos) => {
      const p = (pos || '').toLowerCase();
      if (p.includes('goleiro')) return 0;
      if (/zagueiro|lateral|ala|defensor/.test(p)) return 1;
      if (/volante|meio-campista/.test(p)) return 2;
      if (p.includes('meia')) return 3;
      if (/atacante|ponta/.test(p)) return 4;
      return 2;
    };
    const ordemLado = (pos) => {
      const p = (pos || '').toLowerCase();
      if (p.includes('esquerd')) return 0;
      if (p.includes('direit')) return 4;
      if (p.includes('ponta') || p.includes('ala')) return 0.5;
      return 2;
    };
    const curto = (n) => {
      const ps = (n || '').trim().split(/\s+/);
      if (ps.length === 1 || (n || '').length <= 11) return n;
      return ps[ps.length - 1].length > 2 ? ps[ps.length - 1] : ps.slice(-2).join(' ');
    };
    const metade = (lado) => {
      const tit = ((fonte[lado] && fonte[lado].titulares) || []).slice();
      // sempre em 4-3-3: ordena do goleiro ao ataque e preenche 1 + 4 + 3 + 3
      tit.forEach((p) => { p._l = linhaDe(p.p); p._o = ordemLado(p.p); });
      const gk = tit.findIndex((p) => p._l === 0);
      const goleiro = gk >= 0 ? tit.splice(gk, 1) : tit.splice(0, 1);
      tit.sort((a, b) => a._l - b._l);
      const linhas = [goleiro, tit.slice(0, 4), tit.slice(4, 7), tit.slice(7, 10)].concat(tit.length > 10 ? [tit.slice(10)] : []);
      linhas.forEach((ln) => {
        let alt = 0;
        ln.forEach((p) => { if (p._o === 0.5) p._o = alt++ % 2 === 0 ? 0 : 4; });
        // o visitante ataca para baixo: a esquerda dele fica à direita da tela
        ln.sort((a, b) => (lado === 'fora' ? b._o - a._o : a._o - b._o));
      });
      // no ataque de três, o centroavante fica no meio
      const atq = linhas[3];
      if (atq && atq.length === 3) {
        const ci = atq.findIndex((p) => /atacante/i.test(p.p || ''));
        if (ci >= 0) { const [c] = atq.splice(ci, 1); atq.splice(1, 0, c); }
      }
      const box = el('div', { class: 'cp-metade ' + lado });
      const usadas = linhas.filter((ln) => ln.length);
      (lado === 'casa' ? usadas.slice().reverse() : usadas).forEach((ln) => {
        box.append(el('div', { class: 'cp-linha' }, ln.map((p) => {
          const m = extra.marcas ? extra.marcas(Object.assign({}, p, { sai: undefined, les: undefined }), lado, false) : null;
          // substituído: quem entrou no lugar dele, com o minuto
          const ent = p.por ? ((fonte[lado].reservas || []).find((r) => r.n === p.por) || { n: p.por }) : null;
          const mEnt = ent && extra.marcas ? extra.marcas(Object.assign({}, ent, { sai: undefined, ent: undefined }), lado, true) : null;
          return el('div', { class: 'cp-j' + (p.sai != null ? ' saiu' : ''), title: p.n },
            el('span', { class: 'cp-n num', text: p.c || '' }, p.les ? el('i', { class: 'cp-les', title: 'Saiu machucado', text: '✚' }) : null),
            el('span', { class: 'cp-nome', text: curto(p.n) }),
            m ? el('span', { class: 'cp-m' }, m) : null,
            ent ? el('span', { class: 'cp-sub', title: `${ent.n} entrou no lugar de ${p.n} aos ${p.sai}'` },
              el('i', { class: 'cp-sub-ic', 'aria-hidden': 'true' }), el('span', { class: 'cp-sub-min num', text: p.sai != null ? p.sai + "'" : '' }),
              el('span', { class: 'cp-sub-n', text: curto(ent.n) }), mEnt) : (p.sai != null ? el('span', { class: 'cp-sub' }, el('span', { class: 'cp-sub-min num', text: `↓${p.sai}'` })) : null));
        })));
      });
      return box;
    };
    const rot = (lado) => {
      const t = T[j[lado]];
      const susp = (extra.suspensos && extra.suspensos[lado]) || [];
      return el('div', { class: 'cp-rot ' + lado },
        el('div', { class: 'cp-rot-l' }, escudo(j[lado]), el('b', { text: t ? t.nome : '' }), el('span', { class: 'small', text: '4-3-3' })),
        el('div', { class: 'cp-info small' },
          t && t.tecnico ? el('span', { class: 'cp-chip' }, el('i', { class: 'cp-ic-tec', 'aria-hidden': 'true', text: '📋' }), `Técnico: ${t.tecnico.nome}${t.tecnico.interino ? ' (interino)' : ''}`) : null,
          susp.length ? el('span', { class: 'cp-chip susp' }, el('i', { class: 'cart vm', 'aria-hidden': 'true' }),
            `${fonte[lado] && fonte[lado].fonte === 'ge' || (j.provavel && j.provavel[lado] && j.provavel[lado].fonte === 'ge') ? 'Desfalques' : 'Suspensos'}: ${susp.map((x) => x.n).join(', ')}`) : null,
          (() => { const pd = j.provavel && j.provavel[lado] && j.provavel[lado].pendurados; return pd && pd.length && !encerrado(j)
            ? el('span', { class: 'cp-chip' }, el('i', { class: 'cart am', 'aria-hidden': 'true' }), `Pendurados: ${pd.join(', ')}`) : null; })()));
    };
    return el('div', { class: 'card cp-card' }, rot('fora'),
      el('div', { class: 'campo' }, el('div', { class: 'cp-meio', 'aria-hidden': 'true' }), metade('fora'), metade('casa')), rot('casa'));
  }

  // casinha = jogo em casa; avião = jogo fora
  const SVG_CASA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z"/></svg>';
  const SVG_AVIAO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V8.5l-8 5v2l8-2.5V18l-2 1.5V21l3.5-1 3.5 1v-1.5L13 18v-5z"/></svg>';
  function localIcone(emCasa) {
    const s = el('span', { class: 'local-ic ' + (emCasa ? 'casa' : 'fora'), title: emCasa ? 'Em casa' : 'Fora de casa', role: 'img', 'aria-label': emCasa ? 'Em casa' : 'Fora de casa' });
    s.innerHTML = emCasa ? SVG_CASA : SVG_AVIAO;
    return s;
  }

  const legendaJogo = () => el('div', { class: 'legend' },
    el('span', null, el('i', { style: 'background:var(--good)' }), 'Mandante vence'),
    el('span', null, el('i', { style: 'background:var(--muted)' }), 'Empate'),
    el('span', null, el('i', { style: 'background:var(--bad)' }), 'Visitante vence'));

  // ---------- telas
  function telaInicio(app) {
    const r = rodadaAtual();
    const restamRodadas = 38 - r + 1;

    app.append(el('section', { class: 'hero hero-min', 'aria-label': 'Brasileirão' },
      el('h1', { text: `Brasileirão ${D.temporada.inicio.slice(0, 4)}` }),
      el('div', { class: 'hero-rod', text: restamRodadas > 0 ? `Rodada ${r}` : 'Campeonato encerrado' })));

    // ao vivo
    const vivos = D.jogos.filter(aoVivo);
    if (vivos.length) {
      const g = el('div', { class: 'games' });
      vivos.forEach((j) => g.append(cartaoJogo(j)));
      app.append(el('section', { id: 'ao-vivo' }, secHead('Agora', 'Ao vivo', null), g));
    }

    // panorama em abas: uma faixa por vez
    const linhaProb = (t, v, cor, extra) => el('a', { class: 'pr', href: '#clube-' + t.id },
      escudo(t.id), el('span', { class: 'pr-n', text: t.nome }),
      el('span', { class: 'pr-bar' }, el('span', { style: `width:${Math.max(v > 0 ? 2 : 0, Math.min(100, v))}%;background:${cor}` })),
      el('span', { class: 'pr-v num', text: extra || pct(v) }));
    const topo = (campo, min, max) => D.times.filter((t) => t[campo] >= min).sort((a, b) => b[campo] - a[campo]).slice(0, max);
    const faixas = [
      ['titulo', 'Título', 'Chance de ser campeão.', () => topo('titulo', 0.1, 6).map((t) => linhaProb(t, t.titulo, 'var(--accent)'))],
      ['g4', 'Liberta', 'Vaga na fase de grupos da Liberta (inclui as vagas extras que podem abrir).', () => topo('libertadores', 1, 8).map((t) => linhaProb(t, t.libertadores, 'var(--info)'))],
      ['pre', 'Pré-Liberta', `Fase preliminar da Liberta (hoje: ${ord(VG().grupos + 1)} e ${ord(VG().grupos + VG().pre)}).`, () => topo('pre_libertadores', 1, 8).map((t) => linhaProb(t, t.pre_libertadores, 'var(--teal)'))],
      ['sul', 'Sula', `Os seis seguintes fora da Liberta (hoje: ${ord(VG().grupos + VG().pre + 1)} ao ${ord(VG().grupos + VG().pre + VG().sul)}).`, () => topo('sulamericana', 1, 10).map((t) => linhaProb(t, t.sulamericana, 'var(--good)'))],
      ['z4', 'Z4', 'Terminar entre os quatro últimos e cair para a Série B. Quem cai também fica fora da Copa do Brasil do ano seguinte pela vaga da Série A.', () => topo('rebaixamento', 1, 10).reverse().map((t) => linhaProb(t, t.rebaixamento, 'var(--bad)', rebaixadoMatematicamente(t) ? '100%' : null))],
    ];
    const atual = faixas.find((f) => f[0] === estado.pano) || faixas[0];
    const abas = el('div', { class: 'seg seg-scroll', role: 'group', 'aria-label': 'Faixa da tabela' });
    faixas.forEach(([k, txt]) => abas.append(el('button', { type: 'button', 'aria-pressed': String(atual[0] === k), text: txt, onclick: () => { estado.pano = k; render(); } })));
    const linhas = atual[3]();
    app.append(el('section', null, secHead('Panorama', 'Chances de cada clube', null), abas,
      el('div', { class: 'card pano' }, el('p', { class: 'small', style: 'margin:0 0 .6rem', text: atual[2] }),
        el('div', { class: 'pr-list' }, linhas.length ? linhas : el('p', { class: 'small', text: 'Ninguém com chance relevante.' })))));

    // simulador antes dos cenários (abre quando faltam 11 rodadas)
    if (simuladorAberto()) {
      const faltam = 38 - rodadaAtual() + 1;
      app.append(el('section', null, secHead(`Faltam ${faltam} rodada${faltam > 1 ? 's' : ''}`, 'Simulador', null),
        el('div', { class: 'sim-box' },
          el('p', null, 'Escolha o resultado de cada jogo que falta e veja na hora como fica a tabela: quem é campeão, quem vai à Liberta e quem cai.',
            (() => { const n = D.jogos.filter((j) => !encerrado(j) && j.rodada < rodadaAtual()).length; return n ? el('b', { class: 'sim-box-atr', text: ` Inclui ${n} jogo${n > 1 ? 's' : ''} atrasado${n > 1 ? 's' : ''}.` }) : ''; })()),
          el('a', { class: 'sim-btn', href: '#simulador' }, 'E se…?', el('span', { 'aria-hidden': 'true', text: '→' })))));
    }

    // cenários: quem ainda briga pelo G4 e contra o Z4
    if (D.cenarios && D.cenarios.length) app.append(secaoCenarios());


  }

  // ---------- cenários (G4 e Z4)
  // o que precisa, em vitórias e empates (a menor combinação de pontos; empates só se couberem)
  function precisaTexto(f, n) {
    if (f <= 0) return 'Nada';
    const ops = [];
    for (let w = 0; w <= n; w++) { const d = Math.max(0, f - 3 * w); if (w + d <= n) ops.push([w, d, 3 * w + d]); }
    if (!ops.length) return null;
    const min = Math.min(...ops.map((o) => o[2]));
    const fmt = ([w, d]) => (w === n && d === 0 && n > 1 ? `Vencer os ${n} jogos`
      : [w ? `${w} vitória${w > 1 ? 's' : ''}` : '', d ? `${d} empate${d > 1 ? 's' : ''}` : ''].filter(Boolean).join(' e '));
    return ops.filter((o) => o[2] <= min + 1).sort((a, b) => b[0] - a[0]).map(fmt).join(' ou ');
  }
  function secaoNaoCair() {
    const cs = (D.cenarios || []).filter((c) => c.zona === 'z4' && c.matematica);
    if (!cs.length) return null;
    cs.sort((a, b) => a.chance - b.chance);
    const linhas = el('div', { class: 'nc-lista' });
    cs.forEach((c) => {
      const t = T[c.time], mt = c.matematica;
      const jogos = D.jogos.filter((j) => !encerrado(j) && (j.casa === c.time || j.fora === c.time)).sort((a, b) => a.data.localeCompare(b.data));
      const n = jogos.length, sozinho = mt.possivel && mt.faltam <= 3 * n;
      const txt = sozinho ? precisaTexto(mt.faltam, n) : `Vencer ${n > 1 ? `os ${n} jogos` : 'o jogo'}`;
      const sub = sozinho ? 'sem depender de ninguém' : 'e torcer por outros resultados';
      const risco = c.chance;
      linhas.append(el('div', { class: 'nc-l' + (risco >= 50 ? ' alto' : '') },
        el('a', { class: 'nc-clube', href: '#clube-' + c.time }, escudo(c.time, 'md'),
          el('span', null, el('b', { text: t ? t.nome : '' }), el('span', { class: 'nc-pp' }, el('em', { text: `${c.pos}º` }), ` ${c.pts} pts`))),
        el('div', { class: 'nc-risco num', text: pct(risco) }),
        el('div', { class: 'nc-precisa' }, el('b', { text: txt }), el('small', { text: sub })),
        el('div', { class: 'nc-jogos' }, jogos.map((j) => {
          const casa = j.casa === c.time, adv = casa ? j.fora : j.casa;
          return el('div', { class: 'nc-j' }, escudo(adv), el('span', { text: T[adv] ? T[adv].nome : '' }), el('i', { class: casa ? 'casa' : 'fora', text: casa ? 'Casa' : 'Fora' }));
        })),
        // resultados de outros jogos que ajudam (os que mais baixam o risco)
        el('div', { class: 'nc-torcer' },
          el('span', { class: 'nc-tk', text: c.ja_jogou ? 'Torcer no resto da rodada' : 'Torcer nesta rodada' }),
          (c.secar || []).length
            ? (c.secar || []).slice(0, 3).map((x) => {
              const j = D.jogos.find((y) => y.id === x.jogo);
              if (!j) return '';
              const txt = x.torcer === 'empate' ? `Empate em ${nomeT(j.casa)} x ${nomeT(j.fora)}`
                : `${nomeT(x.torcer === 'casa' ? j.casa : j.fora)} vencer o ${nomeT(x.torcer === 'casa' ? j.fora : j.casa)}`;
              return el('span', { class: 'nc-t' }, x.torcer === 'empate' ? '' : escudo(x.torcer === 'casa' ? j.casa : j.fora), el('b', { text: txt }),
                el('small', { class: 'num', text: ` risco vai a ${pct(x.se_der)} (senão ${pct(x.se_nao)})` }));
            })
            : el('span', { class: 'nc-t vazio', text: 'Nenhum outro resultado desta rodada muda muito a situação dele.' }))));
    });
    return el('section', null, secHead('A luta pra não cair', 'O que fazer para não ser rebaixado?', null),
      el('div', { class: 'card nc' },
        el('div', { class: 'nc-cab' }, el('span', { text: 'Clube · pontos' }), el('span', { text: 'Risco' }), el('span', { text: 'O que precisa' }), el('span', { text: 'Jogos restantes' })),
        linhas),
      el('p', { class: 'small', style: 'margin:.5rem 0 0;color:var(--muted)', text: '“Sem depender de ninguém” vale mesmo que todos os rivais vençam todos os jogos. Risco = chance de terminar no Z4.' }));
  }
  function secaoCenarios() {
    const C = D.cenarios;
    const tem = { g4: C.some((c) => c.zona === 'g4'), pre: C.some((c) => c.zona === 'pre'), z4: C.some((c) => c.zona === 'z4') };
    if (!tem[estado.cen]) estado.cen = tem.z4 ? 'z4' : tem.g4 ? 'g4' : 'pre';
    const z = estado.cen;
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Briga' });
    [['g4', 'Liberta'], ['pre', 'Pré-Liberta'], ['z4', 'Z4']].forEach(([k, txt]) => {
      if (tem[k]) seg.append(el('button', { type: 'button', 'aria-pressed': String(z === k), text: txt, onclick: () => { estado.cen = k; render(); } }));
    });
    const lista = el('div', { class: 'cen-lista' });
    // G4: da maior para a menor chance; Z4: da menor para a maior chance de cair
    C.filter((c) => c.zona === z).sort((a, b) => z !== 'z4' ? b.chance - a.chance : a.chance - b.chance).forEach((c) => lista.append(cartaoCenario(c)));
    return el('section', null, secHead('Cenários', 'O que cada um precisa', null), seg, lista);
  }
  const nomeT = (id) => (T[id] ? T[id].nome : '?');
  const siglaT = (id) => (T[id] ? T[id].sigla : '?');
  function quadroCen(z, q, Q) {
    const COR = { 'Vence': 'v', 'Não perde': 'vn', 'Vence ou empata': 'vn', 'Empata': 'e', 'Não vence': 'en', 'Perde': 'd', 'Não empata': 'x', 'Qualquer': 'q', 'Não cai': 'v', 'Cai': 'd' };
    const TIT = { z4: 'Quem cai?', lib: 'Quem vai pra Liberta?', pre: 'Quem vai pra Pré?' };
    const lista = (ids) => { const n = ids.map(nomeT); return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0] || ''; };
    const grade = el('div', { class: 'qc', style: `grid-template-columns:repeat(${q.cols.length},minmax(0,1fr)) 34%` });
    q.cols.forEach((c) => grade.append(c.copa
      ? el('div', { class: 'qc-th' }, escudo(c.copa), el('span', { class: 'qc-vs', text: 'cai?' }))
      : el('div', { class: 'qc-th' }, escudo(c.time), el('span', { class: 'qc-vs' }, 'x', escudo(c.adv)))));
    grade.append(el('div', { class: 'qc-hd ' + z, text: TIT[z] }));
    q.linhas.forEach((l) => {
      l.cel.forEach((x) => grade.append(el('div', { class: 'qc-c ' + (COR[x] || 'q'), text: x === 'Não perde' ? 'Vence ou empata' : x })));
      grade.append(el('div', { class: 'qc-r ' + z },
        l.certos.length ? el('span', { class: 'qc-t' }, l.certos.map((i) => escudo(i))) : '',
        l.grupo.length ? [el('span', { class: 'qc-sd' }, el('b', { text: `${l.certos.length ? '+ ' : ''}${l.n} destes ${z === 'z4' ? (l.n > 1 ? 'caem' : 'cai') : (l.n > 1 ? 'vão' : 'vai')}` }),
          el('small', { text: 'no saldo de gols' })),
          el('span', { class: 'qc-t qc-t2' }, l.grupo.map((i) => escudo(i)))] : ''));
    });
    let topo = '';
    if (z === 'z4' && Q.caidos && Q.caidos.length) topo = `${lista(Q.caidos)} já ${Q.caidos.length > 1 ? 'caíram' : 'caiu'}.`;
    if (z === 'lib' && Q.garantidos && Q.garantidos.length) topo = `${lista(Q.garantidos)} já ${Q.garantidos.length > 1 ? 'estão garantidos' : 'está garantido'}.`;
    if (z === 'pre' && Q.briga_lib && Q.briga_lib.length) topo = `A outra vaga da Pré fica com quem não for pra Liberta entre ${lista(Q.briga_lib)}.`;
    return el('div', null, topo ? el('p', { class: 'qc-topo', text: topo }) : '', grade,
      el('p', { class: 'qc-nota', text: q.todos ? 'Todos os cenários possíveis.' : 'Os cenários mais prováveis, do mais para o menos provável.' }),
      q.linhas.some((l) => l.grupo.length) ? el('p', { class: 'qc-aviso' }, el('b', { text: 'Atenção: ' }),
        `quando aparece "destes", os times terminam empatados em pontos e em vitórias, e o saldo de gols decide quem ${z === 'z4' ? 'cai' : 'fica com a vaga'}. ` +
        'O quadro considera só vitória, empate ou derrota, não o placar, então não dá para saber antes quem leva a melhor. ' +
        'Os cenários são uma simulação a partir das chances de cada jogo, não uma garantia.') : '');
  }
  function quadroZ4(q) {
    const lit = (x) => {
      if (x.o === 'empate') return el('li', null, 'empate ', el('b', { text: siglaT(x.t) }), ' x ', el('b', { text: siglaT(x.t2) }));
      if (x.o === 'sem empate') return el('li', null, el('b', { text: siglaT(x.t) }), ' x ', el('b', { text: siglaT(x.t2) }), ' sem empate');
      return el('li', null, el('b', { text: siglaT(x.t) }), ' ' + x.o);
    };
    const SEN = { ok: 'escapa', saldo: 'saldo', cai: 'cai', aberto: 'próximas rodadas' };
    const celula = (c, span) => {
      const at = span ? { style: 'grid-column:span 3' } : {};
      if (c.st === 'ok') return el('div', Object.assign({ class: 'qz-c ok' }, at), el('span', { class: 'qz-ic', text: '✓' }), 'Escapa');
      if (c.st === 'cai') return el('div', Object.assign({ class: 'qz-c cai' }, at), el('span', { class: 'qz-ic', text: '✕' }), 'Cai');
      if (c.st === 'saldo') return el('div', Object.assign({ class: 'qz-c sd' }, at), el('span', { class: 'qz-ic', text: '=' }), 'Saldo');
      if (c.st === 'aberto') return el('div', Object.assign({ class: 'qz-c sd' }, at), el('span', { class: 'qz-ic', text: '?' }), 'Em aberto');
      const cab = c.alvo === 'ok' ? (c.dois_de ? 'Escapa com 2:' : 'Escapa se') : 'Cai se';
      const blocos = [];
      (c.conds || []).forEach((cd, k) => {
        if (k) blocos.push(el('span', { class: 'qz-ou', text: 'ou' }));
        blocos.push(el('ul', null, cd.map(lit)));
      });
      return el('div', Object.assign({ class: 'qz-c dep' }, at),
        el('span', { class: 'qz-cab' + (c.alvo === 'cai' ? ' vm' : ''), text: cab }), blocos,
        (c.senao || []).length ? el('span', { class: 'qz-sen' }, 'senão: ',
          c.senao.map((x, k) => [k ? ' ou ' : '', x === 'cai' ? el('b', { class: 'vm', text: 'cai' }) : x === 'ok' ? el('b', { class: 'vd', text: 'escapa' }) : SEN[x]]).flat()) : '');
    };
    const grade = el('div', { class: 'qz' },
      el('div'), el('div', { class: 'qz-h v', text: 'Vencer' }), el('div', { class: 'qz-h', text: 'Empatar' }), el('div', { class: 'qz-h d', text: 'Perder' }));
    q.linhas.forEach((l) => {
      grade.append(el('a', { class: 'qz-tm', href: l.jogo ? '#jogo-' + l.jogo : '#clube-' + l.time, 'aria-label': nomeT(l.time) + (l.adv ? ' x ' + nomeT(l.adv) : '') },
        escudo(l.time), l.adv ? el('span', { class: 'qz-x', text: 'x' }) : '', l.adv ? escudo(l.adv) : ''));
      if (l.cels.length === 1) grade.append(celula(l.cels[0], true));
      else l.cels.forEach((c) => grade.append(celula(c)));
    });
    const caidos = (q.caidos || []).map(nomeT);
    const resumo = el('p', { class: 'qz-resumo' },
      caidos.length ? `${caidos.length > 1 ? caidos.slice(0, -1).join(', ') + ' e ' + caidos[caidos.length - 1] + ' já caíram' : caidos[0] + ' já caiu'}. ` : '',
      el('b', { text: `Falta${q.vagas > 1 ? 'm' : ''} ${q.vagas} vaga${q.vagas > 1 ? 's' : ''} no Z4` }), ` para ${q.linhas.length} clubes.`);
    return el('div', null, resumo, grade,
      el('p', { class: 'qz-nota' },  el('b', { text: 'saldo' }),
        ' = empata em pontos e vitórias com outro clube e decide no saldo de gols. Conta exata com todas as combinações, inclusive confronto direto.'));
  }
  function frasesTorcida(x) {
    const j = D.jogos.find((y) => y.id === x.jogo);
    if (!j) return null;
    if (x.torcer === 'empate') return `Torcer pelo empate em ${nomeT(j.casa)} x ${nomeT(j.fora)}`;
    const quem = x.torcer === 'casa' ? j.casa : j.fora, contra = x.torcer === 'casa' ? j.fora : j.casa;
    return `Secar o ${nomeT(contra)}: torcer pelo ${nomeT(quem)}`;
  }
  function cartaoCenario(c) {
    const g4 = c.zona !== 'z4', pre = c.zona === 'pre';
    const t = T[c.time];
    const rot = pre ? 'de pré-Liberta ou melhor' : g4 ? 'de Liberta' : 'de cair';
    const cor = pre ? 'var(--good)' : g4 ? 'var(--info)' : 'var(--bad)';
    const dif = c.linha.dif;
    const linhaTxt = dif === 0 ? `Empatado em pontos com o ${nomeT(c.linha.time)} (${c.linha.pos}º)`
      : dif > 0 ? `${dif} ponto${dif === 1 ? '' : 's'} à frente do ${nomeT(c.linha.time)} (${c.linha.pos}º)`
        : `${-dif} ponto${dif === -1 ? '' : 's'} atrás do ${nomeT(c.linha.time)} (${c.linha.pos}º)`;
    const card = el('article', { class: 'card cen ' + c.zona },
      el('header', { class: 'cen-top' },
        el('a', { class: 'cen-time', href: '#clube-' + c.time }, escudo(c.time, 'md'),
          el('span', null, el('b', { text: t ? t.nome : '' }), el('span', { class: 'small', text: `${c.pos}º · ${c.pts} pts · ${c.jogos} jogo${c.jogos === 1 ? '' : 's'}` }))),
        el('span', { class: 'cen-chance' }, el('b', { class: 'num', style: `color:${cor}`, text: pct(c.chance) }), el('small', { text: rot }))),
      el('p', { class: 'small cen-linha', text: linhaTxt }));

    // próximo jogo
    const p = c.proximo;
    if (p) {
      const vs = `${p.em_casa ? 'x' : '@'} ${nomeT(p.adversario)}`;
      const chip = (rotulo, v, cls) => el('span', { class: 'cen-chip ' + cls }, el('small', { text: rotulo }), el('b', { class: 'num', text: v == null ? '–' : pct(v) }));
      card.append(el('div', { class: 'cen-bloco' },
        el('div', { class: 'cen-k', text: `Próximo jogo · ${p.em_casa ? 'em casa contra o' : 'fora contra o'} ${nomeT(p.adversario)}` }),
        el('div', { class: 'cen-chips' }, chip('Se vencer', p.vence, 'v'), chip('Se empatar', p.empata, 'e'), chip('Se perder', p.perde, 'd')),
        el('div', { class: 'small cen-obs', text: `Chance ${rot} depois de cada resultado.` })));
    }
    if (!p && c.ja_jogou) {
      card.append(el('div', { class: 'cen-bloco' },
        el('div', { class: 'cen-k', text: `Já jogou na ${c.rodada}ª rodada` }),
        el('div', { class: 'small cen-obs', text: 'Agora depende dos jogos que ainda faltam nesta rodada. O próximo jogo dele entra na conta quando a rodada terminar.' })));
    }
    // decide na rodada
    if (c.decide && c.decide.com === 'ja_jogou') {
      const j = D.jogos.find((y) => y.id === c.decide.jogo);
      if (j) {
        const torc = c.decide.torcer === 'empate' ? `${nomeT(j.casa)} e ${nomeT(j.fora)} empatarem`
          : `o ${nomeT(c.decide.torcer === 'casa' ? j.casa : j.fora)} vencer o ${nomeT(c.decide.torcer === 'casa' ? j.fora : j.casa)}`;
        const nao = c.decide.torcer === 'empate' ? `não houver empate entre ${nomeT(j.casa)} e ${nomeT(j.fora)}`
          : `o ${nomeT(c.decide.torcer === 'casa' ? j.casa : j.fora)} não vencer`;
        card.append(el('p', { class: 'cen-decide ' + (g4 ? 'bom' : 'ruim'),
          text: g4 ? `Praticamente garante ${pre ? 'ao menos a pré-Liberta' : 'a vaga na Liberta'} já nesta rodada se ${torc}.`
            : `Fica praticamente rebaixado nesta rodada se ${nao}.` }));
      }
    } else if (c.decide) {
      const j = D.jogos.find((y) => y.id === c.decide.jogo);
      if (j) {
        const torc = c.decide.torcer === 'empate' ? `${nomeT(j.casa)} e ${nomeT(j.fora)} empatarem`
          : `o ${nomeT(c.decide.torcer === 'casa' ? j.casa : j.fora)} vencer o ${nomeT(c.decide.torcer === 'casa' ? j.fora : j.casa)}`;
        card.append(el('p', { class: 'cen-decide ' + (g4 ? 'bom' : 'ruim'),
          text: g4 ? `Praticamente garante ${pre ? 'ao menos a pré-Liberta' : 'a vaga na Liberta'} já nesta rodada se vencer e ${torc}.`
            : `Fica praticamente rebaixado nesta rodada se perder e ${c.decide.torcer === 'empate' ? 'não houver empate entre ' + nomeT(j.casa) + ' e ' + nomeT(j.fora) : 'o ' + nomeT(c.decide.torcer === 'casa' ? j.casa : j.fora) + ' não vencer'}.` }));
      }
    }
    // quem secar
    if (c.secar && c.secar.length) {
      const ul = el('ul', { class: 'cen-secar' });
      c.secar.slice(0, 2).forEach((x) => {
        const f = frasesTorcida(x);
        if (f) ul.append(el('li', null, el('span', { text: f }), el('span', { class: 'small num', text: ` → ${pct(x.se_der)} ${rot} (senão ${pct(x.se_nao)})` })));
      });
      card.append(el('div', { class: 'cen-bloco' }, el('div', { class: 'cen-k', text: c.ja_jogou ? 'Quem secar no resto da rodada' : 'Quem secar nesta rodada' }), ul));
    }
    // meta de pontos
    const m = c.meta;
    if (m || !(c.matematica && c.matematica.possivel)) card.append(el('p', { class: 'cen-meta' }, m
      ? (g4 ? `Chegando a ${m.pontos} pontos (mais ${m.faltam} em ${m.jogos} jogo${m.jogos === 1 ? '' : 's'}), ${pre ? 'ao menos a pré-Liberta' : 'a Liberta'} fica praticamente garantida.`
        : `Chegando a ${m.pontos} pontos (mais ${m.faltam} em ${m.jogos} jogo${m.jogos === 1 ? '' : 's'}), fica praticamente livre do Z4.`)
      : (g4 ? 'Nem vencendo tudo a vaga está garantida: depende também de tropeços dos rivais.'
        : 'Nem vencendo tudo está garantido: depende também dos resultados dos rivais.')));
    // a conta exata (certeza matemática, sem depender de ninguém)
    const mt = c.matematica;
    if (mt) {
      const alvo = pre ? 'a vaga ao menos na pré-Liberta' : g4 ? 'a vaga na Liberta' : 'a permanência';
      card.append(el('p', { class: 'cen-mat' }, el('b', { text: '100% garantido: ' }),
        mt.possivel
          ? `${mt.faltam === 0 ? 'já tem os pontos, mas' : `com mais ${mt.faltam} ponto${mt.faltam === 1 ? '' : 's'} (chegando a ${mt.pontos})`} ${mt.faltam === 0 ? 'ainda depende de desempate' : `garante ${alvo} sem depender de ninguém`}.`
          : `mesmo vencendo os ${mt.jogos} jogo${mt.jogos === 1 ? '' : 's'}, só garante ${alvo} com tropeços dos rivais (precisaria de ${mt.pontos} pontos).`));
    }
    return card;
  }

  // tabela em tempo real: refeita no navegador a partir de todos os jogos encerrados + os que estão
  // rolando agora (com o placar do momento), a cada atualização do placar ao vivo
  function tabelaViva() {
    const st = {};
    D.times.forEach((t) => { st[t.id] = { ...t, pts: 0, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, sg: 0, vivo: null }; });
    D.jogos.forEach((j) => {
      const vivo = aoVivo(j);
      if (!(encerrado(j) || vivo) || j.gols_casa == null || j.gols_fora == null) return;
      [[j.casa, j.gols_casa, j.gols_fora], [j.fora, j.gols_fora, j.gols_casa]].forEach(([id, gp, gc]) => {
        const x = st[id]; if (!x) return;
        x.j++; x.gp += gp; x.gc += gc; x.sg = x.gp - x.gc;
        if (gp > gc) { x.v++; x.pts += 3; } else if (gp === gc) { x.e++; x.pts += 1; } else x.d++;
        if (vivo) x.vivo = gp > gc ? 'v' : gp === gc ? 'e' : 'd';
      });
    });
    const lista = Object.values(st).sort((a, b) => b.pts - a.pts || b.v - a.v || b.sg - a.sg || b.gp - a.gp || a.nome.localeCompare(b.nome));
    // posição antes dos jogos em andamento (para mostrar quem sobe e quem desce agora)
    const antes = Object.values(st).map((x) => {
      const y = { id: x.id, nome: x.nome, pts: x.pts, v: x.v, sg: x.sg, gp: x.gp };
      D.jogos.filter(aoVivo).forEach((j) => {
        if (j.gols_casa == null) return;
        const gp = j.casa === x.id ? j.gols_casa : j.fora === x.id ? j.gols_fora : null;
        if (gp == null) return;
        const gc = j.casa === x.id ? j.gols_fora : j.gols_casa;
        y.pts -= gp > gc ? 3 : gp === gc ? 1 : 0; y.v -= gp > gc ? 1 : 0; y.sg -= gp - gc; y.gp -= gp;
      });
      return y;
    }).sort((a, b) => b.pts - a.pts || b.v - a.v || b.sg - a.sg || b.gp - a.gp || a.nome.localeCompare(b.nome));
    const posAntes = Object.fromEntries(antes.map((y, i) => [y.id, i + 1]));
    lista.forEach((x, i) => { x.pos = i + 1; x.mov = posAntes[x.id] - x.pos; });
    return lista;
  }
  function telaTabela(app) {
    app.append(secHead('Classificação', 'Tabela do Brasileirão', null, 'h1'));
    const seg = el('div', { class: 'seg seg-scroll', role: 'group', 'aria-label': 'Visão da tabela' });
    [['classificacao', 'Geral'], ['turnos', 'Turnos'], ['mandante', 'Mandante'], ['visitante', 'Visitante'], ['chances', 'Chances']].forEach(([k, txt]) => {
      seg.append(el('button', { type: 'button', 'aria-pressed': String(estado.tabela === k), text: txt, onclick: () => { estado.tabela = k; render(); } }));
    });
    app.append(seg);
    if (estado.tabela === 'turnos') {
      if (!estado.turno) estado.turno = rodadaAtual() > 19 ? 2 : 1;
      const st2 = el('div', { class: 'seg', role: 'group', 'aria-label': 'Turno', style: 'max-width:22rem' });
      [[1, '1º turno'], [2, '2º turno']].forEach(([k, txt]) => st2.append(el('button', { type: 'button', 'aria-pressed': String(estado.turno === k), text: txt,
        onclick: () => { estado.turno = k; render(); } })));
      app.append(st2);
    }

    const card = el('div', { class: 'card' });
    const wrap = el('div', { class: 'tbl-wrap' });
    alturaTopo();
    const tb = el('tbody');
    let head;
    if (estado.tabela === 'classificacao') {
      head = ['#', 'Clube', 'Pts', 'J', 'V', 'E', 'D', 'GP', 'GC', 'SG', 'Últimos 5'];
      const viva = tabelaViva();
      const zc = zonasDaLista(viva.map((t) => t.id));
      viva.forEach((t) => tb.append(el('tr', { class: 'z-' + zc[t.id] + (t.vivo ? ' tr-vivo' : '') },
        el('td', { class: 'pos' }, String(t.pos), t.mov ? el('span', { class: 'mov ' + (t.mov > 0 ? 'sobe' : 'desce'), text: t.mov > 0 ? '▲' : '▼' }) : ''),
        el('td', { class: 'sticky-col2' }, timeLinkSigla(t.id)),
        el('td', { class: 'pts', text: t.pts }), el('td', { text: t.j }), el('td', { text: t.v }), el('td', { text: t.e }), el('td', { text: t.d }),
        el('td', { text: t.gp }), el('td', { text: t.gc }), el('td', { text: sgTxt(t.sg) }),
        el('td', null, forma(t.forma)))));
    } else if (estado.tabela === 'mandante' || estado.tabela === 'visitante' || estado.tabela === 'turnos') {
      const turno = estado.tabela === 'turnos' ? estado.turno : null;
      head = ['#', 'Clube', 'Pts', 'J', 'V', 'E', 'D', 'GP', 'GC', 'SG', 'Aprov.'];
      const st = {};
      D.times.forEach((t) => { st[t.id] = { id: t.id, pts: 0, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0 }; });
      const soma = (id, gp, gc) => {
        const x = st[id]; if (!x) return;
        x.j++; x.gp += gp; x.gc += gc;
        if (gp > gc) { x.v++; x.pts += 3; } else if (gp === gc) { x.e++; x.pts += 1; } else x.d++;
      };
      D.jogos.filter(encerrado).forEach((j) => {
        if (turno) {
          if (turno === 1 ? j.rodada > 19 : j.rodada <= 19) return;
          soma(j.casa, j.gols_casa, j.gols_fora); soma(j.fora, j.gols_fora, j.gols_casa);
        } else if (estado.tabela === 'mandante') soma(j.casa, j.gols_casa, j.gols_fora);
        else soma(j.fora, j.gols_fora, j.gols_casa);
      });
      Object.values(st).sort((a, b) => b.pts - a.pts || b.v - a.v || (b.gp - b.gc) - (a.gp - a.gc) || b.gp - a.gp)
        .forEach((x, i) => tb.append(el('tr', null,
          el('td', { class: 'pos', text: i + 1 }),
          el('td', { class: 'sticky-col2' }, timeLinkSigla(x.id)),
          el('td', { class: 'pts', text: x.pts }), el('td', { text: x.j }), el('td', { text: x.v }), el('td', { text: x.e }), el('td', { text: x.d }),
          el('td', { text: x.gp }), el('td', { text: x.gc }), el('td', { text: sgTxt(x.gp - x.gc) }),
          el('td', { text: x.j ? Math.round(x.pts / (x.j * 3) * 100) + '%' : '—' }))));
    } else {
      head = ['#', 'Clube', 'Pts', 'Projeção', 'Título', 'Liberta', 'Pré-Liberta', 'Sula', 'Rebaix.'];
      const proj = D.times.slice().sort((a, b) => b.pts_projetados - a.pts_projetados);
      const zp = zonasDaLista(proj.map((t) => t.id));
      proj.forEach((t, i) => tb.append(el('tr', { class: 'z-' + zp[t.id] },
        el('td', { class: 'pos', text: i + 1 }),
        el('td', { class: 'sticky-col2' }, timeLinkSigla(t.id)),
        el('td', { class: 'pts', text: t.pts }), el('td', { text: n1(t.pts_projetados) }),
        el('td', null, heat(t.titulo, 'var(--accent)')), el('td', null, heat(t.libertadores, 'var(--info)')),
        el('td', null, heat(t.pre_libertadores, 'var(--teal)')), el('td', null, heat(t.sulamericana, 'var(--good)')),
        el('td', null, heat(t.rebaixamento, 'var(--bad)')))));
    }
    wrap.append(el('table', null, el('thead', null, el('tr', null, head.map((h, i) => el('th', { class: (i === 1 ? 'sticky-col2' : ''), text: h })))), tb));
    const porMando = estado.tabela === 'mandante' || estado.tabela === 'visitante' || estado.tabela === 'turnos';
    if (porMando) card.append(wrap, el('div', { class: 'zones' }, el('span', { text: estado.tabela === 'turnos'
      ? `Só os jogos do ${estado.turno}º turno (rodadas ${estado.turno === 1 ? '1 a 19' : '20 a 38'}). Aprov. = aproveitamento dos pontos disputados.`
      : estado.tabela === 'mandante'
        ? 'Só os jogos em casa. Aprov. = aproveitamento dos pontos disputados.'
        : 'Só os jogos fora de casa. Aprov. = aproveitamento dos pontos disputados.' })));
    else card.append(wrap, el('div', { class: 'zones' },
      el('span', null, el('i', { style: 'background:var(--info)' }), 'Liberta'),
      el('span', null, el('i', { style: 'background:var(--teal)' }), 'Pré-Liberta'),
      el('span', null, el('i', { style: 'background:var(--good)' }), 'Sula'),
      el('span', null, el('i', { style: 'background:var(--bad)' }), 'Rebaixamento'),
      estado.tabela === 'chances' ? el('span', { text: 'Ordenada pela projeção de pontos' }) : null));
    if (porMando) { app.append(card); return; }
    app.append(card, el('p', { class: 'small', text: textoVagas() }));
  }

  function telaRodadas(app) {
    if (estado.rodada == null) estado.rodada = rodadaAtual();
    const r = estado.rodada;
    const atual = rodadaAtual();
    app.append(secHead('Todas as rodadas', 'Rodadas', null, 'h1'));
    const chips = el('div', { class: 'rounds', role: 'group', 'aria-label': 'Escolha a rodada' });
    for (let i = 1; i <= 38; i++) {
      const feitos = D.jogos.filter((j) => j.rodada === i).every(encerrado);
      chips.append(el('button', {
        type: 'button', 'aria-pressed': String(i === r), class: (feitos ? 'done' : '') + (i === atual ? ' atual' : ''),
        'aria-label': `${i}ª rodada`, text: i, onclick: () => { estado.rodada = i; render(); },
      }));
    }
    const fixa = el('div', { class: 'rod-fixa' }, chips);
    app.append(fixa);
    alturaTopo();
    const nav = el('div', { class: 'round-nav' },
      el('h2', { text: `${r}ª rodada` }),
      el('div', { class: 'arrows' },
        el('button', { class: 'btn', type: 'button', disabled: r <= 1, 'aria-label': 'Rodada anterior', text: '←', onclick: () => { estado.rodada = r - 1; render(); } }),
        el('button', { class: 'btn', type: 'button', disabled: r >= 38, 'aria-label': 'Próxima rodada', text: '→', onclick: () => { estado.rodada = r + 1; render(); } })));
    fixa.append(nav);
    const jogos = D.jogos.filter((j) => j.rodada === r).sort((a, b) => a.data.localeCompare(b.data));
    if (jogos.some((j) => !encerrado(j))) app.append(legendaJogo());
    const g = el('div', { class: 'games' });
    jogos.forEach((j) => g.append(cartaoJogo(j, { curto: true })));
    app.append(g);
    requestAnimationFrame(() => {
      const b = chips.querySelector('[aria-pressed="true"]');
      if (b) chips.scrollLeft = b.offsetLeft - chips.clientWidth / 2 + b.clientWidth / 2;
    });
  }

  function linhaJogador(p, rank, modo) {
    const t = T[p.time];
    const quem = el('div', { class: 'who' },
      p.pid ? el('a', { class: 'pl-nome', href: '#jogador-' + p.pid }, el('b', { text: p.nome })) : el('b', { text: p.nome }),
      el('span', { class: 'small' }, escudo(p.time), el('a', { href: '#clube-' + p.time, text: t ? t.nome : '' }), ` · ${p.jogos} jogos`));
    const valor = modo === 'gols' ? p.gols : modo === 'uteis' ? p.uteis : p.assistencias;
    const stat = el('div', { class: 'stat' },
      el('div', { class: 'big num' }, String(valor), el('small', { text: modo === 'gols' ? 'gols' : modo === 'uteis' ? 'úteis' : 'assist.' })));
    return el('div', { class: 'pl' }, el('span', { class: 'rk num', text: rank }), quem, stat);
  }

  // ---------- jogadores
  // grupos da lista do elenco; quem não tem posição informada fica com os atacantes
  const GRUPO_POS = (pos) => /goleiro/i.test(pos || '') ? 0 : /zagueiro|lateral|ala|defensor/i.test(pos || '') ? 1 : /meia|volante|meio/i.test(pos || '') ? 2 : 3;
  const NOME_GRUPO = ['Goleiros', 'Defensores', 'Meio-campistas', 'Atacantes'];
  // as 7 funções (robô) e o lado do campo de laterais e pontas
  const FUNCOES7 = [['goleiro', 'Goleiros'], ['zagueiro', 'Zagueiros'], ['lateral', 'Laterais'], ['volante', 'Volantes'], ['meia', 'Meias'], ['ponta', 'Pontas'], ['centroavante', 'Centroavantes'], ['outros', 'Outros (poucos minutos)']];
  const funcao7 = (y) => (y.pos ? FUNCAO(y.pos) : 'outros');
  const posAbrev = (y) => {
    const f = funcao7(y);
    if (f === 'lateral') return y.lado === 'E' ? 'LE' : y.lado === 'D' ? 'LD' : 'LAT';
    if (f === 'ponta') return y.lado === 'E' ? 'PE' : y.lado === 'D' ? 'PD' : 'PON';
    return { goleiro: 'GOL', zagueiro: 'ZAG', volante: 'VOL', meia: 'MEI', centroavante: 'CA' }[f] || '–';
  };
  const posNome = (y) => {
    const f = funcao7(y);
    if (f === 'lateral') return y.lado === 'E' ? 'Lateral-esquerdo' : y.lado === 'D' ? 'Lateral-direito' : 'Lateral';
    if (f === 'ponta') return y.lado === 'E' ? 'Ponta-esquerda' : y.lado === 'D' ? 'Ponta-direita' : 'Ponta';
    return { goleiro: 'Goleiro', zagueiro: 'Zagueiro', volante: 'Volante', meia: 'Meia', centroavante: 'Centroavante' }[f];
  };
  // função para o scout (mais detalhada que o grupo)
  const FUNCAO = (pos) => /goleiro/i.test(pos || '') ? 'goleiro' : /zagueiro|defensor/i.test(pos || '') ? 'zagueiro'
    : /lateral|ala/i.test(pos || '') ? 'lateral' : /volante|meio-campista/i.test(pos || '') ? 'volante' : /meia/i.test(pos || '') ? 'meia'
      : /ponta/i.test(pos || '') ? 'ponta' : 'centroavante';
  const NOME_FUNCAO = { goleiro: 'goleiros', zagueiro: 'zagueiros', lateral: 'laterais', volante: 'volantes e meio-campistas', meia: 'meias ofensivos', ponta: 'pontas', centroavante: 'atacantes e centroavantes' };
  const RES_FUNCAO = { goleiro: 'Goleiro', zagueiro: 'Zagueiro', lateral: 'Lateral', volante: 'Volante', meia: 'Meia ofensivo', ponta: 'Ponta', centroavante: 'Centroavante' };
  const p90f = (v, y) => (y.minutos ? (v || 0) * 90 / y.minutos : 0);
  const n2f = (v) => (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pcf = (v) => Math.round(v * 100) + '%';
  // [rótulo, valor, formato, menor é melhor?]
  const METRICAS = {
    goleiro: [
      ['Defesas por 90', (y) => p90f(y.defesas, y), n2f],
      ['% de defesas', (y) => ((y.defesas || 0) + (y.gols_sofridos || 0) ? (y.defesas || 0) / ((y.defesas || 0) + (y.gols_sofridos || 0)) : 0), pcf],
      ['Gols sofridos por 90', (y) => p90f(y.gols_sofridos, y), n2f, true],
      ['Jogos sem sofrer gol', (y) => (y.titular ? (y.sem_sofrer || 0) / y.titular : 0), pcf],
      ['Defesas em chutes de dentro da área por 90', (y) => p90f(y.def_area, y), n2f],
      ['xG defendido por 90', (y) => p90f(y.xg_defendido, y), n2f],
      ['Pênaltis defendidos', (y) => y.def_pen || 0, (v) => String(v)],
    ],
    zagueiro: [
      ['Gols sofridos com ele em campo por 90', (y) => p90f(y.gols_sofridos, y), n2f, true],
      ['Faltas cometidas por 90', (y) => p90f(y.faltas, y), n2f, true],
      ['Cartões por 90', (y) => p90f((y.amarelos || 0) + 2 * (y.vermelhos || 0), y), n2f, true],
      ['Pênaltis cometidos', (y) => y.penaltis_cometidos || 0, (v) => String(v), true],
      ['Cabeceios para o gol por 90', (y) => p90f(y.cabeceios, y), n2f],
      ['Gols', (y) => y.gols || 0, (v) => String(v)],
      ['Passes para finalização por 90', (y) => p90f(y.chances, y), n2f],
    ],
    lateral: [
      ['Passes para finalização por 90', (y) => p90f(y.chances, y), n2f],
      ['Cruzamentos que viraram finalização por 90', (y) => p90f(y.ch_cruz, y), n2f],
      ['Assistências por 90', (y) => p90f(y.assist, y), n2f],
      ['xA por 90', (y) => p90f(y.xa, y), n2f],
      ['Faltas sofridas por 90', (y) => p90f(y.sofridas, y), n2f],
      ['Gols sofridos com ele em campo por 90', (y) => p90f(y.gols_sofridos, y), n2f, true],
      ['Faltas cometidas por 90', (y) => p90f(y.faltas, y), n2f, true],
    ],
    volante: [
      ['Gols sofridos com ele em campo por 90', (y) => p90f(y.gols_sofridos, y), n2f, true],
      ['Faltas cometidas por 90', (y) => p90f(y.faltas, y), n2f, true],
      ['Cartões por 90', (y) => p90f((y.amarelos || 0) + 2 * (y.vermelhos || 0), y), n2f, true],
      ['Faltas sofridas por 90', (y) => p90f(y.sofridas, y), n2f],
      ['Passes para finalização por 90', (y) => p90f(y.chances, y), n2f],
      ['Chutes de fora da área por 90', (y) => p90f(y.chutes_fora, y), n2f],
      ['Participações em gol por 90', (y) => p90f((y.gols || 0) + (y.assist || 0), y), n2f],
    ],
    meia: [
      ['Passes para finalização por 90', (y) => p90f(y.chances, y), n2f],
      ['xA por 90', (y) => p90f(y.xa, y), n2f],
      ['Assistências por 90', (y) => p90f(y.assist, y), n2f],
      ['Passes em profundidade para finalização por 90', (y) => p90f(y.ch_enfiada, y), n2f],
      ['Chances em bola parada por 90', (y) => p90f(y.ch_parada, y), n2f],
      ['Gols por 90', (y) => p90f(y.gols, y), n2f],
      ['xG por 90', (y) => p90f(y.xg, y), n2f],
      ['Faltas sofridas por 90', (y) => p90f(y.sofridas, y), n2f],
    ],
    ponta: [
      ['Gols por 90', (y) => p90f(y.gols, y), n2f],
      ['xG por 90', (y) => p90f(y.xg, y), n2f],
      ['Finalizações por 90', (y) => p90f(y.chutes, y), n2f],
      ['Passes para finalização por 90', (y) => p90f(y.chances, y), n2f],
      ['Cruzamentos que viraram finalização por 90', (y) => p90f(y.ch_cruz, y), n2f],
      ['Assistências por 90', (y) => p90f(y.assist, y), n2f],
      ['Faltas sofridas por 90', (y) => p90f(y.sofridas, y), n2f],
    ],
    centroavante: [
      ['Gols por 90', (y) => p90f(y.gols, y), n2f],
      ['xG por 90', (y) => p90f(y.xg, y), n2f],
      ['Gols − xG', (y) => (y.gols || 0) - (y.xg || 0), (v) => (v > 0 ? '+' : '') + v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })],
      ['Gols por finalização', (y) => (y.chutes ? (y.gols || 0) / y.chutes : 0), pcf],
      ['% de chutes no gol', (y) => (y.chutes ? (y.no_alvo || 0) / y.chutes : 0), pcf],
      ['Grandes chances por 90', (y) => p90f(y.grandes_chances, y), n2f],
      ['Gols de cabeça', (y) => y.gols_cabeca || 0, (v) => String(v)],
      ['Impedimentos por 90', (y) => p90f(y.impedimentos, y), n2f, true],
    ],
  };
  function telaJogadores(app) {
    app.append(secHead('Jogadores', 'Jogadores do Brasileirão', null, 'h1'));
    const seg = el('div', { class: 'seg seg-auto seg-jog', role: 'group', 'aria-label': 'Visão' });
    [['clube', 'Por clube'], ['gols', 'Artilheiros'], ['assistencias', 'Garçons'], ['uteis', 'Gols Úteis'], ['selecao', 'Seleção do Campeonato']].forEach(([k, txt]) => {
      seg.append(el('button', { type: 'button', 'aria-pressed': String(estado.artilharia === k), text: txt, onclick: () => { estado.artilharia = k; render(); } }));
    });
    app.append(seg);
    if (estado.artilharia === 'clube') return jogadoresPorClube(app);
    if (estado.artilharia === 'uteis') return golsUteis(app);
    if (estado.artilharia === 'selecao') return selecao(app);
    const modo = estado.artilharia;
    const fonte = P && P.jogadores && P.jogadores.length
      ? P.jogadores.map((x) => ({ pid: x.id, nome: x.nome, time: x.clube, jogos: x.jogos, gols: x.gols, assistencias: x.assist }))
      : D.jogadores;
    const lista = fonte.filter((p) => (modo === 'gols' ? p.gols : p.assistencias) > 0)
      .sort((a, b) => modo === 'gols' ? (b.gols - a.gols || b.assistencias - a.assistencias || a.jogos - b.jogos) : (b.assistencias - a.assistencias || b.gols - a.gols || a.jogos - b.jogos))
      .slice(0, 50);
    const card = el('div', { class: 'card players' });
    let rank = 0, ultimo = null;
    lista.forEach((p, i) => {
      const v = modo === 'gols' ? p.gols : p.assistencias;
      if (v !== ultimo) { rank = i + 1; ultimo = v; }
      card.append(linhaJogador(p, rank, modo === 'gols' ? 'gols' : 'assist'));
    });
    app.append(card);
  }

  // seleção do campeonato em 4-3-3: nota = média dos percentis do scout da função (mín. de minutos)
  const MIN_SELECAO = 1000;
  function notasPorFuncao(todos) {
    const nota = new Map();
    Object.keys(METRICAS).forEach((fn) => {
      const pool = todos.filter((y) => FUNCAO(y.pos) === fn && (y.minutos || 0) >= MIN_SELECAO && y.pos);
      if (!pool.length) return;
      const ms = METRICAS[fn].map(([, f, , inv]) => { const vs = pool.map((y) => f(y)); return [f, inv, vs]; });
      pool.forEach((y) => {
        const pcs = ms.map(([f, inv, vs]) => { const v = f(y); return vs.filter((w) => (inv ? w > v : w < v)).length / Math.max(1, vs.length - 1); });
        nota.set(y.id, Math.round(100 * pcs.reduce((a, b) => a + b, 0) / pcs.length));
      });
    });
    return nota;
  }
  function selecao(app) {
    if (!P) { app.append(el('p', { class: 'small', text: 'Carregando jogadores…' })); carregarJogadores(); return; }
    const todos = P.jogadores || [];
    // nota média por jogo, na mesma escala do melhor do jogo (Sofascore): só quem tem minutos e jogos suficientes
    const nota = new Map(todos.filter((y) => y.nota && (y.minutos || 0) >= MIN_SELECAO && (y.nota_jogos || 0) >= 10 && y.pos).map((y) => [y.id, y.nota]));
    const usados = new Set();
    const melhores = (filtro, n) => {
      const lista = todos.filter((y) => nota.has(y.id) && filtro(y) && !usados.has(y.id))
        .sort((a, b) => nota.get(b.id) - nota.get(a.id) || b.minutos - a.minutos);
      const esc = lista.slice(0, n);
      esc.forEach((y) => usados.add(y.id));
      return { esc, banco: lista.slice(n, n + 2) };
    };
    const P_ = (re) => (y) => re.test(y.pos || '');
    const vagas = [
      ['Goleiro', melhores(P_(/goleiro/i), 1)],
      ['Lateral-direito', melhores((y) => FUNCAO(y.pos) === 'lateral' && (y.lado === 'D' || /direit/i.test(y.pos)), 1)],
      ['Zagueiros', melhores(P_(/zagueiro/i), 2)],
      ['Lateral-esquerdo', melhores((y) => FUNCAO(y.pos) === 'lateral' && (y.lado === 'E' || /esquerd/i.test(y.pos)), 1)],
      ['Volante', melhores((y) => FUNCAO(y.pos) === 'volante', 1)],
      ['Meias', melhores((y) => FUNCAO(y.pos) === 'meia', 2)],
      ['Pontas', melhores((y) => FUNCAO(y.pos) === 'ponta', 2)],
      ['Centroavante', melhores((y) => FUNCAO(y.pos) === 'centroavante', 1)],
    ];
    const V = Object.fromEntries(vagas);
    const curto = (n) => { const ps = (n || '').trim().split(/\s+/); return ps.length === 1 || n.length <= 11 ? n : ps[ps.length - 1].length > 2 ? ps[ps.length - 1] : ps.slice(-2).join(' '); };
    const cor = (v) => (v >= 7.3 ? 'var(--good)' : v >= 7 ? 'var(--accent)' : 'var(--muted)');
    const nf = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const jog = (y) => (y ? el('a', { class: 'cp-j sel-j', href: '#jogador-' + y.id, title: `${y.nome} · ${T[y.clube] ? T[y.clube].nome : ''} · nota ${nf(nota.get(y.id))}` },
      el('span', { class: 'sel-esc' }, escudo(y.clube, 'md'), el('b', { class: 'sel-nota num', style: `background:${cor(nota.get(y.id))}`, text: nf(nota.get(y.id)) })),
      el('span', { class: 'cp-nome', text: curto(y.nome) })) : el('div', { class: 'cp-j' }));
    const pontas = V.Pontas.esc, meias = V.Meias.esc;
    const linhas = [
      [pontas[0], V.Centroavante.esc[0], pontas[1]],
      [meias[0], V.Volante.esc[0], meias[1]],
      [V['Lateral-esquerdo'].esc[0], V.Zagueiros.esc[0], V.Zagueiros.esc[1], V['Lateral-direito'].esc[0]],
      [V.Goleiro.esc[0]],
    ];
    app.append(el('div', { class: 'card cp-card' },
      el('div', { class: 'cp-rot' }, el('div', { class: 'cp-rot-l' }, el('b', { text: 'Seleção do Campeonato' }), el('span', { class: 'small', text: '4-3-3' }))),
      el('div', { class: 'campo sel-campo' }, el('div', { class: 'cp-meio', 'aria-hidden': 'true' }),
        el('div', { class: 'cp-metade casa' }, linhas.map((ln) => el('div', { class: 'cp-linha' }, ln.map(jog)))))));
    // quem ficou perto
    const card = el('div', { class: 'card players' });
    vagas.forEach(([rot, { esc, banco }]) => {
      card.append(el('div', { class: 'sel-pos' }, rot));
      esc.concat(banco).forEach((y, i) => {
        card.append(el('div', { class: 'pl' + (i >= esc.length ? ' sel-banco' : '') },
          el('span', { class: 'rk num', text: i < esc.length ? '★' : String(i + 1) }),
          el('div', { class: 'who' }, el('a', { class: 'pl-nome', href: '#jogador-' + y.id }, el('b', { text: y.nome })),
            el('span', { class: 'small' }, escudo(y.clube), el('a', { href: '#clube-' + y.clube, text: T[y.clube] ? T[y.clube].nome : '' }), ` · ${y.minutos.toLocaleString('pt-BR')} min`)),
          el('div', { class: 'stat' }, el('div', { class: 'big num', style: `color:${cor(nota.get(y.id))}` }, nf(nota.get(y.id)), el('small', { text: 'nota' })))));
      });
    });
    app.append(el('section', null, secHead('Posições', 'Titulares e os próximos da fila', null), card));
    app.append(el('p', { class: 'small', text: `A nota é a média das notas de cada jogo, na mesma escala do melhor do jogo (a do Sofascore: todos começam em 6,5). Entra quem jogou pelo menos ${MIN_SELECAO.toLocaleString('pt-BR')} minutos e 10 jogos. Atualiza a cada rodada.` }));
  }

  // gols úteis: gols que deixam o time exatamente 1 gol à frente (1x0, 2x1, 3x2...)
  function golsUteis(app) {
    if (!P) { app.append(el('p', { class: 'small', text: 'Carregando jogadores…' })); carregarJogadores(); return; }
    app.append(el('p', { class: 'small', style: 'margin:0 0 .8rem',
      text: 'Gols que mudam o resultado: os que deixam o time um gol à frente (o primeiro gol de um 0x0 e os de desempate, como 2x1 e 3x2) e os que empatam o jogo (1x1, 2x2…). Gols contra não contam.' }));
    const lista = (P.jogadores || []).filter((x) => x.gols_uteis > 0)
      .map((x) => ({ pid: x.id, nome: x.nome, time: x.clube, jogos: x.jogos, gols: x.gols || 0, uteis: x.gols_uteis }))
      .sort((a, b) => b.uteis - a.uteis || a.gols - b.gols || a.jogos - b.jogos)
      .slice(0, 50);
    if (!lista.length) { app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0', text: 'Os gols úteis aparecem aqui na próxima atualização do robô.' }))); return; }
    const card = el('div', { class: 'card players' });
    let rank = 0, ultimo = null;
    lista.forEach((p, i) => {
      if (p.uteis !== ultimo) { rank = i + 1; ultimo = p.uteis; }
      const linha = linhaJogador(p, rank, 'uteis');
      const quem = linha.querySelector('.who');
      if (quem) quem.append(el('span', { class: 'small', text: `${p.uteis} de ${p.gols} gols (${Math.round(100 * p.uteis / (p.gols || p.uteis))}%)` }));
      card.append(linha);
    });
    app.append(card);
  }

  function jogadoresPorClube(app) {
    const times = D.times.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!estado.jogClube) estado.jogClube = String(times[0].id);
    const filtro = el('div', { class: 'clubes-filtro', role: 'group', 'aria-label': 'Escolha o clube' });
    times.forEach((t) => filtro.append(el('button', { type: 'button', 'aria-pressed': String(estado.jogClube === String(t.id)), 'aria-label': t.nome, title: t.nome,
      onclick: () => { estado.jogClube = String(t.id); render(); } }, escudo(t.id, 'tb'))));
    app.append(filtro);
    if (!P) { app.append(el('p', { class: 'small', text: 'Carregando jogadores…' })); carregarJogadores(); return; }
    const cid = +estado.jogClube;
    const elenco = (P.jogadores || []).filter((x) => x.clube === cid && x.jogos > 0)
      .sort((a, b) => GRUPO_POS(a.pos) - GRUPO_POS(b.pos) || b.jogos - a.jogos || a.nome.localeCompare(b.nome));
    if (!elenco.length) { app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0', text: 'Os jogadores deste clube aparecem aqui na próxima atualização do robô.' }))); return; }
    const t = T[cid];
    app.append(el('div', { class: 'arb-clube', style: 'margin-bottom:.8rem' }, escudo(cid, 'md'), el('div', null, el('b', { text: t ? t.nome : '' }),
      el('div', { class: 'small', text: `${elenco.length} jogadores usados na temporada` }))));

    // destaques do elenco: quem lidera cada número
    const pctP = (y) => (y.passes ? (y.passes_certos || 0) / y.passes : 0);
    const cart = (y) => (y.amarelos || 0) + (y.vermelhos || 0);
    const DESTAQUES = [
      ['Artilheiro', (y) => y.gols || 0, (v) => `${v} gol${v === 1 ? '' : 's'}`],
      ['Garçom', (y) => y.assist || 0, (v) => `${v} assist.`],
      ['Melhor nota', (y) => ((y.nota_jogos || 0) >= 5 ? y.nota || 0 : 0), (v) => n2f(v)],
      ['Mais passes', (y) => y.passes || 0, (v) => `${v.toLocaleString('pt-BR')} passes`],
      ['Melhor % de passe', (y) => ((y.passes || 0) >= 300 ? pctP(y) : 0), (v) => (100 * v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'],
      ['Mais desarmes', (y) => y.desarmes || 0, (v) => `${v} desarmes`],
      ['Mais finalizações', (y) => y.chutes || 0, (v) => `${v} chutes`],
      ['Mais faltas', (y) => y.faltas || 0, (v) => `${v} faltas`],
      ['Mais cartões', cart, (v, y) => `${y.amarelos || 0} 🟨 ${y.vermelhos || 0} 🟥`],
    ];
    const dq = el('div', { class: 'dq-grid' });
    DESTAQUES.forEach(([rot, f, fmt]) => {
      const max = Math.max(...elenco.map(f));
      if (!(max > 0)) return;
      const lid = elenco.filter((y) => f(y) === max).sort((a, b) => (a.minutos || 0) - (b.minutos || 0));
      dq.append(el('a', { class: 'dq-t', href: '#jogador-' + lid[0].id },
        el('small', { text: rot }),
        el('b', { text: lid[0].nome + (lid.length > 1 ? ` e mais ${lid.length - 1}` : '') }),
        el('span', { text: fmt(max, lid[0]) })));
    });
    if (dq.children.length) app.append(el('div', { class: 'card pad', style: 'margin-bottom:.8rem' }, el('div', { class: 'eyebrow', style: 'margin-bottom:.5rem', text: 'Destaques do elenco' }), dq));

    // ordenar a lista
    const COLS = [
      ['pos', 'Pos.', null],
      ['jogos', 'J', (y) => y.jogos || 0],
      ['minutos', 'Min', (y) => y.minutos || 0],
      ['gols', 'G', (y) => y.gols || 0],
      ['assist', 'A', (y) => y.assist || 0],
      ['nota', 'Nota', (y) => y.nota || 0, (v) => (v ? n2f(v) : '–')],
      ['chutes', 'Chutes', (y) => y.chutes || 0],
      ['passes', 'Passes', (y) => y.passes || 0],
      ['pctpasse', '% passe', (y) => ((y.passes || 0) >= 50 ? pctP(y) : 0), (v) => (v ? Math.round(100 * v) + '%' : '–')],
      ['desarmes', 'Desarmes', (y) => y.desarmes || 0],
      ['faltas', 'Faltas', (y) => y.faltas || 0],
      ['amarelos', '🟨', (y) => y.amarelos || 0],
      ['vermelhos', '🟥', (y) => y.vermelhos || 0],
    ];
    const ord = estado.jogOrdem || 'pos';
    const sel = el('select', { class: 'jg-ord', 'aria-label': 'Ordenar por', onchange: (e) => { estado.jogOrdem = e.target.value; render(); } },
      COLS.map(([k, rot]) => el('option', { value: k, selected: k === ord ? '' : null, text: k === 'pos' ? 'Posição' : { J: 'Jogos', Min: 'Minutos', G: 'Gols', A: 'Assistências', '🟨': 'Cartões amarelos', '🟥': 'Cartões vermelhos' }[rot] || rot })));
    app.append(el('label', { class: 'jg-ord-l' }, el('span', { text: 'Ordenar por' }), sel));

    const tabela = (lista, titulo) => {
      const tb = el('tbody');
      lista.forEach((x) => tb.append(el('tr', { class: 'clicavel', onclick: () => { location.hash = '#jogador-' + x.id; } },
        el('td', { class: 'l sticky-col' }, el('a', { class: 'jg-nome', href: '#jogador-' + x.id, text: x.nome })),
        COLS.map(([k, , f, fmt]) => k === 'pos' ? el('td', { class: 'pos-ab', text: posAbrev(x) })
          : el('td', { class: 'num' + (k === ord ? ' ord' : ''), text: fmt ? fmt(f(x)) : String(f(x)) })))));
      return el('div', { class: 'card' }, titulo ? el('div', { class: 'eyebrow pad', style: 'padding-bottom:0', text: titulo }) : null,
        el('div', { class: 'tbl-wrap' }, el('table', { class: 'jg-tbl' },
          el('thead', null, el('tr', null, el('th', { class: 'l sticky-col', text: 'Jogador' }),
            COLS.map(([k, rot]) => el('th', { class: k === ord ? 'ord' : null, style: 'cursor:pointer', title: 'Ordenar', onclick: () => { estado.jogOrdem = k; render(); }, text: rot })))),
          tb)));
    };
    const blocos = el('div', { class: 'jg-blocos' });
    if (ord === 'pos') {
      FUNCOES7.forEach(([fn, titulo]) => {
        const g = elenco.filter((y) => funcao7(y) === fn).sort((a, b) => (b.minutos || 0) - (a.minutos || 0) || b.jogos - a.jogos);
        if (g.length) blocos.append(tabela(g, titulo));
      });
    } else {
      const f = COLS.find((c) => c[0] === ord)[2];
      blocos.append(tabela(elenco.slice().sort((a, b) => f(b) - f(a) || (a.minutos || 0) - (b.minutos || 0)), null));
    }
    app.append(blocos);
    app.append(el('p', { class: 'small', text: 'Toque no nome da coluna para ordenar. Toque no jogador para ver a ficha completa. Passes e desarmes: ESPN.' }));
  }

  function telaJogador(app, pid) {
    if (estado.voltarJanela) app.append(el('a', { class: 'back', href: '#janela', text: '← Janela', onclick: () => { estado.voltarJanela = false; } }));
    else app.append(el('a', { class: 'back', href: '#jogadores', text: '← Jogadores', onclick: () => { estado.artilharia = 'clube'; } }));
    if (!P) { app.append(el('p', { class: 'small', text: 'Carregando…' })); carregarJogadores(); return; }
    const x = (P.jogadores || []).find((y) => y.id === pid);
    if (!x) { app.append(el('p', { class: 'erro', text: 'Jogador não encontrado.' })); return; }
    estado.jogClube = String(x.clube);
    const t = T[x.clube];
    const goleiro = GRUPO_POS(x.pos) === 0;
    const iniciais = (x.nome || '?').split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    app.append(el('header', { class: 'card jg-ficha' },
      el('div', { class: 'dq-av av-wrap' }, avatar(x.nome, t ? t.nome : '', x.camisa, 64, x.id), escudo(x.clube, 'md')),
      el('div', null, el('h1', { class: 'jg-h1', text: x.nome }), x.nomeCompleto ? el('div', { class: 'jg-nc', text: x.nomeCompleto }) : null,
        FOTOS[x.id] ? el('a', { class: 'jg-cred', href: FOTOS[x.id].p || 'https://commons.wikimedia.org', target: '_blank', rel: 'noopener',
          text: `Foto: ${FOTOS[x.id].a} · ${FOTOS[x.id].l} · Wikimedia Commons` }) : null,
        el('div', { class: 'small' }, el('a', { href: '#clube-' + x.clube, text: t ? t.nome : '' }), x.pos ? ` · ${posNome(x)}` : '', x.camisa ? ` · camisa ${x.camisa}` : ''))));
    // melhores momentos: busca no YouTube pelo nome, clube e ano (o vídeo fica no YouTube, não no site)
    const ano = (D.temporada && D.temporada.inicio ? D.temporada.inicio.slice(0, 4) : new Date().getFullYear());
    const q = encodeURIComponent(`${x.nome} ${t ? t.nome : ''} highlights ${ano}`);
    const hv = HL && HL[x.id] && HL[x.id].v ? HL[x.id] : null;
    app.append(el('a', { class: 'hl-btn', href: hv ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(hv.v) : 'https://www.youtube.com/results?search_query=' + q, target: '_blank', rel: 'noopener' },
      el('span', { class: 'hl-play', 'aria-hidden': 'true', text: '▶' }),
      el('span', null, el('b', { text: `Highlights de ${x.nome} · ${ano}` }), el('small', { text: hv ? hv.t : 'Abre os vídeos no YouTube' }))));
    if (!FIC) carregarFichas();
    const fx = fichaScout(x);
    if (fx) app.append(fx);
    // ranking entre todos os jogadores do campeonato
    const todos = P.jogadores || [];
    const pos = (campo) => { const v = x[campo] || 0; if (!v) return null; return 1 + todos.filter((y) => (y[campo] || 0) > v).length; };
    const por = (v) => x.jogos ? ((v || 0) / x.jogos).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '–';
    const tile = (rot, val, sub, campo) => {
      const r = campo ? pos(campo) : null;
      return el('div', { class: 'es-t' }, el('small', { text: rot }),
        el('div', { class: 'es-v' }, el('b', { class: 'num', text: String(val) }), r && r <= 50 ? el('span', { class: 'es-r ' + (r <= 10 ? 'top' : ''), title: `${r}º no campeonato`, text: `${r}º` }) : null),
        sub ? el('small', { text: sub }) : null);
    };
    const grupo = (titulo, tiles) => el('div', { class: 'card es-g' }, el('div', { class: 'eyebrow', text: titulo }), el('div', { class: 'es-grid' }, tiles.filter(Boolean)));
    const pctTxt2 = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
    const min = x.minutos || 0;
    const p90 = (v) => (min >= 90 ? ((v || 0) * 90 / min).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '–');
    const dec = (v, c = 1) => (v == null ? '–' : (+v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }));
    const sinal = (v) => (v > 0 ? '+' : '') + dec(v);
    const grupos = [grupo('Participação', [tile('Jogos', x.jogos, `${x.titular || 0} como titular · ${x.entrou || 0} saindo do banco`, 'jogos'),
      tile('Minutos', min ? min.toLocaleString('pt-BR') : '–', min && x.jogos ? `${Math.round(min / x.jogos)} por jogo` : null, 'minutos'),
      tile('Participações em gol', (x.gols || 0) + (x.assist || 0), `${p90((x.gols || 0) + (x.assist || 0))} por 90 min`, null),
      tile('Minutos por gol', x.gols && min ? Math.round(min / x.gols) : '–', null, null)])];
    if (goleiro) {
      grupos.push(grupo('Goleiro', [tile('Defesas', x.defesas || 0, `${p90(x.defesas)} por 90 min`, 'defesas'),
        tile('Gols sofridos', x.gols_sofridos || 0, `${p90(x.gols_sofridos)} por 90 min`, null),
        tile('Jogos sem sofrer gol', x.sem_sofrer || 0, null, 'sem_sofrer'),
        tile('Defesas a cada 100 chutes no gol', (x.defesas || 0) + (x.gols_sofridos || 0) ? Math.round(100 * (x.defesas || 0) / ((x.defesas || 0) + (x.gols_sofridos || 0))) : '–', null, null)]));
    } else {
      grupos.push(grupo('Finalização', [tile('Gols', x.gols || 0, `${p90(x.gols)} por 90 min`, 'gols'),
        tile('xG estimado', dec(x.xg, 2), `${p90(x.xg)} por 90 min`, 'xg'),
        tile('Gols úteis', x.gols_uteis || 0, x.gols ? `${Math.round(100 * (x.gols_uteis || 0) / x.gols)}% dos gols deixaram o time à frente` : 'gols que deixam o time 1 gol à frente', 'gols_uteis'),
        tile('Gols − xG', x.xg != null ? sinal((x.gols || 0) - (x.xg || 0)) : '–', (x.gols || 0) - (x.xg || 0) >= 0 ? 'acima do esperado' : 'abaixo do esperado', null),
        tile('Finalizações', x.chutes || 0, `${p90(x.chutes)} por 90 min`, 'chutes'),
        tile('Chutes no gol', x.no_alvo || 0, `${pctTxt2(x.no_alvo || 0, x.chutes || 0)} das finalizações`, 'no_alvo'),
        tile('Grandes chances', x.grandes_chances || 0, 'chutes com xG acima de 0,30', 'grandes_chances'),
        tile('xG por finalização', x.fin ? dec((x.xg || 0) / x.fin, 2) : '–', 'qualidade média dos chutes', null),
        tile('Cabeceios', x.cabeceios || 0, null, null)]));
      const z = x.zonas || {};
      const totZ = (z.pequena_area || 0) + (z.area || 0) + (z.fora || 0) + (z.penalti || 0) + (z.falta || 0);
      if (totZ) grupos.push(grupo('Zona das finalizações', [tile('Pequena área', z.pequena_area || 0, pctTxt2(z.pequena_area || 0, totZ), null),
        tile('Dentro da área', z.area || 0, pctTxt2(z.area || 0, totZ), null), tile('Fora da área', z.fora || 0, pctTxt2(z.fora || 0, totZ), null),
        tile('Pênaltis e faltas diretas', (z.penalti || 0) + (z.falta || 0), pctTxt2((z.penalti || 0) + (z.falta || 0), totZ), null)]));
      grupos.push(grupo('Criação', [tile('Assistências', x.assist || 0, `${p90(x.assist)} por 90 min`, 'assist'),
        tile('Passes para finalização', x.chances || 0, `${p90(x.chances)} por 90 min`, 'chances'),
        tile('xA estimado', dec(x.xa, 2), 'xG dos chutes que ele deu o passe', 'xa'),
        tile('Assistências − xA', x.xa != null ? sinal((x.assist || 0) - (x.xa || 0)) : '–', null, null)]));
    }
    if (x.passes) {
      grupos.push(grupo('Passes e defesa', [tile('Passes', x.passes.toLocaleString('pt-BR'), `${p90(x.passes)} por 90 min`, 'passes'),
        tile('% de passes certos', pctTxt2(x.passes_certos || 0, x.passes), `${(x.passes_certos || 0).toLocaleString('pt-BR')} certos`, null),
        tile('Passes decisivos', x.passes_chave || 0, 'que viraram finalização', 'passes_chave'),
        tile('Lançamentos certos', x.lancamentos ? pctTxt2(x.lancamentos_certos || 0, x.lancamentos) : '–', x.lancamentos ? `${x.lancamentos_certos || 0} de ${x.lancamentos}` : null, null),
        tile('Cruzamentos certos', x.cruzamentos ? pctTxt2(x.cruzamentos_certos || 0, x.cruzamentos) : '–', x.cruzamentos ? `${x.cruzamentos_certos || 0} de ${x.cruzamentos}` : null, null),
        tile('Dribles certos', x.dribles || 0, x.dribles_tentados ? `${pctTxt2(x.dribles || 0, x.dribles_tentados)} das tentativas` : null, 'dribles'),
        tile('Desarmes', x.desarmes || 0, `${p90(x.desarmes)} por 90 min`, 'desarmes'),
        tile('Interceptações', x.interceptacoes || 0, `${p90(x.interceptacoes)} por 90 min`, 'interceptacoes'),
        tile('Recuperações de bola', x.recuperacoes || 0, `${p90(x.recuperacoes)} por 90 min`, 'recuperacoes'),
        tile('Duelos ganhos', x.duelos ? pctTxt2(x.duelos_ganhos || 0, x.duelos) : '–', x.duelos ? `${x.duelos_ganhos || 0} de ${x.duelos}` : null, null)]));
    }
    grupos.push(grupo('Duelos e disciplina', [tile('Faltas sofridas', x.sofridas || 0, `${p90(x.sofridas)} por 90 min`, 'sofridas'),
      tile('Faltas cometidas', x.faltas || 0, `${p90(x.faltas)} por 90 min`, null),
      tile('Pênaltis sofridos', x.penaltis_sofridos || 0, null, null), tile('Pênaltis cometidos', x.penaltis_cometidos || 0, null, null),
      tile('Impedimentos', x.impedimentos || 0, null, null), tile('Cartões', `${x.amarelos || 0} 🟨 · ${x.vermelhos || 0} 🟥`, null, null),
      x.contra ? tile('Gols contra', x.contra, null, null) : null]));
    // mapa de finalizações (posição de cada chute na narração da ESPN; o gol fica em cima)
    if (!goleiro && x.mapa && x.mapa.length) {
      const NS = 'http://www.w3.org/2000/svg';
      const sv = (tag, at) => { const e = document.createElementNS(NS, tag); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
      const svg = sv('svg', { viewBox: '-2 -3 72 46', class: 'mapa-chutes', role: 'img', 'aria-label': `Mapa das ${x.mapa.length} finalizações` });
      const linha = { fill: 'none', stroke: 'var(--line-strong, #9aa7a0)', 'stroke-width': '.35' };
      svg.append(sv('rect', { x: 0, y: 0, width: 68, height: 42, rx: 1, fill: 'var(--pitch-soft, rgba(16,96,60,.08))' }));
      svg.append(sv('rect', { x: 13.85, y: 0, width: 40.3, height: 16.5, ...linha }));
      svg.append(sv('rect', { x: 24.85, y: 0, width: 18.3, height: 5.5, ...linha }));
      svg.append(sv('path', { d: 'M26.7 16.5 A9.15 9.15 0 0 0 41.3 16.5', ...linha }));
      svg.append(sv('circle', { cx: 34, cy: 11, r: .45, fill: 'var(--muted)' }));
      svg.append(sv('rect', { x: 30.34, y: -1.6, width: 7.32, height: 1.6, fill: 'none', stroke: 'var(--fg)', 'stroke-width': '.4' }));
      const cor = { g: 'var(--good)', d: 'var(--accent)', b: 'var(--muted)', f: 'var(--bad)', t: 'var(--info)' };
      x.mapa.slice().sort((a, b) => (a[2] === 'g') - (b[2] === 'g')).forEach(([fx, fy, r, xg]) => {
        const cy = Math.min(41, fx * 52.5), cx = Math.max(0.5, Math.min(67.5, fy * 68));
        svg.append(sv('circle', { cx: cx.toFixed(2), cy: cy.toFixed(2), r: (0.7 + Math.sqrt(xg) * 2.2).toFixed(2), fill: cor[r] || 'var(--muted)',
          'fill-opacity': r === 'g' ? '.95' : '.6', stroke: r === 'g' ? 'var(--fg)' : 'none', 'stroke-width': '.25' }));
      });
      const leg = el('div', { class: 'mapa-leg small' }, [['g', 'Gol'], ['d', 'Defendido'], ['f', 'Para fora'], ['b', 'Bloqueado'], ['t', 'Trave']].map(([k, t]) =>
        el('span', null, el('i', { style: `background:${cor[k]}` }), t)), el('span', null, 'tamanho = xG'));
      app.append(el('section', null, secHead('Mapa', 'Onde ele finaliza', null), el('div', { class: 'card pad' }, svg, leg)));
    }

    // mapa de calor: onde ele aparece nas ações narradas (finalizações, faltas, impedimentos, escanteios cedidos)
    if (x.calor && (x.calor_n || 0) >= 5) {
      const NS = 'http://www.w3.org/2000/svg';
      const sv = (tag, at) => { const e = document.createElementNS(NS, tag); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
      const W = 105, H = 68, uid = 'cal' + x.id;
      const svg = sv('svg', { viewBox: `-2 -2 ${W + 4} ${H + 4}`, class: 'mapa-calor', role: 'img', 'aria-label': `Mapa de calor com ${x.calor_n} ações` });
      const defs = sv('defs', {});
      const filt = sv('filter', { id: uid + 'f', x: '-20%', y: '-20%', width: '140%', height: '140%' });
      filt.append(sv('feGaussianBlur', { stdDeviation: '4.2' }));
      const clip = sv('clipPath', { id: uid + 'c' }); clip.append(sv('rect', { x: 0, y: 0, width: W, height: H, rx: 1.5 }));
      defs.append(filt, clip); svg.append(defs);
      svg.append(sv('rect', { x: 0, y: 0, width: W, height: H, rx: 1.5, fill: '#1d6b45' }));
      const calor = sv('g', { filter: `url(#${uid}f)`, 'clip-path': `url(#${uid}c)` });
      const mx = Math.max(...x.calor);
      const ramp = (k) => (k < 0.35 ? `rgba(180,230,90,${(k / 0.35) * 0.55})` : k < 0.7 ? `rgba(250,210,60,${0.55 + (k - 0.35) * 0.9})` : `rgba(240,80,40,${0.85 + (k - 0.7) * 0.5})`);
      x.calor.forEach((v, i) => {
        if (!v) return;
        const cx = i % 12, cy = 7 - Math.floor(i / 12);   // a narração mede a largura ao contrário: lateral-direito embaixo
        calor.append(sv('rect', { x: cx * W / 12 - 1, y: cy * H / 8 - 1, width: W / 12 + 2, height: H / 8 + 2, fill: ramp(Math.sqrt(v / mx)) }));
      });
      svg.append(calor);
      const ln = { fill: 'none', stroke: 'rgba(255,255,255,.55)', 'stroke-width': '.4' };
      svg.append(sv('rect', { x: 0, y: 0, width: W, height: H, rx: 1.5, ...ln }));
      svg.append(sv('line', { x1: W / 2, y1: 0, x2: W / 2, y2: H, ...ln }));
      svg.append(sv('circle', { cx: W / 2, cy: H / 2, r: 9.15, ...ln }));
      svg.append(sv('rect', { x: 0, y: (H - 40.3) / 2, width: 16.5, height: 40.3, ...ln }));
      svg.append(sv('rect', { x: W - 16.5, y: (H - 40.3) / 2, width: 16.5, height: 40.3, ...ln }));
      svg.append(sv('rect', { x: 0, y: (H - 18.3) / 2, width: 5.5, height: 18.3, ...ln }));
      svg.append(sv('rect', { x: W - 5.5, y: (H - 18.3) / 2, width: 5.5, height: 18.3, ...ln }));
      app.append(el('section', null, secHead('Mapa de calor', 'Onde ele aparece', null), el('div', { class: 'card pad' }, svg,
        el('p', { class: 'small mapa-leg', style: 'justify-content:space-between' }, el('span', { text: 'Ataca para a direita →' }), el('span', { text: `${x.calor_n} ações na temporada` })),
        el('p', { class: 'small', style: 'margin:.3rem 0 0;color:var(--muted)', text: 'Feito com os lances narrados de cada jogo: finalizações, faltas cometidas e sofridas, impedimentos e escanteios cedidos. Não inclui todos os toques na bola, então mostra as zonas onde ele mais participa das jogadas.' }))));
    }

    // scout: as métricas principais da função, com percentil contra a mesma função (pelo menos 450 minutos)
    const fn = FUNCAO(x.pos);
    let pares = todos.filter((y) => FUNCAO(y.pos) === fn && (y.minutos || 0) >= 450);
    let rotPares = NOME_FUNCAO[fn];
    if (pares.length < 10) { pares = todos.filter((y) => GRUPO_POS(y.pos) === GRUPO_POS(x.pos) && (y.minutos || 0) >= 450); rotPares = NOME_GRUPO[GRUPO_POS(x.pos)].toLowerCase(); }
    const barras = el('div', { class: 'perfil' });
    const temMin = min >= 450 && pares.length >= 5;
    METRICAS[fn].forEach(([rot, f, fmt, inv]) => {
      const v = f(x);
      const pc = temMin ? Math.round(100 * pares.filter((y) => (inv ? f(y) > v : f(y) < v)).length / pares.length) : null;
      barras.append(el('div', { class: 'pf-l' + (pc == null ? ' sem' : '') }, el('span', { class: 'pf-r', text: rot }),
        el('b', { class: 'num pf-x', text: fmt(v) }),
        pc == null ? el('span', { class: 'pf-b' }) : el('span', { class: 'pf-b' }, el('i', { style: `width:${Math.max(3, pc)}%;background:${pc >= 75 ? 'var(--good)' : pc >= 40 ? 'var(--accent)' : 'var(--bad)'}` })),
        el('b', { class: 'num pf-v', title: pc == null ? '' : `Melhor que ${pc}% dos ${rotPares}`, text: pc == null ? '' : pc + '%' })));
    });
    app.append(el('section', null, secHead('Scout', RES_FUNCAO[fn], null),
      el('div', { class: 'card pad' }, barras, el('p', { class: 'small', style: 'margin:.6rem 0 0',
        text: temMin ? `A porcentagem diz de quantos dos ${pares.length} ${rotPares} com pelo menos 450 minutos ele é melhor naquele item (90% = melhor que 90% deles). Nas métricas em que menos é melhor, a conta já considera isso.`
          : 'Com menos de 450 minutos jogados, ainda não há comparação justa com os outros jogadores da função.' }))));

    app.append(el('section', null, secHead('Temporada', 'Números do jogador', null), el('div', { class: 'es-wrap' }, grupos)));
    // últimos jogos
    if (x.ultimos && x.ultimos.length) {
      const card = el('div', { class: 'card list-games' });
      x.ultimos.slice().reverse().forEach(([jid, g, a, tit]) => {
        const j = D.jogos.find((y) => y.id === jid);
        if (!j) return;
        const emCasa = j.casa === x.clube, adv = emCasa ? j.fora : j.casa;
        const feito = [g ? `${g} gol${g > 1 ? 's' : ''}` : '', a ? `${a} assist.` : ''].filter(Boolean).join(' · ') || (tit ? 'Titular' : 'Entrou');
        card.append(el('a', { class: 'lg', href: '#jogo-' + j.id, style: 'text-decoration:none;color:inherit' },
          el('span', { class: 'small num', text: `R${j.rodada}` }),
          el('span', { class: 'team' }, localIcone(emCasa), escudo(adv), el('span', { text: T[adv] ? T[adv].nome : '' }), el('span', { class: 'small num', text: ` ${j.gols_casa}–${j.gols_fora}` })),
          el('span', { class: 'small', text: feito })));
      });
      app.append(el('section', null, secHead('Jogos', 'Últimos jogos', null), card));
    }
    app.append(el('p', { class: 'small', text: 'Números somados jogo a jogo da temporada. Minutos calculados pelas substituições e expulsões. xG e xA são estimativas do Lima Score a partir da descrição de cada chute (zona, cabeça, pênalti, contra-ataque); não são os números da Opta. O número ao lado é a posição do jogador entre todos do campeonato.' }));
  }

  function telaClube(app, id) {
    const t = T[id];
    if (!t) { app.append(el('p', { class: 'erro', text: 'Clube não encontrado.' })); return; }
    app.append(el('a', { class: 'back', href: '#tabela', text: '← Tabela' }));
    app.append(el('header', { class: 'club-head' }, escudo(id, 'lg'),
      el('div', null, el('div', { class: 'eyebrow', text: `${t.pos}º colocado` }), el('h1', { text: t.nome }),
        t.tecnico ? el('div', { class: 'small clube-tec', text: `Técnico: ${t.tecnico.nome}${t.tecnico.interino ? ' (interino)' : ''}` }) : null)));

    const kp = el('div', { class: 'kpis' });
    [['Pontos', t.pts], ['Projeção', n1(t.pts_projetados)], ['Posição média', n1(t.pos_media) + 'º'], ['Campanha', `${t.v}V ${t.e}E ${t.d}D`],
      ['Saldo', sgTxt(t.sg)], ['Em casa', `${t.casa.gp} gols em ${t.casa.j}`], ['Fora', `${t.fora.gp} gols em ${t.fora.j}`]]
      .forEach(([k, v]) => kp.append(el('div', { class: 'card kpi' }, el('div', { class: 'k', text: k }), el('div', { class: 'v num', text: v }))));
    app.append(kp);

    // chances por faixa
    const faixas = el('div', { class: 'card pad' });
    [['Título', t.titulo, 'var(--accent)'], ['Liberta (fase de grupos)', t.libertadores, 'var(--info)'], ['Pré-Liberta', t.pre_libertadores, 'var(--teal)'],
      ['Sula', t.sulamericana, 'var(--good)'], ['Rebaixamento', t.rebaixamento, 'var(--bad)']].forEach(([k, v, c]) => {
      faixas.append(el('div', { style: 'display:grid;grid-template-columns:minmax(110px,150px) 1fr 4.5rem;gap:.7rem;align-items:center;margin-bottom:.55rem' },
        el('span', { style: 'font-weight:600', text: k }),
        el('div', { class: 'meter', style: 'height:10px' }, el('span', { style: `width:${Math.max(v > 0 ? 1.5 : 0, v)}%;background:${c}` })),
        el('span', { class: 'num', style: 'text-align:right;font-family:var(--display);font-weight:800;font-size:1.15rem', text: pct(v) })));
    });

    // distribuição de posição final
    const dist = el('div', { class: 'dist' });
    const distCard = el('div', { class: 'card pad' }, el('div', { class: 'eyebrow', text: 'Onde deve terminar' }), el('p', { class: 'small', style: 'margin:.2rem 0 0', text: 'Chance de terminar em cada posição.' }), dist);
    app.append(el('section', { class: 'split' }, el('div', null, secHead('Chances', 'Para onde vai', null), faixas), el('div', null, secHead('Posição final', 'Distribuição', null), distCard)));
    requestAnimationFrame(() => desenharDist(dist, t));

    // estatísticas da temporada
    if (t.estat) app.append(secaoEstatClube(t));

    // jogos
    const meus = D.jogos.filter((j) => j.casa === id || j.fora === id);
    const feitos = meus.filter(encerrado).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8);
    const faltam = meus.filter((j) => !encerrado(j)).sort((a, b) => a.data.localeCompare(b.data));
    const linha = (j) => {
      const emCasa = j.casa === id;
      const adv = emCasa ? j.fora : j.casa;
      let res, txt;
      if (encerrado(j)) {
        const gp = emCasa ? j.gols_casa : j.gols_fora, gc = emCasa ? j.gols_fora : j.gols_casa;
        res = gp > gc ? 'V' : gp === gc ? 'E' : 'D';
        txt = `${j.gols_casa}–${j.gols_fora}`;
      } else {
        res = 'P';
        const p = j.previsao;
        txt = p ? pct(emCasa ? p.casa : p.fora) : '—';
      }
      return el('div', { class: 'lg' },
        el('span', { class: 'small num', text: `R${j.rodada} · ${new Date(j.data).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' })}` }),
        el('span', { class: 'team' }, localIcone(emCasa), escudo(adv), el('a', { href: '#clube-' + adv, text: T[adv] ? T[adv].nome : '' })),
        el('span', { class: 'res num ' + res, title: res === 'P' ? 'Chance de vitória' : '', text: txt }));
    };
    const colA = el('div', { class: 'card list-games' }); faltam.forEach((j) => colA.append(linha(j)));
    if (!faltam.length) colA.append(el('p', { class: 'pad small', text: 'Sem jogos restantes.' }));
    const colB = el('div', { class: 'card list-games' }); feitos.forEach((j) => colB.append(linha(j)));
    app.append(el('section', { class: 'split' },
      el('div', null, secHead('Próximos jogos', 'O que falta', null), colA),
      el('div', null, secHead('Resultados', 'Últimos jogos', null), colB)));

    const nc = noticiasDe(String(id)).slice(0, 4);
    if (nc.length) {
      const card = el('div', { class: 'card news' });
      nc.forEach(([n, cid]) => card.append(linhaNoticia(n, cid)));
      app.append(el('section', null, secHead('Notícias', 'Últimas do ge', null), card,
        el('p', null, el('a', { href: '#noticias', text: 'Ver todas as notícias →', onclick: () => { estado.clubeNoticias = String(id); } }))));
    }

    // jogadores
    const js = D.jogadores.filter((p) => p.time === id).sort((a, b) => b.gols - a.gols || b.assistencias - a.assistencias);
    if (js.length) {
      const lista = el('div', { class: 'card players' });
      js.forEach((p, i) => lista.append(linhaJogador(p, i + 1, 'gols')));
      app.append(el('section', null, secHead('Elenco', 'Artilheiros do clube', null), lista));
    }
  }

  function secaoEstatClube(t) {
    const x = t.estat, rk = x.rank || {};
    const n1v = (v) => (v == null ? '–' : (+v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
    const n2v = (v) => (v == null ? '–' : (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const tile = (rot, val, chave) => {
      const r = chave ? rk[chave] : null;
      return el('div', { class: 'es-t' }, el('small', { text: rot }),
        el('div', { class: 'es-v' }, el('b', { class: 'num', text: val }),
          r ? el('span', { class: 'es-r ' + (r <= 4 ? 'top' : r >= 17 ? 'bot' : ''), title: `${r}º entre os 20 clubes`, text: `${r}º` }) : null));
    };
    const grupo = (titulo, tiles) => el('div', { class: 'card es-g' }, el('div', { class: 'eyebrow', text: titulo }), el('div', { class: 'es-grid' }, tiles));
    const jogoTxt = (id) => {
      const j = D.jogos.find((y) => y.id === id);
      if (!j) return null;
      return el('a', { href: '#jogo-' + j.id, text: `${T[j.casa] ? T[j.casa].nome : ''} ${j.gols_casa}×${j.gols_fora} ${T[j.fora] ? T[j.fora].nome : ''}` });
    };
    const grade = el('div', { class: 'es-wrap' },
      grupo('Ataque', [tile('Gols por jogo', n2v(x.gols_jogo), 'gols_jogo'), tile('Finalizações', n1v(x.finalizacoes), 'finalizacoes'),
        tile('Chutes no gol', n1v(x.no_alvo), 'no_alvo'), tile('Gols a cada 100 chutes no gol', n1v(x.aproveitamento_chutes), 'aproveitamento_chutes'),
        tile('Escanteios', n1v(x.escanteios), 'escanteios'), tile('Gols de pênalti', String(x.g_pen), null)]),
      grupo('Defesa', [tile('Gols sofridos por jogo', n2v(x.sofridos_jogo), 'sofridos_jogo'), tile('Jogos sem sofrer gol', String(x.sem_sofrer), 'sem_sofrer'),
        tile('Finalizações sofridas', n1v(x.finalizacoes_sofridas), 'finalizacoes_sofridas'), tile('Chutes no gol sofridos', n1v(x.no_alvo_sofridos), 'no_alvo_sofridos'),
        tile('Defesas do goleiro', n1v(x.defesas), null), tile('Pênaltis sofridos (gols)', String(x.s_pen), null)]),
      grupo('Estilo', [tile('Posse de bola', n1v(x.posse) + '%', 'posse'), tile('Passes', n1v(x.passes), 'passes'),
        tile('Acerto de passes', n1v(x.precisao_passes) + '%', 'precisao_passes'), tile('Impedimentos', n1v(x.impedimentos), null)]),
      grupo('Disciplina', [tile('Faltas cometidas', n1v(x.faltas), 'faltas'), tile('Faltas sofridas', n1v(x.faltas_sofridas), null),
        tile('Cartões amarelos', String(x.amarelos), 'amarelos'), tile('Cartões vermelhos', String(x.vermelhos), 'vermelhos')]),
      grupo('Momentos do jogo', [tile('Gols no 1º tempo (pró × contra)', `${x.g1t} × ${x.s1t}`, null), tile('Gols no 2º tempo (pró × contra)', `${x.g2t} × ${x.s2t}`, null),
        tile('Gols marcados após os 75′', String(x.g_final), 'g_final'), tile('Gols sofridos após os 75′', String(x.s_final), 's_final'),
        tile(`Pontos buscados saindo atrás (${x.saiu_atras} jogos)`, String(x.virada_pts), 'virada_pts'), tile(`Pontos cedidos estando na frente (${x.saiu_frente} jogos)`, String(x.cedeu_pts), 'cedeu_pts')]));
    const extremos = el('div', { class: 'es-ext small' },
      x.maior_v ? el('span', null, 'Maior vitória: ', jogoTxt(x.maior_v)) : null,
      x.maior_d ? el('span', null, 'Maior derrota: ', jogoTxt(x.maior_d)) : null);
    return el('section', null, secHead('Estatísticas', 'Números da temporada', null), grade, extremos,
      el('p', { class: 'small', text: 'Médias por jogo. O número ao lado é a posição do clube entre os 20 (1º = melhor).' }));
  }

  function desenharDist(box, t) {
    const W = box.clientWidth || 320, H = box.clientHeight || 170;
    const m = { t: 18, r: 4, b: 18, l: 4 };
    const n = t.dist_pos.length;
    const bw = (W - m.l - m.r) / n;
    const max = Math.max(...t.dist_pos, 1);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Chance de ${t.nome} terminar em cada posição`);
    const tip = el('div', { class: 'tip', hidden: true });
    t.dist_pos.forEach((v, i) => {
      const pos = i + 1;
      const h = (H - m.t - m.b) * v / max;
      const x = m.l + i * bw;
      const cor = { lib: 'var(--info)', pre: 'var(--teal)', sul: 'var(--good)', reb: 'var(--bad)', mid: 'var(--muted)' }[zona(pos)];
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', x + 1); r.setAttribute('y', H - m.b - h); r.setAttribute('width', Math.max(1, bw - 2)); r.setAttribute('height', Math.max(v > 0 ? 1.5 : 0, h));
      r.setAttribute('rx', 2); r.style.fill = cor; r.style.opacity = v > 0 ? 1 : 0;
      svg.append(r);
      const hit = document.createElementNS(ns, 'rect');
      hit.setAttribute('x', x); hit.setAttribute('y', m.t); hit.setAttribute('width', bw); hit.setAttribute('height', H - m.t - m.b); hit.style.fill = 'transparent';
      hit.addEventListener('pointerenter', () => { tip.hidden = false; tip.textContent = `${pos}º lugar: ${pct(v)}`; tip.style.left = Math.min(Math.max(0, x - 30), W - 110) + 'px'; tip.style.top = '0px'; });
      hit.addEventListener('pointerleave', () => { tip.hidden = true; });
      svg.append(hit);
      if (pos === 1 || pos % 5 === 0 || pos === n) {
        const tx = document.createElementNS(ns, 'text');
        tx.setAttribute('x', x + bw / 2); tx.setAttribute('y', H - 4); tx.setAttribute('text-anchor', 'middle'); tx.textContent = pos + 'º';
        svg.append(tx);
      }
      if (v === max) {
        const tv = document.createElementNS(ns, 'text');
        tv.setAttribute('x', Math.min(Math.max(x + bw / 2, 20), W - 20)); tv.setAttribute('y', H - m.b - h - 5); tv.setAttribute('text-anchor', 'middle');
        tv.style.fontWeight = '700'; tv.style.fill = 'var(--fg)'; tv.textContent = pct(v);
        svg.append(tv);
      }
    });
    box.replaceChildren(svg, tip);
  }

  function haQuanto(iso) {
    if (!iso) return '';
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return 'agora';
    if (min < 60) return `há ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `há ${h} h`;
    const d = Math.round(h / 24);
    return d === 1 ? 'ontem' : `há ${d} dias`;
  }
  function linhaNoticia(n, id) {
    return el('a', { class: 'nw', href: n.link, target: '_blank', rel: 'noopener' },
      escudo(+id, 'md'),
      el('div', null, el('b', { text: n.titulo }),
        el('span', { class: 'small', text: [T[id] ? T[id].nome : '', haQuanto(n.data), 'ge'].filter(Boolean).join(' · ') })));
  }
  function noticiasDe(id) {
    if (!N || !N.clubes) return [];
    if (id !== 'todos') return (N.clubes[id] || []).map((n) => [n, id]);
    const todas = [];
    Object.entries(N.clubes).forEach(([cid, l]) => l.forEach((n) => todas.push([n, cid])));
    const vistos = new Set();
    return todas.filter(([n]) => (vistos.has(n.link) ? false : vistos.add(n.link)))
      .sort((a, b) => (b[0].data || '').localeCompare(a[0].data || '')).slice(0, 40);
  }
  // ---------- arbitragem
  function arbitroDoJogo(j) {
    return j.arbitro || (E && E.jogos && E.jogos[j.id] && E.jogos[j.id].arbitro) || null;
  }
  const media = (n, d, casas = 1) => d ? (n / d).toFixed(casas).replace('.', ',') : '–';
  const pctTxt = (n, d) => d ? Math.round(100 * n / d) + '%' : '–';
  const VAR_TXT = { penalti_marcado: 'Pênalti marcado pelo VAR', penalti_anulado: 'Pênalti anulado pelo VAR', gol_anulado: 'Gol anulado pelo VAR', gol_validado: 'Gol validado pelo VAR', vermelho_anulado: 'Expulsão anulada pelo VAR', vermelho: 'Expulsão após revisão do VAR' };

  function telaArbitragem(app) {
    const A = D.arbitragem;
    app.append(secHead('Arbitragem', 'Árbitros e VAR', null, 'h1'));
    if (!A || !A.arbitros) {
      app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0', text: 'Os dados de arbitragem aparecem aqui na próxima atualização do robô.' })));
      return;
    }
    const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Visão da arbitragem' });
    [['arbitros', 'Árbitros'], ['clube', 'Por clube'], ['var', 'VAR']].forEach(([k, txt]) => {
      seg.append(el('button', { type: 'button', 'aria-pressed': String(estado.arb === k), text: txt, onclick: () => { estado.arb = k; render(); } }));
    });
    app.append(seg);
    if (A.ate_rodada) app.append(el('p', { class: 'small arb-ate', text: `Atualizado ao fim de cada rodada · dados até a ${A.ate_rodada}ª rodada` }));
    if (estado.arb === 'clube') arbClube(app, A);
    else if (estado.arb === 'var') arbVar(app, A);
    else arbArbitros(app, A);
    app.append(el('p', { class: 'small nota-arb', text: `Cartões, faltas, pênaltis e VAR disponíveis em ${A.jogos_com_espn} de ${A.jogos_encerrados} jogos. Médias de cartões e pênaltis consideram só os jogos com esses dados.` }));
  }

  function arbArbitros(app, A) {
    const lista = el('div', { class: 'arb-lista' });
    A.arbitros.slice().sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR', { sensitivity: 'base' })).forEach((a) => {
      const aberto = estado.arbAberto === a.nome;
      const n = a.com_dados;
      const det = el('details', { class: 'card arb', open: aberto || null, ontoggle: (ev) => { if (ev.target.open) estado.arbAberto = a.nome; } },
        el('summary', null,
          el('span', { class: 'arb-nome' }, el('b', { text: a.nome }), el('span', { class: 'small', text: `${a.jogos} jogo${a.jogos === 1 ? '' : 's'}` })),
          el('span', { class: 'arb-kpis' },
            el('span', { class: 'kpi' }, el('i', { class: 'cart am', 'aria-hidden': 'true' }), el('b', { class: 'num', text: media(a.amarelos, n) }), el('small', { text: 'por jogo' })),
            el('span', { class: 'kpi' }, el('i', { class: 'cart vm', 'aria-hidden': 'true' }), el('b', { class: 'num', text: String(n ? a.vermelhos : '–') }), el('small', { text: 'vermelhos' })))));
      const m = a.mandante;
      det.append(el('div', { class: 'arb-grid' },
        bloco('Jogos', a.jogos), bloco('Com dados', n),
        bloco('Amarelos', n ? a.amarelos : '–'), bloco('Vermelhos', n ? a.vermelhos : '–'),
        bloco('Faltas por jogo', media(a.faltas, n)), bloco('Pênaltis', n ? a.penaltis : '–'),
        bloco('Pênaltis por jogo', media(a.penaltis, n, 2)), bloco('Gols por jogo', media(a.gols_pro, a.jogos)), bloco('Chamadas do VAR', n ? (a.var_chamadas || 0) : '–'),
        bloco('Mandante vence', pctTxt(m[0], a.jogos)), bloco('Empates', pctTxt(m[1], a.jogos)), bloco('Visitante vence', pctTxt(m[2], a.jogos))));
      // clubes com esse árbitro
      const linhas = Object.entries(a.clubes).sort((x, y) => y[1].jogos - x[1].jogos || (T[x[0]] ? T[x[0]].nome : '').localeCompare(T[y[0]] ? T[y[0]].nome : ''));
      det.append(tabelaClubes(linhas.map(([cid, c]) => [escudoLink(+cid), c]), 'Clube', false));
      const ult = (a.ultimos || []).map((id) => D.jogos.find((j) => j.id === id)).filter(Boolean).reverse();
      if (ult.length) {
        const ul = el('div', { class: 'arb-ult' }, el('span', { class: 'tv-k', text: 'Últimos jogos' }));
        ult.forEach((j) => ul.append(el('a', { class: 'chip', href: '#jogo-' + j.id, text: `${T[j.casa] ? T[j.casa].sigla : ''} ${j.gols_casa}×${j.gols_fora} ${T[j.fora] ? T[j.fora].sigla : ''}` })));
        det.append(ul);
      }
      lista.append(det);
    });
    app.append(lista);
    if (estado.arbAberto) setTimeout(() => { const d = app.querySelector('details[open]'); if (d) d.scrollIntoView({ block: 'start' }); }, 0);
  }
  function bloco(rot, val) {
    return el('div', { class: 'arb-b' }, el('small', { text: rot }), el('b', { class: 'num', text: String(val) }));
  }
  function escudoLink(cid) {
    return el('a', { href: '#clube-' + cid, 'aria-label': T[cid] ? T[cid].nome : '', title: T[cid] ? T[cid].nome : '' }, escudo(cid, 'tb'));
  }
  // tabela de desempenho: primeira coluna = clube ou árbitro
  function tabelaClubes(linhas, rotulo, comVar = true) {
    const tb = el('tbody');
    linhas.forEach(([quem, c]) => {
      const n = c.com_dados;
      tb.append(el('tr', null,
        el('td', { class: 'l sticky-col' }, quem),
        el('td', { class: 'num', text: c.jogos }),
        el('td', { class: 'num', text: c.v }), el('td', { class: 'num', text: c.e }), el('td', { class: 'num', text: c.d }),
        el('td', { class: 'num', text: `${c.gols_pro}:${c.gols_contra}` }),
        el('td', { class: 'num', text: n ? c.amarelos : '–' }), el('td', { class: 'num', text: n ? c.vermelhos : '–' }),
        el('td', { class: 'num', text: n ? `${c.pen_favor}/${c.pen_contra}` : '–' }),
        comVar ? el('td', { class: 'num', text: n ? `${c.var_favor}/${c.var_contra}` : '–' }) : null));
    });
    return el('div', { class: 'tbl-wrap' }, el('table', { class: 'arb-tbl' },
      el('thead', null, el('tr', null, el('th', { class: 'l sticky-col', text: rotulo }), el('th', { text: 'J', title: 'Jogos' }),
        el('th', { text: 'V', title: 'Vitórias' }), el('th', { text: 'E', title: 'Empates' }), el('th', { text: 'D', title: 'Derrotas' }),
        el('th', { text: 'Gols', title: 'Gols pró : contra' }),
        el('th', { title: 'Cartões amarelos recebidos' }, el('i', { class: 'cart am', 'aria-label': 'Amarelos' })),
        el('th', { title: 'Cartões vermelhos recebidos' }, el('i', { class: 'cart vm', 'aria-label': 'Vermelhos' })),
        el('th', { text: 'Pên.', title: 'Pênaltis a favor / contra' }), comVar ? el('th', { text: 'VAR', title: 'Decisões do VAR a favor / contra' }) : null)),
      tb));
  }

  function arbClube(app, A) {
    if (!estado.arbClube) estado.arbClube = String(D.times.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))[0].id);
    const filtro = el('div', { class: 'clubes-filtro', role: 'group', 'aria-label': 'Escolha o clube' });
    D.times.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).forEach((t) => {
      filtro.append(el('button', { type: 'button', 'aria-pressed': String(estado.arbClube === String(t.id)), 'aria-label': t.nome, title: t.nome,
        onclick: () => { estado.arbClube = String(t.id); render(); } }, escudo(t.id, 'tb')));
    });
    app.append(filtro);
    const cid = estado.arbClube, t = T[cid];
    const linhas = A.arbitros.filter((a) => a.clubes[cid]).map((a) => [a.nome, a.clubes[cid]])
      .sort((x, y) => y[1].jogos - x[1].jogos || x[0].localeCompare(y[0]));
    const tot = linhas.reduce((acc, [, c]) => { ['jogos', 'v', 'e', 'd'].forEach((k) => acc[k] += c[k]); return acc; }, { jogos: 0, v: 0, e: 0, d: 0 });
    // frases automáticas
    const frases = [];
    const comMin = linhas.filter(([, c]) => c.jogos >= 2);
    const aprove = (c) => (3 * c.v + c.e) / (3 * c.jogos);
    if (comMin.length) {
      const melhor = comMin.slice().sort((x, y) => aprove(y[1]) - aprove(x[1]) || y[1].jogos - x[1].jogos)[0];
      const pior = comMin.slice().sort((x, y) => aprove(x[1]) - aprove(y[1]) || y[1].jogos - x[1].jogos)[0];
      frases.push(`Melhor aproveitamento com ${melhor[0]}: ${melhor[1].v}V ${melhor[1].e}E ${melhor[1].d}D (${Math.round(aprove(melhor[1]) * 100)}%).`);
      if (pior[0] !== melhor[0]) frases.push(`Pior aproveitamento com ${pior[0]}: ${pior[1].v}V ${pior[1].e}E ${pior[1].d}D (${Math.round(aprove(pior[1]) * 100)}%).`);
      const cart = comMin.filter(([, c]) => c.com_dados >= 2).sort((x, y) => y[1].amarelos / y[1].com_dados - x[1].amarelos / x[1].com_dados)[0];
      if (cart) frases.push(`Quem mais amarela o ${t ? t.nome : 'clube'}: ${cart[0]}, ${media(cart[1].amarelos, cart[1].com_dados)} por jogo.`);
    }
    app.append(el('section', { class: 'card pad arb-resumo' },
      el('div', { class: 'arb-clube' }, escudo(+cid, 'md'), el('div', null, el('b', { text: t ? t.nome : '' }),
        el('div', { class: 'small', text: `${tot.jogos} jogos com árbitro identificado · ${tot.v}V ${tot.e}E ${tot.d}D · ${linhas.length} árbitros diferentes` }))),
      frases.length ? el('ul', { class: 'arb-frases' }, frases.map((f) => el('li', { text: f }))) : null));
    if (!linhas.length) { app.append(el('p', { class: 'small', text: 'Ainda sem jogos com árbitro identificado para este clube.' })); return; }
    app.append(el('div', { class: 'card' }, tabelaClubes(linhas.map(([nome, c]) => [el('span', { class: 'arb-n', text: nome }), c]), 'Árbitro')));
    app.append(el('p', { class: 'small', text: 'Cartões: recebidos pelo clube. Pên. e VAR: a favor / contra.' }));
  }

  function arbVar(app, A) {
    const linhas = D.times.map((t) => { const v = (A.var && A.var[t.id]) || { favor: 0, contra: 0, lances: [] }; return { t, ...v, saldo: v.favor - v.contra }; });
    const total = linhas.reduce((n, x) => n + x.favor + x.contra, 0);
    if (!total) {
      app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0',
        text: 'Ainda não há decisões do VAR registradas. O robô lê os lances de revisão (gols anulados, pênaltis marcados ou anulados e expulsões após revisão) e o ranking aparece aqui conforme os jogos forem processados.' })));
      return;
    }
    const ord = linhas.slice().sort((a, b) => b.saldo - a.saldo || b.favor - a.favor);
    const top = ord[0], fundo = ord[ord.length - 1];
    app.append(el('div', { class: 'var-dest' },
      el('div', { class: 'card pad var-card bom' }, el('small', { text: 'Mais favorecido pelo VAR' }), el('div', { class: 'arb-clube' }, escudo(top.t.id, 'md'),
        el('div', null, el('b', { text: top.t.nome }), el('div', { class: 'small', text: `${top.favor} a favor · ${top.contra} contra · saldo ${top.saldo > 0 ? '+' : ''}${top.saldo}` })))),
      el('div', { class: 'card pad var-card ruim' }, el('small', { text: 'Mais prejudicado pelo VAR' }), el('div', { class: 'arb-clube' }, escudo(fundo.t.id, 'md'),
        el('div', null, el('b', { text: fundo.t.nome }), el('div', { class: 'small', text: `${fundo.favor} a favor · ${fundo.contra} contra · saldo ${fundo.saldo > 0 ? '+' : ''}${fundo.saldo}` }))))));
    const tb = el('tbody');
    ord.forEach((x, i) => {
      const cont = {}; x.lances.forEach((l) => { cont[l.decisao] = (cont[l.decisao] || 0) + 1; });
      tb.append(el('tr', null, el('td', { class: 'pos', text: i + 1 }), el('td', { class: 'l sticky-col' }, escudoLink(x.t.id)),
        el('td', { class: 'num', text: x.favor }), el('td', { class: 'num', text: x.contra }),
        el('td', { class: 'num pts', text: (x.saldo > 0 ? '+' : '') + x.saldo }),
        el('td', { class: 'num', text: cont.gol_anulado || 0 }), el('td', { class: 'num', text: cont.gol_validado || 0 }), el('td', { class: 'num', text: cont.penalti_marcado || 0 }),
        el('td', { class: 'num', text: cont.penalti_anulado || 0 }), el('td', { class: 'num', text: cont.vermelho || 0 }), el('td', { class: 'num', text: cont.vermelho_anulado || 0 })));
    });
    app.append(el('div', { class: 'card' }, el('div', { class: 'tbl-wrap' }, el('table', null,
      el('thead', null, el('tr', null, el('th', { text: '#' }), el('th', { class: 'l sticky-col', text: 'Clube' }),
        el('th', { text: 'A favor' }), el('th', { text: 'Contra' }), el('th', { text: 'Saldo' }),
        el('th', { text: 'Gols anul.', title: 'Gols do clube anulados pelo VAR' }), el('th', { text: 'Gols valid.', title: 'Gols do clube validados pelo VAR' }), el('th', { text: 'Pên. +', title: 'Pênaltis a favor marcados pelo VAR' }),
        el('th', { text: 'Pên. −', title: 'Pênaltis a favor anulados pelo VAR' }), el('th', { text: 'Expulsões', title: 'Expulsões do clube após revisão do VAR' }), el('th', { text: 'Exp. anul.', title: 'Expulsões do clube anuladas pelo VAR' }))), tb))));
    app.append(el('p', { class: 'small', text: 'A favor: decisões do VAR que beneficiaram o clube (gol dele validado, pênalti marcado para ele, expulsão dele anulada, gol do rival anulado, pênalti do rival tirado, rival expulso após revisão). Contra: o inverso. Revisões que mantiveram a decisão de campo não contam aqui, só nas chamadas do VAR de cada árbitro.' }));
  }

  function telaNoticias(app) {
    app.append(secHead('Notícias', 'Últimas do ge', null, 'h1'));
    const filtro = el('div', { class: 'clubes-filtro', role: 'group', 'aria-label': 'Escolha o clube' });
    filtro.append(el('button', { type: 'button', class: 'todos', 'aria-pressed': String(estado.clubeNoticias === 'todos'), text: 'Todos',
      onclick: () => { estado.clubeNoticias = 'todos'; render(); } }));
    D.times.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).forEach((t) => {
      filtro.append(el('button', { type: 'button', 'aria-pressed': String(estado.clubeNoticias === String(t.id)), 'aria-label': t.nome, title: t.nome,
        onclick: () => { estado.clubeNoticias = String(t.id); render(); } }, escudo(t.id, 'tb')));
    });
    app.append(filtro);
    const lista = noticiasDe(estado.clubeNoticias);
    if (!lista.length) {
      app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0',
        text: N ? 'Nenhuma notícia recente deste clube no momento.' : 'As notícias aparecem aqui assim que o robô fizer a próxima atualização.' })));
      return;
    }
    const card = el('div', { class: 'card news' });
    lista.forEach(([n, id]) => card.append(linhaNoticia(n, id)));
    app.append(card);
  }

  function metodo() {
    return el('details', { class: 'card how' }, el('summary', { text: 'Como as previsões são feitas' }),
      el('ol', null,
        el('li', { text: 'Para cada jogo, cruzamos a média de gols que o mandante marca em casa com a que o visitante sofre fora, e o contrário, em relação à média do campeonato.' }),
        el('li', { text: 'A fase recente ajusta ataque e defesa: últimos 5 jogos com peso 60% e últimos 10 com peso 40%.' }),
        el('li', { text: 'Com os gols esperados, a distribuição de Poisson dá a chance de vitória, empate e derrota em cada jogo.' }),
        el('li', { text: `O resto do campeonato é simulado ${D.simulacoes.toLocaleString('pt-BR')} vezes. A chance de cada faixa é a parte das simulações em que o clube termina nela.` }),
        el('li', { text: 'Os dados são atualizados automaticamente alguns minutos depois do fim de cada jogo.' })),
      el('p', { class: 'small', style: 'margin:.8rem 0 0' }, 'Site não oficial, sem ligação com a CBF ou com os clubes. Dados de jogos e artilharia: ',
        el('a', { href: 'https://www.football-data.org', target: '_blank', rel: 'noopener', text: 'football-data.org' }), '. Previsões são estimativas.'));
  }

  // ---------- roteamento
  // ---------- simulador: o usuário escolhe resultados e o navegador refaz as simulações do resto
  // aparece quando faltam 11 rodadas ou menos (todo ano)
  const simuladorAberto = () => D && D.jogos.some((j) => !encerrado(j)) && 38 - rodadaAtual() + 1 <= 11;
  // escolha[jogo] = [gols do mandante, gols do visitante]: o que você escolhe acontece exatamente assim
  const SIM = { escolha: {}, lib: null, base: null };
  const resultadoDe = (pl) => (pl[0] > pl[1] ? 'c' : pl[0] === pl[1] ? 'e' : 'f');
  function poissonJS(l) { let k = 0, p = 1; const L = Math.exp(-l); do { k++; p *= Math.random(); } while (p > L); return k - 1; }
  function simContexto() {
    const ids = D.times.map((t) => t.id), idx = Object.fromEntries(ids.map((t, i) => [t, i]));
    const resta = D.jogos.filter((j) => !encerrado(j) && j.previsao && idx[j.casa] != null && idx[j.fora] != null);
    const vg = VG();
    const libInfo = vg.libertadores || null;
    return { ids, idx, N: ids.length, resta, vg, libInfo,
      copa: vg.copa && vg.copa.time != null ? idx[vg.copa.time] : null,
      baseGrupos: vg.grupos - (libInfo && libInfo.resultado ? 1 : 0) - (vg.copa && vg.copa.rebaixado_hoje ? 1 : 0) };
  }
  // faixa de cada posição numa tabela final (respeita a vaga do campeão da Copa e da Liberta)
  function faixasFinais(C, pos, libCampeao) {
    let extra = (C.libInfo && C.libInfo.resultado) || (C.libInfo && C.libInfo.resultado == null && libCampeao) ? 1 : 0;
    const caiu = C.copa != null && pos[C.copa] >= 17;
    if (caiu) extra += 1;
    const g = C.baseGrupos + extra, out = new Array(C.N);
    for (let i = 0; i < C.N; i++) {
      const p = pos[i], adj = C.copa != null && !caiu && p > pos[C.copa] ? p - 1 : p;
      out[i] = p >= 17 ? 'z4' : (C.copa != null && i === C.copa && !caiu) ? 'lib' : adj <= g ? 'lib' : adj <= g + C.vg.pre ? 'pre' : adj <= g + C.vg.pre + C.vg.sul ? 'sul' : '';
    }
    return out;
  }
  // uma temporada: jogos escolhidos com o placar escolhido; os outros sorteados pela previsão
  function jogarTemporada(C, escolha, sortear) {
    const pts = new Float64Array(C.N), vit = new Float64Array(C.N), sg = new Float64Array(C.N), gp = new Float64Array(C.N);
    D.times.forEach((t, i) => { pts[i] = t.pts; vit[i] = t.v; sg[i] = t.sg; gp[i] = t.gp; });
    for (const j of C.resta) {
      const h = C.idx[j.casa], a = C.idx[j.fora], pl = escolha[j.id];
      let gh, ga;
      if (pl) [gh, ga] = pl;
      else if (sortear) { gh = poissonJS(j.previsao.xg_casa); ga = poissonJS(j.previsao.xg_fora); } else continue;
      if (gh > ga) { pts[h] += 3; vit[h]++; } else if (gh === ga) { pts[h]++; pts[a]++; } else { pts[a] += 3; vit[a]++; }
      sg[h] += gh - ga; sg[a] += ga - gh; gp[h] += gh; gp[a] += ga;
    }
    // desempate: pontos, vitórias, saldo, gols marcados
    const ord = C.ids.map((_, i) => i).sort((x, y) => pts[y] - pts[x] || vit[y] - vit[x] || sg[y] - sg[x] || gp[y] - gp[x]
      || (sortear ? Math.random() - 0.5 : D.times[x].nome.localeCompare(D.times[y].nome)));
    const pos = new Int32Array(C.N);
    ord.forEach((i, k) => { pos[i] = k + 1; });
    return { pts, vit, sg, gp, pos, ord };
  }
  function rodarSimulacao(escolha, lib, n = 8000) {
    const C = simContexto(), N = C.N;
    const cont = { titulo: new Float64Array(N), lib: new Float64Array(N), pre: new Float64Array(N), sul: new Float64Array(N), z4: new Float64Array(N), pts: new Float64Array(N), pos: new Float64Array(N) };
    for (let s = 0; s < n; s++) {
      const r = jogarTemporada(C, escolha, true);
      const libCamp = C.libInfo && C.libInfo.resultado == null ? (lib == null ? Math.random() < (C.libInfo.prob || 50) / 100 : lib) : false;
      const fx = faixasFinais(C, r.pos, libCamp);
      for (let i = 0; i < N; i++) {
        cont.pts[i] += r.pts[i]; cont.pos[i] += r.pos[i];
        if (r.pos[i] === 1) cont.titulo[i]++;
        if (fx[i]) cont[fx[i]][i]++;
      }
    }
    const out = {};
    C.ids.forEach((t, i) => { out[t] = { titulo: 100 * cont.titulo[i] / n, lib: 100 * cont.lib[i] / n, pre: 100 * cont.pre[i] / n, sul: 100 * cont.sul[i] / n, z4: 100 * cont.z4[i] / n, pts: cont.pts[i] / n, pos: cont.pos[i] / n }; });
    return out;
  }
  // certeza matemática com os resultados escolhidos (pior caso: só os outros pontuam; melhor: só ele)
  function certezaSim(C, escolha, lib) {
    const pts = {}, rest = {};
    D.times.forEach((t) => { pts[t.id] = t.pts; rest[t.id] = 0; });
    for (const j of C.resta) {
      const pl = escolha[j.id];
      if (!pl) { rest[j.casa]++; rest[j.fora]++; continue; }
      if (pl[0] > pl[1]) pts[j.casa] += 3; else if (pl[0] < pl[1]) pts[j.fora] += 3; else { pts[j.casa]++; pts[j.fora]++; }
    }
    const libRes = C.libInfo ? (C.libInfo.resultado != null ? C.libInfo.resultado : lib) : false;
    const copa = VG().copa && VG().copa.time != null ? VG().copa.time : null;
    const gmin = C.baseGrupos + (libRes === true ? 1 : 0), gmax = C.baseGrupos + (libRes === false ? 0 : 1) + (copa != null ? 1 : 0);
    const pre = C.vg.pre, sul = C.vg.sul, out = {};
    D.times.forEach((t) => {
      const i = t.id, mx = (x) => pts[x] + 3 * rest[x];
      const melhor = 1 + D.times.filter((o) => o.id !== i && pts[o.id] > mx(i)).length;
      const pior = 1 + D.times.filter((o) => o.id !== i && mx(o.id) >= pts[i]).length;
      const m1 = melhor - (copa != null ? 1 : 0);
      out[i] = i === copa
        ? { certo: { titulo: pior === 1, z4: melhor >= 17, lib: pior <= 16, pre: false, sul: false },
          nunca: { titulo: melhor > 1, z4: pior <= 16, lib: melhor >= 17 && m1 > gmax, pre: pior <= 16, sul: pior <= 16 } }
        : { certo: { titulo: pior === 1, z4: melhor >= 17, lib: pior <= gmin, pre: m1 > gmax && pior <= gmin + pre, sul: m1 > gmax + pre && pior <= Math.min(16, gmin + pre + sul) },
          nunca: { titulo: melhor > 1, z4: pior <= 16, lib: m1 > gmax, pre: pior <= gmin || m1 > gmax + pre, sul: pior <= gmin + pre || m1 > gmax + pre + sul || melhor >= 17 } };
    });
    return out;
  }
  function telaSimulador(app) {
    app.append(secHead('Simulador', 'E se…?', null, 'h1'));
    if (!simuladorAberto()) {
      app.append(el('div', { class: 'card pad' }, el('p', { class: 'small', style: 'margin:0', text: 'O simulador abre quando faltarem 11 rodadas para o fim do Brasileirão.' })));
      return;
    }
    // (as chances do simulador saíram: fica só a classificação)
    const C = simContexto();
    // jogos atrasados: de rodadas que já passaram, ou remarcados para bem depois da data da rodada
    const rAt = rodadaAtual(), tip = {};
    D.jogos.forEach((j) => { (tip[j.rodada] = tip[j.rodada] || []).push(new Date(j.data).getTime()); });
    Object.keys(tip).forEach((r) => { const v = tip[r].sort((x, y) => x - y); tip[r] = v[Math.floor(v.length / 2)]; });
    const atrasado = (j) => j.rodada < rAt || new Date(j.data).getTime() > tip[j.rodada] + 7 * 864e5;
    const grp = (j) => (atrasado(j) ? 'atr' : j.rodada);
    const ordem = (j) => (atrasado(j) ? 0 : j.rodada);
    const resta = C.resta.slice().sort((a, b) => ordem(a) - ordem(b) || (atrasado(a) ? a.rodada - b.rodada : 0) || a.data.localeCompare(b.data));
    const nAtr = resta.filter(atrasado).length;
    const nEsc = () => resta.filter((j) => SIM.escolha[j.id]).length;
    const libAberta = C.libInfo && C.libInfo.resultado == null && C.libInfo.time != null;
    const res = el('section', { id: 'sim-res' });
    const ZONAS = [['titulo', 'Título', 'var(--accent)'], ['lib', 'Liberta', 'var(--info)'], ['pre', 'Pré-Liberta', 'var(--teal)'], ['sul', 'Sula', 'var(--good)'], ['z4', 'Z4', 'var(--bad)']];
    const ROT = { lib: 'Liberta', pre: 'Pré-Liberta', sul: 'Sula', z4: 'Rebaixado' };
    if (!estado.simZona) estado.simZona = 'z4';

    // todos os jogos escolhidos: a tabela final é exatamente a dos seus placares
    const tabelaFinal = () => {
      const r = jogarTemporada(C, SIM.escolha, false);
      const fx = faixasFinais(C, r.pos, SIM.lib === true);
      const fim = nEsc() === resta.length;
      const camp = D.times[r.ord[0]], caem = r.ord.slice(16).map((i) => D.times[i].nome);
      if (fim) res.append(el('div', { class: 'sim-resumo' },
          el('div', { class: 'sim-chip campeao' }, escudo(camp.id), el('span', null, el('small', { text: 'Campeão' }), el('b', { text: camp.nome }))),
          el('div', { class: 'sim-chip caem' }, el('span', null, el('small', { text: 'Rebaixados' }), el('b', { text: caem.join(', ') })))));
      else res.append(el('p', { class: 'small', style: 'margin:0 0 .6rem', text: `Tabela com os jogos já disputados mais os ${nEsc()} resultados que você escolheu. Faltam ${resta.length - nEsc()} jogos.` }));
      const tab = el('div', { class: 'card sim-tab' });
      r.ord.forEach((i, k) => {
        const t = D.times[i], z = k === 0 ? 'titulo' : fx[i];
        const dPos = t.pos - (k + 1);
        tab.append(el('a', { class: 'sim-tl sim-fin z-' + (fim || k >= 16 || k < 1 ? (z || 'nada') : (z || 'nada')), href: '#clube-' + t.id },
          el('span', { class: 'num sim-tp', text: String(k + 1) }), escudo(t.id), el('span', { class: 'pr-n', text: t.nome }),
          el('span', { class: 'sim-mov num ' + (dPos > 0 ? 'sobe' : dPos < 0 ? 'desce' : ''), text: dPos > 0 ? `▲${dPos}` : dPos < 0 ? `▼${-dPos}` : '' }),
          el('span', { class: 'num sim-pts', title: `${r.vit[i]} vitórias · saldo ${r.sg[i] > 0 ? '+' : ''}${r.sg[i]}`, text: `${r.pts[i]} pts` }),
          el('span', { class: 'sim-z', text: k === 0 ? (fim ? 'Campeão' : 'Líder') : (C.copa === i && z === 'lib' && k + 1 > 6) ? 'Liberta (Copa)' : (!fim && z === 'z4') ? 'Z4' : ROT[z] || '' })));
      });
      res.append(tab, el('p', { class: 'small', style: 'margin:.6rem 0 5rem', text: (libAberta && SIM.lib == null
        ? `Considerando que o ${T[C.libInfo.time] ? T[C.libInfo.time].nome : ''} não ganha a Liberta (se ganhar, abre mais uma vaga de fase de grupos pela tabela). `
        : '') + 'Desempate: pontos, vitórias e saldo (cada vitória escolhida conta como 1 x 0). ▲▼ = posições ganhas ou perdidas em relação à tabela de hoje.' }));
    };
    // faltam jogos: os que você escolheu valem exatamente; os outros são sorteados 8 mil vezes
    const chances = () => {
      const r = rodarSimulacao(SIM.escolha, SIM.lib);
      const seg = el('div', { class: 'seg seg-auto', role: 'group', 'aria-label': 'Faixa' });
      ZONAS.forEach(([k, txt]) => seg.append(el('button', { type: 'button', 'aria-pressed': String(estado.simZona === k), text: txt, onclick: () => { estado.simZona = k; desenhar(); } })));
      const [zk, , cor] = ZONAS.find((z) => z[0] === estado.simZona);
      const lista = D.times.filter((t) => r[t.id][zk] >= 0.05 || SIM.base[t.id][zk] >= 0.05)
        .sort((a, b) => r[b.id][zk] - r[a.id][zk] || r[a.id].pos - r[b.id].pos).slice(0, 12);
      const linhas = el('div', { class: 'pr-list' });
      const cz = certezaSim(C, SIM.escolha, SIM.lib);
      // 100% e 0% só com certeza matemática; o resto fica entre 0,01% e 99,99%, sem arredondar
      const fmt = (x, t) => pct(cz[t.id].certo[zk] ? 100 : cz[t.id].nunca[zk] ? 0 : Math.min(99.99, Math.max(0.01, x)));
      lista.forEach((t) => {
        const v = r[t.id][zk], d = v - SIM.base[t.id][zk];
        linhas.append(el('a', { class: 'pr sim-pr', href: '#clube-' + t.id }, escudo(t.id), el('span', { class: 'pr-n', text: t.nome }),
          el('span', { class: 'pr-bar' }, el('span', { style: `width:${Math.max(v > 0 ? 2 : 0, Math.min(100, v))}%;background:${cor}` })),
          el('span', { class: 'pr-v num', text: fmt(v, t) }),
          el('span', { class: 'sim-d num ' + (Math.abs(d) < 0.5 ? '' : (d > 0) === (zk !== 'z4') ? 'sobe' : 'desce'), text: Math.abs(d) < 0.5 ? '–' : (d > 0 ? '+' : '−') + Math.round(Math.abs(d)) })));
      });
      if (!lista.length) linhas.append(el('p', { class: 'small', style: 'margin:0', text: 'Ninguém mais disputa esta faixa.' }));
      const falta = resta.length - nEsc();
      res.append(el('p', { class: 'small', style: 'margin:0 0 .5rem', text: `Faltam ${falta} jogo${falta > 1 ? 's' : ''} para fechar a tabela.` }),
        seg, el('div', { class: 'card pad' }, linhas,
          el('p', { class: 'small', style: 'margin:.6rem 0 0', text: 'Os jogos que você escolheu acontecem exatamente como escolhido. Os que faltam são sorteados pela previsão do Lima Score. Ao lado, quanto a chance mudou em relação a hoje.' })));
      const tab = el('div', { class: 'card sim-tab' });
      D.times.slice().sort((a, b) => r[a.id].pos - r[b.id].pos).forEach((t, i) => {
        tab.append(el('div', { class: 'sim-tl' }, el('span', { class: 'num sim-tp', text: String(i + 1) }), escudo(t.id), el('span', { class: 'pr-n', text: t.nome }),
          el('span', { class: 'num small', text: `${r[t.id].pts.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pts` })));
      });
      res.append(el('details', { class: 'sim-det' }, el('summary', { text: 'Classificação média simulada' }), tab));
    };
    if (!estado.simVista) estado.simVista = 'tab';
    const desenhar = () => {
      res.innerHTML = '';
      const fim = nEsc() === resta.length;
      // a tabela só aparece quando todos os jogos tiverem resultado
      if (fim) { res.append(secHead('Resultado', 'Tabela final', null)); tabelaFinal(); }
      barra.querySelector('b').textContent = fim ? 'Tabela final pronta' : nEsc() ? `${nEsc()} de ${resta.length} jogos escolhidos` : 'Toque nos resultados';
      const bb = barra.querySelector('button');
      bb.textContent = fim ? 'Ver tabela' : 'Próximo jogo';
    };
    const irFaltante = () => {
      const j = resta.find((x) => !SIM.escolha[x.id]);
      if (!j) { document.getElementById('sim-res').scrollIntoView({ behavior: 'smooth' }); return; }
      const i = [...new Set(resta.map(grp))].indexOf(grp(j));
      if (i !== SIM.pag) { SIM.pag = i; render(); }
      setTimeout(() => { const alvo = [...document.querySelectorAll('.sim-j')].find((c) => !c.querySelector('.sim-b.on')); (alvo || document.querySelector('.sim-cab')).scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
    };
    const barra = el('div', { class: 'sim-barra' }, el('b'), el('button', { type: 'button', text: 'Próximo jogo', onclick: irFaltante }));
    const padrao = { c: [1, 0], e: [0, 0], f: [0, 1] };
    app.append(el('div', { class: 'sim-acoes' },
      el('button', { type: 'button', class: 'av-copiar', text: 'Favoritos vencem', onclick: () => { resta.forEach((j) => { const p = j.previsao; SIM.escolha[j.id] = padrao[p.casa >= p.fora && p.casa >= p.empate ? 'c' : p.fora >= p.empate ? 'f' : 'e'].slice(); }); render(); } }),
      el('button', { type: 'button', class: 'av-copiar', text: 'Limpar', onclick: () => { SIM.escolha = {}; SIM.lib = null; SIM.pag = null; render(); } })));
    if (nAtr) app.append(el('button', { type: 'button', class: 'sim-aviso', onclick: () => { SIM.pag = 0; render(); } },
      el('b', { text: `⚠ ${nAtr} jogo${nAtr > 1 ? 's' : ''} atrasado${nAtr > 1 ? 's' : ''}` }),
      el('span', { text: (() => { const rs = [...new Set(resta.filter(atrasado).map((j) => j.rodada))].sort((a, b) => a - b).map((r) => r + 'ª');
        return ` (${rs.length > 1 ? rs.slice(0, -1).join(', ') + ' e ' + rs[rs.length - 1] + ' rodadas' : rs[0] + ' rodada'}). Eles ficam juntos na primeira aba, cada um com a rodada de origem, para você não esquecer. Toque para preencher.`; })() })));
    // uma rodada por vez: completou a rodada, passa sozinho para a próxima
    const rodadas = [...new Set(resta.map(grp))];
    if (SIM.pag == null || SIM.pag >= rodadas.length) SIM.pag = Math.max(0, rodadas.findIndex((r) => resta.some((j) => grp(j) === r && !SIM.escolha[j.id])));
    const completa = (r) => resta.filter((j) => grp(j) === r).every((j) => SIM.escolha[j.id]);
    const abas = el('div', { class: 'sim-abas', role: 'tablist', 'aria-label': 'Rodadas' });
    const cab = el('div', { class: 'sim-cab' });
    const card = el('div', { class: 'card sim-jogos' });
    const rodape = el('div', { class: 'sim-nav' });
    const irPara = (i, rolar) => {
      SIM.pag = Math.max(0, Math.min(rodadas.length - 1, i));
      mostrarRodada();
      if (rolar) cab.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const desenharAbas = () => {
      abas.innerHTML = '';
      rodadas.forEach((r, i) => {
        const b = el('button', { type: 'button', role: 'tab', class: 'sim-aba' + (i === SIM.pag ? ' on' : '') + (completa(r) ? ' ok' : ''), 'aria-selected': String(i === SIM.pag),
          onclick: () => irPara(i) }, el('span', { text: r === 'atr' ? `Atrasados (${nAtr})` : `${r}ª` }), completa(r) ? el('small', { text: '✓' }) : r === 'atr' ? el('small', { class: 'sim-alerta', text: '!' }) : '');
        if (r === 'atr') b.classList.add('atr');
        abas.append(b);
      });
      const at = abas.children[SIM.pag];
      if (at) at.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    const mostrarRodada = () => {
      const r = rodadas[SIM.pag];
      const jogos = resta.filter((j) => grp(j) === r);
      const feitos = jogos.filter((j) => SIM.escolha[j.id]).length;
      cab.innerHTML = '';
      cab.append(el('h2', { class: 'sim-rod', text: r === 'atr' ? 'Jogos atrasados' : `${r}ª rodada` }), el('span', { class: 'small', text: `${feitos} de ${jogos.length} jogos preenchidos` }));
      card.innerHTML = '';
      jogos.forEach((j) => card.append(caixaJogo(j)));
      rodape.innerHTML = '';
      rodape.append(
        el('button', { type: 'button', class: 'sim-ant', disabled: SIM.pag === 0 ? '' : null, onclick: () => irPara(SIM.pag - 1, true) }, '‹ Rodada anterior'),
        SIM.pag < rodadas.length - 1
          ? el('button', { type: 'button', class: 'sim-prox', onclick: () => irPara(SIM.pag + 1, true) }, (rodadas[SIM.pag + 1] === 'atr' ? 'Jogos atrasados ›' : `Próxima rodada (${rodadas[SIM.pag + 1]}ª) ›`))
          : el('button', { type: 'button', class: 'sim-prox', onclick: irFaltante }, 'Ver tabela final ›'));
      desenharAbas();
    };
    const caixaJogo = (j) => {
      const caixa = el('div', { class: 'sim-j' });
      const mudou = () => {
        const r = grp(j), antes = completaAntes;
        montar(); desenhar();
        const agora = completa(r);
        completaAntes = agora;
        if (agora && !antes && nEsc() === resta.length) setTimeout(() => document.getElementById('sim-res').scrollIntoView({ behavior: 'smooth' }), 450);
        else if (agora && !antes && SIM.pag < rodadas.length - 1) setTimeout(() => irPara(SIM.pag + 1, true), 450);
        else { cab.querySelector('.small').textContent = `${resta.filter((x) => grp(x) === r && SIM.escolha[x.id]).length} de ${resta.filter((x) => grp(x) === r).length} jogos preenchidos`; desenharAbas(); }
      };
      let completaAntes = completa(grp(j));
      const montar = () => {
        caixa.innerHTML = '';
        completaAntes = completa(grp(j));
        const pl = SIM.escolha[j.id], k = pl ? resultadoDe(pl) : null;
        const bt = (kk, rot, p) => el('button', { type: 'button', class: 'sim-b' + (k === kk ? ' on' : ''), 'aria-pressed': String(k === kk),
          onclick: () => { completaAntes = completa(grp(j)); if (k === kk) delete SIM.escolha[j.id]; else SIM.escolha[j.id] = padrao[kk].slice(); mudou(); } },
          el('span', { text: rot }), el('small', { class: 'num', text: Math.round(p) + '%' }));
        if (atrasado(j)) {
          const dt = new Date(j.data);
          caixa.append(el('div', { class: 'sim-atr' }, `Jogo da ${j.rodada}ª rodada · `,
            dt.getTime() > Date.now() - 864e5 ? `marcado para ${dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : 'sem data definida'));
        }
        caixa.append(el('div', { class: 'sim-t' }, escudo(j.casa), el('span', { text: T[j.casa] ? T[j.casa].nome : '' }), el('span', { class: 'small sim-x', text: '×' }), el('span', { text: T[j.fora] ? T[j.fora].nome : '' }), escudo(j.fora)),
          el('div', { class: 'sim-bs' }, bt('c', T[j.casa] ? T[j.casa].sigla || 'Casa' : 'Casa', j.previsao.casa), bt('e', 'Empate', j.previsao.empate), bt('f', T[j.fora] ? T[j.fora].sigla || 'Fora' : 'Fora', j.previsao.fora)));
      };
      montar();
      return caixa;
    };
    app.append(el('section', { class: 'sim-pag' }, abas, cab, card, rodape));
    mostrarRodada();
    app.append(res, barra);
    desenhar();
  }

  // ---------- avisos de gol no celular (app grátis ntfy: cada tópico é um clube)
  function slugClube(nome) {
    return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  function telaAvisos(app) {
    app.append(secHead('Notificações', 'Avisos de gol no celular'));
    const passo = (n, titulo, ...corpo) => el('section', { class: 'card av-passo' },
      el('div', { class: 'av-n', text: String(n) }), el('div', { class: 'av-c' }, el('h3', { text: titulo }), ...corpo));
    app.append(passo(1, 'Instale o app ntfy (grátis)',
      el('p', { text: 'É ele que mostra o aviso no seu celular, mesmo com o site fechado. Não precisa criar conta.' }),
      el('div', { class: 'av-lojas' },
        el('a', { class: 'av-btn', href: 'https://play.google.com/store/apps/details?id=io.heckel.ntfy', target: '_blank', rel: 'noopener', text: 'Android' }),
        el('a', { class: 'av-btn', href: 'https://apps.apple.com/app/ntfy/id1625396347', target: '_blank', rel: 'noopener', text: 'iPhone' }))));
    const linha = (rotulo, topico, escudo) => {
      const copiar = el('button', { class: 'av-copiar', type: 'button', text: 'Copiar' });
      copiar.addEventListener('click', async (ev) => {
        ev.preventDefault();
        try { await navigator.clipboard.writeText(topico); copiar.textContent = 'Copiado!'; setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500); } catch (e) { /* sem área de transferência */ }
      });
      return el('div', { class: 'av-linha' },
        el('a', { class: 'av-seguir', href: `ntfy://ntfy.sh/${topico}?display=${encodeURIComponent(rotulo)}` }, escudo || el('span', { class: 'av-bola', text: '⚽' }),
          el('span', { class: 'av-nome' }, el('b', { text: rotulo }), el('small', { text: topico }))),
        copiar);
    };
    const clubes = [...D.times].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    app.append(passo(2, 'Escolha o que seguir',
      el('p', { text: 'No Android, toque no nome e o app já assina. No iPhone, toque em Copiar, abra o ntfy, toque em + e cole o nome.' }),
      el('div', { class: 'av-lista' },
        linha('Todos os gols do Brasileirão', 'limascore-gols'),
        ...clubes.map((t) => linha(t.nome, `limascore-${slugClube(t.nome)}`, escudo(t.id, 'sm'))))));
    app.append(passo(3, 'Pronto',
      el('p', { text: 'A cada gol chega um aviso com o placar, o minuto e quem marcou. Gol anulado pelo VAR também avisa. Toque no aviso para abrir o jogo no Lima Score.' })));
  }

  async function carregarFichas() {
    try {
      const [r, h] = await Promise.all([fetch('data/fichas.json?t=' + Date.now(), { cache: 'no-store' }), fetch('data/highlights.json?t=' + Date.now(), { cache: 'no-store' })]);
      FIC = r.ok ? await r.json() : {};
      HL = h.ok ? await h.json() : {};
    } catch (e) { FIC = FIC || {}; HL = HL || {}; }
    if (rota().tela === 'jogador') render();
  }
  // ficha estilo scout: nota geral, atributos, mosaico e indicadores com percentil na posição
  function fichaScout(x, fm) {
    const f = fm || (FIC && FIC[x.id]);
    if (!f) return null;
    const cor = (v) => (v >= 80 ? 'p-top' : v >= 60 ? 'p-bom' : v >= 40 ? 'p-med' : v >= 20 ? 'p-baixo' : 'p-ruim');
    const fmt = (i) => (i[3] ? i[2].toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : i[2].toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const card = el('section', { class: 'card fx' });
    card.append(el('div', { class: 'fx-top' },
      el('div', { class: 'fx-atr' }, Object.entries(f.atr).map(([k, v]) => el('div', null, el('small', { text: k }), el('b', { class: cor(v), text: String(v) })))),
      el('div', { class: 'fx-ov ' + cor(f.ov) }, el('b', { text: String(f.ov) }), el('small', { text: 'Geral' }))));
    // números que mais pesam em cada posição (os mesmos que formam o Geral)
    const CHAVE = {
      Goleiro: ['df', 'pd', 'pp', 'pt'], Zagueiro: ['ds', 'it', 'co', 'du', 'aw', 'pp', 'pt'], Lateral: ['cz', 'kp', 'a', 'ds', 'it', 'drc', 'pp'],
      Volante: ['ds', 'it', 'du', 'pp', 'pt', 'kp', 'rb'], Meia: ['kp', 'a', 'g', 'ch', 'pp', 'pt', 'drc'], Ponta: ['drc', 'kp', 'g', 'a', 'ch', 'cz'],
      Centroavante: ['g', 'ca', 'ch', 'conv', 'aw', 'a', 'kp'] };
    const chave = new Set(CHAVE[f.f] || []);
    const posPl = { Goleiro: 'goleiro', Zagueiro: 'zagueiro', Lateral: 'lateral', Volante: 'volante', Meia: 'meia', Ponta: 'ponta', Centroavante: 'centroavante' }[f.f] || 'a posição';
    const ord = f.ind.slice().sort((a, b) => (chave.has(b[0]) - chave.has(a[0])) || (b[4] - a[4]));
    card.append(el('div', { class: 'fx-h' }, el('b', { text: 'Mosaico' }), el('small', { text: 'por 90 min · ★ = essencial para ' + posPl })),
      el('div', { class: 'fx-mos' }, ord.map((i) => el('div', { class: 'fx-t ' + cor(i[4]) + (chave.has(i[0]) ? ' fx-key' : ' fx-sec') },
        el('small', { text: (chave.has(i[0]) ? '★ ' : '') + i[1] }), el('b', { text: fmt(i) })))));
    const linha = (i) => el('div', { class: 'fx-l' },
      el('span', { class: 'fx-n', text: i[1] }), el('span', { class: 'fx-v num', text: fmt(i) }),
      el('span', { class: 'fx-b' }, el('i', { class: cor(i[4]), style: `left:${i[4]}%` })),
      el('span', { class: 'fx-p ' + cor(i[4]), text: 'P' + i[4] }));
    const ess = f.ind.filter((i) => chave.has(i[0])), out = f.ind.filter((i) => !chave.has(i[0]));
    card.append(el('div', { class: 'fx-h' }, el('b', { text: 'Indicadores' }), el('small', { text: fm ? `percentil entre os ${f.n.toLocaleString('pt-BR')} ${f.f.toLowerCase()}s de 16 ligas` : `percentil entre os ${f.n} ${f.f.toLowerCase()}s da Série A` })),
      el('div', { class: 'fx-ind' },
        ess.length ? el('div', { class: 'fx-grp', text: `★ Essenciais para ${posPl}` }) : null, ess.map(linha),
        out.length ? el('div', { class: 'fx-grp sec', text: 'Outros números' }) : null, out.map(linha)));
    card.append(el('p', { class: 'small', style: 'margin:.6rem 0 0', text: 'Geral: nível de 0 a 99 na função, comparando com jogadores de 16 ligas e ajustando pela força da liga. Atributos e indicadores: percentil ' + (fm ? 'entre jogadores da mesma função nas 16 ligas.' : 'na Série A.') }));
    return card;
  }


  // Carências de todos os clubes, lado a lado
  function raioX(app, clubes) {
    const med = JAN.media || {};
    app.append(el('div', { class: 'rx-med' }, el('small', { text: 'Média dos titulares da Série A:' }),
      ['Goleiro', 'Zagueiro', 'Lateral', 'Volante', 'Meia', 'Ponta', 'Centroavante'].map((f) => el('span', null, `${f} `, el('b', { text: String(med[f] || '–') })))));
    const lista = clubes.filter((c) => c.dados).slice().sort((a, b) => {
      const g = (c) => (c.carencias || []).reduce((s, i) => s + c.vagas[i].gap, 0);
      return g(b) - g(a);
    });
    lista.forEach((c) => {
      const car = (c.carencias || []).map((i) => [i, c.vagas[i]]);
      const card = el('div', { class: 'card rx' },
        el('div', { class: 'rx-h' }, c.escudo ? el('img', { src: c.escudo, alt: '', width: 28, height: 28 }) : null,
          el('b', { text: c.nome }), el('small', { text: c.esquema || '' })));
      if (!car.length) card.append(el('div', { class: 'rx-ok', text: '✓ Nenhuma carência: todos os titulares na média da Série A ou acima' }));
      car.forEach(([i, v]) => card.append(el('button', { type: 'button', class: 'rx-l', onclick: () => { estado.janModo = 'scout'; estado.janClube = c.id; estado.janVaga = i; estado.janFuncao = null; render(); window.scrollTo(0, 0); } },
        el('div', { class: 'rx-p' }, el('b', { text: v.rotulo }), el('small', { text: (v.nome || 'sem titular') + (v.fraco && v.fraco.length ? ' · fraco em ' + v.fraco.join(' e ') : '') })),
        el('div', { class: 'rx-n' }, el('span', { class: 'rx-nv ' + corNivel(v.nivel), text: String(v.nivel) }), el('span', { class: 'rx-gap', text: '−' + v.gap })),
        el('span', { class: 'rx-seta', 'aria-hidden': 'true', text: '›' }))));
      app.append(card);
    });
    const sem = clubes.filter((c) => !c.dados).map((c) => c.nome);
    if (sem.length) app.append(el('p', { class: 'small jn-nota', text: `${sem.join(', ')} subiram da Série B e ainda não têm números de Série A para comparar.` }));
    app.append(el('p', { class: 'small jn-nota', text: 'Ordem: do clube com mais carências para o com menos. Titular = quem mais começou jogando na posição nos últimos 7 jogos (sem contar jogos com time reserva). Nível de 0 a 99 na função.' }));
  }
  // Monte seu time: troca jogadores do 11 e vê os pontos esperados no Brasileirão 2027
  function montarTime(app, c) {
    // as vagas seguem o esquema que o clube mais usou nos últimos 10 jogos (posição no campo vem do robô)
    const V = c.vagas || [];
    const FN = V.map((v) => v.f);
    const LADO = V.map((v) => v.lado || null);
    const tres = /^(3|5)-/.test(c.esquema || '');
    const ROT = V.map((v) => ({ Goleiro: 'GOL', Zagueiro: 'ZAG', Volante: 'VOL', Meia: 'MEI', Centroavante: 'CA' }[v.f]
      || (v.f === 'Lateral' ? (tres ? (v.lado === 'E' ? 'AE' : v.lado === 'D' ? 'AD' : 'ALA') : (v.lado === 'E' ? 'LE' : v.lado === 'D' ? 'LD' : 'LAT'))
        : (v.lado === 'E' ? 'PE' : v.lado === 'D' ? 'PD' : 'PON'))));
    const XY = V.map((v) => [v.x != null ? v.x : 50, v.y != null ? v.y : 50]);
    const med = JAN.media || {};
    const orig = V.map((v, i) => (v.nome ? { id: v.id, n: v.nome, nivel: v.nivel, f: FN[i], cam: v.cam, time: c.nome, orig: true }
      : { id: null, n: null, nivel: Math.max(30, (med[FN[i]] || 55) - 8), f: FN[i], vazio: true }));
    estado.montar = estado.montar || {};
    const trocas = estado.montar[c.id] || (estado.montar[c.id] = {});
    const xi = orig.map((p, i) => trocas[i] || p);
    const media = (lst) => lst.reduce((a, p) => a + p.nivel, 0) / lst.length;
    const b = (JAN.modelo || {}).b || 1;
    const base = c.pts26 != null ? c.pts26 : 45;
    const pts = Math.round(base + b * (media(xi) - media(orig)));
    const dif = pts - base;
    const sel = estado.montarVaga;
    // placar do time
    app.append(el('div', { class: 'card mt-res' },
      el('div', null, el('small', { text: 'Pontos esperados no Brasileirão 2027' }),
        el('div', { class: 'mt-pts' }, el('b', { text: String(pts) }), el('span', { class: dif > 0 ? 'up' : dif < 0 ? 'down' : '', text: dif ? (dif > 0 ? '+' : '') + dif + ' com os reforços' : (c.pts26 != null ? 'igual ao time de 2026' : 'base de time que sobe') }))),
      el('div', { class: 'mt-mini' },
        el('div', null, el('small', { text: 'Nível médio' }), el('b', { text: String(Math.round(media(xi))) })),
        el('div', null, el('small', { text: 'Esquema' }), el('b', { text: c.esquema || '4-2-3-1' })),
        el('div', null, el('small', { text: 'Reforços' }), el('b', { text: String(Object.keys(trocas).length) })),
        el('div', null, el('small', { text: 'Em 2026' }), el('b', { text: c.pts26 != null ? String(c.pts26) : 'Série B' })))));
    // campo
    const campo = el('div', { class: 'mt-campo' }, el('div', { class: 'mt-linhas' }));
    xi.forEach((p, i) => {
      const cls = 'mt-j' + (trocas[i] ? ' novo' : '') + (sel === i ? ' sel' : '') + (p.vazio ? ' vazio' : '');
      campo.append(el('button', { type: 'button', class: cls, style: `left:${XY[i][0]}%;top:${XY[i][1]}%`,
        onclick: () => { estado.montarVaga = sel === i ? null : i; render(); } },
        p.vazio ? el('span', { class: 'mt-nv vz', text: '?' }) : el('span', { class: 'mt-avw' }, avatar(p.n, p.time || c.nome, p.cam, 44, p.id), el('i', { class: 'mt-sel ' + corNivel(p.nivel), text: String(p.nivel) })),
        el('b', { text: p.vazio ? 'Vaga' : (p.n || '').split(' ').slice(-1)[0] }), el('small', { text: ROT[i] })));
    });
    app.append(campo);
    app.append(el('div', { class: 'mt-acoes' },
      el('span', { class: 'small', text: sel == null ? 'Toque num jogador para trocar.' : `Trocando: ${ROT[sel]} · ${xi[sel].n || 'vaga'}` }),
      sel != null && xi[sel].id ? el('button', { type: 'button', class: 'mt-btn', text: 'Ver estatísticas ›', onclick: () => {
        const q = xi[sel]; let p = null; Object.values(JAN.banco || {}).some((l) => (p = l.find((y) => String(y.id) === String(q.id))));
        abrirFicha(p || { id: q.id, liga: q.orig ? 'bra.1' : '' }); } }) : null,
      Object.keys(trocas).length ? el('button', { type: 'button', class: 'mt-btn', text: 'Recomeçar', onclick: () => { estado.montar[c.id] = {}; estado.montarVaga = null; render(); } }) : null));
    if (sel != null) {
      const f = FN[sel];
      const no11 = new Set(xi.map((p) => p.id).filter(Boolean));
      const reg = estado.janRegiao || 'Todas';
      let lista = ((JAN.banco || {})[f] || []).filter((p) => !no11.has(p.id));
      if (LADO[sel] && (f === 'Lateral' || f === 'Ponta')) lista = lista.filter((p) => !p.lado || p.lado === LADO[sel]);
      if (reg !== 'Todas') lista = lista.filter((p) => REGIAO[p.liga] === reg);
      lista = lista.slice(0, 15);
      const pane = el('div', { class: 'card jn-sug' }, el('div', { class: 'eyebrow pad', style: 'padding-bottom:.2rem', text: `Opções para ${ROT[sel]}` }),
        el('div', { class: 'jn-filtros pad', style: 'padding-top:.2rem;padding-bottom:.2rem;margin:0' }, el('div', null,
          ['Todas', 'Brasil', 'América do Sul', 'Europa', 'Outras'].map((r) => el('button', { type: 'button', class: r === reg ? 'on' : '', text: r, onclick: () => { estado.janRegiao = r; render(); } })))));
      if (trocas[sel]) pane.append(el('button', { type: 'button', class: 'mt-volta', text: `↺ Voltar para ${orig[sel].n || 'a vaga vazia'}`, onclick: () => { delete trocas[sel]; estado.montarVaga = null; render(); } }));
      lista.forEach((p, k) => pane.append(el('button', { type: 'button', class: 'jn-p mt-op', onclick: () => {
        trocas[sel] = { id: p.id, n: p.n, nivel: p.nivel, f, cam: p.cam, time: p.time }; estado.montarVaga = null; render(); } },
        el('span', { class: 'jn-rk', text: String(k + 1) }), avatar(p.n, p.time, p.cam, 38, p.id),
        el('div', { class: 'jn-pi' }, el('b', null, p.n),
          el('div', { class: 'small', text: [p.time, (JAN.ligas || {})[p.liga], p.i ? `${p.i} anos` : null].filter(Boolean).join(' · ') })),
        el('div', { class: 'jn-nv' }, el('b', { class: corNivel(p.nivel), text: String(p.nivel) }),
          el('small', { class: p.nivel >= xi[sel].nivel ? '' : 'neg', text: (p.nivel >= xi[sel].nivel ? '+' : '') + (p.nivel - xi[sel].nivel) })))));
      app.append(pane);
    }
    app.append(el('p', { class: 'small jn-nota', text: 'Pontos esperados: parte dos pontos do clube em 2026 e soma ou tira conforme o nível médio do 11 muda (cada ponto de nível médio vale cerca de ' +
      `${b.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ponto na tabela, pela relação entre nível e pontos dos 20 clubes em 2026). É uma estimativa: não considera técnico, elenco de reserva nem lesões.` }));
  }

  // ---------- avatar do jogador (sem foto): busto com a camisa do clube e o número ----------
  const CORES_CLUBE = {
    'Flamengo': ['#c4161c', '#111111'], 'Palmeiras': ['#006437', '#ffffff'], 'Cruzeiro': ['#0a3fa6', '#ffffff'], 'Fluminense': ['#7a1b33', '#00613c'],
    'Bahia': ['#0057a8', '#e2231a'], 'Athletico-PR': ['#c8102e', '#111111'], 'Santos': ['#f4f4f4', '#111111'], 'Bragantino': ['#f4f4f4', '#c8102e'],
    'Vasco': ['#111111', '#ffffff'], 'Atlético-MG': ['#111111', '#ffffff'], 'São Paulo': ['#f4f4f4', '#c8102e'], 'Corinthians': ['#f4f4f4', '#111111'],
    'Coritiba': ['#00563f', '#ffffff'], 'Vitória': ['#c8102e', '#111111'], 'Grêmio': ['#0a8bd0', '#111111'], 'Mirassol': ['#ffd400', '#008a3e'],
    'Botafogo': ['#111111', '#ffffff'], 'Internacional': ['#c8102e', '#ffffff'], 'Remo': ['#002f6c', '#ffffff'], 'Chapecoense': ['#00843d', '#ffffff'],
    'Novorizontino': ['#ffd400', '#111111'], 'Juventude': ['#00843d', '#ffffff'], 'Fortaleza': ['#0033a0', '#d71920'], 'Vila Nova': ['#c8102e', '#ffffff'],
  };
  function coresDe(nome) {
    if (CORES_CLUBE[nome]) return CORES_CLUBE[nome];
    let h = 0; for (const ch of String(nome || '?')) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return [`hsl(${h} 62% 38%)`, '#ffffff'];
  }
  // claro ou escuro? (para o número ficar legível)
  const claro = (c) => { const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return false; const n = parseInt(m[1], 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 170; };
  fetch('data/fotos.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then((f) => { FOTOS = f || {}; if (Object.keys(FOTOS).length) render(); }).catch(() => {});
  function avatar(nome, clube, numero, tam, id) {
    const foto = id && FOTOS[id];
    if (foto) {
      const w = document.createElement('span');
      w.className = 'av av-foto';
      w.style.width = w.style.height = (tam || 40) + 'px';
      const img = document.createElement('img');
      img.src = foto.u; img.alt = nome || ''; img.loading = 'lazy'; img.decoding = 'async';
      img.title = `Foto: ${foto.a} · ${foto.l} · Wikimedia Commons`;
      img.onerror = () => { w.replaceWith(avatarDesenho(nome, clube, numero, tam)); };
      w.append(img);
      return w;
    }
    return avatarDesenho(nome, clube, numero, tam);
  }
  function avatarDesenho(nome, clube, numero, tam) {
    const [c1, c2] = coresDe(clube);
    const num = String(numero || '').replace(/\D/g, '').slice(0, 2);
    const ini = (nome || '?').split(/\s+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase().replace(/[^A-ZÀ-Ú]/g, '');
    const txt = num || ini;
    const tinta = claro(c1) ? (c2 === '#f4f4f4' || c2 === '#ffffff' ? '#111111' : c2) : (claro(c2) ? c2 : '#ffffff');
    const w = document.createElement('span');
    w.className = 'av';
    w.style.width = w.style.height = (tam || 40) + 'px';
    w.setAttribute('aria-hidden', 'true');
    w.innerHTML = `<svg viewBox="0 0 64 64" width="100%" height="100%"><defs><clipPath id="avc"><circle cx="32" cy="32" r="32"/></clipPath></defs>` +
      `<g clip-path="url(#avc)"><rect width="64" height="64" fill="${c1}" opacity=".2"/>` +
      `<rect x="27" y="27" width="10" height="11" rx="4" fill="#c3c9d1"/>` +
      `<ellipse cx="32" cy="20" rx="9.5" ry="11" fill="#d3d8df"/>` +
      `<path d="M0 64 C0 46 12 37 24 35 L40 35 C52 37 64 46 64 64 Z" fill="${c1}"/>` +
      `<path d="M0 64 C0 46 12 37 24 35 L40 35 C52 37 64 46 64 64" fill="none" stroke="${c2}" stroke-width="2"/>` +
      `<path d="M24 35 L32 43 L40 35" fill="none" stroke="${c2}" stroke-width="3" stroke-linejoin="round"/>` +
      `<text x="32" y="58" text-anchor="middle" font-family="-apple-system,Inter,Arial,sans-serif" font-weight="800" font-size="${txt.length > 1 ? 13 : 15}" fill="${tinta}">${txt}</text></g></svg>`;
    return w;
  }
  // ---------- Janela de Transferências: scout por carência ----------
  async function carregarJanela() {
    try {
      const r = await fetch('data/janela.json?t=' + Date.now(), { cache: 'no-store' });
      JAN = r.ok ? await r.json() : { clubes: [], banco: {} };
    } catch (e) { JAN = { clubes: [], banco: {} }; }
    if (['janela', 'mundo'].includes(rota().tela)) render();
  }
  // abre a ficha de um jogador sugerido na Janela: Série A vai para a ficha completa; os de fora, para a ficha do mercado
  function abrirFicha(p) {
    estado.voltarJanela = true;
    location.hash = (p.liga === 'bra.1' ? '#jogador-' : '#mundo-') + p.id;
  }
  async function carregarFichasMundo() {
    try { const r = await fetch('data/fichas_mundo.json?t=' + Date.now(), { cache: 'no-store' }); FICM = r.ok ? await r.json() : {}; } catch (e) { FICM = {}; }
    if (rota().tela === 'mundo') render();
  }
  function telaMundo(app, pid) {
    app.append(el('a', { class: 'back', href: '#janela', text: '← Janela' }));
    if (!JAN) { app.append(el('p', { class: 'small', text: 'Carregando…' })); return; }
    let p = null;
    Object.values(JAN.banco || {}).some((l) => (p = l.find((y) => String(y.id) === String(pid))));
    if (!p) { app.append(el('p', { class: 'erro', text: 'Jogador não encontrado.' })); return; }
    if (p.liga === 'bra.1') { location.replace('#jogador-' + p.id); return; }
    if (!FICM) { carregarFichasMundo(); }
    const f = FICM && FICM[p.id];
    app.append(el('header', { class: 'card jg-ficha' },
      el('div', { class: 'dq-av av-wrap' }, avatar(p.n, p.time, p.cam, 64, p.id)),
      el('div', null, el('h1', { class: 'jg-h1', text: p.n }),
        el('div', { class: 'small', text: [p.time, (JAN.ligas || {})[p.liga], f ? f.f : null, p.i ? `${p.i} anos` : null].filter(Boolean).join(' · ') }))));
    const ano = new Date().getFullYear();
    app.append(el('a', { class: 'hl-btn', href: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${p.n} ${p.time || ''} highlights ${ano}`), target: '_blank', rel: 'noopener' },
      el('span', { class: 'hl-play', 'aria-hidden': 'true', text: '▶' }),
      el('span', null, el('b', { text: `Highlights de ${p.n} · ${ano}` }), el('small', { text: 'Abre os vídeos no YouTube' }))));
    if (!f) { app.append(el('p', { class: 'small', text: FICM ? 'Estatísticas indisponíveis para este jogador.' : 'Carregando estatísticas…' })); return; }
    app.append(el('div', { class: 'card pad mw-num' },
      [['Jogos', f.j], ['Minutos', f.mi], ['Gols', f.g], ['Assistências', f.a]].map(([k, v]) => el('div', null, el('b', { text: (v || 0).toLocaleString('pt-BR') }), el('small', { text: k })))));
    app.append(fichaScout(p, f));
  }
  const REGIAO = { 'bra.1': 'Brasil', 'bra.2': 'Brasil', 'arg.1': 'América do Sul', 'chi.1': 'América do Sul', 'col.1': 'América do Sul',
    'ecu.1': 'América do Sul', 'per.1': 'América do Sul', 'eng.1': 'Europa', 'esp.1': 'Europa', 'ita.1': 'Europa', 'fra.1': 'Europa',
    'por.1': 'Europa', 'bel.1': 'Europa', 'usa.1': 'Outras', 'mex.1': 'Outras', 'ksa.1': 'Outras' };
  const corNivel = (n) => (n >= 75 ? 'n-top' : n >= 60 ? 'n-bom' : n >= 45 ? 'n-med' : 'n-baixo');
  function telaJanela(app) {
    app.append(el('div', { class: 'eyebrow', text: 'Janela de Transferências 2027' }), el('h1', { class: 'jn-h1', text: { montar: 'Monte seu time 2027', scout: 'Scout por carência' }[estado.janModo || 'scout'] }),
      el('p', { class: 'small jn-sub', text: estado.janModo === 'montar' ? 'Escolha o clube, troque quem quiser por jogadores do Brasil e do mundo e veja na hora quantos pontos o time faria.' : 'Escolha o clube: o robô mostra as posições mais fracas do time e quem, no Brasil e no mundo, mais melhoraria cada uma.' }));
    if (!JAN) { app.append(el('p', { class: 'small', text: 'Carregando o mercado…' })); return; }
    const clubes = JAN.clubes || [];
    if (!clubes.length) { app.append(el('p', { class: 'small', text: 'O mercado ainda está sendo montado. Volte em alguns minutos.' })); return; }
    let c = clubes.find((x) => String(x.id) === String(estado.janClube)) || clubes[0];
    if (estado.janModo === 'raiox') estado.janModo = 'scout';
    const modo = estado.janModo || 'scout';
    app.append(el('div', { class: 'seg', role: 'group', 'aria-label': 'Ferramenta', style: 'margin-bottom:.8rem;grid-template-columns:1fr 1fr' },
      [['scout', 'Scout'], ['montar', 'Monte seu time']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(modo === k), text: t,
        onclick: () => { estado.janModo = k; render(); } }))));
    // escolha do clube
    const fila = el('div', { class: 'jn-clubes', role: 'tablist' });
    clubes.forEach((x) => fila.append(el('button', { type: 'button', class: 'jn-cl' + (x === c ? ' on' : ''), title: x.nome, 'aria-label': x.nome,
      onclick: () => { estado.janClube = x.id; estado.janVaga = null; estado.janFuncao = null; render(); } },
      x.escudo ? el('img', { src: x.escudo, alt: '', width: 30, height: 30, loading: 'lazy' }) : el('span', { class: 'jn-ini', text: x.sigla }),
      el('small', { text: x.sigla }))));
    app.append(fila);
    if (modo === 'montar') { montarTime(app, c); return; }
    // carências
    const vagas = c.vagas || [];
    const car = (c.carencias || []).map((i) => vagas[i]);
    let alvo = estado.janVaga != null ? vagas[estado.janVaga] : null;
    if (!alvo && !estado.janFuncao) alvo = car[0] || null;
    const funcao = alvo ? alvo.f : (estado.janFuncao || 'Centroavante');
    const bloco = el('div', { class: 'card pad jn-car' },
      el('div', { class: 'jn-car-h' }, c.escudo ? el('img', { src: c.escudo, alt: '', width: 34, height: 34 }) : null,
        el('div', null, el('b', { text: c.nome }), el('div', { class: 'small', text: c.dados ? 'Posições mais fracas em relação à média da Série A' : 'Sobe da Série B: ainda sem números de Série A' }))));
    if (c.dados && car.length) {
      car.forEach((v) => {
        const i = vagas.indexOf(v);
        bloco.append(el('button', { type: 'button', class: 'jn-v' + (alvo === v ? ' on' : ''), onclick: () => { estado.janVaga = i; estado.janFuncao = null; render(); } },
          el('div', { class: 'jn-v-t' }, el('b', { text: v.rotulo }), el('span', { class: 'jn-gap', text: `−${v.gap} da média` })),
          el('div', { class: 'jn-barras' },
            el('div', { class: 'jn-bar' }, el('span', { text: v.nome ? 'Titular' : 'Sem titular' }), el('i', null, el('em', { class: corNivel(v.nivel), style: `width:${v.nivel}%` })), el('b', { text: String(v.nivel) })),
            el('div', { class: 'jn-bar media' }, el('span', { text: 'Média' }), el('i', null, el('em', { style: `width:${v.media}%` })), el('b', { text: String(v.media) }))),
          el('div', { class: 'small', text: (v.nome ? v.nome : 'Nenhum jogador do elenco atuou aqui') + (v.fraco && v.fraco.length ? ` · fraco em ${v.fraco.join(' e ')}` : '') })));
      });
    } else if (c.dados) {
      bloco.append(el('p', { class: 'small', text: 'Nenhuma posição abaixo da média da Série A. Escolha uma posição abaixo para buscar reforços.' }));
    } else {
      bloco.append(el('p', { class: 'small', text: 'O clube jogou a Série B em 2026, e a ESPN não tem os números dessa temporada. Escolha uma posição abaixo para buscar reforços.' }));
    }
    app.append(bloco);
    // buscar por posição
    const FN = ['Goleiro', 'Zagueiro', 'Lateral', 'Volante', 'Meia', 'Ponta', 'Centroavante'];
    app.append(el('div', { class: 'jn-lbl', text: 'Ou escolha a posição' }),
      el('div', { class: 'jn-fn' }, FN.map((f) => el('button', { type: 'button', class: f === funcao ? 'on' : '', onclick: () => { estado.janFuncao = f; estado.janVaga = -1; render(); }, text: f }))));
    // filtros
    const reg = estado.janRegiao || 'Todas';
    const chip = (grupo, val, rot, atual) => el('button', { type: 'button', class: val === atual ? 'on' : '', text: rot, onclick: () => { estado[grupo] = val; render(); } });
    app.append(el('div', { class: 'jn-filtros' },
      el('div', null, el('span', { text: 'Onde' }), ['Todas', 'Brasil', 'América do Sul', 'Europa', 'Outras'].map((r) => chip('janRegiao', r, r, reg)))));
    // sugestões
    const base = alvo ? alvo.nivel : 0;
    let lista = ((JAN.banco || {})[funcao] || []).filter((p) => String(p.clube) !== String(c.id) && p.nivel > base);
    if (alvo && alvo.lado && (funcao === 'Lateral' || funcao === 'Ponta')) lista = lista.filter((p) => !p.lado || p.lado === alvo.lado);
    if (reg !== 'Todas') lista = lista.filter((p) => REGIAO[p.liga] === reg);
    lista = lista.slice(0, 10);
    const titulo = alvo ? `Reforços para ${alvo.rotulo.toLowerCase()}` : `Melhores ${funcao.toLowerCase()}s do mercado`;
    const sug = el('div', { class: 'card jn-sug' }, el('div', { class: 'eyebrow pad', style: 'padding-bottom:.2rem', text: titulo }));
    if (!lista.length) sug.append(el('p', { class: 'small pad', text: 'Ninguém com esses filtros supera o titular atual.' }));
    lista.forEach((p, k) => {
      const nomeEl = el('span', { text: p.n });
      sug.append(el('button', { type: 'button', class: 'jn-p jn-p-av jn-click', onclick: () => abrirFicha(p) },
        el('span', { class: 'jn-rk', text: String(k + 1) }), avatar(p.n, p.time, p.cam, 38, p.id),
        el('div', { class: 'jn-pi' },
          el('b', null, nomeEl),
          el('div', { class: 'small', text: [p.time, (JAN.ligas || {})[p.liga], p.i ? `${p.i} anos` : null].filter(Boolean).join(' · ') }),
          p.fortes && p.fortes.length ? el('div', { class: 'jn-fortes' }, p.fortes.map((f) => el('span', { text: f }))) : null),
        el('div', { class: 'jn-nv' }, el('b', { class: corNivel(p.nivel), text: String(p.nivel) }),
          alvo && alvo.nome ? el('small', { text: `+${p.nivel - base}` }) : el('small', { text: 'nível' })),
        el('span', { class: 'jn-seta', 'aria-hidden': 'true', text: '›' })));
    });
    app.append(sug);
    app.append(el('p', { class: 'small jn-nota', text: 'Nível de 0 a 99: compara cada jogador com todos da mesma função (por 90 minutos) em ' +
      `${(JAN.total || 0).toLocaleString('pt-BR')} jogadores de ${Object.keys(JAN.ligas || {}).length} ligas, com ajuste pela força da liga. ` +
      'Dados: ESPN. Mercado atualizado toda semana.' }));
  }

  function rota() {
    const h = (location.hash || '#inicio').slice(1);
    if (h.startsWith('clube-')) return { tela: 'clube', id: +h.slice(6) };
    if (h.startsWith('jogo-')) return { tela: 'jogo', id: +h.slice(5) };
    if (h.startsWith('jogador-')) return { tela: 'jogador', id: h.slice(8) };
    if (h.startsWith('mundo-')) return { tela: 'mundo', id: h.slice(6) };
    if (h === 'artilharia') return { tela: 'jogadores' };
    if (['inicio', 'tabela', 'rodadas', 'jogadores', 'noticias', 'arbitragem', 'avisos', 'simulador', 'janela'].includes(h)) return { tela: h };
    return { tela: 'inicio' };
  }
  window.addEventListener('error', () => {
    const app = $('#app');
    if (app && !app.children.length) app.replaceChildren(el('p', { class: 'erro', text: 'Algo deu errado ao abrir o site. Recarregue a página.' }));
  });
  function render() {
    if (!D) return;
    const app = $('#app');
    const r = rota();
    const y = window.scrollY;
    app.replaceChildren();
    if (r.tela === 'inicio') telaInicio(app);
    else if (r.tela === 'tabela') telaTabela(app);
    else if (r.tela === 'rodadas') telaRodadas(app);
    else if (r.tela === 'jogadores') { telaJogadores(app); if (!P) carregarJogadores(); }
    else if (r.tela === 'jogador') telaJogador(app, r.id);
    else if (r.tela === 'mundo') { telaMundo(app, r.id); if (!JAN) carregarJanela(); }
    else if (r.tela === 'noticias') telaNoticias(app);
    else if (r.tela === 'arbitragem') telaArbitragem(app);
    else if (r.tela === 'avisos') telaAvisos(app);
    else if (r.tela === 'simulador') telaSimulador(app);
    else if (r.tela === 'janela') { telaJanela(app); if (!JAN) carregarJanela(); }
    else if (r.tela === 'jogo') { telaJogo(app, r.id); if (!E) carregarEstat(); }
    else telaClube(app, r.id);
    const navKey = r.tela === 'clube' ? 'tabela' : r.tela === 'jogo' ? 'rodadas' : r.tela === 'jogador' ? (estado.voltarJanela ? 'janela' : 'jogadores') : r.tela === 'mundo' ? 'janela' : r.tela;
    document.querySelectorAll('[data-nav]').forEach((a) => {
      if (a.dataset.nav === navKey) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const jg = r.tela === 'jogo' ? D.jogos.find((x) => x.id === r.id) : null;
    document.title = r.tela === 'clube' && T[r.id] ? `${T[r.id].nome} · Lima Score`
      : jg && T[jg.casa] && T[jg.fora] ? `${T[jg.casa].nome} x ${T[jg.fora].nome} · Lima Score` : 'Lima Score';
    if (render._ultima === location.hash) window.scrollTo(0, y);
    else window.scrollTo(0, 0);
    render._ultima = location.hash;
  }

  async function carregar(silencioso) {
    if (window.__SITE_DATA__ && !D) {  // prévia com dados embutidos
      D = window.__SITE_DATA__;
      T = Object.fromEntries(D.times.map((t) => [t.id, t]));
      const upd = $('#upd');
      if (upd) upd.textContent = 'Atualizado em ' + new Date(D.atualizado).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      render();
      return;
    }
    if (window.__SITE_DATA__) return;
    try {
      const resp = await fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!resp.ok) throw new Error(resp.status);
      const novo = await resp.json();
      if (D && novo.atualizado === D.atualizado) return;
      D = novo;
      T = Object.fromEntries(D.times.map((t) => [t.id, t]));
      const upd = $('#upd');
      if (upd) upd.textContent = 'Atualizado em ' + new Date(D.atualizado).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      render();
    } catch (e) {
      if (!silencioso && !D) $('#app').replaceChildren(el('p', { class: 'erro', text: 'Não foi possível carregar os dados agora. Verifique sua conexão e tente de novo.' }));
    }
  }

  async function carregarNoticias() {
    if (window.__SITE_DATA__) return;
    try {
      const r = await fetch('data/noticias.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const novo = await r.json();
      if (N && novo.atualizado === N.atualizado) return;
      N = novo;
      if (D) render();
    } catch (e) { /* sem notícias por enquanto */ }
  }
  carregarNoticias();
  setInterval(carregarNoticias, 10 * 60 * 1000);

  let jogCarregando = false;
  async function carregarJogadores() {
    if (window.__SITE_DATA__ || jogCarregando) return;
    jogCarregando = true;
    try {
      const r = await fetch('data/jogadores.json?t=' + Date.now(), { cache: 'no-store' });
      P = r.ok ? await r.json() : { jogadores: [] };
    } catch (e) { P = { jogadores: [] }; }
    // apelido (nome popular, do Cartola) vira o nome de exibição; o nome completo fica guardado
    (P.jogadores || []).forEach((x) => { if (x.apelido) { x.nomeCompleto = x.nome; x.nome = x.apelido; } });
    jogCarregando = false;
    if (D && ['jogadores', 'jogador'].includes(rota().tela)) render();
  }

  let estatCarregando = false;
  async function carregarEstat() {
    if (window.__SITE_DATA__ || estatCarregando) return;
    estatCarregando = true;
    try {
      const r = await fetch('data/estatisticas.json?t=' + Date.now(), { cache: 'no-store' });
      const novo = r.ok ? await r.json() : { jogos: {} };
      const mudou = !E || JSON.stringify(novo) !== JSON.stringify(E);
      E = novo;
      if (mudou && D && rota().tela === 'jogo') render();
    } catch (e) { if (!E) { E = { jogos: {} }; if (D && rota().tela === 'jogo') render(); } }
    estatCarregando = false;
  }

  // ---------- placar ao vivo rápido: lê um arquivo pequeno direto do GitHub a cada 10 s
  const REPO = (() => {
    const dono = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'limamatt';
    const nome = location.pathname.split('/').filter(Boolean)[0] || 'limascore';
    return `${dono}/${nome}`;
  })();
  let etagAoVivo = null;
  async function pollAoVivo() {
    if (window.__SITE_DATA__ || !D) return;
    try {
      const h = { Accept: 'application/vnd.github.raw+json' };
      if (etagAoVivo) h['If-None-Match'] = etagAoVivo;
      const r = await fetch(`https://api.github.com/repos/${REPO}/contents/ao_vivo.json?ref=ao-vivo`, { headers: h, cache: 'no-cache' });
      if (r.status === 304 || !r.ok) return;
      etagAoVivo = r.headers.get('ETag');
      const v = await r.json();
      let mudou = false;
      Object.entries(v.jogos || {}).forEach(([id, x]) => {
        const j = D.jogos.find((y) => String(y.id) === id);
        if (!j || j.status === 'FINISHED') return;
        ['status', 'gols_casa', 'gols_fora', 'periodo', 'ancora', 'lives'].forEach((k) => {
          if (x[k] !== undefined && JSON.stringify(j[k]) !== JSON.stringify(x[k])) { j[k] = x[k]; mudou = true; }
        });
      });
      if (v.estat) {
        if (!E) E = { jogos: {} };
        Object.entries(v.estat).forEach(([id, x]) => {
          const antes = JSON.stringify(E.jogos[id] || {});
          E.jogos[id] = Object.assign({}, E.jogos[id] || {}, x);
          if (JSON.stringify(E.jogos[id]) !== antes) mudou = true;
        });
      }
      if (mudou) render();
    } catch (e) { /* sem placar rápido agora; o site segue com a atualização normal */ }
  }
  (function cicloAoVivo() {
    setTimeout(async () => { if (temJogoAgora() && !document.hidden) await pollAoVivo(); cicloAoVivo(); }, 10 * 1000);
  })();
  // o minuto avança sozinho na tela
  setInterval(() => {
    if (!D) return;
    document.querySelectorAll('[data-min]').forEach((n) => {
      const j = D.jogos.find((x) => String(x.id) === n.dataset.min);
      if (j) n.textContent = minuto(j);
    });
  }, 15 * 1000);

  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(true); });
  // com jogo rolando, confere a cada 1 minuto; fora disso, a cada 5 minutos
  function temJogoAgora() {
    if (!D) return false;
    const agora = Date.now();
    return D.jogos.some((j) => aoVivo(j) || (!encerrado(j) && Math.abs(agora - new Date(j.data).getTime() - 60 * 60 * 1000) < 80 * 60 * 1000));
  }
  (function ciclo() {
    setTimeout(async () => { await carregar(true); if (rota().tela === 'jogo') await carregarEstat(); ciclo(); }, temJogoAgora() ? 60 * 1000 : 5 * 60 * 1000);
  })();
  carregar(false);

  // ---------- app instalável
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  let pedidoInstalar = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalar = e;
    const b = $('#install');
    if (b) b.hidden = false;
  });
  const btn = $('#install');
  if (btn) btn.addEventListener('click', async () => {
    if (!pedidoInstalar) return;
    pedidoInstalar.prompt();
    await pedidoInstalar.userChoice.catch(() => {});
    pedidoInstalar = null;
    btn.hidden = true;
  });
})();
