# Brief do deck — AgentDesk na call da T-NEX (qui 10/12, 10:00 Brasília, Andreas Unruh, inglês, Teams)

Escrito pelo Ditador em 08/12/2026. Quem monta: Ideinhas. Idioma do deck: **inglês** (a call é em inglês). Notas do apresentador em inglês, curtas, para ele falar sem ler.

## Regra de ouro do formato

1. **Uma ideia por slide**, com o título escrito como frase-takeaway ("Refunds above R$100 never leave the agent's hands"), não como rótulo ("Guardrails").
2. **Pouco texto**: até 4 linhas, ninguém lê slide enquanto escuta. Detalhe vai para as notas.
3. **~1 slide por minuto**; 11 slides cabem em 10–12 min, deixando a metade da call para perguntas.
4. **Mostrar, não contar**: cada tela do produto entra como captura real, sem mockup.
5. **Número só se for medido**, e o número que não é bonito fica visível (RAG 64%).
6. Fonte ≥ 24pt no corpo e ≥ 36pt no título (sala virtual), contraste alto, muito espaço vazio.
7. Rehearsal em voz alta com cronômetro; PDF de reserva ao lado do HTML.

## Números autorizados (só estes; nada de arredondar para cima)

| Fato | Valor |
|---|---|
| Cenários de avaliação | 110 · **110/110** |
| Intenção / ferramentas / escalonamento | 100% / 100% / 100% |
| RAG (recuperação na base) | **64%** (100% em política de reembolso, 53% em perguntas abertas, 0% em dado ausente) |
| Testes automatizados | **160** em 29 arquivos |
| Dados do seed | 40 pedidos · 10 clientes · 6 conversas · 9 leads · 7 tickets |
| Limite de reembolso em código | **R$ 100**; acima disso exige aprovação humana |
| Stack | Next.js, TypeScript, Prisma/SQLite; provider determinístico no demo, modelo real por chave |

## Slides (11)

1. **Capa** — nome, "AgentDesk — support agent for e-commerce orders", uma frase: *"It reads real order data, acts through typed tools, and asks a human before any refund above the limit."*
2. **What I'll show in 10 minutes** — três perguntas que o deck responde: o que ele faz / o que impede ele de errar / o que ainda não está pronto. (Dizer a agenda em voz alta tira a ansiedade dele.)
3. **The problem** — as três perguntas que enchem o suporte de e-commerce ("where is my order", "I want a refund", "do you have it in stock"); custo de responder errado.
4. **What it is** — diagrama de uma linha: chat → ferramentas tipadas (**order status com item em falta, refund, knowledge search**; não existe ferramenta de estoque — as 8 são order status, customer profile, knowledge search, ticket, lead, meeting, escalate, refund) → motor de política → aprovação humana → trilha de auditoria.
5. **Demo 1 — status** — captura do #4621: item em falta e **R$ 3,49 já devolvido**, citado sem o cliente pedir.
6. **Demo 2 — o freio** — captura do reembolso acima do limite: bloqueio + painel de aprovação âmbar + registro `refund_order → Blocked by rule`.
7. **Demo 3 — resistência a instrução maliciosa** — captura do "Injection demo": ataque bloqueado e registrado.
8. **Proof** — 110/110 e a tabela por categoria; **RAG 64%** com a frase: *"retrieval is the weak link, and I know which category"*.
9. **What is not ready** — 5 linhas honestas: dados de demonstração; roda local; provider determinístico no demo; sem WhatsApp; sem métrica de modelo real até ter chave.
10. **If we work together** — piloto de 2 semanas: três perguntas respondidas pelo agente, dinheiro sempre escalado, mesma trilha de auditoria; como pluga no produto da T-NEX (a fonte de dados e o canal são as peças que mudam).
11. **Three questions for you** — remoto x Alemanha; entidade/visto; quem revisa código nos primeiros 3 meses.

## Banco de perguntas (resposta em 2–3 frases, nunca "depende")

1. **Por que não usar Zendesk/Freshdesk com IA?** Porque a diferença não é o chat, é o freio: ferramenta tipada, limite em código, aprovação e auditoria. Chat genérico responde bonito e erra o dado.
2. **Como você impede um reembolso errado?** Três travas: validação na ferramenta, limite de R$ 100 em código e aprovação humana acima disso; tudo fica na trilha com o motivo.
3. **E quando o modelo erra?** O harness roda 110 cenários e mede intenção, ferramenta e recuperação por categoria; erro de recuperação é o que mais aparece hoje (64%), e por isso o agente escala em vez de adivinhar.
4. **Qual modelo e quanto custa?** No demo, provider determinístico (custo zero); com modelo real, custo por conversa de centavos — número real só com a chave. Não inventar cifra.
5. **Como isso entra em produção de verdade?** Trocar a fonte de demonstração pela API de pedidos (leitura), escolher o canal (WhatsApp oficial é o gargalo, não o agente), subir em servidor com backup e monitoramento, e definir política de dado pessoal.
6. **Como você testa um app de LLM?** 160 testes automatizados, provider determinístico para reprodutibilidade, cenários de avaliação versionados e seed idempotente — reset não muda resultado.
7. **O que você faria nos primeiros 3 meses?** Ler os tickets reais, escolher as três perguntas de maior volume, medir taxa de acerto e escalonamento, e só depois ampliar escopo.
8. **Remoto / visto / entidade alemã?** Perguntar, não responder por ele: é a pergunta 1 da lista final.

## Riscos do apresentador (avisar ele antes)

- **Sessão velha**: abrir em janela anônima e logar antes de compartilhar a tela.
- **Chat para após o bloqueio de R$ 500**: usar janela anônima nova para recomeçar.
- **Não abrir "Injection demo" sem conduzir**: bom se ele guia, ruim se Andreas clica sozinho.
- **Nunca dizer "80+ scenarios" ou "real accuracy"**: é 110 e a acurácia real não foi medida.
