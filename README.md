# Fish Twish

## A história

Em algumas lives da Twitch existe um minijogo de pesca no chat: você manda um comando, como `$pescar`, e de tempos em tempos pode fisgar algo. O problema é que, para participar, era preciso ficar com a live aberta e lembrar de mandar o comando no intervalo certo, o que tirava o foco enquanto eu estudava ou trabalhava.

O Fish Twish nasceu para resolver isso. A ideia nunca foi deixar um bot rodando 24 horas num servidor, e sim ter um assistente **local**, ligado só quando eu quero, que manda o comando por mim nos momentos em que não consigo acompanhar a live.

O projeto foi evoluindo aos poucos:

1. **Script no terminal:** autenticava na Twitch e enviava a mensagem em intervalos, com tudo acompanhado pelos logs.
2. **Limite do terminal:** ver o processo rodando, os logs, o próximo envio e as pausas ao mesmo tempo ficava confuso, e não dava para agir, como pescar na hora.
3. **Painel local:** veio então uma interface no navegador com status, contadores, cronômetro do próximo envio, histórico de logs e o botão "Pescar agora".
4. **Qualidade:** por fim, testes automatizados cobrindo agendamento, configuração, integração com a Twitch e o painel.

Todo o código foi escrito com IA. Meu papel foi definir o problema e o escopo, decidir a arquitetura local, validar cada etapa com credenciais reais, testar na minha máquina e conduzir as melhorias até o projeto ficar estável.

> Use com responsabilidade e respeite as regras de cada canal.

## O que ele faz

Aplicação local em TypeScript que autoriza uma conta Twitch e envia uma mensagem configurável ao chat do canal definido no `.env`.

## Requisitos

- Node.js e npm
- Uma aplicação registrada no [Twitch Developer Console](https://dev.twitch.tv/console/apps)
- Autenticação de dois fatores (2FA) ativada na conta usada no Developer Console

## Configuração

1. Registre o app na Twitch e configure a URL OAuth exatamente como `TWITCH_REDIRECT_URI` em `.env.example` (por padrão, `http://localhost:8080/callback`).
2. Gere um Client Secret em **Manage → New Secret**. O Client ID pode ficar no arquivo de exemplo; o Client Secret deve ser mantido privado.
3. Copie `.env.example` para `.env` e preencha as configurações. No PowerShell:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

4. Instale as dependências:

   ```sh
   npm install
   ```

5. Autorize a conta Twitch:

   ```sh
   npm run auth
   ```

   O navegador abrirá a tela oficial da Twitch. Entre na conta que enviará a mensagem e autorize o escopo configurado em `TWITCH_SCOPE`. O callback local salva os tokens em `.twitch-tokens.json`. Esse passo é opcional: `npm run dev` inicia a autorização automaticamente quando ainda não há tokens locais.

## Comandos

| Comando | Ação |
| --- | --- |
| `npm run auth` | Inicia o OAuth e salva os tokens localmente. |
| `npm run test:unit` | Roda os testes automatizados (sem rede e sem tocar nos seus tokens). |
| `npm run send` | Envia uma mensagem uma vez ao canal configurado. |
| `npm run dev` | Abre o painel local, envia a mensagem ao iniciar e repete no intervalo configurado. Se não houver tokens, inicia a autorização. A cada 10 tentativas, faz um cooldown. Encerre com `Ctrl+C`. |
| `npm run test` | Abre o painel em modo de simulação, sem autenticar nem enviar mensagens. |

No modo de simulação, o painel alterna entre uma contagem de 10 segundos e um envio fictício com loading de 10 segundos. O botão **Pescar agora** também inicia esse ciclo imediatamente e reinicia a contagem ao final. A cada 10 tentativas simuladas, o painel mostra uma pausa de demonstração de 10 segundos. Encerre com `Ctrl+C`.

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `TWITCH_CLIENT_ID` | Sim | Client ID do app registrado na Twitch. |
| `TWITCH_CLIENT_SECRET` | Sim | Client Secret do app. Deixe em branco no `.env.example`; preencha somente no `.env` local. |
| `TWITCH_STREAMER_LOGIN` | Sim | Login do canal que receberá a mensagem, por exemplo `anevancoco`. |
| `TWITCH_USER` | Não | Login da conta que está executando a automação. Se vazio, o painel identifica a conta autorizada pela Twitch. |
| `TWITCH_REDIRECT_URI` | Sim | Callback OAuth registrado no app. Deve corresponder exatamente ao endereço cadastrado. |
| `TWITCH_SCOPE` | Sim | Escopos OAuth solicitados; para enviar chat, use `user:write:chat`. |
| `TWITCH_ID_URL` | Sim | URL base do serviço OAuth da Twitch. |
| `TWITCH_HELIX_URL` | Sim | URL base da API Helix da Twitch. |
| `TWITCH_INTERVAL_MINUTES` | Não | Intervalo do comando `dev`, em minutos. Padrão: `10`. |
| `TWITCH_MESSAGE` | Não | Mensagem enviada. Padrão: `$pescar`. |

No comando `dev`, cada intervalo de envio usa o valor de `TWITCH_INTERVAL_MINUTES` mais um jitter aleatório de até 2 minutos. Depois de cada 10 tentativas (incluindo as que falham), o cooldown usa o mesmo intervalo configurado e o mesmo jitter.

O painel é servido em `http://localhost:3000/dashboard` enquanto `npm run dev` estiver ativo. As rotas `/` e `/auth` redirecionam para o painel. Ele mostra o histórico da automação, as contagens e uma contagem regressiva para o próximo envio. Os registros antigos são carregados ao rolar até o início do histórico e continuam disponíveis após atualizar a página enquanto o processo estiver ativo. O botão **Pescar agora** envia o comando imediatamente e reinicia o intervalo automático, inclusive durante o cooldown. O botão **Abrir inventário** leva ao inventário do jogador no Twish. Ao iniciar sem tokens, a autorização termina primeiro e o botão da página de sucesso abre o painel.

As variáveis definidas no ambiente do processo têm prioridade sobre as do arquivo `.env`.

## Estrutura do código

```text
src/
├── index.ts             # seleciona e executa o comando
├── config.ts            # carrega e valida o .env
├── automation.ts        # controla envios, contagens e esperas da automação
├── browser.ts           # abre URLs no navegador padrão
├── assets/
│   └── favicon.ico      # ícone do peixe nas abas do navegador
├── screens/
│   ├── screen-renderer.ts # carrega as views, o CSS e o ícone
│   ├── loading-dots.ts    # componente reutilizável de carregamento
│   ├── auth/
│   │   ├── auth.error.html   # erro da autorização
│   │   ├── auth.success.html # confirmação da autorização
│   │   └── auth.server.ts    # callback OAuth local
│   └── dashboard/
│       ├── dashboard.view.html       # painel local de acompanhamento
│       ├── dashboard.viewModel.ts    # atualiza estado e contagem regressiva
│       └── dashboard.server.ts       # serve o painel e estado em localhost
├── theme/
│   └── index.css        # estilos globais compartilhados
├── paths.ts             # define caminhos locais do projeto e dos tokens
├── http.ts              # trata respostas HTTP da Twitch
├── tokens.ts            # troca, valida, renova e salva tokens
├── twitch-api.ts        # consulta usuários e envia mensagens à Helix
├── scheduler.ts         # política de intervalos, cooldowns e formatação de duração
├── utils.ts             # utilitários compartilhados
└── commands/
    ├── auth.ts          # comando de autorização
    ├── send.ts          # envio único e saída no terminal
    ├── dev.ts           # inicia o painel, autentica se necessário e inicia a automação
    └── test.ts          # painel em modo de simulação, sem envios à Twitch
```

Cada módulo concentra uma responsabilidade. `twitch-api.ts` retorna o resultado do envio; os comandos cuidam das mensagens no terminal. A página do navegador confirma sucesso somente depois da troca e do salvamento dos tokens.

## Segurança e hospedagem

`.env` e `.twitch-tokens.json` estão no `.gitignore`. Não os envie ao GitHub nem compartilhe seus valores. O refresh token pode ser renovado e salvo novamente durante a execução.

Esta versão usa callback OAuth em `localhost` e salva tokens no disco local. Para hospedar 24/7 em um worker remoto, é necessário adaptar o fluxo OAuth e configurar armazenamento persistente dos tokens antes do deploy. O processo local permanece ativo apenas enquanto `npm run dev` estiver rodando.
