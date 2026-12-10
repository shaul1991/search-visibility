# <img src="docs/assets/logo.png" alt="Search Visibility logo" width="36" align="center" /> Search Visibility

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **Español** · [简体中文](README.zh.md) · **[Probar Checklist Web Gratis ↗](https://search-visibility.js.org/?lang=es)**

Search Visibility es una CLI y un servidor MCP de código abierto para auditar la visibilidad en buscadores con IA (GEO y AEO) y el SEO técnico. Comprueba las reglas de robots.txt para rastreadores de IA, los archivos opcionales `llms.txt`, las directivas de indexación y los datos JSON-LD. También permite examinar datos de Google Search Console y citas de respuestas de IA que hayas registrado.

> **Pruébalo en 10 segundos sin instalar nada**: abre [https://search-visibility.js.org/?lang=es](https://search-visibility.js.org/?lang=es), introduce cualquier URL pública, activa/desactiva rastreadores de búsqueda, IA y redes sociales para ajustar `robots.txt` y copia un **prompt listo para pegar en tu agente de IA**.

![Vista previa del informe HTML de Search Visibility](docs/assets/report-en.png)

## Inicio rápido (1 minuto)

Requiere Node.js 18 o posterior. `npx` ejecuta la CLI publicada en npm. Sustituye la URL de ejemplo por la página que quieras auditar.

```sh
# Auditoría instantánea de URL + sitemap
npx search-visibility https://example.org/ --lang en
```

Para usar las mismas herramientas de auditoría en Claude Code, registra el servidor MCP local.

```sh
claude mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

[Configuración de Codex y Cursor](#servidor-mcp-local)

```sh
# Rastreo BFS de enlaces internos (enlaces rotos, cadenas de redirección, páginas huérfanas)
npx search-visibility https://example.org/ --crawl --max-pages 40 --lang en

# Flujo repetible con comparación antes/después
npx search-visibility init --lang en
npx search-visibility ./visibility.config.json --out before --lang en
npx search-visibility ./visibility.config.json --out after --lang en
npx search-visibility compare before/report.json after/report.json --out comparison --lang en
```

## Funcionalidades principales

| Funcionalidad | Qué puedes verificar |
| --- | --- |
| Auditoría técnica | Redirecciones HTTP, `robots.txt`, `noindex`, `canonical`, sitemaps, `hreflang`, tarjetas sociales y JSON-LD |
| Auditoría de `llms.txt` | Comprueba el índice Markdown opcional `/llms.txt` y el archivo opcional de documentación completa `/llms-full.txt` (con `s`). Un HTTP 404 o 410 directo es INFO. Un HTTP 200 que devuelve HTML es FAIL. Con HTTP 403, la existencia del archivo queda sin verificar. La Búsqueda de Google, incluidas sus funciones de IA, ignora estos archivos. [Propuesta del índice](https://llmstxt.org/) · [Convención para la documentación completa](https://www.mintlify.com/docs/ai/llmstxt#llms-full-txt) · [Guía de la Búsqueda de Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide?hl=es#mythbusting) |
| Rastreo interno (`--crawl`) | Rastreo BFS respetando `robots.txt` para enlaces rotos (4xx/5xx), bucles/cadenas de redirección y páginas huérfanas |
| Control de CI (`--fail-on`) | Comprueba antes del despliegue las reglas seleccionadas de indexación, canonical y rastreadores de búsqueda de IA |
| Rastreadores de búsqueda e IA (`robots.txt`) | Reglas para buscadores globales y regionales (`Googlebot`, `Bingbot`, `Baiduspider`, `360Spider`, `YisouSpider`, `YandexBot`, `Qwantbot`), búsqueda con IA (`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Kimi-SearchBot`) y etiquetas de verificación (`google`, `naver`, `msvalidate.01`, `baidu`, `yandex`) |
| Redes sociales y mensajería | Rastreadores y vistas previas de Telegram, Discord (`theme-color`), Threads/Meta, X, Slack, LinkedIn, WhatsApp, LINE (`Linespider`), Hatena (`HatenaBookmark`) y Bluesky (`Bluesky Cardyb`) |
| Google Search y tráfico IA | CSV multilingüe de Search Console (incluye español y delimitador `;`) + referencias de ChatGPT/Perplexity/Gemini/Claude desde GA4 o logs |
| Respuestas IA y competidores | Menciones, citas propias, Share of Voice (SoV), Citation Gaps e intervalos de confianza de Wilson al 95% |
| Alertas Webhook y MCP local | Alertas a Discord, Telegram y Slack (`--notify-*` / `--notify-on`), comparación (`compare`) y servidor MCP stdio (`mcp`) |
| Extensión Chrome (MV3) | Auditoría en 1 clic de la pestaña actual (incluido `localhost`), **URLs seleccionadas al arrastrar** o clic derecho en enlaces con vista previa visual de tarjetas sociales (X, LinkedIn, Slack, Discord, KakaoTalk), exportación Markdown/HTML/PDF marca blanca y comparación de instantáneas, comparación en vivo Vista de bot (SSR vs DOM), capturador de citas IA y lista de prompts sin API, copia de YAML de monitoreo e insignia SVG en vivo, insignia para dominios locales/fijados, interruptores y prompt IA adaptado al framework en [`extension/`](extension/) |
| Importar informes en el navegador y MCP | Crea informes con datos medidos en el navegador o con `build_report` de MCP. Abre un informe guardado o compara hasta diez en la [página web de importación](https://search-visibility.js.org/import/) o en la extensión. Los archivos se procesan en el navegador |

```sh
# Enviar alertas de auditoría a Discord, Telegram o Slack
search-visibility https://example.org/ --crawl --notify-discord "$DISCORD_WEBHOOK_URL" --notify-on warn --lang en
search-visibility https://example.org/ --crawl --notify-telegram "$TG_BOT_TOKEN:$TG_CHAT_ID" --notify-on fail --lang en
search-visibility https://example.org/ --crawl --notify-slack "$SLACK_WEBHOOK_URL" --notify-on always --lang en
```

## Ejecuta un control de CI por reglas

Inicia el servidor de vista previa y ejecuta la auditoría antes del despliegue.

```sh
npx search-visibility http://127.0.0.1:4321 --ci \
  --fail-on noindex,missing-canonical,blocked-ai-bots --format markdown --lang en
```

- `noindex` detecta directivas confirmadas de `noindex` o `none` aplicables a rastreadores de búsqueda conocidos en páginas destinadas a indexarse. Una URL indicada directamente se considera destinada a indexarse. En un archivo de configuración, establece `expectIndexable: true` y añade las exclusiones deliberadas a `intentionallyExcluded`. Con una intención de indexación sin especificar, esta regla queda sin verificar. Se omite en las exclusiones deliberadas.
- `missing-canonical` comprueba si falta una declaración canonical en el `<head>` de HTML y en la cabecera HTTP `Link`. Para confirmar la ausencia deben poder observarse ambas fuentes. El informe muestra las declaraciones no válidas en una comprobación independiente.
- `blocked-ai-bots` comprueba si robots.txt bloquea rastreadores de búsqueda de IA conocidos en la URL final. La regla excluye los rastreadores de entrenamiento, los que acceden a petición del usuario y los de fundamentación de respuestas.

Define `"failOn": ["noindex", "blocked-ai-bots"]` en la configuración para reutilizar la política en la CLI y en `build_report` de MCP. La opción `--fail-on` selecciona la política para esa ejecución.

Selecciona las mismas reglas en el panel de CI de la lista web o de la extensión de Chrome. La API de auditoría web (`/api/audit`) acepta `failOn=noindex,blocked-ai-bots` como parámetro de consulta. Las herramientas de MCP `audit_url` y `audit_site` admiten una matriz opcional `failOn`. Con `audit_url`, especifica también `expectIndexable: true` para comprobar `noindex` en una página destinada a indexarse.

La página de importación del navegador no puede consultar las páginas indicadas en la configuración. Usa la CLI o MCP para verificar la política en esas páginas. Si robots.txt es inaccesible, el HTML está truncado o no se observan las cabeceras de respuesta, una comprobación puede quedar sin verificar. La extensión puede confirmar una directiva de bloqueo en el DOM de la pestaña actual. Para verificar la ausencia de directivas en las cabeceras se necesita auditar la respuesta HTTP. [Cobertura y límites de cada canal](docs/channel-parity.md)

El código de salida `0` indica que la auditoría terminó sin infracciones de las reglas seleccionadas, `1` indica una infracción y `2` indica un error de entrada, recopilación o escritura, o un control sin verificar. Para comprobar todos los FAIL, ejecuta `--ci` sin una política de reglas o usa `--fail-on-findings`. La auditoría genera `report.json` e `index.html` como siempre. Usa `--format json` para un resumen legible por máquinas o `--format markdown` para el resumen de un paso de GitHub Actions.

Usa `--min-score 80` para exigir al menos 80 de 100 puntos en las tres reglas compartidas de CI. Si faltan datos, la puntuación queda sin verificar. `--format sarif` está disponible con un control por reglas o puntuación.

`--ci --fail-on warning --ci-format github-annotations` combina gravedad y puntuación. La política de despliegue usa por defecto 80 puntos y falla con errores. También puedes elegir `text` o `json`. `--init-ci` crea `.github/workflows/search-visibility.yml` y conserva cualquier archivo existente. Define la URL de auditoría en la variable del repositorio `SEARCH_VISIBILITY_URL`.

Con `--crawl`, las reglas y la puntuación de CI cuentan una vez cada página HTML que se pudo inspeccionar, según su URL final. Al volver a auditar un directorio local, la CLI omite los informes HTML que generó anteriormente.

## Exporta informes y recopila más datos

```bash
npx search-visibility render before/report.json --output audit.html --lang en
npx search-visibility compare before/report.json middle/report.json after/report.json --output trend.html --lang en
npx search-visibility https://example.org --generate llms.txt,json-ld --out-dir drafts --lang en
npx search-visibility --probe prompts.json --dry-run --max-requests 8 --lang en
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --lang en
```

- **Informe HTML.** `--output` guarda una auditoría, un informe guardado o una comparación en un único HTML que funciona sin conexión. Compara de 2 a 10 informes. La web y la extensión permiten abrir uno o comparar hasta diez en el navegador. Los informes de rastreo nuevos incluyen el árbol de descubrimiento y las comprobaciones observadas en las páginas recuperadas.
- **Borradores de archivos.** Elige `llms.txt`, `llms-full.txt`, `json-ld`, `robots-ai` o `all`. Para un directorio HTML local, indica su URL base pública con `--site-url`. Elige una política para robots con `--robots-policy search=allow,training=block`. Usa `--force` para sustituir archivos existentes. Revisa los borradores antes de aplicarlos.
- **Consultas de IA.** Prepara un JSON como `{"brand":"Example","domains":["example.org"],"prompts":["¿Qué herramientas debería evaluar?"],"facts":{"precio":"Gratis"}}`. El proceso local usa las variables disponibles `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` y `PERPLEXITY_API_KEY`. La simulación muestra el número de solicitudes y los tokens estimados. Una ejecución real exporta las observaciones de API en `observations.config.json` para importarlas en el navegador. Las citas y las estimaciones de sentimiento y discrepancias ayudan a revisar las respuestas. `locale` y `region` etiquetan la ejecución para compararla; no configuran la ubicación de la API. Consulta las [preguntas de ejemplo](examples/probe/prompts.json).
- **Registros de rastreadores.** Admite `nginx`, `clf`, `cloudflare-json` y `vercel`. Para contrastar respuestas HTTP 403 con una copia de robots.txt, pasa `--robots-file robots.txt --robots-url https://example.org/robots.txt`. La clasificación se basa en el bot declarado por el User-Agent. La web y la extensión pueden analizar archivos locales en el navegador.

El servidor MCP local ofrece `render_report`, `compare_report_history`, `generate_geo_assets`, `probe_ai_answers` y `analyze_crawler_logs`. Las consultas de IA en MCP se simulan por defecto.

Al cancelar una solicitud de `probe_ai_answers` en curso, se detienen las consultas pendientes y los reintentos. Es posible que el proveedor ya haya recibido la solicitud actual.

`--html` genera `report.html` o `comparison.html`. Usa `--output` para elegir el nombre. `--generate` sin argumento acepta `--format llms|jsonld|all` y escribe en `./search-visibility-patches` por defecto. El HTML y Markdown locales aportan títulos, descripciones y datos estructurados compatibles. `robots-ai-patch.txt` muestra los cambios en la política de rastreo para su revisión. Usa `--out` al generar borradores o analizar registros para guardar un informe estándar que puedas importar.

La configuración acepta `queries` como alternativa a `prompts` y nombres de competidores como cadenas. Usa `--facts facts.json` para un archivo de hechos separado. Los reintentos tras HTTP 429 cuentan en `--max-requests`. Si no tienes una clave de API, importa observaciones manuales.

```sh
npx search-visibility --compare before/report.json after/report.json --html
npx search-visibility ./dist --site-url https://example.org/ --generate --format all --robots-policy search=allow,training=block --out reports/drafts
npx search-visibility --probe --prompts prompts.json --facts facts.json --dry-run --max-requests 8
npx search-visibility --parse-logs 'logs/*.log.gz' --format nginx --out reports/logs
npx search-visibility --merge-signals before/report.json --gsc pages.csv --ga4 landing.csv --out reports/merged
```

## Recetas de integración con MCP

Usa `check_ecosystem` para revisar los archivos del proyecto y obtener una configuración de Playwright, Google Analytics y GitHub. Usa una exportación de Search Console o un MCP de confianza configurado por separado. `merge_external_signals` vincula métricas de GSC y GA4 con las páginas auditadas y compara capturas del navegador con la evidencia estática. `generate_geo_patches` guarda borradores revisables y `parse_bot_logs` procesa un registro del proyecto en streaming. El servidor MCP ofrece dos recursos y cuatro prompts. [Recetas y configuración de MCP (en inglés)](docs/mcp-ecosystem.en.md)

## Flujos locales para tareas de plataformas comerciales

La CLI y la importación local son de código abierto. Las llamadas a modelos con BYOK y los hosts externos pueden generar costes. Estos flujos usan datos que recopilas o entregas.

| Plataforma | Tarea | Uso de Search Visibility |
| --- | --- | --- |
| [Otterly.AI](https://help.otterly.ai/prompt-detail-analysis) | Seguimiento de prompts y citas | Repite sondeos BYOK locales o importa observaciones manuales y compara muestras compatibles. |
| [Peec AI](https://help.peec.ai/article/what-is-share-of-voice-and-how-is-it-calculated) | Comparación de cuota de voz | Define marcas y compara cuota de menciones, citas y sentimiento estimado. |
| [AthenaHQ](https://answers.athenahq.ai/athenahq-official-ai-search-visibility-platform-features) | Unión de visibilidad y tráfico | Cruza exportaciones de GSC y GA4 con auditorías para priorizar las páginas observadas. |
| [Profound](https://www.tryprofound.com/) | Preparación de cambios para su revisión | Contrasta respuestas con hechos y genera borradores GEO locales. Usa GitHub MCP tras revisarlos. |
| [Semrush](https://www.semrush.com/kb/1626-ai-visibility-features) / [Ahrefs](https://ahrefs.com/brand-radar) | Investigación de prompts y brechas de citas | Usa tus propios prompts, URLs citadas y exportaciones. La cobertura depende de la muestra. |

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

## Cómo se evalúan los resultados

- **Ayuda contextual.** Abre el `?` junto a una comprobación o métrica en la lista web, el informe HTML o la ventana de la extensión de Chrome para saber qué mide, qué servicios la usan y dónde verificarla. En el JSON de la CLI y de MCP, el campo `checkId` de un hallazgo permite encontrar en `checkHelp` la explicación localizada y un enlace de referencia cuando está disponible. Search Visibility calcula las puntuaciones de la lista y de CI a partir de las comprobaciones observadas.
- **Acceso a la página.** Si la respuesta final devuelve un error HTTP o se reconoce una pantalla de verificación de acceso, las revisiones del contenido y la puntuación global quedan sin verificar. La auditoría conserva el estado HTTP observado de la página y los datos de robots.txt y `llms.txt` obtenidos por separado. El mensaje de corrección para la IA de la web y la extensión pide comprobar primero el acceso. Las reglas de CI quedan sin verificar para esa página, y una política explícita de gravedad como `--fail-on error` puede fallar si se observó un error HTTP de acceso. La auditoría de la pestaña actual puede reconocer señales de esa pantalla en el DOM y marca el estado HTTP y las cabeceras de respuesta de la página como no observados.
- Las reglas de **robots.txt** se aplican a la ruta y la consulta de la URL final. Si no se puede leer robots.txt (429, 5xx, tiempo de espera o error de red), el acceso de los rastreadores queda **sin verificar** y nunca se muestra como «permitido»: la web y la extensión quitan el interruptor y el prompt de IA no pide cambiar robots.txt. El JSON indica `"decision": "unknown"` y `"allowed": null` (la API web lista esos bots en `crawlerUnverified`, separados de `crawlerMatrix`). Un 404 muestra la base documentada de «sin reglas de restricción».
- **Kimi y DeepSeek.** Bloquear `Kimi-SearchBot` (búsqueda) o `Kimi-User` (peticiones de usuarios) genera un aviso WARN. Según Kimi, robots.txt puede no aplicarse directamente a las peticiones de usuarios. Bloquear `KimiBot` (entrenamiento) es informativo. La documentación de búsqueda de DeepSeek no especifica el nombre del rastreador ni cómo interpreta robots.txt, por lo que su acceso no se puede evaluar.
- Los **bloqueos de indexación** (`noindex`, `none` o un `unavailable_after` cuya fecha ya pasó, en la meta robots o `X-Robots-Tag`; las fechas que no se pueden interpretar no se evalúan) aparecen encima de la puntuación con el bot afectado, el origen y el valor. Marca las páginas excluidas a propósito con `intentionallyExcluded`, `--expect-excluded` o la casilla de la web y la extensión. La auditoría de la pestaña actual muestra el estado HTTP y las cabeceras como no observados. Si los resultados son muy numerosos, se muestran hasta 50 orígenes de bloqueo y 200 detalles de bloques JSON-LD, con el número de omitidos.
- **JSON-LD** se evalúa por bloque: error de sintaxis, sin `@type`, falta una propiedad obligatoria, propiedades comprobadas presentes o comprobación detallada no admitida. Aprobar solo cubre las propiedades indicadas.
- **hreflang** admite declaraciones en HTML, en la cabecera HTTP `Link` o en sitemaps XML; revisa códigos, autorreferencia, enlaces de retorno y conflictos, y marca como sin verificar los destinos fuera de la muestra. La falta de `x-default` es una indicación opcional.
- **`compare`** etiqueta los resultados de Search Console y de IA como comparables, distintos o sin verificar y deja `delta: null` con los motivos cuando las condiciones difieren o faltan. Search Console requiere propiedad, informe, tipo de búsqueda, agregación, zona horaria, filtros y periodos completos, sin solaparse y de igual duración. Las respuestas de IA se emparejan por pregunta exacta, motor, `mode`, `locale`, `region` y `run`. Los cambios de FAIL/WARN del sitio requieren las mismas páginas, intención y versión de reglas, con robots.txt legible.
- **El mismo criterio en todos los canales.** La CLI, MCP, la lista web y la extensión comprueban la misma lista de rastreadores con los mismos niveles (por ejemplo, bloquear Googlebot es FAIL), leen los primeros 500 KiB de robots.txt (límite documentado por Google) y entrecomillan la URL en los comandos de verificación copiados. Cuando un canal no puede observar algo, lo indica ([paridad entre canales y límites](docs/channel-parity.md), en inglés). Las entradas que `compare` no compara aparecen en `notCompared`.

Detalles (en inglés): [criterios](docs/page-signals.en.md) · [Search Console](docs/search-console.en.md) · [comparación de IA](docs/ai-comparison.en.md) · [URL multilingües](docs/localized-pages.en.md)

## Importa datos medidos de las consolas de búsqueda

Todas las entradas son archivos locales que aportas tú; no se inicia sesión en ninguna cuenta. Basta una sola para generar un informe.

| Clave de configuración | Entrada | Qué muestra |
| --- | --- | --- |
| `urlInspection` | Respuestas guardadas de la API URL Inspection de Google | Canonical actual (HTML y cabecera) frente a la última observación de Google. [Guía](docs/url-inspection.en.md) |
| `googleAiPerformance` | CSV de rendimiento de IA generativa | Impresiones de IA separadas del total web; clics y CTR como no disponibles. [Guía](docs/google-ai.en.md) |
| `bingAiPerformance` | Registro JSON de AI Performance | Total Citations y Citation Share por consulta, con sus denominadores. [Guía](docs/bing-ai.en.md) |
| `naverSearchAdvisor` | Registro JSON de Naver Search Advisor | Errores de rastreo y tendencia, métricas de índice, impresiones y clics web y siguientes revisiones. [Guía](docs/korea-search.en.md) |

```sh
git clone https://github.com/shaul1991/search-visibility && cd search-visibility
npm run visibility -- examples/url-inspection/config.json --lang en
npm run visibility -- examples/google-ai/performance.config.json --lang en
npm run visibility -- examples/bing-ai/performance.config.json --lang en
npm run visibility -- examples/korea-search/advisor-blocked.config.json --lang en
```

La CLI y los informes HTML están disponibles en inglés (`--lang en`) y coreano.

**Sin línea de comandos:** abre la [página web de importación](https://search-visibility.js.org/import/) o la página de importación desde la ventana de la extensión. Selecciona o arrastra un `report.json` guardado para abrirlo, o hasta diez para compararlos. Un informe de la CLI con `--crawl` muestra los enlaces rotos, las redirecciones y las URL del sitemap a las que no llegó el rastreo. Para crear un informe, añade la configuración con los archivos que referencia o elige el tipo de cada exportación. Los archivos se leen en tu navegador y no se suben. Allí no se auditan las páginas de `targets` ni `sitemap`: ejecuta las auditorías de páginas y la comparación con las URL actuales en la CLI o MCP. Los asistentes de IA pueden pasar la misma configuración y el contenido de los archivos a la herramienta MCP `build_report`.

## Servidor MCP local

[![Ver el servidor Search Visibility en Glama](https://glama.ai/mcp/servers/shaul1991/search-visibility/badges/score.svg)](https://glama.ai/mcp/servers/shaul1991/search-visibility)

Ejecuta `npx -y search-visibility mcp --lang en` con Node.js 18+ (herramientas: `audit_url`, `audit_site`, `build_report`, `compare_reports`, `analyze_observations`).

En Cursor, añade esta entrada a `.cursor/mcp.json` e incluye `"type": "stdio"` en el objeto del servidor.

```json
{
  "mcpServers": {
    "search-visibility": {
      "command": "npx",
      "args": ["-y", "search-visibility", "mcp", "--lang", "en"]
    }
  }
}
```

En Codex, registra el servidor con este comando.

```sh
codex mcp add search-visibility -- npx -y search-visibility mcp --lang en
```

Consulta la documentación completa de configuración, guías por plataforma y las 12 Agent Skills en el [README en inglés](README.md).

## Licencia

[MIT License](LICENSE) · [Fuentes oficiales](REFERENCES.md) · [Guía de contribución](CONTRIBUTING.md)
