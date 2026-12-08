# VG WEAR — Loja virtual

Projeto inicial de loja de moda masculina, responsivo, com vitrine, carrinho, pedidos via WhatsApp, painel administrativo e integração preparada para Mercado Pago.

## Requisitos
- Node.js 22.13 ou superior.
- Para produção: hospedagem que rode Node.js e ofereça armazenamento persistente.
- Para pagamento online: conta Mercado Pago, credenciais de produção/teste e URL pública HTTPS.

## Rodar localmente
1. Extraia o ZIP.
2. Instale Node.js 22.13+.
3. Copie `.env.example` para `.env` e configure `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `SESSION_SECRET`.
4. No terminal, dentro da pasta, execute `npm start`.
5. Abra `http://localhost:3000`.
6. Painel: `http://localhost:3000/admin`.

O projeto usa apenas módulos nativos do Node.js; não precisa executar `npm install`.

## Configurar WhatsApp
No painel administrativo, preencha o número com código do país e DDD, somente dígitos (exemplo de formato: 5511999999999).

## Mercado Pago
1. Cadastre uma aplicação no portal de desenvolvedores do Mercado Pago.
2. Configure `MP_ACCESS_TOKEN` no ambiente do servidor (nunca no frontend).
3. Configure `BASE_URL` para a URL pública HTTPS.
4. Configure `MP_WEBHOOK_SECRET` conforme a assinatura de webhook disponibilizada no painel do Mercado Pago.
5. Cadastre `https://SEU-DOMINIO/api/webhooks/mercadopago` como URL de notificações de pagamento.
6. Teste em ambiente de teste antes de aceitar pagamentos reais.

O endpoint de criação de preferência fica no servidor. A confirmação final de pagamento deve sempre ser validada no servidor consultando a API do Mercado Pago; não confie em retorno do navegador. A configuração de webhook pode variar conforme a conta e versão da API: valide-a com a documentação atual do Mercado Pago antes do lançamento.

## Importante antes de vender
- Troque a senha padrão imediatamente e configure um `SESSION_SECRET` longo e aleatório.
- Cadastre os produtos reais, preços, estoque, políticas de troca/devolução, privacidade e frete.
- Faça backups regulares da pasta indicada em `DATA_DIR`.
- Configure domínio e HTTPS.
- O banco deste protótipo é um arquivo JSON local: use disco persistente e evite múltiplas instâncias simultâneas. Para operação comercial maior, migre para um banco de dados robusto.
- Revise segurança, LGPD, tributação e regras de consumidor com profissionais adequados.
- A integração do Mercado Pago fica preparada, mas só funciona com credenciais e configuração válidas.
