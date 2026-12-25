# Esquema de base de dades - PUBLI*CAT

Document canònic del mapa de base de dades de PUBLI*CAT. Descriu l'estructura real verificada, les relacions principals i les regles que cal preservar quan es modifica schema, RLS o fluxos de dades.

Historial i permisos de Recursos i Vimeo verificats el 2026-12-25 a `publicat_videos` (`tvsafusrasfzubiujavk`). Les xifres dels apartats anteriors es refereixen a la data de cada intervenció.

## Tres migracions aplicades · 2026-12-25

Les tres migracions s’han aplicat a `publicat_videos` el 25 de desembre. Les d’invitacions i ZOOM precedien sis versions ja aplicades. La simulació ampliada va identificar només les tres previstes. Després de l’aplicació, hi ha 58 fitxers i 58 versions registrades. La simulació ordinària confirma que no queda cap migració pendent.

- [Invitacions](../supabase/migrations/20261222101256_activate_verified_invitation.sql). `public.activate_own_invitation()` utilitza la identitat de la sessió i delega en una funció privada amb camí fix. L’usuari només pot activar el seu perfil habilitat en estat `invited`, si coincideixen els correus, Auth ha confirmat l’adreça, hi ha un inici de sessió i s’ha definit la contrasenya. No es retornen dades d’Auth. No es concedeix cap permís general d’edició ni es canvien registres en bloc. `public.invitation_email_available(text)` es reserva al servidor.
- [Pujades de ZOOM](../supabase/migrations/20261222101305_protect_zoom_upload_completion.sql). `zoom_pending_uploads.cleanup_started_at` registra una reserva de neteja. Les funcions `finalize_zoom_upload` i `claim_zoom_upload_cleanup` només són executables pel rol de servei. Bloquegen el mateix tiquet i comproven el seu estat. La primera confirma el recurs i el tiquet en una transacció. La segona rebutja els fitxers en ús i admet reintents després de 15 minuts si una neteja s’interromp. No hi ha cap operació SQL sobre Storage ni sobre vídeos.

- [Referències de Vimeo a Recursos](../supabase/migrations/20261225160539_protect_vimeo_resource_references.sql). `public.resource_vimeo_ids(jsonb)` extreu els identificadors de `item.url` i `item.player`. `public.authorize_vimeo_removal(uuid,text)` comprova tots els usos, inclosos els recursos inactius o restringits. La funció anterior `public.can_remove_vimeo` hi delega. Totes tres són `SECURITY INVOKER` amb `search_path` buit i execució restringida al servei de servidor. El trigger privat `guard_resource_vimeo_links` comprova els enllaços nous després d’inserir o canviar la fitxa. Utilitza el mateix bloqueig transaccional per identificador que l’autorització. No canvia cap política RLS ni actualitza la cua.

Les reversions homònimes a `supabase/rollback/` preserven les activacions completades. La de ZOOM s’atura si queden reserves per revisar. La de Recursos restaura la comprovació original sense la biblioteca i requereix mantenir les baixes desactivades. Vegeu [les proves de laboratori](../supabase/lab/README.md).

## Fonts de veritat

- Aquest document és el mapa canònic de lectura per entendre la BD.
- El SQL exacte viu a `supabase/migrations/`.
- Les verificacions i rectificacions datades viuen a `MEMORIA_PROJECTE.md`.
- Els informes antics moguts a `docs/OBSOLET/` són històrics i no s'han d'usar com a foto actual sense contrastar.

Estat verificat el 2026-07-16:

- Taules públiques: 21.
- Enums públics: 7.
- Migracions locals: 42.
- Versions registrades a `supabase_migrations.schema_migrations`: 42.
- Última migració registrada: `20260716120000_video_retention_and_expiration.sql`.
- Totes les taules públiques tenen RLS activat.

## Convencions

- Schema principal: `public`.
- Identificadors: `uuid`.
- Timestamps: `timestamptz`.
- Naming: taules en plural i `snake_case`.
- Multi-tenant principal: `center_id`.
- El rol i centre autoritzadors surten de `public.users`, no de `user_metadata`.
- Les migracions ja aplicades no s'editen; els canvis nous es fan amb una migració nova.

## Enums

```text
user_role:
  admin_global
  editor_profe
  editor_alumne
  display

onboarding_status:
  invited
  active
  disabled

video_type:
  content
  announcement

video_status:
  pending_approval
  published
  needs_revision

playlist_kind:
  permanent
  weekday
  announcements
  custom
  global
  landing

display_playlist_mode:
  permanent
  weekday

video_retention_policy:
  end_of_school_year
  indefinite
  custom_date
```

## Relacions Principals

```mermaid
erDiagram
  zones ||--o{ centers : agrupa
  centers ||--o{ users : te
  centers ||--o{ videos : publica
  centers ||--o{ hashtags : defineix
  centers ||--o{ playlists : gestiona
  centers ||--o{ rss_feeds : configura
  centers ||--|| display_settings : te
  centers ||--o{ schedule_overrides : programa
  centers ||--o{ ticker_messages : mostra
  centers ||--o{ guest_access_links : genera

  users ||--o{ videos : puja
  users ||--o{ notifications : rep
  users ||--o{ audit_logs : origina

  videos ||--o{ notifications : genera
  videos ||--o{ video_tags : classifica
  tags ||--o{ video_tags : aplica
  videos ||--o{ video_hashtags : classifica
  hashtags ||--o{ video_hashtags : aplica

  playlists ||--o{ playlist_items : conte
  videos ||--o{ playlist_items : apareix
  playlists ||--o{ schedule_overrides : assignada

  rss_feeds ||--o{ rss_items : importa
  rss_feeds ||--o{ rss_rotation_order : ordena
```

Relacions estructurals destacades:

- `zones.id -> centers.zone_id`.
- `centers.id -> users.center_id`, `videos.center_id`, `hashtags.center_id`, `playlists.center_id`, `rss_feeds.center_id`, `display_settings.center_id`, `schedule_overrides.center_id`, `ticker_messages.center_id`.
- `users.id -> videos.uploaded_by_user_id`, `videos.approved_by_user_id`, `videos.shared_by_user_id`, `videos.rejected_by_user_id`, `notifications.user_id`, `playlist_items.added_by_user_id`, `rss_feeds.created_by_user_id`, `schedule_overrides.created_by_user_id`, `audit_logs.user_id`.
- `videos.id -> playlist_items.video_id`, `notifications.video_id`, `video_tags.video_id`, `video_hashtags.video_id`.
- `playlists.id -> playlist_items.playlist_id`, `schedule_overrides.playlist_id`, `ticker_messages.playlist_id`, `playlists.origin_playlist_id`.
- `rss_feeds.id -> rss_items.feed_id`, `rss_rotation_order.feed_id`.

## Taules i Columnes

Tipus abreujats segons Postgres (`bool`, `int4`, `timestamptz`, `jsonb`). Els defaults, checks, indexes i policies exactes són a les migracions.

```text
audit_logs:
  id uuid not null
  user_id uuid
  action text not null
  entity_type text not null
  entity_id uuid
  details jsonb
  ip_address text
  created_at timestamptz not null

centers:
  id uuid not null
  name text not null
  zone_id uuid not null
  logo_url text not null
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

display_settings:
  center_id uuid not null
  show_header bool not null
  show_clock bool not null
  show_ticker bool not null
  ticker_speed int4 not null
  default_playlist_mode display_playlist_mode not null
  standby_message text
  announcement_volume int4 not null
  announcement_mode text not null
  created_at timestamptz not null
  updated_at timestamptz not null

guest_access_links:
  id uuid not null
  token text not null
  center_id uuid not null
  expires_at timestamptz not null
  created_by_user_id uuid
  created_at timestamptz not null
  revoked_at timestamptz

hashtags:
  id uuid not null
  center_id uuid not null
  name text not null
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

notifications:
  id uuid not null
  user_id uuid not null
  type text not null
  title text not null
  message text not null
  video_id uuid
  is_read bool not null
  created_at timestamptz not null

media_cleanup_jobs:
  id uuid not null
  video_id uuid not null
  resource_type text not null
  resource_identifier text not null
  status text not null
  attempts int4 not null
  last_error text
  next_attempt_at timestamptz not null
  completed_at timestamptz
  created_at timestamptz not null
  updated_at timestamptz not null

playlist_items:
  id uuid not null
  playlist_id uuid not null
  video_id uuid not null
  position int4 not null
  added_at timestamptz not null
  added_by_user_id uuid

playlists:
  id uuid not null
  center_id uuid
  name text not null
  kind playlist_kind not null
  is_deletable bool not null
  is_student_editable bool not null
  origin_playlist_id uuid
  created_by_user_id uuid
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

rss_center_settings:
  center_id uuid not null
  seconds_per_item int4 not null
  seconds_per_feed int4 not null
  refresh_minutes int4 not null
  image_height_percent int4 not null
  updated_at timestamptz not null

rss_feeds:
  id uuid not null
  center_id uuid
  name text not null
  url text not null
  is_active bool not null
  last_fetched_at timestamptz
  last_error text
  created_by_user_id uuid
  is_in_rotation bool not null
  error_count int4 not null
  created_at timestamptz not null
  updated_at timestamptz not null

rss_items:
  id uuid not null
  feed_id uuid not null
  guid text not null
  title text not null
  description text
  link text not null
  pub_date timestamptz
  image_url text
  fetched_at timestamptz not null

rss_rotation_order:
  center_id uuid not null
  feed_id uuid not null
  position int4 not null

schedule_overrides:
  id uuid not null
  center_id uuid not null
  date date not null
  playlist_id uuid not null
  created_by_user_id uuid
  created_at timestamptz not null

tags:
  id uuid not null
  name text not null
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

ticker_messages:
  id uuid not null
  center_id uuid not null
  playlist_id uuid
  text text not null
  position int4 not null
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

users:
  id uuid not null
  email text not null
  role user_role not null
  center_id uuid
  full_name text
  phone text
  onboarding_status onboarding_status not null
  is_active bool not null
  invited_at timestamptz
  activated_at timestamptz
  created_by_user_id uuid
  last_invitation_sent_at timestamptz
  created_at timestamptz not null
  updated_at timestamptz not null

video_hashtags:
  video_id uuid not null
  hashtag_id uuid not null

video_tags:
  video_id uuid not null
  tag_id uuid not null

videos:
  id uuid not null
  center_id uuid not null
  zone_id uuid
  title text not null
  description text
  type video_type not null
  status video_status not null
  vimeo_url text not null
  vimeo_id text
  vimeo_hash text
  duration_seconds int4
  thumbnail_url text
  frames_urls jsonb not null
  retention_policy video_retention_policy not null
  delete_on date
  uploaded_by_user_id uuid not null
  approved_by_user_id uuid
  approved_at timestamptz
  is_shared_with_other_centers bool not null
  shared_by_user_id uuid
  shared_at timestamptz
  rejection_comment text
  rejected_at timestamptz
  rejected_by_user_id uuid
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null

zoom_materials:
  id uuid not null
  sequence_id uuid not null
  category text not null
  source_kind text not null
  video_id uuid
  external_url text
  storage_path text
  original_file_name text
  mime_type text
  size_bytes int8
  upload_status text not null
  title text not null
  description text
  position int4 not null
  created_at timestamptz not null
  updated_at timestamptz not null

zoom_pending_uploads:
  id uuid not null
  sequence_id uuid not null
  material_id uuid
  upload_kind text not null
  storage_path text not null
  previous_storage_path text
  original_file_name text not null
  mime_type text not null
  size_bytes int8 not null
  created_by_user_id uuid not null
  expires_at timestamptz not null
  completed_at timestamptz
  created_at timestamptz not null

zoom_sequence_tags:
  sequence_id uuid not null
  tag_id uuid not null

zoom_sequences:
  id uuid not null
  title text not null
  subtitle text
  summary text not null
  context_text text
  objectives_text text
  activities_text text
  recommendations_text text
  duration_text text
  publication_month date not null
  starts_on date not null
  ends_on date not null
  education_level text not null
  status text not null
  published_at timestamptz
  is_featured bool not null
  cover_storage_path text
  cover_file_name text
  cover_mime_type text
  cover_size_bytes int8
  cover_upload_status text not null
  created_by_user_id uuid not null
  deleted_at timestamptz
  storage_deleted_at timestamptz
  created_at timestamptz not null
  updated_at timestamptz not null

zones:
  id uuid not null
  name text not null
  is_active bool not null
  created_at timestamptz not null
  updated_at timestamptz not null
```

## Agrupació Funcional

### Multi-tenant i administració

- `zones`: agrupacions geogràfiques de centres.
- `centers`: tenants principals.
- `users`: perfil aplicatiu 1:1 amb `auth.users`; conté rol, centre i estat d'usuari.
- `guest_access_links`: preparat per accessos temporals; actualment tancat per RLS sense policies.
- `audit_logs`: preparat per auditoria; actualment tancat per RLS sense policies.

### Vídeos i classificació

- `videos`: contingut Vimeo del centre, amb moderació, compartició, metadades Vimeo i `frames_urls` per anuncis/slideshow.
- `videos.retention_policy` controla si el vídeo es conserva fins al 31 de juliol, indefinidament o fins a una data concreta. `delete_on` és l'últim dia inclusiu de conservació.
- `tags`: catàleg global controlat.
- `hashtags`: etiquetes lliures per centre.
- `video_tags`: relació N-M entre vídeos i tags.
- `video_hashtags`: relació N-M entre vídeos i hashtags.
- `notifications`: avisos d'aprovació, rebuig, pendent i revisió associats a usuaris i vídeos.
- `media_cleanup_jobs`: cua privada i durable per eliminar vídeos de Vimeo i fotogrames d'anuncis. No té FK cap a `videos` deliberadament: ha de sobreviure després de l'esborrat local i es processa amb `service_role`.

### Llistes i pantalla

- `playlists`: llistes de tipus `permanent`, `weekday`, `announcements`, `custom`, `global` o `landing`.
- `playlist_items`: vídeos ordenats dins una playlist.
- `schedule_overrides`: assignació d'una playlist a una data concreta per centre; passa per sobre del mode habitual.
- `display_settings`: configuració visual i mode habitual de pantalla (`permanent` o `weekday`) per centre.
- `ticker_messages`: missatges de ticker generals del centre o associats a una playlist `weekday`; el trigger `trg_validate_ticker_message_playlist_scope` força que `playlist_id` apunti a una playlist de dia del mateix centre.

### RSS

- `rss_feeds`: feeds per centre o globals, amb estat de fetch i rotació.
- `rss_items`: items importats de cada feed.
- `rss_center_settings`: configuració RSS per centre.
- `rss_rotation_order`: ordre de rotació de feeds per centre.

### ZOOM del mes

- `zoom_sequences`: contingut pedagògic mensual, estat editorial, portada privada i baixa lògica.
- La [migració 20261222094419](../supabase/migrations/20261222094419_simplify_zoom_sequence_fields.sql) conserva el títol i el resum obligatoris i no buits. Els objectius, les activitats i les recomanacions admeten NULL. L'aplicació conserva `context_text` i `duration_text` només com a dades històriques, sense consultar-les ni actualitzar-les.
- `zoom_sequence_tags`: classificació amb les etiquetes globals existents.
- `zoom_materials`: vídeos compartits, fitxers privats i enllaços externs ordenats.
- `zoom_pending_uploads`: seguiment temporal de pujades TUS signades, amb caducitat de 24 hores.

## RLS i Permisos

Estat verificat:

```text
audit_logs: RLS actiu, 0 policies
guest_access_links: RLS actiu, 0 policies
centers: RLS actiu, 2 policies
display_settings: RLS actiu, 4 policies
hashtags: RLS actiu, 2 policies
media_cleanup_jobs: RLS actiu, 0 policies (només service_role)
notifications: RLS actiu, 3 policies
playlist_items: RLS actiu, 3 policies
playlists: RLS actiu, 3 policies
rss_center_settings: RLS actiu, 3 policies
rss_feeds: RLS actiu, 4 policies
rss_items: RLS actiu, 1 policy
rss_rotation_order: RLS actiu, 2 policies
schedule_overrides: RLS actiu, 4 policies
tags: RLS actiu, 2 policies
ticker_messages: RLS actiu, 4 policies
users: RLS actiu, 5 policies
video_hashtags: RLS actiu, 3 policies
video_tags: RLS actiu, 3 policies
videos: RLS actiu, 5 policies
zones: RLS actiu, 2 policies
```

Regles que cal preservar:

- `admin_global` pot operar globalment.
- `editor_profe` opera dins el seu centre.
- `editor_alumne` crea vídeos propis pendents i només pot corregir els seus vídeos en `needs_revision`.
- `display` no ha de tenir capacitats d'edició.
- Les decisions d'autorització server-side han de consultar `public.users`.
- Les policies RLS han de tenir `USING` i `WITH CHECK` quan hi ha `UPDATE` o `INSERT` sensible.
- La landing pública només ha de servir vídeos publicats, compartits i inclosos a la playlist global corresponent.

## Triggers i Funcions

Funcions públiques principals verificades en revisions recents:

- `assign_lacenet_to_admin_global`
- `create_default_playlists_for_center`
- `notify_pending_video`
- `notify_video_approved`
- `notify_video_needs_revision`
- `notify_video_rejected`
- `notify_video_resubmitted`
- `set_updated_at`
- `set_video_zone_id`
- `sync_user_email`
- `private.normalize_video_retention`
- `private.delete_video_and_queue_cleanup_internal`
- `delete_video_and_queue_cleanup`
- `delete_expired_videos`

Funcions privades de suport RLS:

- `private.current_user_role`
- `private.current_user_center_id`

Criteris de seguretat:

- Les funcions `SECURITY DEFINER` han de tenir `search_path` fixat.
- Les funcions trigger internes no han de ser executables per `PUBLIC`.
- Evita policies que consultin directament la mateixa taula protegida, especialment `users`.

## Storage

Estat verificat el 2026-07-09:

- Bucket detectat: `announcement-frames`.
- `announcement-frames` és públic.
- No s'han detectat policies visibles a `storage.objects`.

Aquest estat s'ha de revisar abans de tocar el flux de fotogrames d'anuncis. `docs/storage.md` encara necessita alineació amb l'estat real d'aquest bucket.

El 22 de desembre de 2026 s’ha confirmat que `zoom-materials` és privat. Les pujades i les descàrregues de ZOOM fan servir URL signades després de verificar els permisos.

## Invariants del Domini

- `center_id` és el límit de tenant per defecte.
- `centers.logo_url` és obligatori. Els centres existents sense logo usen `/logo_videos.png` (PUBLI*CAT) com a valor inicial; els centres nous han de rebre un logo vàlid durant la creació.
- `videos.zone_id` s'ha de derivar del centre.
- Els vídeos d'alumnes comencen com `pending_approval`.
- `needs_revision` representa un retorn a l'alumne perquè corregeixi.
- Els vídeos compartits entre centres han de ser `published`.
- Els vídeos nous tenen `end_of_school_year` per defecte i es conserven fins al primer 31 de juliol que encara no hagi finalitzat.
- Els vídeos anteriors a la introducció de la conservació automàtica queden com a `indefinite`.
- `delete_on` és inclusiu: el cron elimina només files amb una data anterior al dia actual d'`Europe/Madrid`.
- [Caducitat de vídeos](../supabase/migrations/20261225180130_enforce_video_expiration.sql) · La política restrictiva de lectura de `videos` per a `anon` i `authenticated` exclou les dates vençudes sense ampliar permisos de columna. Afecta també el catàleg dels editors. Les llistes ja obertes es tornen a consultar a mitjanit.
- La nova funció `expire_due_videos()`, només per a `service_role`, calcula la data a PostgreSQL, bloqueja les files candidates i omet els vídeos referenciats directament per `zoom_materials.video_id`. La resta passen pel mateix procediment intern de baixa amb motiu `expiration`. La signatura antiga `delete_expired_videos()` conserva el retorn enter. La migració no executa cap baixa ni actualitza la cua.
- Les llistes globals públiques no han d'incloure vídeos no publicats ni no compartits.
- `schedule_overrides` ha de referenciar playlists actives del mateix centre.
- Si no hi ha `schedule_overrides`, `display_settings.default_playlist_mode` decideix entre `permanent` i `weekday`.
- `ticker_messages.playlist_id` només pot apuntar a playlists `weekday` del mateix centre; `NULL` representa el ticker general.
- `rss_rotation_order` ha d'apuntar a feeds existents i coherents amb el centre.

## Punts Oberts

- Decidir i documentar el comportament final de `guest_access_links`.
- Decidir si `audit_logs` es manté tancada sense policies o s'activa amb un flux d'auditoria real.
- Revisar `is_student_editable` en playlists `weekday` i `announcements`.
- Revisar i documentar les policies de Storage per `announcement-frames` o moure la pujada a un endpoint server-side.
- Actualitzar `docs/storage.md` perquè no parli només de buckets antics o opcionals.
- Alinear documents històrics o marcar-los clarament com a no canònics.

## Recursos de Lacenet — 2026-12-22

La [migració 20261222132022](../supabase/migrations/20261222132022_resource_library.sql) crea quatre taules amb RLS i sense accés directe per a `anon` ni `authenticated`.

- `resource_categories` ordena i activa les categories de la biblioteca global.
- `resources.category_id` referencia la categoria. `item` conté la fitxa JSON, l’autoria, la visibilitat, el format i les referències privades. La restricció `resources_item_check` admet els tutorials `llistes`, `visor` i `contingut` amb `teachers: true`. La fitxa no desa l’enllaç ocult de Vimeo. La migració `20261223114404` afegeix `tutorial-visor` i la `20261224091223` afegeix `tutorial-contingut` a `cat-0`. Totes dues incrementen la revisió del catàleg.
- `resource_revision` serialitza l’edició del catàleg per evitar sobreescriptures.
- `resource_uploads` registra el titular, tipus, mida, ruta i estat de cada fitxer o portada. Les referències a Storage es validen a la transacció d’escriptura.

Les funcions `resource_library_read` i `resource_library_write` utilitzen permisos de l’invocador i només són accessibles a l’API amb el rol de servei. L’API determina l’actor a partir de Supabase Auth. Les funcions en tornen a verificar el perfil actiu i el rol a `public.users`. No hi ha relacions amb les taules de ZOOM.

## Mode centre · 23 de desembre de 2026

La [migració del mode centre](../supabase/migrations/20261223102721_center_mode.sql) afegeix `private.admin_center_sessions` amb RLS i sense accés directe de client. Cada fila té un UUID propi, la sessió d’Auth, l’administrador, el centre, l’inici, la caducitat i el final. L’índex parcial permet una sola fila oberta per sessió. Les referències es conserven com a identificadors històrics. Una sessió eliminada d’Auth ja no autoritza l’administrador.

`get_work_profile()` i els dos helpers de RLS comparteixen la resolució del perfil. `switch_center(p_center,p_expected)` serialitza els canvis per sessió. `center_resources()` limita la biblioteca a recursos publicats de categories actives. Les tres RPC són per a usuaris autenticats i no accepten cap identitat d’usuari externa.

S’han adaptat 30 polítiques que llegien directament el perfil, les RPC de baixa de vídeo i de destacat de ZOOM i el filtre de notificacions. `audit_logs` continua sense accés de client. Les entrades i sortides explícites i els triggers de 14 taules registren l’actor, el context, el centre, l’acció i la referència de l’entitat. No és un registre de lectures ni d’operacions externes a Vimeo o Auth.

## Estadístiques dels centres · 2026-12-23

[Migració 20261223111918](../supabase/migrations/20261223111918_center_activity_statistics.sql). Tres taules privades amb RLS i sense accés directe dels clients.

- `private.video_publications` conserva la primera publicació per `video_id` amb `center_id → centers.id`, dia local i indicador d’estimació. El trigger de `videos` captura altes i canvis d’estat, tipus o activitat. La referència al vídeo es conserva sense clau externa perquè les baixes no alterin la sèrie.
- `private.daily_plays` acumula comptadors manuals i de pantalla per dia i centre autor. `private.play_guard` evita repeticions per sessió, vídeo i canal durant un minut en manual i dos segons en pantalla. El següent registre vàlid neteja les marques de més d’un minut.
- Les RPC públiques `center_statistics()` i `record_video_play(uuid,boolean)` són invocadores i requereixen sessió autenticada. Les funcions privades validen el perfil efectiu amb camí de cerca fix. La primera restringeix els agregats a administració global. La segona valida el vídeo, el centre, la compartició i, per a pantalles, la llista local. Els perfils de pantalla no poden sumar reproduccions manuals.

## Històric de Vimeo · 2026-12-23

La [migració 20261223114539](../supabase/migrations/20261223114539_vimeo_daily_statistics.sql) crea `private.vimeo_daily_views` amb RLS i sense permisos directes de client. La clau és el dia de Catalunya i l’ID de Vimeo. Cada fila conserva hora de lectura, ID del vídeo, centre d’origen (`centers.id` amb baixa en cascada) i reproduccions acumulades. L’ID local es conserva sense clau externa perquè una baixa posterior no alteri els totals diaris anteriors.

- `public.save_vimeo_statistics(jsonb)` només admet el rol de servei. La funció amb camí fix encreua els comptadors amb el catàleg actiu i evita duplicats amb un bloqueig transaccional i una sola lectura per dia. En cas de diversos registres pel mateix ID de Vimeo, preval el primer registre elegible.
- `public.vimeo_statistics()` és invocadora. La funció privada restringeix la lectura al perfil efectiu d’administració global. Revalida el catàleg per als rànquings i retorna l’acumulat per dia dels darrers 30 dies fins a l’última mostra. No modifica `private.daily_plays`.
