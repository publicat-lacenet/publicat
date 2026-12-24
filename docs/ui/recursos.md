# Recursos de Lacenet

Obre [Recursos](https://www.publicat.org/recursos) amb la sessió habitual de PUBLI*CAT. L’entrada apareix sota «Obre els ulls». Els dos mòduls funcionen de manera independent.

### Prova com a administrador global

1. Obre **Nou recurs**. Pots arrossegar un fitxer, introduir l’adreça d’un vídeo de Vimeo o YouTube o afegir un enllaç extern.
2. Escriu el títol i la descripció i selecciona una categoria. Pots afegir una portada JPG, PNG o WebP.
3. Marca **Només professorat** per excloure l’alumnat. **Destacat** dona prioritat a la targeta independentment de l’ordre seleccionat. Desmarca **Publicat** per reservar-la a administració.
4. Desa i obre la targeta. Comprova la cerca per text, les categories, el format i l’ordre. El llapis permet editar la fitxa i substituir el fitxer. La paperera elimina la fitxa i marca els adjunts per retirar-los. Els vídeos externs es conserven al servei d’origen.
5. A **Administració → Recursos** pots afegir, reanomenar, reordenar, desactivar i eliminar categories. Cal reassignar els recursos abans d’eliminar una categoria ocupada. Desactivar-la n’amaga els recursos als lectors.

### Consulta i fitxers

- Els [permisos](../roles.md) es comproven al servidor segons el perfil actiu. Els tutorials de Contingut, de Llistes i del Visor es mostren a «Tutorials de PUBLI*CAT» només per a professors editors i administradors globals. Tant el reproductor com l’enllaç a una pestanya nova comproven el perfil al servidor abans de consultar Vimeo.
- Màxim de 50 MB per fitxer. El visor admet PDF, imatges JPG/PNG/WebP, àudio MP3/WAV/OGG i vídeo MP4/WebM/MOV segons els còdecs del navegador. En producció els PDF sense portada mostren la icona. En desenvolupament es pot generar la primera pàgina amb `pdftoppm`.
- Els fitxers DOC, DOCX, ODT, PPT, PPTX, ODP, XLS, XLSX, ODS i ZIP es descarreguen. Els enllaços externs s’obren en una altra pestanya. Els reproductors de Vimeo i YouTube depenen dels permisos d’incrustació de l’original.
- El filtre de destinataris s’aplica dins de PUBLI*CAT. Les adreces de tercers segueixen subjectes a la configuració del proveïdor.

### Producció i desenvolupament

En producció, els fitxers, inclosos els vídeos pujats com a fitxer, van al contenidor privat de [Supabase Storage](../storage.md). També pots enllaçar un vídeo ja existent a Vimeo o YouTube. Les sessions dels diferents centres comparteixen el mateix catàleg.

El servidor de desenvolupament desa el catàleg a `%LOCALAPPDATA%\Publicat-Lacenet\Recursos-local\catalog.json` i els adjunts al mateix directori, fora de la carpeta sincronitzada. Totes les sessions d’aquest servidor utilitzen la mateixa biblioteca. En sistemes sense `LOCALAPPDATA` s’utilitza el directori personal. Els fitxers locals no estan xifrats ni entren en les còpies de Supabase Storage.

Amb `npm run dev`, [la biblioteca local](http://localhost:3000/recursos) queda separada de producció. L’API compartida s’activa a Vercel amb `VERCEL_ENV=production`. La sessió continua utilitzant Supabase. Les consultes de vídeos externs requereixen connexió.
