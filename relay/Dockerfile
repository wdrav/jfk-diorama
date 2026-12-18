# The always-on relay for the website: scripts/serve.py polls adsb.fi + adsb.lol from this machine's IP and POSTs every
# merge to the Worker's /api/ingest (the feeds refuse Cloudflare's network, but accept ordinary servers and homes).
# Build from the repo root:  docker build -f relay/Dockerfile -t jfk-diorama-relay .
# Run (env file with RELAY_URL and RELAY_KEY, never committed):
#   docker run -d --name jfk-relay --restart unless-stopped --env-file relay.env jfk-diorama-relay
FROM python:3.12-slim
WORKDIR /app
COPY scripts/serve.py scripts/fetch_data.py scripts/
# serve.py reads the OSM stands (parked-plane memory) from here, and serves demo/ (unused by the relay)
COPY demo/data/jfk_airport.json demo/data/
ENV PYTHONUNBUFFERED=1
CMD ["python3", "scripts/serve.py"]
