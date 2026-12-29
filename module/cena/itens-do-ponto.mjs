/**
 * Os itens que um ponto de interesse guarda (nas pistas e atrás dos desafios dele) e os que já
 * foram para uma ficha. Só leitura, sem interface: quem entrega e anota é `itens-pista.mjs`.
 */
const itensDosDesafios = (poi) => (poi.system.desafios ?? []).flatMap((uuid) => fromUuidSync(uuid)?.system?.itens ?? []);

/** Todos os itens que o ponto guarda: nas pistas e atrás dos desafios dele. */
export const itensDoPonto = (poi) => [...new Set([...(poi.system.informacoes ?? []).flatMap((i) => i.itens ?? []), ...itensDosDesafios(poi)])];

/** A lista de entregas com mais esta, ou null se ela já estava lá. Pura. */
export function comEntrega(lista, item, por) {
  const atual = lista.find((e) => e.item === item);
  if (atual?.por.includes(por)) return null;
  return atual ? lista.map((e) => (e === atual ? { ...e, por: [...e.por, por] } : e)) : [...lista, { item, por: [por] }];
}

/**
 * Os itens do ponto que alguém já recebeu, para o Quadro Mental. `pistas`: as linhas que os
 * guardam. `deTodos`: a pista já é do grupo, ou o item veio de um desafio (o card dele é público).
 */
export function itensRecebidos(poi) {
  const dosDesafios = new Set(itensDosDesafios(poi));
  return (poi.system.itensEntregues ?? []).map(({ item, por }) => {
    const doc = fromUuidSync(item);
    const linhas = (poi.system.informacoes ?? []).filter((i) => i.itens?.includes(item));
    return doc && {
      uuid: item, nome: doc.name, img: doc.img, por, pistas: linhas.map((i) => i.id),
      deTodos: dosDesafios.has(item) || linhas.some((i) => i.aberta || i.contadaPor?.length > 0),
    };
  }).filter(Boolean);
}
