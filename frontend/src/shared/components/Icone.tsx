const desenhos = {
  anterior: { tamanho: 20, traco: 2.5, partes: ['M13 4l-6 6 6 6'] },
  proximo: { tamanho: 20, traco: 2.5, partes: ['M7 4l6 6-6 6'] },
  abrir: { tamanho: 20, traco: 2.5, partes: ['M4 7l6 6 6-6'] },
  recolher: { tamanho: 20, traco: 2.5, partes: ['M4 13l6-6 6 6'] },
  certo: { tamanho: 20, traco: 2.5, partes: ['M4 10.5l4 4 8-9'] },
  alerta: { tamanho: 20, traco: 2, partes: ['M10 3l8 14H2z', 'M10 8v4M10 14.6v.1'] },
  inicio: { tamanho: 24, traco: 2, partes: ['M4 11l8-7 8 7v9H4z'] },
  palpites: { tamanho: 24, traco: 2, partes: ['M4 20l1-4L16 5l3 3L8 19z', 'M13 20h7'] },
  jogos: {
    tamanho: 24,
    traco: 2,
    partes: ['M3 6h18v12H3z', 'M12 6v12', 'M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0'],
  },
  ranking: { tamanho: 24, traco: 2, partes: ['M9 20V5h6v15M3 20v-9h6M15 20v-6h6v6zM3 20h12'] },
  mais: { tamanho: 24, traco: 2, partes: ['M4 7h16M4 12h16M4 17h16'] },
}

export type NomeIcone = keyof typeof desenhos

/** Sempre decorativo: o texto ou o aria-label fica no botão ou link. */
export function Icone({ nome }: { nome: NomeIcone }) {
  const { tamanho, traco, partes } = desenhos[nome]
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox={`0 0 ${tamanho} ${tamanho}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={traco}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {partes.map((parte) => (
        <path key={parte} d={parte} />
      ))}
    </svg>
  )
}
