/** A investigação ligada ao Quadro Mental: o que vai para a mesa, para quem, e o que nunca vai. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deveriaTer, idDaFoto, idDoItem, fotoDaPista, somDaPista, idDaPista, idDoPonto, pontoDoPapel, sincronizar, temNovidade } from "../mesa/ligacao-regras.mjs";
import { caixaDoPostit, evidenciaEm, ganhoDaFita, letraDoPostit, privadasDe, relogioDaFita, sanearMudanca, separar, volumeDaFita } from "../mesa/regras.mjs";

const vazio = () => ({ aberta: true, nome: "Caso", tamanho: 0, evidencias: {}, fios: {}, tracos: {}, livro: {} });
const info = (id, extra = {}) => ({ id, texto: `texto ${id}`, aberta: false, contadaPor: [], ...extra });
const ponto = (id, infos = [], extra = {}) => ({ id, uuid: `Item.${id}`, nome: `Ponto ${id}`, img: "", texto: "descrição", oculto: false, infos, ...extra });
const agente = (id, usuario, ...reveladas) => ({ id, nome: `Agente ${id}`, usuarios: usuario ? [usuario] : [], reveladas: new Set(reveladas) });
const levar = (dados, estado = vazio(), postos = new Map(), op = {}) => sincronizar(estado, deveriaTer(dados), postos, { mestre: "gm", sorte: () => 0.5, ...op });

test("conectar: só os pontos à vista, sem nenhuma pista não descoberta", () => {
  const { estado } = levar({ pontos: [ponto("a", [info("1")]), ponto("b", [info("2")], { oculto: true })], agentes: [agente("x", "u1")] });
  assert.deepEqual(Object.keys(estado.evidencias), [idDoPonto("a")]);
  assert.equal(estado.evidencias[idDoPonto("a")].tipo, "recorte");
});

test("pista de um só agente: post-it só para ele, com o fio junto; contada ao grupo, para todos", () => {
  const p = [ponto("a", [info("1")])];
  const so = levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1"), agente("y", "u2")] });
  const id = idDaPista("a", "1");
  assert.deepEqual(so.estado.evidencias[id].ver, ["u1"]);
  assert.equal(so.estado.evidencias[id].assina, "Agente x");
  assert.equal(Object.values(so.estado.fios).filter((f) => f.a === idDoPonto("a") && f.b === id).length, 1);
  assert.ok(privadasDe(so.estado, "u1").evidencias[id], "quem descobriu recebe");
  assert.ok(!privadasDe(so.estado, "u2").evidencias[id], "quem não descobriu não recebe nem pelo canal particular");
  const contou = levar({ pontos: [ponto("a", [info("1", { contadaPor: ["x"] })])], agentes: [agente("x", "u1", "Item.a:1")] }, so.estado, so.postos);
  assert.equal(contou.estado.evidencias[id].ver, "todos");
  assert.equal(Object.keys(contou.estado.evidencias).length, 2, "o mesmo papel, não outro");
});

test("nada chega em dobro, e o que foi apagado do quadro não volta sozinho", () => {
  const dados = { pontos: [ponto("a", [info("1", { aberta: true })])], agentes: [] };
  const um = levar(dados);
  assert.equal(temNovidade(deveriaTer(dados), um.postos), false);
  const evidencias = Object.fromEntries(Object.entries(um.estado.evidencias).filter(([id]) => id !== idDaPista("a", "1")));
  const dois = levar(dados, { ...um.estado, evidencias }, um.postos);
  assert.equal(dois.estado.evidencias[idDaPista("a", "1")], undefined);
  assert.equal(Object.keys(levar(dados, um.estado, new Map()).estado.evidencias).length, 2, "queda no meio da gravação não duplica");
});

test("ponto escondido de novo some para os jogadores e volta quando reaparece", () => {
  const com = (oculto) => ({ pontos: [ponto("a", [info("1", { aberta: true })], { oculto })], agentes: [] });
  const um = levar(com(false));
  const dois = levar(com(true), um.estado, um.postos);
  assert.ok(Object.values(dois.estado.evidencias).every((e) => e.ver === "ninguem"));
  const tres = levar(com(false), dois.estado, dois.postos);
  assert.ok(Object.values(tres.estado.evidencias).every((e) => e.ver === "todos"));
});

test("encerrar a cena deixa o post-it; desfazer a descoberta tira, e redescobrir traz de volta", () => {
  const p = [ponto("a", [info("1")])];
  const id = idDaPista("a", "1");
  const um = levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1")] });
  const ninguem = { pontos: p, agentes: [agente("x", "u1")] };
  assert.ok(levar(ninguem, um.estado, um.postos).estado.evidencias[id], "encerrar só limpa as fichas");
  const desfeita = levar(ninguem, um.estado, um.postos, { esquecer: [id] });
  assert.equal(desfeita.estado.evidencias[id], undefined);
  assert.equal(Object.keys(desfeita.estado.fios).length, 0);
  assert.ok(levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1")] }, desfeita.estado, desfeita.postos).estado.evidencias[id]);
  const outroSabe = levar({ pontos: p, agentes: [agente("y", "u2", "Item.a:1")] }, um.estado, um.postos, { esquecer: [id] });
  assert.deepEqual(outroSabe.estado.evidencias[id].ver, ["u2"], "um esqueceu, o outro ainda sabe");
});

test("muitas pistas: a mesa cresce em vez de empilhar papel", () => {
  const pontos = Array.from({ length: 8 }, (_, i) => ponto(`p${i}`, Array.from({ length: 8 }, (__, j) => info(`${j}`, { aberta: true, texto: "x".repeat(300) }))));
  const { estado } = levar({ pontos, agentes: [] });
  const evs = Object.entries(estado.evidencias);
  assert.equal(evs.length, 72);
  assert.ok(estado.tamanho > 0);
  for (const [id, e] of evs) assert.equal(evidenciaEm(estado.evidencias, e.x, e.y), id, "cada centro é só de um papel");
});

test("post-it automático: o papel cresce com o texto e a letra continua legível", () => {
  for (const n of [20, 120, 300, 775]) {
    const { w, h } = caixaDoPostit("x".repeat(n));
    const k = Math.min(w, h) / 190;
    assert.ok(letraDoPostit("x".repeat(n), k) * k >= 14, `${n} letras`);
  }
  assert.equal(letraDoPostit("x".repeat(600)), 12, "no papel de sempre a letra não some");
});

test("imagem da transição de cena vira foto presa ao ponto, e entra oculta até o mestre liberar", () => {
  const fotos = [{ id: "sem", nome: "Nicho", img: "a.webp", aVista: true }, { id: "com", nome: "Runas certas", img: "b.webp", aVista: false }];
  const imagens = { [idDaFoto("a", "sem")]: { img: "mesa/x.webp", proporcao: 1.5 }, [idDaFoto("a", "com")]: { img: "mesa/y.webp", proporcao: 1.5 } };
  const um = levar({ pontos: [ponto("a", [], { fotos })], agentes: [] }, undefined, undefined, { imagens });
  const foto = um.estado.evidencias[idDaFoto("a", "sem")];
  assert.equal(foto.tipo, "foto");
  assert.equal(foto.titulo, "Nicho");
  assert.equal(um.estado.evidencias[idDaFoto("a", "com")].ver, "ninguem", "a resposta entra, mas só o mestre vê");
  assert.ok(!separar(um.estado).publico.evidencias[idDaFoto("a", "com")], "nem o arquivo dela sai do cofre");
  assert.ok(Object.values(separar(um.estado).publico.fios).every((f) => f.b !== idDaFoto("a", "com")), "nem o fio");
  assert.equal(Object.values(um.estado.fios).filter((f) => f.b === idDaFoto("a", "sem")).length, 1);
  const p = um.estado.evidencias[idDoPonto("a")];
  assert.ok(Math.hypot(foto.x - p.x, foto.y - p.y) < 700, "fica ao lado do ponto");
  const dois = levar({ pontos: [ponto("a", [], { fotos: fotos.map((f) => ({ ...f, aVista: true })) })], agentes: [] }, um.estado, um.postos, { imagens });
  assert.equal(dois.estado.evidencias[idDaFoto("a", "com")].ver, "todos", "mostrada, chega");
  const sumiu = levar({ pontos: [ponto("a", [], { fotos, oculto: true })], agentes: [] }, dois.estado, dois.postos, { imagens });
  assert.ok(Object.values(sumiu.estado.evidencias).every((e) => e.ver === "ninguem"));
  const semImagem = levar({ pontos: [ponto("a", [], { fotos })], agentes: [] });
  assert.equal(semImagem.postos.has(idDaFoto("a", "sem")), false, "imagem que não abriu tenta de novo depois");
});

test("foto que o mestre liberou à mão: fica à vista, some com o ponto, volta com ele e só o reset esconde de novo", () => {
  const id = idDaFoto("a", "t");
  const imagens = { [id]: { img: "mesa/x.webp", proporcao: 1 } };
  const dados = { pontos: [ponto("a", [info("1", { aberta: true })], { fotos: [{ id: "t", nome: "Altar", img: "a.webp", aVista: false }] })], agentes: [] };
  const ver = (r) => r.estado.evidencias[id].ver;
  const chegou = levar(dados, undefined, undefined, { imagens });
  assert.equal(ver(chegou), "ninguem");
  const liberou = { ...chegou.estado, evidencias: { ...chegou.estado.evidencias, [id]: { ...chegou.estado.evidencias[id], ver: "todos" } } };
  assert.equal(temNovidade(deveriaTer(dados), chegou.postos), false, "a escolha do mestre não é novidade a desfazer");
  assert.equal(ver(levar(dados, liberou, chegou.postos)), "todos");
  const fora = levar(dados, liberou, chegou.postos, { aVista: () => false });
  assert.equal(ver(fora), "ninguem", "cena fora de jogo ou ponto oculto: some");
  assert.equal(ver(levar(dados, fora.estado, fora.postos)), "todos", "e volta como o mestre deixou");
  assert.equal(temNovidade(deveriaTer(dados), fora.postos, [id], () => false), true);
  for (const r of [levar(dados, liberou, chegou.postos, { esquecer: [id] }), levar(dados, fora.estado, fora.postos, { esquecer: [id], aVista: () => false })]) {
    assert.equal(ver(levar(dados, r.estado, r.postos)), "ninguem", "resetar a cena esconde de novo");
  }
});

test("quadro de antes, com a foto indo junto com o ponto: ela passa a esperar o mestre", () => {
  const id = idDaFoto("a", "t");
  const dados = { pontos: [ponto("a", [], { fotos: [{ id: "t", nome: "Rosto", img: "a.webp", aVista: false }] })], agentes: [] };
  const estado = { ...vazio(), evidencias: { [id]: { tipo: "foto", ver: "ninguem", x: 0, y: 0, w: 10, h: 10 } } };
  const postos = new Map([[id, `guardado:${JSON.stringify({ ver: "todos", antes: '"todos"' })}`]]);
  assert.equal(levar(dados, estado, postos).estado.evidencias[id].ver, "ninguem");
});

test("item recebido vira polaroid presa ao ponto: segue a pista, e quem está com ele sempre vê", () => {
  const id = idDoItem("a", "Item.sol");
  const imagens = { [id]: { img: "mesa/s.webp", proporcao: 0.9 } };
  const sol = (deTodos = false) => ({ uuid: "Item.sol", nome: "Pedra rúnica — Sol", img: "sol.png", por: ["x"], pistas: ["1"], deTodos });
  const dados = (itens, reveladas = ["Item.a:1"]) => ({ pontos: [ponto("a", [info("1")], { itens })], agentes: [agente("x", "u1", ...reveladas), agente("y", "u2"), agente("z", "u3", "Item.a:1")] });
  assert.equal(levar(dados([]), undefined, undefined, { imagens }).estado.evidencias[id], undefined, "achar a pista não basta: falta receber");
  const um = levar(dados([sol()]), undefined, undefined, { imagens });
  const foto = um.estado.evidencias[id];
  assert.equal(foto.tipo, "foto");
  assert.equal(foto.titulo, "Pedra rúnica — Sol");
  assert.deepEqual(foto.ver, ["u1", "u3"], "quem achou a pista e quem recebeu");
  assert.equal(pontoDoPapel(id), "a", "obedece à confirmação do ponto");
  assert.equal(Object.values(um.estado.fios).filter((f) => f.a === idDoPonto("a") && f.b === id).length, 1);
  assert.deepEqual(levar(dados([sol()], []), undefined, undefined, { imagens }).estado.evidencias[id].ver, ["u1", "u3"], "entregue sem achar a pista: quem recebeu vê");
  const grupo = levar(dados([sol(true)]), um.estado, um.postos, { imagens });
  assert.equal(grupo.estado.evidencias[id].ver, "todos");
  assert.equal(Object.keys(grupo.estado.evidencias).length, Object.keys(um.estado.evidencias).length, "a mesma foto, não outra");
  // Gastar o item não mexe no ponto; resetar a cena esvazia a lista e tira a foto.
  const reset = levar(dados([], []), grupo.estado, grupo.postos, { esquecer: [id] });
  assert.equal(reset.estado.evidencias[id], undefined);
  assert.equal(levar(dados([sol()]), undefined, undefined, { imagens, aVista: () => false }).estado.evidencias[id], undefined, "ponto não confirmado");
});

test("pista com foto e áudio: post-it, polaroid e toca-fitas, e só quem achou vê", () => {
  const foto = fotoDaPista("1");
  const id = idDaPista("a", foto);
  const fita = idDaPista("a", somDaPista("1"));
  const imagens = { [id]: { img: "mesa/m.webp", proporcao: 1 } };
  const infos = [{ ...info("1"), pista: "1" }, { ...info(foto), pista: "1", texto: "", img: "monograma.webp" }, { ...info(somDaPista("1")), pista: "1", texto: "", som: "recado.mp3" }];
  const antes = levar({ pontos: [ponto("a", infos)], agentes: [agente("x", "u1")] }, undefined, undefined, { imagens }).estado;
  assert.equal(antes.evidencias[idDaPista("a", "1")], undefined, "o texto só entra descoberto");
  assert.deepEqual([antes.evidencias[id].ver, antes.evidencias[fita].ver], ["ninguem", "ninguem"], "foto e áudio esperam ocultos: só o mestre vê");
  assert.ok(!JSON.stringify(separar(antes).publico).includes("recado.mp3"), "nem o caminho do áudio sai do cofre");
  const { estado, postos } = levar({ pontos: [ponto("a", infos)], agentes: [agente("x", "u1", "Item.a:1")] }, undefined, undefined, { imagens });
  assert.equal(estado.evidencias[idDaPista("a", "1")].tipo, "postit");
  assert.equal(estado.evidencias[fita].tipo, "fita");
  assert.equal(estado.evidencias[fita].som, "recado.mp3");
  assert.deepEqual(estado.evidencias[fita].ver, ["u1"]);
  assert.equal(estado.evidencias[id].tipo, "foto");
  assert.deepEqual(estado.evidencias[id].ver, ["u1"]);
  const desfeita = levar({ pontos: [ponto("a", infos)], agentes: [agente("x", "u1")] }, estado, postos, { esquecer: [idDaPista("a", "1"), id, fita], imagens });
  assert.deepEqual(Object.keys(desfeita.estado.evidencias).sort(), [idDoPonto("a"), id, fita].sort());
  assert.deepEqual([desfeita.estado.evidencias[id].ver, desfeita.estado.evidencias[fita].ver], ["ninguem", "ninguem"], "desfeita, voltam a esperar ocultos");
});

test("handout que esperava oculto: quem descobre passa a ver e assina, e o quadro não o perde ao encerrar", () => {
  const fita = idDaPista("a", somDaPista("1"));
  const infos = [{ ...info("1"), pista: "1" }, { ...info(somDaPista("1")), pista: "1", texto: "", som: "recado.mp3" }];
  const dados = (...agentes) => ({ pontos: [ponto("a", infos)], agentes });
  const ninguem = dados(agente("x", "u1"), agente("y", "u2"));
  const ver = (r) => r.estado.evidencias[fita].ver;
  // Ponto já no quadro, guardado, sem confirmação: o handout entra guardado junto e só aparece depois.
  const nenhum = () => false;
  const pontoGuardado = levar({ pontos: [ponto("a")], agentes: [] });
  const guardou = levar(ninguem, pontoGuardado.estado, levar({ pontos: [ponto("a")], agentes: [] }, pontoGuardado.estado, pontoGuardado.postos, { aVista: nenhum }).postos, { aVista: nenhum });
  assert.equal(ver(guardou), "ninguem");
  assert.equal(temNovidade(deveriaTer(ninguem), guardou.postos, [], nenhum), false, "uma vez só");
  const achou = dados(agente("x", "u1", "Item.a:1"), agente("y", "u2"));
  assert.equal(ver(levar(achou, guardou.estado, guardou.postos, { aVista: nenhum })), "ninguem", "sem o mestre confirmar o ponto, nada");
  const confirmou = levar(achou, guardou.estado, guardou.postos);
  assert.deepEqual(ver(confirmou), ["u1"]);
  assert.equal(confirmou.estado.evidencias[fita].assina, "Agente x");
  assert.equal(confirmou.estado.evidencias[fita].autor, "u1");
  assert.equal(Object.values(confirmou.estado.evidencias).filter((e) => e.som).length, 1, "a mesma fita, não outra");
  // Encerrar limpa as fichas: o papel fica com quem o tinha.
  assert.equal(temNovidade(deveriaTer(ninguem), confirmou.postos), false);
  assert.deepEqual(ver(levar(ninguem, confirmou.estado, confirmou.postos)), ["u1"]);
  // O mestre mostrou a todos à mão: outra pessoa descobrir não estreita.
  const mostrou = { ...confirmou.estado, evidencias: { ...confirmou.estado.evidencias, [fita]: { ...confirmou.estado.evidencias[fita], ver: "todos" } } };
  assert.equal(ver(levar(dados(agente("x", "u1", "Item.a:1"), agente("y", "u2", "Item.a:1")), mostrou, confirmou.postos)), "todos");
});

test("toca-fitas: só o mestre escolhe o áudio, e o tempo se lê como num aparelho", () => {
  const estado = { nome: "x", aberta: true, evidencias: {}, fios: {}, tracos: {}, livro: {} };
  const pedido = { col: "evidencias", id: "fita1", dados: { tipo: "fita", titulo: "Recado", som: "https://longe.example/a.mp3" } };
  assert.equal(sanearMudanca(pedido, estado, { mestre: false, usuario: "u1" }).dados.som, undefined, "jogador não aponta a mesa dos outros para um endereço");
  assert.equal(sanearMudanca(pedido, estado, { mestre: true, usuario: "gm" }).dados.som, "https://longe.example/a.mp3");
  assert.equal(relogioDaFita(7.9, 83), "0:07 / 1:23");
  assert.equal(relogioDaFita(90, 83), "1:23 / 1:23");
  assert.equal(relogioDaFita(0), "0:00");
  assert.equal(relogioDaFita(undefined, NaN), "0:00");
  // Recado baixo sobe até onde não estoura; música alta fica como está; silêncio e gravação quase muda não viram chiado.
  assert.equal(ganhoDaFita({ pico: 0.24, media: 0.019 }).toFixed(2), "3.75");
  assert.equal(ganhoDaFita({ pico: 0.95, media: 0.2 }), 1);
  assert.equal(ganhoDaFita({ pico: 0.01, media: 0.001 }), 4);
  assert.equal(ganhoDaFita({ pico: 0, media: 0 }), 1);
  // No volume máximo, com o ganho junto, nada passa de 1.
  assert.ok(volumeDaFita(100) * ganhoDaFita({ pico: 0.24, media: 0.019 }) * 0.24 <= 0.9 + 1e-9);
  assert.deepEqual([volumeDaFita(0), volumeDaFita(100), volumeDaFita(250), volumeDaFita("x")], [0, 1, 1, 0]);
});

test("cena fora de jogo ou ponto sem a confirmação do mestre: nada entra, e o que já estava some", () => {
  const dados = { pontos: [ponto("a", [info("1", { aberta: true })]), ponto("b")], agentes: [] };
  const soA = (id) => pontoDoPapel(id) === "a";
  const nenhum = () => false;
  assert.deepEqual(Object.keys(levar(dados, undefined, undefined, { aVista: nenhum }).estado.evidencias), []);
  assert.equal(temNovidade(deveriaTer(dados), new Map(), [], nenhum), false, "nada a fazer enquanto o mestre não confirma");
  const um = levar(dados, undefined, undefined, { aVista: soA });
  assert.deepEqual(Object.keys(um.estado.evidencias).sort(), [idDaPista("a", "1"), idDoPonto("a")].sort());
  // Saiu de jogo: ninguém vê, e uma segunda passada não mexe em mais nada.
  assert.equal(temNovidade(deveriaTer(dados), um.postos, [], nenhum), true);
  const fora = levar(dados, um.estado, um.postos, { aVista: nenhum });
  assert.ok(Object.values(fora.estado.evidencias).every((e) => e.ver === "ninguem"));
  assert.equal(temNovidade(deveriaTer(dados), fora.postos, [], nenhum), false);
  const volta = levar(dados, fora.estado, fora.postos, { aVista: soA });
  assert.ok(Object.values(volta.estado.evidencias).every((e) => e.ver === "todos"));
  assert.equal(temNovidade(deveriaTer(dados), volta.postos, [], soA), false);
});

test("de volta ao jogo, cada papel volta para quem o via: o do agente, o escondido à mão e o da cena encerrada", () => {
  const p = [ponto("a", [info("1"), info("2", { aberta: true })])];
  const um = levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1")] });
  const aMao = { ...um.estado, evidencias: { ...um.estado.evidencias, [idDoPonto("a")]: { ...um.estado.evidencias[idDoPonto("a")], ver: "ninguem" } } };
  // Encerrar limpa as fichas: a pista não está mais na lista, mas o papel dela também tem de sumir.
  const encerrada = { pontos: p, agentes: [agente("x", "u1")] };
  const fora = levar(encerrada, aMao, um.postos, { aVista: () => false });
  assert.ok(Object.values(fora.estado.evidencias).every((e) => e.ver === "ninguem"));
  const { evidencias } = levar(encerrada, fora.estado, fora.postos).estado;
  assert.deepEqual(evidencias[idDaPista("a", "1")].ver, ["u1"]);
  assert.equal(evidencias[idDaPista("a", "2")].ver, "todos");
  assert.equal(evidencias[idDoPonto("a")].ver, "ninguem", "o mestre tinha escondido: continua escondido");
});
