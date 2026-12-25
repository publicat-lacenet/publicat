# Integracio Vimeo - PUBLI*CAT

PUBLI*CAT usa Vimeo per allotjar i reproduir videos. El projecte suporta dues entrades: URL existent de Vimeo i pujada directa via Tus.

## Variables

- `VIMEO_ACCESS_TOKEN`: token server-side.
- `MAX_VIDEO_SIZE_MB`: mida maxima de pujada.
- `ALLOWED_VIDEO_FORMATS` apareix a l’exemple de configuració. El selector i la validació del navegador utilitzen `lib/vimeo/upload-format.ts` i no llegeixen aquesta variable.
- `VIMEO_UPLOAD_CHUNK_SIZE_MB`: mida de chunk Tus.

No exposis mai `VIMEO_ACCESS_TOKEN` al client.

## URL Vimeo

Flux:

1. L'usuari introdueix una URL de Vimeo.
2. `app/api/vimeo/validate/route.ts` valida la URL i consulta Vimeo.
3. Es guarden metadades: `vimeo_url`, `vimeo_id`, `vimeo_hash`, `thumbnail_url`, `duration_seconds`.

Regles:

- Conserva `vimeo_hash` per videos unlisted.
- Rebutja URLs no Vimeo o videos no accessibles.
- Les decisions de permisos han de llegir perfil de `public.users`.

## Pujada Directa

El formulari admet MP4, MOV, AVI, MKV i WebM. Per a AVI s’accepten `video/avi`, `video/x-msvideo` i `video/msvideo`. Amb un tipus buit o `application/octet-stream` cal l’extensió `.avi`. El selector i l’arrossegament comproven la signatura RIFF i AVI dels primers 12 bytes abans de demanar el tiquet. Aquesta comprovació local no valida el còdec ni substitueix els controls del servidor.

Vimeo [inclou AVI al seu editor](https://help.vimeo.com/hc/en-us/articles/12426745064721-How-to-add-and-manage-media-in-the-video-editor) i [recomana MP4 o MOV en general](https://help.vimeo.com/hc/en-us/articles/12426058107409-About-preparing-video-file-for-upload). Si el servei indica un error de transcodificació, el formulari interromp l’espera i recomana convertir el vídeo a MP4 amb H.264.

Fitxers principals:

- `app/api/vimeo/upload/ticket/route.ts`
- `app/api/vimeo/status/[videoId]/route.ts`
- `app/components/videos/VideoUploader.tsx`
- `app/components/videos/VideoFormModal.tsx`

Flux:

1. Client demana ticket Tus al servidor.
2. Servidor crea ticket a Vimeo amb `VIMEO_ACCESS_TOKEN`.
3. Client puja el fitxer a Vimeo via Tus.
4. Client consulta `/api/vimeo/status/[videoId]`.
5. El video nomes es considera complet quan Vimeo diu que es reproduible i ja hi ha thumbnail real.
6. El formulari guarda metadades i, si escau, `frames_urls`.
7. El formulari guarda també la política de conservació del vídeo.

## Camps de BD

- `videos.vimeo_url`: URL completa.
- `videos.vimeo_id`: ID Vimeo.
- `videos.vimeo_hash`: hash unlisted.
- `videos.thumbnail_url`: thumbnail Vimeo.
- `videos.duration_seconds`: durada.
- `videos.frames_urls`: fotogrames per mode anunci/slideshow.
- `videos.retention_policy`: conservació fins al 31 de juliol, indefinida o fins a una data concreta.
- `videos.delete_on`: últim dia inclusiu de conservació quan hi ha eliminació programada.

## Eliminació i neteja

- L'eliminació manual i la caducitat automàtica comparteixen la mateixa funció interna de BD.
- La baixa local elimina les relacions dependents, reindexa les playlists i posa a `media_cleanup_jobs` el Vimeo i els fotogrames que cal retirar.
- El cron diari de RSS pot reprendre fins a cinc baixes de Vimeo amb marca `ready` i data de reintent vençuda. La neteja programada de captures i la purga de ZOOM segueixen en pausa en producció.
- La [reactivació de la caducitat](rss-system.md#cron-i-caducitat-dels-vídeos) requereix aplicar primer la migració i després configurar i desplegar el canvi. A partir de la mitjanit posterior al darrer dia de conservació a Catalunya, la BD deixa de servir el vídeo. La tasca diària retira la fitxa i els elements de llista encara que siguin de centres diferents. Les llistes es conserven. Una referència directa a ZOOM ajorna la baixa i es torna a comprovar a la propera execució.
- La caducitat no acredita la propietat d’un fitxer. Si no hi ha tiquet de pujada verificat, la retirada del catàleg no comporta esborrar-lo de Vimeo. Reviseu `vimeo_review` al registre de l’execució. Cal comprovar la procedència i els usos abans de decidir sobre aquests casos. No reclassifiqueu la cua històrica.
- Si la baixa local ja s’ha completat, un error extern no la desfà. La web només confirma l’acceptació de Vimeo quan s’ha desat el resultat del fitxer concret.

## Baixes de Vimeo · 25 de desembre de 2026

**Només pujades noves acreditades a producció.** La [migració de procedència](../supabase/migrations/20261222083724_guard_future_vimeo_deletions.sql) està aplicada. No s’ha de donar permís de baixa a `VIMEO_ACCESS_TOKEN`.

### Com generar una credencial separada

1. Amb el compte titular dels vídeos, obre [les aplicacions de Vimeo](https://developer.vimeo.com/apps) i tria l’aplicació actual de PUBLI*CAT.
2. A **Authentication → Generate Access Token**, tria **Authenticated (you)**.
3. Selecciona **private** i **delete**. Deixa **public** si està premarcat. No seleccionis altres permisos. El servidor rebutja permisos addicionals.
4. Prem **Generate** i guarda el valor de **Personal Access Tokens** en un gestor de contrasenyes. No el copiïs al xat, al repositori ni a la carpeta sincronitzada. [Instruccions de Vimeo](https://help.vimeo.com/hc/en-us/articles/12427789081745-How-to-generate-a-personal-access-token).

### Integració local de Windows i diagnòstic

El servidor local utilitza `VIMEO_DELETE_SOURCE=windows-dpapi` i `VIMEO_DELETE_ENABLED=false` a `.env.local`. El valor del token nou es conserva xifrat a `%LOCALAPPDATA%\Publicat-Lacenet\vimeo-delete.dpapi`, fora del projecte. Es llegeix sota el mateix perfil de Windows. La credencial desxifrada passa en memòria pel procés del servidor. El mode local rebutja configuracions amb un segon valor simultani a `VIMEO_DELETE_TOKEN`, altres plataformes i Vercel. No hi ha cap canvi automàtic de font.

Amb Node 24, `npm run vimeo:check` llegeix la configuració local i només permet GET a `https://api.vimeo.com/oauth/verify`. Comprova que els tokens són diferents i pertanyen al mateix compte, que el de pujada té `private` i `upload` sense `delete`, i que el segon té exactament `public`, `private` i `delete`. No consulta la BD ni cap vídeo. Administració → Estadístiques → Baixes noves de Vimeo només comprova la presència de la credencial. No la desxifra ni la valida. Si falta la migració o falla la consulta, indica que els recomptes no estan disponibles.

La baixa requereix `VERCEL_ENV=production` i `VIMEO_DELETE_ENABLED=true`. `VIMEO_DELETE_TOKEN` és un secret exclusiu de producció de Vercel. Amb les baixes activades, `npm run build` valida els dos permisos i el compte amb GET. Un error atura la publicació. El servidor repeteix les comprovacions abans de la baixa. Per pausar les baixes, configureu el commutador a `false` i torneu a desplegar. No hi ha reclassificació de feines antigues.

### Protecció de les consultes de pujada

La signatura de consulta caduca a les 24 hores i vincula vídeo, usuari i centre. Es genera al servidor amb una clau derivada de la credencial de pujada. Un canvi de credencial invalida els tiquets en curs. Només s’envia al navegador del sol·licitant i es retorna a la capçalera de la consulta. Es mantenen les comprovacions de sessió i perfil actiu. Els tiquets previs a aquest canvi no serveixen per a la ruta nova. Abans d’un desplegament cal deixar acabar les pujades en curs i actualitzar la pàgina. No es registren URL privades, hashes o tiquets a la consola del carregador.

### Què es pot retirar

- L’alta d’un tiquet Tus registra l’identificador rebut de Vimeo, el centre i l’usuari autenticat. La vinculació exigeix el mateix autor, centre, identificador i URL coherent dins de les 24 hores. Si falla el registre mentre les baixes estan actives, no es lliura l’enllaç de pujada.
- La baixa manual o la substitució en una correcció han de generar la feina en la mateixa transacció que desvincula l’original. Les feines històriques, les pujades anteriors i els simples enllaços queden fora.
- Cada intent reserva una feina. Es comproven el titular dels dos tokens, el titular del vídeo i les referències al catàleg, les URL externes de ZOOM, els enllaços RSS i la biblioteca compartida de Recursos. La verificació local i la petició remota no són atòmiques. No es detecten usos en webs alienes, redireccions externes ni totes les variants d’URL.
- Només un HTTP 204 es registra com a baixa acceptada. No acredita la destrucció física immediata. Vimeo descriu [un període de recuperació de 30 dies](https://help.vimeo.com/hc/en-us/articles/48519439830289-Recently-deleted-how-to-recover-your-videos) per als vídeos enviats a la paperera. Cal confirmar el comportament del compte per a les baixes per API.
- Davant 401, 403, 404, dubtes sobre l’ús o un DELETE sense resposta fiable, s’atura la feina. Els errors temporals de lectura i els 429 tenen fins a tres intents, amb esperes de 24 i 48 hores. **Administració → Estadístiques → Baixes noves de Vimeo** mostra els recomptes nous, amb avís de bloquejos i reserves interrompudes de més de 15 minuts.

### Recursos compartits · migració aplicada el 25 de desembre de 2026

L’aplicació nova exigeix la funció `authorize_vimeo_removal` de la [migració de Recursos](../supabase/migrations/20261225160539_protect_vimeo_resource_references.sql). Si falta, falla o no retorna explícitament `true`, el servidor no sol·licita la baixa a Vimeo. La comprovació anterior també està protegida. No s’han d’habilitar baixes en cap versió que no verifiqui aquestes referències.

La comprovació inclou els enllaços i reproductors de la biblioteca compartida, encara que la fitxa sigui un esborrany, estigui reservada al professorat o pertanyi a una categoria inactiva. Es compara l’identificador complet del camí de Vimeo. Els paràmetres i el hash privat no formen part de la identificació. Els tutorials integrats tenen identificadors propis fora del flux de pujades acreditades. No es llegeixen fitxers adjunts, descripcions lliures ni catàlegs locals de desenvolupament.

El servidor confirma la reserva `processing` abans de la comprovació final. En escriure un enllaç nou i en autoritzar la baixa, PostgreSQL pren el mateix bloqueig transaccional per identificador. Si la fitxa ja enllaça el vídeo, la baixa queda bloquejada per revisar. Si es vol afegir un enllaç durant la baixa o després de l’acceptació, la biblioteca rebutja el canvi amb HTTP 409. Es permet editar la fitxa anterior o retirar-ne l’enllaç. Treure l’última referència no reactiva automàticament cap feina bloquejada.

## Seguretat i Deute

- Els endpoints Vimeo han de validar rol (`admin_global`, `editor_profe`, `editor_alumne`) i bloquejar `display`.
- No registrar en logs tokens, links privats, hashes o respostes completes de Vimeo.
- Rate limiting/ownership del flux de pujada continua sent punt a revisar.

## Fora de l'Estat Actual

- Cache local de thumbnails en Storage: no forma part de l'estat verificat actual i s'ha mogut a documentacio obsoleta.
- Webhooks Vimeo: no documentats com a flux actiu.

## Sincronització diària de reproduccions

Vercel programa `GET /api/cron/vimeo-statistics` a les 02.00 UTC independentment del manteniment RSS. Requereix `CRON_SECRET` com a Bearer i utilitza el token de lectura i pujada de Vimeo. Només s’accepten vídeos del titular de `/me`. Es llegeix `/me/videos` en pàgines de 100 amb els camps URI, titular i `stats.plays`. Una resposta incompleta, un duplicat, un error o un comptador invàlid cancel·len l’escriptura. La darrera lectura vàlida queda disponible. Es pot repetir l’execució autoritzada sense duplicar dades.

El servidor desa el lot mitjançant la [funció de servei](database.schema.md#històric-de-vimeo--2026-12-23). Les consultes d’administració llegeixen Supabase i no fan peticions a Vimeo. Els comptadors poden incloure reproduccions externes i el paràmetre DNT dels reproductors de pantalla pot limitar la informació recollida. No equivalen a espectadors únics ni a passis de PUBLI*CAT.
