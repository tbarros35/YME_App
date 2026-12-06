#!/bin/sh
# Executado pela imagem oficial do nginx antes de arrancar (/docker-entrypoint.d).
# Ativa o servidor HTTPS só se o certificado de origem do Cloudflare estiver montado.
set -e
if [ -f /etc/nginx/certs/origin.pem ] && [ -f /etc/nginx/certs/origin-key.pem ]; then
  cp /etc/nginx/ssl.conf.template /etc/nginx/conf.d/ssl.conf
  echo "[yme] Certificado de origem encontrado: HTTPS ativo na porta 443"
else
  rm -f /etc/nginx/conf.d/ssl.conf
  echo "[yme] Sem certificado de origem: apenas HTTP na porta 80 (configura o Cloudflare Origin CA)"
fi
