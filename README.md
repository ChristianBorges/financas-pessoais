# Finanças Pessoais

Sistema pessoal para acompanhar patrimônio, endividamento, receitas e despesas por **centro de custo**.
Roda como app web do **Google Apps Script** e grava tudo na planilha do Google Drive, em abas próprias com prefixo `FIN_`. As abas que já existem na planilha não são alteradas.

## O que faz

| Tela | Para quê |
|---|---|
| **Painel** | Patrimônio líquido (bens + a receber − dívidas), receitas/despesas do mês, despesas por centro de custo e categoria, resultado por centro de custo, vencimentos dos próximos 30 dias |
| **Lançamentos** | Receitas, despesas e transferências do mês, com troca rápida de categoria e centro de custo na própria tabela. Compras parceladas geram as próximas parcelas |
| **Importar fatura** | Solte o PDF da fatura (pede a senha se o PDF for protegido) ou cole o texto. Para cada gasto: categoria e centro de custo, em lote ou um a um. Sugere a categoria pelo histórico, detecta parcelas `03/10`, projeta as próximas e dá baixa nelas quando a fatura seguinte chega. Avisa linhas já importadas |
| **Vencimentos** | Parcelas de cartão já comprometidas por mês, parcelas de financiamentos e de acordos (com multa e juros se atrasadas) e lançamentos previstos |
| **Patrimônio** | Imóveis, veículos, investimentos, bens de casa (com local/cômodo): valor investido × valor atual. Lançamento mensal do saldo de cada investimento, com rendimento calculado (saldo − saldo anterior − aportes + resgates) e histórico |
| **Financiamentos** | PRICE, SAC ou manual. Descobre a taxa a partir do valor da parcela. Mostra quanto cada parcela amortiza e quanto é juros, aceita amortização extra e recalcula o saldo devedor |
| **Acordos** | Acordos com pessoas, a pagar ou a receber: parcelas, juros do acordo, multa por atraso, juros de mora pro rata por dia e índice de correção |
| **Cadastros** | Centros de custo, categorias, contas e cartões. Qualquer lista do sistema também tem a opção **"+ Novo…"** para criar na hora |

## Instalação (uma vez, ~5 minutos)

1. Abra a planilha → **Extensões → Apps Script**.
2. No editor:
   - Substitua o conteúdo de `Código.gs` pelo de [`src/Code.gs`](src/Code.gs).
   - **+ → HTML**, nome `Index`, e cole [`src/Index.html`](src/Index.html).
   - ⚙️ **Configurações do projeto** → marque *"Mostrar arquivo de manifesto appsscript.json"* e cole [`src/appsscript.json`](src/appsscript.json).
3. Selecione a função `setup` e clique em **Executar**. Autorize o acesso. As abas `FIN_*` são criadas com categorias, centros de custo e cartões iniciais, e o script guarda qual é a planilha (nas propriedades do script, fora do código).
4. **Implantar → Nova implantação → App da Web**
   - Executar como: **Usuário que acessa o app da Web**
   - Quem pode acessar: **Qualquer pessoa com uma Conta do Google**
5. **Compartilhe a planilha** (botão Compartilhar) com o e-mail de quem também vai usar o sistema, como **Editor**.
6. Abra o link gerado (`.../exec`), salve nos favoritos e mande o mesmo link para quem vai usar junto. No primeiro acesso cada um autoriza o app uma vez. No celular, dá para "Adicionar à tela inicial".

### Quem tem acesso

O acesso ao sistema é o acesso à planilha: só entra quem é **Editor** da planilha. Quem abrir o link sem esse acesso vê a tela "Sem acesso" e não lê nenhum dado.
Para liberar outra pessoa, compartilhe a planilha com ela. Para tirar o acesso, remova o compartilhamento.
Cada lançamento guarda quem lançou (`criadoPor`) e quem alterou por último (`alteradoPor`).

> A cada atualização do código: **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão**. O link continua o mesmo.

### Alternativa com `clasp` (sincroniza direto do GitHub)

```bash
npm i -g @google/clasp
clasp login
clasp clone <SCRIPT_ID> --rootDir src   # ID em Configurações do projeto
clasp push && clasp deploy -i <DEPLOYMENT_ID>
```

## Abas criadas

`FIN_CentrosCusto`, `FIN_Categorias`, `FIN_Contas`, `FIN_Lancamentos`, `FIN_Ativos`, `FIN_Rendimentos`, `FIN_Dividas`, `FIN_DividaParcelas`, `FIN_Acordos`, `FIN_AcordoParcelas`.
Dá para editar direto na planilha. Não renomeie as colunas da linha 1 nem a coluna `id`.

## Regras de cálculo

- **Competência**: gasto de cartão conta no mês da fatura; os demais lançamentos, no mês da data.
- **Pagamento da fatura**: lance como **Transferência** (conta → cartão) para não contar o gasto duas vezes.
- **Endividamento** = saldo devedor dos financiamentos + acordos a pagar em aberto + parcelas futuras do cartão já comprometidas.
- **Acordo atrasado** = parcela + multa% (uma vez) + juros de mora% a.m. ÷ 30 × dias de atraso.
- **Financiamento**: saldo devedor = valor financiado − Σ(amortização + amortização extra) das parcelas pagas.

## Leitor de faturas

Reconhece linhas no formato `data · descrição · valor` (`12/11`, `12 NOV`, `12 de nov`), créditos com `-`, `−` ou sufixo `C`, parcelas `2/10`, `PARC 02/10` e `Parcela 2 de 10`, e faturas com duas colunas lado a lado. Já vem ajustado para **Santander, Bradesco e Nubank** (remove o `•••• 1234` do cartão, entende `P/03 DE 06`, `PARC.04/12` e o crédito com `-` no fim do Bradesco). Se um banco não for lido direito, use **Colar texto** e mande um exemplo para ajustar o leitor.

## Segurança

Cada pessoa usa o app com a própria conta Google, e só abre quem é Editor da planilha. Nenhum dado financeiro fica no GitHub: o repositório guarda só o código.
