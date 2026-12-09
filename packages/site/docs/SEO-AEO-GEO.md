# SEO, AEO e GEO da folgali

## Superfícies e elegibilidade

A configuração padrão fecha a indexação. O catálogo editorial fica elegível apenas com cliente HTTP, URL do relé configurada, demonstração desligada e FOLGALI_INDEXABLE=sim. A leitura da configuração ocorre no servidor, em tempo de execução. Um cookie de sessão aciona noindex no cabeçalho da resposta.

| Superfície | Instância fechada ou demo | Instância elegível |
|---|---|---|
| Robots e X-Robots-Tag | noindex, nofollow | index e follow no catálogo editorial |
| robots.txt | Disallow: / | Regras de rastreamento e endereço do sitemap |
| sitemap.xml | XML vazio | Páginas editoriais canônicas e suas traduções existentes |
| RSS e arquivos Markdown de descoberta | 404 | Acesso para quem usa esses formatos |
| JSON-LD | Ausente | Entidade, breadcrumbs e tipos de conteúdo aplicáveis |

O catálogo é formado pelo registro em src/lib/seo/routes.ts e pelos guias e verbetes de src/content. A área social e de conta recebe noindex, nofollow. Isso cobre feeds, resultados de busca interna, perfis, tópicos, publicações, comunidades, páginas, eventos, ranking, login, configurações, reivindicações e rotas novas até revisão. A vitrine elegível usa as ilustrações e o texto editorial. Conteúdo do relé fica nas telas sociais. O registro, a política de indexação e o sitemap são verificados em conjunto. Acesso privado continua sujeito às permissões da aplicação e do relé.

O domínio canônico de produção é https://folgali.com. Doze localidades usam URLs com prefixo de idioma, canonical no próprio idioma e hreflang recíproco. O x-default usa o Português do Brasil quando disponível. Seleção por Accept-Language usa 307 com Vary. O alias público www redireciona ao apex. O sitemap usa a data de revisão da própria tradução quando disponível. Parâmetros de atribuição ficam fora da URL canônica.

O Next.js renderiza a página de erro localizada com status 404 em endereços desconhecidos e quando o recurso resolve para ausente. Páginas sociais continuam tratando falhas transitórias, permissões e conteúdo removido de acordo com o estado retornado pelo relé.

## Descoberta e treinamento

| Grupo | Política |
|---|---|
| Busca comum | Acesso ao catálogo editorial. URLs sociais publicamente legíveis podem ser rastreadas para que o buscador veja noindex. Rotas dependentes de credencial e endpoints privados são excluídos do rastreamento. |
| OAI-SearchBot e Claude-SearchBot | Descoberta editorial. As regras excluem também as superfícies sociais. |
| ChatGPT-User, Claude-User e Perplexity-User | Grupos de acesso sob solicitação do usuário. Alguns provedores podem ignorar robots.txt nesses acessos. |
| GPTBot, ClaudeBot, Google-Extended e demais coletores listados | Exclusão em todo o domínio. A reserva de mineração também é comunicada no cabeçalho TDMRep e em /.well-known/tdmrep.json. |
| PerplexityBot | Crawler de busca cuja exclusão foi mantida por decisão existente nos Termos 8.3-A. |

O sinal Google-Extended controla treino e grounding em produtos Google fora da Busca. A Microsoft anunciou controles distintos de treinamento e grounding com efeitos a partir de 1 de fevereiro de 2027. Reavaliar esse sinal quando estiver em vigor.

## Conteúdo editorial

A ajuda concentra perguntas e respostas completas. Os guias usam respostas curtas, etapas, links de contexto e fontes. O glossário dá definições específicas. Os dados estruturados usam a trilha visível, os textos publicados e o identificador único de Rovemark Inc. como editora da folgali. Referências técnicas e da empresa partem das páginas de protocolo, ajuda e sobre. Revisões editoriais priorizam PT-BR e EN; a renderização e a política de rastreamento são compartilhadas nos demais idiomas.

Os arquivos llms.txt e llms-full.txt são alternativas Markdown para o catálogo existente. A descoberta normal depende do HTML e dos links. Publicação, indexação, ranking e citações são resultados distintos.

## Verificação local

Instale as dependências e rode npm test, npm run lint e npm run build em packages/site. Use o preview standalone. Para a variante elegível, execute o relé temporário do projeto em outro processo e use apenas uma origem de loopback.

~~~sh
node scripts/prove-real-mode.mjs --porta 4872
FOLGALI_CLIENT=http FOLGALI_RELAY_URL=http://127.0.0.1:4872 FOLGALI_INDEXABLE=sim FOLGALI_BASE_URL=http://127.0.0.1:3973 node scripts/preview.mjs --porta 3973
node scripts/check-sitemap.mjs http://127.0.0.1:3973
~~~

Confira também o preview padrão e o cliente HTTP com FOLGALI_DEMO=sim, ambos com sitemap vazio. Valide 404, redirects e noindex com o build standalone. Mantenha a configuração de produção e o envio de sitemaps sujeitos à decisão operacional.

## Referências

- [Google Search e experiências generativas](https://developers.google.com/search/docs/appearance/ai-features)
- [Google sobre noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing) e [variantes localizadas](https://developers.google.com/search/docs/specialty/international/localized-versions)
- [Google-Extended](https://developers.google.com/crawling/docs/google-extended)
- [Diretrizes do Bing](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a) e [preferências de IA da Microsoft](https://www.bing.com/webmasters/help/new-ai-preferences-2t1cc16d)
- [Crawlers da OpenAI](https://developers.openai.com/api/docs/bots), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler) e [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)
