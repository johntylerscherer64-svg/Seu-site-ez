# SEU SITE.EZ 2.0

Criador de sites em português com uma primeira experiência visual e uma API Node.js.

## O que já existe
- Página inicial responsiva em vermelho e preto.
- Escolha do tipo de projeto, campos de personalização e prévia ao vivo.
- Geração local de um arquivo HTML para download.
- Backend Express com rotas de cadastro, confirmação de e-mail, login, perfil, projetos e IA.Hc.
- Senhas armazenadas com hash bcrypt; códigos de confirmação também são armazenados como hash e expiram em 15 minutos.
- Limites de requisições nas rotas sensíveis.

## Rodar localmente
1. Instale Node.js 20 ou superior.
2. Execute `npm install`.
3. Copie `.env.example` para `.env` e configure os valores.
4. Execute `npm start`.
5. Abra `http://localhost:3000`.

Sem SMTP configurado, o cadastro só funciona em desenvolvimento e o código aparece no terminal. Em produção, configure SMTP.

## Configurações de produção
Configure no painel da hospedagem, nunca no código do navegador:
- `JWT_SECRET`: segredo aleatório forte (32+ caracteres).
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`: serviço de e-mail.
- `OPENAI_API_KEY` e opcionalmente `OPENAI_MODEL`: ativam IA.Hc no servidor.
- `DB_PATH`: caminho do arquivo SQLite, se necessário.

## API
- `GET /api/health`
- `POST /api/auth/register` — `{ "email", "password" }`
- `POST /api/auth/verify` — `{ "email", "code" }`
- `POST /api/auth/resend-code` — `{ "email" }`
- `POST /api/auth/login` — `{ "email", "password" }`
- `GET /api/me` — requer `Authorization: Bearer TOKEN`
- `GET /api/projects` e `POST /api/projects` — requer autenticação
- `POST /api/ai` — requer autenticação e chave de IA no servidor; recebe `{ "prompt" }`

## Publicação
O arquivo `render.yaml` fornece uma configuração inicial para Render. Revise as variáveis e o armazenamento antes de publicar. O SQLite precisa de armazenamento persistente para não perder dados quando a hospedagem reiniciar; em hospedagem com disco efêmero, configure um volume persistente ou migre para um banco gerenciado.

## O que ainda falta
A interface atual ainda não está conectada aos formulários de conta e à IA.Hc; as rotas de backend estão preparadas, mas precisam ser integradas ao frontend. O projeto ainda não está publicado. A configuração de SMTP e da chave de IA depende de credenciais suas, que devem ser inseridas diretamente no painel seguro do provedor — nunca enviadas no chat.
