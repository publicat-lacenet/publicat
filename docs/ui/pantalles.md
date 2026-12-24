# Pantalles i navegacio - PUBLI*CAT

Resum curt i viu de les pantalles principals. Els documents UI llargs antics s'han mogut a `docs/OBSOLET/ui/`.

## Navegacio Principal

- **Visor** (`/pantalla/config`): configuració de la pantalla. La previsualització és a `/visor` i el mode de pantalla a `/pantalla`.
- **Contingut** (`/contingut`): gestio i revisio de videos.
- **Llistes** (`/llistes`): mode habitual, playlists, items i calendari.
- **RSS** (`/rss`): feeds, configuracio i rotacio.
- **Obre els ulls** (`/zoom`): icona d’un ull amb raigs. Proposta destacada, propostes vigents i arxiu didàctic.
- **[Recursos](recursos.md)** (`/recursos`): biblioteca permanent i independent d’Obre els ulls. Categories a Administració → Recursos.
- **Usuaris** (`/usuaris`): gestio d'usuaris del centre.
- **Administració** (`/admin`): centres, zones, usuaris globals i landing.

La navegacio ha de mantenir-se coherent amb `app/components/layout/AppSidebar.tsx`.

## Idioma de la interfície

Obre **Tradueix** amb la icona del globus terraqüi. Tria **Castellano**, **English** o **Aranés**. Per tornar al català, tria **Català (original)**. La marca indica la llengua activa.

El navegador recorda la tria a la portada, als formularis d’accés, invitació i recuperació de contrasenya i dins de l’aplicació. A la capçalera interna, **Tradueix** i **Accessibilitat** són a l’esquerra del perfil. En mòbil es mostren les icones. També hi són al mode centre, a la configuració del Visor i a la previsualització. La pantalla informativa a pantalla completa queda fora d’aquests ajustos.

El canvi és immediat i conserva els filtres i les dades escrites als formularis. Amb el teclat, fes servir Tab per recórrer les opcions, Retorn per seleccionar i Esc per tancar el menú. Els continguts dels centres, els noms, els vídeos i els documents conserven la llengua original. Alguns missatges de validació i del servidor poden aparèixer en català.

## Accessibilitat

A la portada, als formularis d’accés i a la capçalera interna, obre **Accessibilitat** amb el botó de la persona dins d’un cercle. En pantalles petites només es mostra la icona.

- Ajusta la mida del text, l’interlineat i l’espai entre lletres amb els botons de menys i més.
- Activa el contrast alt, el ressaltat dels enllaços o el mode de lectura. Aquest últim dona més espai als paràgrafs, en limita l’amplada i atura el desplaçament automàtic dels centres.
- Els canvis s’apliquen al moment i es desen al navegador. Si comparteixes l’ordinador, pots triar **Restableix-ho tot** per recuperar els valors inicials.
- Amb el teclat, fes servir Tab per recórrer els controls i Esc per tornar al botó. **Fet** també tanca el panell.

Els ajustos no es traslladen a les pantalles informatives dels centres.

## Rols

- `admin_global`: totes les seccions, inclosa la gestió d’Obre els ulls.
- `editor_profe`: Visor, Contingut, Llistes, RSS, Obre els ulls, Recursos i Usuaris del centre.
- `editor_alumne`: Visor, Contingut, Llistes editables segons configuració, Obre els ulls i Recursos.
- `display`: mode passiu de pantalla, sense edicio.

## Pantalles

### Contingut

- A la capçalera, «Vídeo tutorial» obre «Com gestionar el contingut» en una pestanya nova. El professorat editor i l’administració global amb perfil actiu també el poden veure a Recursos. L’accés es comprova al servidor en carregar la pàgina i en obrir el vídeo.

- Graella de videos.
- Filtres per estat, centre/zona, tags i hashtags.
- Alta per URL Vimeo o pujada directa.
- Moderacio de pendents i revisio de videos d'alumnes.

### Llistes

- «Vídeo tutorial» obre Vimeo en una pestanya nova. Només els administradors globals i el professorat editor actius tenen accés al tutorial de l’Enric. L’alumnat editor amb llistes editables necessitarà un tutorial propi.
- Llista permanent, llistes per dia de la setmana, llistes amb calendari, Anuncis i globals.
- Afegir, treure i reordenar videos.
- Selector de mode habitual (`permanent` o `weekday`) i calendari amb `schedule_overrides`.
- Ticker per dia dins de cada llista `weekday`; si un dia no en té, el display usa el ticker general configurat al Visor.
- Pendent: tancar regla final de `is_student_editable`.

### Pantalla/Visor

- A «Configuració de Pantalla», el botó «Vídeo tutorial» al costat de «Previsualitzar» obre «Com configurar el visor» en una pestanya nova. Només apareix per a professors editors i administradors globals. També es pot veure a Recursos.

- Reproduccio de playlist principal segons calendari i mode habitual.
- Zona d'anuncis.
- RSS.
- Ticker general i configuracio visual segons `display_settings`; el ticker general actua com a reserva dels tickers per dia.

### RSS

- Crear i validar feeds.
- Veure estat/errors.
- Configurar intervals i altura d'imatge.
- Reordenar rotacio.

### Obre els ulls

- `/zoom`: proposta destacada, altres propostes vigents i estat buit amb accés a l'arxiu.
- A la targeta destacada i a la capçalera de la fitxa, la portada ocupa el 40 % de l'amplada i el text el 60 %. En mòbil, la portada queda damunt del text. La imatge es mostra sencera, sense ampliar-la i amb una alçada màxima de 300 px.
- L'editor recomana una portada de 1280 × 720 px (16:9). Abans de pujar-la, comprova que el costat llarg tingui almenys 800 px i el curt 450 px. Si és massa petita, indica les dimensions del fitxer seleccionat.
- `/zoom/arxiu`: cerca textual i filtres per any, mes, etiqueta global i nivell.
- `/zoom/[id]`: fitxa pedagògica, materials agrupats, descàrregues individuals i indicador d'arxivada. La fitxa i el PDF mostren el resum i només els apartats opcionals amb text. Els títols dels apartats pedagògics utilitzen el turquesa fosc `#0F7F7B`.
- L'editor demana títol, mes, nivell educatiu, resum i almenys una etiqueta. El subtítol, els objectius, les activitats i les recomanacions són opcionals. La portada és necessària per publicar.
- `/zoom/nova` i `/zoom/[id]/editar`: gestió exclusiva de l'`admin_global`, incloent portada, publicació, destacada i materials ordenables.
- El ZIP complet inclou la fitxa PDF, portada i fitxers pujats; els vídeos i enllaços externs es documenten com a enllaços dins del PDF.
- El rol `display` no veu l'entrada del menú ni pot accedir a les rutes.

### Usuaris

- `editor_profe` gestiona usuaris del seu centre.
- `admin_global` gestiona usuaris globalment des d'Admin.
- Invitacions, reenviament i desactivacio.

### Admin

- Centres i zones.
- Usuaris globals.
- Landing publica/global.

### Landing publica

- Hero del projecte i reproduccio de la playlist global.
- Franja automatica de centres participants entre el hero i la visio pedagogica.
- La franja usa un degradat fosc visible des del gris `#374151` de l'engranatge «PER QUÈ?» fins a `#6B7280`, amb titol i recompte en blanc i una unica banda clara continua.
- Els centres no es mostren com a targetes individuals; formen visualment una sola xarxa, actualitzada des de la BD i amb desplacament tactil en mobil.
- El moviment es pausa amb hover/focus i es desactiva quan l'usuari prefereix reduir animacions.

## Guia Visual

La font visual continua sent `docs/ui/guia-estil.md`.

## Mode centre

A Administració → Centres, tria **Entrar com a centre** a la fila d’un centre actiu. S’obre Contingut amb la vista de professor editor. La capçalera groga identifica el centre i recorda que els canvis són reals. **Tornar a l’administració** recupera la pestanya Centres. Per canviar de centre, torna primer a Administració.

Les pestanyes de la mateixa sessió es recarreguen en canviar de centre. Desa la feina abans de canviar. Al cap de dues hores o si es desactiva el centre, cal sortir explícitament del mode. Els canvis ja desats es conserven.

## Estadístiques

A **Administració → Estadístiques**, l’administrador global pot comparar els centres actius durant les últimes 4 o 12 setmanes o el curs actual. Es compta la setmana en curs fins avui, de dilluns a diumenge, amb l’hora de Catalunya. Cada vídeo de contingut es compta una vegada quan es publica, encara que després es retiri. Per als vídeos publicats disponibles en iniciar el registre s’utilitza la data d’aprovació o, si falta, la de creació com a aproximació.

- El rànquing permet triar vídeos publicats, setmanes amb alguna publicació o visualitzacions manuals. Els empats comparteixen posició. Els centres amb zero es mostren sense posició. Selecciona un centre per veure'n el detall setmanal.
- La participació global i per zona indica quants centres han publicat algun vídeo en el període. La línia i el mapa de calor cobreixen els mesos del curs des de setembre.
- La col·laboració mostra el catàleg actual. Un vídeo compartit que figura en diverses llistes actives de centres diferents del propietari compta com un sol vídeo reutilitzat. S’exclou la llista global.
- Des del 23 de desembre de 2026 es mesuren els inicis manuals a Contingut i els passis automàtics de la pantalla principal per separat. Tots dos s’atribueixen al centre autor. No es mesuren espectadors únics ni reproduccions externes. S’exclouen anuncis, portada pública, Visor de prova i contingut pendent.
- Les incidències de les baixes noves de Vimeo es consulten al final, sense accions de manteniment.

### Visualitzacions de Vimeo i activitat de PUBLI*CAT

A Administració → Estadístiques → Visualitzacions, tria una de les dues fonts.

- **Històric Vimeo** mostra les reproduccions acumulades dels vídeos propis sincronitzats, publicats i actius. Inclou el rànquing de centres, els deu vídeos més vistos, el percentatge de vídeos amb alguna reproducció per centre i l’evolució de l’acumulat dels últims 30 dies des de la primera lectura. Un guió indica que el centre no té vídeos sincronitzats. Un zero indica que té vídeos però cap reproducció. Les altes i les baixes poden fer variar el total. La data de l’última lectura es mostra en hora catalana.
- **Activitat PUBLI*CAT** manté els períodes de 4 i 12 setmanes i curs actual. El rànquing compta els inicis manuals a Contingut i el detall separa els passis automàtics de la pantalla.

Les fonts es poden solapar i no se sumen. Vimeo no permet atribuir l’acumulat a un període anterior a la primera lectura ni distingir els inicis manuals dels automàtics.
