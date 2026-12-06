FROM postgres:16-alpine
RUN apk add --no-cache bash rclone openssl curl tzdata
COPY backup.sh restore.sh loop.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/loop.sh
CMD ["loop.sh"]
