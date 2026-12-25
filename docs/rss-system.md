# Sistema RSS - PUBLI*CAT

Document viu del sistema RSS real: feeds, items importats, configuracio per centre, ordre de rotacio i cron d'actualitzacio.

## Taules

- `rss_feeds`: feed RSS/Atom, pot ser de centre o global. Camps clau: `center_id`, `name`, `url`, `is_active`, `is_in_rotation`, `last_fetched_at`, `last_error`, `error_count`.
- `rss_items`: items importats d'un feed. Camps clau: `feed_id`, `guid`, `title`, `description`, `link`, `pub_date`, `image_url`, `fetched_at`.
- `rss_center_settings`: configuracio per centre: `seconds_per_item`, `seconds_per_feed`, `refresh_minutes`, `image_height_percent`.
- `rss_rotation_order`: ordre dels feeds en rotacio per centre.

## API i Fluxos

- `GET /api/rss`: llista feeds i items visibles.
- `POST /api/rss`: crea feed, valida i fa fetch inicial d'items.
- `GET/PATCH/DELETE /api/rss/[id]`: consulta, actualitza o elimina feed.
- `POST /api/rss/validate`: valida un feed sense guardar-lo.
- `POST /api/rss/[id]/retry`: reintenta fetch d'un feed.
- `GET/PATCH /api/rss/settings`: configuracio per centre.
- `GET/POST /api/rss/rotation`: lectura i reordenacio de rotacio.
- `GET /api/cron/fetch-rss` actualitza els canals i pot executar operacions de manteniment.

## Cron i caducitat dels vídeos

- En tots els entorns, inclòs el desenvolupament, `CRON_SECRET` ha d'estar configurat.
- El cron requereix header `Authorization: Bearer <CRON_SECRET>`.
- L’actualització RSS i l’arxivament de ZOOM funcionen independentment dels tres controls. Quan falten o són diferents de `true`, queden desactivades les operacions següents.
- La caducitat requereix la migració `20261225180130` i el desplegament amb `CRON_VIDEO_EXPIRATION_ENABLED=true`, `VERCEL_ENV=production` i `NODE_ENV=production`. Amb aquesta configuració, el cron diari de les 00.00 UTC crida `expire_due_videos()`. No executeu el cron real com a prova.
- El resultat `expired_videos` separa fitxes retirades (`deleted`), referències directes de ZOOM protegides (`protected_zoom`) i retirades amb identificador de Vimeo sense una baixa acreditada preparada (`vimeo_review`). Aquest darrer recompte pot incloure fitxers reutilitzats. Una fallada de la funció retorna HTTP 500 després de processar RSS. No hi ha cap reintent per una via alternativa.
- La pausa del cron conserva el filtre RLS una vegada aplicada la migració. Per aturar noves baixes del catàleg, desactiveu el commutador i torneu a desplegar. La cua de Vimeo acreditada té un control independent.
- `CRON_MEDIA_CLEANUP_ENABLED` i `CRON_ZOOM_CLEANUP_ENABLED` continuen bloquejats en producció. La caducitat no activa les purgues de captures ni de fitxers de ZOOM.
- Sense `CRON_SECRET` retorna 503. Si la credencial és incorrecta o absent retorna 401. En tots dos casos surt abans de crear el client privilegiat.

## Permisos

- `admin_global` pot operar globalment.
- `editor_profe` gestiona RSS del seu centre.
- `display` nomes llegeix el necessari per pantalla.
- `editor_alumne` no hauria de gestionar RSS.

Nota: algunes rutes encara fan fallback a `user_metadata`; es deute pendent i no canvia la regla canonica.

## Seguretat i Punts Oberts

- La validacio URL ha de rebutjar SSRF: localhost, IPs privades, link-local i redirects perillosos.
- Cal revisar timeouts, mida maxima de resposta i nombre de redirects.
- Cal netejar o sincronitzar `rss_rotation_order` quan un feed es desactiva.
- Cal provar cron amb secret absent, incorrecte i correcte.
