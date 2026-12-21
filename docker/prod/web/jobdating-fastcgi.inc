# Passage à PHP-FPM (T-01, plan v1.2, § 2.2). Les en-têtes de proxy reçus ne sont JAMAIS transmis à PHP.
fastcgi_pass $jd_php;
include /etc/nginx/fastcgi_params;
fastcgi_param SCRIPT_FILENAME /var/www/html/public/index.php;
fastcgi_param SCRIPT_NAME /index.php;
fastcgi_param REMOTE_ADDR $remote_addr;
fastcgi_param HTTPS $jd_https if_not_empty;
fastcgi_param SERVER_PORT $jd_port;
fastcgi_param HTTP_X_FORWARDED_FOR "";
fastcgi_param HTTP_X_FORWARDED_PROTO "";
fastcgi_param HTTP_X_FORWARDED_HOST "";
fastcgi_param HTTP_X_FORWARDED_PORT "";
fastcgi_param HTTP_X_FORWARDED_PREFIX "";
fastcgi_param HTTP_FORWARDED "";
fastcgi_param HTTP_CF_CONNECTING_IP "";
fastcgi_param HTTP_X_REAL_IP "";
fastcgi_read_timeout 120s;
fastcgi_buffers 16 16k;
fastcgi_buffer_size 32k;
