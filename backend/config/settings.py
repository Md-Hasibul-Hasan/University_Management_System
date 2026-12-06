

from pathlib import Path
from datetime import timedelta
import environ
import django_heroku
from django.core.exceptions import ImproperlyConfigured

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()
env.read_env(BASE_DIR / '.env')


SECRET_KEY = env('SECRET_KEY', default='django-insecure-pekc0$loj-k$^-m1(4ouk%jln)z)u66^_1x1q@6wo(g0@z#jg^')

DEV = env.bool('DEV', default=True)

DEBUG = env.bool('DEBUG', default=True)

ALLOWED_HOSTS = env.list('ALLOWED_HOSTS', default=['localhost', '127.0.0.1'])

CORS_ALLOWED_ORIGINS = env.list(
    'CORS_ALLOWED_ORIGINS',
    default=[
        'http://localhost:3000',
        'http://127.0.0.1:3000',
    ]
)

CSRF_TRUSTED_ORIGINS = env.list(
    'CSRF_TRUSTED_ORIGINS',
    default=[
        'http://localhost:3000',
        'http://127.0.0.1:3000',
    ]
)




# Application definition

INSTALLED_APPS = [

    'daphne',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',

    # 3rd-party
    'channels',
    'rest_framework',
    'rest_framework_simplejwt',
    'corsheaders',
    'drf_spectacular',
    'anymail',

    "django_extensions",
    "schema_viewer",

    # Local
    'Management.apps.ManagementConfig',
    
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware', #WHITENOISE
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware', #CORS
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.asgi.application'

REDIS_URL = env('REDIS_URL', default='')
if REDIS_URL:
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels_redis.core.RedisChannelLayer',
            'CONFIG': {'hosts': [REDIS_URL]},
        }
    }
elif DEBUG:
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels.layers.InMemoryChannelLayer',
        }
    }
else:
    raise ImproperlyConfigured('REDIS_URL is required for chat in production.')


# Database
# https://docs.djangoproject.com/en/6.0/ref/settings/#databases

DATABASES = {
    'default': env.db(
        'DATABASE_URL',
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}"
    )
}
# print(DATABASES)

# DATABASE_URL = env("DATABASE_URL", default="").strip()
# if not DATABASE_URL:
#     if not DEBUG:
#         raise ImproperlyConfigured("DATABASE_URL is required when DEBUG is False.")
#     DATABASE_URL = f"sqlite:///{BASE_DIR / 'db.sqlite3'}"

# DATABASES = {"default": env.db_url_config(DATABASE_URL)}

# DATABASES["default"]["CONN_MAX_AGE"] = 0


# Password validation
# https://docs.djangoproject.com/en/6.0/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization
# https://docs.djangoproject.com/en/6.0/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'Asia/Dhaka'

USE_I18N = True

USE_TZ = True



# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/6.0/howto/static-files/

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
# STATICFILES_DIRS = [BASE_DIR / 'static']

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'mediafiles'

AUTH_USER_MODEL = 'Management.User'



REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],

    'DEFAULT_THROTTLE_RATES': {
        'login': '100/hour',
        'verification': '100/hour',
        'register': '100/hour',
        'password-reset': '100/hour',
    },

    'DEFAULT_RENDERER_CLASSES': [
        # 'rest_framework.renderers.BrowsableAPIRenderer',
        # 'rest_framework.renderers.JSONRenderer',
        'Management.renderers.CustomJSONRenderer',
    ],

    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema', # swagger


}


# swagger
SPECTACULAR_SETTINGS = {
    'TITLE': 'KiU Learning Management System API',
    'DESCRIPTION': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ0b2tlbl90eXBlIjoiYWNjZXNzIiwiZXhwIjoxNzg4NDAwNjg4LCJpYXQiOjE3ODc1MDA2ODgsImp0aSI6ImVmYzRjMmRhNGEwZjQwYTE4N2E5ZmZhMDRkMDA5YTcwIiwidXNlcl9pZCI6IjMifQ.jG4J-SHirXCHzOP86sqz1ygbtAgOmemQK8t58TS5zxA',
    'VERSION': '1.0.0',

    'SERVE_INCLUDE_SCHEMA': False,
    'COMPONENT_SPLIT_REQUEST': True,
    'SORT_OPERATIONS': False,

    'SWAGGER_UI_SETTINGS': {
        'deepLinking': True,
        'docExpansion': 'none',
        'defaultModelsExpandDepth': -1,
    },

}


SIMPLE_JWT = {
    'AUTH_HEADER_TYPES': ('Bearer', 'JWT'),
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15000),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'UPDATE_LAST_LOGIN': True,
    'ALGORITHM': 'HS256',
}


if DEV:
    # EMAIL_BACKEND = env('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
    # EMAIL_HOST = env('EMAIL_HOST', default='smtp.gmail.com')
    # EMAIL_PORT = env.int('EMAIL_PORT', default=587)
    # EMAIL_USE_TLS = env.bool('EMAIL_USE_TLS', default=True)
    # EMAIL_TIMEOUT = env.int('EMAIL_TIMEOUT', default=60)
    # EMAIL_HOST_USER = env('EMAIL_HOST_USER', default='test@gmail.com')
    # EMAIL_HOST_PASSWORD = env('EMAIL_HOST_PASSWORD', default='xxx-xxx-xxx')
    # DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', default='test@gmail.com')
    EMAIL_BACKEND = env('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
    DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', default='test@gmail.com')
    ANYMAIL = {
        "BREVO_API_KEY": env('BREVO_API_KEY', default='xxx-xxx-xxx'),
    }

else:
    EMAIL_BACKEND = env('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
    DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', default='test@gmail.com')
    ANYMAIL = {
        "BREVO_API_KEY": env('BREVO_API_KEY', default='xxx-xxx-xxx'),
    }

# print(EMAIL_BACKEND)
# print(ANYMAIL)



# Frontend URL for email sending verifications links
FRONTEND_URL = env('FRONTEND_URL', default='http://localhost:3000').rstrip('/')


PASSWORD_RESET_TIMEOUT = env.int('PASSWORD_RESET_TIMEOUT', default=600)
OTP_EXPIRE_TIMEOUT = env.int('OTP_EXPIRE_TIMEOUT', default=600)
MAX_WRONG_OTP_ATTEMPTS = env.int('MAX_WRONG_OTP_ATTEMPTS', default=5)
OTP_LOCKED_UNTIL = env.int('OTP_LOCKED_UNTIL', default=600)
OTP_RESEND_COOLDOWN = env.int('OTP_RESEND_COOLDOWN', default=15)
MAX_LOGIN_ATTEMPTS = env.int('MAX_LOGIN_ATTEMPTS', default=5)
ACCOUNT_LOCKOUT_DURATION = env.int('ACCOUNT_LOCKOUT_DURATION', default=600)
TEACHER_INVITATION_EXPIRE_DAYS = env.int('TEACHER_INVITATION_EXPIRE_DAYS', default=3)



# ============================ Deployment ===========================

import cloudinary
import cloudinary.uploader
import cloudinary.api


INSTALLED_APPS += [
    'cloudinary',
    'cloudinary_storage',
]

if DEV:
    STORAGES = {
        'default': {
            'BACKEND': 'django.core.files.storage.FileSystemStorage',
        },
        'staticfiles': {
            'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage',
        },
    }
else:
    CLOUDINARY_STORAGE = {
        'CLOUD_NAME': env('CLOUDINARY_CLOUD_NAME'),
        'API_KEY': env('CLOUDINARY_API_KEY'),
        'API_SECRET': env('CLOUDINARY_API_SECRET'),
    }

    STORAGES = {
        'default': {
            'BACKEND': 'cloudinary_storage.storage.RawMediaCloudinaryStorage',
        },
        'staticfiles': {
            'BACKEND': 'whitenoise.storage.CompressedManifestStaticFilesStorage',
        },
    }


django_heroku.settings(locals(), databases=False)


