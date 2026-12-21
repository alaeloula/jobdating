# Commun aux ports 80 et 81 (T-01, plan v1.2, § 2.2). Inclus dans un bloc server.

# Maintenance persistante : fichier posé sur l'hôte par deploy/backup (monté en lecture seule).
error_page 503 /maintenance.html;
location = /maintenance.html {
    root /usr/share/nginx/maintenance;
    internal;
    add_header Retry-After 120 always;
    add_header Cache-Control "no-store" always;
}

# Lecture d'un CV : l'adresse contient un lien signé. Le journal d'accès n'écrit pas les paramètres, mais le
# journal d'ERREURS de Nginx recopie la ligne de requête entière (PHP arrêté, délai dépassé…) : il est coupé
# ici. L'échec reste visible dans le journal d'accès (code 502 ou 504, sans paramètres).
location ^~ /api/v1/cv-files/ {
    error_log /dev/null;
    if (-f /etc/jobdating-state/maintenance.on) { return 503; }
    add_header Strict-Transport-Security $jd_hsts always;
    include /etc/nginx/conf.d/jobdating-fastcgi.inc;
}

# HSTS : $jd_hsts vaut « max-age=… » sur le port Cloudflare, vide (en-tête absent) sur le port SSH.
# Répété dans chaque location : un add_header de location annule ceux du niveau server.
location ~ ^/(api|sanctum|up)(/|$) {
    if (-f /etc/jobdating-state/maintenance.on) { return 503; }
    add_header Strict-Transport-Security $jd_hsts always;
    include /etc/nginx/conf.d/jobdating-fastcgi.inc;
}

location ^~ /assets/ {
    add_header Strict-Transport-Security $jd_hsts always;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
    try_files $uri =404;
}

# Écran React : toute route d'écran renvoie index.html (jamais mis en cache).
location / {
    if (-f /etc/jobdating-state/maintenance.on) { return 503; }
    try_files $uri /index.html;
    add_header Strict-Transport-Security $jd_hsts always;
    add_header Cache-Control "no-cache" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "same-origin" always;
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;
}
