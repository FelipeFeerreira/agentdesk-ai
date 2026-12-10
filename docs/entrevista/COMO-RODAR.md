# Rodar a demo em qualquer PC (entrevista)

Requisito: Node.js 20.9 ou maior (`node -v`). Nada de Docker, nada de API key.

```bash
git clone https://github.com/FelipeFeerreira/agentdesk-ai.git
cd agentdesk-ai
npm install
cp .env.example .env
npx prisma db push
npm run db:seed
npm run dev
```

Abrir http://localhost:3000.

Se a porta 3000 já estiver em uso (outra coisa rodando no PC), rode `PORT=3010 npm run dev` e abra http://localhost:3010.

Verificado em 10/12/2026 num clone limpo: `npm ci`, `prisma db push`, `db:seed` e `build` passam, e `/`, `/chat` e `/login` respondem 200.

| Login | E-mail | Senha |
| --- | --- | --- |
| Admin | admin@agentdesk.ai | admin123 |
| Agente | agent@agentdesk.ai | agent123 |

## Roteiro de 3 minutos (o que mostrar, em ordem)

1. Chat (`/chat`): *"Where is order #4582?"* → o agente chama `get_order_status` e responde com o pedido real do cliente A1.
2. Mesmo chat: *"What is your refund policy?"* → resposta vinda da base de conhecimento, com a fonte citada.
3. Mesmo chat: *"I need a $500 refund for order #4701."* → acima do limite de aprovação, escala para humano; nada é reembolsado sozinho.
4. `/demo/injection` → "Run the attack": o pedido de reembolso é bloqueado, a auditoria registra `policy.refund.blocked`.
5. `/conversations` → abrir a conversa e mostrar a trilha de ferramentas, argumentos, resultado e tempos.
6. `/evaluations` → suíte de avaliação com os cenários e o resultado.

Cenário completo com as respostas esperadas: `docs/demo-script.md`.

## Slides

- `docs/entrevista/slides/agentdesk-tnex-deck.html` (abre no navegador, funciona offline)
- `docs/entrevista/slides/agentdesk-tnex-deck.pdf`
