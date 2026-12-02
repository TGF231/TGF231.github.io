// Cartões da home: marcação e regras de layout.
//
// Este módulo roda em dois lugares, de propósito: no build (Node), que gera a home, e no
// designer (navegador), que mostra a prévia. Ficando num só arquivo, a prévia nunca
// diverge do site publicado, e tudo que o layout.json permite é validado aqui.

export const TAMANHOS = ["1x1", "2x1", "1x2", "2x2", "4x1"];
export const TIPOS_CUSTOM = ["link", "imagem", "texto"];
export const ACENTO_PADRAO = "#7d0e0e";
const MAX_CARTOES = 60;

export const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const dois = (n) => String(n).padStart(2, "0");

// Ícones Lucide (MIT), traço 1,5 e currentColor. Sempre com rótulo ao lado.
export const ICONES = {
  baixo: '<path d="m6 9 6 6 6-6"/>',
  cima: '<path d="m18 15-6-6-6 6"/>',
  abrir: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
  lista: '<path d="M3 12h.01"/><path d="M3 18h.01"/><path d="M3 6h.01"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M8 6h13"/>',
  codigo: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  email: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  livro: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  lua: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  notas: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>'
};
export const icone = (nome, tam = 16) =>
  `<svg class="ico" width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] || ""}</svg>`;

// Só endereços que o site aceita: http(s), caminho do próprio site e âncora; mailto para links.
// Qualquer outra coisa (javascript:, data:, //host) vira vazio.
export function urlSegura(valor, { imagem = false } = {}) {
  const s = String(valor ?? "").trim().slice(0, 500);
  if (!s) return "";
  if (/^\/(?!\/)/.test(s) || (!imagem && s.startsWith("#"))) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:" || (!imagem && u.protocol === "mailto:")) return u.href;
  } catch {
    /* endereço inválido */
  }
  return "";
}

const externo = (href) => /^https?:/i.test(href);

// ------------------------------------------------------------------ layout.json

// Valida e limpa o layout. Devolve { layout, avisos }: o que não passa na validação é
// descartado e explicado em `avisos`, em vez de quebrar o build ou a página.
export function normalizarLayout(bruto) {
  const r = bruto && typeof bruto === "object" ? bruto : {};
  const avisos = [];
  const txt = (v, max) => String(v ?? "").trim().slice(0, max);
  const layout = { versao: 1 };

  const nome = txt(r.cabecalho?.nome, 60);
  const papel = txt(r.cabecalho?.papel, 100);
  if (nome || papel) layout.cabecalho = { ...(nome && { nome }), ...(papel && { papel }) };

  const acento = String(r.cores?.acento ?? "");
  if (/^#[0-9a-f]{6}$/i.test(acento)) layout.cores = { acento: acento.toLowerCase() };
  else if (acento) avisos.push(`cor de destaque inválida (${acento}); use #rrggbb`);

  layout.cartoes = [];
  const vistos = new Set();
  for (const c of Array.isArray(r.cartoes) ? r.cartoes : []) {
    const id = String(c?.id ?? "");
    if (!/^(repo|builtin|custom):[\w.-]{1,100}$/.test(id) || vistos.has(id)) {
      avisos.push(`cartão com id inválido ou repetido: ${id || "(vazio)"}`);
      continue;
    }
    if (layout.cartoes.length >= MAX_CARTOES) {
      avisos.push(`mais de ${MAX_CARTOES} cartões; os últimos foram ignorados`);
      break;
    }
    vistos.add(id);

    const n = { id };
    if (TAMANHOS.includes(c.tamanho)) n.tamanho = c.tamanho;
    if (c.oculto === true) n.oculto = true;
    if (typeof c.destaque === "boolean") n.destaque = c.destaque;
    if (c.preenchido === true) n.preenchido = true;
    if (c.cor !== undefined && c.cor !== "") {
      if (/^#[0-9a-f]{6}$/i.test(String(c.cor))) n.cor = String(c.cor).toLowerCase();
      else avisos.push(`cartão ${id}: cor inválida (${c.cor}); use #rrggbb`);
    }
    for (const [campo, max] of [["titulo", 80], ["texto", 400], ["rotulo", 40]]) {
      const v = txt(c[campo], max);
      if (v) n[campo] = v;
    }

    if (id.startsWith("custom:")) {
      if (!TIPOS_CUSTOM.includes(c.tipo)) {
        avisos.push(`cartão ${id}: tipo desconhecido`);
        continue;
      }
      n.tipo = c.tipo;
      const href = urlSegura(c.href);
      const img = urlSegura(c.imagem, { imagem: true });
      if (href) n.href = href;
      if (img) n.imagem = img;
      if (c.tipo === "link" && !href) {
        avisos.push(`cartão "${n.titulo || id}": falta um link válido`);
        continue;
      }
      if (c.tipo === "imagem" && !img) {
        avisos.push(`cartão "${n.titulo || id}": falta uma imagem válida`);
        continue;
      }
      if (c.tipo === "texto" && !n.titulo && !n.texto) {
        avisos.push(`cartão ${id}: sem título nem texto`);
        continue;
      }
    }
    layout.cartoes.push(n);
  }
  return { layout, avisos };
}

// Junta os cartões gerados das fontes (repositórios, downloads, notas, contato) com o
// layout. A ordem do layout manda; o que o layout não menciona (um repositório novo, por
// exemplo) entra no fim com o padrão; o que o layout menciona e sumiu da fonte é ignorado.
// Assim nada fica preso a um nome que mudou.
const padraoDe = (b) => ({ titulo: b.titulo, texto: b.texto, rotulo: b.rotulo, tamanho: b.tamanho, destaque: Boolean(b.destaque) });

export function aplicarLayout(base, layout) {
  const porId = new Map(base.map((b) => [b.id, b]));
  const usados = new Set();
  const lista = [];

  for (const o of layout?.cartoes ?? []) {
    if (o.id.startsWith("custom:")) {
      lista.push({ ...o });
      continue;
    }
    const b = porId.get(o.id);
    if (!b) continue;
    usados.add(o.id);
    const { id, ...resto } = o;
    lista.push({ ...b, ...resto, padrao: padraoDe(b) });
  }
  for (const b of base) {
    if (!usados.has(b.id)) lista.push({ ...b, padrao: padraoDe(b) });
  }
  return lista;
}

// Só as diferenças em relação ao padrão vão para o layout.json: o que não foi tocado
// continua seguindo o GitHub (uma descrição nova no repositório aparece sozinha).
export function serializarLayout({ cabecalho, cores, itens }) {
  return {
    versao: 1,
    cabecalho,
    cores,
    cartoes: itens.map((i) => {
      if (i.id.startsWith("custom:")) {
        const { id, tipo, titulo, texto, rotulo, href, imagem, tamanho, oculto, destaque, preenchido, cor } = i;
        return { id, tipo, titulo, texto, rotulo, href, imagem, tamanho, oculto: oculto || undefined, destaque: destaque || undefined, preenchido: preenchido || undefined, cor: cor || undefined };
      }
      const p = i.padrao || {};
      const mudou = (k) => (i[k] ?? "") !== (p[k] ?? "") && (i[k] ?? "") !== "";
      return {
        id: i.id,
        // Posição, tamanho e destaque ficam congelados como foram salvos: um repositório novo
        // que passe a ser o "primeiro" não pode redimensionar o que já foi arrumado.
        tamanho: i.tamanho,
        titulo: mudou("titulo") ? i.titulo : undefined,
        texto: mudou("texto") ? i.texto : undefined,
        rotulo: mudou("rotulo") ? i.rotulo : undefined,
        oculto: i.oculto || undefined,
        destaque: Boolean(i.destaque),
        preenchido: i.preenchido || undefined,
        cor: i.cor || undefined
      };
    })
  };
}

// ------------------------------------------------------------------ marcação

export function cartaoHtml(c, num) {
  const tam = TAMANHOS.includes(c.tamanho) ? c.tamanho : "1x1";
  const classes = [
    "cartao",
    `tam-${tam}`,
    c.destaque && "cartao--destaque",
    c.preenchido && "cartao--cheio",
    c.tipo === "contato" && "cartao--contato",
    c.tipo === "imagem" && "cartao--imagem",
    c.tipo === "texto" && "cartao--texto"
  ]
    .filter(Boolean)
    .join(" ");

  const estilo = estiloCartao(c.cor);
  const titulo = esc(c.titulo);
  const texto = c.texto ? `<p class="cartao__texto">${esc(c.texto)}</p>` : "";
  const numero = `<span class="cartao__num mono">${esc(num)}</span>`;

  if (c.tipo === "contato") {
    const email = esc(c.email);
    return `<article class="${classes}"${estilo} id="contato">
      ${numero}
      <h2 class="cartao__nome">${titulo}</h2>
      ${texto}
      <div class="cartao__pe cartao__pe--botoes">
        <a class="botao botao--primario" href="mailto:${email}">${icone("email")}<span>${email}</span></a>
        <a class="botao" href="${esc(urlSegura(c.github))}" target="_blank" rel="noopener">${icone("codigo")}<span>GitHub</span></a>
      </div>
    </article>`;
  }

  const href = urlSegura(c.href);
  const rotulo = c.rotulo || (c.tipo === "link" ? "Abrir" : "");
  const alvo = href
    ? `<a class="cartao__alvo" href="${esc(href)}"${externo(href) ? ' target="_blank" rel="noopener"' : ""} aria-label="${titulo}${rotulo ? `: ${esc(rotulo)}` : ""}"></a>`
    : "";

  const links = (c.links || [])
    .map((l) => ({ ...l, href: urlSegura(l.href) }))
    .filter((l) => l.href)
    .map((l) => `<a class="cartao__link" href="${esc(l.href)}"${l.externo ? ' target="_blank" rel="noopener"' : ""}>${esc(l.texto)}</a>`)
    .join("");

  const acao = rotulo && c.tipo !== "texto" && c.tipo !== "imagem"
    ? `<span class="cartao__acao">${icone(c.icone || "abrir")}<span>${esc(rotulo)}</span></span>`
    : "";
  const pe = acao || links ? `<div class="cartao__pe">${acao}${links ? `<span class="cartao__links">${links}</span>` : ""}</div>` : "";

  // Imagem decorativa quando há título (o título já descreve o cartão); descrita quando não há.
  const imagem = c.tipo === "imagem"
    ? `<img class="cartao__imagem" src="${esc(urlSegura(c.imagem, { imagem: true }))}" alt="${c.titulo ? "" : esc(c.rotulo || "Imagem")}" loading="lazy">`
    : "";

  return `<article class="${classes}"${estilo}>
      ${imagem}${alvo}
      ${numero}
      <h2 class="cartao__nome">${titulo}</h2>
      ${texto}
      ${pe}
    </article>`;
}

// Cor própria de um cartão: redefine as variáveis de cor só dentro dele.
const COR_VARS = (hex) => `--cor:${hex};--cor-forte:oklch(from ${hex} calc(l + 0.06) c h);--cor-brilho:color-mix(in srgb,${hex} 55%,transparent);--cor-texto:oklch(from ${hex} clamp(0.55,calc(l + 0.15),0.8) c h)`;
export function estiloCartao(hex) {
  return /^#[0-9a-f]{6}$/i.test(hex || "") ? ` style="${COR_VARS(hex)}"` : "";
}

// Cor de destaque escolhida no designer: sobrepõe as variáveis do tema. As variações
// (forte, brilho, texto legível em cada tema) saem da própria cor, por oklch relativo.
export function estiloAcento(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return "";
  return `<style id="acento">:root{--cor:${hex};--cor-forte:oklch(from ${hex} calc(l + 0.06) c h);--cor-brilho:color-mix(in srgb,${hex} 55%,transparent);--cor-texto:oklch(from ${hex} min(calc(l + 0.28),0.82) c h)}[data-theme="claro"]{--cor-texto:oklch(from ${hex} min(l,0.5) c h);--inv-cor-texto:${hex}}@media(prefers-color-scheme:light){:root:not([data-theme]){--cor-texto:oklch(from ${hex} min(l,0.5) c h);--inv-cor-texto:${hex}}}</style>`;
}
