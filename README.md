# CRM de Leads (fase 1)

Painel com tela inicial de vendas, quadro kanban, etapas configuráveis e ficha do cliente.

- **Início:** meta diária de abordagens, taxa de resposta, valor em negociação, vendido no mês e a fila
  **Fazer agora** (lembretes vencidos, quem respondeu sem próximo passo, quem está há 2+ dias sem
  responder e quem ainda não foi abordado). Lead com lembrete futuro não aparece.
- **Prospecção:** quem ainda não foi abordado, com links e o problema observado, e a importação de listas
  (rode antes o `005_prospeccao.sql`).
- **Funil:** arraste os cartões entre colunas e arraste o fundo para andar pelo quadro.
- **Clientes:** tabela com o tempo que cada um passou em cada etapa, com filtro por etapa, dias e tag
  (rode antes o `006_tags_e_tempo.sql`).
- **Mensagens:** textos prontos com `{saudacao}`, `{empresa}`, `{nome}` e `{cidade}`, que a extensão preenche
  (rode antes o `004_mensagens.sql`).
- **Etapas:** arraste para mudar a ordem e clique na bolinha para trocar a cor (rode antes o `003_cores.sql`).

## Instalar
Precisa do Node.js 20.19+ ou 22.12+.

1. No Supabase, abra **SQL Editor** e rode `supabase/001_crm.sql` (uma vez só).
2. Use um login seu que já exista em **Authentication > Users**, ou crie um novo.
3. Em `supabase/002_liberar_meu_usuario.sql`, coloque o e-mail desse login e rode.
   Rode também `supabase/003_cores.sql`, que permite escolher a cor das etapas,
   `supabase/004_mensagens.sql`, das mensagens prontas, e `supabase/005_prospeccao.sql`,
   dos links de Instagram e Maps, e `supabase/006_tags_e_tempo.sql`, das tags e do tempo por etapa.
4. Copie `.env.example` para `.env` e preencha a URL e a chave **publishable/anon**.
5. No terminal, dentro da pasta: `npm install` e depois `npm run dev`.
6. Abra o endereço que aparecer (normalmente http://localhost:5173).

## Tags e tempo por etapa
As tags são criadas na ficha do cliente (digite e aperte Enter) e entram na busca. Na importação, use
`"tags": ["..."]`.

O tempo é anotado pelo próprio banco a cada mudança de etapa. O que aconteceu antes do
`006_tags_e_tempo.sql` é reconstruído pelas anotações "Movido para: ...", e o período anterior à primeira
mudança de cada lead aparece como "Antes da primeira mudança".

## Atenção
- O projeto Supabase é compartilhado com outro sistema. Só usuários em `crm_members` acessam o CRM.
- Se o outro sistema tiver gatilho na criação de usuários, um usuário novo também passa por ele.
- Nunca coloque a chave `service_role`/`secret` no `.env`.

## Importar leads
Em **Prospecção > Importar lista**, cole o JSON ou escolha o arquivo. Antes de gravar, a tela mostra o que
vai entrar, o que já existe e o que tem problema. Os leads entram na primeira etapa.

O formato está em [`modelo-leads.json`](modelo-leads.json). Só `empresa` é obrigatório.

| Campo | O que é |
|---|---|
| `origem` | de onde veio a lista; fica no histórico de cada lead |
| `empresa`, `contato`, `nicho`, `cidade` | dados do cliente |
| `telefone` | com DDD |
| `site` | site atual, vazio se não tiver |
| `instagram` | `@perfil` ou o link |
| `maps` | link da empresa no Google Maps |
| `problema` | o que está ruim ou faltando |
| `valor` | valor estimado, só o número |
| `observacao` | vai para o histórico |

Repetido é quem tem o mesmo telefone, o mesmo Instagram ou o mesmo nome na mesma cidade.
Guarde as listas reais fora desta pasta: o repositório é público.

## Extensão do WhatsApp Web
1. Com o `.env` preenchido, rode `npm run build:extension`.
2. No Chrome, abra `chrome://extensions` e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `dist-extension`.
4. Recarregue o WhatsApp Web, clique no ícone da extensão e entre com o mesmo login.

Depois de mudar o código ou o `.env`, gere de novo, clique em recarregar na tela de extensões
e aperte F5 no WhatsApp Web.

### Abordar um número
Três caminhos levam à aba **Abordar** do painel lateral:
- selecione o número em qualquer site, clique com o botão direito e escolha **Abordar no WhatsApp**
  (também aparece em links `wa.me`);
- copie o número e aperte **Alt+Shift+W** (troque em `chrome://extensions/shortcuts`);
- abra o painel, vá em **Abordar** e use **Colar**.

Lá você vê se o número já é um lead, escolhe a mensagem e clica em **Abrir conversa**. O WhatsApp abre com o
texto na caixa: confira e aperte Enter. A área de transferência só é lida quando você usa o atalho ou o
**Colar**, e dela só é aproveitado o telefone.

### Conversar sem recarregar o WhatsApp
Com a extensão instalada, o **Conversar** (no painel publicado e no painel lateral) usa a aba do WhatsApp Web
que já está aberta: abre **Nova conversa**, digita o número, entra na conversa e deixa a mensagem na caixa.
Se não conseguir, aparece um aviso com **Abrir recarregando**. Uma conversa com rascunho não é alterada.
Sem a extensão, ou sem aba do WhatsApp aberta, o link abre como antes. O painel precisa estar no mesmo
Chrome da extensão.

### No WhatsApp
- **Mensagens ▾** acima da caixa de texto coloca uma mensagem pronta na conversa aberta. Para leads, as da
  etapa aparecem como botões.
- **Selo** com a etapa ao lado do nome, na lista de conversas. Contorno vermelho = próximo passo atrasado.
- **+ Adicionar lead** no topo da conversa. `▾` adiciona direto numa etapa ou vincula a um lead que já existe.
- Clicando na etapa: mover, marcar lembrete ou abrir a ficha.
- **Selecionar vários** (embaixo da lista de conversas): marque contatos para adicionar de uma vez ou
  mudar de etapa. No painel lateral, a aba Funil também seleciona e move vários.
- **Mensagem enviada automática:** quem está na 1ª etapa em andamento e já recebeu mensagem sua
  passa para a 2ª. Acontece uma vez; se você voltar o lead, ele fica onde você pôs. A conversa
  precisa estar visível na lista ou aberta. A automação não cria leads sozinha.

A extensão lê a página, desenha os selos e, quando você escolhe uma mensagem, escreve na caixa de texto.
Só clica para abrir a conversa que você pediu no **Conversar**, e nunca envia nada. Se o WhatsApp mudar
a página, algo pode parar: use **Copiar diagnóstico** no painel lateral (não inclui nomes, números
nem mensagens) e ajuste `extension/content.js`.

## Publicar no GitHub Pages
O `.github/workflows/deploy.yml` compila e publica o painel a cada envio para a `main`. Configure uma vez
no repositório:

1. **Settings > Pages > Source:** GitHub Actions.
2. **Settings > Secrets and variables > Actions > Variables:** crie `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_KEY` (a chave **publishable**, nunca a secreta nem a senha do banco).
3. **Actions > Publicar painel > Run workflow.**

A tela de login fica pública; os dados, só para quem está em `crm_members`.

## Simulador
A pasta `test/` não vai para o repositório. Na cópia que a tem,
`npm run sim` abre o painel e a extensão com dados falsos, sem tocar no banco nem no WhatsApp:
`http://localhost:5180/test/whatsapp.html`, `/test/panel.html` e `/test/web.html`.
