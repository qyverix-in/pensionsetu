# PensionSetu Telugu voice: Piper (GPL-3.0 engine) with two CC-BY-4.0 Telugu voices.
# Built and run by compose.yaml as the `voice-te` service. See server.py.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

RUN pip install --no-cache-dir piper-tts==1.3.0 lameenc==1.9.0

# Voices are fetched at a pinned revision and checked, then never downloaded again.
COPY fetch_models.py /tmp/fetch_models.py
RUN mkdir -p /models /run/pensionsetu-voice \
    && python /tmp/fetch_models.py && rm /tmp/fetch_models.py \
    && chown 1000:1000 /run/pensionsetu-voice

COPY server.py /app/server.py

EXPOSE 5005
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5005/health', timeout=3)"

CMD ["python", "/app/server.py"]
