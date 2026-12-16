# SEU SITE.EZ 2.0

Criador de sites e protótipos de aplicativos em português, com interface web e backend Node.js.

## O que está implementado no repositório
- Interface responsiva em vermelho e preto.
- Assistente de criação de sites em três passos, com prévia ao vivo e exportação HTML.
- Criador de protótipos web de aplicativos, com personalização e exportação HTML + JSON.
- Integração da interface com as rotas de cadastro, confirmação por e-mail, login, perfil, projetos e IA.Hc.
- Backend Express com senhas e códigos de confirmação armazenados com hash.
- Limites de requisições nas rotas sensíveis.
- Arquivos internos do servidor e banco SQLite não são publicados pela rota de arquivos estáticos.
- Workflow de GitHub Actions para verificar a sintaxe do servidor e do JavaScript da página.

## Limitações importantes
- O exportador cria protótipos web (HTML) e configuração JSON. **Ainda não compila APK Android, IPA iOS ou executáveis de PC.**
- IA.Hc só responde depois de configurar `OPENAI_API_KEY` na hospedagem.
- Cadastro e confirmação por e-mail em produção exigem credenciais SMTP.
- O banco atual é SQLite. Em hospedagem com disco efêmero, os dados podem ser perdidos em reinicializações ou novas implantações. Configure armazenamento persistente compatível ou migre para banco gerenciado antes de usar com contas reais.
- O repositório, por si só, não comprova que o serviço esteja publicado ou acessível por uma URL pública.

## Rodar localmente
1. Instale Node.js 20 ou superior.
2. Execute `npm install`.
3. Copie `.env.example` para `.env` e configure os valores.
4. Execute `npm start`.
5. Abra `http://localhost:3000`.

Em desenvolvimento, sem SMTP, o código de confirmação aparece no terminal. Isso não acontece em produção.

## Configurações de produção
Configure no painel seguro da hospedagem, nunca no código do navegador ou em commits:
- `JWT_SECRET`: segredo aleatório forte, com pelo menos 32 caracteres.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`: serviço de envio de e-mail.
- `OPENAI_API_KEY` e opcionalmente `OPENAI_MODEL`: ativam IA.Hc.
- `DB_PATH`: caminho do arquivo SQLite, se a hospedagem oferecer armazenamento persistente.

## Publicação no Render
O arquivo `render.yaml` contém uma configuração inicial. Para publicar, é necessário entrar no Render, conectar a conta GitHub, selecionar este repositório e criar o serviço a partir do Blueprint. Depois, adicionar as variáveis SMTP e de IA no painel do serviço e aguardar o deploy. A criação/ligação da conta Render e a inclusão de credenciais privadas exigem ação do proprietário da conta.

**Atenção:** a configuração gratuita do Render não deve ser tratada como armazenamento persistente para SQLite. Não use esta configuração para guardar dados reais de usuários sem resolver a persistência do banco.

## API
- `GET /api/health`
- `POST /api/auth/register` — `{ "email", "password" }`
- `POST /api/auth/verify` — `{ "email", "code" }`
- `POST /api/auth/resend-code` — `{ "email" }`
- `POST /api/auth/login` — `{ "email", "password" }`
- `GET /api/me` — requer `Authorization: Bearer TOKEN`
- `GET /api/projects` e `POST /api/projects` — requer autenticação
- `POST /api/ai` — requer autenticação e chave de IA no servidor; recebe `{ "prompt" }`
