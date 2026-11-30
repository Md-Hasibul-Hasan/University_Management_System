release: python backend/manage.py migrate
web: PYTHONPATH=backend bin/start-pgbouncer daphne --bind 0.0.0.0 --port $PORT config.asgi:application
