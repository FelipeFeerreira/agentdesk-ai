# Revisão de slop e qualidade — 11/12/2026

Base: branch `demo/mercadinho-2026-12` (árvore limpa). Branch de trabalho: `chore/deslop-2026-12-11`.
Critério: skills `deslop-de-codigo` (01-deslop) e `revisao-ternonuclear-de-codigo` (02-thermo-nuclear-review), mais a seção "Anti-slop" do AGENTS.md.
Regra desta rodada: só mudança sem efeito de comportamento. Nada de refactor grande, renomear API, nem mexer em regra de negócio.

## Varredura (comandos e contagens observadas)

- `as any`, `: any`, `<any>` em `src/`: **0** ocorrências.
- `catch` em `src/`: ~25 blocos lidos. Os que engolem erro (`usage.ts`, `audit.ts`) têm comentário explicando a decisão (registro não pode derrubar a resposta ao cliente). Os demais repassam ou convertem o erro. Nenhum `catch` vazio.
- Comentários de linha em `src/` (`^\s*//`): 204. Nenhum repete o código (grep por `// Create/Get/Set/...`: 0).
- `console.log`/`debug` em `src/` fora de teste: 0.
- `lint` sem saída (0 erros, 0 avisos).
- Casts `as` em `src/`: muitos. A maioria é `as` sobre `unknown` vindo de JSON ou do provedor, o que é aceitável.

## Corrigido (commit em `chore/deslop-2026-12-11`)

1. **Regra duplicada** em `src/lib/ai/tools/index.ts`: as regex de "necessidade do cliente" e de "sem orçamento" estavam escritas duas vezes (em `scoreLead` e em `leadScoreBreakdown`). Viraram as constantes `NEED_PATTERN` e `NO_BUDGET_PATTERN`. Comportamento idêntico: as regex não têm flag `g`, então `.test` não tem estado.
2. **Comentário histórico** em `get_refund`/`refund_order` (mesmo arquivo): "Previously only the running total was returned…" virou "Amount of this call only; totalRefundedCents below is the running total." Só texto.

Testes: `src/lib/ai/lead.test.ts` cobre `scoreLead` e `leadScoreBreakdown`; passou em todas as rodadas.

## Encontrado e NÃO corrigido

1. **Checagem do limite de aprovação de reembolso fora da transação** (`tools/index.ts`, `refund_order`). `projectedCents = order.refundedCents + amountCents` usa o valor lido antes de `prisma.$transaction`. Dois reembolsos concorrentes podem passar pelo limite juntos. `applyRefund` tem controle otimista (`updateMany` com `refundedCents` antigo), então não há dupla gravação, mas o teste de limite pode ser burlado. Não corrigi porque é regra de aprovação e pede teste de concorrência. **Prioridade alta.**
2. **Zod não chega ao `execute`** (`src/lib/ai/agent.ts`, `runTool`). A função valida com `safeParse`, mas passa `rawArgs` (não `parsed.data`) para `tool.execute`. Logo, `trim()`, `.default("MEDIUM")` e outros transforms do schema não são aplicados. Por isso os tools fazem casts manuais `args as {...}`. Corrigir muda o que o tool recebe (ex.: prioridade padrão do ticket), então não entrou. **Prioridade alta, afeta contrato.**
3. **`leadScoreBreakdown` mente no tipo**. Retorna `Record<string, number>`, mas `a.problem && ...` pode devolver `""` (string). `scoreLead` e `leadScoreBreakdown` também repetem a mesma lógica em paralelo. Juntar as duas (`scoreLead` = soma do breakdown) seria o "code judo", mas exige tipar o breakdown direito e muda o valor exposto na tool. Fica para depois.

Não corrigidos por razão:
- `(a.companySize as number)` em `leadScoreBreakdown`: cast sobre `Record<string, unknown>`, cabe no ponto 2.
- `lead[key as keyof Lead]` em `ai/lead.ts`: cast pequeno, sem efeito prático.
- `@deprecated refundedCents` na resposta de refund: é contrato para consumidores existentes. Não se remove.

## Para depois

- Tipar `execute` com `z.infer` do schema (depende do ponto 2) e tirar os 7 casts `args as {...}`.
- Unir `scoreLead` e `leadScoreBreakdown` numa só fonte (depende do ponto 3).
- Teste de concorrência para o limite de reembolso (depende do ponto 1).
- `src/lib/seed/seed-ids.test.ts` roda o seed real com `execFileSync` e levou ~113 s numa rodada. Isso bloqueia o worker do Vitest e causou o timeout intermitente abaixo. Vale trocar por execução assíncrona ou isolar o arquivo.

## Verificação

- `npm run typecheck`: exit 0.
- `npm run lint`: exit 0.
- `npm run build`: exit 0.
- `npm run test`: **intermitente**. Com a mudança, 3 rodadas: 2 com `Errors 1 error` (`[vitest-worker]: Timeout calling "onTaskUpdate"`) e 1 limpa; em todas, 29/29 arquivos e 161/161 testes passaram. Uma rodada no HEAD sem a mudança passou limpa. Amostra pequena, então não dá para afirmar causa. O timeout é de RPC do worker, não asserção. A hipótese mais provável é o `seed-ids.test.ts` (ponto acima), que não importa `tools`.
