FROM python:3.12-slim
# Fonts for the PDF export (Liberation: metric-compatible with Arial/Courier, OFL licence).
RUN apt-get update && apt-get install -y --no-install-recommends fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir fpdf2==2.9.0
WORKDIR /app
COPY server.py metric.py pantry.py textparse.py pdf.py settings.py auth.py ./
ENV PYTHONUNBUFFERED=1
CMD ["python", "server.py"]
