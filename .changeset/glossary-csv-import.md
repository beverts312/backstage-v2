---
'@beverts312/backstage-plugin-glossary': minor
'@beverts312/backstage-plugin-glossary-backend': minor
'@beverts312/backstage-plugin-glossary-common': minor
---

Add bulk CSV import of glossary terms. Glossary admins can create and update
terms from a CSV file at `/glossary/import`, with a dry-run preview, through the
new `POST /terms/import` endpoint. `parseGlossaryCsv` in the common package
reads and validates the file in the browser and the backend.
