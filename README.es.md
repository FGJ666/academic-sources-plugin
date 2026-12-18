# Academic Sources para LearnHarness

[English](README.md) · [Русский](README.ru.md) · [中文](README.zh.md) · **Español**

Adjunta artículos académicos reales a tu siguiente mensaje. Academic Sources planifica la búsqueda con tu modelo económico, consulta las fuentes que habilites, elimina duplicados y adjunta el texto de los artículos como fuentes de la lección, para que el agente responda desde la literatura primaria en lugar de improvisar.

Compatible con **Wikipedia, arXiv, PubMed, DOAJ, Semantic Scholar y OpenAlex**, cada una con su propio interruptor.

![Academic Sources en acción: configura las fuentes, observa la barra de progreso sobre el compositor y obtén artículos adjuntos](assets/academic-sources-demo.gif)

## Qué hace

- **Planifica la búsqueda** — usa el espacio *Cheap* de LearnHarness para convertir tu petición en 1–10 temas de búsqueda concretos.
- **Busca solo lo habilitado** — cada fuente tiene su interruptor; tu selección llega al backend sin sustituirse.
- **Elimina duplicados** — la misma obra procedente de arXiv y Semantic Scholar se fusiona por DOI o por título normalizado más el primer autor.
- **Adjunta Markdown limpio** — un archivo por artículo, opcionalmente dividido en introducción y secciones, con referencias en tu mensaje.
- **Muestra el progreso** — una barra compacta sobre el cuadro de texto recorre `Planning search…` → `Searching arXiv…` → `arXiv: 3 article(s)` → `Preparing 3 files…`.
- **Informa con honestidad los fallos parciales** — si una fuente no está disponible pero otra sí, los artículos se adjuntan igualmente y aparece un aviso `arXiv unavailable — searched Wikipedia` (pasa el cursor para ver el error completo).
- **No envía datos privados** — las consultas van a API públicas y no se necesita cuenta.

## Instalación

Requiere **LearnHarness 0.9.1+** y un espacio de modelo **Cheap** configurado (solo para planificar la búsqueda).

### Desde un Release (sin compilar)

Descarga `academic-sources-0.2.1.zip` del [último release](https://github.com/FGJ666/academic-sources-plugin/releases/latest) y descomprímelo en tu carpeta de plugins:

```bash
unzip academic-sources-0.2.1.zip -d "<carpeta-de-plugins>/academic-sources/dist"
```

### Desde el código fuente

```bash
git clone https://github.com/FGJ666/academic-sources-plugin.git
cd academic-sources-plugin
npm ci
npm run build
node scripts/install-plugin-local.mjs "<carpeta-de-plugins>"
```

Reinicia LearnHarness (Cmd+Q y vuelve a abrirlo) y activa **Academic Sources** en **Settings → Community plugins**.

## Uso

1. Activa el plugin en **Settings → Community plugins**.
2. En un chat, abre el menú de adjuntos (el clip) y pulsa **Academic Sources…**.
3. Activa la función para este chat y elige las fuentes.
4. Envía tu pregunta. La barra de progreso aparece sobre el cuadro de texto; al terminar, los archivos de los artículos se adjuntan y se referencian en tu mensaje.

### Ajustes

| Ajuste | Rango | Por defecto | Significado |
| --- | --- | --- | --- |
| Enable Academic Sources | on/off | off | Activa el plugin para el chat actual |
| Minimum searches | 1–10 | 1 | Mínimo de temas que puede producir el planificador |
| Maximum searches | 1–10 | 3 | Máximo de temas que puede producir el planificador |
| Articles per search | 1–5 | 1 | Resultados por tema y por fuente |
| Deconstruct files | on/off | on | Divide cada artículo en introducción y secciones |
| Timeout | 30–600 s | 300 s | Presupuesto total para planificar y consultar las fuentes |
| Enabled sources | interruptores | Wikipedia | Qué API consultar |
| Source mirrors | texto | vacío | URL base de API personalizada por fuente |

Al menos una fuente debe permanecer activa.

## Fuentes

| Fuente | Ideal para | API | Notas |
| --- | --- | --- | --- |
| **arXiv** | Preprints de física, informática, matemáticas y biología | `export.arxiv.org/api/query` (HTTPS) | XML Atom; los términos se envían a arXiv |
| **Wikipedia** | Conceptos y definiciones de contexto | MediaWiki API | Extractos de texto plano, se filtran las páginas de desambiguación |
| **PubMed** | Literatura biomédica | NCBI E-utilities | Dos pasos: búsqueda y descarga; solo resúmenes |
| **DOAJ** | Revistas de acceso abierto | DOAJ API v2 | Metadatos bibliográficos y resúmenes |
| **Semantic Scholar** | Artículos de informática/IA con citas | Graph API | Puede limitar la frecuencia; se muestra como aviso, no como fallo total |
| **OpenAlex** | Obras OA multidisciplinares: economía, química, preprints (SSRN, NBER, ChemRxiv, bioRxiv) | OpenAlex API | Gratis, sin clave; solo se conservan obras con enlace a texto completo en acceso abierto |

Cada petición a una fuente tiene un tiempo límite de 30 segundos; la búsqueda completa está acotada por **Timeout**.

## Solución de problemas

**«Could not prepare submission (Academic Sources): …»** — el mensaje indica la fuente que falló y el motivo, por ejemplo `arXiv returned HTTP 500`. Los errores transitorios suelen resolverse al reintentar.

**«No readable articles matched from any enabled source (…)»** — todas las fuentes habilitadas fallaron o no devolvieron nada. La lista entre paréntesis muestra el resultado de cada fuente. Afina la petición, habilita más fuentes o reintenta más tarde.

**«The query planner did not finish (stopReason: …)»** — el espacio Cheap falló o agotó el tiempo. Reduce el número máximo de búsquedas o revisa la disponibilidad del modelo.

**No aparece la barra de progreso** — se inserta sobre el cuadro de texto. Si no está, el plugin no está activo en esta ventana: reinicia LearnHarness.

## Desarrollo

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest, 161 pruebas
npm run build       # esbuild genera dist/
```

La instalación ocupa `<carpeta-de-plugins>/academic-sources/dist/` con `manifest.json`, `main.js`, `backend.cjs` y `styles.css`. Los datos de ejecución (caché de artículos) viven en la carpeta hermana `data/` y nunca forman parte de la compilación.

## Privacidad

- Los términos de búsqueda se envían a la API pública de cada fuente habilitada.
- El texto de los artículos se escribe en `data/sources/` local y se adjunta a tu mensaje.
- No se necesita cuenta, clave de API ni telemetría.

## Licencia

GNU Affero General Public License v3.0 o posterior — consulta [LICENSE](LICENSE).
