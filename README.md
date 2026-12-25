# Firmos Atlas

Sistema de gestão empresarial **white label** do ecossistema Firmos Tech. O primeiro setor atendido é o de **serraria com fábrica de portas e janelas**: compra de madeira, estoque de matéria-prima, ficha técnica, produção (kanban), estoque de acabados, vendas, entregas, instalações, financeiro e relatórios gerenciais.

Cada cliente (tenant) tem sua própria marca: nome, logo, cores, domínio e módulos ativos. Os dados de cada empresa ficam isolados no mesmo banco.

---

## Sumário

1. [Stack](#stack)
2. [Rodando localmente (Fedora)](#rodando-localmente-fedora)
3. [Credenciais de demonstração](#credenciais-de-demonstração)
4. [Cadastro self-service e nichos](#cadastro-self-service-e-nichos)
5. [Scripts](#scripts)
6. [Estrutura de pastas](#estrutura-de-pastas)
7. [Núcleo × setor](#núcleo--setor)
8. [Criando um novo cliente (tenant)](#criando-um-novo-cliente-tenant)
9. [Criando um novo setor](#criando-um-novo-setor)
10. [Segurança e regras de acesso](#segurança-e-regras-de-acesso)
11. [Testes](#testes)
12. [Deploy](#deploy)
13. [Decisões tomadas](#decisões-tomadas)
14. [O que é simulado](#o-que-é-simulado)

---

## Stack

| Camada | Tecnologias |
|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind, shadcn/Radix, React Router, TanStack Query e Table, react-hook-form + zod, Recharts, lucide, date-fns (pt-BR), sonner |
| Backend | Fastify 5, Prisma 6, zod, JWT (access token de 15 min + refresh token em cookie httpOnly), bcrypt |
| Banco | PostgreSQL 17 |
| Monorepo | pnpm workspaces: `apps/web`, `apps/api`, `packages/shared`, `packages/verticals` |
| Testes | Vitest (API, contra um banco `_test` real) |

Toda a interface, as mensagens de erro e os formatos (moeda, data, CPF/CNPJ) estão em **pt-BR**.

## Rodando localmente (Fedora)

Pré-requisitos: Node 20+ (testado com 22), pnpm (via `corepack enable`) e Docker **ou** Podman.

```bash
sudo dnf install -y nodejs podman      # ou docker + docker-compose
corepack enable                        # habilita o pnpm na versão do package.json

git clone https://github.com/Gomesmatheus93/firmos-atlas.git
cd firmos-atlas
pnpm install
```

**Banco de dados.** Com Docker:

```bash
docker compose up -d db
```

Com Podman, sem compose:

```bash
podman run -d --name firmus-atlas-db \
  -e POSTGRES_USER=atlas -e POSTGRES_PASSWORD=atlas -e POSTGRES_DB=firmus_atlas \
  -p 127.0.0.1:54340:5432 -v firmus-atlas-pg:/var/lib/postgresql/data postgres:17-alpine

# banco separado para os testes automatizados
podman exec firmus-atlas-db psql -U atlas -c "CREATE DATABASE firmus_atlas_test"
```

Após reiniciar o computador, suba de novo com `podman start firmus-atlas-db`.

**Configuração, migrações e dados de demonstração:**

```bash
cp apps/api/.env.example apps/api/.env       # ajuste JWT_SECRET
pnpm --filter @atlas/api db:deploy           # cria as tabelas
pnpm db:seed                                 # 2 empresas com 12 meses de operação
pnpm dev                                     # API em :3333 e web em :5173
```

Acesse `http://localhost:5173/login` (entrar) ou `http://localhost:5173/cadastro` (criar uma empresa nova escolhendo o nicho).

> O seed **apaga e recria** as duas empresas de demonstração. Não rode em produção.

## Credenciais de demonstração

| Empresa | URL | Usuário | Senha |
|---|---|---|---|
| Serraria São José, com a marca **Firmos Atlas** (logo e azul Firmos) | `/login` | `admin@serraria.com` | `admin123` |
| Verde Vale (marca verde: exemplo de white label) | `/login` | `admin@serraria.com` | `admin123` |

Como `admin@serraria.com` existe nas duas empresas, o login pergunta qual abrir.

### Demonstração de perfumaria

Para apresentar o sistema a quem revende perfumes, há uma empresa de demonstração pronta, com perfumes, estoque (entradas, vendas, avaria e brinde), clientes e vendas à vista e no fiado, algumas em atraso:

```bash
pnpm --filter @atlas/api demo:perfumaria
# opcional: --email outro@exemplo.com --senha "outra-senha" --empresa "Nome da loja"
```

Login: `perfumaria@demo.com` / `perfume123` (empresa "Essência Perfumaria"). O comando **não apaga nada**: só cria a empresa de demonstração e, se ela já existir, avisa e sai. Pode rodar no servidor (console do container, pasta `/app/apps/api`: `pnpm demo:perfumaria`). Os telefones dos clientes usam o DDD 00, que não existe, para o botão "Cobrar" não abrir conversa com ninguém real; para mostrar a mensagem, troque o WhatsApp de um cliente pelo seu número.

Cada empresa também tem um usuário por perfil, com senha `demo123`:

| Perfil | Serraria São José | Verde Vale |
|---|---|---|
| Gerente | `gerente@serraria.com` | `gerente@verdevale.com` |
| Produção | `producao@serraria.com` | `producao@verdevale.com` |
| Vendedor | `vendedor@serraria.com` | `vendedor@verdevale.com` |
| Financeiro | `financeiro@serraria.com` | `financeiro@verdevale.com` |

O mesmo e-mail pode existir em empresas diferentes. O login é só e-mail e senha:

- se a senha confere em **uma** empresa, entra direto;
- se confere em **mais de uma**, a tela mostra a lista para escolher (a API responde `409 ESCOLHER_EMPRESA`);
- num domínio próprio do cliente, ou com `?empresa=<slug>` na URL, o login fica restrito àquela empresa e já mostra a marca dela.

## Cadastro self-service e nichos

Em `/cadastro` qualquer pessoa cria a própria empresa em dois passos:

1. **Escolhe o nicho**, agrupado em Indústria sob encomenda, Comércio, Prestação de serviços e Alimentos.
2. **Informa empresa, nome, e-mail e senha.** A empresa nasce com a marca Firmos (azul `#2563EB`), os módulos, rótulos, categorias e materiais sugeridos do nicho, e a pessoa entra como administradora.

| Nicho | Grupo | O que muda |
|---|---|---|
| Serraria e esquadrias de madeira | Indústria | madeira em m³ com dimensões, produção, entrega e instalação |
| Marcenaria e móveis planejados | Indústria | chapas e ferragens; instalação vira "Montagem" |
| Serralheria | Indústria | perfis e chapas, produção e instalação |
| Vidraçaria | Indústria | vidro em m², perfis de alumínio, instalação |
| Comércio e loja | Comércio | sem produção e sem estoque de matéria-prima; compra de mercadoria para revenda |
| Perfumaria e cosméticos | Comércio | revenda de perfumes: frasco/ml/kit, categorias de perfume, "Crediário (fiado)" nas formas de pagamento, "Financeiro e cobranças" |
| Prestação de serviços | Serviços | sem produção/estoque de MP/entregas; "Ordens de serviço"; itens de serviço |
| Alimentos | Alimentos | ingredientes em kg e embalagens; produção, sem instalação |

Recursos do núcleo que os nichos usam:

- **Mercadoria para revenda:** a compra pode ter item de material (estoque de matéria-prima) **ou** de produto (estoque de acabados, com custo médio de compra). Ao receber, os pedidos que aguardavam aquele produto são reservados automaticamente, por ordem de aprovação.
- **Produto de serviço** (`isService`): não tem estoque nem ficha técnica, não gera ordem de produção e conta como entregue na entrega do pedido.
- **Sem módulo de produção:** a aprovação do pedido só reserva o que há em estoque; o restante aguarda compra.
- **Cobranças** (Financeiro → Cobranças): quem está devendo, agrupado por cliente, com valor em atraso e há quantos dias, o que vence hoje e nos próximos 7 dias. Cada parcela tem o botão "Receber" (baixa com multa e juros) e cada cliente o botão "Cobrar", que abre o WhatsApp com a mensagem pronta.
- **Relatórios** aparecem conforme os módulos ligados e o nicho (ex.: custo médio por m³ só para nichos com material medido em m³).

Tudo continua ajustável em **Configurações**: módulos, cores, logo e nome do sistema (white label).

## Scripts

| Comando | O que faz |
|---|---|
| `pnpm dev` | API (tsx watch) + web (Vite) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript em todo o monorepo |
| `pnpm test` | Testes da API (aplica migrações no banco `_test` e roda o Vitest) |
| `pnpm build` | Build de produção da API (tsup) e do web (Vite) |
| `pnpm db:seed` | Recria as empresas de demonstração |
| `pnpm --filter @atlas/api db:deploy` | Aplica migrações pendentes (não apaga dados) |
| `pnpm db:migrate` | Cria uma nova migração em desenvolvimento (`prisma migrate dev`) |
| `pnpm tenant:create …` | Cria um novo cliente (veja abaixo) |

## Estrutura de pastas

```
apps/
  api/                    Fastify + Prisma
    prisma/               schema, migrações e seed (seed*.ts usam os serviços reais)
    scripts/              create-tenant.ts
    src/
      routes/             uma rota por módulo (validação zod + guard de permissão)
      services/           regras de negócio (compras, produção, vendas, financeiro…)
      lib/                sequências, auditoria, datas, validação de referências
      db.ts               cliente Prisma com isolamento por tenant
      context.ts          autenticação, guard(recurso, acesso)
    test/                 testes de integração (Vitest)
  web/                    React + Vite
    src/
      pages/<módulo>/     telas de cada módulo
      components/         design system (ui/), tabelas, gráficos, layout
      lib/                api, auth, tema white label, navegação
packages/
  shared/                 contratos comuns: schemas zod, permissões, status, formatação
  verticals/              definição dos nichos (src/<nicho>.ts): vocabulário, listas, etapas, módulos
docker-compose.yml        banco (sempre) + api/web (profile "full")
```

## Núcleo × setor

O **núcleo** (`apps/*` e `packages/shared`) é genérico: compras, estoque, ficha técnica, produção, vendas, serviços de campo, financeiro, relatórios, usuários, auditoria e white label. Nada no núcleo conhece termos como "madeira" ou "porta".

O **setor/nicho** (`packages/verticals/src/<id>.ts`) implementa o contrato `VerticalDefinition` (`packages/shared/src/vertical.ts`):

- **rótulos** dos módulos e das entidades (ex.: "Compras de madeira", "Portas e janelas");
- **tipos e formas de material** (madeira em m³ com dimensões; insumo em unidades);
- categorias e acabamentos de produto;
- **etapas de produção** do kanban (corte, aparelhamento, montagem, acabamento…);
- **checklist de instalação**;
- **módulos ativos** por padrão;
- formas de pagamento, categorias financeiras e materiais sugeridos.

Um tenant aponta para um setor (`Tenant.vertical`). A API lê o setor em `src/verticals.ts` e o envia ao frontend junto com a configuração da empresa.

## Criando um novo cliente (tenant)

```bash
pnpm tenant:create --slug madeireira-x --empresa "Madeireira X Ltda" \
  --nome "X Gestão" --cor "#1e3a8a" --destaque "#f59e0b" \
  --admin-email admin@x.com.br --admin-senha "troque123" \
  [--dominio gestao.x.com.br] [--setor serraria] [--admin-nome "Fulano"]
```

O script cria a empresa com:

- a marca informada;
- módulos e preferências padrão do setor;
- o usuário administrador;
- as categorias financeiras;
- duas contas financeiras: "Caixa da loja" e "Conta corrente";
- os materiais sugeridos do setor.

O resto (logo, dados fiscais, numeração de documentos, juros e multa, módulos) é ajustado pelo próprio cliente em **Configurações**.

**Acesso:**

- **Com domínio próprio:** a empresa é reconhecida pelo domínio de acesso. Aponte o DNS para o servidor e informe o domínio no `--dominio`.
- **Sem domínio próprio:** use `?empresa=<slug>` na URL de login.

## Criando um novo setor

1. Copie um nicho parecido em `packages/verticals/src/` (ex.: `comercio.ts`) para `<novo>.ts`.
2. Preencha o `VerticalDefinition`: grupo, descrição, exemplos, ícone (nome do lucide), rótulos, tipos de material, módulos e padrões do pedido. O TypeScript aponta o que falta.
3. Inclua-o na lista `VERTICALS` de `packages/verticals/src/index.ts`. Ele passa a aparecer no `/cadastro` automaticamente.
4. Para criar clientes pela linha de comando: `pnpm tenant:create --setor <novo>`.

Se o setor precisar de uma regra que o núcleo não tem, implemente-a no núcleo de forma genérica, controlada por uma opção do contrato. Não crie um `if (setor === …)`.

## Segurança e regras de acesso

**Isolamento por empresa:**

- `forTenant(tenantId)` (`apps/api/src/db.ts`) injeta o `tenantId` em todo WHERE e em toda criação.
- Além disso, `assertRefs()` (`src/lib/refs.ts`) confere que todo ID recebido do cliente pertence à mesma empresa antes de gravar. Exemplos: fornecedor, material, cliente, conta, funcionário.
- Recursos de outra empresa respondem **404**.

**Perfis:** Administrador, Gerente, Produção, Vendedor e Financeiro.

- A matriz única de permissões fica em `packages/shared/src/permissions.ts`.
- Ela é aplicada no back pelo `guard(recurso, acesso)` e no front, que esconde menus, telas e botões.
- Módulos desativados para a empresa também são bloqueados na API.

**Autenticação:**

- O token de acesso dura 15 minutos.
- O refresh token é rotativo, em cookie httpOnly.
- O login aceita no máximo 10 tentativas por minuto.

**Auditoria:** toda criação, alteração, mudança de status e exclusão fica registrada com usuário e data (Configurações → Auditoria).

**Padrão de erros da API:**

- formato `{ error: { code, message, details } }`;
- códigos: `VALIDACAO` (400), `REGRA_DE_NEGOCIO` (422), `CONFLITO` / `CONFLITO_AGENDA` (409), `NAO_ENCONTRADO` (404).

## Testes

```bash
pnpm test
```

Os testes de integração (`apps/api/test`) sobem a API em memória (`app.inject`) e usam o banco real definido em `apps/api/.env.test`. Por segurança, eles **só rodam se o nome do banco terminar em `_test`** e o esvaziam no início de cada arquivo.

| Arquivo | Cobre |
|---|---|
| `purchasing-production.test.ts` | recebimento de compra, custo médio ponderado com frete rateado, contas a pagar, bloqueio de recebimento duplo, bloqueio de OP sem material, baixa da ficha técnica, entrada de acabados |
| `sales-finance.test.ts` | totais do pedido, reserva de estoque, OPs do que falta, parcelas que somam o total, entrega e instalação, cancelamento que desfaz tudo, baixa parcial e total com juros, multa e desconto, estorno, rejeição de pagamento a maior |
| `security.test.ts` | isolamento entre empresas (leitura, alteração e referência cruzada), permissões por perfil, 401 sem token |

## Deploy

### Easypanel / Coolify / qualquer painel com Dockerfile (recomendado)

O `Dockerfile` da **raiz** gera uma imagem única com a API e o site: a API também entrega as telas. Basta um serviço de App e um PostgreSQL.

1. Crie um serviço **Postgres** no painel e copie a URL de conexão interna.
2. Crie um serviço **App** apontando para este repositório (branch `master`), com build por **Dockerfile** e caminho `Dockerfile` (o da raiz).
3. Em **Ambiente**, defina:

   | Variável | Exemplo |
   |---|---|
   | `DATABASE_URL` | `postgresql://usuario:senha@host-do-postgres:5432/banco?schema=public` |
   | `JWT_SECRET` | um texto longo e aleatório (ex.: `openssl rand -hex 32`) |
   | `PUBLIC_URL` | `https://seu-dominio.com.br` |
   | `WEB_ORIGIN` | `https://seu-dominio.com.br` |

4. Em **Domínios**, aponte o domínio para a **porta 80** do container e ative o HTTPS. O cookie de sessão é `secure` em produção, então use HTTPS: por `http://` o login funciona, mas a sessão não sobrevive a um recarregamento da página.
5. Em **Montagens/Volumes**, monte um volume em `/app/apps/api/uploads` para não perder logos e fotos a cada deploy.
6. Faça o deploy. Na subida, o container aplica as migrações (`prisma migrate deploy`, que não apaga dados) e começa a responder.

O banco começa vazio: crie a primeira empresa em `https://seu-dominio/cadastro`. Para carregar os dados de demonstração, rode `pnpm db:seed` no console do container. **Atenção:** o seed apaga tudo antes de recriar as empresas de exemplo.

### Docker Compose (servidor único)

```bash
# .env na raiz do projeto (lido pelo docker compose)
cat > .env <<'CONF'
JWT_SECRET=troque-por-um-valor-longo-e-aleatorio
POSTGRES_PASSWORD=troque-por-uma-senha-forte
WEB_ORIGIN=https://gestao.suaempresa.com.br
CONF
docker compose --profile full up -d --build
```

- **`db`:** PostgreSQL com volume persistente.
- **`api`:** aplica as migrações pendentes ao iniciar (`prisma migrate deploy`, que nunca apaga dados) e sobe na porta 3333 da rede interna.
- **`web`:** nginx servindo o build do Vite em `:8080`, com proxy de `/api` e `/uploads` para a API. O endereço da API pode ser trocado pela variável `API_UPSTREAM`.
- **Uploads** (logos e fotos) ficam no volume `uploads`.
- Coloque um proxy com HTTPS na frente (Caddy, Traefik ou nginx com Let's Encrypt).

Depois de subir, crie o primeiro cliente:

```bash
docker compose exec api pnpm tenant:create --slug cliente --empresa "Cliente Ltda" \
  --admin-email admin@cliente.com.br --admin-senha "troque123" --dominio gestao.cliente.com.br
```

### Imagens individuais

```bash
docker build -f apps/api/Dockerfile -t firmos-atlas-api .
docker build -f apps/web/Dockerfile -t firmos-atlas-web .
```

Os dois Dockerfiles usam a raiz do monorepo como contexto. Com Podman, os mesmos comandos funcionam trocando `docker` por `podman`.

### Backup

- **Dados de uma empresa:** em Configurações → Backup há uma exportação em JSON.
- **Banco inteiro:** use `pg_dump` no servidor. Agende-o (cron ou systemd timer) e guarde as cópias fora da máquina.

## Decisões tomadas

Pontos que o pedido original deixava em aberto e como foram resolvidos:

1. **Imagem de referência do layout:** não foi enviada. O layout segue o padrão descrito no pedido (menu lateral agrupado na ordem pedida, cabeçalho com busca, cartões, tabelas) com design system próprio.
2. **PDF de pedidos e relatórios:** gerado pela impressão do navegador ("Salvar como PDF"), em uma página de impressão com a marca da empresa. Isso evita uma dependência pesada de geração de PDF no servidor, e o resultado é idêntico na tela e no papel.
3. **E-mail:** o envio é **simulado** (veja abaixo).
4. **Status `PENDENTE`** em entregas e instalações: foi acrescentado para representar o serviço criado na aprovação do pedido, mas ainda sem data.
5. **SKU por variante:** cada combinação de modelo, medida e madeira é um produto com o seu SKU. Itens **sob medida** usam um produto "custom" com altura e largura no item do pedido, e o consumo da ficha técnica é escalonado pela área.
6. **Financeiro unificado:** contas a pagar e a receber são uma tabela só (`FinancialTitle`, com tipo `PAGAR`/`RECEBER`) com baixas parciais (`Payment`). "Vencido" é derivado (título aberto com vencimento no passado), não um status gravado.
7. **Material genérico:** madeira e insumos (ferragens, vidro, verniz) ficam no mesmo cadastro, diferenciados pelo tipo. A madeira tem forma e dimensões, e o saldo é controlado por dimensão.
8. **Cancelamento de OP:** a matéria-prima já consumida **não volta** ao estoque (já foi cortada). Para o que sobrar, há o ajuste manual de estoque.
9. **Base do faturamento:** pedidos aprovados e não cancelados, pela **data de emissão** do pedido. É a mesma base no dashboard e nos relatórios.
10. **DRE simplificada (regime de competência gerencial):** compras de madeira não entram como despesa. Elas viram estoque e entram no resultado como CMV quando o produto é vendido, pelo custo registrado em cada item no momento da venda. As despesas entram pelo vencimento. Não substitui a contabilidade oficial.
11. **Caixa:** não há controle de abertura e fechamento de caixa nem de sangria. Recebimentos em dinheiro entram na conta "Caixa da loja".
12. **Seed:** gerado pelos **serviços reais** (as mesmas regras da API), não por inserts diretos. Para fechar a conta do estoque, ele cria compras automáticas com a observação "Reposição para atender pedido". Também gera orçamentos recusados ou vencidos, para a taxa de conversão ser realista. Datas nunca ficam no futuro.
13. **Alertas:** são calculados na hora a partir do estado atual (estoque mínimo, OPs atrasadas, contas vencidas, serviços sem agenda), sem tabela própria de notificações.

## O que é simulado

- **E-mail de boas-vindas no cadastro:** não é enviado (não há provedor de e-mail).
- **"Esqueci minha senha":** o link de redefinição é **escrito no log da API** (console), não enviado por e-mail. Para enviar de verdade, implemente um provedor SMTP ou de API de e-mail no ponto marcado em `apps/api/src/routes/auth.ts`.
- **"Cobrar" pelo WhatsApp:** abre o WhatsApp Web ou o app com a mensagem pronta (`wa.me`). Não existe integração com a API oficial do WhatsApp.
- **Upload de arquivos:** é real, mas grava no disco do servidor (`apps/api/uploads`), não em um storage em nuvem.

Todo o resto (estoques, custos, produção, financeiro, relatórios) é calculado a partir dos dados reais do banco.
