ARG BUILD_FROM
FROM $BUILD_FROM
RUN apk add --no-cache nginx python3 py3-yaml git
COPY nginx.conf /etc/nginx/nginx.conf
COPY app /app
COPY api.py dashboard_ai.py /
COPY esempio /esempio
COPY run.sh /run.sh
RUN chmod a+x /run.sh
CMD ["/run.sh"]
