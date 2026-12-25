# Prova local del pas 2 de Supabase

La prova executa la migració `20261221115606`, la reversió i una segona aplicació en PostgreSQL en memòria. El procés de prova no es connecta a Supabase, Vimeo ni Storage. Només s'ha d'utilitzar un catàleg de confiança, perquè el laboratori executa les definicions SQL que conté.

## Preparació

1. Crear una carpeta privada buida fora del repositori i de qualsevol directori sincronitzat. Copiar-hi `verify-active-profiles.mjs`.
2. En un entorn de confiança amb les **43 migracions prèvies**, inclosa ZOOM, executar només la consulta de lectura de `active-profiles-catalog.sql`. Desar el valor JSON de la columna `catalog` com a `catalog.json` al costat de l'script, sense embolcall de files. Conté metadades i definicions de funcions. No desar-lo a Git. La prova comprova la mida del catàleg de referència per detectar canvis abans de validar els permisos.
3. Amb Node 24, des de la carpeta privada, executar aquestes comandes substituint el camí pel del checkout que conté els dos SQL.

```powershell
npm install --prefix . --ignore-scripts --no-audit --no-fund --save-exact @electric-sql/pglite@0.3.16
node ./verify-active-profiles.mjs 'C:\ruta\al\repositori'
```

## Cobertura

- Reprodueix columnes, tipus enumerats, permisos de taula i columna, 62 polítiques i cinc funcions. Simula `auth.uid()` amb un identificador local i canvia entre els rols PostgreSQL `anon` i `authenticated`.
- Compara la visibilitat dels perfils actius abans i després en 22 taules. Comprova els quatre rols d'aplicació, dos centres, permisos anònims, perfils absents, inactius o incomplets, autoria, estats de revisió, ZOOM i el canvi d'activitat dins una sessió.
- Substitueix la funció interna d'eliminació per un comptador de crides. Les revisions només generen treballs ficticis en memòria. Compara funcions, polítiques i permisos després de la reversió.
- No reprodueix totes les restriccions, triggers, propietaris, concurrència, PostgREST ni sessions Auth reals. El resultat no substitueix la integració en una còpia aïllada completa.

## Prova complementària amb triggers

Per provar les dues migracions i les reversions en ordre invers, copieu també `verify-triggers.mjs` a la carpeta privada. Executeu la consulta de metadades `active-profiles-schema.sql` sobre el mateix catàleg de confiança de 43 versions i deseu només el valor de la columna `extra` com a `schema.json`. Mantingueu els dos JSON fora de Git.

```powershell
node ./verify-active-profiles.mjs 'C:\ruta\al\repositori' --schema
```

Aquesta modalitat reprodueix els valors per defecte, la nul·labilitat, 108 restriccions, 35 índexs addicionals, 25 triggers de taules públiques i 13 funcions associades. Utilitza la definició d'`auth.uid()` amb identitats i claims fictícies. Comprova l'alta, la revisió amb i sense substitució, la desactivació del perfil, l'aïllament entre centres, els avisos i l'aprovació. Verifica el catàleg abans i després de revertir. No genera sessions reals, no envia avisos externs ni elimina vídeos. Les dues modalitats són complementàries.

## Reversió

El fitxer homònim de `supabase/rollback/` és una referència per a una reversió controlada i restaura els permisos anteriors, inclosos els riscos. No l'executeu automàticament. Abans d'una eventual reversió, comparar el catàleg amb el de referència i revisar si hi ha canvis posteriors. Si la migració ja consta a l'historial, preparar una nova migració compensatòria revisada, verificar-ne la simulació i tornar a provar els rols. No editar l'historial aplicat.

## Prova de la cua de Vimeo

Amb el mateix catàleg de confiança, copieu també `verify-vimeo.mjs` i executeu l’ordre del laboratori amb `--schema --vimeo`. La prova crea 242 feines sintètiques abans d’aplicar la migració local dins d’un punt de restauració. Simula les baixes de registres ficticis, avançant la data de referència del cron cinc dies per provar la caducitat. Reverteix el punt de restauració abans de reprendre la bateria original. No utilitza credencials, xarxa ni fitxers audiovisuals.

## Prova de privacitat i RSS

Amb els mateixos catàlegs locals de confiança, copieu també `verify-privacy.mjs` i la versió actualitzada de `verify-triggers.mjs` a la carpeta del laboratori. Executeu `node ./verify-active-profiles.mjs 'C:\ruta\al\repositori' --schema --privacy`. Aquesta opció reconstrueix els canvis de Vimeo i ZOOM fins a la versió 47 dins d’un punt de restauració. Aplica els dos canvis de privacitat i RSS, comprova els rols, la portada, les relacions d’autoria i els canals antics, i prova els dos fitxers de reversió. No necessita `--vimeo`, serveis externs ni credencials.

## Integritat de les invitacions i les pujades ZOOM

Copieu també `verify-integrity.mjs` i la versió actual de `verify-privacy.mjs` al laboratori descrit més amunt. Executeu `node ./verify-active-profiles.mjs 'C:\ruta\al\repositori' --schema --privacy --integrity`. La prova afegeix només a la base de dades en memòria els camps d’Auth simulats, identitats de prova i referències fictícies. Comprova l’activació de la sessió pròpia, els permisos de les funcions, dos centres, els quatre rols, un perfil desactivat, la competència entre confirmació i neteja i la reversió. Una restricció temporal força una fallada després de l’actualització del material per verificar que no queda cap confirmació parcial. Cap fitxer de Storage és necessari.

## Referències de Vimeo a Recursos

Al mateix laboratori aïllat, copieu les versions actuals dels fitxers `verify-*.mjs`, inclòs `verify-resource-vimeo.mjs`, al costat dels catàlegs de prova de les 43 migracions de referència. No cal cap clau ni connexió a Supabase o Vimeo.

```powershell
node ./verify-active-profiles.mjs 'C:\ruta\al\repositori' --schema --privacy --integrity --resources --vimeo
```

Afegiu `--expiration` a la comanda anterior per provar també la migració local de caducitat. Copieu `verify-expiration.mjs` i la versió actual de `verify-integrity.mjs` al laboratori. La prova utilitza les funcions reals de baixa i reordenació en memòria, dades sintètiques, una referència de ZOOM, la llista global, una llista de centre i un lot de final de curs. Compara íntegrament les 242 feines fictícies abans i després, sense cap accés a la cua real.

Amb `--resources` i `--integrity` el laboratori reprodueix les sis migracions publicades després de ZOOM abans de les tres pendents. Simula les sessions d’Auth i la taula de configuració de buckets. Crea una reserva fictícia, demostra la diferència abans i després del canvi, comprova la reversió, les funcions de servei i l’edició real amb `resource_library_write`. Verifica els dos ordres d’operació i que els dos camins prenen el mateix bloqueig. PGlite utilitza una sola sessió i no mesura l’espera entre connexions simultànies. L’opció `--vimeo` hi afegeix la prova independent de la cua sintètica.
