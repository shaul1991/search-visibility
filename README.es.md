# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **Español** · [简体中文](README.zh.md) · **[Probar Checklist Web Gratis ↗](https://search-visibility.js.org/?lang=es)**

Audita la visibilidad en búsqueda tradicional y búsqueda con IA (SEO / AEO / GEO) desde una sola herramienta open-source sin dependencias externas. Combina auditoría técnica, `llms.txt`, rastreo interno (`--crawl`), datos de Google Search Console, tráfico de referencia IA (GA4/logs), seguimiento competitivo de respuestas IA (SoV, Citation Gap, intervalos de Wilson) y un servidor MCP local por stdio.

> **Pruébalo en 10 segundos sin instalar nada**: abre [https://search-visibility.js.org/?lang=es](https://search-visibility.js.org/?lang=es), introduce cualquier URL pública, activa/desactiva rastreadores de búsqueda, IA y redes sociales para ajustar `robots.txt` y copia un **prompt listo para pegar en tu agente de IA**.

![Vista previa del informe HTML de Search Visibility](docs/assets/report-en.png)

## Inicio rápido (1 minuto)

Requiere Node.js 18 o superior. Sin dependencias npm ni claves API.

```sh
# Auditoría instantánea de URL + sitemap
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --lang en

# Rastreo BFS de enlaces internos (enlaces rotos, cadenas de redirección, páginas huérfanas)
npx --yes --package=github:shaul1991/search-visibility search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# Flujo repetible con comparación antes/después
npx --yes --package=github:shaul1991/search-visibility search-visibility init --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out before --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility ./visibility.config.json --out after --lang en
npx --yes --package=github:shaul1991/search-visibility search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## Funcionalidades principales

| Funcionalidad | Qué puedes verificar |
| --- | --- |
| Auditoría técnica | Redirecciones HTTP, `robots.txt`, `noindex`, `canonical`, sitemaps, `hreflang`, tarjetas sociales y JSON-LD |
| Auditoría de `llms.txt` | Estado HTTP, Content-Type, estructura Markdown y enlaces internos de `/llms.txt` y `/llms-full.txt` |
| Rastreo interno (`--crawl`) | Rastreo BFS respetando `robots.txt` para enlaces rotos (4xx/5xx), bucles/cadenas de redirección y páginas huérfanas |
| Reglas de rastreadores IA | Directivas para `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Google-Extended`, `GPTBot`, etc. |
| Redes sociales y mensajería | Rastreadores y vistas previas de Telegram, Discord (`theme-color`), Threads/Meta, X, Slack y LinkedIn (`og:image` HTTPS) |
| Google Search y tráfico IA | CSV multilingüe de Search Console (incluye español y delimitador `;`) + referencias de ChatGPT/Perplexity/Gemini/Claude desde GA4 o logs |
| Respuestas IA y competidores | Menciones, citas propias, Share of Voice (SoV), Citation Gaps e intervalos de confianza de Wilson al 95% |
| Alertas Webhook y MCP local | Alertas a Discord, Telegram y Slack (`--notify-*` / `--notify-on`), comparación (`compare`) y servidor MCP stdio (`mcp`) |

```sh
# Enviar alertas de auditoría a Discord, Telegram o Slack
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## Cómo pedirlo a tu agente de IA

Instala la skill (`npx skills add shaul1991/search-visibility -s seo-orchestrator -a claude-code -a codex -y`) o registra el servidor MCP local y usa prompts como estos:

```text
Audita https://example.com con search-visibility y ordena todos los FAIL y WARN por prioridad.
Corrige en este repositorio los problemas de meta tags, canonical, robots.txt o JSON-LD y vuelve a ejecutar la auditoría para confirmar que pasan.
```

```text
Ejecuta `search-visibility https://example.com --crawl --max-pages 40 --lang en` para encontrar enlaces rotos,
cadenas de redirección, páginas huérfanas del sitemap y problemas en llms.txt, y propón los cambios en el código.
```

## Servidor MCP local

Ejecuta `search-visibility mcp --lang en` con Node.js 18+ (herramientas: `audit_url`, `audit_site`, `compare_reports`, `analyze_observations`).

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "/abs/path/to/node",
      "args": ["/abs/path/to/search-visibility/skills/seo-orchestrator/scripts/visibility.mjs", "mcp", "--lang", "en"]
    }
  }
}
```

Consulta la documentación completa de configuración, guías por plataforma y las 12 Agent Skills en el [README en inglés](README.md).

## Licencia

[MIT License](LICENSE) · [Fuentes oficiales](REFERENCES.md) · [Guía de contribución](CONTRIBUTING.md)
