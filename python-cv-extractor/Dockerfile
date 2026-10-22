# python-cv-extractor : micro-service FastAPI d'extraction de CV (ThirdEye, Module 3)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# 1) Les dépendances d'abord : cette couche est mise en cache tant que requirements.txt ne change pas
COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

# Optionnel : si tu gardes spaCy dans requirements.txt, décommente cette ligne
# RUN python -m spacy download fr_core_news_sm

# 2) Ensuite le code
COPY main.py .

# On ne fait pas tourner le service en root
RUN useradd --create-home appuser
USER appuser

EXPOSE 8000

# Docker Desktop affichera le conteneur "healthy" quand /health répond
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

# 0.0.0.0 est obligatoire dans un conteneur : sinon le service n'est pas joignable de l'extérieur
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
