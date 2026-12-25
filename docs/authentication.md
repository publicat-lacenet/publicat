# Autenticacio i usuaris - PUBLI*CAT

Document curt i canonic del model d'autenticacio. La font d'autoritzacio aplicativa es `public.users`.

## Model

- Supabase Auth gestiona identitat, sessio, invitacions i recuperacio de contrasenya.
- `public.users` guarda el perfil d'app: `id`, `email`, `role`, `center_id`, `onboarding_status`, `is_active`, dades personals i traçabilitat.
- `public.users.id` correspon a `auth.users.id`.
- El trigger `sync_user_email` manté sincronitzat l'email quan cal.
- Els usuaris `admin_global` poden rebre centre per defecte via trigger (`assign_lacenet_to_admin_global`).

## Regla d'Autoritzacio

- Autoritza sempre amb `public.users`.
- No autoritzis amb `user_metadata`.
- `app_metadata` nomes pot ser cache auxiliar si es decideix explicitament; no substitueix comprovacions server-side sensibles.
- Les API routes han de fer `supabase.auth.getUser()` i despres llegir el perfil a `public.users`.
- Si no hi ha perfil actiu o el perfil no te rol/centre coherent, retorna error i no facis fallback autoritzador.

## Fluxos

### Login

1. L'usuari inicia sessio amb Supabase Auth.
2. `/api/auth/me` hidrata el perfil amb `public.users`.
3. El client pot mostrar UI segons rol, pero les accions sensibles es tornen a validar al servidor.

### Invitacio

1. `admin_global` o `editor_profe` crea/invita l'usuari segons el seu abast.
2. Es crea o sincronitza el registre a `public.users`.
3. L'usuari queda `invited` fins completar activacio.
4. En confirmar, passa a `active`.

### Recuperacio de contrasenya

- Supabase Auth gestiona el correu i el callback.
- La recuperacio no ha de canviar rol ni centre.

### Display

- El rol `display` usa sessio autenticada per accedir al mode pantalla.
- Ha de quedar sense capacitats d'edicio a UI, API i RLS.

## Comprovacions del servidor

- `utils/supabase/active-profile.ts` comprova perfil actiu, rol admès i centre obligatori excepte per a administració global. Una consulta fallida o un perfil absent deneguen accés.
- `/api/auth/me` retorna usuari nul sense sessió i HTTP 403 si la sessió no té perfil vàlid. Conserva el format de la resposta per al client, amb rol i centre de la BD. La pàgina d'accés només redirigeix si la sessió té perfil vàlid.
- El proxy protegeix les pàgines privades. El visor de portada `/pantalla/landing` continua sent públic. Les API comproven els permisos independentment del proxy.

## Checklist per Canvis d'Auth

- Comprovar `public.users` com a font de rol i centre.
- Evitar secrets en client.
- Validar `is_active` i `onboarding_status` quan l'accio ho requereixi.
- Mantenir errors d'usuari en catala.
- Actualitzar `MEMORIA_PROJECTE.md` si es canvia una regla d'autoritzacio.

## Canvis dels formularis del 2026-12-22

Els formularis d’invitació i recuperació demanen un mínim de 12 caràcters. El formulari d’accés continua acceptant les contrasenyes existents. Les rutes d’autenticació eviten transmetre l’adreça com a referència. El retorn d’invitació codifica els paràmetres i la recuperació es dirigeix a `/reset-password/confirm`. La resta de retorns de sessió utilitzen `/dashboard`. El tancament comprova l’origen i redirigeix a `/login`.

La configuració de `supabase/config.toml` només correspon a l’entorn local. Desactiva el registre obert, exigeix 12 caràcters i autenticació recent per canviar la contrasenya, i manté la vigència del codi de correu en una hora. El servidor d’Auth allotjat encara admet 6 caràcters i 24 hores. Cal aplicar la política també al servidor per cobrir clients externs.

Abans de canviar Auth allotjat cal confirmar el domini canònic, revisar les plantilles i les adreces exactes de retorn, i provar invitació, recuperació i canvi de contrasenya en un entorn aïllat. Conserveu els enllaços vàlids durant la transició. Reviseu la disponibilitat de protecció de contrasenyes filtrades i prepareu l’alta i la recuperació del segon factor abans d’exigir-lo als administradors. No publiqueu la configuració local amb adreces de bucle local al projecte allotjat.

Referències de Supabase sobre [contrasenyes](https://supabase.com/docs/guides/auth/password-security) i [redireccions](https://supabase.com/docs/guides/auth/redirect-urls).

## Fase 2 amb la migració d’activació aplicada el 2026-12-25

- L’alta verifica el centre i comprova si el correu existeix a Auth o a l’aplicació abans d’enviar la invitació. Una resposta ambigua o un error en la creació del perfil requereix revisar l’alta amb administració. No se suprimeix automàticament cap compte d’Auth. El perfil nou registra autoria i data d’invitació.
- Els reenviaments exigeixen un perfil habilitat, convidat, dins l’abast del gestor, i un compte d’Auth sense confirmar ni ús previ. El servidor reserva cinc minuts amb una actualització condicional abans de demanar el correu. Si el proveïdor no confirma el resultat, es manté l’espera per evitar duplicats.
- L’acceptació, la recuperació i l’inici de sessió amb contrasenya comproven l’activació del propi perfil. Els convidats antics es revisen individualment en aquests fluxos. No s’ha modificat cap estat històric. El rol i el centre de la interfície parteixen d’un estat buit fins que respon `/api/auth/me`. Una resposta anterior a un canvi de sessió es descarta.
- A producció s’ha comprovat que Auth encara utilitza el domini de Vercel i no té `www.publicat.org` a la llista de retorns. Cal verificar la plantilla, els dos dominis i els enllaços antics amb un compte de prova abans de canviar la configuració allotjada.

## Context temporal de centre

La identitat prové de `auth.getUser()`. La funció `get_work_profile()` consulta el perfil actiu de `public.users` i la sessió de Supabase. `/api/auth/me` retorna el rol i centre efectius i, si escau, `centerMode`. La caducitat o la desactivació del centre bloquegen l’accés i permeten tornar a l’administració a `/mode-centre`.

`POST /api/auth/center-mode` rep el camp `centerId`. `DELETE` tanca el context vigent. Es comproven l’origen i la coincidència amb el context del document. Per a noves escriptures, utilitza `apiFetch` al navegador i `createClient(request)` al servidor. La capçalera `x-publicat-context` només permet rebutjar operacions obsoletes. La BD decideix el rol i el centre. Les escriptures de servei del centre han de propagar el context ja comprovat amb `serviceContext`.
