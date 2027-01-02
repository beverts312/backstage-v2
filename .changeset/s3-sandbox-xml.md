---
'@beverts312/backstage-plugin-s3-backend': patch
'@beverts312/backstage-plugin-s3-node': patch
---

Security: XML objects of all types, such as `application/xml` and `text/xml`, are now served in the CSP sandbox, as HTML and SVG were. Before, a script in one could use the session of a Backstage user who opened it.
