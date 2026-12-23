# Monitor de Novas Áreas

Painel de prospecção turística a partir da PNDT 2026, Caderno Regional Sul (edição v14, 13/11/2026).
Site estático, sem etapa de build e sem serviços pagos. Para ver no computador, abra `index.html`.

## Publicação

O site é publicado no GitHub Pages pela rotina `.github/workflows/atualizar.yml`, a cada envio para `main` e nos dias de atualização. Em **Settings > Pages**, a fonte precisa ser **GitHub Actions**. Para publicar na hora: **Actions > Atualizar PNCP e publicar > Run workflow**.

## Integração com o PNCP

A rotina `.github/workflows/atualizar.yml` roda às segundas, quartas e sextas, às 9h de Brasília, consulta a API pública do PNCP, grava `data/pncp.js` e publica o site. Não precisa de chave de acesso. O GitHub pode atrasar o horário.

- **Rodar à mão:** `python scripts/coletar_pncp.py` (5 a 15 minutos, conforme o PNCP). Para refazer o histórico: `--dias 364`, 20 minutos ou mais.
- **Mudar cidades ou palavras do filtro:** variáveis `CIDADES`, `CONCESSAO`, `TURISMO` e `FORA`, no início do script.
- **Se a API falhar:** o script tenta de novo e, se nada responder, mantém o arquivo anterior. A aba avisa quando os dados passam de 4 dias.
- **O que não aparece:** projetos ainda sem edital, licitações em pregão ou dispensa e o que o órgão não enviou ao PNCP. O Passeio do Macuco (ICMBio), por exemplo, não foi encontrado.

## Incluir outro caderno regional

```bash
pip install pdfplumber
python scripts/extrair_caderno.py "Caderno_Nordeste.pdf" --regiao Nordeste
```

Isso gera `data/nordeste.json`, `.js` e `.csv`. Depois, em `index.html`, acrescente `<script src="data/nordeste.js"></script>` abaixo da linha do Sul e escreva as leituras das novas áreas em `data/leituras.js`. O extrator foi testado só com o caderno do Sul: confira os números de um novo caderno antes de usar. O mapa da Visão geral cobre apenas o Sul.

## Arquivos

| Caminho | Conteúdo |
|---|---|
| `index.html`, `assets/` | Página, estilo e lógica |
| `data/sul.csv` | Base em formato longo: um valor por linha, com página do PDF (separador `;`) |
| `data/sul.json`, `data/sul.js` | Base completa; o `.js` é o que o site lê |
| `data/leituras.js` | Oportunidade, risco e validação por área, para editar |
| `data/concessoes.js` | Projetos da aba Concessões, com etapa, prazo e fontes; editar à mão |
| `data/pncp.js` | Licitações do PNCP; gerado pela rotina, não editar |
| `data/mapas.js` | Contornos dos estados, extraídos do caderno |
| `scripts/extrair_caderno.py` | Extrator do PDF |
| `scripts/coletar_pncp.py` | Coletor da API do PNCP |

## Índice

Média ponderada de seis critérios de 0 a 100. Pesos padrão em `DIM`, no início de `assets/app.js`.

| Critério | Peso | Cálculo |
|---|---|---|
| Gasto em atrativos | 25 | % que gastam mais de R$ 200 com atrativos e passeios |
| Demanda | 20 | DT da Tabela 1 em relação à maior área |
| Lazer | 20 | % que viajam principalmente a lazer |
| Permanência | 15 | % que ficam 3 noites ou mais |
| Renda | 10 | % com renda familiar acima de R$ 8.105, entre quem informou |
| Ambiente | 10 | Média das avaliações positivas de preços, segurança, sinalização, acessibilidade e conectividade |

O índice é elaboração própria. A PNDT não organiza os municípios em ranking.
