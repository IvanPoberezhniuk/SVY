# SVY — підсвічування UI

Монтаж: `video/kdenlive/SVY.kdenlive`; тривалість 06:05.433. Окрема доріжка **Highlights** між відеорядом і заставками. 51 змістовий акцент, 65 кліпів, 41 PNG-маска. Напівпрозорий чорний (55%), прозорі вирізи з відступом 16 px на 4K (8 px на 1080p), скруглення за формою. Поява/зникнення 7 кадрів; маски статичні, штучний плавний зум видалено.

## Безперервний backdrop

Затінення не зникає при зміні акценту в одній групі: 15 груп, 26 коротких проміжків об’єднано; під час скролу Status виріз охоплює всю центральну панель. Поява/зникнення лише на межах груп. Довгі проміжки та заставки залишено без масок.

## Status — уточнення після перегляду

- 03:33.100–03:46.200: стоп-кадр перед скролом, повністю видно GPS, таблицю супутників і sky plot.
- 03:31.900–03:37.733: GPS; 03:37.967–03:40.433: таблиця супутників; 03:40.667–03:46.200: sky plot.
- 03:46.200: продовження вихідного скринкасту з того самого кадру; 03:49.500–03:51.800: акцент на Events / Device Log.
- Без зсуву аудіо та інших секцій.

## Таймкоди (попередній перелік, Status оновлено вище)

| Початок | Кінець | Елемент |
|---|---|---|
| 00:41.400 | 00:44.433 | USB and Bluetooth |
| 00:44.933 | 00:46.400 | USB full access |
| 01:00.033 | 01:03.600 | USB connection |
| 01:08.700 | 01:10.600 | Live map |
| 01:10.600 | 01:13.400 | Live status bar |
| 01:13.633 | 01:17.200 | Live access point table |
| 01:17.633 | 01:19.633 | Live map controls |
| 01:22.167 | 01:26.100 | Status bar |
| 01:26.333 | 01:35.767 | GPS indicator |
| 01:36.300 | 01:39.300 | Scan indicator |
| 01:39.700 | 01:44.367 | Recording indicator |
| 01:44.967 | 01:48.200 | Memory and link |
| 01:48.433 | 01:52.867 | Status color indications |
| 01:59.033 | 02:06.067 | Map and observations |
| 02:08.000 | 02:11.600 | Signal marker colors |
| 02:30.500 | 02:33.800 | Map and recording buttons |
| 02:35.533 | 02:37.800 | Fit map and view controls |
| 02:38.000 | 02:40.267 | Map style and 2D/3D options |
| 02:42.200 | 02:46.600 | Resulting 3D map view |
| 02:54.600 | 03:01.100 | Access point table |
| 03:02.600 | 03:07.467 | Access point fields |
| 03:07.700 | 03:10.233 | Sort and search |
| 03:10.800 | 03:12.700 | Select AP from session table |
| 03:12.700 | 03:16.233 | Selected AP and point card |
| 03:16.233 | 03:19.667 | Double-click map focus |
| 03:19.667 | 03:21.633 | Focused AP and details |
| 03:25.433 | 03:28.500 | Detailed status view |
| 03:31.900 | 03:34.000 | GPS detail panel |
| 03:37.967 | 03:40.433 | Visible satellite table |
| 03:46.433 | 03:48.400 | Events and device log |
| 03:58.500 | 04:02.367 | Sessions list and tab |
| 04:03.000 | 04:07.433 | Open and download actions |
| 04:09.400 | 04:11.233 | Encrypted key and status columns |
| 04:21.033 | 04:22.867 | Opened session |
| 04:30.000 | 04:30.433 | Session AP table before resizing |
| 04:31.533 | 04:32.267 | Session AP table resized |
| 04:32.400 | 04:34.533 | Session map route |
| 04:38.667 | 04:39.533 | Export button |
| 04:39.533 | 04:41.033 | Export menu |
| 04:51.000 | 04:55.467 | Playback controls |
| 04:55.900 | 04:57.133 | Play button |
| 04:57.133 | 04:59.567 | Playback map and timeline |
| 04:59.967 | 05:04.767 | Playback timeline |
| 05:05.167 | 05:07.500 | Seek timeline |
| 05:07.500 | 05:08.900 | Pause controls |
| 05:08.900 | 05:10.467 | Playback speed |
| 05:21.067 | 05:22.867 | Settings tab |
| 05:28.100 | 05:35.200 | Owner encryption key |
| 05:35.600 | 05:37.533 | Appearance |
| 05:37.533 | 05:38.533 | Scanning |
| 05:38.533 | 05:39.500 | Bluetooth settings |

## Межі перевірки

- Не змінював аудіо, основне відео, заставки або секції. Відсутні на відповідному кадрі UI-елементи не виділяв: Bluetooth на телефоні, GPS popover, картка точки в частині Map, фактичне введення ключа/розшифрування. Для цих місць потрібне уточнення відеоряду.
- Координати перевірено за кадрами запису, а прозорість — коротким тестовим рендером MLT та контрольними композитами. Не перевіряв у GUI Kdenlive. Для динамічно змінюваних панелей потрібна остаточна ручна перевірка.
- Резервна копія: `video/cache/SVY-before-highlights.kdenlive`. Маски: `video/assets/overlays/highlights/`. Дані позицій: `video/edit-notes/highlights.json`.
