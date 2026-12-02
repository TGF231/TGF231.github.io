// Build do site estático. Node 20+, zero dependências.
// Uso: node scripts/build.mjs   (saída em dist/)
//
// Visual em vidro (assets/css/site.css), com tema claro e escuro e a cor principal #7D0E0E.
// A página inicial é um hub de uma tela só: um cartão por projeto, mais Downloads,
// Notas e Contato, sem rolar a página. Repositórios e
// releases são buscados no build e viram HTML; o build roda todo dia.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchRepos, fetchProfileReadme, fetchReleases, hasToken } from "./github.mjs";
import { renderMarkdown, parseFrontMatter } from "./markdown.mjs";
import { esc, icone, dois, cartaoHtml, aplicarLayout, normalizarLayout, estiloAcento, ACENTO_PADRAO } from "../assets/js/hub.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = (...s) => path.join(root, ...s);
const OUT = p("dist");

// Datas só-dia ("2026-09-04") são lidas como meia-noite UTC pelo Date, o que
// retrocede um dia ao formatar em fusos negativos. Fixamos ao meio-dia local.
const fmtDate = (iso, lang) => {
  if (!iso) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleDateString(lang, { day: "2-digit", month: "short", year: "numeric" });
};

// Mesma escala de tempo relativo do design.
function relTime(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "agora mesmo";
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return d === 1 ? "há 1 dia" : `há ${d} dias`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return mo === 1 ? "há 1 mês" : `há ${mo} meses`;
  const y = Math.floor(d / 365);
  return y === 1 ? "há 1 ano" : `há ${y} anos`;
}

function template(tpl, vars) {
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ""));
}

// Tamanho de arquivo no formato brasileiro, sempre com unidade: "3,3 MB".
function tamanho(bytes) {
  const mb = bytes / 1048576;
  if (mb >= 1) return `${mb.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("pt-BR")} KB`;
}

// Um bloco de projeto, montado só com o que o GitHub informa sobre o repositório.
// Nada aqui vem de lista escrita à mão: renomear o repositório, trocar a descrição
// ou publicar um release novo aparece no site no build seguinte.
//
// homepage preenchida significa "este repositório tem um aplicativo": o bloco do
// índice leva direto a ele. Só com Page publicada, o link é tratado como página.
function projeto(repo, releases) {
  const app = repo.homepage || repo.pagesUrl || null;
  const ehAplicativo = Boolean(repo.homepage);
  return {
    id: repo.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    repo: repo.name,
    titulo: repo.name.replace(/[_-]+/g, " ").trim(),
    descricao: repo.description || "",
    linguagem: repo.language,
    atualizado: repo.updatedAt,
    app,
    rotuloApp: ehAplicativo ? "Abrir aplicativo" : "Abrir página",
    abrirDireto: ehAplicativo,
    codigo: repo.url,
    documentacao: repo.docsUrl,
    release: releases.find((r) => r.repo === repo.name) || null
  };
}

function botao(href, texto, iconeNome, externo = true) {
  return `<a class="botao" href="${esc(href)}"${externo ? ' target="_blank" rel="noopener"' : ""}>${icone(iconeNome)}<span>${esc(texto)}</span></a>`;
}

// Arquivos de um release: rótulo legível pelo fim do nome, os de apoio (somas, licenças, AAB) ficam de fora.
function arquivosDoRelease(release, config) {
  const ocultar = config.downloads?.ocultar || [];
  const rotulos = Object.entries(config.downloads?.rotulos || {});
  return release.arquivos
    .filter((a) => !ocultar.some((o) => a.nome.endsWith(o)))
    .map((a) => ({ ...a, rotulo: (rotulos.find(([fim]) => a.nome.endsWith(fim)) || [null, a.nome])[1] }));
}

async function readPosts() {
  const dir = p("content", "posts");
  let files = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }
  const posts = [];
  for (const file of files) {
    const raw = await fs.readFile(path.join(dir, file), "utf8");
    const { data, body } = parseFrontMatter(raw);
    const slug = data.slug || file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "");
    posts.push({
      slug,
      title: data.title || slug,
      date: data.date || (file.match(/^(\d{4}-\d{2}-\d{2})/) || [])[1] || null,
      summary: data.summary || "",
      html: renderMarkdown(body)
    });
  }
  posts.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return posts;
}

async function copyDir(from, to) {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dst);
    else await fs.copyFile(src, dst);
  }
}

async function write(rel, content) {
  const file = path.join(OUT, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, "utf8");
}

async function main() {
  const config = JSON.parse(await fs.readFile(p("site.config.json"), "utf8"));
  const base = await fs.readFile(p("templates", "base.html"), "utf8");
  const profileUrl = `https://github.com/${config.user}`;

  console.log(`Token do GitHub: ${hasToken() ? "presente" : "ausente (apenas dados públicos)"}`);

  let repos = [];
  try {
    repos = await fetchRepos(config);
  } catch (err) {
    console.error("Falha ao buscar repositórios:", err.message);
    // Fallback: reaproveita o último data/repos.json versionado, se existir.
    try {
      repos = JSON.parse(await fs.readFile(p("data", "repos.json"), "utf8")).repos;
      console.warn("Usando data/repos.json anterior como fallback.");
    } catch {
      throw err;
    }
  }

  let readmeHtml = "";
  try {
    const md = await fetchProfileReadme(config);
    if (md) readmeHtml = renderMarkdown(md);
  } catch (err) {
    console.warn("README de perfil não carregado:", err.message);
  }

  let releases = [];
  try {
    releases = await fetchReleases(repos, config);
  } catch (err) {
    console.warn("Releases não carregados:", err.message);
  }
  // Release cujos arquivos são todos de apoio (somas, licenças) não vira bloco.
  releases = releases.filter((r) => arquivosDoRelease(r, config).length > 0);

  // layout.json (editado pelo designer): inválido ou ausente nunca derruba o deploy.
  let layoutBruto = null;
  try {
    layoutBruto = JSON.parse(await fs.readFile(p("layout.json"), "utf8"));
  } catch (err) {
    if (err.code !== "ENOENT") console.warn("::warning::layout.json ilegível, usando o padrão:", err.message);
  }
  const { layout, avisos } = normalizarLayout(layoutBruto);
  for (const a of avisos) console.warn("::warning::layout.json:", a);

  const posts = await readPosts();
  const projetos = repos.map((r) => projeto(r, releases));
  const hoje = fmtDate(new Date().toISOString(), config.lang);
  const central = config.central || {};

  const page = ({ contexto, marca = "", menu = "", acao = "", classeCorpo = "pagina", body, ...vars }) =>
    template(base, {
      lang: config.lang,
      brand: esc(config.name),
      contexto: esc(contexto),
      marca,
      menu,
      acao,
      classeCorpo,
      body,
      centralUrl: esc(central.url || `https://github.com/${config.user}`),
      centralRotulo: esc(central.rotulo || "Entrar"),
      iconeEntrar: icone("entrar", 14),
      iconeSol: icone("sol", 16),
      iconeLua: icone("lua", 16),
      rodapeEstado: `Atualizado do GitHub em ${esc(hoje)}`,
      rodapeContagem: `${projetos.length} ${projetos.length === 1 ? "projeto" : "projetos"} · ${releases.length} ${releases.length === 1 ? "download" : "downloads"}`,
      estilo: layout.cores ? estiloAcento(layout.cores.acento) : "",
      year: String(new Date().getFullYear()),
      ...vars
    });

  // ---------------- home: hub de uma tela ----------------
  // Cartões-modelo vindos das fontes (projetos, downloads, notas, contato). O layout.json
  // decide ordem, tamanho, textos e o que fica oculto, e pode acrescentar cartões próprios;
  // a marcação sai de assets/js/hub.mjs, o mesmo módulo que o designer usa na prévia.
  const cartoesBase = projetos.map((p, i) => {
    const principal = p.app
      ? { href: p.app, rotulo: p.rotuloApp, icone: "abrir", externo: !p.app.startsWith("/") }
      : p.release
        ? { href: `/downloads/#${p.id}`, rotulo: `Baixar ${p.release.tag}`, icone: "baixar" }
        : p.documentacao
          ? { href: p.documentacao, rotulo: "Documentação", icone: "livro", externo: true }
          : p.codigo
            ? { href: p.codigo, rotulo: "Ver código", icone: "codigo", externo: true }
            : { href: "#contato", rotulo: "Em uso pessoal", icone: "abrir" };
    const links = [
      p.app && p.release && { href: `/downloads/#${p.id}`, texto: `Baixar ${p.release.tag}`, externo: false },
      principal.rotulo !== "Documentação" && p.documentacao && { href: p.documentacao, texto: "Documentação", externo: true },
      principal.rotulo !== "Ver código" && p.codigo && { href: p.codigo, texto: "Código", externo: true }
    ].filter(Boolean);
    return { id: `repo:${p.repo}`, tipo: "projeto", titulo: p.titulo, texto: p.descricao, ...principal, links, tamanho: i === 0 ? "2x2" : "1x1", destaque: i === 0 };
  });
  if (releases.length) {
    cartoesBase.push({ id: "builtin:downloads", tipo: "downloads", titulo: "Downloads", texto: "Instaladores e a versão mais recente de cada programa.", rotulo: `${releases.length} ${releases.length === 1 ? "programa" : "programas"}`, href: "/downloads/", icone: "baixar", tamanho: "1x1" });
  }
  if (posts.length) {
    cartoesBase.push({ id: "builtin:notas", tipo: "notas", titulo: "Notas", texto: posts[0].title, rotulo: `${posts.length} ${posts.length === 1 ? "nota" : "notas"}`, href: "/notas/", icone: "notas", tamanho: "1x1" });
  }
  cartoesBase.push({ id: "builtin:contato", tipo: "contato", titulo: "Contato", texto: config.contact.text, email: config.email, github: profileUrl, tamanho: "4x1" });

  const cartoes = aplicarLayout(cartoesBase, layout).filter((c) => !c.oculto);
  const cabecalho = { nome: layout.cabecalho?.nome || config.name, papel: layout.cabecalho?.papel || config.role };

  await write(
    "index.html",
    page({
      title: `${esc(config.name)} · ${esc(config.role)}`,
      description: esc(config.description),
      canonical: esc(config.url),
      contexto: "Início",
      classeCorpo: "hub",
      body: `<section class="hub__corpo" aria-labelledby="hub-titulo">
  <header class="hub__cabeca">
    <h1 class="hub__titulo" id="hub-titulo">${esc(cabecalho.nome)}<span class="ponto">.</span></h1>
    <p class="hub__papel">${esc(cabecalho.papel)}</p>
  </header>
  <div class="hub__grade">
    ${cartoes.map((c, i) => cartaoHtml(c, dois(i + 1))).join("\n    ")}
  </div>
</section>`
    })
  );

  // O designer lê isto para montar a prévia com os mesmos cartões e os padrões atuais.
  await write("data/hub.json", JSON.stringify({ gerado: new Date().toISOString(), cabecalho: { nome: config.name, papel: config.role }, acentoPadrao: ACENTO_PADRAO, base: cartoesBase }, null, 2));

  // ---------------- downloads ----------------
  if (releases.length) {
    const ordem = projetos.map((p) => p.repo);
    const posicao = (r) => (ordem.includes(r.repo) ? ordem.indexOf(r.repo) : ordem.length);
    const lista = [...releases].sort((a, b) => posicao(a) - posicao(b));
    const blocosDownload = lista.map((r, i) => {
      const p = projetos.find((x) => x.repo === r.repo);
      const id = p?.id || r.repo.toLowerCase();
      const arquivos = arquivosDoRelease(r, config);
      return `<section class="bloco bloco--download" id="${id}" aria-labelledby="${id}-titulo">
      <span class="bloco__num mono">${dois(i + 1)}</span>
      <h2 class="bloco__nome" id="${id}-titulo">${esc(p?.titulo || r.repo.replace(/[_-]+/g, " "))}</h2>
      <span class="meta">Versão <span class="mono">${esc(r.tag)}</span> · publicada em ${esc(fmtDate(r.publicadoEm, config.lang))}</span>
      <div class="arquivos">
        ${p?.app ? `<a class="botao arquivo" href="${esc(p.app)}">${icone("abrir")}<span class="arquivo__rotulo">Navegador (versão web)</span><span class="arquivo__tamanho mono">web</span></a>` : ""}
        ${arquivos
          .map((a) => `<a class="botao arquivo" href="${esc(a.url)}" download>${icone("baixar")}<span class="arquivo__rotulo">${esc(a.rotulo)}</span><span class="arquivo__tamanho mono">${tamanho(a.tamanho)}</span></a>`)
          .join("\n        ")}
      </div>
      <span class="bloco__pe"><a href="${esc(r.pagina)}" target="_blank" rel="noopener">Notas da versão ${esc(r.tag)}</a></span>
    </section>`;
    });
    await write(
      "downloads/index.html",
      page({
        title: `Downloads · ${esc(config.name)}`,
        description: "Instaladores e versões mais recentes de cada programa.",
        canonical: `${esc(config.url)}/downloads/`,
        contexto: "Downloads",
        marca: `<span class="pilula pilula--info mono">${lista.length} ${lista.length === 1 ? "programa" : "programas"}</span>`,
        body: `<section class="etapa etapa--livre" aria-labelledby="downloads-titulo">
  <div class="etapa__corpo">
    <p class="chip etapa__marca"><a href="/">Início</a> · Downloads</p>
    <h1 class="titulo" id="downloads-titulo">Versões mais recentes</h1>
    <p class="etapa__texto">Cada bloco aponta para o último release publicado no GitHub de cada programa. A lista é conferida todo dia.</p>
    <div class="blocos blocos--downloads">
    ${blocosDownload.join("\n    ")}
    </div>
  </div>
</section>`
      })
    );
  }

  // ---------------- notas ----------------
  if (posts.length) {
    const listaNotas = `<ul class="lista-notas">
    ${posts.map((post) => `<li><a href="/notas/${esc(post.slug)}/">${esc(post.title)}</a><span class="mono">${esc(fmtDate(post.date, config.lang))}</span></li>`).join("")}
  </ul>`;
    await write(
      "notas/index.html",
      page({
        title: `Notas · ${esc(config.name)}`,
        description: "Notas e anotações técnicas.",
        canonical: `${esc(config.url)}/notas/`,
        contexto: "Notas",
        body: `<section class="etapa etapa--livre" aria-labelledby="notas-titulo">
  <div class="etapa__corpo">
    <p class="chip etapa__marca"><a href="/">Início</a> · Notas</p>
    <h1 class="titulo" id="notas-titulo">Anotações técnicas</h1>
    ${listaNotas}
  </div>
</section>`
      })
    );

    for (const post of posts) {
      await write(
        `notas/${post.slug}/index.html`,
        page({
          title: `${esc(post.title)} · ${esc(config.name)}`,
          description: esc(post.summary),
          canonical: `${esc(config.url)}/notas/${esc(post.slug)}/`,
          contexto: post.title,
          body: `<article class="etapa etapa--livre" aria-labelledby="nota-titulo">
  <div class="etapa__corpo prose">
    <p class="chip etapa__marca"><a href="/notas/">Notas</a> · <span class="mono">${esc(fmtDate(post.date, config.lang))}</span></p>
    <h1 class="titulo" id="nota-titulo">${esc(post.title)}</h1>
    ${post.html}
  </div>
</article>`
        })
      );
    }
  }

  // ---------------- assets, dados e metadados ----------------
  await copyDir(p("assets"), path.join(OUT, "assets"));

  // static/ vai para a raiz do site, sem processamento (sw.js, CNAME, etc).
  try {
    await copyDir(p("static"), OUT);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  const payload = { generatedAt: new Date().toISOString(), user: config.user, repos };

  // A cópia publicada leva sempre o carimbo de tempo do build.
  await write("data/repos.json", JSON.stringify(payload, null, 2));

  // Já o snapshot versionado (fallback caso a API do GitHub falhe) só é
  // reescrito quando a lista de repositórios muda de verdade. Reescrevê-lo a
  // cada build só para atualizar `generatedAt` sujaria o working tree sem
  // nenhuma diferença de conteúdo.
  const snapshot = p("data", "repos.json");
  let anterior = null;
  try {
    anterior = JSON.parse(await fs.readFile(snapshot, "utf8"));
  } catch {
    // Sem snapshot ainda — será criado abaixo.
  }
  const mudou = !anterior || JSON.stringify(anterior.repos) !== JSON.stringify(repos);
  if (mudou) {
    await fs.mkdir(p("data"), { recursive: true });
    await fs.writeFile(snapshot, JSON.stringify(payload, null, 2), "utf8");
    console.log("snapshot data/repos.json atualizado (a lista de repositórios mudou)");
  }
  await write(".nojekyll", "");

  const urls = ["/", ...(releases.length ? ["/downloads/"] : []), ...(posts.length ? ["/notas/", ...posts.map((post) => `/notas/${post.slug}/`)] : [])];
  await write(
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${config.url}${u}</loc></url>`).join("\n")}
</urlset>
`
  );
  await write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${config.url}/sitemap.xml\n`);

  console.log(
    `OK: ${projetos.length} projetos, ${releases.length} downloads, ${posts.length} notas -> dist/`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
