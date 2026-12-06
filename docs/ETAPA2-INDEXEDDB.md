# Etapa 2 — Motor IndexedDB

## Alcance
Módulo de almacenamiento independiente. No está importado por index.html y no modifica el cronómetro existente.

## Archivos
- js/database.js: esquema versionado y API de almacenamiento.
- tests/database.test.html: página ejecutable de pruebas.
- tests/database.test.js: pruebas funcionales con IndexedDB real del navegador.

## Esquema v1
- sessions: sesiones completas o parciales.
- events: registro cronológico de eventos por sesión.
- settings: configuración persistente.
- tournaments: torneos y llaves.
- metadata: metadatos y control de versiones.

## API
Crear una instancia con createStorage() desde js/database.js.

Operaciones principales:
- saveSession(session), getSession(id), listSessions(options)
- appendEvent(event), getSessionEvents(sessionId)
- deleteSession(id), que elimina también sus eventos
- saveSetting(key, value), getSetting(key, fallback), listSettings()
- saveTournament(tournament), getTournament(id), listTournaments(options)
- saveMetadata(key, value), getMetadata(key, fallback)
- estimateStorage(), requestPersistentStorage()
- close(), deleteDatabase()

## Pruebas
Abrir /tests/database.test.html desde un servidor HTTP local o GitHub Pages.
Las pruebas crean una base temporal con nombre único y la eliminan al finalizar. No usan la base de datos de producción.

## Limitaciones conocidas
- La capa no se conecta aún al cronómetro; esa integración corresponde a la Etapa 3.
- IndexedDB confirma escrituras mediante transacciones, pero no garantiza la conservación de una operación cuyo commit no terminó antes de un cierre abrupto.
- La persistencia del origen depende del navegador y puede ser denegada o revocada por el sistema.
