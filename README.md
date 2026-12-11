# @maytoni/polar-chart

Полярная КСС в квадрате 40 × 40 мм, как в каталоге MAYTONI. На входе файл IES или LDT, на выходе готовый SVG.

Один и тот же код рисует график в MAYTONI Photometry Editor и в других проектах — поэтому графики везде одинаковые. Не копируйте код к себе: подключайте пакет нужной версии.

Описание графика: спецификация «Полярная КСС в квадрате» (https://claude.ai/artifact/FsAPwsuXn126yG9HDbQW4g).

## Подключение

**Проект с npm** (React, Vite, Node):

```sh
npm install github:maytoni-dsb/polar-chart#v1.0.0
```

```ts
import { polarSvgFromFile } from '@maytoni/polar-chart';

const svg = polarSvgFromFile(bytes, 'ART-001.ldt'); // bytes: Uint8Array или текст файла
element.innerHTML = svg;
```

**Страница без сборки** — один файл `dist/polar-chart.iife.js`, глобальный объект `PolarChart`:

```html
<script src="polar-chart.iife.js"></script>
<script>
  const svg = PolarChart.polarSvgFromFile(text, 'ART-001.ldt');
</script>
```

Пример — `examples/index.html`: выберите файл, получите график и SVG для скачивания.

**Другой язык (Python и т. п.)** — командная строка, нужен Node.js 20+:

```sh
npx polar-chart ART-001.ldt -o ART-001.svg
npx polar-chart ART-001.ies --lang en --unit cd --planes 0,90
```

## Параметры

| Параметр | По умолчанию | Что делает |
| --- | --- | --- |
| `planes` | `[0]` для осевой симметрии, иначе `[0, 90]` | Плоскости C, каждая — парой C / C + 180° |
| `unit` | `'cdklm'` | `'cdklm'` или `'cd'` |
| `lang` | `'ru'` | `'ru'`, `'en'`, `'de'`: подписи и запись чисел |
| `size` | `'40mm'` | CSS-размер SVG; рисунок масштабируется целиком |
| `fontFamily` | Suisse Intl с запасными | Шрифт подписей |
| `idPrefix` | счётчик | Префикс id в SVG, если на странице несколько графиков |
| `className` | — | Класс элемента `<svg>` |

Шрифт Suisse Intl в пакет не входит: подключите его на странице или установите на компьютере. Без него подписи идут запасным шрифтом (Helvetica, Arial), остальное не меняется.

Другие функции: `readPhotometry` (файл → данные), `renderPolarSvg` (данные → SVG), `polarModel` (масштаб, подписанная дуга, углы — без рисования).

## Версии

Версия задаёт вид графика. Изменение вида — новая версия, обновление эталонов в `tests/expected` и запись в `CHANGELOG.md`. Проекты переходят на новую версию сами, сменой `#v1.0.0` в зависимости.

Разработка: `npm install`, `npm test`, `npm run build`. Папка `dist` хранится в репозитории: так пакет ставится с GitHub без сборки.
